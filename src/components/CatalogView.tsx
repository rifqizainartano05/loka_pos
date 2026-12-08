import { useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Coffee,
  Download,
  Edit3,
  FolderPlus,
  ImagePlus,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import type { Category, ModifierGroup, Product } from '../types'
import { formatIDR } from '../utils/format'
import {
  downloadProductTemplateCsv,
  exportProductsToCsv,
  parseProductsImportFile,
} from '../utils/catalogCsv'
import { TactileCheckbox } from './TactileCheckbox'

interface CatalogViewProps {
  categories: Category[]
  products: Product[]
  modifierGroups: ModifierGroup[]
  storeName?: string
  onUpsertProduct: (product: Product) => Promise<void>
  onBulkImportCatalog?: (
    categoriesToCreate: Category[],
    productsToImport: Product[]
  ) => Promise<void>
  onDeleteProduct: (productId: string) => Promise<void>
  onToggleAvailability: (productId: string) => Promise<void>
  onAdjustStock: (productId: string, delta: number) => Promise<void>
  onAddCategory: (name: string, accent: string) => Promise<Category | null>
  onUpdateCategory: (categoryId: string, name: string, accent: string) => Promise<void>
  onDeleteCategory: (categoryId: string) => Promise<void>
  onUpsertModifierGroup: (group: ModifierGroup) => Promise<void>
  onDeleteModifierGroup: (groupId: string) => Promise<void>
}

const ACCENT_CHOICES = ['#7C2D12', '#0F7B47', '#D97706', '#3F3F46', '#0F766E', '#BE123C']

function isValidImageUrlInput(raw: string): boolean {
  const val = raw.trim()
  if (!val) return true
  if (val.startsWith('https://') || val.startsWith('http://')) return val.length <= 2048
  if (/^\/[a-zA-Z0-9._/% -]+$/.test(val) && !val.startsWith('//') && !val.includes('..')) {
    return val.length <= 512
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif|avif|bmp);base64,/.test(val)) {
    return val.length <= 850000
  }
  return false
}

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
  storeName,
  onUpsertProduct,
  onBulkImportCatalog,
  onDeleteProduct,
  onToggleAvailability,
  onAdjustStock,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  onUpsertModifierGroup,
  onDeleteModifierGroup,
}: CatalogViewProps) {
  const [search, setSearch] = useState('')
  const [catFilter, setCatFilter] = useState('all')
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [isNewProduct, setIsNewProduct] = useState(false)
  const [savingProduct, setSavingProduct] = useState(false)
  const [productError, setProductError] = useState('')
  const [showInlineCatAdd, setShowInlineCatAdd] = useState(false)
  const [inlineCatName, setInlineCatName] = useState('')

  const [showCatModal, setShowCatModal] = useState(false)
  const [catError, setCatError] = useState('')
  const [savingCat, setSavingCat] = useState(false)
  const [editingCatId, setEditingCatId] = useState<string | null>(null)
  const [editCatName, setEditCatName] = useState('')
  const [editCatAccent, setEditCatAccent] = useState(ACCENT_CHOICES[0])

  const [showModModal, setShowModModal] = useState(false)
  const [modName, setModName] = useState('')
  const [modRequired, setModRequired] = useState(false)
  const [modMultiSelect, setModMultiSelect] = useState(false)
  const [modOptionsText, setModOptionsText] = useState('')
  const [modError, setModError] = useState('')
  const [savingMod, setSavingMod] = useState(false)

  const imageUploadRef = useRef<HTMLInputElement>(null)
  const importFileRef = useRef<HTMLInputElement>(null)
  const [importingCatalog, setImportingCatalog] = useState(false)
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  const handleImportCatalogFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !onBulkImportCatalog) return

    setImportingCatalog(true)
    setImportFeedback(null)
    try {
      const rawText = await file.text()
      const result = parseProductsImportFile(rawText, file.name, categories, products)
      if (result.productsToImport.length === 0) {
        setImportFeedback({
          type: 'error',
          message:
            'Tidak ada baris produk valid yang ditemukan. Gunakan file Ekspor CSV/JSON atau Template CSV.',
        })
        return
      }
      await onBulkImportCatalog(result.categoriesToCreate, result.productsToImport)
      const catNote =
        result.categoriesToCreate.length > 0
          ? ` (+${result.categoriesToCreate.length} kategori baru otomatis)`
          : ''
      const skipNote =
        result.skippedRows > 0 ? `, ${result.skippedRows} baris dilewati` : ''
      setImportFeedback({
        type: 'success',
        message: `Berhasil mengimpor ${result.productsToImport.length} produk secara otomatis${catNote}${skipNote}.`,
      })
    } catch (err) {
      setImportFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal mengimpor data produk.',
      })
    } finally {
      setImportingCatalog(false)
    }
  }

  const [newCatName, setNewCatName] = useState('')
  const [newCatAccent, setNewCatAccent] = useState(ACCENT_CHOICES[0])

  const categoryMap = useMemo(() => {
    const m = new Map<string, Category>()
    for (const c of categories) m.set(c.id, c)
    return m
  }, [categories])

  const effectiveCatFilter =
    catFilter !== 'all' && catFilter !== 'uncategorized' && !categoryMap.has(catFilter)
      ? 'all'
      : catFilter

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (effectiveCatFilter === 'uncategorized') {
        if (p.categoryId && categoryMap.has(p.categoryId)) return false
      } else if (effectiveCatFilter !== 'all' && p.categoryId !== effectiveCatFilter) {
        return false
      }
      if (!q) return true
      return (
        (p.name ?? '').toLowerCase().includes(q) ||
        (p.sku ?? '').toLowerCase().includes(q)
      )
    })
  }, [products, search, effectiveCatFilter, categoryMap])

  const openNewProductModal = () => {
    setIsNewProduct(true)
    setProductError('')
    setShowInlineCatAdd(false)
    setInlineCatName('')
    setEditingProduct({
      id: `prod-${Date.now()}`,
      sku: `MN-${String(products.length + 1).padStart(2, '0')}`,
      name: '',
      categoryId: categories[0]?.id ?? '',
      price: 25000,
      cost: 10000,
      available: true,
      trackStock: false,
      stock: 20,
      lowStockThreshold: 5,
      accentColor: categories[0]?.accent ?? '#52524E',
      modifierGroupIds: [],
      description: '',
      imageUrl: '',
    })
  }

  const openEditProductModal = (prod: Product) => {
    setIsNewProduct(false)
    setProductError('')
    setShowInlineCatAdd(false)
    setInlineCatName('')
    setEditingProduct({
      ...prod,
      categoryId: prod.categoryId && categoryMap.has(prod.categoryId) ? prod.categoryId : '',
      modifierGroupIds: Array.isArray(prod.modifierGroupIds) ? prod.modifierGroupIds : [],
    })
  }

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingProduct || !editingProduct.name.trim() || savingProduct) return
    const trimmedImg = (editingProduct.imageUrl ?? '').trim()
    if (!isValidImageUrlInput(trimmedImg)) {
      setProductError('Format URL foto tidak valid. Gunakan https://..., /images/..., atau unggah foto langsung.')
      return
    }
    setProductError('')
    setSavingProduct(true)
    try {
      const cat = categoryMap.get(editingProduct.categoryId)
      await onUpsertProduct({
        ...editingProduct,
        name: editingProduct.name.trim(),
        sku: editingProduct.sku.trim() || 'SKU-00',
        categoryId: cat ? cat.id : '',
        accentColor: cat?.accent ?? '#52524E',
        imageUrl: trimmedImg,
      })
      setEditingProduct(null)
    } catch (err) {
      setProductError(
        err instanceof Error ? err.message : 'Gagal menyimpan menu ke Firestore.'
      )
    } finally {
      setSavingProduct(false)
    }
  }

  const handleInlineCreateCategory = async () => {
    const trimmed = inlineCatName.trim()
    if (!trimmed || savingCat) return
    setSavingCat(true)
    setProductError('')
    try {
      const created = await onAddCategory(trimmed, ACCENT_CHOICES[categories.length % ACCENT_CHOICES.length])
      if (created && editingProduct) {
        setEditingProduct({
          ...editingProduct,
          categoryId: created.id,
          accentColor: created.accent,
        })
      }
      setInlineCatName('')
      setShowInlineCatAdd(false)
    } catch (err) {
      setProductError(err instanceof Error ? err.message : 'Gagal membuat kategori di Firestore.')
    } finally {
      setSavingCat(false)
    }
  }

  const toggleModifierGroup = (mgId: string) => {
    if (!editingProduct) return
    const current = editingProduct.modifierGroupIds ?? []
    const exists = current.includes(mgId)
    setEditingProduct({
      ...editingProduct,
      modifierGroupIds: exists ? current.filter((id) => id !== mgId) : [...current, mgId],
    })
  }

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newCatName.trim() || savingCat) return
    setCatError('')
    setSavingCat(true)
    try {
      await onAddCategory(newCatName, newCatAccent)
      setNewCatName('')
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Gagal menyimpan kategori ke Firestore.')
    } finally {
      setSavingCat(false)
    }
  }

  const handleSaveEditCategory = async (catId: string) => {
    if (!editCatName.trim() || savingCat) return
    setCatError('')
    setSavingCat(true)
    try {
      await onUpdateCategory(catId, editCatName, editCatAccent)
      setEditingCatId(null)
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Gagal mengubah kategori di Firestore.')
    } finally {
      setSavingCat(false)
    }
  }

  const handleCreateModifierGroup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingMod) return
    setModError('')
    const parsedOptions = modOptionsText
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part, idx) => {
        const [rawLabel, rawDelta] = part.split(':')
        return {
          id: `opt-${Date.now()}-${idx}`,
          label: (rawLabel ?? '').trim(),
          priceDelta: Math.max(0, Number((rawDelta ?? '').replace(/\D/g, '')) || 0),
        }
      })
      .filter((o) => o.label)

    if (!modName.trim() || parsedOptions.length === 0) {
      setModError('Masukkan nama varian dan minimal 1 pilihan (pisahkan koma, misal: Iced, Hot atau Oat Milk:8000).')
      return
    }

    setSavingMod(true)
    try {
      await onUpsertModifierGroup({
        id: `mg-${Date.now()}`,
        name: modName.trim(),
        required: modRequired,
        multiSelect: modMultiSelect,
        options: parsedOptions,
      })
      setModName('')
      setModOptionsText('')
      setModRequired(false)
      setModMultiSelect(false)
    } catch (err) {
      setModError(err instanceof Error ? err.message : 'Gagal menyimpan varian ke Firestore.')
    } finally {
      setSavingMod(false)
    }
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
              value={effectiveCatFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="appearance-none pl-3.5 pr-8 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[12.5px] font-semibold focus:outline-none focus:bg-white focus:border-[#111111] cursor-pointer"
            >
              <option value="all">Semua Kategori ({products.length})</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              {products.some((p) => !p.categoryId || !categoryMap.has(p.categoryId)) && (
                <option value="uncategorized">Tanpa Kategori</option>
              )}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#64645F] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={importFileRef}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={handleImportCatalogFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => exportProductsToCsv(products, categories, storeName)}
            disabled={products.length === 0}
            className="px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] disabled:opacity-45 disabled:cursor-not-allowed text-[12px] font-semibold text-[#111111] flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Ekspor seluruh data produk ke CSV"
          >
            <Download className="w-3.5 h-3.5 text-[#64645F]" />
            Ekspor Produk
          </button>
          {onBulkImportCatalog && (
            <>
              <button
                type="button"
                onClick={downloadProductTemplateCsv}
                className="px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12px] font-semibold text-[#52524E] hover:text-[#111111] flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Unduh template CSV contoh produk"
              >
                <Download className="w-3.5 h-3.5 text-[#64645F]" />
                Template CSV
              </button>
              <button
                type="button"
                disabled={importingCatalog}
                onClick={() => importFileRef.current?.click()}
                className="px-3 py-2 rounded-[9px] border border-[#0F7B47]/35 bg-[#ECFDF3] hover:bg-[#DDFBE9] disabled:opacity-50 text-[12px] font-bold text-[#0F7B47] flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Impor otomatis daftar menu dari file CSV / JSON tanpa mengetik manual"
              >
                <Upload className="w-3.5 h-3.5" />
                {importingCatalog ? 'Mengimpor...' : 'Impor Produk'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setCatError('')
              setShowCatModal(true)
            }}
            className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12.5px] font-semibold text-[#111111] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5 text-[#64645F]" />
            Kategori ({categories.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setModError('')
              setShowModModal(true)
            }}
            className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12.5px] font-semibold text-[#111111] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#64645F]" />
            Varian ({modifierGroups.length})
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

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {importFeedback && (
          <div
            className={`px-4 py-3 rounded-[11px] border text-[12.5px] font-semibold flex items-center justify-between gap-3 ${
              importFeedback.type === 'success'
                ? 'bg-[#ECFDF3] border-[#A7F3D0] text-[#0F7B47]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
            }`}
          >
            <span>{importFeedback.message}</span>
            <button
              type="button"
              onClick={() => setImportFeedback(null)}
              className="p-1 rounded-md hover:bg-black/5 cursor-pointer shrink-0"
              aria-label="Tutup pemberitahuan impor"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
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
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-4 text-center text-[#8A8A84]">
                      {products.length === 0
                        ? 'Belum ada menu tersimpan di Firestore. Klik "Tambah Menu" agar menu muncul di Kasir.'
                        : 'Tidak ada menu yang cocok dengan pencarian atau filter kategori.'}
                    </td>
                  </tr>
                ) : (
                  filtered.map((prod) => {
                  const cat = categoryMap.get(prod.categoryId)
                  const modIds = prod.modifierGroupIds ?? []
                  const marginPct =
                    prod.price > 0
                      ? Math.round(((prod.price - prod.cost) / prod.price) * 100)
                      : 0
                  return (
                    <tr key={prod.id} className="hover:bg-[#FAFAF8] transition-colors">
                      <td className="py-3.5 px-4 font-mono text-[11.5px] text-[#8A8A84] whitespace-nowrap">
                        {prod.sku || '-'}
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
                            {modIds.length > 0 && (
                              <div className="text-[11.5px] text-[#8A8A84]">
                                Varian:{' '}
                                {modIds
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
                          {cat?.name || 'Tanpa Kategori'}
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
                              onClick={() => void onAdjustStock(prod.id, -1)}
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
                              onClick={() => void onAdjustStock(prod.id, 1)}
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
                          onClick={() => void onToggleAvailability(prod.id)}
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
                                void onDeleteProduct(prod.id)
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
                })
                )}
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
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[12px] font-bold text-[#52524E]">
                      Kategori
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowInlineCatAdd((v) => !v)}
                      className="text-[11px] font-semibold text-[#D94625] hover:underline cursor-pointer"
                    >
                      {showInlineCatAdd ? 'Tutup' : '+ Kategori'}
                    </button>
                  </div>
                  <div className="relative">
                    <select
                      value={editingProduct.categoryId}
                      onChange={(e) =>
                        setEditingProduct({ ...editingProduct, categoryId: e.target.value })
                      }
                      className="w-full appearance-none pl-3 pr-8 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[12.5px] font-medium focus:outline-none focus:bg-white focus:border-[#111111] cursor-pointer"
                    >
                      <option value="">Tanpa Kategori</option>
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
                    step="any"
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
                    step="any"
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

              {showInlineCatAdd && (
                <div className="p-3 rounded-[10px] border border-[#E4E4E0] bg-[#FAFAF8] flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={inlineCatName}
                    onChange={(e) => setInlineCatName(e.target.value)}
                    placeholder="Nama kategori baru..."
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white text-[12.5px] focus:outline-none focus:border-[#111111]"
                  />
                  <button
                    type="button"
                    disabled={savingCat || !inlineCatName.trim()}
                    onClick={() => void handleInlineCreateCategory()}
                    className="px-3.5 py-1.5 rounded-[8px] bg-[#111111] text-white text-[12px] font-bold cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {savingCat ? 'Menyimpan...' : 'Simpan Kategori'}
                  </button>
                </div>
              )}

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

              {/* Stock Tracking & Availability */}
              <div className="p-3.5 rounded-[12px] border border-[#E8E8E4] bg-[#FAFAF8] space-y-3">
                <TactileCheckbox
                  checked={editingProduct.available}
                  onChange={(checked) =>
                    setEditingProduct({ ...editingProduct, available: checked })
                  }
                  label="Tersedia & Tampil Aktif di Kasir"
                  description="Aktifkan agar menu dapat langsung dipesan dari halaman Kasir"
                  className="w-full"
                />

                <div className="border-t border-[#E8E8E4] pt-3">
                  <TactileCheckbox
                    checked={editingProduct.trackStock}
                    onChange={(checked) =>
                      setEditingProduct({
                        ...editingProduct,
                        trackStock: checked,
                        available: checked ? editingProduct.stock > 0 : true,
                      })
                    }
                    label="Lacak Jumlah Stok Harian"
                    description="Cocok untuk pastry, botol siap minum, atau porsi terbatas"
                    className="w-full"
                  />
                </div>

                {editingProduct.trackStock && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E8E8E4]">
                    <div>
                      <label className="block text-[11.5px] font-semibold text-[#64645F] mb-1">
                        Stok Saat Ini
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="any"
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
                        step="any"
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
                <div className="flex items-center justify-between mb-2">
                  <label className="text-[12px] font-bold text-[#52524E]">
                    Opsi Varian / Modifier yang Berlaku
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowModModal(true)}
                    className="text-[11.5px] font-semibold text-[#D94625] hover:underline cursor-pointer"
                  >
                    Kelola Varian
                  </button>
                </div>
                {modifierGroups.length === 0 ? (
                  <p className="text-[12px] text-[#8A8A84] p-3 rounded-[10px] border border-dashed border-[#DFDFDA] bg-[#FAFAF8]">
                    Belum ada grup varian/modifier tersimpan di Firestore. Klik &ldquo;Kelola Varian&rdquo; jika ingin menambahkan opsi (misal: Es/Panas, Level Gula).
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {modifierGroups.map((mg) => {
                      const checked = (editingProduct.modifierGroupIds ?? []).includes(mg.id)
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
                )}
              </div>

              {productError && (
                <div className="p-3 rounded-[10px] bg-[#FEF2F2] border border-[#FECACA] text-[12px] font-medium text-[#DC2626]">
                  {productError}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#EFECE8] bg-[#FAFAF8] flex justify-end gap-2">
              <button
                type="button"
                disabled={savingProduct}
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 rounded-[9px] border border-[#E4E4E0] bg-white text-[12.5px] font-semibold text-[#52524E] cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="px-5 py-2 rounded-[9px] bg-[#D94625] hover:bg-[#C23B1D] text-white text-[12.5px] font-bold cursor-pointer disabled:opacity-50"
              >
                {savingProduct ? 'Menyimpan...' : 'Simpan Menu'}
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
            className="w-full max-w-md bg-white border border-[#E4E4E0] rounded-[18px] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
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
            <div className="p-5 overflow-y-auto space-y-4">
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
                    disabled={savingCat || !newCatName.trim()}
                    className="px-4 py-2 rounded-[9px] bg-[#111111] text-white text-[12.5px] font-bold cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {savingCat ? 'Menyimpan...' : 'Tambah'}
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

              {catError && (
                <div className="p-2.5 rounded-[9px] bg-[#FEF2F2] border border-[#FECACA] text-[12px] font-medium text-[#DC2626]">
                  {catError}
                </div>
              )}

              {categories.length === 0 ? (
                <div className="p-5 rounded-[12px] border border-dashed border-[#DFDFDA] bg-[#FAFAF8] text-center text-[12.5px] text-[#8A8A84]">
                  Belum ada kategori di Firestore. Tambahkan kategori asli toko Anda di atas.
                </div>
              ) : (
                <div className="divide-y divide-[#F2F2EF] border border-[#E8E8E4] rounded-[12px] bg-[#FAFAF8] overflow-hidden">
                  {categories.map((cat) => {
                    const usedCount = products.filter((p) => p.categoryId === cat.id).length
                    const isEditing = editingCatId === cat.id
                    return (
                      <div key={cat.id} className="px-4 py-2.5 text-[13px]">
                        {isEditing ? (
                          <div className="space-y-2">
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={editCatName}
                                onChange={(e) => setEditCatName(e.target.value)}
                                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-[7px] border border-[#E4E4E0] bg-white text-[12.5px]"
                              />
                              <button
                                type="button"
                                disabled={savingCat}
                                onClick={() => void handleSaveEditCategory(cat.id)}
                                className="px-3 py-1.5 rounded-[7px] bg-[#111111] text-white text-[11.5px] font-bold cursor-pointer"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCatId(null)}
                                className="px-2.5 py-1.5 rounded-[7px] border border-[#E4E4E0] bg-white text-[11.5px] cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {ACCENT_CHOICES.map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() => setEditCatAccent(c)}
                                  className={`w-4 h-4 rounded-full cursor-pointer border-2 ${
                                    editCatAccent === c ? 'border-[#111111]' : 'border-transparent'
                                  }`}
                                  style={{ backgroundColor: c }}
                                />
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: cat.accent }}
                              />
                              <span className="font-semibold text-[#111111] truncate">
                                {cat.name}
                              </span>
                              <span className="text-[11.5px] text-[#8A8A84] tabular-nums shrink-0">
                                ({usedCount} menu)
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                title="Ubah kategori"
                                onClick={() => {
                                  setEditingCatId(cat.id)
                                  setEditCatName(cat.name)
                                  setEditCatAccent(cat.accent)
                                }}
                                className="p-1 text-[#787872] hover:text-[#111111] cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Hapus kategori"
                                onClick={() => {
                                  const msg =
                                    usedCount > 0
                                      ? `Hapus kategori "${cat.name}"? ${usedCount} menu di kategori ini akan menjadi Tanpa Kategori.`
                                      : `Hapus kategori "${cat.name}"?`
                                  if (window.confirm(msg)) {
                                    void onDeleteCategory(cat.id).catch((err) =>
                                      setCatError(
                                        err instanceof Error ? err.message : 'Gagal menghapus kategori.'
                                      )
                                    )
                                  }
                                }}
                                className="p-1 text-[#8A8A84] hover:text-[#DC2626] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modifier Groups Modal */}
      {showModModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShowModModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#E4E4E0] rounded-[18px] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="px-5 py-4 border-b border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between">
              <h2 className="text-[15.5px] font-bold text-[#111111]">Kelola Varian / Modifier</h2>
              <button
                type="button"
                onClick={() => setShowModModal(false)}
                className="p-1.5 rounded-full text-[#787872] hover:text-[#111111] hover:bg-[#F1F1EE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <form onSubmit={handleCreateModifierGroup} className="space-y-3">
                <div>
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                    Nama Grup Varian
                  </label>
                  <input
                    type="text"
                    value={modName}
                    onChange={(e) => setModName(e.target.value)}
                    placeholder="Contoh: Suhu Sajian / Topping"
                    className="w-full px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                    Daftar Pilihan (pisahkan koma, opsional `:harga`)
                  </label>
                  <input
                    type="text"
                    value={modOptionsText}
                    onChange={(e) => setModOptionsText(e.target.value)}
                    placeholder="Contoh: Iced, Hot atau Oat Milk:8000, Boba:5000"
                    className="w-full px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                  />
                </div>
                <div className="flex flex-wrap gap-3">
                  <TactileCheckbox
                    checked={modRequired}
                    onChange={setModRequired}
                    label="Wajib pilih 1"
                  />
                  <TactileCheckbox
                    checked={modMultiSelect}
                    onChange={setModMultiSelect}
                    label="Boleh pilih > 1"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingMod}
                  className="w-full py-2 rounded-[9px] bg-[#111111] text-white text-[12.5px] font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingMod ? 'Menyimpan...' : 'Tambah Varian'}
                </button>
              </form>

              {modError && (
                <div className="p-2.5 rounded-[9px] bg-[#FEF2F2] border border-[#FECACA] text-[12px] font-medium text-[#DC2626]">
                  {modError}
                </div>
              )}

              {modifierGroups.length === 0 ? (
                <div className="p-5 rounded-[12px] border border-dashed border-[#DFDFDA] bg-[#FAFAF8] text-center text-[12.5px] text-[#8A8A84]">
                  Belum ada grup varian di Firestore.
                </div>
              ) : (
                <div className="divide-y divide-[#F2F2EF] border border-[#E8E8E4] rounded-[12px] bg-[#FAFAF8] overflow-hidden">
                  {modifierGroups.map((mg) => (
                    <div
                      key={mg.id}
                      className="px-4 py-2.5 flex items-start justify-between gap-2 text-[12.5px]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#111111]">{mg.name}</div>
                        <div className="text-[11.5px] text-[#787872] truncate">
                          {mg.options
                            .map((o) =>
                              o.priceDelta > 0
                                ? `${o.label} (+${formatIDR(o.priceDelta)})`
                                : o.label
                            )
                            .join(', ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Hapus grup varian "${mg.name}"?`)) {
                            void onDeleteModifierGroup(mg.id).catch((err) =>
                              setModError(
                                err instanceof Error ? err.message : 'Gagal menghapus varian.'
                              )
                            )
                          }
                        }}
                        className="p-1 text-[#8A8A84] hover:text-[#DC2626] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
