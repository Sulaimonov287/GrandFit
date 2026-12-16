import clsx from 'clsx'
import { AlertTriangle, Archive, CheckCircle2, Database, Download, HardDrive, History, RotateCcw, ShieldCheck, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, PageHeader, StatCard } from '@/components/ui'
import { fmtDateTime, fromNow, num } from '@/lib/format'

const CONFIRM_WORD = 'ВОССТАНОВИТЬ'

const size = (b) => {
  if (b == null) return '—'
  const u = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ']
  let i = 0
  let v = b
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024
    i += 1
  }
  return `${num(v, v < 10 && i ? 1 : 0)} ${u[i]}`
}

/** Card header whose buttons drop under the text on phones instead of squeezing it */
function Section({ title, description, action }) {
  return (
    <div className="flex flex-col gap-3 px-5 pt-5 pb-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
        {description && <p className="mt-0.5 text-[13px] leading-snug text-slate-500">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

async function downloadBackup(name) {
  const res = await api.get(`/platform/system/backups/${name}`, { responseType: 'blob', timeout: 300000 })
  const url = URL.createObjectURL(res.data)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Restore dialog: replacing ALL data needs the word typed in, and the server keeps a copy first. */
function RestoreDialog({ target, onClose }) {
  const [word, setWord] = useState('')
  const restore = useApiMutation(
    () => {
      const form = new FormData()
      form.append('confirm', word)
      if (target.file) {
        form.append('file', target.file)
        return api.post('/platform/system/backups-upload/restore', form, { timeout: 600000 })
      }
      return api.post(`/platform/system/backups/${target.name}/restore`, form, { timeout: 600000 })
    },
    { invalidate: ['system', 'system-backups'], success: (d) => d?.detail || 'Данные восстановлены', onSuccess: onClose },
  )
  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title="Восстановить данные"
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Отмена
          </Button>
          <Button variant="danger" icon={RotateCcw} loading={restore.isPending} disabled={word.trim().toUpperCase() !== CONFIRM_WORD} onClick={() => restore.mutate()}>
            Восстановить
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-sm text-slate-600">
        <p className="rounded-xl bg-rose-50 p-3 text-rose-700">
          <b>Все текущие данные платформы</b> (клубы, пользователи, платежи, расписание) будут заменены данными из копии
          {target?.name ? ` «${target.name}»` : ` из файла «${target?.file?.name}»`}.
        </p>
        <p>Перед восстановлением сервер сам сохранит текущие данные в копию «before-restore» — их можно будет вернуть.</p>
        <p>
          Для подтверждения введите <b className="text-slate-900">{CONFIRM_WORD}</b>
        </p>
        <Input value={word} onChange={(e) => setWord(e.target.value)} placeholder={CONFIRM_WORD} autoFocus />
      </div>
    </Modal>
  )
}

export default function PlatformSystem() {
  const { data: st } = useApi('system', '/platform/system', null, { refetchInterval: 60_000 })
  const { data: backups = [], isLoading } = useApi('system-backups', '/platform/system/backups')
  const [showResolved, setShowResolved] = useState(false)
  const { data: errors = [] } = useApi('system-errors', '/platform/system/errors', { include_resolved: showResolved }, { refetchInterval: 60_000 })
  const [restoring, setRestoring] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [openError, setOpenError] = useState(null)
  const [downloading, setDownloading] = useState(null)
  const fileRef = useRef(null)

  const inv = ['system', 'system-backups', 'system-errors']
  const create = useApiMutation(() => api.post('/platform/system/backups', null, { timeout: 600000 }), { invalidate: inv, success: 'Резервная копия создана' })
  const remove = useApiMutation((name) => api.delete(`/platform/system/backups/${name}`), { invalidate: inv, success: 'Копия удалена', onSuccess: () => setRemoving(null) })
  const resolve = useApiMutation((id) => api.post(`/platform/system/errors/${id}/resolve`), { invalidate: inv, success: 'Отмечено как исправленное', onSuccess: () => setOpenError(null) })
  const clear = useApiMutation(() => api.delete('/platform/system/errors'), { invalidate: inv, success: 'Журнал очищен' })

  const download = async (name) => {
    setDownloading(name)
    try {
      await downloadBackup(name)
    } catch {
      toast.error('Не удалось скачать копию')
    } finally {
      setDownloading(null)
    }
  }

  const lastBackupOld = st?.last_backup_at && Date.now() - new Date(st.last_backup_at).getTime() > 36 * 3600 * 1000

  return (
    <div className="space-y-6">
      <PageHeader title="Система" description="Состояние сервера, резервные копии и ошибки платформы" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="База данных"
          value={st ? (st.database === 'postgresql' ? 'PostgreSQL' : 'SQLite') : '—'}
          hint={st ? `${size(st.database_size)} · ${num(st.users)} польз.` : ''}
          icon={Database}
        />
        <StatCard
          label="Последняя копия"
          value={st?.last_backup_at ? fmtDateTime(st.last_backup_at) : 'нет'}
          hint={st ? `${st.last_backup_at ? fromNow(st.last_backup_at) + ' · ' : ''}всего ${st.backups_count}, хранятся ${st.backup_keep_days} дн.` : ''}
          icon={Archive}
          tone={!st?.last_backup_at || lastBackupOld ? 'amber' : 'green'}
        />
        <StatCard label="Ошибки сегодня" value={st ? num(st.errors_today) : '—'} hint={st ? `открытых: ${st.errors_open}` : ''} icon={AlertTriangle} tone={st?.errors_open ? 'rose' : 'green'} />
        <StatCard
          label="Свободно на диске"
          value={st ? size(st.disk_free) : '—'}
          hint={st ? `из ${size(st.disk_total)} · сервер работает ${fromNow(st.started_at).replace(' назад', '')}` : ''}
          icon={HardDrive}
        />
      </div>

      {/* backups */}
      <Card>
        <Section
          title="Резервные копии"
          description={
            st && st.backup_hour < 24
              ? `Создаются автоматически каждую ночь в ${String(st.backup_hour).padStart(2, '0')}:00. Раз в неделю скачивайте свежую копию на компьютер — на случай поломки самого сервера.`
              : 'Раз в неделю скачивайте свежую копию на компьютер — на случай поломки самого сервера.'
          }
          action={
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" icon={Upload} onClick={() => fileRef.current?.click()}>
                Из файла
              </Button>
              <Button size="sm" icon={Archive} loading={create.isPending} onClick={() => create.mutate()}>
                Сделать копию
              </Button>
            </div>
          }
        />
        <input
          ref={fileRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) setRestoring({ file: f })
            e.target.value = ''
          }}
        />
        <div className="px-5 pb-5">
          {!isLoading && backups.length === 0 ? (
            <EmptyState icon={Archive} title="Копий пока нет" description="Первая появится ночью автоматически — или сделайте её сейчас." />
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
              {backups.map((b, i) => {
                const label = b.name.split('-').slice(3).join('-').replace('.zip', '')
                return (
                  <li key={b.name} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className={clsx('flex size-9 shrink-0 items-center justify-center rounded-xl', i === 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-50 text-slate-500')}>
                        <ShieldCheck className="size-4.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
                          {fmtDateTime(b.created_at)}
                          {label === 'manual' && <Badge tone="brand">вручную</Badge>}
                          {label === 'before-restore' && <Badge tone="amber">до восстановления</Badge>}
                          {!label && <Badge tone="green">ежедневная</Badge>}
                        </p>
                        <p className="text-xs text-slate-500">
                          {size(b.size)}
                          {b.rows != null && ` · ${num(b.rows)} записей`}
                          {b.uploads ? ` · ${num(b.uploads)} фото` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-1.5 self-end sm:self-auto">
                      <Button variant="secondary" size="sm" icon={Download} loading={downloading === b.name} onClick={() => download(b.name)}>
                        Скачать
                      </Button>
                      <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => setRestoring({ name: b.name })}>
                        Восстановить
                      </Button>
                      <Button variant="danger-ghost" size="icon-sm" icon={Trash2} aria-label="Удалить" onClick={() => setRemoving(b.name)} />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </Card>

      {/* errors */}
      <Card>
        <Section
          title="Журнал ошибок"
          description="Ошибки сервера собираются здесь автоматически. О новых ошибках приходит уведомление (не чаще раза в 30 минут)."
          action={
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" size="sm" icon={History} onClick={() => setShowResolved((v) => !v)}>
                {showResolved ? 'Только открытые' : 'Показать все'}
              </Button>
              {errors.length > 0 && (
                <Button variant="danger-ghost" size="sm" icon={Trash2} loading={clear.isPending} onClick={() => clear.mutate()}>
                  Очистить
                </Button>
              )}
            </div>
          }
        />
        <div className="px-5 pb-5">
          {errors.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="Ошибок нет" description="Сервер работает без сбоев." />
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
              {errors.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => setOpenError(e)} className="flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left hover:bg-slate-50">
                    <AlertTriangle className={clsx('mt-0.5 size-4 shrink-0', e.resolved ? 'text-slate-300' : 'text-rose-500')} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-800">
                        {e.error_type}: {e.message}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {e.source} · {fromNow(e.last_seen)}
                      </p>
                    </div>
                    <Badge tone={e.count > 10 ? 'red' : 'slate'}>×{num(e.count)}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {restoring && <RestoreDialog target={restoring} onClose={() => setRestoring(null)} />}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={() => remove.mutate(removing)}
        loading={remove.isPending}
        title="Удалить копию?"
        message={removing}
      />
      <Modal open={!!openError} onClose={() => setOpenError(null)} title={openError?.error_type} size="lg">
        {openError && (
          <div className="space-y-3 text-sm">
            <p className="text-slate-700">{openError.message}</p>
            <p className="text-xs text-slate-500">
              {openError.source} · впервые {fmtDateTime(openError.first_seen)} · последний раз {fmtDateTime(openError.last_seen)} · повторов: {openError.count}
            </p>
            {openError.traceback && (
              <pre className="max-h-80 overflow-auto rounded-xl bg-slate-900 p-3 text-[11px] leading-relaxed text-slate-100">{openError.traceback}</pre>
            )}
            {!openError.resolved && (
              <div className="flex justify-end">
                <Button icon={CheckCircle2} loading={resolve.isPending} onClick={() => resolve.mutate(openError.id)}>
                  Исправлено
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}
