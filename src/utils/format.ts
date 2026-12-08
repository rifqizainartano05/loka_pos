import type {
  CartItem,
  DiscountConfig,
  OrderType,
  PaymentBreakdown,
  PaymentMethod,
  StoreSettings,
  Transaction,
} from '../types'

const idrFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
})

const numberFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
})

export function formatIDR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0
  return idrFormatter.format(safe).replace(/\s/g, ' ')
}

export function formatNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0
  return numberFormatter.format(safe)
}

export function parseDateInput(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  if (value && typeof value === 'object') {
    const maybeTs = value as { toDate?: () => Date; seconds?: number; nanoseconds?: number }
    if (typeof maybeTs.toDate === 'function') {
      const d = maybeTs.toDate()
      return Number.isNaN(d.getTime()) ? null : d
    }
    if (typeof maybeTs.seconds === 'number') {
      const ms = maybeTs.seconds * 1000 + Math.floor((maybeTs.nanoseconds ?? 0) / 1e6)
      const d = new Date(ms)
      return Number.isNaN(d.getTime()) ? null : d
    }
  }
  return null
}

export function toIsoString(value: unknown, fallback = ''): string {
  const parsed = parseDateInput(value)
  return parsed ? parsed.toISOString() : fallback
}

export function formatTime(isoString: unknown): string {
  const date = parseDateInput(isoString)
  if (!date) return '--:--'
  return date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export function formatDateTime(isoString: unknown): string {
  const date = parseDateInput(isoString)
  if (!date) return '-'
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export function formatDateOnly(isoString: unknown): string {
  const date = parseDateInput(isoString)
  if (!date) return '-'
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function orderTypeLabel(orderType: OrderType): string {
  switch (orderType) {
    case 'dine_in':
      return 'Dine-in'
    case 'takeaway':
      return 'Takeaway'
    case 'delivery':
      return 'Delivery'
  }
}

export function paymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'cash':
      return 'Tunai'
    case 'qris':
      return 'QRIS'
    case 'card':
      return 'Kartu / EDC'
    case 'split':
      return 'Split Bayar'
  }
}

export interface CartTotals {
  subtotal: number
  discountAmount: number
  afterDiscount: number
  serviceChargeRate: number
  serviceChargeAmount: number
  taxRate: number
  taxAmount: number
  total: number
  totalItems: number
}

export function calculateCartTotals(
  items: CartItem[],
  discount: DiscountConfig | null,
  settings: StoreSettings
): CartTotals {
  const subtotal = Math.max(
    0,
    Math.round(
      items.reduce(
        (sum, item) => sum + (Number(item.unitPrice) || 0) * (Number(item.quantity) || 0),
        0
      )
    )
  )
  const totalItems = items.reduce((sum, item) => sum + Math.max(0, Number(item.quantity) || 0), 0)

  let discountAmount = 0
  if (discount && subtotal > 0) {
    if (discount.type === 'percent') {
      const pct = Math.min(100, Math.max(0, Number(discount.value) || 0))
      discountAmount = Math.round((subtotal * pct) / 100)
    } else {
      discountAmount = Math.min(subtotal, Math.max(0, Math.round(Number(discount.value) || 0)))
    }
  }

  const afterDiscount = Math.max(0, subtotal - discountAmount)
  const serviceChargeRate = settings.serviceChargeEnabled
    ? Math.min(100, Math.max(0, Number(settings.serviceChargeRate) || 0))
    : 0
  const serviceChargeAmount = Math.round((afterDiscount * serviceChargeRate) / 100)
  const taxableBase = afterDiscount + serviceChargeAmount
  const taxRate = settings.taxEnabled
    ? Math.min(100, Math.max(0, Number(settings.taxRate) || 0))
    : 0
  const taxAmount = Math.round((taxableBase * taxRate) / 100)
  const total = Math.max(0, taxableBase + taxAmount)

  return {
    subtotal,
    discountAmount,
    afterDiscount,
    serviceChargeRate,
    serviceChargeAmount,
    taxRate,
    taxAmount,
    total,
    totalItems,
  }
}

export function generateInvoiceNumber(existingTransactions: Transaction[]): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  const prefix = `INV-${y}${m}${d}-`
  let maxSeq = 0
  for (const t of existingTransactions) {
    const inv = typeof t.invoiceNumber === 'string' ? t.invoiceNumber : ''
    if (!inv.startsWith(prefix)) continue
    const seq = Number(inv.slice(prefix.length))
    if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`
}

export function buildReceiptPlainText(tx: Transaction, settings: StoreSettings): string {
  const lines: string[] = []
  lines.push(settings.storeName.toUpperCase())
  if (settings.address) lines.push(settings.address)
  if (settings.phone) lines.push(`Telp: ${settings.phone}`)
  lines.push('--------------------------------')
  lines.push(`No     : ${tx.invoiceNumber}`)
  lines.push(`Waktu  : ${formatDateTime(tx.createdAt)}`)
  if (tx.cashierName) lines.push(`Kasir  : ${tx.cashierName}`)
  lines.push(
    `Layanan: ${orderTypeLabel(tx.orderType)}${tx.orderType === 'dine_in' && tx.tableNumber ? ` (${tx.tableNumber})` : ''}`
  )
  if (tx.customerName) lines.push(`Tamu   : ${tx.customerName}`)
  if (tx.status === 'void') lines.push(`STATUS : VOID (${tx.voidReason || 'Dibatalkan'})`)
  lines.push('--------------------------------')

  for (const item of tx.items) {
    lines.push(`${item.name}`)
    if (item.modifiers.length > 0) {
      lines.push(`  + ${item.modifiers.map((m) => m.optionLabel).join(', ')}`)
    }
    if (item.note) {
      lines.push(`  * ${item.note}`)
    }
    lines.push(
      `  ${item.quantity} x ${formatIDR(item.unitPrice)} = ${formatIDR(item.unitPrice * item.quantity)}`
    )
  }

  lines.push('--------------------------------')
  lines.push(`Subtotal      : ${formatIDR(tx.subtotal)}`)
  if (tx.discountAmount > 0) {
    lines.push(`Diskon        : -${formatIDR(tx.discountAmount)}`)
  }
  if (tx.serviceChargeAmount > 0) {
    lines.push(`Service (${tx.serviceChargeRate}%) : ${formatIDR(tx.serviceChargeAmount)}`)
  }
  if (tx.taxAmount > 0) {
    lines.push(`PB1 (${tx.taxRate}%)     : ${formatIDR(tx.taxAmount)}`)
  }
  lines.push(`TOTAL         : ${formatIDR(tx.total)}`)
  lines.push(`Bayar (${paymentMethodLabel(tx.payment.method)})`)
  if (tx.payment.method === 'cash' && tx.payment.cashTendered !== undefined) {
    lines.push(`Diterima      : ${formatIDR(tx.payment.cashTendered)}`)
    lines.push(`Kembali       : ${formatIDR(tx.payment.changeAmount ?? 0)}`)
  } else if (tx.payment.method === 'split') {
    lines.push(`Tunai         : ${formatIDR(tx.payment.cashPart ?? 0)}`)
    lines.push(
      `${tx.payment.nonCashMethod === 'card' ? 'Kartu' : 'QRIS'}          : ${formatIDR(tx.payment.nonCashPart ?? 0)}`
    )
  }
  lines.push('--------------------------------')
  if (settings.receiptFooter) lines.push(settings.receiptFooter)
  return lines.join('\n')
}

export function exportTransactionsToCsv(
  transactions: Array<{
    invoiceNumber: string
    createdAt: string
    status: 'paid' | 'void'
    orderType: OrderType
    tableNumber: string
    customerName: string
    cashierName: string
    payment: PaymentBreakdown
    items: CartItem[]
    subtotal: number
    discountAmount: number
    serviceChargeAmount: number
    taxAmount: number
    total: number
  }>
): void {
  const headers = [
    'No Invoice',
    'Waktu',
    'Status',
    'Layanan',
    'Meja',
    'Pelanggan',
    'Kasir',
    'Metode Bayar',
    'Jumlah Item',
    'Subtotal',
    'Diskon',
    'Service Charge',
    'Pajak PB1',
    'Total',
    'Rincian Item',
  ]

  const escapeCsv = (val: string | number) => {
    const str = String(val ?? '')
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`
    }
    return str
  }

  const rows = transactions.map((tx) => {
    const itemSummary = tx.items
      .map(
        (i) =>
          `${i.quantity}x ${i.name}${i.modifiers.length ? ` (${i.modifiers.map((m) => m.optionLabel).join('/')})` : ''}`
      )
      .join('; ')
    const totalQty = tx.items.reduce((s, i) => s + i.quantity, 0)
    return [
      tx.invoiceNumber,
      formatDateTime(tx.createdAt),
      tx.status.toUpperCase(),
      orderTypeLabel(tx.orderType),
      tx.tableNumber || '-',
      tx.customerName || '-',
      tx.cashierName,
      paymentMethodLabel(tx.payment.method),
      totalQty,
      tx.subtotal,
      tx.discountAmount,
      tx.serviceChargeAmount,
      tx.taxAmount,
      tx.total,
      itemSummary,
    ]
      .map(escapeCsv)
      .join(',')
  })

  // UTF-8 BOM for clean Excel compatibility in Indonesia
  const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\n')
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const today = new Date().toISOString().slice(0, 10)
  link.href = url
  link.download = `laporan-kasir-${today}.csv`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function isSameLocalDay(isoA: unknown, dateB: Date): boolean {
  const a = parseDateInput(isoA)
  if (!a) return false
  return (
    a.getFullYear() === dateB.getFullYear() &&
    a.getMonth() === dateB.getMonth() &&
    a.getDate() === dateB.getDate()
  )
}
