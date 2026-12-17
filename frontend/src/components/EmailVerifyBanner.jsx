/** A calm reminder at the top of every screen until the address is confirmed (only when mail can be sent). */
import { MailWarning, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { useApi } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { Button } from '@/components/ui'
import { EmailCodeModal, useConfirmEmail } from '@/components/EmailCode'
import { api } from '@/api/client'

const KEY = 'gf-email-banner-hidden'

export function EmailVerifyBanner() {
  const { user, actingClubId } = useAuth()
  const unverified = !!user && !user.email_verified && !actingClubId
  const { data: status, refetch } = useApi('email-status', unverified ? '/auth/email' : null)
  const [hidden, setHidden] = useState(() => sessionStorage.getItem(KEY) === '1')
  const confirm = useConfirmEmail()

  const show = unverified && status?.mail_ready && !hidden
  return (
    <>
      <AnimatePresence initial={false}>
        {show && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
            className="relative mb-5 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 py-3 pr-10 pl-4 sm:flex-row sm:items-center sm:pr-12"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
              <MailWarning className="mt-0.5 size-5 shrink-0 text-amber-600 sm:mt-0" />
              <p className="min-w-0 text-sm leading-snug text-amber-900">
                <b className="break-all sm:break-normal">Подтвердите почту {status.masked}</b>
                <span className="text-amber-800"> — иначе уведомления на неё не приходят.</span>
              </p>
            </div>
            <Button size="sm" className="ml-8 self-start sm:ml-0 sm:self-auto" loading={confirm.sending} onClick={confirm.start}>
              Подтвердить
            </Button>
            <button
              type="button"
              aria-label="Скрыть"
              onClick={() => {
                sessionStorage.setItem(KEY, '1')
                setHidden(true)
              }}
              className="absolute top-2 right-2 cursor-pointer rounded-lg p-1.5 text-amber-700 hover:bg-amber-100 sm:top-1/2 sm:right-3 sm:-translate-y-1/2"
            >
              <X className="size-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <EmailCodeModal
        open={!!confirm.sent}
        sent={confirm.sent && { ...confirm.sent, email: confirm.sent.email || status?.masked }}
        onClose={confirm.close}
        onResend={async () => (await api.post('/auth/email/send-code')).data}
        onConfirmed={refetch}
      />
    </>
  )
}
