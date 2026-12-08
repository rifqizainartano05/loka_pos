import type {
  CartItem,
  Category,
  OrderType,
  PaymentMethod,
  Product,
  StoreSettings,
  Transaction,
  TransactionStatus,
} from '../types'

const CATEGORY_ACCENTS = ['#7C2D12', '#0F7B47', '#D97706', '#3F3F46', '#0F766E', '#BE123C']

function escapeCsvCell(val: string | number | boolean | undefined): string {
  const str = String(val ?? '')
  if (str.includes(',') || str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

function detectCsvDelimiter(headerLine: string): ',' | ';' {
  let commaCount = 0
  let semiCount = 0
  let inQuotes = false
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i]
    if (ch === '"') inQuotes = !inQuotes
    else if (!inQuotes && ch === ',') commaCount++
    else if (!inQuotes && ch === ';') semiCount++
  }
  return semiCount > commaCount ? ';' : ','
}

/**
 * Parses CSV text supporting UTF-8 BOM, comma or semicolon delimiter, and quoted cells.
 */
export function parseCsvRows(rawText: string): string[][] {
  const clean = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const firstNewline = clean.indexOf('\n')
  const headerSample = firstNewline >= 0 ? clean.slice(0, firstNewline) : clean
  const delimiter = detectCsvDelimiter(headerSample)

  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(cell.trim())
      cell = ''
    } else if (ch === '\n') {
      row.push(cell.trim())
      if (row.some((c) => c !== '')) rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  row.push(cell.trim())
  if (row.some((c) => c !== '')) rows.push(row)

  return rows
}

function parseBoolCell(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw === '') return fallback
  const v = raw.trim().toLowerCase()
  if (['ya', 'yes', 'true', '1', 'aktif', 'tersedia'].includes(v)) return true
  if (['tidak', 'no', 'false', '0', 'nonaktif', 'habis'].includes(v)) return false
  return fallback
}

function parseNumberCell(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback
  const str = String(raw ?? '').trim()
  if (!str) return fallback
  // Strip currency prefix ("Rp", spaces) and Indonesian thousand separators cleanly
  const cleaned = str.replace(/rp/gi, '').replace(/\s+/g, '')
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.')
    const n = Number(normalized)
    return Number.isFinite(n) ? n : fallback
  }
  const simple = Number(cleaned.replace(/,/g, ''))
  if (Number.isFinite(simple)) return simple
  const digits = Number(cleaned.replace(/\D/g, ''))
  return Number.isFinite(digits) ? digits : fallback
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function safeSlug(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

export function exportProductsToCsv(
  products: Product[],
  categories: Category[],
  storeName = 'loka-pos'
): void {
  const catMap = new Map(categories.map((c) => [c.id, c.name]))
  const headers = [
    'SKU',
    'Nama Produk',
    'Kategori',
    'Harga Jual',
    'HPP',
    'Lacak Stok',
    'Stok',
    'Batas Menipis',
    'Tersedia',
    'Deskripsi',
    'URL Foto',
  ]

  const rows = products.map((p) =>
    [
      p.sku,
      p.name,
      catMap.get(p.categoryId) ?? '',
      p.price,
      p.cost,
      p.trackStock ? 'Ya' : 'Tidak',
      p.stock,
      p.lowStockThreshold,
      p.available ? 'Ya' : 'Tidak',
      p.description ?? '',
      p.imageUrl && p.imageUrl.startsWith('data:') ? '' : p.imageUrl ?? '',
    ]
      .map(escapeCsvCell)
      .join(',')
  )

  const slug = safeSlug(storeName) || 'toko'
  const dateTag = new Date().toISOString().slice(0, 10)
  const content = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n')
  triggerDownload(`produk-${slug}-${dateTag}.csv`, content, 'text/csv;charset=utf-8;')
}

export function downloadProductTemplateCsv(): void {
  const headers = [
    'SKU',
    'Nama Produk',
    'Kategori',
    'Harga Jual',
    'HPP',
    'Lacak Stok',
    'Stok',
    'Batas Menipis',
    'Tersedia',
    'Deskripsi',
    'URL Foto',
  ]
  const sampleRows = [
    [
      'KP-01',
      'Kopi Susu Gula Aren',
      'Kopi & Espresso',
      '22000',
      '8500',
      'Tidak',
      '50',
      '5',
      'Ya',
      'Espresso arabika dengan susu segar dan gula aren',
      '',
    ],
    [
      'PS-01',
      'Butter Croissant',
      'Pastry',
      '25500',
      '11000',
      'Ya',
      '24',
      '5',
      'Ya',
      'Croissant butter panggang harian',
      '',
    ],
  ]
  const content =
    '\uFEFF' +
    [headers.map(escapeCsvCell).join(','), ...sampleRows.map((r) => r.map(escapeCsvCell).join(','))].join(
      '\n'
    )
  triggerDownload('template-impor-produk.csv', content, 'text/csv;charset=utf-8;')
}

export interface ParsedProductsImportResult {
  categoriesToCreate: Category[]
  productsToImport: Product[]
  skippedRows: number
}

export function parseProductsImportFile(
  rawText: string,
  fileName: string,
  existingCategories: Category[],
  existingProducts: Product[]
): ParsedProductsImportResult {
  const catByName = new Map<string, Category>()
  const catById = new Map<string, Category>()
  for (const c of existingCategories) {
    catByName.set(c.name.trim().toLowerCase(), c)
    catById.set(c.id, c)
  }

  const prodBySku = new Map<string, Product>()
  const prodByName = new Map<string, Product>()
  for (const p of existingProducts) {
    if (p.sku.trim()) prodBySku.set(p.sku.trim().toLowerCase(), p)
    if (p.name.trim()) prodByName.set(p.name.trim().toLowerCase(), p)
  }

  const categoriesToCreate: Category[] = []
  const productsToImport: Product[] = []
  let skippedRows = 0

  const resolveOrCreateCategory = (rawCatName: string, rawCatId?: string): Category | null => {
    if (rawCatId && catById.has(rawCatId)) return catById.get(rawCatId)!
    const trimmed = rawCatName.trim().slice(0, 60)
    if (!trimmed) return null
    const existing = catByName.get(trimmed.toLowerCase())
    if (existing) return existing
    const slug = safeSlug(trimmed) || 'kat'
    const newId = `cat-${slug}-${Date.now().toString(36).slice(-4)}${categoriesToCreate.length}`
    const created: Category = {
      id: newId,
      name: trimmed,
      accent: CATEGORY_ACCENTS[(existingCategories.length + categoriesToCreate.length) % CATEGORY_ACCENTS.length],
      sortOrder: existingCategories.length + categoriesToCreate.length + 1,
    }
    catByName.set(trimmed.toLowerCase(), created)
    catById.set(created.id, created)
    categoriesToCreate.push(created)
    return created
  }

  const isJson = fileName.toLowerCase().endsWith('.json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')
  if (isJson) {
    const parsed = JSON.parse(rawText) as unknown
    const rawCats =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray((parsed as { categories?: unknown[] }).categories)
        ? ((parsed as { categories: Record<string, unknown>[] }).categories)
        : []
    const jsonCatIdToName = new Map<string, string>()
    for (const c of rawCats) {
      const cname = String(c.name ?? c.nama ?? '').trim()
      const cid = String(c.id ?? '').trim()
      if (cname) {
        if (cid) jsonCatIdToName.set(cid, cname)
        resolveOrCreateCategory(cname, cid)
      }
    }

    const rawProds = Array.isArray(parsed)
      ? (parsed as Record<string, unknown>[])
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { products?: unknown[] }).products)
        ? ((parsed as { products: Record<string, unknown>[] }).products)
        : []

    rawProds.forEach((item, idx) => {
      const name = String(item.name ?? item.nama ?? item.namaProduk ?? '').trim().slice(0, 120)
      if (!name) {
        skippedRows++
        return
      }
      const sku = String(item.sku ?? item.kode ?? '').trim().slice(0, 40)
      const matchedExisting =
        (sku ? prodBySku.get(sku.toLowerCase()) : undefined) ?? prodByName.get(name.toLowerCase())
      const catName = String(
        item.category ?? item.kategori ?? (item.categoryId ? jsonCatIdToName.get(String(item.categoryId)) ?? '' : '')
      )
      const cat = resolveOrCreateCategory(catName, typeof item.categoryId === 'string' ? item.categoryId : undefined)
      const price = Math.max(0, Math.round(parseNumberCell(item.price ?? item.harga ?? item.hargaJual, 0)))
      const cost = Math.max(0, Math.round(parseNumberCell(item.cost ?? item.hpp ?? item.modal, 0)))
      const stock = Math.max(0, Math.round(parseNumberCell(item.stock ?? item.stok, 0)))
      const lowStockThreshold = Math.max(0, Math.round(parseNumberCell(item.lowStockThreshold ?? item.batasMenipis, 5)))
      const trackStock = typeof item.trackStock === 'boolean' ? item.trackStock : parseBoolCell(String(item.trackStock ?? ''), stock > 0)
      const available = typeof item.available === 'boolean' ? item.available : parseBoolCell(String(item.available ?? ''), true)

      productsToImport.push({
        id:
          matchedExisting?.id ??
          (typeof item.id === 'string' && item.id.trim()
            ? item.id.trim().slice(0, 64)
            : `prod-${Date.now()}-${idx}`),
        sku: sku || matchedExisting?.sku || `SKU-${String(existingProducts.length + productsToImport.length + 1).padStart(2, '0')}`,
        name,
        categoryId: cat?.id ?? matchedExisting?.categoryId ?? '',
        price,
        cost,
        available,
        trackStock,
        stock,
        lowStockThreshold,
        accentColor: cat?.accent ?? matchedExisting?.accentColor ?? '#52524E',
        modifierGroupIds: Array.isArray(item.modifierGroupIds)
          ? item.modifierGroupIds.filter((v): v is string => typeof v === 'string').slice(0, 20)
          : matchedExisting?.modifierGroupIds ?? [],
        description: String(item.description ?? item.deskripsi ?? '').trim().slice(0, 500),
        imageUrl: String(item.imageUrl ?? item.foto ?? '').trim().slice(0, 2048),
      })
    })
    return { categoriesToCreate, productsToImport, skippedRows }
  }

  const rows = parseCsvRows(rawText)
  if (rows.length < 2) {
    return { categoriesToCreate, productsToImport, skippedRows }
  }

  const headers = rows[0].map(normalizeHeader)
  const findCol = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.some((a) => h === a || h.includes(a)))

  const colSku = findCol(['sku', 'kode'])
  const colName = findCol(['namaproduk', 'namamenu', 'produk', 'menu', 'name', 'nama'])
  const colCat = findCol(['kategori', 'category', 'grup'])
  const colPrice = findCol(['hargajual', 'harga', 'price', 'nominal'])
  const colCost = findCol(['hpp', 'modal', 'cost', 'hargabeli'])
  const colTrack = findCol(['lacakstok', 'trackstock', 'lacak'])
  const colStock = findCol(['stok', 'stock', 'qty'])
  const colLow = findCol(['batasmenipis', 'lowstock', 'minstok'])
  const colAvail = findCol(['tersedia', 'available', 'status'])
  const colDesc = findCol(['deskripsi', 'description', 'ket', 'catatan'])
  const colImg = findCol(['urlfoto', 'foto', 'imageurl', 'image', 'gambar'])

  if (colName < 0) {
    throw new Error('Kolom "Nama Produk" atau "Nama" tidak ditemukan di file CSV.')
  }

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r]
    const rawName = (cols[colName] ?? '').trim().slice(0, 120)
    if (!rawName) {
      skippedRows++
      continue
    }

    const rawSku = colSku >= 0 ? (cols[colSku] ?? '').trim().slice(0, 40) : ''
    const existing =
      (rawSku ? prodBySku.get(rawSku.toLowerCase()) : undefined) ?? prodByName.get(rawName.toLowerCase())

    const rawCat = colCat >= 0 ? (cols[colCat] ?? '').trim() : ''
    const cat = resolveOrCreateCategory(rawCat)

    const price = colPrice >= 0 ? Math.max(0, Math.round(parseNumberCell(cols[colPrice], 0))) : 0
    const cost = colCost >= 0 ? Math.max(0, Math.round(parseNumberCell(cols[colCost], 0))) : 0
    const stock = colStock >= 0 ? Math.max(0, Math.round(parseNumberCell(cols[colStock], 0))) : 0
    const lowStock =
      colLow >= 0 ? Math.max(0, Math.round(parseNumberCell(cols[colLow], 5))) : 5
    const trackStock = colTrack >= 0 ? parseBoolCell(cols[colTrack], stock > 0) : stock > 0
    const available = colAvail >= 0 ? parseBoolCell(cols[colAvail], true) : true
    const description = colDesc >= 0 ? (cols[colDesc] ?? '').trim().slice(0, 500) : ''
    const rawImage = colImg >= 0 ? (cols[colImg] ?? '').trim() : ''
    const safeImage =
      rawImage.startsWith('https://') ||
      rawImage.startsWith('http://') ||
      (rawImage.startsWith('/') && !rawImage.startsWith('//') && !rawImage.includes('..'))
        ? rawImage.slice(0, 512)
        : ''

    productsToImport.push({
      id: existing?.id ?? `prod-${Date.now()}-${r}-${Math.random().toString(36).slice(2, 5)}`,
      sku:
        rawSku ||
        existing?.sku ||
        `MN-${String(existingProducts.length + productsToImport.length + 1).padStart(2, '0')}`,
      name: rawName,
      categoryId: cat?.id ?? existing?.categoryId ?? '',
      price,
      cost,
      available,
      trackStock,
      stock,
      lowStockThreshold: lowStock,
      accentColor: cat?.accent ?? existing?.accentColor ?? '#52524E',
      modifierGroupIds: existing?.modifierGroupIds ?? [],
      description,
      imageUrl: safeImage || existing?.imageUrl || '',
    })
  }

  return { categoriesToCreate, productsToImport, skippedRows }
}

function parsePaymentMethodCell(raw: string): PaymentMethod {
  const v = raw.trim().toLowerCase()
  if (v.includes('qris')) return 'qris'
  if (v.includes('kartu') || v.includes('edc') || v.includes('card')) return 'card'
  if (v.includes('split')) return 'split'
  return 'cash'
}

function parseOrderTypeCell(raw: string): OrderType {
  const v = raw.trim().toLowerCase()
  if (v.includes('take')) return 'takeaway'
  if (v.includes('deliv')) return 'delivery'
  return 'dine_in'
}

function parseRincianItems(rawText: string, subtotalFallback: number): CartItem[] {
  const trimmed = rawText.trim()
  if (!trimmed) {
    return [
      {
        cartItemId: `ci-imp-${Date.now()}-0`,
        productId: 'imported',
        sku: 'IMP',
        name: 'Pesanan Impor',
        basePrice: subtotalFallback,
        cost: 0,
        unitPrice: subtotalFallback,
        quantity: 1,
        modifiers: [],
        note: '',
      },
    ]
  }
  const parts = trimmed
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
  const totalQty = parts.reduce((acc, part) => {
    const m = part.match(/^(\d+)\s*x\s+(.+)$/i)
    return acc + (m ? Math.max(1, Number(m[1]) || 1) : 1)
  }, 0)
  const fallbackUnit = totalQty > 0 ? Math.round(subtotalFallback / totalQty) : subtotalFallback

  return parts.map((part, idx) => {
    const m = part.match(/^(\d+)\s*x\s+(.+?)(?:\s*\((.+)\))?$/i)
    const qty = m ? Math.max(1, Math.min(10000, Number(m[1]) || 1)) : 1
    const name = (m ? m[2] : part).trim().slice(0, 120) || 'Item'
    const modLabel = m?.[3]?.trim()
    return {
      cartItemId: `ci-imp-${Date.now()}-${idx}`,
      productId: `imp-${safeSlug(name) || idx}`,
      sku: 'IMP',
      name,
      basePrice: fallbackUnit,
      cost: 0,
      unitPrice: fallbackUnit,
      quantity: qty,
      modifiers: modLabel
        ? [
            {
              groupId: 'imp-mod',
              groupName: 'Varian',
              optionId: 'imp-opt',
              optionLabel: modLabel.slice(0, 80),
              priceDelta: 0,
            },
          ]
        : [],
      note: '',
    }
  })
}

export function exportSalesJson(transactions: Transaction[], storeName = 'loka-pos'): void {
  const slug = safeSlug(storeName) || 'toko'
  const dateTag = new Date().toISOString().slice(0, 10)
  const payload = JSON.stringify({ exportedAt: new Date().toISOString(), transactions }, null, 2)
  triggerDownload(`penjualan-${slug}-${dateTag}.json`, payload, 'application/json')
}

export function parseSalesImportFile(
  rawText: string,
  fileName: string,
  existingTransactions: Transaction[],
  settings: StoreSettings
): { transactionsToImport: Transaction[]; skippedRows: number } {
  const existingInv = new Set(existingTransactions.map((t) => t.invoiceNumber))
  const transactionsToImport: Transaction[] = []
  let skippedRows = 0

  const isJson = fileName.toLowerCase().endsWith('.json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')
  if (isJson) {
    const parsed = JSON.parse(rawText) as unknown
    const rawList = Array.isArray(parsed)
      ? (parsed as Record<string, unknown>[])
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { transactions?: unknown[] }).transactions)
        ? ((parsed as { transactions: Record<string, unknown>[] }).transactions)
        : []

    rawList.slice(0, 300).forEach((tx, idx) => {
      const invoiceNumber = String(tx.invoiceNumber ?? `IMP-${Date.now()}-${idx}`).trim().slice(0, 40)
      if (existingInv.has(invoiceNumber)) {
        skippedRows++
        return
      }
      const total = Math.max(0, Math.round(parseNumberCell(tx.total, 0)))
      const subtotal = Math.max(0, Math.round(parseNumberCell(tx.subtotal, total)))
      const discountAmount = Math.min(subtotal, Math.max(0, Math.round(parseNumberCell(tx.discountAmount, 0))))
      const serviceChargeAmount = Math.max(0, Math.round(parseNumberCell(tx.serviceChargeAmount, 0)))
      const taxAmount = Math.max(0, Math.round(parseNumberCell(tx.taxAmount, 0)))
      const createdRaw = typeof tx.createdAt === 'string' && !Number.isNaN(new Date(tx.createdAt).getTime())
        ? new Date(tx.createdAt).toISOString()
        : new Date().toISOString()

      const rawItems = Array.isArray(tx.items) && tx.items.length > 0
        ? (tx.items as CartItem[]).slice(0, 200).map((it, iIdx) => ({
            cartItemId: String(it.cartItemId || `ci-imp-${iIdx}`).slice(0, 64),
            productId: String(it.productId || 'imported').slice(0, 64),
            sku: String(it.sku || 'IMP').slice(0, 40),
            name: String(it.name || 'Item').slice(0, 120),
            basePrice: Math.max(0, Math.round(Number(it.basePrice) || 0)),
            cost: Math.max(0, Math.round(Number(it.cost) || 0)),
            unitPrice: Math.max(0, Math.round(Number(it.unitPrice) || 0)),
            quantity: Math.max(1, Math.min(10000, Math.round(Number(it.quantity) || 1))),
            modifiers: Array.isArray(it.modifiers) ? it.modifiers.slice(0, 30) : [],
            note: String(it.note || '').slice(0, 200),
          }))
        : parseRincianItems('', subtotal)

      const rawPay = (tx.payment && typeof tx.payment === 'object' ? tx.payment : {}) as Record<string, unknown>
      const method = parsePaymentMethodCell(String(rawPay.method ?? 'cash'))
      const status: TransactionStatus = tx.status === 'void' ? 'void' : 'paid'

      transactionsToImport.push({
        id: `tx-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        invoiceNumber,
        createdAt: createdRaw,
        orderType: parseOrderTypeCell(String(tx.orderType ?? 'dine_in')),
        tableNumber: String(tx.tableNumber ?? '').slice(0, 60),
        customerName: String(tx.customerName ?? '').slice(0, 100),
        cashierName: String(tx.cashierName ?? settings.cashierName ?? '').slice(0, 100),
        shiftId: 'import-shift',
        items: rawItems,
        subtotal,
        discountAmount,
        ...(typeof tx.discountLabel === 'string' && tx.discountLabel ? { discountLabel: tx.discountLabel.slice(0, 100) } : {}),
        serviceChargeRate: Math.min(100, Math.max(0, Number(tx.serviceChargeRate) || 0)),
        serviceChargeAmount,
        taxRate: Math.min(100, Math.max(0, Number(tx.taxRate) || 0)),
        taxAmount,
        total,
        payment:
          method === 'cash'
            ? {
                method: 'cash',
                cashTendered: Math.max(total, Math.round(Number(rawPay.cashTendered) || total)),
                changeAmount: Math.max(0, Math.round(Number(rawPay.changeAmount) || 0)),
              }
            : method === 'split'
              ? {
                  method: 'split',
                  cashPart: Math.min(total, Math.max(0, Math.round(Number(rawPay.cashPart) || 0))),
                  nonCashPart: Math.max(0, total - Math.min(total, Math.max(0, Math.round(Number(rawPay.cashPart) || 0)))),
                  nonCashMethod: rawPay.nonCashMethod === 'card' ? 'card' : 'qris',
                }
              : { method },
        kitchenStatus: 'completed',
        status,
        ...(status === 'void'
          ? {
              voidReason: String(tx.voidReason || 'Impor void').slice(0, 500),
              voidedAt: createdRaw,
            }
          : {}),
      })
      existingInv.add(invoiceNumber)
    })

    return { transactionsToImport, skippedRows }
  }

  const rows = parseCsvRows(rawText)
  if (rows.length < 2) return { transactionsToImport, skippedRows }

  const headers = rows[0].map(normalizeHeader)
  const findCol = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.some((a) => h === a || h.includes(a)))

  const colInv = findCol(['noinvoice', 'invoice', 'nostruk'])
  const colStatus = findCol(['status'])
  const colType = findCol(['layanan', 'ordertype'])
  const colTable = findCol(['meja', 'table'])
  const colCust = findCol(['pelanggan', 'tamu', 'customer'])
  const colCashier = findCol(['kasir', 'cashier'])
  const colPay = findCol(['metodebayar', 'metode', 'payment'])
  const colSubtotal = findCol(['subtotal'])
  const colDiscount = findCol(['diskon', 'discount'])
  const colService = findCol(['servicecharge', 'service'])
  const colTax = findCol(['pajak', 'pb1', 'tax'])
  const colTotal = findCol(['total'])
  const colItems = findCol(['rincianitem', 'item', 'menu'])

  if (colTotal < 0 && colSubtotal < 0) {
    throw new Error('Kolom "Total" atau "Subtotal" tidak ditemukan pada file CSV penjualan.')
  }

  for (let r = 1; r < rows.length && transactionsToImport.length < 300; r++) {
    const cols = rows[r]
    const invoiceNumber =
      (colInv >= 0 ? (cols[colInv] ?? '').trim() : '') ||
      `INV-IMP-${Date.now().toString().slice(-6)}-${String(r).padStart(3, '0')}`
    if (existingInv.has(invoiceNumber)) {
      skippedRows++
      continue
    }

    const total = Math.max(0, Math.round(parseNumberCell(colTotal >= 0 ? cols[colTotal] : cols[colSubtotal], 0)))
    const subtotal =
      colSubtotal >= 0 ? Math.max(0, Math.round(parseNumberCell(cols[colSubtotal], total))) : total
    const discountAmount =
      colDiscount >= 0
        ? Math.min(subtotal, Math.max(0, Math.round(parseNumberCell(cols[colDiscount], 0))))
        : 0
    const serviceChargeAmount =
      colService >= 0 ? Math.max(0, Math.round(parseNumberCell(cols[colService], 0))) : 0
    const taxAmount = colTax >= 0 ? Math.max(0, Math.round(parseNumberCell(cols[colTax], 0))) : 0
    const method = parsePaymentMethodCell(colPay >= 0 ? cols[colPay] ?? 'cash' : 'cash')
    const isVoid = colStatus >= 0 && (cols[colStatus] ?? '').trim().toLowerCase() === 'void'
    const nowIso = new Date().toISOString()

    transactionsToImport.push({
      id: `tx-imp-${Date.now()}-${r}-${Math.random().toString(36).slice(2, 5)}`,
      invoiceNumber: invoiceNumber.slice(0, 40),
      createdAt: nowIso,
      orderType: parseOrderTypeCell(colType >= 0 ? cols[colType] ?? '' : ''),
      tableNumber: colTable >= 0 && cols[colTable] !== '-' ? cols[colTable].slice(0, 60) : '',
      customerName: colCust >= 0 && cols[colCust] !== '-' ? cols[colCust].slice(0, 100) : '',
      cashierName:
        (colCashier >= 0 ? cols[colCashier] : '')?.trim().slice(0, 100) ||
        settings.cashierName.slice(0, 100),
      shiftId: 'import-shift',
      items: parseRincianItems(colItems >= 0 ? cols[colItems] ?? '' : '', subtotal),
      subtotal,
      discountAmount,
      serviceChargeRate: 0,
      serviceChargeAmount,
      taxRate: 0,
      taxAmount,
      total,
      payment:
        method === 'cash'
          ? { method: 'cash', cashTendered: total, changeAmount: 0 }
          : method === 'split'
            ? { method: 'split', cashPart: 0, nonCashPart: total, nonCashMethod: 'qris' }
            : { method },
      kitchenStatus: 'completed',
      status: isVoid ? 'void' : 'paid',
      ...(isVoid ? { voidReason: 'Impor void', voidedAt: nowIso } : {}),
    })
    existingInv.add(invoiceNumber)
  }

  return { transactionsToImport, skippedRows }
}
