import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronDown,
  Coffee,
  Minus,
  Pause,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Tag,
  Trash2,
  User,
  Utensils,
  X,
} from 'lucide-react'
import type {
  CartItem,
  Category,
  DiscountConfig,
  ModifierGroup,
  OrderType,
  Product,
  SelectedModifier,
  StoreSettings,
} from '../types'
import { calculateCartTotals, formatIDR } from '../utils/format'
import { DiscountModal } from './DiscountModal'
import { ModifierModal } from './ModifierModal'

interface PosTerminalProps {
  categories: Category[]
  products: Product[]
  modifierGroups: ModifierGroup[]
  settings: StoreSettings
  cart: CartItem[]
  orderType: OrderType
  tableNumber: string
  customerName: string
  discount: DiscountConfig | null
  onSetOrderType: (type: OrderType) => void
  onSetTableNumber: (table: string) => void
  onSetCustomerName: (name: string) => void
  onSetDiscount: (discount: DiscountConfig | null) => void
  onAddCartItem: (
    product: Product,
    modifiers: SelectedModifier[],
    note: string,
    quantity: number
  ) => void
  onUpdateCartItem: (
    cartItemId: string,
    modifiers: SelectedModifier[],
    note: string
  ) => void
  onChangeCartQty: (cartItemId: string, delta: number) => void
  onRemoveCartItem: (cartItemId: string) => void
  onClearCart: () => void
  onHoldOrder: () => void
  onOpenCheckout: () => void
  onGoToCatalog?: () => void
}

export function PosTerminal({
  categories,
  products,
  modifierGroups,
  settings,
  cart,
  orderType,
  tableNumber,
  customerName,
  discount,
  onSetOrderType,
  onSetTableNumber,
  onSetCustomerName,
  onSetDiscount,
  onAddCartItem,
  onUpdateCartItem,
  onChangeCartQty,
  onRemoveCartItem,
  onClearCart,
  onHoldOrder,
  onOpenCheckout,
  onGoToCatalog,
}: PosTerminalProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({})
  const [modifierTarget, setModifierTarget] = useState<{
    mode: 'add' | 'edit'
    product: Product
    cartItem?: CartItem
  } | null>(null)
  const [showDiscountModal, setShowDiscountModal] = useState(false)
  const [mobileCartOpen, setMobileCartOpen] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const categoryMap = useMemo(() => {
    const map = new Map<string, Category>()
    for (const c of categories) map.set(c.id, c)
    return map
  }, [categories])

  const productMap = useMemo(() => {
    const map = new Map<string, Product>()
    for (const p of products) map.set(p.id, p)
    return map
  }, [products])

  const activeCategoryFilter =
    selectedCategoryId !== 'all' &&
    selectedCategoryId !== 'uncategorized' &&
    !categoryMap.has(selectedCategoryId)
      ? 'all'
      : selectedCategoryId

  const uncategorizedCount = useMemo(
    () => products.filter((p) => !p.categoryId || !categoryMap.has(p.categoryId)).length,
    [products, categoryMap]
  )

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return products.filter((p) => {
      if (activeCategoryFilter === 'uncategorized') {
        if (p.categoryId && categoryMap.has(p.categoryId)) return false
      } else if (activeCategoryFilter !== 'all' && p.categoryId !== activeCategoryFilter) {
        return false
      }
      if (!q) return true
      return (
        (p.name ?? '').toLowerCase().includes(q) ||
        (p.sku ?? '').toLowerCase().includes(q) ||
        (p.description && p.description.toLowerCase().includes(q))
      )
    })
  }, [products, activeCategoryFilter, categoryMap, searchQuery])

  const totals = useMemo(
    () => calculateCartTotals(cart, discount, settings),
    [cart, discount, settings]
  )

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT'

      if (e.key === '/' && !isInput) {
        e.preventDefault()
        searchInputRef.current?.focus()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
      } else if (e.key === 'F9' && cart.length > 0) {
        e.preventDefault()
        onOpenCheckout()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [cart.length, onOpenCheckout])

  const handleProductClick = (product: Product) => {
    if (!product.available || (product.trackStock && product.stock <= 0)) return
    const modIds = product.modifierGroupIds ?? []
    const hasExistingModifiers = modIds.some((id) => modifierGroups.some((g) => g.id === id))
    if (hasExistingModifiers) {
      setModifierTarget({ mode: 'add', product })
      return
    }
    onAddCartItem(product, [], '', 1)
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
      {/* LEFT PANE: Modern Menu Grid */}
      <section className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#F5F5F3]">
        {/* Search & Category Pills */}
        <div className="px-4 sm:px-6 pt-4 pb-3.5 bg-white/80 backdrop-blur-xs border-b border-[#E8E8E4] space-y-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#8A8A84] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari menu, minuman, atau kode SKU... (tekan /)"
                className="w-full pl-10 pr-9 py-2.5 rounded-[11px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13.5px] text-[#111111] placeholder:text-[#8A8A84] focus:outline-none focus:bg-white focus:border-[#111111] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A8A84] hover:text-[#111111] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="hidden sm:flex items-center gap-1.5 text-[12px] font-medium text-[#787872] px-3 py-2 rounded-[10px] bg-[#F2F2EF]">
              <span className="font-bold text-[#111111] tabular-nums">{filteredProducts.length}</span>
              <span>menu</span>
            </div>
          </div>

          {/* Category Pill Bar */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold whitespace-nowrap transition-all flex items-center gap-2 cursor-pointer ${
                activeCategoryFilter === 'all'
                  ? 'bg-[#111111] text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)]'
                  : 'bg-[#F2F2EF] text-[#52524E] hover:bg-[#E8E8E3] hover:text-[#111111]'
              }`}
            >
              <span>Semua Menu</span>
              <span
                className={`text-[11px] tabular-nums ${
                  activeCategoryFilter === 'all' ? 'text-white/70' : 'text-[#8A8A84]'
                }`}
              >
                {products.length}
              </span>
            </button>
            {categories.map((cat) => {
              const count = products.filter((p) => p.categoryId === cat.id).length
              const active = activeCategoryFilter === cat.id
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold whitespace-nowrap transition-all flex items-center gap-2 cursor-pointer ${
                    active
                      ? 'bg-[#111111] text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)]'
                      : 'bg-[#F2F2EF] text-[#52524E] hover:bg-[#E8E8E3] hover:text-[#111111]'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: cat.accent }}
                  />
                  <span>{cat.name}</span>
                  <span className={`text-[11px] tabular-nums ${active ? 'text-white/70' : 'text-[#8A8A84]'}`}>
                    {count}
                  </span>
                </button>
              )
            })}
            {categories.length > 0 && uncategorizedCount > 0 && (
              <button
                type="button"
                onClick={() => setSelectedCategoryId('uncategorized')}
                className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold whitespace-nowrap transition-all flex items-center gap-2 cursor-pointer ${
                  activeCategoryFilter === 'uncategorized'
                    ? 'bg-[#111111] text-white shadow-[0_1px_2px_rgba(0,0,0,0.12)]'
                    : 'bg-[#F2F2EF] text-[#52524E] hover:bg-[#E8E8E3] hover:text-[#111111]'
                }`}
              >
                <span className="w-2 h-2 rounded-full shrink-0 bg-[#52524E]" />
                <span>Lainnya</span>
                <span
                  className={`text-[11px] tabular-nums ${
                    activeCategoryFilter === 'uncategorized' ? 'text-white/70' : 'text-[#8A8A84]'
                  }`}
                >
                  {uncategorizedCount}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Product Cards Grid */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 lg:p-6 pb-24 lg:pb-6">
          {filteredProducts.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-14 text-[#8A8A84]">
              <div className="w-12 h-12 rounded-2xl bg-white border border-[#EAEAE6] flex items-center justify-center mb-3 shadow-xs">
                <Coffee className="w-6 h-6 text-[#64645F] stroke-[1.6]" />
              </div>
              {products.length === 0 ? (
                <>
                  <p className="text-[14px] font-bold text-[#111111]">Belum ada menu tersimpan</p>
                  <p className="text-[12.5px] text-[#787872] mt-1 max-w-[280px]">
                    Tambahkan menu makanan dan minuman asli toko Anda melalui halaman Menu &amp; Stok.
                  </p>
                  {onGoToCatalog && (
                    <button
                      type="button"
                      onClick={onGoToCatalog}
                      className="mt-4 px-4 py-2 rounded-[10px] bg-[#111111] hover:bg-[#27272A] text-white text-[12.5px] font-bold cursor-pointer transition-colors"
                    >
                      Buka Menu &amp; Stok
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p className="text-[14px] font-bold text-[#111111]">Menu tidak ditemukan</p>
                  <p className="text-[12.5px] text-[#787872] mt-1">
                    Coba kata kunci lain atau pilih kategori &ldquo;Semua Menu&rdquo;.
                  </p>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
              {filteredProducts.map((product) => {
                const cat = categoryMap.get(product.categoryId)
                const isSoldOut =
                  !product.available || (product.trackStock && product.stock <= 0)
                const isLowStock =
                  product.trackStock &&
                  product.stock > 0 &&
                  product.stock <= product.lowStockThreshold
                const qtyInCart = cart
                  .filter((c) => c.productId === product.id)
                  .reduce((sum, c) => sum + c.quantity, 0)
                const hasImage = Boolean(product.imageUrl) && !brokenImages[product.id]

                return (
                  <div
                    key={product.id}
                    onClick={() => handleProductClick(product)}
                    role="button"
                    tabIndex={isSoldOut ? -1 : 0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        handleProductClick(product)
                      }
                    }}
                    className={`group rounded-[15px] bg-white p-2.5 border flex flex-col justify-between transition-all duration-200 select-none ${
                      isSoldOut
                        ? 'opacity-60 border-[#E8E8E4] cursor-not-allowed'
                        : qtyInCart > 0
                          ? 'border-[#D94625] shadow-[0_4px_14px_rgba(217,70,37,0.1)] cursor-pointer active:scale-[0.99]'
                          : 'border-[#EAEAE6] shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:shadow-[0_10px_24px_rgba(0,0,0,0.07)] hover:border-[#D4D4CE] hover:-translate-y-[1px] cursor-pointer active:scale-[0.99]'
                    }`}
                  >
                    <div>
                      {/* Inset Rounded Photo */}
                      <div className="relative aspect-[4/3] w-full rounded-[10px] bg-[#F2F2EF] overflow-hidden">
                        {hasImage ? (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            loading="lazy"
                            onError={() =>
                              setBrokenImages((prev) => ({ ...prev, [product.id]: true }))
                            }
                            className={`w-full h-full object-cover transition-transform duration-300 ${
                              isSoldOut ? 'grayscale opacity-80' : 'group-hover:scale-[1.04]'
                            }`}
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-[#989892]">
                            <Coffee className="w-7 h-7 stroke-[1.5]" />
                            <span className="font-mono text-[10px] uppercase tracking-wider">
                              {product.sku}
                            </span>
                          </div>
                        )}

                        {/* Active Cart Count Pill */}
                        {qtyInCart > 0 && (
                          <span className="absolute top-2 right-2 min-w-[24px] h-6 px-1.5 rounded-full bg-[#D94625] text-white text-[11.5px] font-bold tabular-nums flex items-center justify-center shadow-[0_2px_6px_rgba(0,0,0,0.2)] ring-2 ring-white">
                            {qtyInCart}
                          </span>
                        )}

                        {/* Subtle Status Badges */}
                        {!isSoldOut && (isLowStock || product.modifierGroupIds.length > 0) && (
                          <div className="absolute bottom-2 left-2 flex items-center gap-1">
                            {isLowStock && (
                              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#FEF3C7]/95 text-[#92400E] shadow-xs">
                                Sisa {product.stock}
                              </span>
                            )}
                            {product.modifierGroupIds.length > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-white/92 text-[#111111] shadow-xs">
                                Varian
                              </span>
                            )}
                          </div>
                        )}

                        {/* Sold Out Overlay */}
                        {isSoldOut && (
                          <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                            <span className="px-3 py-1 rounded-full bg-white text-[#111111] text-[11px] font-bold tracking-wide uppercase shadow-sm">
                              Habis
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Title & Subtitle */}
                      <div className="pt-2.5 px-1">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#8A8A84]">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: cat?.accent || product.accentColor }}
                          />
                          <span className="truncate">{cat?.name || 'Menu'}</span>
                        </div>
                        <h3 className="mt-0.5 text-[14px] font-bold tracking-[-0.01em] text-[#111111] leading-snug line-clamp-2">
                          {product.name}
                        </h3>
                      </div>
                    </div>

                    {/* Price & Quick Add */}
                    <div className="mt-3 pt-2 px-1 pb-0.5 flex items-center justify-between gap-2">
                      <span className="text-[14.5px] font-extrabold tracking-[-0.015em] text-[#111111] tabular-nums">
                        {formatIDR(product.price)}
                      </span>
                      {!isSoldOut && (
                        <button
                          type="button"
                          title="Tambah / atur varian & catatan"
                          onClick={(e) => {
                            e.stopPropagation()
                            setModifierTarget({ mode: 'add', product })
                          }}
                          className="w-8 h-8 rounded-full bg-[#F2F2EF] group-hover:bg-[#111111] group-hover:text-white text-[#111111] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <Plus className="w-4 h-4 stroke-[2.2]" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* Mobile / Tablet Bottom Cart Bar (< lg) */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E4E4E0] px-3 sm:px-5 py-2.5 shadow-[0_-6px_20px_rgba(0,0,0,0.06)] flex items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="flex-1 min-w-0 flex items-center gap-2.5 px-3 py-2 rounded-[11px] bg-[#F5F5F3] hover:bg-[#ECECE8] border border-[#E4E4E0] text-left cursor-pointer transition-colors"
        >
          <span className="relative w-8 h-8 rounded-[9px] bg-[#111111] text-white flex items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4" />
            {totals.totalItems > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D94625] text-white text-[10px] font-bold tabular-nums flex items-center justify-center ring-2 ring-white">
                {totals.totalItems}
              </span>
            )}
          </span>
          <div className="min-w-0 leading-tight">
            <div className="text-[11px] font-semibold text-[#787872] truncate">
              {totals.totalItems > 0
                ? `${totals.totalItems} item · Lihat pesanan`
                : 'Belum ada pesanan'}
            </div>
            <div className="text-[14.5px] font-extrabold text-[#111111] tabular-nums">
              {formatIDR(totals.total)}
            </div>
          </div>
        </button>

        <button
          type="button"
          disabled={cart.length === 0}
          onClick={onOpenCheckout}
          className="px-4 sm:px-5 py-2.5 rounded-[11px] bg-[#D94625] hover:bg-[#C23B1D] disabled:bg-[#E4E4E0] disabled:text-[#989892] disabled:cursor-not-allowed text-white font-bold text-[13.5px] flex items-center gap-1.5 shrink-0 cursor-pointer transition-all shadow-[0_2px_8px_rgba(217,70,37,0.22)] disabled:shadow-none"
        >
          <span>Bayar</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {mobileCartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]"
          onClick={() => setMobileCartOpen(false)}
        />
      )}

      {/* RIGHT PANE: Modern Order Ticket */}
      <aside
        className={`${
          mobileCartOpen
            ? 'fixed inset-x-0 bottom-0 top-[10%] z-40 rounded-t-[20px] shadow-2xl flex'
            : 'hidden'
        } lg:static lg:z-auto lg:rounded-none lg:shadow-none lg:flex w-full lg:w-[400px] xl:w-[430px] shrink-0 bg-white lg:border-l border-[#E8E8E4] flex-col min-h-0`}
      >
        {/* Mobile Drawer Header */}
        <div className="lg:hidden px-4 py-3 border-b border-[#EFECE8] flex items-center justify-between bg-[#FAFAF8] rounded-t-[20px] shrink-0">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#D94625]" />
            <span className="text-[14px] font-bold text-[#111111]">
              Rincian Pesanan ({totals.totalItems})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileCartOpen(false)}
            className="px-2.5 py-1 rounded-[8px] border border-[#E4E4E0] bg-white text-[12px] font-semibold text-[#52524E] hover:text-[#111111] flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Tutup
          </button>
        </div>

        {/* Order Mode & Guest Details */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#EFECE8] space-y-3 shrink-0">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-[10px] bg-[#F2F2EF]">
            {[
              { id: 'dine_in' as const, label: 'Dine-in' },
              { id: 'takeaway' as const, label: 'Takeaway' },
              { id: 'delivery' as const, label: 'Delivery' },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => onSetOrderType(mode.id)}
                className={`py-1.5 rounded-[7px] text-[12.5px] font-semibold transition-all cursor-pointer ${
                  orderType === mode.id
                    ? 'bg-white text-[#111111] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                    : 'text-[#64645F] hover:text-[#111111]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-12 gap-2">
            {orderType === 'dine_in' && (
              <div className="col-span-5 relative">
                <Utensils className="w-3.5 h-3.5 text-[#8A8A84] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={tableNumber}
                  onChange={(e) => onSetTableNumber(e.target.value)}
                  className="w-full appearance-none pl-8 pr-8 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[12.5px] font-semibold text-[#111111] focus:outline-none focus:bg-white focus:border-[#111111] cursor-pointer"
                >
                  {settings.tables.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#64645F] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}
            <div className={`${orderType === 'dine_in' ? 'col-span-7' : 'col-span-12'} relative`}>
              <User className="w-3.5 h-3.5 text-[#8A8A84] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={customerName}
                onChange={(e) => onSetCustomerName(e.target.value)}
                placeholder="Nama tamu (opsional)"
                className="w-full pl-8 pr-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[12.5px] text-[#111111] placeholder:text-[#8A8A84] focus:outline-none focus:bg-white focus:border-[#111111]"
              />
            </div>
          </div>
        </div>

        {/* Cart Line Items */}
        <div className="flex-1 overflow-y-auto px-5 py-2 divide-y divide-[#F2F2EF]">
          {cart.length === 0 ? (
            <div className="h-full min-h-[150px] flex flex-col items-center justify-center text-center py-8">
              <div className="w-11 h-11 rounded-2xl bg-[#F5F5F3] flex items-center justify-center mb-2.5 text-[#8A8A84]">
                <Utensils className="w-5 h-5 stroke-[1.6]" />
              </div>
              <p className="text-[13.5px] font-bold text-[#111111]">Belum ada pesanan</p>
              <p className="text-[12px] text-[#8A8A84] mt-0.5 max-w-[220px]">
                Ketuk kartu menu di sebelah kiri untuk menambahkan pesanan ke struk.
              </p>
            </div>
          ) : (
            cart.map((item) => {
              const productRef = productMap.get(item.productId)
              const hasThumb =
                Boolean(productRef?.imageUrl) && !brokenImages[item.productId]
              return (
                <div key={item.cartItemId} className="py-3 flex gap-3">
                  {/* Mini Thumbnail */}
                  <div className="w-11 h-11 rounded-[9px] bg-[#F2F2EF] overflow-hidden shrink-0 border border-[#EAEAE6]">
                    {hasThumb ? (
                      <img
                        src={productRef?.imageUrl}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#989892]">
                        <Coffee className="w-4 h-4" />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-bold text-[#111111] leading-snug truncate">
                          {item.name}
                        </div>
                        {item.modifiers.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {item.modifiers.map((m) => (
                              <span
                                key={`${m.groupId}-${m.optionId}`}
                                className="px-1.5 py-0.5 rounded-[5px] bg-[#F2F2EF] text-[#52524E] text-[10.5px] font-medium"
                              >
                                {m.optionLabel}
                                {m.priceDelta > 0 ? ` +${formatIDR(m.priceDelta)}` : ''}
                              </span>
                            ))}
                          </div>
                        )}
                        {item.note && (
                          <div className="text-[11px] text-[#D94625] font-medium mt-0.5">
                            Catatan: {item.note}
                          </div>
                        )}
                      </div>
                      <div className="text-[13.5px] font-bold text-[#111111] tabular-nums shrink-0">
                        {formatIDR(item.unitPrice * item.quantity)}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        {productRef && (
                          <button
                            type="button"
                            onClick={() =>
                              setModifierTarget({
                                mode: 'edit',
                                product: productRef,
                                cartItem: item,
                              })
                            }
                            className="px-2 py-0.5 rounded-full border border-[#E4E4E0] bg-white hover:border-[#111111] text-[11px] font-semibold text-[#52524E] hover:text-[#111111] flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <SlidersHorizontal className="w-2.5 h-2.5" />
                            Ubah
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveCartItem(item.cartItemId)}
                          title="Hapus item"
                          className="p-1 rounded-full text-[#989892] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center bg-[#F4F4F1] rounded-full p-0.5">
                        <button
                          type="button"
                          onClick={() => onChangeCartQty(item.cartItemId, -1)}
                          className="w-6 h-6 rounded-full hover:bg-white text-[#111111] flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2.5 text-[12.5px] font-bold tabular-nums text-[#111111]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onChangeCartQty(item.cartItemId, 1)}
                          className="w-6 h-6 rounded-full hover:bg-white text-[#111111] flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>

        {/* Summary & Checkout */}
        <div className="px-5 py-4 border-t border-[#E8E8E4] bg-[#FAFAF8] space-y-3.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={() => setShowDiscountModal(true)}
                className={`px-3 py-1.5 rounded-full border text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                  discount
                    ? 'bg-[#ECFDF3] border-[#6EE7B7] text-[#0F7B47]'
                    : 'bg-white border-[#E4E4E0] text-[#52524E] hover:border-[#111111] hover:text-[#111111]'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                {discount ? discount.label : 'Diskon'}
              </button>

              <button
                type="button"
                disabled={cart.length === 0}
                onClick={onHoldOrder}
                className="px-3 py-1.5 rounded-full border border-[#E4E4E0] bg-white text-[12px] font-semibold text-[#52524E] hover:border-[#111111] hover:text-[#111111] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Pause className="w-3.5 h-3.5" />
                Tahan
              </button>
            </div>

            {cart.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="px-2.5 py-1 text-[12px] font-semibold text-[#8A8A84] hover:text-[#DC2626] cursor-pointer transition-colors"
              >
                Kosongkan
              </button>
            )}
          </div>

          {/* Breakdown */}
          <div className="space-y-1.5 text-[12.5px]">
            <div className="flex justify-between text-[#64645F]">
              <span>Subtotal ({totals.totalItems} item)</span>
              <span className="tabular-nums font-semibold text-[#111111]">
                {formatIDR(totals.subtotal)}
              </span>
            </div>
            {totals.discountAmount > 0 && (
              <div className="flex justify-between text-[#0F7B47]">
                <span>{discount?.label || 'Diskon'}</span>
                <span className="tabular-nums font-semibold">
                  -{formatIDR(totals.discountAmount)}
                </span>
              </div>
            )}
            {totals.serviceChargeAmount > 0 && (
              <div className="flex justify-between text-[#64645F]">
                <span>Service ({totals.serviceChargeRate}%)</span>
                <span className="tabular-nums font-medium">
                  {formatIDR(totals.serviceChargeAmount)}
                </span>
              </div>
            )}
            {totals.taxAmount > 0 && (
              <div className="flex justify-between text-[#64645F]">
                <span>PB1 ({totals.taxRate}%)</span>
                <span className="tabular-nums font-medium">{formatIDR(totals.taxAmount)}</span>
              </div>
            )}
            <div className="pt-2 border-t border-[#E8E8E4] flex items-baseline justify-between">
              <span className="text-[13.5px] font-bold text-[#111111]">Total Bayar</span>
              <span className="text-[22px] font-extrabold tracking-[-0.02em] text-[#111111] tabular-nums">
                {formatIDR(totals.total)}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={cart.length === 0}
            onClick={() => {
              setMobileCartOpen(false)
              onOpenCheckout()
            }}
            className="w-full py-3.5 px-4 rounded-[12px] bg-[#D94625] hover:bg-[#C23B1D] disabled:bg-[#E4E4E0] disabled:text-[#989892] disabled:cursor-not-allowed active:scale-[0.99] text-white font-bold text-[14.5px] flex items-center justify-between transition-all cursor-pointer shadow-[0_2px_8px_rgba(217,70,37,0.22)] disabled:shadow-none"
          >
            <span className="flex items-center gap-2">
              <span>Bayar Pesanan</span>
              <ArrowRight className="w-4 h-4" />
            </span>
            <span className="tabular-nums font-extrabold flex items-center gap-2">
              <span>{formatIDR(totals.total)}</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] rounded bg-black/15 font-mono font-medium">
                F9
              </kbd>
            </span>
          </button>
        </div>
      </aside>

      {/* Modals */}
      {modifierTarget && (
        <ModifierModal
          product={modifierTarget.product}
          modifierGroups={modifierGroups}
          mode={modifierTarget.mode}
          initialModifiers={modifierTarget.cartItem?.modifiers}
          initialNote={modifierTarget.cartItem?.note}
          initialQty={modifierTarget.cartItem?.quantity ?? 1}
          onClose={() => setModifierTarget(null)}
          onConfirm={(modifiers, note, qty) => {
            if (modifierTarget.mode === 'add') {
              onAddCartItem(modifierTarget.product, modifiers, note, qty)
            } else if (modifierTarget.cartItem) {
              onUpdateCartItem(modifierTarget.cartItem.cartItemId, modifiers, note)
            }
            setModifierTarget(null)
          }}
        />
      )}

      {showDiscountModal && (
        <DiscountModal
          subtotal={totals.subtotal}
          currentDiscount={discount}
          onClose={() => setShowDiscountModal(false)}
          onApply={onSetDiscount}
        />
      )}
    </div>
  )
}
