import clsx from 'clsx'
import { Copy, Medal, Plus, Settings2, Trash2, Trophy } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '@/api/client'
import { useApi, useApiMutation } from '@/api/hooks'
import { useRefs } from '@/api/refs'
import { Avatar, Badge, Button, Card, DataTable, EmptyState, Field, Input, Modal, PageHeader, Select, Tabs } from '@/components/ui'
import { SPORT_TYPES, toOptions } from '@/lib/constants'
import { fmtDate, isoDate, num } from '@/lib/format'

const AGG = [
  { value: 'sum', label: 'Сумма' },
  { value: 'max', label: 'Максимум' },
  { value: 'min', label: 'Минимум' },
  { value: 'avg', label: 'Среднее' },
  { value: 'last', label: 'Последнее' },
]

function RecordModal({ open, onClose, templates }) {
  const refs = useRefs()
  const [templateId, setTemplateId] = useState('')
  const [groupId, setGroupId] = useState('')
  const [day, setDay] = useState(isoDate())
  const [values, setValues] = useState({}) // { athleteId: { key: value } }
  const { data: group } = useApi('groups', groupId ? `/groups/${groupId}` : null)
  const template = templates.find((t) => t.id === Number(templateId))

  useEffect(() => {
    if (open && !templateId && templates.length) setTemplateId(String(templates[0].id))
  }, [open, templates, templateId])

  const save = useApiMutation(
    async (rows) => {
      for (const r of rows) await api.post('/stats/records', r)
      return { data: rows.length }
    },
    {
      invalidate: ['stats'],
      success: (n) => `Сохранено записей: ${n}`,
      onSuccess: () => {
        setValues({})
        onClose()
      },
    },
  )

  const submit = () => {
    const rows = Object.entries(values)
      .map(([athleteId, vals]) => ({
        athlete_id: Number(athleteId),
        template_id: Number(templateId),
        recorded_on: day,
        values: Object.fromEntries(Object.entries(vals).filter(([, v]) => v !== '' && v != null)),
      }))
      .filter((r) => Object.keys(r.values).length)
    save.mutate(rows)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Внести статистику"
      description="Выберите шаблон и группу — заполните показатели сразу для всех"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Отмена
          </Button>
          <Button onClick={submit} loading={save.isPending} disabled={!template || !group}>
            Сохранить
          </Button>
        </>
      }
    >
      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Шаблон метрик">
          <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)} options={templates.map((t) => ({ value: t.id, label: t.name }))} />
        </Field>
        <Field label="Группа">
          <Select value={groupId} onChange={(e) => setGroupId(e.target.value)} placeholder="Выберите группу" options={refs.groupOptions} />
        </Field>
        <Field label="Дата">
          <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
      </div>
      {template && group && (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="sticky left-0 bg-slate-50 px-3 py-2.5 text-left text-xs font-semibold text-slate-500">Спортсмен</th>
                {template.metrics.map((m) => (
                  <th key={m.key} className="px-2 py-2.5 text-left text-xs font-semibold whitespace-nowrap text-slate-500">
                    {m.label}
                    {m.unit && <span className="font-normal text-slate-400"> ({m.unit})</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {group.members.map((mem) => (
                <tr key={mem.athlete_id}>
                  <td className="sticky left-0 bg-white px-3 py-2 font-medium whitespace-nowrap text-slate-800">{mem.athlete.full_name}</td>
                  {template.metrics.map((m) => (
                    <td key={m.key} className="px-2 py-1.5">
                      <input
                        type={m.type === 'number' ? 'number' : 'text'}
                        step="any"
                        value={values[mem.athlete_id]?.[m.key] ?? ''}
                        onChange={(e) =>
                          setValues((v) => ({ ...v, [mem.athlete_id]: { ...v[mem.athlete_id], [m.key]: e.target.value } }))
                        }
                        className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 text-sm outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}

const EMPTY_METRIC = { key: '', label: '', type: 'number', unit: '', higher_is_better: true }

function TemplateEditor({ open, onClose, initial }) {
  const refs = useRefs()
  const [form, setForm] = useState(null)
  useEffect(() => {
    if (open) setForm(initial || { name: '', sport_type: 'other', direction_id: '', metrics: [{ ...EMPTY_METRIC }] })
  }, [open, initial])

  const save = useApiMutation(
    (body) => (initial?.id ? api.patch(`/stats/templates/${initial.id}`, body) : api.post('/stats/templates', body)),
    { invalidate: ['stats-templates'], success: 'Шаблон сохранён', onSuccess: onClose },
  )
  if (!form) return null
  const setMetric = (i, k, v) => setForm((f) => ({ ...f, metrics: f.metrics.map((m, j) => (j === i ? { ...m, [k]: v } : m)) }))

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={initial?.id ? 'Редактирование шаблона' : 'Новый шаблон метрик'}
      description="Создайте свои показатели — например «Удары в минуту» для бокса или «Сейвы» для вратарей"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Отмена
          </Button>
          <Button
            loading={save.isPending}
            onClick={() =>
              save.mutate({
                ...form,
                direction_id: form.direction_id ? Number(form.direction_id) : null,
                metrics: form.metrics.map((m) => ({ ...m, unit: m.unit || null })),
              })
            }
          >
            Сохранить
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Название" className="sm:col-span-3">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Тип спорта">
          <Select value={form.sport_type} onChange={(e) => setForm({ ...form, sport_type: e.target.value })} options={toOptions(SPORT_TYPES)} disabled={!!initial?.id} />
        </Field>
        <Field label="Направление" className="sm:col-span-2">
          <Select value={form.direction_id ?? ''} onChange={(e) => setForm({ ...form, direction_id: e.target.value })} placeholder="Любое" options={refs.directionOptions} />
        </Field>
      </div>
      <p className="mt-6 mb-2 text-sm font-semibold text-slate-800">Показатели</p>
      <div className="space-y-2">
        {form.metrics.map((m, i) => (
          <div key={i} className="grid grid-cols-12 items-center gap-2 rounded-xl bg-slate-50 p-2">
            <input
              placeholder="key (latin)"
              value={m.key}
              onChange={(e) => setMetric(i, 'key', e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
              className="input col-span-3 py-2 font-mono text-xs"
            />
            <input placeholder="Название" value={m.label} onChange={(e) => setMetric(i, 'label', e.target.value)} className="input col-span-4 py-2" />
            <select value={m.type} onChange={(e) => setMetric(i, 'type', e.target.value)} className="input col-span-2 py-2">
              <option value="number">Число</option>
              <option value="text">Текст</option>
              <option value="boolean">Да/Нет</option>
            </select>
            <input placeholder="ед." value={m.unit || ''} onChange={(e) => setMetric(i, 'unit', e.target.value)} className="input col-span-2 py-2" />
            <button
              onClick={() => setForm((f) => ({ ...f, metrics: f.metrics.filter((_, j) => j !== i) }))}
              className="col-span-1 flex cursor-pointer justify-center text-slate-400 hover:text-rose-600"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
      </div>
      <Button
        className="mt-3"
        size="sm"
        variant="secondary"
        icon={Plus}
        onClick={() => setForm((f) => ({ ...f, metrics: [...f.metrics, { ...EMPTY_METRIC }] }))}
      >
        Добавить показатель
      </Button>
    </Modal>
  )
}

function Leaderboard({ templates }) {
  const refs = useRefs()
  const [templateId, setTemplateId] = useState('')
  const template = templates.find((t) => t.id === Number(templateId)) || templates[0]
  const numeric = useMemo(() => template?.metrics.filter((m) => m.type === 'number') || [], [template])
  const [metric, setMetric] = useState('')
  const [agg, setAgg] = useState('sum')
  const [groupId, setGroupId] = useState('')
  const metricKey = numeric.find((m) => m.key === metric)?.key || numeric[0]?.key
  const meta = numeric.find((m) => m.key === metricKey)

  const { data: rows = [], isLoading } = useApi('stats', template && metricKey ? '/stats/leaderboard' : null, {
    template_id: template?.id,
    metric: metricKey,
    agg,
    group_id: groupId || undefined,
    limit: 30,
  })

  return (
    <Card>
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row">
        <div className="lg:w-56">
          <Select
            value={template?.id ?? ''}
            onChange={(e) => {
              setTemplateId(e.target.value)
              setMetric('')
            }}
            options={templates.map((t) => ({ value: t.id, label: t.name }))}
          />
        </div>
        <div className="lg:w-56">
          <Select value={metricKey ?? ''} onChange={(e) => setMetric(e.target.value)} options={numeric.map((m) => ({ value: m.key, label: m.label }))} />
        </div>
        <div className="lg:w-40">
          <Select value={agg} onChange={(e) => setAgg(e.target.value)} options={AGG} />
        </div>
        <div className="lg:w-52">
          <Select value={groupId} onChange={(e) => setGroupId(e.target.value)} placeholder="Все группы" options={refs.groupOptions} />
        </div>
      </div>
      <DataTable
        loading={isLoading}
        rows={rows.map((r, i) => ({ ...r, place: i + 1, id: r.athlete.id }))}
        empty={<EmptyState icon={Trophy} title="Нет данных для рейтинга" />}
        columns={[
          {
            key: 'place',
            header: '#',
            mobileLabel: 'Место',
            render: (r) => (
              <span
                className={clsx(
                  'flex size-7 items-center justify-center rounded-full text-xs font-bold',
                  r.place === 1
                    ? 'bg-amber-100 text-amber-700'
                    : r.place === 2
                      ? 'bg-slate-200 text-slate-700'
                      : r.place === 3
                        ? 'bg-orange-100 text-orange-700'
                        : 'bg-slate-100 text-slate-600',
                )}
              >
                {r.place <= 3 ? <Medal className="size-3.5" /> : r.place}
              </span>
            ),
          },
          {
            key: 'athlete',
            header: 'Спортсмен',
            mobilePrimary: true,
            render: (r) => (
              <div className="flex items-center gap-3">
                <Avatar name={r.athlete.full_name} size="sm" />
                <span className="font-medium text-slate-900">{r.athlete.full_name}</span>
              </div>
            ),
          },
          { key: 'records', header: 'Записей', align: 'right' },
          {
            key: 'value',
            header: meta?.label || 'Значение',
            align: 'right',
            render: (r) => (
              <span className="font-bold text-slate-900 tabular-nums">
                {num(r.value, 2)} <span className="font-normal text-slate-400">{meta?.unit}</span>
              </span>
            ),
          },
        ]}
      />
    </Card>
  )
}

export default function Stats() {
  const [tab, setTab] = useState('leaderboard')
  const [recording, setRecording] = useState(false)
  const [editing, setEditing] = useState(null)
  const { data: templates = [] } = useApi('stats-templates', '/stats/templates')
  const { data: records = [] } = useApi('stats', '/stats/records', { limit: 50 }, { enabled: tab === 'records' })
  const { data: athletes = [] } = useApi('athletes', '/athletes', null, { enabled: tab === 'records' })
  const athleteName = Object.fromEntries(athletes.map((a) => [a.id, a.full_name]))
  const templateById = Object.fromEntries(templates.map((t) => [t.id, t]))
  const clone = useApiMutation((id) => api.post(`/stats/templates/${id}/clone`), { invalidate: ['stats-templates'], success: 'Копия создана' })
  const del = useApiMutation((id) => api.delete(`/stats/templates/${id}`), { invalidate: ['stats-templates'], success: 'Удалено' })
  const delRecord = useApiMutation((id) => api.delete(`/stats/records/${id}`), { invalidate: ['stats'] })

  return (
    <div>
      <PageHeader
        title="Спортивная статистика"
        description="Динамические метрики под любой вид спорта"
        actions={
          <>
            <Button variant="secondary" icon={Settings2} onClick={() => setEditing({})}>
              Свой шаблон
            </Button>
            <Button icon={Plus} onClick={() => setRecording(true)}>
              Внести показатели
            </Button>
          </>
        }
      />
      <Tabs
        className="mb-6"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'leaderboard', label: 'Рейтинг' },
          { value: 'records', label: 'Последние записи' },
          { value: 'templates', label: 'Шаблоны метрик', count: templates.length },
        ]}
      />

      {tab === 'leaderboard' && templates.length > 0 && <Leaderboard templates={templates} />}

      {tab === 'records' && (
        <Card>
          <DataTable
            dense
            rows={records}
            columns={[
              { key: 'recorded_on', header: 'Дата', render: (r) => fmtDate(r.recorded_on) },
              { key: 'athlete', header: 'Спортсмен', render: (r) => athleteName[r.athlete_id] || `#${r.athlete_id}` },
              { key: 'template', header: 'Шаблон', render: (r) => <Badge>{templateById[r.template_id]?.name}</Badge> },
              {
                key: 'values',
                header: 'Показатели',
                render: (r) => (
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(r.values).map(([k, v]) => {
                      const m = templateById[r.template_id]?.metrics.find((x) => x.key === k)
                      return (
                        <span key={k} className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                          {m?.label || k}: <b>{typeof v === 'number' ? num(v, 2) : String(v)}</b>
                          {m?.unit ? ` ${m.unit}` : ''}
                        </span>
                      )
                    })}
                  </div>
                ),
              },
              {
                key: 'x',
                header: '',
                align: 'right',
                render: (r) => <Button size="icon-sm" variant="danger-ghost" icon={Trash2} onClick={() => delRecord.mutate(r.id)} />,
              },
            ]}
          />
        </Card>
      )}

      {tab === 'templates' && (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((t) => (
            <Card key={t.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{t.name}</p>
                  <p className="text-xs text-slate-500">{t.description || SPORT_TYPES[t.sport_type]}</p>
                </div>
                {t.is_global ? <Badge tone="brand">Системный</Badge> : <Badge tone="violet">Свой</Badge>}
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {t.metrics.map((m) => (
                  <span key={m.key} className="rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-600">
                    {m.label}
                    {m.unit && <span className="text-slate-400"> · {m.unit}</span>}
                  </span>
                ))}
              </div>
              <div className="mt-auto flex justify-end gap-1 pt-4">
                <Button size="sm" variant="ghost" icon={Copy} onClick={() => clone.mutate(t.id)}>
                  Копия
                </Button>
                {!t.is_global && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(t)}>
                      Изменить
                    </Button>
                    <Button size="sm" variant="danger-ghost" icon={Trash2} onClick={() => del.mutate(t.id)} />
                  </>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <RecordModal open={recording} onClose={() => setRecording(false)} templates={templates} />
      <TemplateEditor open={!!editing} onClose={() => setEditing(null)} initial={editing?.id ? editing : null} />
    </div>
  )
}
