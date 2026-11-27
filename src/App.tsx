import { useCallback, useEffect, useMemo, useState } from 'react'
import { onAuthStateChanged, signOut, type User } from 'firebase/auth'
import { AlertTriangle } from 'lucide-react'
import { AuthScreen } from './components/AuthScreen'
import { CatalogView } from './components/CatalogView'
import { CheckoutModal } from './components/CheckoutModal'
import { HeldOrdersModal } from './components/HeldOrdersModal'
import { OrdersView } from './components/OrdersView'
import { PosTerminal } from './components/PosTerminal'
import { ReceiptModal } from './components/ReceiptModal'
import { ReportsSettingsView } from './components/ReportsSettingsView'
import { ShiftDrawerModal } from './components/ShiftDrawerModal'
import { TopBar } from './components/TopBar'
import { usePosStore } from './hooks/usePosStore'
import { usePwa } from './hooks/usePwa'
import { auth } from './lib/firebase'
import type {
  ActiveTab,
  CartItem,
  DiscountConfig,
  HeldOrder,
  OrderType,
  PaymentBreakdown,
  Product,
  SelectedModifier,
  Transaction,
} from './types'
import { calculateCartTotals, orderTypeLabel } from './utils/format'

function modifierSignature(modifiers: SelectedModifier[], note: string): string {
  const modKey = [...modifiers]
    .sort((a, b) => a.optionId.localeCompare(b.optionId))
    .map((m) => `${m.groupId}:${m.optionId}`)
    .join('|')
  return `${modKey}__${note.trim().toLowerCase()}`
}

export function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const { canInstall, isOnline, needRefresh, promptInstall, applyUpdate } = usePwa()

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser)
      setAuthReady(true)
    })
    return unsub
  }, [])

  const {
    db,
    ownerName,
    loading: storeLoading,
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
  } = usePosStore(user)

  const [activeTab, setActiveTab] = useState<ActiveTab>('pos')
  const [cart, setCart] = useState<CartItem[]>([])
  const [orderType, setOrderType] = useState<OrderType>('dine_in')
  const [tableNumber, setTableNumber] = useState<string>(db.settings.tables[1] ?? 'Meja 01')
  const [customerName, setCustomerName] = useState<string>('')
  const [discount, setDiscount] = useState<DiscountConfig | null>(null)

  const [showCheckout, setShowCheckout] = useState(false)
  const [completedTx, setCompletedTx] = useState<Transaction | null>(null)
  const [showHeldModal, setShowHeldModal] = useState(false)
  const [showShiftModal, setShowShiftModal] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [undoRemovedTx, setUndoRemovedTx] = useState<Transaction | null>(null)

  useEffect(() => {
    if (db.settings.tables.length > 0 && !db.settings.tables.includes(tableNumber)) {
      setTableNumber(db.settings.tables[1] ?? db.settings.tables[0])
    }
  }, [db.settings.tables, tableNumber])

  const notify = useCallback((msg: string) => {
    setUndoRemovedTx(null)
    setToast(msg)
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 2600)
  }, [])

  const handleFinishQueueOrder = useCallback(
    (tx: Transaction) => {
      void updateKitchenStatus(tx.id, 'completed')
      setUndoRemovedTx(tx)
      const msg = `Pesanan ${tx.invoiceNumber} selesai & dihapus dari antrian`
      setToast(msg)
      setTimeout(() => {
        setToast((prev) => (prev === msg ? null : prev))
        setUndoRemovedTx((prev) => (prev?.id === tx.id ? null : prev))
      }, 5000)
    },
    [updateKitchenStatus]
  )

  useEffect(() => {
    if (!user) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault()
        setActiveTab('pos')
      } else if (e.key === 'F2') {
        e.preventDefault()
        setActiveTab('orders')
      } else if (e.key === 'F3') {
        e.preventDefault()
        setActiveTab('catalog')
      } else if (e.key === 'F4') {
        e.preventDefault()
        setActiveTab('reports')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [user])

  const activeOrdersCount = useMemo(
    () =>
      db.transactions.filter(
        (t) => t.status === 'paid' && t.kitchenStatus !== 'completed'
      ).length,
    [db.transactions]
  )

  const totals = useMemo(
    () => calculateCartTotals(cart, discount, db.settings),
    [cart, discount, db.settings]
  )

  const handleAddCartItem = useCallback(
    (
      product: Product,
      modifiers: SelectedModifier[],
      note: string,
      quantity: number
    ) => {
      const extras = modifiers.reduce((s, m) => s + m.priceDelta, 0)
      const unitPrice = product.price + extras
      const targetSig = modifierSignature(modifiers, note)

      setCart((prev) => {
        const currentProductQty = prev
          .filter((i) => i.productId === product.id)
          .reduce((s, i) => s + i.quantity, 0)

        if (product.trackStock && currentProductQty + quantity > product.stock) {
          notify(`Stok "${product.name}" hanya tersisa ${product.stock}.`)
          return prev
        }

        const matchIndex = prev.findIndex(
          (i) =>
            i.productId === product.id &&
            modifierSignature(i.modifiers, i.note) === targetSig
        )

        if (matchIndex >= 0) {
          return prev.map((item, idx) =>
            idx === matchIndex ? { ...item, quantity: item.quantity + quantity } : item
          )
        }

        const newItem: CartItem = {
          cartItemId: `ci-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: product.id,
          sku: product.sku,
          name: product.name,
          basePrice: product.price,
          cost: product.cost,
          unitPrice,
          quantity,
          modifiers,
          note,
        }
        return [...prev, newItem]
      })
    },
    [notify]
  )

  const handleUpdateCartItem = useCallback(
    (cartItemId: string, modifiers: SelectedModifier[], note: string) => {
      setCart((prev) =>
        prev.map((item) => {
          if (item.cartItemId !== cartItemId) return item
          const extras = modifiers.reduce((s, m) => s + m.priceDelta, 0)
          return {
            ...item,
            modifiers,
            note,
            unitPrice: item.basePrice + extras,
          }
        })
      )
    },
    []
  )

  const handleChangeCartQty = useCallback(
    (cartItemId: string, delta: number) => {
      setCart((prev) => {
        const target = prev.find((i) => i.cartItemId === cartItemId)
        if (!target) return prev

        if (delta > 0) {
          const prod = db.products.find((p) => p.id === target.productId)
          if (prod && prod.trackStock) {
            const totalInCart = prev
              .filter((i) => i.productId === prod.id)
              .reduce((s, i) => s + i.quantity, 0)
            if (totalInCart + delta > prod.stock) {
              notify(`Stok "${prod.name}" maksimal ${prod.stock}.`)
              return prev
            }
          }
        }

        const nextQty = target.quantity + delta
        if (nextQty <= 0) {
          return prev.filter((i) => i.cartItemId !== cartItemId)
        }
        return prev.map((i) =>
          i.cartItemId === cartItemId ? { ...i, quantity: nextQty } : i
        )
      })
    },
    [db.products, notify]
  )

  const handleRemoveCartItem = useCallback((cartItemId: string) => {
    setCart((prev) => prev.filter((i) => i.cartItemId !== cartItemId))
  }, [])

  const resetCartState = useCallback(() => {
    setCart([])
    setCustomerName('')
    setDiscount(null)
  }, [])

  const handleHoldCurrentOrder = useCallback(async () => {
    if (cart.length === 0) return
    const label =
      customerName.trim() ||
      (orderType === 'dine_in' ? tableNumber : orderTypeLabel(orderType))
    try {
      await holdOrder({
        label,
        orderType,
        tableNumber,
        customerName,
        items: cart,
        discount,
      })
      resetCartState()
      notify(`Pesanan "${label}" disimpan ke Firestore.`)
    } catch {
      notify('Gagal menyimpan pesanan ditahan ke Firestore.')
    }
  }, [cart, customerName, discount, holdOrder, notify, orderType, resetCartState, tableNumber])

  const handleRecallHeldOrder = useCallback(
    async (order: HeldOrder) => {
      if (cart.length > 0) {
        const currentLabel =
          customerName.trim() ||
          (orderType === 'dine_in' ? tableNumber : orderTypeLabel(orderType))
        await holdOrder({
          label: currentLabel,
          orderType,
          tableNumber,
          customerName,
          items: cart,
          discount,
        })
      }
      setOrderType(order.orderType)
      setTableNumber(order.tableNumber || db.settings.tables[0] || 'Meja 01')
      setCustomerName(order.customerName)
      setCart(order.items)
      setDiscount(order.discount)
      await removeHeldOrder(order.id)
      setShowHeldModal(false)
      setActiveTab('pos')
    },
    [
      cart,
      customerName,
      db.settings.tables,
      discount,
      holdOrder,
      orderType,
      removeHeldOrder,
      tableNumber,
    ]
  )

  const handleConfirmPayment = useCallback(
    async (payment: PaymentBreakdown) => {
      try {
        const tx = await completeSale({
          items: cart,
          orderType,
          tableNumber,
          customerName,
          discount,
          payment,
        })
        setShowCheckout(false)
        resetCartState()
        setCompletedTx(tx)
      } catch {
        notify('Gagal menyimpan transaksi ke Firestore. Periksa koneksi & aturan Firestore.')
      }
    },
    [cart, completeSale, customerName, discount, notify, orderType, resetCartState, tableNumber]
  )

  if (!authReady) {
    return (
      <div className="h-screen w-screen bg-[#F5F5F3] flex flex-col items-center justify-center gap-3 text-[#111111]">
        <img
          src="/images/loka-logo.jpg"
          alt="Loka POS"
          className="w-12 h-12 rounded-[14px] object-cover border border-[#E4E4E0] bg-white"
        />
        <p className="text-[13px] font-semibold text-[#64645F]">Memeriksa sesi Firebase...</p>
      </div>
    )
  }

  if (!user) {
    return <AuthScreen />
  }

  const orderSummaryLabel =
    orderType === 'dine_in'
      ? `${tableNumber}${customerName ? ` · ${customerName}` : ''}`
      : `${orderTypeLabel(orderType)}${customerName ? ` · ${customerName}` : ''}`

  const userLabel = user.email || user.phoneNumber || user.displayName || undefined

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F5F5F3] text-[#111111]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        storeName={db.settings.storeName}
        ownerName={ownerName}
        userLabel={userLabel}
        isOnline={isOnline}
        canInstall={canInstall}
        onInstallApp={() => void promptInstall()}
        activeOrdersCount={activeOrdersCount}
        heldOrdersCount={db.heldOrders.length}
        onOpenHeldOrders={() => setShowHeldModal(true)}
        onOpenShiftModal={() => setShowShiftModal(true)}
        onSignOut={() => {
          resetCartState()
          void signOut(auth)
        }}
      />

      {firestoreError && (
        <div className="no-print px-4 sm:px-6 py-2.5 bg-[#FEF2F2] border-b border-[#FECACA] text-[#991B1B] text-[12.5px] flex items-center gap-2 shrink-0">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#DC2626]" />
          <span className="truncate">
            Koneksi Firestore: {firestoreError}
          </span>
        </div>
      )}

      <main className="no-print flex-1 min-h-0 flex flex-col overflow-hidden">
        {storeLoading && db.categories.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-[13px] font-semibold text-[#64645F]">
            Menghubungkan data toko dari Firestore...
          </div>
        ) : (
          <>
            {activeTab === 'pos' && (
              <PosTerminal
                categories={db.categories}
                products={db.products}
                modifierGroups={db.modifierGroups}
                settings={db.settings}
                cart={cart}
                orderType={orderType}
                tableNumber={tableNumber}
                customerName={customerName}
                discount={discount}
                onSetOrderType={setOrderType}
                onSetTableNumber={setTableNumber}
                onSetCustomerName={setCustomerName}
                onSetDiscount={setDiscount}
                onAddCartItem={handleAddCartItem}
                onUpdateCartItem={handleUpdateCartItem}
                onChangeCartQty={handleChangeCartQty}
                onRemoveCartItem={handleRemoveCartItem}
                onClearCart={resetCartState}
                onHoldOrder={() => void handleHoldCurrentOrder()}
                onOpenCheckout={() => setShowCheckout(true)}
                onGoToCatalog={() => setActiveTab('catalog')}
              />
            )}

            {activeTab === 'orders' && (
              <OrdersView
                transactions={db.transactions}
                settings={db.settings}
                onVoidTransaction={(id, reason) => void voidTransaction(id, reason)}
                onFinishQueueOrder={handleFinishQueueOrder}
              />
            )}

            {activeTab === 'catalog' && (
              <CatalogView
                categories={db.categories}
                products={db.products}
                modifierGroups={db.modifierGroups}
                onUpsertProduct={(p) => void upsertProduct(p)}
                onDeleteProduct={(id) => void deleteProduct(id)}
                onToggleAvailability={(id) => void toggleProductAvailability(id)}
                onAdjustStock={(id, d) => void adjustProductStock(id, d)}
                onAddCategory={(n, a) => void addCategory(n, a)}
                onDeleteCategory={(id) => void deleteCategory(id)}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsSettingsView
                db={db}
                onUpdateSettings={(partial) => void updateSettings(partial)}
                onClearTransactions={() => {
                  void clearTransactionsOnly()
                  notify('Riwayat transaksi berhasil dikosongkan.')
                }}
                onImportDatabase={(nextDb) => {
                  void importDatabase(nextDb)
                  notify('Backup JSON berhasil diunggah ke Firestore.')
                }}
              />
            )}
          </>
        )}
      </main>

      {showCheckout && (
        <CheckoutModal
          total={totals.total}
          settings={db.settings}
          orderSummaryLabel={orderSummaryLabel}
          onClose={() => setShowCheckout(false)}
          onSaveQrisSettings={(qrisPatch) => void updateSettings(qrisPatch)}
          onConfirmPayment={(p) => void handleConfirmPayment(p)}
        />
      )}

      {completedTx && (
        <ReceiptModal
          transaction={completedTx}
          settings={db.settings}
          onClose={() => setCompletedTx(null)}
          onNewOrder={() => setCompletedTx(null)}
        />
      )}

      {showHeldModal && (
        <HeldOrdersModal
          heldOrders={db.heldOrders}
          onClose={() => setShowHeldModal(false)}
          onRecall={(order) => void handleRecallHeldOrder(order)}
          onDelete={(id) => void removeHeldOrder(id)}
        />
      )}

      {showShiftModal && (
        <ShiftDrawerModal
          shift={db.activeShift}
          transactions={db.transactions}
          onClose={() => setShowShiftModal(false)}
          onAddMovement={(t, a, r) => void addCashMovement(t, a, r)}
          onCloseShift={(actual, nextOpen, nextCashier) => {
            void closeShiftAndOpenNew(actual, nextOpen, nextCashier)
            notify('Shift ditutup dan shift baru telah dibuka.')
          }}
        />
      )}

      {needRefresh && (
        <div className="no-print fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-full bg-[#111111] text-white text-[12.5px] font-semibold shadow-xl flex items-center gap-3">
          <span>Pembaruan aplikasi tersedia</span>
          <button
            type="button"
            onClick={applyUpdate}
            className="px-3 py-1 rounded-full bg-[#D94625] hover:bg-[#C23B1D] text-white text-[11.5px] font-bold cursor-pointer"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {toast && (
        <div className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-[#111111] text-white text-[12.5px] font-semibold shadow-xl flex items-center gap-3">
          <span>{toast}</span>
          {undoRemovedTx && (
            <button
              type="button"
              onClick={() => {
                void updateKitchenStatus(undoRemovedTx.id, 'preparing')
                setUndoRemovedTx(null)
                setToast(null)
              }}
              className="px-2.5 py-0.5 rounded-full bg-[#D94625] hover:bg-[#C23B1D] text-white text-[11.5px] font-bold cursor-pointer"
            >
              Urungkan
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export default App
