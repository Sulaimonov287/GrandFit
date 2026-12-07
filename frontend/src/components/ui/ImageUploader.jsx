import clsx from 'clsx'
import { ImagePlus, Link2, Loader2, Star, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { api, errorMessage } from '@/api/client'

const MAX_SIDE = 1600

/** Shrink a phone photo in the browser before sending it: faster upload on mobile data. */
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return file
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
    const blob = await new Promise((res) => canvas.toBlob(res, type, 0.88))
    return blob ? new File([blob], file.name.replace(/\.\w+$/, type === 'image/png' ? '.png' : '.jpg'), { type }) : file
  } catch {
    return file // the server will still check and resize it
  }
}

/**
 * Photos of a product: pick from the computer's files or the phone's gallery / camera.
 * value: array of image URLs (the first one is the cover).
 */
export function ImageUploader({ value = [], onChange, max = 8 }) {
  const input = useRef(null)
  const [pending, setPending] = useState([]) // [{ id, preview }]
  const [link, setLink] = useState(null)
  const images = value || []
  const left = max - images.length - pending.length

  const pick = async (e) => {
    const files = [...(e.target.files || [])].slice(0, Math.max(0, left))
    e.target.value = ''
    if (!files.length) return
    const jobs = files.map((f) => ({ id: Math.random().toString(36).slice(2), file: f, preview: URL.createObjectURL(f) }))
    setPending((p) => [...p, ...jobs])
    let added = []
    await Promise.all(
      jobs.map(async (job) => {
        try {
          const form = new FormData()
          form.append('file', await shrink(job.file))
          const { data } = await api.post('/uploads/images', form, { timeout: 120000 })
          added = [...added, { id: job.id, url: data.url }]
        } catch (err) {
          toast.error(`${job.file.name}: ${errorMessage(err)}`)
        } finally {
          URL.revokeObjectURL(job.preview)
        }
      }),
    )
    // keep the order the user picked the files in
    const urls = jobs.map((j) => added.find((a) => a.id === j.id)?.url).filter(Boolean)
    onChange((cur) => [...(cur || []), ...urls].slice(0, max))
    setPending((p) => p.filter((x) => !jobs.some((j) => j.id === x.id)))
  }

  const remove = (i) => onChange((cur) => cur.filter((_, k) => k !== i))
  const makeCover = (i) => onChange((cur) => [cur[i], ...cur.filter((_, k) => k !== i)])
  const addLink = () => {
    const url = (link || '').trim()
    if (!/^https?:\/\/\S+$/i.test(url)) return toast.error('Вставьте ссылку, которая начинается с https://')
    onChange((cur) => [...(cur || []), url].slice(0, max))
    setLink(null)
  }

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {images.map((src, i) => (
          <div key={src + i} className="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
            <img src={src} alt="" className="size-full object-cover" />
            {i === 0 ? (
              <span className="absolute bottom-1.5 left-1.5 rounded-md bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">Обложка</span>
            ) : (
              <button
                type="button"
                onClick={() => makeCover(i)}
                title="Сделать обложкой"
                className="absolute bottom-1.5 left-1.5 flex size-7 cursor-pointer items-center justify-center rounded-lg bg-white/90 text-slate-700 shadow-sm transition hover:text-amber-500"
              >
                <Star className="size-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => remove(i)}
              title="Убрать фото"
              className="absolute top-1.5 right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-lg bg-white/90 text-slate-700 shadow-sm transition hover:text-rose-600"
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
        {pending.map((p) => (
          <div key={p.id} className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            <img src={p.preview} alt="" className="size-full object-cover opacity-50" />
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 className="size-6 animate-spin text-slate-700" />
            </div>
          </div>
        ))}
        {left > 0 && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className={clsx(
              'flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-white px-2 text-center text-slate-500 transition',
              'hover:border-brand-400 hover:bg-brand-50/40 hover:text-brand-600 active:scale-[0.98]',
            )}
          >
            <ImagePlus className="size-6" />
            <span className="text-xs leading-tight font-medium">Добавить фото</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={pick} />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-500">
        <span>
          {images.length}/{max} · с компьютера или из галереи телефона. Первое фото — обложка
        </span>
        {link === null && left > 0 && (
          <button type="button" onClick={() => setLink('')} className="inline-flex cursor-pointer items-center gap-1 font-medium text-brand-600 hover:underline">
            <Link2 className="size-3.5" /> По ссылке
          </button>
        )}
      </div>
      {link !== null && (
        <div className="flex gap-2">
          <input
            autoFocus
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addLink()
              }
            }}
            placeholder="https://…/photo.jpg"
            className="input min-w-0 flex-1"
          />
          <button type="button" onClick={addLink} className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Добавить
          </button>
          <button type="button" onClick={() => setLink(null)} className="cursor-pointer px-2 text-slate-400 hover:text-slate-600" title="Отмена">
            <X className="size-4" />
          </button>
        </div>
      )}
    </div>
  )
}
