import clsx from 'clsx'
import { ChevronRight, CreditCard, Heart, MapPin, Minus, PackageSearch, Phone, Plus, ShieldCheck, ShoppingCart, Store, Truck, UserRound, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { useApi } from '@/api/hooks'
import { Badge, Button, Card, EmptyState, Spinner } from '@/components/ui'
import { CATEGORY_META, fmtPrice, ProductImage, useCart, useFavorites } from './common'
import { CartModal, PriceTag, ProductCard, ShopHeader, Stock } from './Shop'

function Gallery({ p }) {
  const [index, setIndex] = useState(0)
  const images = p.images || []
  if (images.length === 0) {
    return <ProductImage product={p} className="aspect-square w-full rounded-3xl" iconClass="size-32" />
  }
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white">
        <img src={images[index]} alt={p.name} className="aspect-square w-full object-contain" />
      </div>
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto">
          {images.map((src, i) => (
            <button
              key={src}
              onClick={() => setIndex(i)}
              className={clsx('size-20 shrink-0 cursor-pointer overflow-hidden rounded-xl border-2 bg-white', i === index ? 'border-slate-900' : 'border-transparent opacity-70 hover:opacity-100')}
            >
              <img src={src} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Specs({ p }) {
  const rows = [
    ['Категория', p.category_label],
    ['Бренд', p.brand],
    ['Артикул', p.sku],
    ['Размеры', p.sizes.length ? p.sizes.join(', ') : null],
    ['В наличии', `${p.stock} шт.`],
    ['Продано', p.sold ? `${p.sold} шт.` : null],
    ['Клуб-продавец', p.seller.name],
    ['Опубликовал', p.seller_person],
  ].filter(([, v]) => v)
  return (
    <dl className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[140px_1fr] gap-3 px-4 py-3 text-sm sm:grid-cols-[180px_1fr]">
          <dt className="text-slate-500">{k}</dt>
          <dd className="font-medium text-slate-900">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Fresh state (size, quantity, scroll) for every product — e.g. when opening a related item. */
export default function ProductPage() {
  const { id } = useParams()
  return <ProductView key={id} id={id} />
}

function ProductView({ id }) {
  const navigate = useNavigate()
  useEffect(() => window.scrollTo({ top: 0 }), [])
  const cart = useCart()
  const favs = useFavorites()
  const [cartOpen, setCartOpen] = useState(false)
  const [size, setSize] = useState(null)
  const [qty, setQty] = useState(1)
  const { data: p, isLoading, isError } = useApi('shop-product', `/public/shop/products/${id}`)
  const { data: related = [] } = useApi('shop-related', p ? `/public/shop/products/${id}/related` : null)

  const header = <ShopHeader cartCount={cart.count} onCart={() => setCartOpen(true)} />
  if (isLoading) return <div className="min-h-screen bg-slate-50">{header}<Spinner /></div>
  if (isError || !p) {
    return (
      <div className="min-h-screen bg-slate-50">
        {header}
        <main className="mx-auto max-w-3xl px-4 py-16">
          <Card>
            <EmptyState icon={PackageSearch} title="Товар не найден" description="Возможно, он снят с продажи или ещё проходит модерацию"
              action={<Link to="/market"><Button>Вернуться в маркетплейс</Button></Link>} />
          </Card>
        </main>
      </div>
    )
  }

  const max = Math.max(1, Math.min(20, p.stock))
  const needSize = p.sizes.length > 0 && !size
  const CatIcon = CATEGORY_META[p.category]?.icon
  const saving = p.old_price > p.price ? p.old_price - p.price : 0

  const addToCart = (openCart) => {
    if (needSize) {
      toast.error('Выберите размер')
      return
    }
    if (!cart.add(p, size, qty)) return
    if (openCart) setCartOpen(true)
    else toast.success(`«${p.name}» в корзине`, { action: { label: 'Корзина', onClick: () => setCartOpen(true) } })
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {header}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <nav className="mb-5 flex flex-wrap items-center gap-1 text-sm text-slate-500">
          <Link to="/market" className="hover:text-slate-900">Маркетплейс</Link>
          <ChevronRight className="size-4" />
          <Link to={`/market?category=${p.category}`} className="hover:text-slate-900">{p.category_label}</Link>
          <ChevronRight className="size-4" />
          <span className="line-clamp-1 text-slate-900">{p.name}</span>
        </nav>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.1fr_1fr]">
          <div className="relative">
            <Gallery p={p} />
            {p.discount_percent > 0 && <span className="absolute top-4 left-4 rounded-xl bg-rose-600 px-3 py-1 text-sm font-bold text-white">−{p.discount_percent}%</span>}
          </div>

          <div className="flex flex-col">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-400 uppercase">
                  {CatIcon && <CatIcon className="size-3.5" />} {p.brand || p.category_label}
                </p>
                <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{p.name}</h1>
              </div>
              <button
                onClick={() => favs.toggle(p.id)}
                title={favs.has(p.id) ? 'Убрать из избранного' : 'В избранное'}
                className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white hover:border-slate-300"
              >
                <Heart className={clsx('size-5', favs.has(p.id) ? 'fill-rose-500 text-rose-500' : 'text-slate-600')} />
              </button>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
              <Link to={`/market?seller=${p.seller.slug}`} className="flex items-center gap-1 hover:text-brand-700"><Store className="size-4" /> {p.seller.name}</Link>
              {p.seller_person && <span className="flex items-center gap-1"><UserRound className="size-4" /> продаёт {p.seller_person}</span>}
              {p.sold > 0 && <span>Купили {p.sold} раз</span>}
            </div>

            <Card className="mt-5 p-5">
              <PriceTag p={p} big />
              {saving > 0 && <Badge tone="red" className="mt-2">Экономия {fmtPrice(saving)} · −{p.discount_percent}%</Badge>}
              <div className="mt-3"><Stock stock={p.stock} big /></div>

              {p.sizes.length > 0 && (
                <div className="mt-5">
                  <p className="mb-2 text-sm font-medium text-slate-700">Размер {size && <span className="text-slate-400">· {size}</span>}</p>
                  <div className="flex flex-wrap gap-2">
                    {p.sizes.map((s) => (
                      <button
                        key={s}
                        onClick={() => setSize(s)}
                        className={clsx('min-w-14 cursor-pointer rounded-xl border px-3 py-2.5 text-sm font-semibold transition', size === s ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400')}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-5">
                <p className="mb-2 text-sm font-medium text-slate-700">Количество</p>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center rounded-xl border border-slate-200 bg-white">
                    <button onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} className="flex size-11 cursor-pointer items-center justify-center text-slate-600 disabled:opacity-40"><Minus className="size-4" /></button>
                    <span className="w-10 text-center text-lg font-bold tabular-nums">{qty}</span>
                    <button onClick={() => setQty((q) => Math.min(max, q + 1))} disabled={qty >= max} className="flex size-11 cursor-pointer items-center justify-center text-slate-600 disabled:opacity-40"><Plus className="size-4" /></button>
                  </div>
                  <span className="text-sm text-slate-500">Итого: <b className="text-lg text-slate-900">{fmtPrice(p.price * qty)}</b></span>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button size="lg" icon={ShoppingCart} variant="secondary" disabled={p.stock <= 0} onClick={() => addToCart(false)}>
                  В корзину
                </Button>
                <Button size="lg" icon={Zap} disabled={p.stock <= 0} onClick={() => addToCart(true)}>
                  {needSize ? 'Выберите размер' : 'Купить сейчас'}
                </Button>
              </div>
            </Card>

            <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-3">
                <p className="flex items-center gap-1.5 font-semibold text-slate-800"><Store className="size-4" /> Самовывоз</p>
                <p className="mt-1 text-slate-500">{p.seller.address || 'в клубе-продавце'}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3">
                <p className="flex items-center gap-1.5 font-semibold text-slate-800"><Truck className="size-4" /> Доставка</p>
                <p className="mt-1 text-slate-500">По адресу, стоимость уточнит клуб</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3">
                <p className="flex items-center gap-1.5 font-semibold text-slate-800"><CreditCard className="size-4" /> Оплата</p>
                <p className="mt-1 text-slate-500">Карта, Alif Mobi / DC Next по номеру или при получении</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-[1.1fr_1fr]">
          <section>
            <h2 className="mb-3 text-xl font-bold text-slate-900">Описание</h2>
            <Card className="p-5">
              {p.description ? <p className="text-[15px] leading-relaxed whitespace-pre-line text-slate-700">{p.description}</p> : <p className="text-slate-400">Продавец не добавил описание.</p>}
            </Card>
            <h2 className="mt-8 mb-3 text-xl font-bold text-slate-900">Характеристики</h2>
            <Specs p={p} />
          </section>
          <section>
            <h2 className="mb-3 text-xl font-bold text-slate-900">Продавец</h2>
            <Card className="p-5">
              <p className="text-lg font-bold text-slate-900">{p.seller.name}</p>
              {p.seller_person && <p className="text-sm text-slate-500">Товар опубликовал участник клуба: {p.seller_person}. Передачу и оплату проводит клуб.</p>}
              <div className="mt-3 space-y-1.5 text-sm text-slate-600">
                {p.seller.address && <p className="flex items-center gap-2"><MapPin className="size-4 text-slate-400" /> {p.seller.address}</p>}
                {p.seller.phone && <p className="flex items-center gap-2"><Phone className="size-4 text-slate-400" /> {p.seller.phone}</p>}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to={`/market?seller=${p.seller.slug}`}><Button size="sm" variant="secondary">Все товары клуба</Button></Link>
                <Link to={`/c/${p.seller.slug}`}><Button size="sm" variant="ghost">Страница клуба</Button></Link>
              </div>
              <p className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                Все товары проходят проверку клубом перед публикацией. Оплата картой — на защищённой странице банка.
              </p>
            </Card>
          </section>
        </div>

        {related.length > 0 && (
          <section className="mt-12">
            <div className="mb-4 flex items-end justify-between">
              <h2 className="text-xl font-bold text-slate-900">Похожие товары</h2>
              <button onClick={() => navigate(`/market?category=${p.category}`)} className="cursor-pointer text-sm font-medium text-brand-700 hover:underline">Смотреть все</button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 xl:grid-cols-4">
              {related.slice(0, 8).map((x) => <ProductCard key={x.id} p={x} fav={favs.has(x.id)} onFav={favs.toggle} />)}
            </div>
          </section>
        )}
      </main>
      <CartModal open={cartOpen} onClose={() => setCartOpen(false)} cart={cart} />
      <footer className="mt-12 border-t border-slate-200 py-8 text-center text-xs text-slate-400">GrandFit Marketplace · единая витрина товаров всех клубов платформы</footer>
    </div>
  )
}
