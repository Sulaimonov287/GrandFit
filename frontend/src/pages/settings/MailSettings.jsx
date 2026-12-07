import { CheckCircle2, Copy, ExternalLink, Mail, MailWarning, Send } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api, errorMessage } from '@/api/client'
import { useApi } from '@/api/hooks'
import { Badge, Button, Card, CardHeader, DataTable, Input } from '@/components/ui'
import { fmtDateTime } from '@/lib/format'

const ENV_SNIPPET = `SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=ваш.адрес@gmail.com
SMTP_PASSWORD=16-значный-пароль-приложения
SMTP_FROM_NAME=GrandFit`

const STATUS = { sent: ['green', 'Доставлено'], saved: ['amber', 'В outbox'], failed: ['red', 'Ошибка'] }

export function MailSettings() {
  const { data: st, refetch } = useApi('mail-status', '/mail/status')
  const { data: logs = [], refetch: refetchLogs } = useApi('mail-logs', '/mail/logs', null, { refetchInterval: 15_000 })
  const [to, setTo] = useState('')
  const [sending, setSending] = useState(false)

  const test = async (e) => {
    e.preventDefault()
    setSending(true)
    try {
      const { data } = await api.post('/mail/test', { to })
      if (data.status === 'sent') toast.success(`Письмо доставлено на ${to} — проверьте почту (и папку «Спам»)`)
      else if (data.status === 'saved') toast.info('SMTP не настроен: письмо сохранено в папку outbox на сервере')
      else toast.error(data.error || 'Не удалось отправить')
      refetch()
      refetchLogs()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span className={st?.configured ? 'flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600' : 'flex size-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600'}>
            {st?.configured ? <CheckCircle2 className="size-6" /> : <MailWarning className="size-6" />}
          </span>
          <div className="flex-1">
            <p className="font-display text-lg font-bold text-slate-900">{st?.configured ? 'Почта подключена' : 'Почта ещё не подключена'}</p>
            <p className="text-sm text-slate-500">
              {st?.configured
                ? `Письма уходят от ${st.from_name} <${st.from_email}> через ${st.host}:${st.port}. Автоуведомления: ${st.events_enabled ? 'включены' : 'выключены'}.`
                : 'Сейчас письма из рассылок сохраняются на сервере как .eml-файлы (режим разработки). Подключите Gmail — и они начнут приходить по-настоящему.'}
            </p>
          </div>
        </div>

        <form onSubmit={test} className="mt-5 flex flex-col gap-2 rounded-2xl bg-slate-50 p-4 sm:flex-row sm:items-center">
          <Mail className="hidden size-5 text-slate-400 sm:block" />
          <Input type="email" required value={to} onChange={(e) => setTo(e.target.value)} placeholder="Куда отправить тестовое письмо" className="flex-1" />
          <Button type="submit" icon={Send} loading={sending}>
            Тестовое письмо
          </Button>
        </form>
      </Card>

      {!st?.configured && (
        <Card className="p-5 sm:p-6">
          <p className="font-display font-bold text-slate-900">Как подключить Gmail — 3 минуты</p>
          <ol className="mt-4 space-y-3 text-sm text-slate-700">
            {[
              <>Включите <b>2-этапную проверку</b> в аккаунте Google.</>,
              <>
                Откройте{' '}
                <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline">
                  Пароли приложений <ExternalLink className="size-3.5" />
                </a>{' '}
                и создайте пароль для «GrandFit». Google покажет 16 символов.
              </>,
              <>
                Вставьте данные в файл <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[13px]">backend/.env</code> и перезапустите сервер:
              </>,
            ].map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">{i + 1}</span>
                <span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>
          <div className="relative mt-3 ml-9">
            <pre className="overflow-x-auto rounded-xl bg-[#111318] p-4 text-[13px] leading-relaxed text-slate-200">{ENV_SNIPPET}</pre>
            <button
              onClick={() => {
                navigator.clipboard.writeText(ENV_SNIPPET)
                toast.success('Скопировано')
              }}
              className="absolute top-2.5 right-2.5 cursor-pointer rounded-lg bg-white/10 p-1.5 text-slate-300 transition hover:bg-white/20"
              title="Скопировать"
            >
              <Copy className="size-4" />
            </button>
          </div>
          <p className="mt-3 ml-9 text-xs text-slate-500">Обычный пароль от Gmail не подойдёт — только пароль приложения. Никогда не публикуйте файл .env.</p>
        </Card>
      )}

      <Card>
        <CardHeader title="Журнал писем" description="Последние 50 отправок" />
        <DataTable
          dense
          rows={logs}
          columns={[
            { key: 'created_at', header: 'Когда', render: (l) => fmtDateTime(l.created_at) },
            { key: 'to', header: 'Кому', render: (l) => <span className="font-medium text-slate-800">{l.to}</span> },
            { key: 'subject', header: 'Тема', render: (l) => <span className="text-slate-600">{l.subject}</span> },
            { key: 'kind', header: 'Тип', render: (l) => <Badge>{l.kind}</Badge> },
            {
              key: 'status',
              header: 'Статус',
              render: (l) => (
                <span title={l.error || ''}>
                  <Badge tone={STATUS[l.status][0]} dot>
                    {STATUS[l.status][1]}
                  </Badge>
                </span>
              ),
            },
          ]}
        />
      </Card>
    </div>
  )
}
