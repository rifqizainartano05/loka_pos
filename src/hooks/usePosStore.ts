import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from 'firebase/auth'
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { DEFAULT_STORE_SETTINGS } from '../data/seed'
import {
  clearPendingOwnerName,
  createStaffAuthAccount,
  db as firestoreDb,
  getPendingOwnerName,
} from '../lib/firebase'
import type {
  CartItem,
  CashMovement,
  Category,
  DiscountConfig,
  FinancialReport,
  FinancialReportInvoice,
  FinancialReportTopItem,
  HeldOrder,
  KitchenStatus,
  ModifierGroup,
  OrderType,
  PaymentBreakdown,
  PosDatabase,
  Product,
  SelectedModifier,
  ShiftSession,
  StaffMember,
  StorePermissions,
  StoreRole,
  StoreSettings,
  StoreSummary,
  Transaction,
} from '../types'
import { calculateCartTotals, generateInvoiceNumber, toIsoString } from '../utils/format'

const HEX_COLOR_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/
const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/

export const OWNER_PERMISSIONS: StorePermissions = {
  pos: true,
  orders: true,
  voidOrder: true,
  catalog: true,
  reports: true,
  settings: true,
  shiftDrawer: true,
}

export const DEFAULT_EMPLOYEE_PERMISSIONS: StorePermissions = {
  pos: true,
  orders: true,
  voidOrder: false,
  catalog: false,
  reports: false,
  settings: false,
  shiftDrawer: true,
}

export function normalizePermissions(
  role: StoreRole,
  raw?: Partial<Record<keyof StorePermissions, unknown>> | null
): StorePermissions {
  if (role === 'pemilik') {
    return { ...OWNER_PERMISSIONS }
  }
  const src = raw ?? {}
  return {
    pos: typeof src.pos === 'boolean' ? src.pos : DEFAULT_EMPLOYEE_PERMISSIONS.pos,
    orders: typeof src.orders === 'boolean' ? src.orders : DEFAULT_EMPLOYEE_PERMISSIONS.orders,
    voidOrder:
      typeof src.voidOrder === 'boolean' ? src.voidOrder : DEFAULT_EMPLOYEE_PERMISSIONS.voidOrder,
    catalog: typeof src.catalog === 'boolean' ? src.catalog : DEFAULT_EMPLOYEE_PERMISSIONS.catalog,
    reports: typeof src.reports === 'boolean' ? src.reports : DEFAULT_EMPLOYEE_PERMISSIONS.reports,
    settings:
      typeof src.settings === 'boolean' ? src.settings : DEFAULT_EMPLOYEE_PERMISSIONS.settings,
    shiftDrawer:
      typeof src.shiftDrawer === 'boolean'
        ? src.shiftDrawer
        : DEFAULT_EMPLOYEE_PERMISSIONS.shiftDrawer,
  }
}

function activeStoreStorageKey(uid: string): string {
  return `loka_pos_active_store_${uid}`
}

function loadSelectedStoreId(uid: string): string | null {
  try {
    return localStorage.getItem(activeStoreStorageKey(uid))
  } catch {
    return null
  }
}

function saveSelectedStoreId(uid: string, storeId: string): void {
  try {
    localStorage.setItem(activeStoreStorageKey(uid), storeId)
  } catch {
    // Ignore storage quota errors
  }
}

function settingsStorageKey(uid: string): string {
  return `loka_pos_settings_${uid}`
}

function shiftStorageKey(uid: string): string {
  return `loka_pos_shift_${uid}`
}

function createFreshLocalShift(cashierName = ''): ShiftSession {
  return {
    id: `local-shift-${Date.now()}`,
    openedAt: new Date().toISOString(),
    cashierName,
    openingCash: 0,
    movements: [],
    status: 'open',
  }
}

function loadLocalSettings(uid: string): StoreSettings {
  try {
    const raw = localStorage.getItem(settingsStorageKey(uid))
    if (!raw) return { ...DEFAULT_STORE_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<StoreSettings>
    return {
      ...DEFAULT_STORE_SETTINGS,
      ...parsed,
      tables:
        Array.isArray(parsed.tables) && parsed.tables.length > 0
          ? parsed.tables
          : [...DEFAULT_STORE_SETTINGS.tables],
    }
  } catch {
    return { ...DEFAULT_STORE_SETTINGS }
  }
}

function saveLocalSettings(uid: string, next: StoreSettings): void {
  try {
    localStorage.setItem(settingsStorageKey(uid), JSON.stringify(next))
  } catch {
    // Ignore storage quota errors
  }
}

function loadLocalShift(uid: string, cashierName = ''): ShiftSession {
  try {
    const raw = localStorage.getItem(shiftStorageKey(uid))
    if (!raw) {
      const fresh = createFreshLocalShift(cashierName)
      localStorage.setItem(shiftStorageKey(uid), JSON.stringify(fresh))
      return fresh
    }
    const parsed = JSON.parse(raw) as Partial<ShiftSession>
    return {
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : `local-shift-${Date.now()}`,
      openedAt: typeof parsed.openedAt === 'string' ? parsed.openedAt : new Date().toISOString(),
      cashierName: typeof parsed.cashierName === 'string' ? parsed.cashierName : cashierName,
      openingCash: Math.max(0, Number(parsed.openingCash) || 0),
      movements: Array.isArray(parsed.movements) ? parsed.movements : [],
      status: 'open',
    }
  } catch {
    return createFreshLocalShift(cashierName)
  }
}

function saveLocalShift(uid: string, shift: ShiftSession): void {
  try {
    localStorage.setItem(shiftStorageKey(uid), JSON.stringify(shift))
  } catch {
    // Ignore storage quota errors
  }
}

function resetLocalShift(uid: string, cashierName = ''): ShiftSession {
  const fresh = createFreshLocalShift(cashierName)
  saveLocalShift(uid, fresh)
  return fresh
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v)
      }
    }
    return out as T
  }
  return value
}

function normalizeCartItems(rawItems: unknown): CartItem[] {
  if (!Array.isArray(rawItems)) return []
  return rawItems.map((entry, idx) => {
    const r = isPlainObject(entry) ? entry : {}
    const rawMods = Array.isArray(r.modifiers) ? r.modifiers : []
    const modifiers: SelectedModifier[] = rawMods.map((m, mIdx) => {
      const mod = isPlainObject(m) ? m : {}
      return {
        groupId: typeof mod.groupId === 'string' ? mod.groupId : `mg-${mIdx}`,
        groupName: typeof mod.groupName === 'string' ? mod.groupName : '',
        optionId: typeof mod.optionId === 'string' ? mod.optionId : `opt-${mIdx}`,
        optionLabel: typeof mod.optionLabel === 'string' ? mod.optionLabel : '',
        priceDelta: Number(mod.priceDelta) || 0,
      }
    })
    return {
      cartItemId: typeof r.cartItemId === 'string' && r.cartItemId ? r.cartItemId : `ci-${idx}`,
      productId: typeof r.productId === 'string' ? r.productId : '',
      sku: typeof r.sku === 'string' ? r.sku : '',
      name: typeof r.name === 'string' ? r.name : 'Menu',
      basePrice: Number(r.basePrice) || 0,
      cost: Number(r.cost) || 0,
      unitPrice: Number(r.unitPrice ?? r.basePrice) || 0,
      quantity: Math.max(1, Number(r.quantity) || 1),
      modifiers,
      note: typeof r.note === 'string' ? r.note : '',
    }
  })
}

function normalizeCategory(docId: string, raw: Record<string, unknown>): Category {
  const sortOrder = Number(raw.sortOrder)
  const accent = typeof raw.accent === 'string' && HEX_COLOR_RE.test(raw.accent) ? raw.accent : '#52524E'
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : docId,
    name:
      (typeof raw.name === 'string' && raw.name.trim()) ||
      (typeof raw.nama === 'string' && raw.nama.trim()) ||
      docId,
    accent,
    sortOrder: Number.isFinite(sortOrder) ? sortOrder : 999,
  }
}

function normalizeModifierGroup(docId: string, raw: Record<string, unknown>): ModifierGroup {
  const options = Array.isArray(raw.options)
    ? raw.options.map((opt, idx) => {
        const o = isPlainObject(opt) ? opt : {}
        return {
          id: typeof o.id === 'string' && o.id ? o.id : `opt-${idx}`,
          label: typeof o.label === 'string' ? o.label : `Opsi ${idx + 1}`,
          priceDelta: Math.max(0, Number(o.priceDelta) || 0),
        }
      })
    : []
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : docId,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : docId,
    required: Boolean(raw.required),
    multiSelect: Boolean(raw.multiSelect),
    options,
  }
}

function normalizeProduct(docId: string, raw: Record<string, unknown>): Product {
  const price = Number(raw.price ?? raw.harga)
  const cost = Number(raw.cost ?? raw.hpp)
  const stock = Number(raw.stock)
  const threshold = Number(raw.lowStockThreshold)
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : docId,
    sku: typeof raw.sku === 'string' ? raw.sku : '',
    name:
      (typeof raw.name === 'string' && raw.name.trim()) ||
      (typeof raw.nama === 'string' && raw.nama.trim()) ||
      docId,
    categoryId: typeof raw.categoryId === 'string' ? raw.categoryId : '',
    price: Number.isFinite(price) && price >= 0 ? price : 0,
    cost: Number.isFinite(cost) && cost >= 0 ? cost : 0,
    available: raw.available !== undefined ? Boolean(raw.available) : true,
    trackStock: Boolean(raw.trackStock),
    stock: Number.isFinite(stock) && stock >= 0 ? stock : 0,
    lowStockThreshold: Number.isFinite(threshold) && threshold >= 0 ? threshold : 0,
    accentColor:
      typeof raw.accentColor === 'string' && HEX_COLOR_RE.test(raw.accentColor)
        ? raw.accentColor
        : '#52524E',
    modifierGroupIds: Array.isArray(raw.modifierGroupIds)
      ? raw.modifierGroupIds.filter((id): id is string => typeof id === 'string')
      : [],
    description: typeof raw.description === 'string' ? raw.description : '',
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : '',
  }
}

function normalizeHeldOrder(docId: string, raw: Record<string, unknown>): HeldOrder {
  const orderType: OrderType =
    raw.orderType === 'takeaway' || raw.orderType === 'delivery' ? raw.orderType : 'dine_in'
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : docId,
    label: typeof raw.label === 'string' ? raw.label : 'Pesanan Ditahan',
    orderType,
    tableNumber: typeof raw.tableNumber === 'string' ? raw.tableNumber : '',
    customerName: typeof raw.customerName === 'string' ? raw.customerName : '',
    items: normalizeCartItems(raw.items),
    discount: isPlainObject(raw.discount) ? (raw.discount as unknown as DiscountConfig) : null,
    heldAt: toIsoString(raw.heldAt ?? raw.serverCreatedAt, new Date(0).toISOString()),
  }
}

function normalizePayment(rawPayValue: unknown): PaymentBreakdown {
  const rawPay = isPlainObject(rawPayValue) ? rawPayValue : {}
  const method =
    rawPay.method === 'qris' || rawPay.method === 'card' || rawPay.method === 'split'
      ? rawPay.method
      : 'cash'
  return {
    method,
    ...(rawPay.cashTendered !== undefined ? { cashTendered: Number(rawPay.cashTendered) || 0 } : {}),
    ...(rawPay.changeAmount !== undefined ? { changeAmount: Number(rawPay.changeAmount) || 0 } : {}),
    ...(rawPay.cashPart !== undefined ? { cashPart: Number(rawPay.cashPart) || 0 } : {}),
    ...(rawPay.nonCashPart !== undefined ? { nonCashPart: Number(rawPay.nonCashPart) || 0 } : {}),
    ...(rawPay.nonCashMethod === 'qris' || rawPay.nonCashMethod === 'card'
      ? { nonCashMethod: rawPay.nonCashMethod }
      : {}),
    ...(typeof rawPay.referenceCode === 'string' ? { referenceCode: rawPay.referenceCode } : {}),
  }
}

function normalizeTransaction(docId: string, raw: Record<string, unknown>): Transaction {
  const orderType: OrderType =
    raw.orderType === 'takeaway' || raw.orderType === 'delivery' ? raw.orderType : 'dine_in'
  const kitchenStatus: KitchenStatus =
    raw.kitchenStatus === 'ready' || raw.kitchenStatus === 'completed'
      ? raw.kitchenStatus
      : 'preparing'
  const status = raw.status === 'void' ? 'void' : 'paid'
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : docId,
    invoiceNumber: typeof raw.invoiceNumber === 'string' && raw.invoiceNumber ? raw.invoiceNumber : docId,
    createdAt: toIsoString(raw.createdAt ?? raw.serverCreatedAt, new Date(0).toISOString()),
    orderType,
    tableNumber: typeof raw.tableNumber === 'string' ? raw.tableNumber : '',
    customerName: typeof raw.customerName === 'string' ? raw.customerName : '',
    cashierName: typeof raw.cashierName === 'string' ? raw.cashierName : '',
    shiftId: typeof raw.shiftId === 'string' ? raw.shiftId : '',
    items: normalizeCartItems(raw.items),
    subtotal: Number(raw.subtotal) || 0,
    discountAmount: Number(raw.discountAmount) || 0,
    discountLabel: typeof raw.discountLabel === 'string' ? raw.discountLabel : undefined,
    serviceChargeRate: Number(raw.serviceChargeRate) || 0,
    serviceChargeAmount: Number(raw.serviceChargeAmount) || 0,
    taxRate: Number(raw.taxRate) || 0,
    taxAmount: Number(raw.taxAmount) || 0,
    total: Number(raw.total) || 0,
    payment: normalizePayment(raw.payment),
    kitchenStatus,
    status,
    voidReason: typeof raw.voidReason === 'string' ? raw.voidReason : undefined,
    voidedAt: raw.voidedAt ? toIsoString(raw.voidedAt) : undefined,
  }
}

function normalizeFinancialReport(docId: string, raw: Record<string, unknown>): FinancialReport {
  const closedAt = toIsoString(
    raw.closedAt ?? raw.serverCreatedAt ?? raw.createdAt,
    new Date(0).toISOString()
  )
  const openedAt = toIsoString(raw.openedAt ?? raw.createdAt, closedAt)

  const topItems: FinancialReportTopItem[] = Array.isArray(raw.topItems)
    ? raw.topItems
        .filter((item): item is Record<string, unknown> => isPlainObject(item))
        .map((item) => ({
          name: typeof item.name === 'string' && item.name ? item.name : 'Menu',
          qty: Math.max(0, Number(item.qty) || 0),
          revenue: Math.max(0, Number(item.revenue) || 0),
        }))
    : normalizeCartItems(raw.items).map((item) => ({
        name: item.name,
        qty: item.quantity,
        revenue: item.unitPrice * item.quantity,
      }))

  const invoices: FinancialReportInvoice[] = Array.isArray(raw.invoices)
    ? raw.invoices
        .filter((inv): inv is Record<string, unknown> => isPlainObject(inv))
        .map((inv) => {
          const pm =
            inv.paymentMethod === 'qris' ||
            inv.paymentMethod === 'card' ||
            inv.paymentMethod === 'split'
              ? inv.paymentMethod
              : 'cash'
          return {
            invoiceNumber:
              typeof inv.invoiceNumber === 'string' && inv.invoiceNumber ? inv.invoiceNumber : '-',
            createdAt: toIsoString(inv.createdAt, closedAt),
            paymentMethod: pm,
            total: Math.max(0, Number(inv.total) || 0),
            status: inv.status === 'void' ? 'void' : 'paid',
          }
        })
    : typeof raw.invoiceNumber === 'string' && raw.invoiceNumber
      ? [
          {
            invoiceNumber: raw.invoiceNumber,
            createdAt: toIsoString(raw.createdAt, closedAt),
            paymentMethod: normalizePayment(raw.payment).method,
            total: Math.max(0, Number(raw.total) || 0),
            status: raw.status === 'void' ? 'void' : 'paid',
          },
        ]
      : []

  const totalRevenue = Number(raw.totalRevenue ?? raw.total) || 0
  const totalServiceCharge = Number(raw.totalServiceCharge ?? raw.serviceChargeAmount) || 0
  const totalTax = Number(raw.totalTax ?? raw.taxAmount) || 0
  const totalCost = Math.max(0, Number(raw.totalCost) || 0)
  const grossProfit =
    raw.grossProfit !== undefined
      ? Number(raw.grossProfit) || 0
      : totalRevenue - totalTax - totalServiceCharge - totalCost

  const legacyMethod = normalizePayment(raw.payment).method
  const cashSales =
    raw.cashSales !== undefined
      ? Number(raw.cashSales) || 0
      : legacyMethod === 'cash'
        ? totalRevenue
        : 0
  const qrisSales =
    raw.qrisSales !== undefined
      ? Number(raw.qrisSales) || 0
      : legacyMethod === 'qris'
        ? totalRevenue
        : 0
  const cardSales =
    raw.cardSales !== undefined
      ? Number(raw.cardSales) || 0
      : legacyMethod === 'card'
        ? totalRevenue
        : 0
  const splitSales =
    raw.splitSales !== undefined
      ? Number(raw.splitSales) || 0
      : legacyMethod === 'split'
        ? totalRevenue
        : 0

  const paidCount =
    raw.paidCount !== undefined
      ? Math.max(0, Number(raw.paidCount) || 0)
      : invoices.filter((i) => i.status === 'paid').length
  const voidCount =
    raw.voidCount !== undefined
      ? Math.max(0, Number(raw.voidCount) || 0)
      : invoices.filter((i) => i.status === 'void').length
  const totalTransactions =
    raw.totalTransactions !== undefined
      ? Math.max(1, Number(raw.totalTransactions) || 0)
      : Math.max(1, invoices.length)

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : docId,
    reportNumber:
      typeof raw.reportNumber === 'string' && raw.reportNumber.trim()
        ? raw.reportNumber
        : typeof raw.invoiceNumber === 'string' && raw.invoiceNumber.trim()
          ? raw.invoiceNumber
          : docId,
    openedAt,
    closedAt,
    cashierName: typeof raw.cashierName === 'string' ? raw.cashierName : '',
    namaToko: typeof raw.namaToko === 'string' ? raw.namaToko : '',
    totalTransactions,
    paidCount,
    voidCount,
    totalItemsSold:
      raw.totalItemsSold !== undefined
        ? Math.max(0, Number(raw.totalItemsSold) || 0)
        : topItems.reduce((sum, i) => sum + i.qty, 0),
    subtotal: Number(raw.subtotal) || 0,
    totalDiscount: Number(raw.totalDiscount ?? raw.discountAmount) || 0,
    totalServiceCharge,
    totalTax,
    totalRevenue,
    totalCost,
    grossProfit,
    cashSales,
    qrisSales,
    cardSales,
    splitSales,
    openingCash: Math.max(0, Number(raw.openingCash) || 0),
    cashIn: Math.max(0, Number(raw.cashIn) || 0),
    cashOut: Math.max(0, Number(raw.cashOut) || 0),
    expectedDrawerCash: Number(raw.expectedDrawerCash) || 0,
    actualDrawerCash: Number(raw.actualDrawerCash) || 0,
    topItems,
    invoices,
  }
}

function normalizeStoreSettings(
  raw: Record<string, unknown>,
  base: StoreSettings = DEFAULT_STORE_SETTINGS
): StoreSettings {
  const rawTables = Array.isArray(raw.tables)
    ? raw.tables
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().slice(0, 40))
        .slice(0, 100)
    : []
  const qrisPayload =
    typeof raw.qrisPayload === 'string' && raw.qrisPayload.trim()
      ? raw.qrisPayload.trim().slice(0, 2000)
      : undefined
  const qrisImageFallback =
    typeof raw.qrisImageFallback === 'string' && raw.qrisImageFallback.trim()
      ? raw.qrisImageFallback.trim().slice(0, 500000)
      : undefined

  return {
    storeName:
      typeof raw.storeName === 'string' ? raw.storeName.trim().slice(0, 100) : base.storeName,
    tagline:
      typeof raw.tagline === 'string' ? raw.tagline.trim().slice(0, 120) : base.tagline,
    address:
      typeof raw.address === 'string' ? raw.address.trim().slice(0, 240) : base.address,
    phone: typeof raw.phone === 'string' ? raw.phone.trim().slice(0, 40) : base.phone,
    receiptFooter:
      typeof raw.receiptFooter === 'string'
        ? raw.receiptFooter.trim().slice(0, 300)
        : base.receiptFooter,
    cashierName:
      typeof raw.cashierName === 'string'
        ? raw.cashierName.trim().slice(0, 80)
        : base.cashierName,
    taxEnabled: typeof raw.taxEnabled === 'boolean' ? raw.taxEnabled : base.taxEnabled,
    taxRate:
      raw.taxRate !== undefined
        ? Math.min(100, Math.max(0, Number(raw.taxRate) || 0))
        : base.taxRate,
    serviceChargeEnabled:
      typeof raw.serviceChargeEnabled === 'boolean'
        ? raw.serviceChargeEnabled
        : base.serviceChargeEnabled,
    serviceChargeRate:
      raw.serviceChargeRate !== undefined
        ? Math.min(100, Math.max(0, Number(raw.serviceChargeRate) || 0))
        : base.serviceChargeRate,
    tables: rawTables.length > 0 ? rawTables : [...base.tables],
    ...(qrisPayload ? { qrisPayload } : {}),
    ...(qrisImageFallback ? { qrisImageFallback } : {}),
  }
}

export interface StoreProfile {
  ownerUid?: string
  namaToko?: string
  email?: string
  passwordPolicyVerified?: boolean
  displayName?: string
  ownerName?: string
  namaPemilik?: string
}

const LEGACY_SEEDED_CATEGORY_IDS = new Set([
  'cat-coffee',
  'cat-noncoffee',
  'cat-food',
  'cat-pastry',
])

export function usePosStore(user: User | null) {
  const [ownedStoreDocs, setOwnedStoreDocs] = useState<Array<{ id: string; data: StoreProfile }>>([])
  const [sharedAccessDocs, setSharedAccessDocs] = useState<
    Array<StaffMember & { storeName: string }>
  >([])
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null)
  const [accessDeniedReason, setAccessDeniedReason] = useState<string>('')
  const [storeProfile, setStoreProfile] = useState<StoreProfile | null>(null)
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([])
  const [settings, setSettings] = useState<StoreSettings>({ ...DEFAULT_STORE_SETTINGS })
  const [activeShift, setActiveShift] = useState<ShiftSession>(() => createFreshLocalShift())
  const [categories, setCategories] = useState<Category[]>([])
  const [modifierGroups, setModifierGroups] = useState<ModifierGroup[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [financialReports, setFinancialReports] = useState<FinancialReport[]>([])
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [firestoreError, setFirestoreError] = useState<string>('')

  const categoryCreatedAtRef = useRef<Map<string, boolean>>(new Map())
  const productCreatedAtRef = useRef<Map<string, boolean>>(new Map())
  const settingsCreatedAtRef = useRef<boolean>(false)

  // Step 1: Discover all accessible stores for signed-in user (owned stores + invited/staff stores)
  useEffect(() => {
    if (!user) {
      setLoading(false)
      setFirestoreError('')
      setOwnedStoreDocs([])
      setSharedAccessDocs([])
      setSelectedStoreId(null)
      setAccessDeniedReason('')
      setStoreProfile(null)
      setStaffMembers([])
      setSettings({ ...DEFAULT_STORE_SETTINGS })
      setActiveShift(createFreshLocalShift())
      setCategories([])
      setModifierGroups([])
      setProducts([])
      setTransactions([])
      setFinancialReports([])
      setHeldOrders([])
      categoryCreatedAtRef.current.clear()
      productCreatedAtRef.current.clear()
      settingsCreatedAtRef.current = false
      return
    }

    let cancelled = false
    const uid = user.uid
    const storeRef = doc(firestoreDb, 'stores', uid)
    const safeEmail = (user.email ?? '').trim().toLowerCase()

    setLoading(true)
    setFirestoreError('')
    setAccessDeniedReason('')
    setSelectedStoreId(loadSelectedStoreId(uid))

    const bootstrapStore = async () => {
      let currentStep = 'init'
      try {
        const pendingName = getPendingOwnerName()
        if (pendingName) {
          clearPendingOwnerName()
        }
        const rawNamaToko = (
          pendingName ||
          user.displayName?.trim() ||
          (user.email ? user.email.split('@')[0] : 'Toko Loka')
        )
          .replace(/[<>\\{}]/g, '')
          .trim()
        const safeNamaToko =
          rawNamaToko.length >= 2 ? rawNamaToko.slice(0, 80) : `${rawNamaToko || 'Toko'} POS`

        currentStep = 'store:discover'
        const [primarySnap, ownedSnap, accessSnap] = await Promise.all([
          getDoc(storeRef),
          getDocs(query(collection(firestoreDb, 'stores'), where('ownerUid', '==', uid))),
          safeEmail
            ? getDocs(
                query(collection(firestoreDb, 'store_access'), where('email', '==', safeEmail))
              )
            : Promise.resolve(null),
        ])

        const accessList = accessSnap
          ? accessSnap.docs.map((d) => d.data() as { active?: boolean })
          : []
        const hasAnyAccessEntry = accessList.length > 0
        const hasActiveStaffInvite = accessList.some((a) => a.active === true)

        const shouldCreatePrimaryOwnerStore =
          Boolean(pendingName) ||
          primarySnap.exists() ||
          (ownedSnap.empty && !hasAnyAccessEntry)

        if (shouldCreatePrimaryOwnerStore) {
          if (!primarySnap.exists()) {
            currentStep = 'store:set'
            await setDoc(storeRef, {
              ownerUid: uid,
              namaToko: safeNamaToko,
              email: safeEmail,
              passwordPolicyVerified: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          } else {
            const existing = primarySnap.data() as StoreProfile
            const existingName =
              existing.namaToko?.trim() ||
              existing.ownerName?.trim() ||
              existing.namaPemilik?.trim() ||
              existing.displayName?.trim() ||
              ''
            const nextName = pendingName ? safeNamaToko : existingName || safeNamaToko
            const nextEmail = safeEmail || (existing.email ?? '').trim().toLowerCase()
            if (
              nextName !== (existing.namaToko ?? '') ||
              nextEmail !== (existing.email ?? '') ||
              existing.passwordPolicyVerified !== true
            ) {
              currentStep = 'store:update'
              await updateDoc(storeRef, {
                namaToko: nextName,
                email: nextEmail,
                passwordPolicyVerified: true,
                updatedAt: serverTimestamp(),
              })
            }
          }
        } else if (ownedSnap.empty && hasAnyAccessEntry && !hasActiveStaffInvite && !cancelled) {
          setAccessDeniedReason(
            'Akses karyawan Anda saat ini dinonaktifkan oleh Pemilik toko. Hubungi Pemilik toko untuk mengaktifkan kembali akses Anda.'
          )
        }
      } catch (err) {
        console.error('[Loka POS Firestore]', currentStep, err)
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Gagal menghubungkan ke Firestore.'
          setFirestoreError(`[${currentStep}] ${msg}`)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void bootstrapStore()

    const unsubOwnedStores = onSnapshot(
      query(collection(firestoreDb, 'stores'), where('ownerUid', '==', uid)),
      (snap) => {
        const docs = snap.docs.map((d) => ({
          id: d.id,
          data: d.data() as StoreProfile,
        }))
        setOwnedStoreDocs(docs)
      },
      (err) => {
        console.error('[Loka POS stores listen]', err)
      }
    )

    const unsubSharedAccess = safeEmail
      ? onSnapshot(
          query(collection(firestoreDb, 'store_access'), where('email', '==', safeEmail)),
          (snap) => {
            const list = snap.docs.map((d) => {
              const raw = d.data() as Record<string, unknown>
              const role: StoreRole = raw.role === 'pemilik' ? 'pemilik' : 'karyawan'
              return {
                id: String(raw.id ?? d.id),
                storeId: String(raw.storeId ?? ''),
                storeName: String(raw.storeName ?? 'Toko'),
                ownerUid: String(raw.ownerUid ?? ''),
                email: String(raw.email ?? safeEmail).toLowerCase(),
                displayName: String(raw.displayName ?? safeEmail),
                role,
                permissions: normalizePermissions(
                  role,
                  isPlainObject(raw.permissions) ? raw.permissions : undefined
                ),
                active: Boolean(raw.active),
              }
            })
            setSharedAccessDocs(list)
          },
          (err) => {
            console.error('[Loka POS store_access listen]', err)
          }
        )
      : () => {}

    return () => {
      cancelled = true
      unsubOwnedStores()
      unsubSharedAccess()
    }
  }, [user])

  const storesList = useMemo<StoreSummary[]>(() => {
    if (!user) return []
    const uid = user.uid
    const map = new Map<string, StoreSummary>()

    for (const entry of ownedStoreDocs) {
      map.set(entry.id, {
        id: entry.id,
        namaToko:
          entry.data.namaToko?.trim() ||
          entry.data.ownerName?.trim() ||
          entry.data.displayName?.trim() ||
          'Toko',
        email: (entry.data.email ?? user.email ?? '').trim().toLowerCase(),
        ownerUid: entry.data.ownerUid || uid,
        role: 'pemilik',
        permissions: { ...OWNER_PERMISSIONS },
        isPrimaryOwner: true,
        active: true,
      })
    }

    for (const acc of sharedAccessDocs) {
      if (!acc.storeId || !acc.active) continue
      if (map.has(acc.storeId)) continue
      map.set(acc.storeId, {
        id: acc.storeId,
        namaToko: acc.storeName || 'Toko',
        email: acc.email,
        ownerUid: acc.ownerUid,
        role: acc.role,
        permissions: normalizePermissions(acc.role, acc.permissions),
        isPrimaryOwner: false,
        active: acc.active,
      })
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.id === uid && b.id !== uid) return -1
      if (b.id === uid && a.id !== uid) return 1
      if (a.isPrimaryOwner !== b.isPrimaryOwner) return a.isPrimaryOwner ? -1 : 1
      return a.namaToko.localeCompare(b.namaToko)
    })
  }, [user, ownedStoreDocs, sharedAccessDocs])

  const activeStore = useMemo<StoreSummary | null>(() => {
    if (storesList.length === 0) return null
    if (selectedStoreId) {
      const matched = storesList.find((s) => s.id === selectedStoreId)
      if (matched) return matched
    }
    return storesList[0]
  }, [storesList, selectedStoreId])

  const activeStoreId = activeStore?.id ?? null
  const currentRole: StoreRole = activeStore?.role ?? 'pemilik'
  const currentPermissions: StorePermissions = useMemo(
    () => activeStore?.permissions ?? { ...OWNER_PERMISSIONS },
    [activeStore]
  )
  const isOriginalOwner = Boolean(
    user && activeStore && (activeStore.ownerUid === user.uid || activeStore.id === user.uid)
  )

  const switchStore = useCallback(
    (storeId: string) => {
      if (!user) return
      setSelectedStoreId(storeId)
      saveSelectedStoreId(user.uid, storeId)
    },
    [user]
  )

  // Step 2: Subscribe to collections for the active store respecting RBAC permissions
  useEffect(() => {
    if (!user || !activeStoreId) return

    const storeId = activeStoreId
    const initialSettings = loadLocalSettings(storeId)
    if (activeStore?.namaToko && initialSettings.storeName === DEFAULT_STORE_SETTINGS.storeName) {
      initialSettings.storeName = activeStore.namaToko
    }
    setSettings(initialSettings)
    setActiveShift(loadLocalShift(storeId, initialSettings.cashierName))
    setFirestoreError('')
    setCategories([])
    setModifierGroups([])
    setProducts([])
    setTransactions([])
    setFinancialReports([])
    setHeldOrders([])
    setStaffMembers([])
    categoryCreatedAtRef.current.clear()
    productCreatedAtRef.current.clear()
    settingsCreatedAtRef.current = false

    const cleanupLegacyData = async () => {
      if (!isOriginalOwner) return
      try {
        const [oldAccountSnap, oldSettingsSnap, oldShiftsSnap, catSnap, prodSnap] =
          await Promise.all([
            getDocs(collection(firestoreDb, 'stores', storeId, 'daftar_akun')),
            getDocs(collection(firestoreDb, 'stores', storeId, 'laporan_settings')),
            getDocs(collection(firestoreDb, 'stores', storeId, 'laporan_shifts')),
            getDocs(collection(firestoreDb, 'stores', storeId, 'menu_categories')),
            getDocs(collection(firestoreDb, 'stores', storeId, 'menu_products')),
          ])

        const usedCatIds = new Set(
          prodSnap.docs
            .map((d) => (d.data() as { categoryId?: string }).categoryId)
            .filter((id): id is string => Boolean(id))
        )

        const refsToDelete = [
          ...oldAccountSnap.docs.map((d) => d.ref),
          ...oldSettingsSnap.docs.map((d) => d.ref),
          ...oldShiftsSnap.docs.map((d) => d.ref),
          ...catSnap.docs
            .filter((d) => LEGACY_SEEDED_CATEGORY_IDS.has(d.id) && !usedCatIds.has(d.id))
            .map((d) => d.ref),
        ]

        for (let i = 0; i < refsToDelete.length; i += 450) {
          const batch = writeBatch(firestoreDb)
          refsToDelete.slice(i, i + 450).forEach((ref) => batch.delete(ref))
          await batch.commit()
        }
      } catch {
        // Ignore cleanup errors cleanly
      }
    }

    void cleanupLegacyData()

    const reportListenError = (label: string, err: { message: string }) => {
      console.error('[Loka POS Firestore listen]', label, err)
      setFirestoreError(`[${label}] ${err.message}`)
    }

    const unsubStore = onSnapshot(
      doc(firestoreDb, 'stores', storeId),
      (snap) => {
        if (snap.exists()) {
          setStoreProfile(snap.data() as StoreProfile)
        }
      },
      (err) => {
        reportListenError('toko', err)
      }
    )

    const unsubCategories = onSnapshot(
      collection(firestoreDb, 'stores', storeId, 'menu_categories'),
      (snap) => {
        const nextCreatedAt = new Map<string, boolean>()
        const list = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>
          nextCreatedAt.set(d.id, Boolean(data.createdAt))
          return normalizeCategory(d.id, data)
        })
        categoryCreatedAtRef.current = nextCreatedAt
        list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
        setCategories(list)
      },
      (err) => {
        reportListenError('kategori', err)
      }
    )

    const unsubModifiers = onSnapshot(
      collection(firestoreDb, 'stores', storeId, 'menu_modifiers'),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeModifierGroup(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => a.name.localeCompare(b.name))
        setModifierGroups(list)
      },
      (err) => {
        reportListenError('varian', err)
      }
    )

    const unsubProducts = onSnapshot(
      collection(firestoreDb, 'stores', storeId, 'menu_products'),
      (snap) => {
        const nextCreatedAt = new Map<string, boolean>()
        const list = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>
          nextCreatedAt.set(d.id, Boolean(data.createdAt))
          return normalizeProduct(d.id, data)
        })
        productCreatedAtRef.current = nextCreatedAt
        list.sort((a, b) => a.name.localeCompare(b.name))
        setProducts(list)
      },
      (err) => {
        reportListenError('produk', err)
      }
    )

    const unsubHeld = currentPermissions.pos
      ? onSnapshot(
          collection(firestoreDb, 'stores', storeId, 'kasir_holds'),
          (snap) => {
            const list = snap.docs
              .map((d) => normalizeHeldOrder(d.id, d.data() as Record<string, unknown>))
              .sort((a, b) => b.heldAt.localeCompare(a.heldAt))
            setHeldOrders(list)
          },
          (err) => {
            reportListenError('pesanan-ditahan', err)
          }
        )
      : () => {}

    const canReadOrders =
      currentPermissions.pos ||
      currentPermissions.orders ||
      currentPermissions.reports ||
      currentPermissions.shiftDrawer

    const unsubOrders = canReadOrders
      ? onSnapshot(
          collection(firestoreDb, 'stores', storeId, 'pesanan_orders'),
          (snap) => {
            const list = snap.docs
              .map((d) => normalizeTransaction(d.id, d.data() as Record<string, unknown>))
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            setTransactions(list)
          },
          (err) => {
            reportListenError('pesanan', err)
          }
        )
      : () => {}

    const canReadReports = currentPermissions.reports || currentPermissions.shiftDrawer
    const unsubFinancialReports = canReadReports
      ? onSnapshot(
          collection(firestoreDb, 'stores', storeId, 'laporan_jualan'),
          (snap) => {
            const list = snap.docs
              .map((d) => normalizeFinancialReport(d.id, d.data() as Record<string, unknown>))
              .sort((a, b) => b.closedAt.localeCompare(a.closedAt))
            setFinancialReports(list)
          },
          (err) => {
            reportListenError('laporan', err)
          }
        )
      : () => {}

    const unsubSettings = onSnapshot(
      doc(firestoreDb, 'stores', storeId, 'pengaturan_toko', 'default'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>
          settingsCreatedAtRef.current = Boolean(data.createdAt)
          const normalized = normalizeStoreSettings(data)
          setSettings(normalized)
          saveLocalSettings(storeId, normalized)
          setActiveShift((prev) => {
            if (prev.cashierName === normalized.cashierName) return prev
            const nextShift = { ...prev, cashierName: normalized.cashierName }
            saveLocalShift(storeId, nextShift)
            return nextShift
          })
        } else {
          settingsCreatedAtRef.current = false
          const base = {
            ...DEFAULT_STORE_SETTINGS,
            storeName: activeStore?.namaToko || DEFAULT_STORE_SETTINGS.storeName,
          }
          setSettings(base)
        }
      },
      (err) => {
        reportListenError('pengaturan', err)
      }
    )

    const canReadStaff = isOriginalOwner || currentRole === 'pemilik' || currentPermissions.settings
    const unsubStaff = canReadStaff
      ? onSnapshot(
          collection(firestoreDb, 'stores', storeId, 'staff_members'),
          (snap) => {
            const list: StaffMember[] = snap.docs
              .map((d) => {
                const raw = d.data() as Record<string, unknown>
                const role: StoreRole = raw.role === 'pemilik' ? 'pemilik' : 'karyawan'
                return {
                  id: String(raw.id ?? d.id),
                  storeId: String(raw.storeId ?? storeId),
                  ownerUid: String(raw.ownerUid ?? ''),
                  email: String(raw.email ?? d.id).toLowerCase(),
                  displayName: String(raw.displayName ?? d.id),
                  role,
                  permissions: normalizePermissions(
                    role,
                    isPlainObject(raw.permissions) ? raw.permissions : undefined
                  ),
                  active: raw.active !== false,
                  createdAt: toIsoString(raw.createdAt),
                  updatedAt: toIsoString(raw.updatedAt),
                }
              })
              .sort((a, b) => a.displayName.localeCompare(b.displayName))
            setStaffMembers(list)
          },
          (err) => {
            reportListenError('akses-staf', err)
          }
        )
      : () => {}

    return () => {
      unsubStore()
      unsubCategories()
      unsubModifiers()
      unsubProducts()
      unsubHeld()
      unsubOrders()
      unsubFinancialReports()
      unsubSettings()
      unsubStaff()
    }
  }, [
    user,
    activeStoreId,
    activeStore?.namaToko,
    isOriginalOwner,
    currentRole,
    currentPermissions.pos,
    currentPermissions.orders,
    currentPermissions.reports,
    currentPermissions.shiftDrawer,
    currentPermissions.settings,
  ])

  const ownerName =
    currentRole === 'karyawan'
      ? user?.displayName?.trim() || user?.email?.trim() || ''
      : storeProfile?.ownerName?.trim() ||
        storeProfile?.namaPemilik?.trim() ||
        user?.displayName?.trim() ||
        storeProfile?.email?.trim() ||
        user?.email?.trim() ||
        ''

  const db: PosDatabase = {
    settings,
    categories,
    modifierGroups,
    products,
    transactions,
    financialReports,
    heldOrders,
    activeShift,
    pastShifts: [],
  }

  const completeSale = useCallback(
    async (params: {
      items: CartItem[]
      orderType: OrderType
      tableNumber: string
      customerName: string
      discount: DiscountConfig | null
      payment: PaymentBreakdown
    }): Promise<Transaction> => {
      const storeId = activeStoreId
      if (!user || !storeId) {
        throw new Error('Pengguna belum login atau toko aktif belum siap.')
      }
      if (!Array.isArray(params.items) || params.items.length === 0) {
        throw new Error('Keranjang pesanan kosong.')
      }

      const sanitizeModifiers = (mods: SelectedModifier[]): SelectedModifier[] =>
        (Array.isArray(mods) ? mods : []).slice(0, 30).map((m, idx) => ({
          groupId: String(m.groupId || `mg-${idx}`).slice(0, 64),
          groupName: String(m.groupName || '').slice(0, 80),
          optionId: String(m.optionId || `opt-${idx}`).slice(0, 64),
          optionLabel: String(m.optionLabel || '').slice(0, 80),
          priceDelta: Math.min(100000000, Math.max(0, Math.round(Number(m.priceDelta) || 0))),
        }))

      const sanitizedItems: CartItem[] = params.items.slice(0, 200).map((item, idx) => {
        const basePrice = Math.min(100000000, Math.max(0, Math.round(Number(item.basePrice) || 0)))
        const unitPrice = Math.min(
          100000000,
          Math.max(0, Math.round(Number(item.unitPrice ?? basePrice) || 0))
        )
        const cost = Math.min(100000000, Math.max(0, Math.round(Number(item.cost) || 0)))
        const quantity = Math.min(10000, Math.max(1, Math.round(Number(item.quantity) || 1)))
        return {
          cartItemId: String(item.cartItemId || `ci-${idx}`).slice(0, 64),
          productId: String(item.productId || '').slice(0, 64),
          sku: String(item.sku || '').slice(0, 40),
          name: String(item.name || 'Menu').trim().slice(0, 120) || 'Menu',
          basePrice,
          cost,
          unitPrice,
          quantity,
          modifiers: sanitizeModifiers(item.modifiers),
          note: String(item.note || '').trim().slice(0, 200),
        }
      })

      const totals = calculateCartTotals(sanitizedItems, params.discount, settings)
      const invoiceNumber = String(generateInvoiceNumber(transactions) || `INV-${Date.now()}`).slice(
        0,
        40
      )
      const txId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const createdAt = new Date().toISOString()

      const refTrim =
        typeof params.payment.referenceCode === 'string' && params.payment.referenceCode.trim()
          ? params.payment.referenceCode.trim().slice(0, 100)
          : undefined

      let sanitizedPayment: PaymentBreakdown
      if (params.payment.method === 'cash') {
        const rawTendered = Math.round(Number(params.payment.cashTendered) || 0)
        if (rawTendered < totals.total - 1) {
          throw new Error('Nominal tunai kurang dari total pembayaran.')
        }
        const cashTendered = Math.max(totals.total, rawTendered)
        sanitizedPayment = {
          method: 'cash',
          cashTendered,
          changeAmount: Math.max(0, cashTendered - totals.total),
        }
      } else if (params.payment.method === 'split') {
        const cashPart = Math.min(
          totals.total,
          Math.max(0, Math.round(Number(params.payment.cashPart) || 0))
        )
        const nonCashPart = Math.max(0, totals.total - cashPart)
        sanitizedPayment = {
          method: 'split',
          cashPart,
          nonCashPart,
          nonCashMethod: params.payment.nonCashMethod === 'card' ? 'card' : 'qris',
          ...(refTrim ? { referenceCode: refTrim } : {}),
        }
      } else {
        sanitizedPayment = {
          method: params.payment.method === 'card' ? 'card' : 'qris',
          ...(refTrim ? { referenceCode: refTrim } : {}),
        }
      }

      const discountLabel =
        params.discount?.label && params.discount.label.trim()
          ? params.discount.label.trim().slice(0, 100)
          : undefined

      const newTx: Transaction = {
        id: txId,
        invoiceNumber,
        createdAt,
        orderType:
          params.orderType === 'takeaway' || params.orderType === 'delivery'
            ? params.orderType
            : 'dine_in',
        tableNumber:
          params.orderType === 'dine_in' ? String(params.tableNumber ?? '').trim().slice(0, 60) : '',
        customerName: String(params.customerName ?? '').trim().slice(0, 100),
        cashierName: String(settings.cashierName || user.displayName || '').trim().slice(0, 100),
        shiftId: String(activeShift.id || 'local-shift').trim().slice(0, 64),
        items: sanitizedItems,
        subtotal: totals.subtotal,
        discountAmount: Math.min(totals.subtotal, totals.discountAmount),
        ...(discountLabel ? { discountLabel } : {}),
        serviceChargeRate: totals.serviceChargeRate,
        serviceChargeAmount: totals.serviceChargeAmount,
        taxRate: totals.taxRate,
        taxAmount: totals.taxAmount,
        total: totals.total,
        payment: sanitizedPayment,
        kitchenStatus: 'preparing',
        status: 'paid',
      }

      // Simpan transaksi utama ke pesanan_orders terlebih dahulu agar struk selalu diproses aman
      try {
        await setDoc(
          doc(firestoreDb, 'stores', storeId, 'pesanan_orders', txId),
          stripUndefined({
            ...newTx,
            serverCreatedAt: serverTimestamp(),
          })
        )
      } catch (err) {
        console.error('[Loka POS completeSale]', err)
        throw err instanceof Error
          ? err
          : new Error('Gagal menyimpan transaksi ke Firestore.')
      }

      // Kurangi stok terpantau di menu_products (terisolasi agar doc produk lama/terhapus tidak membatalkan transaksi lunas)
      const qtyByProduct = new Map<string, number>()
      for (const item of sanitizedItems) {
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) ?? 0) + item.quantity)
      }
      const stockBatch = writeBatch(firestoreDb)
      let hasStockUpdates = false
      for (const prod of products) {
        if (!prod.trackStock) continue
        const soldQty = qtyByProduct.get(prod.id) ?? 0
        if (soldQty === 0) continue
        const nextStock = Math.max(0, Math.round(prod.stock - soldQty))
        stockBatch.update(doc(firestoreDb, 'stores', storeId, 'menu_products', prod.id), {
          stock: nextStock,
          available: nextStock > 0 ? Boolean(prod.available) : false,
          updatedAt: serverTimestamp(),
        })
        hasStockUpdates = true
      }
      if (hasStockUpdates) {
        try {
          await stockBatch.commit()
        } catch (stockErr) {
          console.warn('[Loka POS stock decrement skipped]', stockErr)
        }
      }

      return newTx
    },
    [user, activeStoreId, settings, transactions, activeShift.id, products]
  )

  const voidTransaction = useCallback(
    async (txId: string, reason: string) => {
      if (!user || !activeStoreId) return
      const storeId = activeStoreId
      const target = transactions.find((t) => t.id === txId)
      if (!target || target.status === 'void') return

      const restoreQty = new Map<string, number>()
      for (const item of target.items) {
        restoreQty.set(item.productId, (restoreQty.get(item.productId) ?? 0) + item.quantity)
      }

      const voidReason = reason.trim().slice(0, 500) || 'Dibatalkan kasir'
      const voidedAt = new Date().toISOString()

      await updateDoc(doc(firestoreDb, 'stores', storeId, 'pesanan_orders', txId), {
        status: 'void',
        kitchenStatus: 'completed',
        voidReason,
        voidedAt,
      })

      const stockBatch = writeBatch(firestoreDb)
      let hasRestores = false
      for (const prod of products) {
        if (!prod.trackStock) continue
        const addBack = restoreQty.get(prod.id) ?? 0
        if (addBack === 0) continue
        const nextStock = Math.max(0, Math.round(prod.stock + addBack))
        stockBatch.update(doc(firestoreDb, 'stores', storeId, 'menu_products', prod.id), {
          stock: nextStock,
          available: nextStock > 0 ? true : prod.available,
          updatedAt: serverTimestamp(),
        })
        hasRestores = true
      }
      if (hasRestores) {
        await stockBatch.commit().catch(() => {})
      }
    },
    [user, activeStoreId, transactions, products]
  )

  const updateKitchenStatus = useCallback(
    async (txId: string, kitchenStatus: KitchenStatus) => {
      if (!user || !activeStoreId) return
      await updateDoc(doc(firestoreDb, 'stores', activeStoreId, 'pesanan_orders', txId), {
        kitchenStatus,
      })
    },
    [user, activeStoreId]
  )

  const holdOrder = useCallback(
    async (order: Omit<HeldOrder, 'id' | 'heldAt'>) => {
      if (!user || !activeStoreId) return null
      const holdId = `hold-${Date.now()}`
      const held: HeldOrder = {
        ...order,
        label: String(order.label || '').slice(0, 120),
        tableNumber: String(order.tableNumber || '').slice(0, 60),
        customerName: String(order.customerName || '').slice(0, 100),
        id: holdId,
        heldAt: new Date().toISOString(),
      }
      await setDoc(
        doc(firestoreDb, 'stores', activeStoreId, 'kasir_holds', holdId),
        stripUndefined({
          ...held,
          serverCreatedAt: serverTimestamp(),
        })
      )
      return held
    },
    [user, activeStoreId]
  )

  const removeHeldOrder = useCallback(
    async (heldId: string) => {
      if (!user || !activeStoreId) return
      await deleteDoc(doc(firestoreDb, 'stores', activeStoreId, 'kasir_holds', heldId))
    },
    [user, activeStoreId]
  )

  const buildProductPayload = useCallback(
    (product: Product, hasCreatedAt: boolean) =>
      stripUndefined({
        id: product.id,
        sku: (product.sku ?? '').trim().slice(0, 40),
        name: (product.name ?? '').trim().slice(0, 120),
        categoryId: (product.categoryId ?? '').trim().slice(0, 64),
        price: Math.min(100000000, Math.max(0, Math.round(Number(product.price) || 0))),
        cost: Math.min(100000000, Math.max(0, Math.round(Number(product.cost) || 0))),
        available: Boolean(product.available),
        trackStock: Boolean(product.trackStock),
        stock: Math.min(1000000, Math.max(0, Math.round(Number(product.stock) || 0))),
        lowStockThreshold: Math.min(
          1000000,
          Math.max(0, Math.round(Number(product.lowStockThreshold) || 0))
        ),
        accentColor: HEX_COLOR_RE.test(product.accentColor) ? product.accentColor : '#52524E',
        modifierGroupIds: Array.isArray(product.modifierGroupIds)
          ? product.modifierGroupIds.slice(0, 20)
          : [],
        description: (product.description ?? '').trim().slice(0, 500),
        imageUrl: (product.imageUrl ?? '').trim(),
        createdAt: hasCreatedAt ? undefined : serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    []
  )

  const upsertProduct = useCallback(
    async (product: Product) => {
      if (!user || !activeStoreId) return
      const ref = doc(firestoreDb, 'stores', activeStoreId, 'menu_products', product.id)
      const hasCreatedAt = productCreatedAtRef.current.get(product.id) ?? false
      await setDoc(ref, buildProductPayload(product, hasCreatedAt), { merge: true })
    },
    [user, activeStoreId, buildProductPayload]
  )

  const bulkImportCatalog = useCallback(
    async (categoriesToCreate: Category[], productsToImport: Product[]) => {
      if (!user || !activeStoreId) return
      const storeId = activeStoreId
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = []

      let baseOrder = Math.max(
        0,
        ...categories.map((c) => (Number.isFinite(c.sortOrder) ? c.sortOrder : 0))
      )
      for (const cat of categoriesToCreate) {
        baseOrder++
        const safeAccent = HEX_COLOR_RE.test(cat.accent) ? cat.accent : '#52524E'
        ops.push((batch) =>
          batch.set(
            doc(firestoreDb, 'stores', storeId, 'menu_categories', cat.id),
            {
              id: cat.id,
              name: cat.name.trim().slice(0, 60),
              accent: safeAccent,
              sortOrder: Math.min(10000, Math.max(0, cat.sortOrder || baseOrder)),
              createdAt: serverTimestamp(),
            },
            { merge: true }
          )
        )
      }

      for (const prod of productsToImport) {
        const hasCreatedAt = productCreatedAtRef.current.get(prod.id) ?? false
        ops.push((batch) =>
          batch.set(
            doc(firestoreDb, 'stores', storeId, 'menu_products', prod.id),
            buildProductPayload(prod, hasCreatedAt),
            { merge: true }
          )
        )
      }

      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(firestoreDb)
        ops.slice(i, i + 400).forEach((applyOp) => applyOp(batch))
        await batch.commit()
      }
    },
    [user, activeStoreId, categories, buildProductPayload]
  )

  const bulkImportTransactions = useCallback(
    async (transactionsToImport: Transaction[]) => {
      if (!user || !activeStoreId) return
      const storeId = activeStoreId
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = []

      for (const tx of transactionsToImport.slice(0, 300)) {
        if (!Array.isArray(tx.items) || tx.items.length === 0) continue
        ops.push((batch) =>
          batch.set(
            doc(firestoreDb, 'stores', storeId, 'pesanan_orders', tx.id),
            stripUndefined({
              ...tx,
              serverCreatedAt: serverTimestamp(),
            })
          )
        )
      }

      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(firestoreDb)
        ops.slice(i, i + 400).forEach((applyOp) => applyOp(batch))
        await batch.commit()
      }
    },
    [user, activeStoreId]
  )

  const deleteProduct = useCallback(
    async (productId: string) => {
      if (!user || !activeStoreId) return
      await deleteDoc(doc(firestoreDb, 'stores', activeStoreId, 'menu_products', productId))
    },
    [user, activeStoreId]
  )

  const toggleProductAvailability = useCallback(
    async (productId: string) => {
      if (!user || !activeStoreId) return
      const prod = products.find((p) => p.id === productId)
      if (!prod) return
      await updateDoc(doc(firestoreDb, 'stores', activeStoreId, 'menu_products', productId), {
        available: !prod.available,
        trackStock: prod.trackStock,
        stock: prod.stock,
        updatedAt: serverTimestamp(),
      })
    },
    [user, activeStoreId, products]
  )

  const adjustProductStock = useCallback(
    async (productId: string, delta: number) => {
      if (!user || !activeStoreId) return
      const prod = products.find((p) => p.id === productId)
      if (!prod) return
      const nextStock = Math.max(0, Math.round(prod.stock + delta))
      await updateDoc(doc(firestoreDb, 'stores', activeStoreId, 'menu_products', productId), {
        trackStock: true,
        stock: nextStock,
        available: nextStock > 0,
        updatedAt: serverTimestamp(),
      })
    },
    [user, activeStoreId, products]
  )

  const addCategory = useCallback(
    async (name: string, accent: string): Promise<Category | null> => {
      if (!user || !activeStoreId) return null
      const trimmed = name.trim()
      if (!trimmed) return null
      const nextOrder =
        Math.max(0, ...categories.map((c) => (Number.isFinite(c.sortOrder) ? c.sortOrder : 0))) + 1
      const safeAccent = HEX_COLOR_RE.test(accent) ? accent : '#52524E'
      const catId = `cat-${Date.now()}`
      await setDoc(doc(firestoreDb, 'stores', activeStoreId, 'menu_categories', catId), {
        id: catId,
        name: trimmed.slice(0, 60),
        accent: safeAccent,
        sortOrder: nextOrder,
        createdAt: serverTimestamp(),
      })
      return { id: catId, name: trimmed, accent: safeAccent, sortOrder: nextOrder }
    },
    [user, activeStoreId, categories]
  )

  const updateCategory = useCallback(
    async (categoryId: string, name: string, accent: string) => {
      if (!user || !activeStoreId) return
      const storeId = activeStoreId
      const trimmed = name.trim()
      if (!trimmed) return
      const safeAccent = HEX_COLOR_RE.test(accent) ? accent : '#52524E'
      const existing = categories.find((c) => c.id === categoryId)
      const hasCreatedAt = categoryCreatedAtRef.current.get(categoryId) ?? false
      const batch = writeBatch(firestoreDb)
      batch.set(
        doc(firestoreDb, 'stores', storeId, 'menu_categories', categoryId),
        stripUndefined({
          id: categoryId,
          name: trimmed.slice(0, 60),
          accent: safeAccent,
          sortOrder: existing?.sortOrder ?? 1,
          createdAt: hasCreatedAt ? undefined : serverTimestamp(),
        }),
        { merge: true }
      )
      for (const prod of products) {
        if (prod.categoryId !== categoryId) continue
        const prodHasCreatedAt = productCreatedAtRef.current.get(prod.id) ?? false
        batch.set(
          doc(firestoreDb, 'stores', storeId, 'menu_products', prod.id),
          buildProductPayload({ ...prod, accentColor: safeAccent }, prodHasCreatedAt),
          { merge: true }
        )
      }
      await batch.commit()
    },
    [user, activeStoreId, categories, products, buildProductPayload]
  )

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      if (!user || !activeStoreId) return
      const storeId = activeStoreId
      const batch = writeBatch(firestoreDb)
      batch.delete(doc(firestoreDb, 'stores', storeId, 'menu_categories', categoryId))
      for (const prod of products) {
        if (prod.categoryId !== categoryId) continue
        const prodHasCreatedAt = productCreatedAtRef.current.get(prod.id) ?? false
        batch.set(
          doc(firestoreDb, 'stores', storeId, 'menu_products', prod.id),
          buildProductPayload({ ...prod, categoryId: '' }, prodHasCreatedAt),
          { merge: true }
        )
      }
      await batch.commit()
    },
    [user, activeStoreId, products, buildProductPayload]
  )

  const upsertModifierGroup = useCallback(
    async (group: ModifierGroup) => {
      if (!user || !activeStoreId) return
      const cleanedOptions = group.options
        .filter((o) => o.label.trim())
        .slice(0, 30)
        .map((o, idx) => ({
          id: o.id || `opt-${Date.now()}-${idx}`,
          label: o.label.trim().slice(0, 80),
          priceDelta: Math.max(0, Math.round(Number(o.priceDelta) || 0)),
        }))
      if (!group.name.trim() || cleanedOptions.length === 0) {
        throw new Error('Nama varian dan minimal 1 pilihan harus diisi.')
      }
      await setDoc(doc(firestoreDb, 'stores', activeStoreId, 'menu_modifiers', group.id), {
        id: group.id,
        name: group.name.trim().slice(0, 80),
        required: Boolean(group.required),
        multiSelect: Boolean(group.multiSelect),
        options: cleanedOptions,
      })
    },
    [user, activeStoreId]
  )

  const deleteModifierGroup = useCallback(
    async (groupId: string) => {
      if (!user || !activeStoreId) return
      await deleteDoc(doc(firestoreDb, 'stores', activeStoreId, 'menu_modifiers', groupId))
    },
    [user, activeStoreId]
  )

  const syncStoreAccessName = useCallback(async (storeId: string, cleanedName: string) => {
    try {
      const staffSnap = await getDocs(collection(firestoreDb, 'stores', storeId, 'staff_members'))
      const batch = writeBatch(firestoreDb)
      let hasUpdates = false
      for (const d of staffSnap.docs) {
        const accessId = `${storeId}__${d.id}`
        batch.update(doc(firestoreDb, 'store_access', accessId), {
          storeName: cleanedName,
          updatedAt: serverTimestamp(),
        })
        hasUpdates = true
      }
      if (hasUpdates) await batch.commit()
    } catch {
      // Non-critical name sync
    }
  }, [])

  const updateSettings = useCallback(
    async (partial: Partial<StoreSettings>) => {
      if (!user || !activeStoreId) return
      const storeId = activeStoreId
      const merged: StoreSettings = { ...settings, ...partial }
      const normalized = normalizeStoreSettings(
        merged as unknown as Record<string, unknown>,
        DEFAULT_STORE_SETTINGS
      )

      const settingsRef = doc(firestoreDb, 'stores', storeId, 'pengaturan_toko', 'default')
      let hasCreatedAt = settingsCreatedAtRef.current
      if (!hasCreatedAt) {
        try {
          const snap = await getDoc(settingsRef)
          hasCreatedAt = Boolean(snap.exists() && snap.data()?.createdAt)
        } catch {
          // Proceed as new doc if read check unavailable
        }
      }

      const payload: Record<string, unknown> = {
        id: 'default',
        storeName: normalized.storeName,
        tagline: normalized.tagline,
        address: normalized.address,
        phone: normalized.phone,
        receiptFooter: normalized.receiptFooter,
        cashierName: normalized.cashierName,
        taxEnabled: normalized.taxEnabled,
        taxRate: normalized.taxRate,
        serviceChargeEnabled: normalized.serviceChargeEnabled,
        serviceChargeRate: normalized.serviceChargeRate,
        tables: normalized.tables,
        updatedAt: serverTimestamp(),
      }
      if (!hasCreatedAt) {
        payload.createdAt = serverTimestamp()
      }
      if (normalized.qrisPayload) {
        payload.qrisPayload = normalized.qrisPayload
      } else if (settings.qrisPayload) {
        payload.qrisPayload = deleteField()
      }
      if (normalized.qrisImageFallback) {
        payload.qrisImageFallback = normalized.qrisImageFallback
      } else if (settings.qrisImageFallback) {
        payload.qrisImageFallback = deleteField()
      }

      await setDoc(settingsRef, payload, { merge: true })
      settingsCreatedAtRef.current = true
      setSettings(normalized)
      saveLocalSettings(storeId, normalized)

      if (partial.storeName !== undefined) {
        const cleanedStoreName = normalized.storeName.replace(/[<>\\{}]/g, '').trim()
        if (cleanedStoreName.length >= 2 && cleanedStoreName.length <= 80) {
          try {
            await updateDoc(doc(firestoreDb, 'stores', storeId), {
              namaToko: cleanedStoreName,
              updatedAt: serverTimestamp(),
            })
            await syncStoreAccessName(storeId, cleanedStoreName)
          } catch {
            // Keep settings save resilient even if root store sync is restricted
          }
        }
      }

      if (partial.cashierName !== undefined) {
        setActiveShift((prev) => {
          const nextShift = { ...prev, cashierName: normalized.cashierName }
          saveLocalShift(storeId, nextShift)
          return nextShift
        })
      }
    },
    [user, activeStoreId, settings, syncStoreAccessName]
  )

  const addCashMovement = useCallback(
    async (type: 'in' | 'out', amount: number, reason: string) => {
      if (!user || !activeStoreId || amount <= 0) return
      const movement: CashMovement = {
        id: `mov-${Date.now()}`,
        type,
        amount: Math.round(amount),
        reason: reason.trim() || (type === 'in' ? 'Tambah modal laci' : 'Pengeluaran kas'),
        createdAt: new Date().toISOString(),
        cashierName: settings.cashierName.trim(),
      }
      setActiveShift((prev) => {
        const nextShift: ShiftSession = {
          ...prev,
          movements: [movement, ...prev.movements],
        }
        saveLocalShift(activeStoreId, nextShift)
        return nextShift
      })
    },
    [user, activeStoreId, settings.cashierName]
  )

  const closeShiftAndReset = useCallback(
    async (actualDrawerCash?: number) => {
      if (!user || !activeStoreId) return
      const storeId = activeStoreId

      const [ordersSnap, holdsSnap] = await Promise.all([
        getDocs(collection(firestoreDb, 'stores', storeId, 'pesanan_orders')),
        getDocs(collection(firestoreDb, 'stores', storeId, 'kasir_holds')),
      ])

      const shiftOrders = ordersSnap.docs
        .map((d) => normalizeTransaction(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))

      if (shiftOrders.length > 0) {
        const paidOrders = shiftOrders.filter((t) => t.status === 'paid')
        const now = new Date()
        const closedAt = now.toISOString()
        const pad2 = (n: number) => String(n).padStart(2, '0')
        const reportNumber = `LAP-${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(
          now.getDate()
        )}-${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`
        const reportId = `lap-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`

        let subtotal = 0
        let totalDiscount = 0
        let totalServiceCharge = 0
        let totalTax = 0
        let totalRevenue = 0
        let totalCost = 0
        let totalItemsSold = 0
        let cashSales = 0
        let qrisSales = 0
        let cardSales = 0
        let splitSales = 0
        let drawerCashSales = 0
        const topItemMap = new Map<string, FinancialReportTopItem>()

        for (const tx of paidOrders) {
          subtotal += Math.max(0, Math.round(Number(tx.subtotal) || 0))
          totalDiscount += Math.max(0, Math.round(Number(tx.discountAmount) || 0))
          totalServiceCharge += Math.max(0, Math.round(Number(tx.serviceChargeAmount) || 0))
          totalTax += Math.max(0, Math.round(Number(tx.taxAmount) || 0))
          const txTotal = Math.max(0, Math.round(Number(tx.total) || 0))
          totalRevenue += txTotal

          const method = tx.payment.method
          if (method === 'cash') {
            cashSales += txTotal
            drawerCashSales += txTotal
          } else if (method === 'qris') {
            qrisSales += txTotal
          } else if (method === 'card') {
            cardSales += txTotal
          } else if (method === 'split') {
            splitSales += txTotal
            drawerCashSales += Math.max(0, Math.round(Number(tx.payment.cashPart) || 0))
          }

          for (const item of tx.items) {
            const qty = Math.max(0, Math.round(Number(item.quantity) || 0))
            const unitPrice = Math.max(0, Math.round(Number(item.unitPrice) || 0))
            const unitCost = Math.max(0, Math.round(Number(item.cost) || 0))
            totalItemsSold += qty
            totalCost += unitCost * qty
            const key = item.productId || item.name
            const prev = topItemMap.get(key) ?? { name: item.name, qty: 0, revenue: 0 }
            prev.qty += qty
            prev.revenue += unitPrice * qty
            topItemMap.set(key, prev)
          }
        }

        const grossProfit = Math.round(totalRevenue - totalTax - totalServiceCharge - totalCost)
        const openingCash = Math.max(0, Math.round(activeShift.openingCash || 0))
        const cashIn = activeShift.movements
          .filter((m) => m.type === 'in')
          .reduce((s, m) => s + Math.max(0, Math.round(Number(m.amount) || 0)), 0)
        const cashOut = activeShift.movements
          .filter((m) => m.type === 'out')
          .reduce((s, m) => s + Math.max(0, Math.round(Number(m.amount) || 0)), 0)
        const expectedDrawerCash = Math.round(openingCash + drawerCashSales + cashIn - cashOut)
        const countedActualCash =
          actualDrawerCash !== undefined && Number.isFinite(actualDrawerCash)
            ? Math.max(0, Math.round(actualDrawerCash))
            : expectedDrawerCash

        const reportPayload = stripUndefined({
          id: reportId,
          reportNumber,
          openedAt: toIsoString(activeShift.openedAt, closedAt),
          closedAt,
          cashierName: (settings.cashierName || storeProfile?.namaToko || '').trim().slice(0, 100),
          namaToko: ((storeProfile?.namaToko || settings.storeName || '').trim() || 'Toko').slice(
            0,
            100
          ),
          totalTransactions: shiftOrders.length,
          paidCount: paidOrders.length,
          voidCount: shiftOrders.length - paidOrders.length,
          totalItemsSold,
          subtotal,
          totalDiscount,
          totalServiceCharge,
          totalTax,
          totalRevenue,
          totalCost,
          grossProfit,
          cashSales,
          qrisSales,
          cardSales,
          splitSales,
          openingCash,
          cashIn,
          cashOut,
          expectedDrawerCash,
          actualDrawerCash: countedActualCash,
          topItems: Array.from(topItemMap.values())
            .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
            .slice(0, 20)
            .map((item) => ({
              name: (item.name || 'Menu').slice(0, 120),
              qty: item.qty,
              revenue: item.revenue,
            })),
          invoices: shiftOrders.slice(0, 500).map((tx) => ({
            invoiceNumber: (tx.invoiceNumber || tx.id || 'INV').slice(0, 40),
            createdAt: toIsoString(tx.createdAt, closedAt),
            paymentMethod: tx.payment.method,
            total: Math.max(0, Math.round(Number(tx.total) || 0)),
            status: tx.status,
          })),
          serverCreatedAt: serverTimestamp(),
        })

        await setDoc(doc(firestoreDb, 'stores', storeId, 'laporan_jualan', reportId), reportPayload)
      }

      const refs = [...ordersSnap.docs, ...holdsSnap.docs].map((d) => d.ref)
      for (let i = 0; i < refs.length; i += 450) {
        const batch = writeBatch(firestoreDb)
        refs.slice(i, i + 450).forEach((ref) => batch.delete(ref))
        await batch.commit()
      }

      const fresh = resetLocalShift(storeId, settings.cashierName)
      setActiveShift(fresh)
    },
    [user, activeStoreId, activeShift, settings.cashierName, settings.storeName, storeProfile]
  )

  const deleteFinancialReport = useCallback(
    async (reportId: string) => {
      if (!user || !activeStoreId) return
      await deleteDoc(doc(firestoreDb, 'stores', activeStoreId, 'laporan_jualan', reportId))
    },
    [user, activeStoreId]
  )

  // Multi-store creation, rename & deletion (Pemilik)
  const createStore = useCallback(
    async (namaToko: string): Promise<string> => {
      if (!user) throw new Error('Pengguna belum login.')
      const cleaned = namaToko.replace(/[<>\\{}]/g, '').trim()
      if (cleaned.length < 2 || cleaned.length > 80) {
        throw new Error('Nama toko wajib diisi antara 2 sampai 80 karakter.')
      }
      const newStoreId = `store-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const safeEmail = (user.email ?? '').trim().toLowerCase()
      await setDoc(doc(firestoreDb, 'stores', newStoreId), {
        ownerUid: user.uid,
        namaToko: cleaned,
        email: safeEmail,
        passwordPolicyVerified: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      switchStore(newStoreId)
      return newStoreId
    },
    [user, switchStore]
  )

  const renameStore = useCallback(
    async (storeId: string, namaToko: string) => {
      if (!user) return
      const cleaned = namaToko.replace(/[<>\\{}]/g, '').trim()
      if (cleaned.length < 2 || cleaned.length > 80) {
        throw new Error('Nama toko wajib diisi antara 2 sampai 80 karakter.')
      }
      await updateDoc(doc(firestoreDb, 'stores', storeId), {
        namaToko: cleaned,
        updatedAt: serverTimestamp(),
      })

      try {
        await updateDoc(doc(firestoreDb, 'stores', storeId, 'pengaturan_toko', 'default'), {
          storeName: cleaned,
          updatedAt: serverTimestamp(),
        })
      } catch {
        // Branch store may not have explicit pengaturan_toko doc yet
      }

      await syncStoreAccessName(storeId, cleaned)
    },
    [user, syncStoreAccessName]
  )

  const deleteBranchStore = useCallback(
    async (storeId: string) => {
      if (!user) return
      if (storeId === user.uid) {
        throw new Error('Toko utama akun tidak dapat dihapus.')
      }
      const subcollections = [
        'menu_categories',
        'menu_modifiers',
        'menu_products',
        'kasir_holds',
        'pesanan_orders',
        'laporan_jualan',
        'pengaturan_toko',
        'staff_members',
      ]
      const snaps = await Promise.all([
        ...subcollections.map((sub) => getDocs(collection(firestoreDb, 'stores', storeId, sub))),
        getDocs(query(collection(firestoreDb, 'store_access'), where('storeId', '==', storeId))),
      ])
      const refs = snaps.flatMap((s) => s.docs.map((d) => d.ref))
      for (let i = 0; i < refs.length; i += 450) {
        const batch = writeBatch(firestoreDb)
        refs.slice(i, i + 450).forEach((ref) => batch.delete(ref))
        await batch.commit()
      }
      await deleteDoc(doc(firestoreDb, 'stores', storeId))
      if (activeStoreId === storeId) {
        switchStore(user.uid)
      }
    },
    [user, activeStoreId, switchStore]
  )

  // RBAC Team Access Management (Pemilik & Karyawan)
  const upsertStaffMember = useCallback(
    async (params: {
      email: string
      displayName: string
      role: StoreRole
      permissions: StorePermissions
      active: boolean
      password?: string
    }) => {
      if (!user || !activeStoreId) throw new Error('Toko aktif tidak ditemukan.')
      const storeId = activeStoreId
      const cleanEmail = params.email.trim().toLowerCase()
      const cleanName = params.displayName.trim().slice(0, 80)

      if (!EMAIL_RE.test(cleanEmail)) {
        throw new Error('Format email karyawan/pemilik tidak valid.')
      }
      if (!cleanName) {
        throw new Error('Nama anggota wajib diisi.')
      }
      if (user.email && cleanEmail === user.email.trim().toLowerCase() && isOriginalOwner) {
        throw new Error('Anda adalah Pemilik utama toko ini.')
      }

      if (params.password && params.password.length > 0) {
        const pw = params.password
        const validPw =
          pw.length >= 8 && /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /[0-9]/.test(pw)
        if (!validPw) {
          throw new Error(
            'Kata sandi minimal 8 karakter dan mengandung huruf besar, huruf kecil, serta angka.'
          )
        }
        try {
          await createStaffAuthAccount(cleanEmail, pw, cleanName)
        } catch (err) {
          const code =
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as { code?: string }).code)
              : ''
          if (code === 'auth/email-already-in-use') {
            throw new Error(
              'Email tersebut sudah terdaftar. Kosongkan kolom kata sandi untuk langsung menautkan akun ke toko ini.'
            )
          }
          throw err instanceof Error ? err : new Error('Gagal membuat akun login staf.')
        }
      }

      const normalizedPerms = normalizePermissions(params.role, params.permissions)
      const staffRef = doc(firestoreDb, 'stores', storeId, 'staff_members', cleanEmail)
      const accessId = `${storeId}__${cleanEmail}`
      const accessRef = doc(firestoreDb, 'store_access', accessId)

      const existingStaffSnap = await getDoc(staffRef).catch(() => null)
      const existingAccessSnap = await getDoc(accessRef).catch(() => null)

      const storeOwnerUid = activeStore?.ownerUid || storeProfile?.ownerUid || user.uid
      const storeDisplayName = (activeStore?.namaToko || storeProfile?.namaToko || settings.storeName || 'Toko')
        .trim()
        .slice(0, 100)

      const batch = writeBatch(firestoreDb)
      batch.set(
        staffRef,
        {
          id: cleanEmail,
          storeId,
          ownerUid: storeOwnerUid,
          email: cleanEmail,
          displayName: cleanName,
          role: params.role,
          permissions: normalizedPerms,
          active: Boolean(params.active),
          ...(existingStaffSnap?.exists() && existingStaffSnap.data()?.createdAt
            ? {}
            : { createdAt: serverTimestamp() }),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      )
      batch.set(
        accessRef,
        {
          id: accessId,
          storeId,
          storeName: storeDisplayName,
          ownerUid: storeOwnerUid,
          email: cleanEmail,
          displayName: cleanName,
          role: params.role,
          permissions: normalizedPerms,
          active: Boolean(params.active),
          ...(existingAccessSnap?.exists() && existingAccessSnap.data()?.createdAt
            ? {}
            : { createdAt: serverTimestamp() }),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      )
      await batch.commit()
    },
    [user, activeStoreId, isOriginalOwner, activeStore, storeProfile, settings.storeName]
  )

  const deleteStaffMember = useCallback(
    async (emailLower: string) => {
      if (!user || !activeStoreId) return
      const storeId = activeStoreId
      const cleanEmail = emailLower.trim().toLowerCase()
      const accessId = `${storeId}__${cleanEmail}`
      const batch = writeBatch(firestoreDb)
      batch.delete(doc(firestoreDb, 'stores', storeId, 'staff_members', cleanEmail))
      batch.delete(doc(firestoreDb, 'store_access', accessId))
      await batch.commit()
    },
    [user, activeStoreId]
  )

  return {
    db,
    ownerName,
    loading,
    firestoreError,
    accessDeniedReason,
    storesList,
    activeStoreId,
    activeStore,
    currentRole,
    currentPermissions,
    isOriginalOwner,
    staffMembers,
    switchStore,
    createStore,
    renameStore,
    deleteBranchStore,
    upsertStaffMember,
    deleteStaffMember,
    completeSale,
    voidTransaction,
    updateKitchenStatus,
    holdOrder,
    removeHeldOrder,
    upsertProduct,
    bulkImportCatalog,
    bulkImportTransactions,
    deleteProduct,
    toggleProductAvailability,
    adjustProductStock,
    addCategory,
    updateCategory,
    deleteCategory,
    upsertModifierGroup,
    deleteModifierGroup,
    updateSettings,
    addCashMovement,
    closeShiftAndReset,
    deleteFinancialReport,
  }
}
