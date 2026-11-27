import { useCallback, useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'
import {
  DEFAULT_CATEGORIES,
  DEFAULT_MODIFIER_GROUPS,
  DEFAULT_STORE_SETTINGS,
} from '../data/seed'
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
  ShiftSession,
  StoreSettings,
  Transaction,
} from '../types'
import { calculateCartTotals, generateInvoiceNumber } from '../utils/format'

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
  // Preserve Firestore FieldValue sentinels (e.g. serverTimestamp()), Dates, etc.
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

function emptyDatabase(): PosDatabase {
  return {
    settings: { ...DEFAULT_STORE_SETTINGS },
    categories: [],
    modifierGroups: [],
    products: [],
    transactions: [],
    heldOrders: [],
    activeShift: {
      id: 'shift-pending',
      openedAt: new Date().toISOString(),
      cashierName: '',
      openingCash: 0,
      movements: [],
      status: 'open',
    },
    pastShifts: [],
  }
}

export interface StoreProfile {
  ownerUid?: string
  email?: string
  phoneNumber?: string
  displayName?: string
  ownerName?: string
  namaPemilik?: string
}

export function usePosStore(user: User | null) {
  const [storeProfile, setStoreProfile] = useState<StoreProfile | null>(null)
  const [settings, setSettings] = useState<StoreSettings>({ ...DEFAULT_STORE_SETTINGS })
  const [categories, setCategories] = useState<Category[]>([])
  const [modifierGroups, setModifierGroups] = useState<ModifierGroup[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>([])
  const [shifts, setShifts] = useState<ShiftSession[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [firestoreError, setFirestoreError] = useState<string>('')

  useEffect(() => {
    if (!user) {
      setLoading(false)
      setFirestoreError('')
      setStoreProfile(null)
      setSettings({ ...DEFAULT_STORE_SETTINGS })
      setCategories([])
      setModifierGroups([])
      setProducts([])
      setTransactions([])
      setHeldOrders([])
      setShifts([])
      return
    }

    let cancelled = false
    const uid = user.uid
    const storeRef = doc(firestoreDb, 'stores', uid)
    const settingsConfigRef = doc(firestoreDb, 'stores', uid, 'laporan_settings', 'config')

    setLoading(true)
    setFirestoreError('')

    const bootstrapStore = async () => {
      let currentStep = 'init'
      try {
        const pendingName = getPendingOwnerName()
        if (pendingName) {
          clearPendingOwnerName()
        }
        const resolvedDisplayName = user.displayName?.trim() || pendingName || ''

        currentStep = 'store:get'
        const storeSnap = await getDoc(storeRef)
        if (!storeSnap.exists()) {
          currentStep = 'store:set'
          try {
            await setDoc(
              storeRef,
              stripUndefined({
                ownerUid: uid,
                email: user.email ?? '',
                phoneNumber: user.phoneNumber ?? '',
                displayName: resolvedDisplayName,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              })
            )
          } catch (storeCreateErr) {
            const errCode = (storeCreateErr as { code?: string })?.code
            if (errCode === 'permission-denied') {
              currentStep = 'store:fallback-update'
              await updateDoc(
                storeRef,
                stripUndefined({
                  email: user.email ?? '',
                  phoneNumber: user.phoneNumber ?? '',
                  displayName: resolvedDisplayName,
                  updatedAt: serverTimestamp(),
                })
              )
            } else {
              throw storeCreateErr
            }
          }
        } else {
          const existing = storeSnap.data() as StoreProfile
          const nextEmail = user.email || existing.email || ''
          const nextPhone = user.phoneNumber || existing.phoneNumber || ''
          const nextDisplayName = resolvedDisplayName || existing.displayName || ''
          if (
            nextEmail !== (existing.email ?? '') ||
            nextPhone !== (existing.phoneNumber ?? '') ||
            nextDisplayName !== (existing.displayName ?? '')
          ) {
            currentStep = 'store:update'
            await updateDoc(
              storeRef,
              stripUndefined({
                email: nextEmail,
                phoneNumber: nextPhone,
                displayName: nextDisplayName,
                updatedAt: serverTimestamp(),
              })
            )
          }
        }

        currentStep = 'settings:get'
        const configSnap = await getDoc(settingsConfigRef)
        if (!configSnap.exists()) {
          currentStep = 'settings:set'
          await setDoc(settingsConfigRef, {
            ...DEFAULT_STORE_SETTINGS,
            updatedAt: serverTimestamp(),
          })
        }

        // Initialize structural categories/modifiers (without any dummy products or dummy transactions)
        currentStep = 'categories:get'
        const catSnap = await getDocs(
          query(collection(firestoreDb, 'stores', uid, 'menu_categories'), limit(1))
        )
        if (catSnap.empty) {
          currentStep = 'categories:batch'
          const batch = writeBatch(firestoreDb)
          for (const cat of DEFAULT_CATEGORIES) {
            batch.set(doc(firestoreDb, 'stores', uid, 'menu_categories', cat.id), {
              ...cat,
              createdAt: serverTimestamp(),
            })
          }
          await batch.commit()
        }

        currentStep = 'modifiers:get'
        const modSnap = await getDocs(
          query(collection(firestoreDb, 'stores', uid, 'menu_modifiers'), limit(1))
        )
        if (modSnap.empty) {
          currentStep = 'modifiers:batch'
          const batch = writeBatch(firestoreDb)
          for (const mg of DEFAULT_MODIFIER_GROUPS) {
            batch.set(doc(firestoreDb, 'stores', uid, 'menu_modifiers', mg.id), mg)
          }
          await batch.commit()
        }

        currentStep = 'shifts:get'
        const shiftSnap = await getDocs(
          query(collection(firestoreDb, 'stores', uid, 'laporan_shifts'), limit(1))
        )
        if (shiftSnap.empty) {
          currentStep = 'shifts:set'
          const initialShiftId = `shift-${Date.now()}`
          await setDoc(doc(firestoreDb, 'stores', uid, 'laporan_shifts', initialShiftId), {
            id: initialShiftId,
            openedAt: new Date().toISOString(),
            serverOpenedAt: serverTimestamp(),
            cashierName: '',
            openingCash: 0,
            movements: [],
            status: 'open',
          })
        }
      } catch (err) {
        console.error('[Loka POS Firestore]', currentStep, err)
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Gagal menghubungkan ke Firestore.'
          setFirestoreError(`[${currentStep}] ${msg}`)
          setLoading(false)
        }
      }
    }

    bootstrapStore()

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

    const unsubSettings = onSnapshot(
      settingsConfigRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<StoreSettings>
          setSettings({ ...DEFAULT_STORE_SETTINGS, ...data })
        }
        setLoading(false)
      },
      (err) => {
        reportListenError('settings', err)
        setLoading(false)
      }
    )

    // Halaman Menu & Stok subcollections
    const unsubCategories = onSnapshot(
      query(collection(firestoreDb, 'stores', uid, 'menu_categories'), orderBy('sortOrder', 'asc')),
      (snap) => {
        setCategories(snap.docs.map((d) => ({ ...(d.data() as Category), id: d.id })))
      },
      (err) => {
        reportListenError('categories', err)
      }
    )

    const unsubModifiers = onSnapshot(
      collection(firestoreDb, 'stores', uid, 'menu_modifiers'),
      (snap) => {
        setModifierGroups(snap.docs.map((d) => ({ ...(d.data() as ModifierGroup), id: d.id })))
      },
      (err) => {
        reportListenError('modifiers', err)
      }
    )

    const unsubProducts = onSnapshot(
      query(collection(firestoreDb, 'stores', uid, 'menu_products'), orderBy('name', 'asc')),
      (snap) => {
        setProducts(snap.docs.map((d) => ({ ...(d.data() as Product), id: d.id })))
      },
      (err) => {
        reportListenError('products', err)
      }
    )

    // Halaman Kasir subcollection
    const unsubHeld = onSnapshot(
      query(collection(firestoreDb, 'stores', uid, 'kasir_holds'), orderBy('serverCreatedAt', 'desc')),
      (snap) => {
        setHeldOrders(snap.docs.map((d) => ({ ...(d.data() as HeldOrder), id: d.id })))
      },
      (err) => {
        reportListenError('holds', err)
      }
    )

    // Halaman Pesanan subcollection
    const unsubOrders = onSnapshot(
      query(
        collection(firestoreDb, 'stores', uid, 'pesanan_orders'),
        orderBy('serverCreatedAt', 'desc'),
        limit(500)
      ),
      (snap) => {
        setTransactions(snap.docs.map((d) => ({ ...(d.data() as Transaction), id: d.id })))
      },
      (err) => {
        reportListenError('orders', err)
      }
    )

    // Halaman Laporan & Shift subcollection
    const unsubShifts = onSnapshot(
      query(
        collection(firestoreDb, 'stores', uid, 'laporan_shifts'),
        orderBy('serverOpenedAt', 'desc'),
        limit(50)
      ),
      (snap) => {
        setShifts(snap.docs.map((d) => ({ ...(d.data() as ShiftSession), id: d.id })))
      },
      (err) => {
        reportListenError('shifts', err)
      }
    )

    return () => {
      cancelled = true
      unsubStore()
      unsubSettings()
      unsubCategories()
      unsubModifiers()
      unsubProducts()
      unsubHeld()
      unsubOrders()
      unsubShifts()
    }
  }, [user])

  const ownerName =
    storeProfile?.ownerName?.trim() ||
    storeProfile?.namaPemilik?.trim() ||
    storeProfile?.displayName?.trim() ||
    user?.displayName?.trim() ||
    storeProfile?.email?.trim() ||
    user?.email?.trim() ||
    storeProfile?.phoneNumber?.trim() ||
    user?.phoneNumber?.trim() ||
    ''

  const activeShift: ShiftSession =
    shifts.find((s) => s.status === 'open') ??
    shifts[0] ??
    emptyDatabase().activeShift

  const pastShifts: ShiftSession[] = shifts.filter((s) => s.status === 'closed')

  const db: PosDatabase = {
    settings,
    categories,
    modifierGroups,
    products,
    transactions,
    heldOrders,
    activeShift,
    pastShifts,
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

      const newTx: Transaction = {
        id: txId,
        invoiceNumber,
        createdAt: new Date().toISOString(),
        orderType: params.orderType,
        tableNumber: params.orderType === 'dine_in' ? params.tableNumber : '',
        customerName: params.customerName.trim(),
        cashierName: settings.cashierName.trim(),
        shiftId: activeShift.id,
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

      const batch = writeBatch(firestoreDb)
      batch.update(doc(firestoreDb, 'stores', uid, 'pesanan_orders', txId), {
        status: 'void',
        kitchenStatus: 'completed',
        voidReason: reason.trim() || 'Dibatalkan kasir',
        voidedAt: new Date().toISOString(),
      })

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
    [user, transactions, products]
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

  const upsertProduct = useCallback(
    async (product: Product) => {
      if (!user) return
      const ref = doc(firestoreDb, 'stores', user.uid, 'menu_products', product.id)
      const existing = products.some((p) => p.id === product.id)
      await setDoc(
        ref,
        stripUndefined({
          ...product,
          createdAt: existing ? undefined : serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        { merge: true }
      )
    },
    [user, products]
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
    async (name: string, accent: string) => {
      if (!user) return
      const catId = `cat-${Date.now()}`
      await setDoc(doc(firestoreDb, 'stores', user.uid, 'menu_categories', catId), {
        id: catId,
        name: name.trim(),
        accent,
        sortOrder: categories.length + 1,
        createdAt: serverTimestamp(),
      })
    },
    [user, categories.length]
  )

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      if (!user) return
      await deleteDoc(doc(firestoreDb, 'stores', user.uid, 'menu_categories', categoryId))
    },
    [user]
  )

  const updateSettings = useCallback(
    async (partial: Partial<StoreSettings>) => {
      if (!user) return
      const uid = user.uid
      const nextSettings = { ...settings, ...partial }
      await setDoc(
        doc(firestoreDb, 'stores', uid, 'laporan_settings', 'config'),
        stripUndefined({
          ...nextSettings,
          updatedAt: serverTimestamp(),
        })
      )
      if (partial.cashierName !== undefined && activeShift.id !== 'shift-pending') {
        await updateDoc(doc(firestoreDb, 'stores', uid, 'laporan_shifts', activeShift.id), {
          cashierName: partial.cashierName,
        })
      }
    },
    [user, settings, activeShift.id]
  )

  const addCashMovement = useCallback(
    async (type: 'in' | 'out', amount: number, reason: string) => {
      if (!user || amount <= 0 || activeShift.id === 'shift-pending') return
      const movement: CashMovement = {
        id: `mov-${Date.now()}`,
        type,
        amount: Math.round(amount),
        reason: reason.trim() || (type === 'in' ? 'Tambah modal laci' : 'Pengeluaran kas'),
        createdAt: new Date().toISOString(),
        cashierName: settings.cashierName.trim(),
      }
      await updateDoc(
        doc(firestoreDb, 'stores', user.uid, 'laporan_shifts', activeShift.id),
        stripUndefined({
          movements: [movement, ...activeShift.movements],
        })
      )
    },
    [user, activeShift, settings.cashierName]
  )

  const closeShiftAndOpenNew = useCallback(
    async (closingCashActual: number, nextOpeningCash: number, nextCashierName?: string) => {
      if (!user) return
      const uid = user.uid
      const cashier = nextCashierName?.trim() ?? settings.cashierName.trim()
      const newShiftId = `shift-${Date.now()}`

      const batch = writeBatch(firestoreDb)
      if (activeShift.id !== 'shift-pending') {
        batch.update(doc(firestoreDb, 'stores', uid, 'laporan_shifts', activeShift.id), {
          closedAt: new Date().toISOString(),
          closingCashActual: Math.round(closingCashActual),
          status: 'closed',
        })
      }

      batch.set(doc(firestoreDb, 'stores', uid, 'laporan_shifts', newShiftId), {
        id: newShiftId,
        openedAt: new Date().toISOString(),
        serverOpenedAt: serverTimestamp(),
        cashierName: cashier,
        openingCash: Math.round(nextOpeningCash),
        movements: [],
        status: 'open',
      })

      batch.set(
        doc(firestoreDb, 'stores', uid, 'laporan_settings', 'config'),
        stripUndefined({
          ...settings,
          cashierName: cashier,
          updatedAt: serverTimestamp(),
        })
      )

      await batch.commit()
    },
    [user, activeShift.id, settings]
  )

  const clearTransactionsOnly = useCallback(async () => {
    if (!user) return
    const uid = user.uid
    const ordersSnap = await getDocs(collection(firestoreDb, 'stores', uid, 'pesanan_orders'))
    const holdsSnap = await getDocs(collection(firestoreDb, 'stores', uid, 'kasir_holds'))
    const shiftsSnap = await getDocs(collection(firestoreDb, 'stores', uid, 'laporan_shifts'))

    const batch = writeBatch(firestoreDb)
    ordersSnap.forEach((d) => batch.delete(d.ref))
    holdsSnap.forEach((d) => batch.delete(d.ref))
    shiftsSnap.forEach((d) => batch.delete(d.ref))

    const freshShiftId = `shift-${Date.now()}`
    batch.set(doc(firestoreDb, 'stores', uid, 'laporan_shifts', freshShiftId), {
      id: freshShiftId,
      openedAt: new Date().toISOString(),
      serverOpenedAt: serverTimestamp(),
      cashierName: settings.cashierName,
      openingCash: 0,
      movements: [],
      status: 'open',
    })

    await batch.commit()
  }, [user, settings.cashierName])

  const importDatabase = useCallback(
    async (nextDb: PosDatabase) => {
      if (!user) return
      const uid = user.uid
      const batch = writeBatch(firestoreDb)
      const existingCatIds = new Set(categories.map((c) => c.id))
      const existingProdIds = new Set(products.map((p) => p.id))
      const existingTxIds = new Set(transactions.map((t) => t.id))

      batch.set(
        doc(firestoreDb, 'stores', uid, 'laporan_settings', 'config'),
        stripUndefined({
          ...DEFAULT_STORE_SETTINGS,
          ...nextDb.settings,
          updatedAt: serverTimestamp(),
        })
      )

      for (const cat of nextDb.categories ?? []) {
        const exists = existingCatIds.has(cat.id)
        batch.set(
          doc(firestoreDb, 'stores', uid, 'menu_categories', cat.id),
          stripUndefined({
            ...cat,
            createdAt: exists ? undefined : serverTimestamp(),
          }),
          { merge: true }
        )
      }

      for (const prod of nextDb.products ?? []) {
        const exists = existingProdIds.has(prod.id)
        batch.set(
          doc(firestoreDb, 'stores', uid, 'menu_products', prod.id),
          stripUndefined({
            ...prod,
            createdAt: exists ? undefined : serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        )
      }

      for (const tx of (nextDb.transactions ?? []).slice(0, 200)) {
        if (existingTxIds.has(tx.id)) continue
        batch.set(
          doc(firestoreDb, 'stores', uid, 'pesanan_orders', tx.id),
          stripUndefined({
            ...tx,
            serverCreatedAt: serverTimestamp(),
          })
        )
      }

      await batch.commit()
    },
    [user, categories, products, transactions]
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
    deleteCategory,
    updateSettings,
    addCashMovement,
    closeShiftAndOpenNew,
    clearTransactionsOnly,
    importDatabase,
  }
}
