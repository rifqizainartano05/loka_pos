import { useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Coffee,
  Edit3,
  FolderPlus,
  ImagePlus,
  Minus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import type { Category, ModifierGroup, Product } from '../types'
import { formatIDR } from '../utils/format'
import { TactileCheckbox } from './TactileCheckbox'

interface CatalogViewProps {
  categories: Category[]
  products: Product[]
  modifierGroups: ModifierGroup[]
  onUpsertProduct: (product: Product) => void
  onDeleteProduct: (productId: string) => void
  onToggleAvailability: (productId: string) => void
  onAdjustStock: (productId: string, delta: number) => void
  onAddCategory: (name: string, accent: string) => void
  onDeleteCategory: (categoryId: string) => void
}

const ACCENT_CHOICES = ['#7C2D12', '#0F7B47', '#D97706', '#3F3F46', '#0F766E', '#BE123C']

async function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Gagal membaca gambar'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('File bukan gambar valid'))
      img.onload = () => {
        const maxWidth = 480
        const scale = Math.min(1, maxWidth / img.width)
        const w = Math.max(1, Math.round(img.width * scale))
        const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(String(reader.result))
          return
        }
        ctx.drawImage(img, 0, 0, w, h)
        resolve(canvas.toDataURL('image/jpeg', 0.82))
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

export function CatalogView({
  categories,
  products,
  modifierGroups,
  onUpsertProduct,
  onDeleteProduct,
  onToggleAvailability,
  onAdjustStock,
  onAddCategory,
  onDeleteCategory,
}: CatalogViewProps) {
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [isNewProduct, setIsNewProduct] = useState(false)
  const [showCatModal, setShowCatModal] = useState(false)
  const imageUploadRef = useRef<HTMLInputElement>(null)

  const [newCatName, setNewCatName] = useState('')
  const [newCatAccent, setNewCatAccent] = useState(ACCENT_CHOICES[0])

  const categoryMap = useMemo(() => {
    const m = new Map<string, Category>()
    for (const c of categories) m.set(c.id, c)
    return m
  }, [categories])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false
      if (!q) return true
      return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    })
  }, [products, search, catFilter])

  const openNewProductModal = () => {
    setIsNewProduct(true)
    setEditingProduct({
      id: `prod-${Date.now()}`,
      sku: `MN-${String(products.length + 1).padStart(2, '0')}`,
      name: '',
      categoryId: categories[0]?.id ?? 'cat-coffee',
      price: 25000,
      cost: 10000,
      available: true,
      trackStock: false,
      stock: 20,
      lowStockThreshold: 5,
      accentColor: '#7C2D12',
      modifierGroupIds: [],
      description: '',
      imageUrl: '',
    })
  }

  const openEditProductModal = (prod: Product) => {
    setIsNewProduct(false)
    setEditingProduct({ ...prod })
  }

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingProduct || !editingProduct.name.trim()) return
    const cat = categoryMap.get(editingProduct.categoryId)
    onUpsertProduct({
      ...editingProduct,
      name: editingProduct.name.trim(),
      sku: editingProduct.sku.trim() || 'SKU-00',
      accentColor: cat?.accent ?? editingProduct.accentColor,
    })
    setEditingProduct(null)
  }

  const toggleModifierGroup = (mgId: string) => {
    if (!editingProduct) return
    const exists = editingProduct.modifierGroupIds.includes(mgId)
    setEditingProduct({
      ...editingProduct,
      modifierGroupIds: exists
        ? editingProduct.modifierGroupIds.filter((id) => id !== mgId)
        : [...editingProduct.modifierGroupIds, mgId],
    })
  }

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newCatName.trim()) return
    onAddCategory(newCatName, newCatAccent)
    setNewCatName('')
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#F5F5F3]">
      <div className="px-4 sm:px-6 py-3.5 bg-white border-b border-[#E8E8E4] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-initial min-w-0">
            <Search className="w-3.5 h-3.5 text-[#8A8A84] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari menu atau SKU..."
              className="pl-8 pr-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[12.5px] w-full sm:w-56 focus:outline-none focus:bg-white focus:border-[#111111]"
            />
          </div>
          <div className="relative">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="appearance-none pl-3.5 pr-8 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[12.5px] font-semibold focus:outline-none focus:bg-white focus:border-[#111111] cursor-pointer"
            >
              <option value="all">Semua Kategori ({products.length})</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#64645F] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCatModal(true)}
            className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12.5px] font-semibold text-[#111111] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5 text-[#64645F]" />
            Kategori
          </button>
          <button
            type="button"
            onClick={openNewProductModal}
            className="px-4 py-2 rounded-[9px] bg-[#D94625] hover:bg-[#C23B1D] text-white text-[12.5px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-[0_1px_4px_rgba(217,70,37,0.22)]"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Menu
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="rounded-[14px] border border-[#E8E8E4] bg-white overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EFECE8] bg-[#FAFAF8] text-[11.5px] font-semibold text-[#787872]">
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4">Menu</th>
                  <th className="py-3 px-4">Kategori</th>
                  <th className="py-3 px-4 text-right">Harga Jual</th>
                  <th className="py-3 px-4 text-right">HPP / Margin</th>
                  <th className="py-3 px-4">Stok</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F2EF] text-[13px]">
                {filtered.map((prod) => {
                  const cat = categoryMap.get(prod.categoryId)
                  const marginPct =
                    prod.price > 0
                      ? Math.round(((prod.price - prod.cost) / prod.price) * 100)
                      : 0
                  return (
                    <tr key={prod.id} className="hover:bg-[#FAFAF8] transition-colors">
                      <td className="py-3.5 px-4 font-mono text-[11.5px] text-[#8A8A84] whitespace-nowrap">
                        {prod.sku}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-9 rounded-[7px] border border-[#E8E8E4] bg-[#F2F2EF] overflow-hidden shrink-0 flex items-center justify-center">
                            {prod.imageUrl ? (
                              <img
                                src={prod.imageUrl}
                                alt={prod.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Coffee className="w-4 h-4 text-[#989892]" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-[#111111]">{prod.name}</div>
                            {prod.modifierGroupIds.length > 0 && (
                              <div className="text-[11.5px] text-[#8A8A84]">
                                Varian:{' '}
                                {prod.modifierGroupIds
                                  .map((id) => modifierGroups.find((g) => g.id === id)?.name)
                                  .filter(Boolean)
                                  .join(', ')}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F2F2EF] text-[11.5px] font-semibold text-[#111111]">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: cat?.accent || '#52524E' }}
                          />
                          {cat?.name || 'Lainnya'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-[#111111] tabular-nums whitespace-nowrap">
                        {formatIDR(prod.price)}
                      </td>
                      <td className="py-3.5 px-4 text-right text-[12px] text-[#64645F] tabular-nums whitespace-nowrap">
                        {formatIDR(prod.cost)}{' '}
                        <span className="font-semibold text-[#0F7B47]">({marginPct}%)</span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {prod.trackStock ? (
                          <div className="inline-flex items-center bg-[#F4F4F1] rounded-full p-0.5">
                            <button
                              type="button"
                              onClick={() => onAdjustStock(prod.id, -1)}
                              className="w-6 h-6 rounded-full hover:bg-white text-[#111111] flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span
                              className={`px-2.5 text-[12px] font-bold tabular-nums ${
                                prod.stock <= prod.lowStockThreshold
                                  ? 'text-[#DC2626]'
                                  : 'text-[#111111]'
                              }`}
                            >
                              {prod.stock}
                            </span>
                            <button
                              type="button"
                              onClick={() => onAdjustStock(prod.id, 1)}
                              className="w-6 h-6 rounded-full hover:bg-white text-[#111111] flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[12px] text-[#8A8A84]">Made to order</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleAvailability(prod.id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                            prod.available
                              ? 'bg-[#ECFDF3] text-[#0F7B47] hover:bg-[#D1FAE5]'
                              : 'bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2]'
                          }`}
                        >
                          {prod.available ? 'Tersedia' : 'Habis'}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditProductModal(prod)}
                            title="Edit menu"
                            className="p-2 rounded-[8px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[#64645F] hover:text-[#111111] cursor-pointer transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Hapus menu "${prod.name}"?`)) {
                                onDeleteProduct(prod.id)
                              }
                            }}
                            title="Hapus menu"
                            className="p-2 rounded-[8px] border border-[#E4E4E0] bg-white hover:border-[#FECACA] text-[#8A8A84] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {editingProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setEditingProduct(null)}
        >
          <form
            onSubmit={handleSaveProduct}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#E4E4E0] rounded-[18px] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
          >
            <div className="px-5 py-4 border-b border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between">
              <h2 className="text-[15.5px] font-bold text-[#111111]">
                {isNewProduct ? 'Tambah Menu Baru' : 'Ubah Detail Menu'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1.5 rounded-full text-[#787872] hover:text-[#111111] hover:bg-[#F1F1EE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-12 gap-3">
                <div className="col-span-4">
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1">SKU</label>
                  <input
                    type="text"
                    value={editingProduct.sku}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, sku: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] font-mono text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                  />
                </div>
                <div className="col-span-8">
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                    Nama Menu *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingProduct.name}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, name: e.target.value })
                    }
                    placeholder="Contoh: Es Kopi Susu Kayu Manis"
                    className="w-full px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                    autoFocus
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                    Kategori
                  </label>
                  <div className="relative">
                    <select
                      value={editingProduct.categoryId}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, categoryId: e.target.value })
                      }
                      className="w-full appearance-none pl-3 pr-8 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[12.5px] font-medium focus:outline-none focus:bg-white focus:border-[#111111] cursor-pointer"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-[#64645F] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                    Harga Jual (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={editingProduct.price}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        price: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] font-bold tabular-nums focus:outline-none focus:bg-white focus:border-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                    HPP / Modal (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={editingProduct.cost}
                    onChange={(e) =>
                      setEditingProduct({
                        ...editingProduct,
                        cost: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] font-bold tabular-nums focus:outline-none focus:bg-white focus:border-[#111111]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                  Deskripsi Singkat (Opsional)
                </label>
                <input
                  type="text"
                  value={editingProduct.description ?? ''}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, description: e.target.value })
                  }
                  placeholder="Komposisi atau catatan singkat"
                  className="w-full px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                />
              </div>

              {/* Image Upload / URL */}
              <div className="p-3.5 rounded-[12px] border border-[#E8E8E4] bg-[#FAFAF8] space-y-2.5">
                <label className="block text-[12px] font-bold text-[#52524E]">
                  Foto Menu (untuk tampilan Card Kasir)
                </label>
                <div className="flex items-center gap-3">
                  <div className="w-20 h-15 rounded-[9px] border border-[#E4E4E0] bg-[#F2F2EF] overflow-hidden shrink-0 flex items-center justify-center">
                    {editingProduct.imageUrl ? (
                      <img
                        src={editingProduct.imageUrl}
                        alt={editingProduct.name || 'Preview'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Coffee className="w-5 h-5 text-[#989892]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => imageUploadRef.current?.click()}
                        className="px-3 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12px] font-semibold text-[#111111] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        Unggah Foto
                      </button>
                      {editingProduct.imageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingProduct({ ...editingProduct, imageUrl: '' })
                          }
                          className="px-2.5 py-1.5 rounded-[8px] text-[12px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                      <input
                        ref={imageUploadRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          if (!file) return
                          try {
                            const dataUrl = await resizeImageToDataUrl(file)
                            setEditingProduct((prev) =>
                              prev ? { ...prev, imageUrl: dataUrl } : prev
                            )
                          } catch {
                            // Ignore invalid file
                          } finally {
                            if (imageUploadRef.current) imageUploadRef.current.value = ''
                          }
                        }}
                      />
                    </div>
                    <input
                      type="text"
                      value={editingProduct.imageUrl ?? ''}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, imageUrl: e.target.value })
                      }
                      placeholder="Atau tempel URL foto (/images/menu/...)"
                      className="w-full px-2.5 py-1.5 rounded-[7px] border border-[#E4E4E0] bg-white font-mono text-[11.5px] focus:outline-none focus:border-[#111111]"
                    />
                  </div>
                </div>
              </div>

              {/* Stock Tracking */}
              <div className="p-3.5 rounded-[12px] border border-[#E8E8E4] bg-[#FAFAF8] space-y-3">
                <TactileCheckbox
                  checked={editingProduct.trackStock}
                  onChange={(checked) =>
                    setEditingProduct({ ...editingProduct, trackStock: checked })
                  }
                  label="Lacak Jumlah Stok Harian"
                  description="Cocok untuk pastry, botol siap minum, atau porsi terbatas"
                  className="w-full"
                />

                {editingProduct.trackStock && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E8E8E4]">
                    <div>
                      <label className="block text-[11.5px] font-semibold text-[#64645F] mb-1">
                        Stok Saat Ini
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingProduct.stock}
                        onChange={(e) => {
                          const s = Math.max(0, Number(e.target.value) || 0)
                          setEditingProduct({
                            ...editingProduct,
                            stock: s,
                            available: s > 0,
                          })
                        }}
                        className="w-full px-3 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white text-[13px] font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-[#64645F] mb-1">
                        Batas Peringatan Menipis
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={editingProduct.lowStockThreshold}
                        onChange={(e) =>
                          setEditingProduct({
                            ...editingProduct,
                            lowStockThreshold: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-3 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white text-[13px] font-bold tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Modifiers */}
              <div>
                <label className="block text-[12px] font-bold text-[#52524E] mb-2">
                  Opsi Varian / Modifier yang Berlaku
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {modifierGroups.map((mg) => {
                    const checked = editingProduct.modifierGroupIds.includes(mg.id)
                    return (
                      <button
                        key={mg.id}
                        type="button"
                        onClick={() => toggleModifierGroup(mg.id)}
                        className={`p-2.5 rounded-[10px] border flex items-center gap-2.5 cursor-pointer text-[12.5px] font-semibold text-left transition-all ${
                          checked
                            ? 'bg-[#111111] text-white border-[#111111]'
                            : 'bg-[#FAFAF8] border-[#E4E4E0] text-[#111111] hover:border-[#B8B8B0] hover:bg-white'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? 'bg-[#111111] border-white text-white'
                              : 'bg-white border-[#C8C8C0]'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3 stroke-[3] text-white" />}
                        </span>
                        <span className="truncate">{mg.name}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#EFECE8] bg-[#FAFAF8] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 rounded-[9px] border border-[#E4E4E0] bg-white text-[12.5px] font-semibold text-[#52524E] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-[9px] bg-[#D94625] hover:bg-[#C23B1D] text-white text-[12.5px] font-bold cursor-pointer"
              >
                Simpan Menu
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Categories Modal */}
      {showCatModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShowCatModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#E4E4E0] rounded-[18px] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between">
              <h2 className="text-[15.5px] font-bold text-[#111111]">Kelola Kategori Menu</h2>
              <button
                type="button"
                onClick={() => setShowCatModal(false)}
                className="p-1.5 rounded-full text-[#787872] hover:text-[#111111] hover:bg-[#F1F1EE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <form onSubmit={handleCreateCategory} className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="Nama kategori baru..."
                    className="flex-1 min-w-0 px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-[9px] bg-[#111111] text-white text-[12.5px] font-bold cursor-pointer shrink-0"
                  >
                    Tambah
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12px] font-medium text-[#64645F]">Warna penanda:</span>
                  {ACCENT_CHOICES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewCatAccent(c)}
                      className={`w-5 h-5 rounded-full cursor-pointer border-2 transition-transform ${
                        newCatAccent === c ? 'border-[#111111] scale-115' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </form>

              <div className="divide-y divide-[#F2F2EF] border border-[#E8E8E4] rounded-[12px] bg-[#FAFAF8] overflow-hidden">
                {categories.map((cat) => {
                  const usedCount = products.filter((p) => p.categoryId === cat.id).length
                  return (
                    <div
                      key={cat.id}
                      className="px-4 py-2.5 flex items-center justify-between text-[13px]"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: cat.accent }}
                        />
                        <span className="font-semibold text-[#111111]">{cat.name}</span>
                        <span className="text-[11.5px] text-[#8A8A84] tabular-nums">
                          ({usedCount} menu)
                        </span>
                      </div>
                      {usedCount === 0 && (
                        <button
                          type="button"
                          onClick={() => onDeleteCategory(cat.id)}
                          className="text-[#8A8A84] hover:text-[#DC2626] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
