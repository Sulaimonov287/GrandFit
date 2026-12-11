import clsx from 'clsx'
import { Backpack, Dumbbell, Footprints, HandFist, Milk, Shirt, Volleyball, Waves } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/auth/AuthContext'

export const LOGIN_FIRST = 'Сначала войдите в систему'

/**
 * Guests may only look. Every action (cart, favorites, buying) calls this first:
 * returns true for a signed-in user, otherwise shows «Сначала войдите в систему» with a «Войти» button.
 */
export function useLoginRequired() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  return useCallback(() => {
    if (user) return true
    toast.error(LOGIN_FIRST, {
      id: 'login-first',
      description: 'Без входа можно только смотреть товары, клубы и тренеров.',
      action: { label: 'Войти', onClick: () => navigate('/login', { state: { from: location } }) },
    })
    return false
  }, [user, navigate, location])
}

/** Category look: icon + gradient used when a product has no photo. */
export const CATEGORY_META = {
  combat: { icon: HandFist, from: '#ef4444', to: '#7f1d1d' },
  football: { icon: Volleyball, from: '#22c55e', to: '#14532d' },
  swimming: { icon: Waves, from: '#0ea5e9', to: '#0c4a6e' },
  fitness: { icon: Dumbbell, from: '#a855f7', to: '#4c1d95' },
  clothing: { icon: Shirt, from: '#f59e0b', to: '#78350f' },
  shoes: { icon: Footprints, from: '#64748b', to: '#0f172a' },
  nutrition: { icon: Milk, from: '#14b8a6', to: '#134e4a' },
  accessories: { icon: Backpack, from: '#ec4899', to: '#831843' },
}

export const ORDER_STATUS = {
  new: ['amber', 'Новый'],
  paid: ['sky', 'Оплачен'],
  ready: ['violet', 'Готов к выдаче'],
  completed: ['green', 'Получен'],
  cancelled: ['slate', 'Отменён'],
}

export const CATEGORY_OPTIONS = [
  ['combat', 'Единоборства'],
  ['football', 'Футбол'],
  ['swimming', 'Плавание'],
  ['fitness', 'Фитнес и тренажёры'],
  ['clothing', 'Одежда и форма'],
  ['shoes', 'Обувь'],
  ['nutrition', 'Спортивное питание'],
  ['accessories', 'Аксессуары'],
].map(([value, label]) => ({ value, label }))
export const CATEGORY_LABEL = Object.fromEntries(CATEGORY_OPTIONS.map((c) => [c.value, c.label]))

/** Moderation status of a product proposed by a club member. */
export const PRODUCT_STATUS = {
  pending: ['amber', 'На проверке'],
  approved: ['green', 'Опубликован'],
  rejected: ['red', 'Отклонён'],
}

/** Product form (EntityForm config) — used by club members and by the club administration. */
export const PRODUCT_FIELDS = [
  { name: 'name', label: 'Название', required: true, span: 2, placeholder: 'Боксёрские перчатки Pro' },
  { name: 'category', label: 'Категория', type: 'select', required: true, options: CATEGORY_OPTIONS },
  { name: 'brand', label: 'Бренд', placeholder: 'Everlast' },
  { name: 'price', label: 'Цена, TJS', type: 'number', required: true },
  { name: 'old_price', label: 'Старая цена', type: 'number', hint: 'Для показа скидки' },
  { name: 'stock', label: 'Количество, шт.', type: 'number', required: true, default: 1 },
  { name: 'sku', label: 'Артикул' },
  { name: 'sizes', label: 'Размеры', type: 'tags', span: 2, placeholder: '10 oz, 12 oz, 14 oz  или  S, M, L', hint: 'Через запятую. Пусто — товар без размеров' },
  { name: 'images', label: 'Фото товара', type: 'images', span: 2, max: 8 },
  { name: 'description', label: 'Описание', type: 'textarea', span: 2, rows: 4, placeholder: 'Состояние, материал, для кого подходит…' },
  { name: 'is_active', label: 'Показывать в маркетплейсе', type: 'checkbox', default: true },
]

export const fmtPrice =(v, currency = 'TJS') => `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Number(v || 0))} ${currency}`

export function ProductImage({ product, className, iconClass = 'size-14' }) {
  const meta = CATEGORY_META[product.category] || CATEGORY_META.accessories
  const src = product.images?.[0] || product.image
  if (src) return <img src={src} alt={product.name} className={clsx('object-cover', className)} loading="lazy" />
  const Icon = meta.icon
  return (
    <div className={clsx('relative flex items-center justify-center overflow-hidden', className)} style={{ background: `linear-gradient(135deg, ${meta.from}, ${meta.to})` }}>
      <div className="absolute -top-6 -right-6 size-24 rounded-full bg-white/10" />
      <div className="absolute -bottom-8 -left-4 size-28 rounded-full bg-black/10" />
      <Icon className={clsx('relative text-white/90 drop-shadow', iconClass)} strokeWidth={1.5} />
    </div>
  )
}

function useStored(key, initial) {
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null') ?? initial
    } catch {
      return initial
    }
  }
  const [value, setValue] = useState(read)
  useEffect(() => {
    const sync = (e) => e.key === key && setValue(read())
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const save = useCallback(
    (updater) =>
      setValue((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater
        try {
          localStorage.setItem(key, JSON.stringify(next))
        } catch {
          /* private mode: keep in memory */
        }
        return next
      }),
    [key],
  )
  return [value, save]
}

/** Cart lives in the browser so guests can shop without an account. Line = product + size. */
export function useCart() {
  const [lines, setLines] = useStored('gf_cart', [])
  const loginRequired = useLoginRequired()
  const keyOf = (l) => `${l.product_id}|${l.size || ''}`
  return {
    lines,
    count: lines.reduce((s, l) => s + l.qty, 0),
    /** returns false (and asks to sign in) for a guest */
    add: (product, size, qty = 1) =>
      loginRequired() &&
      (setLines((ls) => {
        const k = `${product.id}|${size || ''}`
        const found = ls.find((l) => keyOf(l) === k)
        if (found) return ls.map((l) => (keyOf(l) === k ? { ...l, qty: Math.min(20, l.qty + qty) } : l))
        return [...ls, { product_id: product.id, size: size || null, qty }]
      }),
      true),
    setQty: (line, qty) => setLines((ls) => (qty <= 0 ? ls.filter((l) => keyOf(l) !== keyOf(line)) : ls.map((l) => (keyOf(l) === keyOf(line) ? { ...l, qty: Math.min(20, qty) } : l)))),
    removeMany: (keys) => setLines((ls) => ls.filter((l) => !keys.includes(keyOf(l)))),
    clear: () => setLines([]),
    keyOf,
  }
}

export function useFavorites() {
  const [ids, setIds] = useStored('gf_shop_favorites', [])
  const loginRequired = useLoginRequired()
  return {
    ids,
    has: (id) => ids.includes(id),
    toggle: (id) => loginRequired() && setIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])),
  }
}

export function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition',
        active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900',
      )}
    >
      {children}
    </button>
  )
}
