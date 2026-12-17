/**
 * Real email only.
 * - useEmailCheck: checks the address as soon as the field is left (format, domain has mail, typos, taken)
 * - OtpInput: 6 boxes, auto-advance, paste a whole code, backspace goes back
 * - CodeStep: "we sent a code to a***@gmail.com", resend countdown, inline errors
 * - useCodeGate: registration orchestration — send the code (when the platform can deliver mail), then finish with it
 */
import clsx from 'clsx'
import { ArrowLeft, MailCheck, RotateCw } from 'lucide-react'
import { motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { api, errorMessage } from '@/api/client'
import { useApi } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { Button, Modal } from '@/components/ui'

const LEN = 6

function retryAfter(err) {
  const h = Number(err?.response?.headers?.['retry-after'])
  return Number.isFinite(h) && h > 0 && h < 600 ? h : 0
}

/** Countdown in seconds; restart(n) starts it again. */
export function useCountdown(initial = 0) {
  const [left, setLeft] = useState(initial)
  useEffect(() => {
    if (left <= 0) return undefined
    const t = setTimeout(() => setLeft((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [left])
  return [left, setLeft]
}

/** Check the address when the field is left. Returns { error, checking, onBlur, reset, verify }. */
export function useEmailCheck(email) {
  const [state, setState] = useState({ error: null, checking: false, checked: '' })
  const seq = useRef(0)

  const verify = useCallback(async (value = email) => {
    const v = (value || '').trim()
    if (!v) return true
    if (state.checked === v) return !state.error
    const id = ++seq.current
    setState((s) => ({ ...s, checking: true }))
    try {
      await api.post('/auth/register/check-email', { email: v })
      if (id === seq.current) setState({ error: null, checking: false, checked: v })
      return true
    } catch (err) {
      const status = err?.response?.status
      // network/server trouble is not the user's fault: let them go on, the server checks again
      const error = status && status < 500 ? errorMessage(err) : null
      if (id === seq.current) setState({ error, checking: false, checked: error ? v : '' })
      return !error
    }
  }, [email, state.checked, state.error])

  // typing again clears a stale error
  useEffect(() => {
    if (state.checked && state.checked !== (email || '').trim()) setState({ error: null, checking: false, checked: '' })
  }, [email, state.checked])

  // "…имели в виду name@gmail.com?" → the corrected address, to offer as a one-tap fix
  const suggestion = state.error?.match(/имели в виду (\S+@\S+?)\?/)?.[1] || null
  return { error: state.error, suggestion, checking: state.checking, onBlur: () => verify(), verify }
}

export function OtpInput({ value, onChange, onComplete, disabled, invalid, autoFocus = true }) {
  const refs = useRef([])
  const digits = Array.from({ length: LEN }, (_, i) => value[i] || '')

  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus()
  }, [autoFocus])

  const setAt = (i, d) => {
    const next = digits.slice()
    next[i] = d
    const code = next.join('').slice(0, LEN)
    onChange(code)
    if (d && i < LEN - 1) refs.current[i + 1]?.focus()
    if (next.every(Boolean)) onComplete?.(next.join(''))
  }

  const onPaste = (e) => {
    const code = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, LEN)
    if (!code) return
    e.preventDefault()
    onChange(code)
    refs.current[Math.min(code.length, LEN - 1)]?.focus()
    if (code.length === LEN) onComplete?.(code)
  }

  return (
    <div className="flex justify-center gap-2 sm:gap-2.5" onPaste={onPaste}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          value={d}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Цифра ${i + 1}`}
          maxLength={LEN}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, '')
            if (v.length > 1) {
              // autofill / fast typing put several digits into one box
              const code = (digits.slice(0, i).join('') + v).slice(0, LEN)
              onChange(code)
              refs.current[Math.min(code.length, LEN - 1)]?.focus()
              if (code.length === LEN) onComplete?.(code)
              return
            }
            setAt(i, v)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !digits[i] && i > 0) {
              e.preventDefault()
              setAt(i - 1, '')
              refs.current[i - 1]?.focus()
            } else if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus()
            else if (e.key === 'ArrowRight' && i < LEN - 1) refs.current[i + 1]?.focus()
          }}
          className={clsx(
            'h-13 w-11 rounded-xl border bg-white text-center font-display text-2xl font-bold text-slate-900 transition outline-none sm:h-14 sm:w-12',
            'focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 disabled:opacity-60',
            invalid ? 'border-rose-400 bg-rose-50/40' : d ? 'border-slate-300' : 'border-slate-200',
          )}
        />
      ))}
    </div>
  )
}

/**
 * The "enter the code" screen.
 * props: sent ({ email, resend_in, delivery }), onSubmit(code) -> Promise, onResend() -> Promise<sent>, onBack, submitLabel
 */
export function CodeStep({ sent, onSubmit, onResend, onBack, submitLabel = 'Подтвердить', compact = false }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [resending, setResending] = useState(false)
  const [left, setLeft] = useCountdown(sent?.resend_in ?? 60)
  const [shake, setShake] = useState(0)

  // on a phone the form was long — bring the code boxes into view
  const rootRef = useRef(null)
  useEffect(() => {
    if (!compact) rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [compact])

  const submit = async (value = code) => {
    if (value.length < LEN || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(value)
    } catch (err) {
      setError(errorMessage(err))
      setCode('')
      setShake((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    setResending(true)
    setError(null)
    try {
      const s = await onResend()
      setLeft(s?.resend_in ?? 60)
      setCode('')
    } catch (err) {
      setError(errorMessage(err))
      const wait = retryAfter(err)
      if (wait) setLeft(wait)
    } finally {
      setResending(false)
    }
  }

  return (
    <div ref={rootRef} className={clsx('text-center', !compact && 'py-2')}>
      {!compact && (
        <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <MailCheck className="size-8" strokeWidth={1.75} />
        </div>
      )}
      <h2 className={clsx('font-display font-extrabold tracking-tight text-slate-900', compact ? 'text-lg' : 'mt-5 text-2xl')}>Проверьте почту</h2>
      <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">
        Мы отправили 6-значный код на <b className="text-slate-800">{sent?.email}</b>. Введите его ниже — так мы убедимся, что это ваш адрес.
      </p>
      {sent?.delivery === 'outbox' && (
        <p className="mx-auto mt-2 max-w-sm rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Режим разработки: письмо сохранено в папку outbox на сервере, а не отправлено.
        </p>
      )}

      <motion.div key={shake} animate={shake ? { x: [0, -8, 8, -6, 6, 0] } : {}} transition={{ duration: 0.35 }} className="mt-6">
        <OtpInput value={code} onChange={(v) => { setCode(v); setError(null) }} onComplete={submit} disabled={busy} invalid={!!error} />
      </motion.div>
      <p className={clsx('mt-3 min-h-5 text-sm', error ? 'text-rose-600' : 'text-slate-400')} role={error ? 'alert' : undefined}>
        {error || 'Письмо не пришло? Проверьте папку «Спам».'}
      </p>

      <Button className="mt-3 w-full" size="lg" loading={busy} disabled={code.length < LEN} onClick={() => submit()}>
        {submitLabel}
      </Button>

      <div className="mt-4 flex items-center justify-between gap-3 text-[13px] sm:text-sm">
        {onBack ? (
          <button type="button" onClick={onBack} className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-500 hover:text-slate-800">
            <ArrowLeft className="size-4" /> Другая почта
          </button>
        ) : <span />}
        <button
          type="button"
          disabled={left > 0 || resending}
          onClick={resend}
          className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-brand-600 hover:text-brand-700 disabled:cursor-default disabled:text-slate-400"
        >
          <RotateCw className={clsx('size-4', resending && 'animate-spin')} />
          {left > 0 ? `Новый код через ${left} с` : 'Отправить код снова'}
        </button>
      </div>
    </div>
  )
}

/**
 * Registration with a code. `finish(code|null)` creates the account.
 *   const gate = useCodeGate()
 *   onSubmit: await gate.start(email, finish)  → either shows the code step or finishes right away
 *   render:   gate.sent ? <CodeStep {...gate.stepProps(finish)} /> : <form …>
 */
export function useCodeGate() {
  const { data: cfg } = useApi('register-config', '/auth/register/config', null, { staleTime: 5 * 60_000 })
  const [sent, setSent] = useState(null)
  const [email, setEmail] = useState('')

  const send = async (value) => (await api.post('/auth/register/send-code', { email: value })).data

  const start = async (value, finish) => {
    const required = cfg?.email_code_required ?? true
    if (!required) return finish(null)
    try {
      setSent(await send(value))
    } catch (err) {
      // a code is still valid from a moment ago — go to the code screen instead of failing
      if (err?.response?.status === 429 && retryAfter(err)) {
        setSent({ email: value, resend_in: retryAfter(err) })
      } else throw err
    }
    setEmail(value)
    return null
  }

  return {
    sent,
    reset: () => setSent(null),
    start,
    stepProps: (finish) => ({
      sent,
      onSubmit: (code) => finish(code),
      onResend: async () => {
        const s = await send(email)
        setSent(s)
        return s
      },
      onBack: () => setSent(null),
    }),
  }
}

/** Confirm the current address, or the new one after a change request. */
export function EmailCodeModal({ open, onClose, sent: initialSent, onResend, onConfirmed }) {
  const { refresh } = useAuth()
  const [sent, setSent] = useState(initialSent)
  useEffect(() => setSent(initialSent), [initialSent])

  const verify = async (code) => {
    const { data } = await api.post('/auth/email/verify', { code })
    await refresh()
    toast.success(`Почта ${data.email} подтверждена`)
    onConfirmed?.(data)
    onClose()
  }
  return (
    <Modal open={open && !!sent} onClose={onClose} size="sm">
      {sent && (
        <CodeStep
          sent={sent}
          onSubmit={verify}
          onResend={async () => {
            const s = await onResend()
            setSent(s)
            return s
          }}
        />
      )}
    </Modal>
  )
}

/** Send a code to the current (unconfirmed) address and open the code window. */
export function useConfirmEmail() {
  const [sent, setSent] = useState(null)
  const [sending, setSending] = useState(false)
  const start = async () => {
    setSending(true)
    try {
      setSent((await api.post('/auth/email/send-code')).data)
    } catch (err) {
      const wait = Number(err?.response?.headers?.['retry-after'])
      // a code went out a moment ago — just let them type it
      if (err?.response?.status === 429 && wait > 0 && wait < 600) setSent({ email: null, resend_in: wait })
      else toast.error(errorMessage(err))
    } finally {
      setSending(false)
    }
  }
  return { sent, sending, start, close: () => setSent(null) }
}
