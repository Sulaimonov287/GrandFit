import clsx from 'clsx'
import { useState } from 'react'
import { Button } from './Button'
import { Checkbox, Field, Input, Select, Textarea } from './Form'
import { ImageUploader } from './ImageUploader'
import { Modal } from './Modal'

/**
 * Config-driven form. Field types: text | email | password | number | date | datetime | time |
 * textarea | select | multiselect | checkbox | color | tags | images (photo upload)
 *
 * fields: [{ name, label, type, required, options, placeholder, hint, span: 2, hidden?(values) }]
 */
function normalize(fields, values) {
  const out = {}
  for (const f of fields) {
    if (f.hidden?.(values) || f.readOnly) continue
    let v = values[f.name]
    if (f.type === 'number') v = v === '' || v == null ? null : Number(v)
    else if (f.type === 'select') v = v === '' || v == null ? null : f.numeric ? Number(v) : v
    else if (f.type === 'tags') v = typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v || []
    else if (f.type === 'checkbox') v = !!v
    else if (f.type === 'multiselect') v = (v || []).map(Number)
    else if (f.type === 'images') v = v || []
    else if (typeof v === 'string') v = v.trim() === '' ? null : v
    out[f.name] = v
  }
  return out
}

function initial(fields, values = {}) {
  const out = {}
  for (const f of fields) {
    let v = values[f.name] ?? f.default
    if (f.type === 'tags' && Array.isArray(v)) v = v.join(', ')
    if (f.type === 'datetime' && v) v = String(v).slice(0, 16)
    if (f.type === 'checkbox') v = v ?? false
    // a required select shows its first option, so it must also hold it (else '' is sent)
    if (f.type === 'select' && f.required && (v == null || v === '') && f.options?.length) v = f.options[0].value
    if (f.type === 'multiselect' || f.type === 'images') v = v ?? []
    out[f.name] = v ?? ''
  }
  return out
}

export function EntityForm({ fields, initialValues, onSubmit, loading, submitText = 'Сохранить', onCancel, id }) {
  const [values, setValues] = useState(() => initial(fields, initialValues))
  const set = (name, v) => setValues((s) => ({ ...s, [name]: typeof v === 'function' ? v(s[name]) : v }))

  const submit = (e) => {
    e.preventDefault()
    onSubmit(normalize(fields, values))
  }

  return (
    <form id={id} onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        if (f.hidden?.(values)) return null
        const common = {
          id: `f-${f.name}`,
          required: f.required,
          placeholder: f.placeholder,
          disabled: f.disabled,
          value: values[f.name] ?? '',
          onChange: (e) => set(f.name, e.target.value),
        }
        let control
        switch (f.type) {
          case 'textarea':
            control = <Textarea {...common} rows={f.rows || 3} />
            break
          case 'select':
            control = <Select {...common} options={f.options || []} placeholder={f.required ? undefined : (f.placeholder ?? '—')} />
            break
          case 'checkbox':
            control = (
              <Checkbox
                label={f.checkboxLabel || f.label}
                description={f.hint}
                checked={values[f.name]}
                onChange={(v) => set(f.name, v)}
              />
            )
            break
          case 'multiselect':
            control = (
              <div className="flex flex-wrap gap-2">
                {(f.options || []).map((o) => {
                  const selected = (values[f.name] || []).map(Number).includes(Number(o.value))
                  return (
                    <button
                      type="button"
                      key={o.value}
                      onClick={() =>
                        set(
                          f.name,
                          selected
                            ? values[f.name].filter((x) => Number(x) !== Number(o.value))
                            : [...(values[f.name] || []), Number(o.value)],
                        )
                      }
                      className={clsx(
                        'cursor-pointer rounded-lg border px-3 py-1.5 text-[13px] font-medium transition',
                        selected
                          ? 'border-brand-300 bg-brand-50 text-brand-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                      )}
                    >
                      {o.label}
                    </button>
                  )
                })}
                {!f.options?.length && <span className="text-sm text-slate-400">Нет вариантов</span>}
              </div>
            )
            break
          case 'images':
            control = <ImageUploader value={values[f.name]} onChange={(v) => set(f.name, v)} max={f.max} />
            break
          case 'color':
            control = (
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={values[f.name] || '#6366f1'}
                  onChange={(e) => set(f.name, e.target.value)}
                  className="h-10 w-14 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
                />
                <Input {...common} className="font-mono" />
              </div>
            )
            break
          default:
            control = (
              <Input
                {...common}
                type={f.type === 'datetime' ? 'datetime-local' : f.type === 'tags' ? 'text' : f.type || 'text'}
                step={f.step}
                min={f.min}
              />
            )
        }
        return (
          <Field
            key={f.name}
            label={f.type === 'checkbox' ? null : f.label}
            hint={f.type === 'checkbox' ? null : f.hint}
            required={f.required}
            className={clsx(f.span === 2 || ['textarea', 'multiselect', 'images'].includes(f.type) ? 'sm:col-span-2' : '')}
          >
            {control}
          </Field>
        )
      })}
      {onCancel !== undefined && (
        <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
          {onCancel && (
            <Button variant="secondary" onClick={onCancel}>
              Отмена
            </Button>
          )}
          <Button type="submit" loading={loading}>
            {submitText}
          </Button>
        </div>
      )}
    </form>
  )
}

/** Modal + EntityForm for create/edit dialogs. */
export function FormModal({ open, onClose, title, description, fields, initialValues, onSubmit, loading, submitText, size }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size={size}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" form="entity-form" loading={loading}>
            {submitText || 'Сохранить'}
          </Button>
        </>
      }
    >
      {open && <EntityForm id="entity-form" fields={fields} initialValues={initialValues} onSubmit={onSubmit} />}
    </Modal>
  )
}
