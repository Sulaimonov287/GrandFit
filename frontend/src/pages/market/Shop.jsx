import '@fontsource-variable/plus-jakarta-sans'
import clsx from 'clsx'
import { Heart, LogIn, Minus, Plus, Search, ShieldCheck, ShoppingBag, ShoppingCart, SlidersHorizontal, Store, Trash2, Truck, UserRound, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api, errorMessage } from '@/api/client'
import { useApi } from '@/api/hooks'
import { useAuth } from '@/auth/AuthContext'
import { Logo } from '@/components/layout/Logo'
import { SignedInAs } from '@/components/layout/PublicHeader'
import { Button, Card, EmptyState, Field, Input, Modal, Select, Spinner, Switch, Textarea, ScrollRow } from '@/components/ui'
import { goToCheckout, PaymentChooser } from '@/pages/cabinet/OnlinePay'
import { CATEGORY_META, Chip, fmtPrice, ProductImage, useCart, useFavorites, useLoginRequired } from './common'

const SORTS = [
  { value: 'popular', label: 'Популярные' },
  { value: 'new', label: 'Новинки' },
  { value: 'price_asc', label: 'Сначала дешевле' },
  { value: 'price_desc', label: 'Сначала дороже' },
]
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false))
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`)

export function Stock({ stock, big }) {
  const cls = big ? 'text-sm' : 'text-xs'
  if (stock <= 0) return <span className={clsx(cls, 'font-medium text-rose-600')}>Нет в наличии</span>
  if (stock <= 3) return <span className={clsx(cls, 'font-medium text-amber-600')}>Осталось {stock} шт.</span>
  return <span className={clsx(cls, 'font-medium text-emerald-600')}>В наличии{big ? `: ${stock} шт.` : ''}</span>
}

export function PriceTag({ p, big }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className={clsx('font-extrabold text-slate-900', big ? 'text-4xl' : 'text-lg')}>{fmtPrice(p.price)}</span>
      {p.old_price > p.price && <s className={clsx('text-slate-400', big ? 'text-lg' : 'text-xs')}>{fmtPrice(p.old_price)}</s>}
    </div>
  )
}

/** Shared marketplace header: catalog page and product page. */
export function ShopHeader({ q, onSearch, favActive, onFavToggle, favCount = 0, cartCount = 0, onCart }) {
  const { user, logout } = useAuth()
  const loginRequired = useLoginRequired()
  const navigate = useNavigate()
  const [local, setLocal] = useState(q ?? '')
  const value = onSearch ? q : local
  const change = (v) => (onSearch ? onSearch(v) : setLocal(v))
  const submit = (e) => {
    e.preventDefault()
    if (!onSearch) navigate(`/market?q=${encodeURIComponent(local)}`)
  }
  return (
    <header className="sticky top-0 z-30 border-b border-white/5 bg-night-950 text-white">
      <form onSubmit={submit} className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
        <Link to="/market" className="shrink-0"><Logo dark /></Link>
        <span className="hidden rounded-full border border-white/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-wider text-amber-300 uppercase md:inline">Marketplace</span>
        <Link to="/clubs" className="hidden text-sm font-medium text-slate-400 hover:text-white xl:block">Клубы</Link>
        <Link to="/trainers" className="hidden text-sm font-medium text-slate-400 hover:text-white xl:block">Тренеры</Link>
        <div className="relative mx-2 hidden flex-1 sm:block">
          <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
          <input value={value} onChange={(e) => change(e.target.value)} placeholder="Перчатки, мяч, очки для плавания…" className="h-11 w-full rounded-xl border border-white/10 bg-white/5 pr-4 pl-10 text-sm text-white placeholder:text-slate-400 focus:border-white/30 focus:outline-none" />
        </div>
        <div className="ml-auto flex items-center gap-2">
          {onFavToggle && (
            <button type="button" onClick={() => loginRequired() && onFavToggle()} title="Избранное" className={clsx('relative flex size-11 cursor-pointer items-center justify-center rounded-xl', favActive ? 'bg-white text-rose-500' : 'bg-white/5 text-white hover:bg-white/10')}>
              <Heart className={clsx('size-5', favActive && 'fill-rose-500')} />
              {favCount > 0 && <span className="absolute -top-1 -right-1 rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white">{favCount}</span>}
            </button>
          )}
          <button type="button" onClick={() => loginRequired() && onCart()} className="relative flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-900">
            <ShoppingCart className="size-5" /> <span className="hidden sm:inline">Корзина</span>
            {cartCount > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-[11px] font-bold text-white">{cartCount}</span>}
          </button>
          {user ? (
            <>
              {user.club_id && user.role !== 'home_athlete' && <Link to="/my-products" className="hidden rounded-xl bg-white/5 px-4 py-2.5 text-sm font-medium hover:bg-white/10 xl:block">Продать товар</Link>}
              <SignedInAs user={user} onLogout={logout} />
            </>
          ) : (
            <Link to="/login" title="Войти" className="flex h-11 items-center gap-2 rounded-xl bg-white/5 px-3 text-sm font-medium hover:bg-white/10 md:px-4">
              <LogIn className="size-5 md:hidden" /> <span className="hidden md:inline">Войти</span>
            </Link>
          )}
        </div>
      </form>
      <div className="px-4 pb-3 sm:hidden">
        <form onSubmit={submit}>
          <input value={value} onChange={(e) => change(e.target.value)} placeholder="Поиск товаров…" className="h-10 w-full rounded-xl border border-white/10 bg-white/5 px-4 text-sm text-white placeholder:text-slate-400" />
        </form>
      </div>
    </header>
  )
}

// ---------------------------------------------------------------- product card (opens the product page)
export function ProductCard({ p, fav, onFav, onQuickAdd }) {
  const navigate = useNavigate()
  const href = `/market/product/${p.id}`
  return (
    <Card className="group relative flex h-full flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
      <Link to={href} className="relative block">
        <ProductImage product={p} className="aspect-square w-full transition duration-300 group-hover:scale-[1.03]" />
        {p.discount_percent > 0 && <span className="absolute top-3 left-3 rounded-lg bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">−{p.discount_percent}%</span>}
        {p.stock <= 0 && <span className="absolute inset-x-0 bottom-0 bg-slate-900/70 py-1.5 text-center text-xs font-semibold text-white">Нет в наличии</span>}
      </Link>
      {onFav && (
        <button
          onClick={() => onFav(p.id)}
          title={fav ? 'Убрать из избранного' : 'В избранное'}
          className="absolute top-3 right-3 flex size-9 cursor-pointer items-center justify-center rounded-full bg-white/90 shadow transition hover:scale-105"
        >
          <Heart className={clsx('size-4.5', fav ? 'fill-rose-500 text-rose-500' : 'text-slate-600')} />
        </button>
      )}
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <p className="truncate text-[11px] font-semibold tracking-wide text-slate-400 uppercase">{p.brand || p.category_label}</p>
        <Link to={href} className="mt-0.5 line-clamp-2 font-semibold text-slate-900 hover:text-brand-700">{p.name}</Link>
        <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Store className="size-3.5 shrink-0" /> <span className="truncate">{p.seller.name}</span></p>
        {p.seller_person && <p className="flex items-center gap-1 text-xs text-slate-400"><UserRound className="size-3.5" /> продаёт {p.seller_person}</p>}
        <div className="mt-auto pt-3">
          <PriceTag p={p} />
          {/* narrow phone cards: stock on its own line, full-width button */}
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Stock stock={p.stock} />
            <Button size="sm" icon={ShoppingCart} className="w-full sm:w-auto" disabled={p.stock <= 0} onClick={() => (p.sizes.length || !onQuickAdd ? navigate(href) : onQuickAdd(p))}>
              {p.sizes.length ? 'Выбрать' : 'В корзину'}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  )
}

// ---------------------------------------------------------------- cart + checkout
function CheckoutModal({ group, onClose, onDone }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { data: methods } = useApi('pay-methods', '/public/shop/payment-methods')
  const [f, setF] = useState({ buyer_name: user?.full_name || '', phone: user?.phone || '', email: user?.email || '', delivery: 'pickup', address: '', comment: '', payment: 'card' })
  const [pay, setPay] = useState({ provider: '', method: 'card', phone: '' })
  const [busy, setBusy] = useState(false)
  const [key] = useState(newKey)
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }))
  const provider = pay.provider || methods?.providers[0]?.code

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const body = {
        ...clean({ buyer_name: f.buyer_name, phone: f.phone, email: f.email, comment: f.comment }),
        delivery: f.delivery,
        address: f.delivery === 'courier' ? f.address : null,
        payment: f.payment,
        provider: f.payment === 'card' ? provider : null,
        pay_method: pay.method,
        wallet_phone: pay.method === 'phone' ? pay.phone || null : null,
        items: group.lines.map((l) => ({ product_id: l.product_id, size: l.size, qty: l.qty })),
      }
      const { data } = await api.post('/public/shop/orders', body, { headers: { 'Idempotency-Key': key } })
      onDone(group)
      goToCheckout(navigate, data.checkout_url || `/market/order/${data.token}`)
    } catch (err) {
      toast.error(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Modal open={!!group} onClose={onClose} title={`Оформление заказа · ${group.seller.name}`} description={`${group.count} шт. на ${fmtPrice(group.total)}`}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Имя" required><Input required minLength={2} value={f.buyer_name} onChange={(e) => set('buyer_name', e.target.value)} /></Field>
          <Field label="Телефон" required><Input required minLength={5} value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+992 …" /></Field>
        </div>
        <Field label="Email" hint="Необязательно"><Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Получение">
          <div className="grid grid-cols-2 gap-2">
            {[['pickup', Store, 'Самовывоз', group.seller.address || 'в клубе'], ['courier', Truck, 'Доставка', 'стоимость уточнит клуб']].map(([v, Icon, label, hint]) => (
              <button key={v} type="button" onClick={() => set('delivery', v)} className={clsx('cursor-pointer rounded-xl border-2 p-3 text-left', f.delivery === v ? 'border-slate-900' : 'border-slate-200')}>
                <p className="flex items-center gap-2 font-semibold text-slate-900"><Icon className="size-4" /> {label}</p>
                <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
              </button>
            ))}
          </div>
        </Field>
        {f.delivery === 'courier' && <Field label="Адрес доставки" required><Input required value={f.address} onChange={(e) => set('address', e.target.value)} placeholder="Город, улица, дом, квартира" /></Field>}
        <Field label="Оплата">
          <div className="mb-3 grid grid-cols-2 gap-2">
            {[['card', 'Картой онлайн'], ['on_pickup', 'При получении']].map(([v, label]) => (
              <button key={v} type="button" onClick={() => set('payment', v)} className={clsx('cursor-pointer rounded-xl border-2 px-3 py-2.5 text-sm font-semibold', f.payment === v ? 'border-slate-900 text-slate-900' : 'border-slate-200 text-slate-600')}>
                {label}
              </button>
            ))}
          </div>
          {f.payment === 'card' && methods && <PaymentChooser providers={methods.providers} value={{ ...pay, provider }} onChange={setPay} />}
        </Field>
        <Field label="Комментарий"><Textarea rows={2} value={f.comment} onChange={(e) => set('comment', e.target.value)} /></Field>
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {f.payment === 'card' ? `Перейти к оплате · ${fmtPrice(group.total)}` : `Оформить заказ · ${fmtPrice(group.total)}`}
        </Button>
        <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400"><ShieldCheck className="size-3.5" /> Данные карты вводятся на странице банка</p>
      </form>
    </Modal>
  )
}

export function CartModal({ open, onClose, cart }) {
  const ids = [...new Set(cart.lines.map((l) => l.product_id))].join(',')
  const { data: products = [], isLoading } = useApi('cart-products', open && ids ? '/public/shop/products' : null, { ids, limit: 500 })
  const [checkout, setCheckout] = useState(null)
  const loginRequired = useLoginRequired()
  const startCheckout = (g) => loginRequired() && setCheckout(g)
  const byId = Object.fromEntries(products.map((p) => [p.id, p]))
  const groups = useMemo(() => {
    const out = {}
    for (const l of cart.lines) {
      const p = byId[l.product_id]
      if (!p) continue
      const g = (out[p.seller.slug] ||= { seller: p.seller, lines: [], total: 0, count: 0 })
      g.lines.push({ ...l, product: p })
      g.total += p.price * l.qty
      g.count += l.qty
    }
    return Object.values(out)
  }, [cart.lines, products]) // eslint-disable-line react-hooks/exhaustive-deps
  const missing = !isLoading && cart.lines.filter((l) => !byId[l.product_id])

  return (
    <>
      <Modal open={open && !checkout} onClose={onClose} size="lg" title="Корзина" description={cart.count ? `${cart.count} шт.` : undefined}>
        {cart.lines.length === 0 ? (
          <EmptyState icon={ShoppingCart} title="Корзина пуста" description="Добавьте перчатки, мячи или форму из каталога" />
        ) : isLoading ? (
          <Spinner />
        ) : (
          <div className="space-y-5">
            {missing?.length > 0 && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Некоторые товары больше не продаются.{' '}
                <button className="cursor-pointer font-semibold underline" onClick={() => cart.removeMany(missing.map(cart.keyOf))}>Убрать</button>
              </p>
            )}
            {groups.map((g) => (
              <div key={g.seller.slug} className="rounded-2xl border border-slate-200">
                <p className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-800"><Store className="size-4" /> {g.seller.name}</p>
                <div className="divide-y divide-slate-100">
                  {g.lines.map((l) => (
                    <div key={cart.keyOf(l)} className="flex items-center gap-3 px-4 py-3">
                      <ProductImage product={l.product} className="size-14 shrink-0 rounded-xl" iconClass="size-6" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{l.product.name}</p>
                        <p className="text-xs text-slate-500">{l.size ? `Размер ${l.size} · ` : ''}{fmtPrice(l.product.price)}</p>
                        {l.qty > l.product.stock && <p className="text-xs text-rose-600">В наличии только {l.product.stock} шт.</p>}
                      </div>
                      <div className="flex items-center rounded-lg border border-slate-200">
                        <button onClick={() => cart.setQty(l, l.qty - 1)} className="flex size-8 cursor-pointer items-center justify-center"><Minus className="size-3.5" /></button>
                        <span className="w-6 text-center text-sm font-semibold">{l.qty}</span>
                        <button onClick={() => cart.setQty(l, Math.min(l.qty + 1, l.product.stock))} className="flex size-8 cursor-pointer items-center justify-center"><Plus className="size-3.5" /></button>
                      </div>
                      <button onClick={() => cart.setQty(l, 0)} className="cursor-pointer text-slate-400 hover:text-rose-600"><Trash2 className="size-4" /></button>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
                  <span className="text-sm text-slate-500">Итого: <b className="text-lg text-slate-900">{fmtPrice(g.total)}</b></span>
                  <Button disabled={g.lines.some((l) => l.qty > l.product.stock)} onClick={() => startCheckout(g)}>Оформить заказ</Button>
                </div>
              </div>
            ))}
            {groups.length > 1 && <p className="text-center text-xs text-slate-500">Товары разных клубов оформляются отдельными заказами — у каждого свой самовывоз и оплата.</p>}
          </div>
        )}
      </Modal>
      {checkout && (
        <CheckoutModal
          group={checkout}
          onClose={() => setCheckout(null)}
          onDone={(g) => {
            cart.removeMany(g.lines.map(cart.keyOf))
            setCheckout(null)
            onClose()
          }}
        />
      )}
    </>
  )
}

// ---------------------------------------------------------------- catalog page
export default function Shop() {
  const [params, setParams] = useSearchParams()
  const cart = useCart()
  const favs = useFavorites()
  const [q, setQ] = useState(params.get('q') || '')
  const [f, setF] = useState({ category: params.get('category') || '', seller: params.get('seller') || '', brand: '', price_min: '', price_max: '', in_stock: false, on_sale: false, sort: 'popular' })
  const [onlyFavs, setOnlyFavs] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [cartOpen, setCartOpen] = useState(params.get('cart') === '1')
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }))

  const { data: categories = [] } = useApi('shop-categories', '/public/shop/categories')
  const { data: sellers = [] } = useApi('shop-sellers', '/public/shop/sellers')
  const { data: brands = [] } = useApi('shop-brands', '/public/shop/brands')
  const query = clean({ ...f, q, ...(onlyFavs ? { ids: favs.ids.join(',') || '0' } : {}) })
  const { data: products = [], isLoading } = useApi('shop-products', '/public/shop/products', query, { placeholderData: (p) => p })
  const activeFilters = ['seller', 'brand', 'price_min', 'price_max', 'in_stock', 'on_sale'].filter((k) => f[k]).length

  const add = (p, size, qty = 1) => {
    if (!cart.add(p, size, qty)) return
    toast.success(`«${p.name}» в корзине`, { action: { label: 'Корзина', onClick: () => setCartOpen(true) } })
  }
  const closeCart = () => {
    setCartOpen(false)
    if (params.get('cart')) setParams((p) => { p.delete('cart'); return p }, { replace: true })
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <ShopHeader q={q} onSearch={setQ} favActive={onlyFavs} onFavToggle={() => setOnlyFavs((v) => !v)} favCount={favs.ids.length} cartCount={cart.count} onCart={() => setCartOpen(true)} />

      <section className="relative overflow-hidden bg-night-950 text-white">
        <div className="absolute -top-40 -right-20 size-[480px] rounded-full bg-brand-600/30 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 pt-6 pb-10 sm:px-6">
          <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
            Спортивные товары <span className="text-gold">всех клубов GrandFit</span>
          </h1>
          <p className="mt-2 max-w-2xl text-slate-400">
            Одна витрина для всех клубов: товары, опубликованные любым клубом и его участниками, видят покупатели каждого клуба. Оплата картой Alif, Dushanbe City, Хумо, Visa — или при получении.
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-300">
            <span className="rounded-full border border-white/15 px-3 py-1">Клубов-продавцов: {sellers.length}</span>
            <Link to="/my-products" className="rounded-full border border-amber-300/40 px-3 py-1 text-amber-200 hover:bg-white/5">+ Продать свой товар</Link>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        <ScrollRow className="-mx-4 flex gap-2 px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          <Chip active={!f.category} onClick={() => set('category', '')}>Все товары</Chip>
          {categories.filter((c) => c.count > 0).map((c) => {
            const Icon = CATEGORY_META[c.value]?.icon
            return (
              <Chip key={c.value} active={f.category === c.value} onClick={() => set('category', f.category === c.value ? '' : c.value)}>
                {Icon && <Icon className="size-4" />} {c.label} <span className="opacity-60">{c.count}</span>
              </Chip>
            )
          })}
        </ScrollRow>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-500">
            {onlyFavs ? 'Избранное' : 'Найдено'}: <b className="text-slate-900">{products.length}</b>
          </p>
          <div className="flex items-center gap-2">
            <Button variant="secondary" icon={SlidersHorizontal} onClick={() => setShowFilters((v) => !v)}>Фильтры{activeFilters ? ` · ${activeFilters}` : ''}</Button>
            <Select value={f.sort} onChange={(e) => set('sort', e.target.value)} options={SORTS} className="w-48" />
          </div>
        </div>

        {showFilters && (
          <Card className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
            <Select value={f.seller} onChange={(e) => set('seller', e.target.value)} placeholder="Все клубы" options={sellers.map((s) => ({ value: s.slug, label: `${s.name} (${s.products})` }))} />
            <Select value={f.brand} onChange={(e) => set('brand', e.target.value)} placeholder="Все бренды" options={brands.map((b) => ({ value: b, label: b }))} />
            <div className="flex items-center gap-2">
              <Input type="number" min={0} value={f.price_min} onChange={(e) => set('price_min', e.target.value)} placeholder="Цена от" />
              <Input type="number" min={0} value={f.price_max} onChange={(e) => set('price_max', e.target.value)} placeholder="до" />
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Switch checked={f.in_stock} onChange={(v) => set('in_stock', v)} label="В наличии" />
              <Switch checked={f.on_sale} onChange={(v) => set('on_sale', v)} label="Со скидкой" />
            </div>
            {activeFilters > 0 && (
              <button onClick={() => setF((s) => ({ ...s, seller: '', brand: '', price_min: '', price_max: '', in_stock: false, on_sale: false }))} className="w-fit cursor-pointer text-sm font-medium text-brand-700 hover:underline">
                <X className="mr-1 inline size-3.5" />Сбросить
              </button>
            )}
          </Card>
        )}

        {isLoading && <Spinner />}
        {!isLoading && products.length === 0 && (
          <Card><EmptyState icon={onlyFavs ? Heart : ShoppingBag} title={onlyFavs ? 'В избранном пусто' : 'Ничего не найдено'} description={onlyFavs ? 'Нажмите ♥ на товаре, чтобы сохранить его' : 'Попробуйте другой запрос или уберите фильтры'} /></Card>
        )}
        <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 xl:grid-cols-4">
          {products.map((p) => (
            <ProductCard key={p.id} p={p} fav={favs.has(p.id)} onFav={favs.toggle} onQuickAdd={(x) => add(x, null)} />
          ))}
        </div>
      </main>

      <CartModal open={cartOpen} onClose={closeCart} cart={cart} />
      <footer className="border-t border-slate-200 py-8 text-center text-xs text-slate-400">GrandFit Marketplace · единая витрина товаров всех клубов платформы</footer>
    </div>
  )
}
