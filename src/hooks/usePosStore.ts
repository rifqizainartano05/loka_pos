import { useCallback, useEffect, useRef, useState } from 'react'
import type { User } from 'firebase/auth'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'
import { DEFAULT_STORE_SETTINGS } from '../data/seed'
import {
  clearPendingOwnerName,
  db as firestoreDb,
  getPendingOwnerName,
} from '../lib/firebase'
import type {
  CartItem,
  CashMovement,
  Category,
  DiscountConfig,
  HeldOrder,
  KitchenStatus,
  ModifierGroup,
  OrderType,
  PaymentBreakdown,
  PosDatabase,
  Product,
  SalesReportEntry,
  SelectedModifier,
  ShiftSession,
  StoreSettings,
  Transaction,
} from '../types'
import { calculateCartTotals, generateInvoiceNumber, toIsoString } from '../utils/format'

const HEX_COLOR_RE = /^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/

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

function normalizeSalesReport(docId: string, raw: Record<string, unknown>): SalesReportEntry {
  const orderType: OrderType =
    raw.orderType === 'takeaway' || raw.orderType === 'delivery' ? raw.orderType : 'dine_in'
  const payment = normalizePayment(raw.payment)
  const items = normalizeCartItems(raw.items)
  const subtotal = Number(raw.subtotal) || 0
  const discountAmount = Number(raw.discountAmount) || 0
  const serviceChargeRate = Number(raw.serviceChargeRate) || 0
  const serviceChargeAmount = Number(raw.serviceChargeAmount) || 0
  const taxRate = Number(raw.taxRate) || 0
  const taxAmount = Number(raw.taxAmount) || 0
  const total = Number(raw.total) || 0
  const totalCost =
    raw.totalCost !== undefined
      ? Math.max(0, Number(raw.totalCost) || 0)
      : items.reduce((sum, i) => sum + i.cost * i.quantity, 0)
  const grossProfit =
    raw.grossProfit !== undefined
      ? Number(raw.grossProfit) || 0
      : total - taxAmount - serviceChargeAmount - totalCost
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : docId,
    invoiceNumber: typeof raw.invoiceNumber === 'string' && raw.invoiceNumber ? raw.invoiceNumber : docId,
    createdAt: toIsoString(raw.createdAt ?? raw.serverCreatedAt, new Date(0).toISOString()),
    orderType,
    tableNumber: typeof raw.tableNumber === 'string' ? raw.tableNumber : '',
    customerName: typeof raw.customerName === 'string' ? raw.customerName : '',
    cashierName: typeof raw.cashierName === 'string' ? raw.cashierName : '',
    paymentMethod: payment.method,
    payment,
    subtotal,
    discountAmount,
    discountLabel: typeof raw.discountLabel === 'string' ? raw.discountLabel : undefined,
    serviceChargeRate,
    serviceChargeAmount,
    taxRate,
    taxAmount,
    total,
    totalCost,
    grossProfit,
    items,
    status: raw.status === 'void' ? 'void' : 'paid',
    voidReason: typeof raw.voidReason === 'string' ? raw.voidReason : undefined,
    voidedAt: raw.voidedAt ? toIsoString(raw.voidedAt) : undefined,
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
  const [storeProfile, setStoreProfile] = useState<StoreProfile | null>(null)
  const [settings, setSettings] = useState<StoreSettings>({ ...DEFAULT_STORE_SETTINGS })
  const [activeShift, setActiveShift] = useState<ShiftSession>(() => createFreshLocalShift())
  const [categories, setCategories] = useState<Category[]>([])
  const [modifierGroups, setModifierGroups] = useState<ModifierGroup[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [salesReports, setSalesReports] = useState<SalesReportEntry[]>([])
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [firestoreError, setFirestoreError] = useState<string>('')

  const categoryCreatedAtRef = useRef<Map<string, boolean>>(new Map())
  const productCreatedAtRef = useRef<Map<string, boolean>>(new Map())

  useEffect(() => {
    if (!user) {
      setLoading(false)
      setFirestoreError('')
      setStoreProfile(null)
      setSettings({ ...DEFAULT_STORE_SETTINGS })
      setActiveShift(createFreshLocalShift())
      setCategories([])
      setModifierGroups([])
      setProducts([])
      setTransactions([])
      setSalesReports([])
      setHeldOrders([])
      categoryCreatedAtRef.current.clear()
      productCreatedAtRef.current.clear()
      return
    }

    let cancelled = false
    const uid = user.uid
    const storeRef = doc(firestoreDb, 'stores', uid)

    const initialSettings = loadLocalSettings(uid)
    setSettings(initialSettings)
    setActiveShift(loadLocalShift(uid, initialSettings.cashierName))
    setLoading(true)
    setFirestoreError('')

    const cleanupLegacyData = async () => {
      try {
        const [oldAccountSnap, oldSettingsSnap, oldShiftsSnap, catSnap, prodSnap] =
          await Promise.all([
            getDocs(collection(firestoreDb, 'stores', uid, 'daftar_akun')),
            getDocs(collection(firestoreDb, 'stores', uid, 'laporan_settings')),
            getDocs(collection(firestoreDb, 'stores', uid, 'laporan_shifts')),
            getDocs(collection(firestoreDb, 'stores', uid, 'menu_categories')),
            getDocs(collection(firestoreDb, 'stores', uid, 'menu_products')),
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
        const safeEmail = (user.email ?? '').trim().toLowerCase()

        currentStep = 'store:get'
        const storeSnap = await getDoc(storeRef)
        if (!storeSnap.exists()) {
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
          const existing = storeSnap.data() as StoreProfile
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

        await cleanupLegacyData()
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

    const reportListenError = (label: string, err: { message: string }) => {
      console.error('[Loka POS Firestore listen]', label, err)
      setFirestoreError(`[listen:${label}] ${err.message}`)
    }

    const unsubStore = onSnapshot(
      storeRef,
      (snap) => {
        if (snap.exists()) {
          setStoreProfile(snap.data() as StoreProfile)
        }
      },
      (err) => {
        reportListenError('store', err)
      }
    )

    // Halaman Menu & Stok subcollections (menu_categories & menu_products terpisah di bawah stores/{uid})
    const unsubCategories = onSnapshot(
      collection(firestoreDb, 'stores', uid, 'menu_categories'),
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
        reportListenError('categories', err)
      }
    )

    const unsubModifiers = onSnapshot(
      collection(firestoreDb, 'stores', uid, 'menu_modifiers'),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeModifierGroup(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => a.name.localeCompare(b.name))
        setModifierGroups(list)
      },
      (err) => {
        reportListenError('modifiers', err)
      }
    )

    const unsubProducts = onSnapshot(
      collection(firestoreDb, 'stores', uid, 'menu_products'),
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
        reportListenError('products', err)
      }
    )

    // Halaman Kasir subcollection
    const unsubHeld = onSnapshot(
      collection(firestoreDb, 'stores', uid, 'kasir_holds'),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeHeldOrder(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.heldAt.localeCompare(a.heldAt))
        setHeldOrders(list)
      },
      (err) => {
        reportListenError('holds', err)
      }
    )

    // Halaman Pesanan subcollection
    const unsubOrders = onSnapshot(
      collection(firestoreDb, 'stores', uid, 'pesanan_orders'),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeTransaction(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        setTransactions(list)
      },
      (err) => {
        reportListenError('orders', err)
      }
    )

    // Halaman Laporan unified subcollection: laporan_jualan
    const unsubSalesReports = onSnapshot(
      collection(firestoreDb, 'stores', uid, 'laporan_jualan'),
      (snap) => {
        const list = snap.docs
          .map((d) => normalizeSalesReport(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        setSalesReports(list)
      },
      (err) => {
        reportListenError('laporan_jualan', err)
      }
    )

    return () => {
      cancelled = true
      unsubStore()
      unsubCategories()
      unsubModifiers()
      unsubProducts()
      unsubHeld()
      unsubOrders()
      unsubSalesReports()
    }
  }, [user])

  const ownerName =
    storeProfile?.namaToko?.trim() ||
    storeProfile?.ownerName?.trim() ||
    storeProfile?.namaPemilik?.trim() ||
    storeProfile?.displayName?.trim() ||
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
    salesReports,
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
      if (!user) throw new Error('Pengguna belum login.')
      const uid = user.uid
      const totals = calculateCartTotals(params.items, params.discount, settings)
      const invoiceNumber = generateInvoiceNumber(transactions)
      const txId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const createdAt = new Date().toISOString()

      const newTx: Transaction = {
        id: txId,
        invoiceNumber,
        createdAt,
        orderType: params.orderType,
        tableNumber: params.orderType === 'dine_in' ? params.tableNumber : '',
        customerName: params.customerName.trim(),
        cashierName: settings.cashierName.trim(),
        shiftId: activeShift.id || 'local-shift',
        items: params.items,
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        discountLabel: params.discount?.label,
        serviceChargeRate: totals.serviceChargeRate,
        serviceChargeAmount: totals.serviceChargeAmount,
        taxRate: totals.taxRate,
        taxAmount: totals.taxAmount,
        total: totals.total,
        payment: params.payment,
        kitchenStatus: 'preparing',
        status: 'paid',
      }

      const totalCost = params.items.reduce(
        (sum, item) => sum + (Number(item.cost) || 0) * (Number(item.quantity) || 0),
        0
      )
      const grossProfit = totals.total - totals.taxAmount - totals.serviceChargeAmount - totalCost

      const qtyByProduct = new Map<string, number>()
      for (const item of params.items) {
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) ?? 0) + item.quantity)
      }

      const batch = writeBatch(firestoreDb)
      batch.set(
        doc(firestoreDb, 'stores', uid, 'pesanan_orders', txId),
        stripUndefined({
          ...newTx,
          serverCreatedAt: serverTimestamp(),
        })
      )

      batch.set(
        doc(firestoreDb, 'stores', uid, 'laporan_jualan', txId),
        stripUndefined({
          id: txId,
          invoiceNumber,
          createdAt,
          serverCreatedAt: serverTimestamp(),
          orderType: newTx.orderType,
          tableNumber: newTx.tableNumber,
          customerName: newTx.customerName,
          cashierName: newTx.cashierName,
          paymentMethod: newTx.payment.method,
          payment: newTx.payment,
          subtotal: newTx.subtotal,
          discountAmount: newTx.discountAmount,
          discountLabel: newTx.discountLabel,
          serviceChargeRate: newTx.serviceChargeRate,
          serviceChargeAmount: newTx.serviceChargeAmount,
          taxRate: newTx.taxRate,
          taxAmount: newTx.taxAmount,
          total: newTx.total,
          totalCost,
          grossProfit,
          items: newTx.items,
          status: 'paid',
        })
      )

      for (const prod of products) {
        if (!prod.trackStock) continue
        const soldQty = qtyByProduct.get(prod.id) ?? 0
        if (soldQty === 0) continue
        const nextStock = Math.max(0, prod.stock - soldQty)
        batch.update(doc(firestoreDb, 'stores', uid, 'menu_products', prod.id), {
          stock: nextStock,
          available: nextStock > 0 ? prod.available : false,
          updatedAt: serverTimestamp(),
        })
      }

      await batch.commit()
      return newTx
    },
    [user, settings, transactions, activeShift.id, products]
  )

  const voidTransaction = useCallback(
    async (txId: string, reason: string) => {
      if (!user) return
      const uid = user.uid
      const target = transactions.find((t) => t.id === txId)
      if (!target || target.status === 'void') return

      const restoreQty = new Map<string, number>()
      for (const item of target.items) {
        restoreQty.set(item.productId, (restoreQty.get(item.productId) ?? 0) + item.quantity)
      }

      const voidReason = reason.trim() || 'Dibatalkan kasir'
      const voidedAt = new Date().toISOString()

      const batch = writeBatch(firestoreDb)
      batch.update(doc(firestoreDb, 'stores', uid, 'pesanan_orders', txId), {
        status: 'void',
        kitchenStatus: 'completed',
        voidReason,
        voidedAt,
      })

      if (salesReports.some((r) => r.id === txId)) {
        batch.update(doc(firestoreDb, 'stores', uid, 'laporan_jualan', txId), {
          status: 'void',
          voidReason,
          voidedAt,
        })
      }

      for (const prod of products) {
        if (!prod.trackStock) continue
        const addBack = restoreQty.get(prod.id) ?? 0
        if (addBack === 0) continue
        const nextStock = prod.stock + addBack
        batch.update(doc(firestoreDb, 'stores', uid, 'menu_products', prod.id), {
          stock: nextStock,
          available: nextStock > 0 ? true : prod.available,
          updatedAt: serverTimestamp(),
        })
      }

      await batch.commit()
    },
    [user, transactions, salesReports, products]
  )

  const updateKitchenStatus = useCallback(
    async (txId: string, kitchenStatus: KitchenStatus) => {
      if (!user) return
      await updateDoc(doc(firestoreDb, 'stores', user.uid, 'pesanan_orders', txId), {
        kitchenStatus,
      })
    },
    [user]
  )

  const holdOrder = useCallback(
    async (order: Omit<HeldOrder, 'id' | 'heldAt'>) => {
      if (!user) return null
      const holdId = `hold-${Date.now()}`
      const held: HeldOrder = {
        ...order,
        id: holdId,
        heldAt: new Date().toISOString(),
      }
      await setDoc(
        doc(firestoreDb, 'stores', user.uid, 'kasir_holds', holdId),
        stripUndefined({
          ...held,
          serverCreatedAt: serverTimestamp(),
        })
      )
      return held
    },
    [user]
  )

  const removeHeldOrder = useCallback(
    async (heldId: string) => {
      if (!user) return
      await deleteDoc(doc(firestoreDb, 'stores', user.uid, 'kasir_holds', heldId))
    },
    [user]
  )

  const buildProductPayload = useCallback(
    (product: Product, hasCreatedAt: boolean) =>
      stripUndefined({
        id: product.id,
        sku: (product.sku ?? '').trim().slice(0, 40),
        name: (product.name ?? '').trim().slice(0, 120),
        categoryId: (product.categoryId ?? '').trim().slice(0, 64),
        price: Math.max(0, Math.round(Number(product.price) || 0)),
        cost: Math.max(0, Math.round(Number(product.cost) || 0)),
        available: Boolean(product.available),
        trackStock: Boolean(product.trackStock),
        stock: Math.max(0, Math.round(Number(product.stock) || 0)),
        lowStockThreshold: Math.max(0, Math.round(Number(product.lowStockThreshold) || 0)),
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
      if (!user) return
      const ref = doc(firestoreDb, 'stores', user.uid, 'menu_products', product.id)
      const hasCreatedAt = productCreatedAtRef.current.get(product.id) ?? false
      await setDoc(ref, buildProductPayload(product, hasCreatedAt), { merge: true })
    },
    [user, buildProductPayload]
  )

  const deleteProduct = useCallback(
    async (productId: string) => {
      if (!user) return
      await deleteDoc(doc(firestoreDb, 'stores', user.uid, 'menu_products', productId))
    },
    [user]
  )

  const toggleProductAvailability = useCallback(
    async (productId: string) => {
      if (!user) return
      const prod = products.find((p) => p.id === productId)
      if (!prod) return
      await updateDoc(doc(firestoreDb, 'stores', user.uid, 'menu_products', productId), {
        available: !prod.available,
        trackStock: prod.trackStock,
        stock: prod.stock,
        updatedAt: serverTimestamp(),
      })
    },
    [user, products]
  )

  const adjustProductStock = useCallback(
    async (productId: string, delta: number) => {
      if (!user) return
      const prod = products.find((p) => p.id === productId)
      if (!prod) return
      const nextStock = Math.max(0, prod.stock + delta)
      await updateDoc(doc(firestoreDb, 'stores', user.uid, 'menu_products', productId), {
        trackStock: true,
        stock: nextStock,
        available: nextStock > 0,
        updatedAt: serverTimestamp(),
      })
    },
    [user, products]
  )

  const addCategory = useCallback(
    async (name: string, accent: string): Promise<Category | null> => {
      if (!user) return null
      const trimmed = name.trim()
      if (!trimmed) return null
      const nextOrder =
        Math.max(0, ...categories.map((c) => (Number.isFinite(c.sortOrder) ? c.sortOrder : 0))) + 1
      const safeAccent = HEX_COLOR_RE.test(accent) ? accent : '#52524E'
      const catId = `cat-${Date.now()}`
      await setDoc(doc(firestoreDb, 'stores', user.uid, 'menu_categories', catId), {
        id: catId,
        name: trimmed.slice(0, 60),
        accent: safeAccent,
        sortOrder: nextOrder,
        createdAt: serverTimestamp(),
      })
      return { id: catId, name: trimmed, accent: safeAccent, sortOrder: nextOrder }
    },
    [user, categories]
  )

  const updateCategory = useCallback(
    async (categoryId: string, name: string, accent: string) => {
      if (!user) return
      const trimmed = name.trim()
      if (!trimmed) return
      const safeAccent = HEX_COLOR_RE.test(accent) ? accent : '#52524E'
      const existing = categories.find((c) => c.id === categoryId)
      const hasCreatedAt = categoryCreatedAtRef.current.get(categoryId) ?? false
      const batch = writeBatch(firestoreDb)
      batch.set(
        doc(firestoreDb, 'stores', user.uid, 'menu_categories', categoryId),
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
          doc(firestoreDb, 'stores', user.uid, 'menu_products', prod.id),
          buildProductPayload({ ...prod, accentColor: safeAccent }, prodHasCreatedAt),
          { merge: true }
        )
      }
      await batch.commit()
    },
    [user, categories, products, buildProductPayload]
  )

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      if (!user) return
      const batch = writeBatch(firestoreDb)
      batch.delete(doc(firestoreDb, 'stores', user.uid, 'menu_categories', categoryId))
      for (const prod of products) {
        if (prod.categoryId !== categoryId) continue
        const prodHasCreatedAt = productCreatedAtRef.current.get(prod.id) ?? false
        batch.set(
          doc(firestoreDb, 'stores', user.uid, 'menu_products', prod.id),
          buildProductPayload({ ...prod, categoryId: '' }, prodHasCreatedAt),
          { merge: true }
        )
      }
      await batch.commit()
    },
    [user, products, buildProductPayload]
  )

  const upsertModifierGroup = useCallback(
    async (group: ModifierGroup) => {
      if (!user) return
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
      await setDoc(doc(firestoreDb, 'stores', user.uid, 'menu_modifiers', group.id), {
        id: group.id,
        name: group.name.trim().slice(0, 80),
        required: Boolean(group.required),
        multiSelect: Boolean(group.multiSelect),
        options: cleanedOptions,
      })
    },
    [user]
  )

  const deleteModifierGroup = useCallback(
    async (groupId: string) => {
      if (!user) return
      await deleteDoc(doc(firestoreDb, 'stores', user.uid, 'menu_modifiers', groupId))
    },
    [user]
  )

  // Settings stay purely in localStorage (no laporan_settings in Firebase)
  const updateSettings = useCallback(
    async (partial: Partial<StoreSettings>) => {
      if (!user) return
      const nextSettings: StoreSettings = { ...settings, ...partial }
      setSettings(nextSettings)
      saveLocalSettings(user.uid, nextSettings)
      if (partial.cashierName !== undefined) {
        setActiveShift((prev) => {
          const nextShift = { ...prev, cashierName: partial.cashierName ?? '' }
          saveLocalShift(user.uid, nextShift)
          return nextShift
        })
      }
    },
    [user, settings]
  )

  // Cash drawer shift movements stay purely in localStorage (no laporan_shifts in Firebase)
  const addCashMovement = useCallback(
    async (type: 'in' | 'out', amount: number, reason: string) => {
      if (!user || amount <= 0) return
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
        saveLocalShift(user.uid, nextShift)
        return nextShift
      })
    },
    [user, settings.cashierName]
  )

  const deleteUserTransactions = useCallback(
    async (uid: string) => {
      const [ordersSnap, holdsSnap, reportsSnap] = await Promise.all([
        getDocs(collection(firestoreDb, 'stores', uid, 'pesanan_orders')),
        getDocs(collection(firestoreDb, 'stores', uid, 'kasir_holds')),
        getDocs(collection(firestoreDb, 'stores', uid, 'laporan_jualan')),
      ])

      const refs = [...ordersSnap.docs, ...holdsSnap.docs, ...reportsSnap.docs].map((d) => d.ref)
      for (let i = 0; i < refs.length; i += 450) {
        const batch = writeBatch(firestoreDb)
        refs.slice(i, i + 450).forEach((ref) => batch.delete(ref))
        await batch.commit()
      }

      const fresh = resetLocalShift(uid, settings.cashierName)
      setActiveShift(fresh)
    },
    [settings.cashierName]
  )

  const closeShiftAndReset = useCallback(async () => {
    if (!user) return
    await deleteUserTransactions(user.uid)
  }, [user, deleteUserTransactions])

  const clearTransactionsOnly = useCallback(async () => {
    if (!user) return
    await deleteUserTransactions(user.uid)
  }, [user, deleteUserTransactions])

  const importDatabase = useCallback(
    async (nextDb: PosDatabase) => {
      if (!user) return
      const uid = user.uid

      if (nextDb.settings) {
        const nextSettings = { ...DEFAULT_STORE_SETTINGS, ...nextDb.settings }
        setSettings(nextSettings)
        saveLocalSettings(uid, nextSettings)
      }

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = []
      const existingTxIds = new Set(transactions.map((t) => t.id))
      const existingReportIds = new Set(salesReports.map((r) => r.id))

      for (const cat of nextDb.categories ?? []) {
        const hasCreatedAt = categoryCreatedAtRef.current.get(cat.id) ?? false
        ops.push((batch) =>
          batch.set(
            doc(firestoreDb, 'stores', uid, 'menu_categories', cat.id),
            stripUndefined({
              id: cat.id,
              name: String(cat.name ?? '').trim() || cat.id,
              accent: HEX_COLOR_RE.test(cat.accent) ? cat.accent : '#52524E',
              sortOrder: Number(cat.sortOrder) || 1,
              createdAt: hasCreatedAt ? undefined : serverTimestamp(),
            }),
            { merge: true }
          )
        )
      }

      for (const mg of nextDb.modifierGroups ?? []) {
        if (!mg.id || !mg.name || !Array.isArray(mg.options) || mg.options.length === 0) continue
        ops.push((batch) =>
          batch.set(doc(firestoreDb, 'stores', uid, 'menu_modifiers', mg.id), {
            id: mg.id,
            name: mg.name,
            required: Boolean(mg.required),
            multiSelect: Boolean(mg.multiSelect),
            options: mg.options.slice(0, 30),
          })
        )
      }

      for (const prod of nextDb.products ?? []) {
        const hasCreatedAt = productCreatedAtRef.current.get(prod.id) ?? false
        ops.push((batch) =>
          batch.set(
            doc(firestoreDb, 'stores', uid, 'menu_products', prod.id),
            buildProductPayload(prod, hasCreatedAt),
            { merge: true }
          )
        )
      }

      for (const tx of (nextDb.transactions ?? []).slice(0, 200)) {
        if (!Array.isArray(tx.items) || tx.items.length === 0) continue
        if (!existingTxIds.has(tx.id)) {
          ops.push((batch) =>
            batch.set(
              doc(firestoreDb, 'stores', uid, 'pesanan_orders', tx.id),
              stripUndefined({
                id: tx.id,
                invoiceNumber: tx.invoiceNumber,
                createdAt: tx.createdAt,
                serverCreatedAt: serverTimestamp(),
                orderType: tx.orderType,
                tableNumber: tx.tableNumber ?? '',
                customerName: tx.customerName ?? '',
                cashierName: tx.cashierName ?? '',
                shiftId: tx.shiftId || 'local-shift',
                items: tx.items,
                subtotal: Number(tx.subtotal) || 0,
                discountAmount: Number(tx.discountAmount) || 0,
                discountLabel: tx.discountLabel,
                serviceChargeRate: Number(tx.serviceChargeRate) || 0,
                serviceChargeAmount: Number(tx.serviceChargeAmount) || 0,
                taxRate: Number(tx.taxRate) || 0,
                taxAmount: Number(tx.taxAmount) || 0,
                total: Number(tx.total) || 0,
                payment: tx.payment,
                kitchenStatus: tx.kitchenStatus ?? 'completed',
                status: tx.status ?? 'paid',
                voidReason: tx.voidReason,
                voidedAt: tx.voidedAt,
              })
            )
          )
        }
        if (!existingReportIds.has(tx.id)) {
          const totalCost = tx.items.reduce(
            (sum, i) => sum + (Number(i.cost) || 0) * (Number(i.quantity) || 0),
            0
          )
          const subtotal = Number(tx.subtotal) || 0
          const discountAmount = Number(tx.discountAmount) || 0
          const serviceChargeAmount = Number(tx.serviceChargeAmount) || 0
          const taxAmount = Number(tx.taxAmount) || 0
          const total = Number(tx.total) || 0
          ops.push((batch) =>
            batch.set(
              doc(firestoreDb, 'stores', uid, 'laporan_jualan', tx.id),
              stripUndefined({
                id: tx.id,
                invoiceNumber: tx.invoiceNumber,
                createdAt: tx.createdAt,
                serverCreatedAt: serverTimestamp(),
                orderType: tx.orderType,
                tableNumber: tx.tableNumber ?? '',
                customerName: tx.customerName ?? '',
                cashierName: tx.cashierName ?? '',
                paymentMethod: tx.payment?.method ?? 'cash',
                payment: tx.payment,
                subtotal,
                discountAmount,
                discountLabel: tx.discountLabel,
                serviceChargeRate: Number(tx.serviceChargeRate) || 0,
                serviceChargeAmount,
                taxRate: Number(tx.taxRate) || 0,
                taxAmount,
                total,
                totalCost,
                grossProfit: total - taxAmount - serviceChargeAmount - totalCost,
                items: tx.items,
                status: tx.status ?? 'paid',
                voidReason: tx.voidReason,
                voidedAt: tx.voidedAt,
              })
            )
          )
        }
      }

      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(firestoreDb)
        ops.slice(i, i + 400).forEach((applyOp) => applyOp(batch))
        await batch.commit()
      }
    },
    [user, transactions, salesReports, buildProductPayload]
  )

  return {
    db,
    ownerName,
    loading,
    firestoreError,
    completeSale,
    voidTransaction,
    updateKitchenStatus,
    holdOrder,
    removeHeldOrder,
    upsertProduct,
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
    clearTransactionsOnly,
    importDatabase,
  }
}
