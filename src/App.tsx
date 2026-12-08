import { useCallback, useEffect, useMemo, useState } from 'react'
import { onAuthStateChanged, signOut, type User } from 'firebase/auth'
import { AlertTriangle, LogOut, ShieldAlert } from 'lucide-react'
import { AuthScreen } from './components/AuthScreen'
import { CatalogView } from './components/CatalogView'
import { CheckoutModal } from './components/CheckoutModal'
import { HeldOrdersModal } from './components/HeldOrdersModal'
import { OrdersView } from './components/OrdersView'
import { PosTerminal } from './components/PosTerminal'
import { ReceiptModal } from './components/ReceiptModal'
import { ReportsSettingsView } from './components/ReportsSettingsView'
import { SettingsView } from './components/SettingsView'
import { ShiftDrawerModal } from './components/ShiftDrawerModal'
import { TopBar } from './components/TopBar'
import { usePosStore } from './hooks/usePosStore'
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
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )

  useEffect(() => {
    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser)
      if (!currentUser) {
        setActiveTab('pos')
      }
      setAuthReady(true)
    })
    return unsub
  }, [])

  const {
    db,
    ownerName,
    loading: storeLoading,
    firestoreError,
    accessDeniedReason,
    storesList,
    activeStore,
    currentRole,
    currentPermissions,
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
  } = usePosStore(user)

  const [activeTab, setActiveTab] = useState<ActiveTab>('pos')

  const firstPermittedTab: ActiveTab = useMemo(() => {
    const order: ActiveTab[] = ['pos', 'orders', 'catalog', 'reports', 'settings']
    return order.find((t) => currentPermissions[t]) ?? 'pos'
  }, [currentPermissions])

  const resolvedTab: ActiveTab = currentPermissions[activeTab]
    ? activeTab
    : firstPermittedTab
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
    async (tx: Transaction) => {
      try {
        await updateKitchenStatus(tx.id, 'completed')
        setUndoRemovedTx(tx)
        const msg = `Pesanan ${tx.invoiceNumber} selesai & dihapus dari antrian`
        setToast(msg)
        setTimeout(() => {
          setToast((prev) => (prev === msg ? null : prev))
          setUndoRemovedTx((prev) => (prev?.id === tx.id ? null : prev))
        }, 5000)
      } catch {
        notify('Gagal memperbarui status pesanan di Firestore.')
      }
    },
    [notify, updateKitchenStatus]
  )

  useEffect(() => {
    if (!user) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1' && currentPermissions.pos) {
        e.preventDefault()
        setActiveTab('pos')
      } else if (e.key === 'F2' && currentPermissions.orders) {
        e.preventDefault()
        setActiveTab('orders')
      } else if (e.key === 'F3' && currentPermissions.catalog) {
        e.preventDefault()
        setActiveTab('catalog')
      } else if (e.key === 'F4' && currentPermissions.reports) {
        e.preventDefault()
        setActiveTab('reports')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [user, currentPermissions])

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

  const handleSwitchStore = useCallback(
    (storeId: string) => {
      resetCartState()
      setCompletedTx(null)
      setShowCheckout(false)
      setShowHeldModal(false)
      setShowShiftModal(false)
      switchStore(storeId)
    },
    [resetCartState, switchStore]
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
      } catch (err) {
        console.error('[LokaPOS] completeSale failed:', err)
        const detail =
          err instanceof Error && err.message
            ? err.message
            : 'Periksa koneksi & izin akses akun.'
        notify(`Gagal menyimpan transaksi ke Firestore: ${detail}`)
        throw err instanceof Error ? err : new Error(detail)
      }
    },
    [cart, completeSale, customerName, discount, notify, orderType, resetCartState, tableNumber]
  )

  if (!authReady) {
    return (
      <div className="h-dvh w-full bg-[#F5F5F3] flex flex-col items-center justify-center gap-3 text-[#111111]">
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

  if (!storeLoading && !activeStore && accessDeniedReason) {
    return (
      <div className="h-dvh w-full bg-[#F5F5F3] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-[18px] border border-[#E4E4E0] bg-white p-6 space-y-4 shadow-lg text-center">
          <div className="w-12 h-12 rounded-full bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-[17px] font-bold text-[#111111]">
              Akses Toko Tidak Tersedia
            </h2>
            <p className="text-[13px] text-[#52524E] leading-relaxed">
              {accessDeniedReason}
            </p>
            {user.email && (
              <p className="text-[12px] font-semibold text-[#787872]">
                Email aktif: {user.email}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="w-full py-2.5 px-4 rounded-[10px] bg-[#111111] hover:bg-[#27272A] text-white text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Keluar dari Akun
          </button>
        </div>
      </div>
    )
  }

  const orderSummaryLabel =
    orderType === 'dine_in'
      ? `${tableNumber}${customerName ? ` · ${customerName}` : ''}`
      : `${orderTypeLabel(orderType)}${customerName ? ` · ${customerName}` : ''}`

  const userLabel = user.email || user.displayName || undefined

  return (
    <div className="h-dvh w-full overflow-hidden flex flex-col bg-[#F5F5F3] text-[#111111]">
      <TopBar
        activeTab={resolvedTab}
        onSelectTab={(tab) => {
          if (currentPermissions[tab]) setActiveTab(tab)
        }}
        storeName={db.settings.storeName}
        ownerName={ownerName}
        userLabel={userLabel}
        currentRole={currentRole}
        permissions={currentPermissions}
        storesList={storesList}
        activeStore={activeStore}
        onSwitchStore={handleSwitchStore}
        onManageStores={() => {
          if (!currentPermissions.settings) return
          setActiveTab('settings')
          setTimeout(() => {
            document
              .getElementById('section-kelola-toko')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }, 80)
        }}
        isOnline={isOnline}
        activeOrdersCount={activeOrdersCount}
        heldOrdersCount={db.heldOrders.length}
        onOpenHeldOrders={() => {
          if (currentPermissions.pos) setShowHeldModal(true)
        }}
        onOpenShiftModal={() => {
          if (currentPermissions.shiftDrawer) setShowShiftModal(true)
        }}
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
        {storeLoading && db.products.length === 0 && db.transactions.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-[13px] font-semibold text-[#64645F]">
            Menghubungkan data toko dari Firestore...
          </div>
        ) : (
          <>
            {resolvedTab === 'pos' && currentPermissions.pos && (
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
                onGoToCatalog={() => {
                  if (currentPermissions.catalog) {
                    setActiveTab('catalog')
                  } else {
                    notify('Hubungi pemilik toko untuk mengelola menu & stok.')
                  }
                }}
              />
            )}

            {resolvedTab === 'orders' && currentPermissions.orders && (
              <OrdersView
                transactions={db.transactions}
                settings={db.settings}
                canVoid={currentPermissions.voidOrder}
                onVoidTransaction={async (id, reason) => {
                  try {
                    await voidTransaction(id, reason)
                    notify('Transaksi ditandai Void di Firestore.')
                  } catch {
                    notify('Gagal membatalkan transaksi di Firestore.')
                  }
                }}
                onFinishQueueOrder={(tx) => void handleFinishQueueOrder(tx)}
              />
            )}

            {resolvedTab === 'catalog' && currentPermissions.catalog && (
              <CatalogView
                categories={db.categories}
                products={db.products}
                modifierGroups={db.modifierGroups}
                storeName={db.settings.storeName}
                onUpsertProduct={async (p) => {
                  await upsertProduct(p)
                  notify(`Menu "${p.name}" tersimpan ke Firestore & siap di Kasir.`)
                }}
                onBulkImportCatalog={async (cats, prods) => {
                  await bulkImportCatalog(cats, prods)
                  notify(`${prods.length} produk berhasil diimpor otomatis ke Firestore.`)
                }}
                onDeleteProduct={async (id) => {
                  try {
                    await deleteProduct(id)
                    notify('Menu dihapus dari Firestore.')
                  } catch {
                    notify('Gagal menghapus menu dari Firestore.')
                  }
                }}
                onToggleAvailability={async (id) => {
                  try {
                    await toggleProductAvailability(id)
                  } catch {
                    notify('Gagal mengubah status menu di Firestore.')
                  }
                }}
                onAdjustStock={async (id, d) => {
                  try {
                    await adjustProductStock(id, d)
                  } catch {
                    notify('Gagal mengubah stok menu di Firestore.')
                  }
                }}
                onAddCategory={async (n, a) => {
                  const created = await addCategory(n, a)
                  if (created) notify(`Kategori "${created.name}" ditambahkan ke Firestore.`)
                  return created
                }}
                onUpdateCategory={async (id, n, a) => {
                  await updateCategory(id, n, a)
                  notify(`Kategori "${n.trim()}" diperbarui di Firestore.`)
                }}
                onDeleteCategory={async (id) => {
                  await deleteCategory(id)
                  notify('Kategori dihapus dari Firestore.')
                }}
                onUpsertModifierGroup={async (g) => {
                  await upsertModifierGroup(g)
                  notify(`Varian "${g.name}" tersimpan ke Firestore.`)
                }}
                onDeleteModifierGroup={async (id) => {
                  await deleteModifierGroup(id)
                  notify('Varian dihapus dari Firestore.')
                }}
              />
            )}

            {resolvedTab === 'reports' && currentPermissions.reports && (
              <ReportsSettingsView
                db={db}
                storeName={db.settings.storeName}
                onImportTransactions={async (txs) => {
                  await bulkImportTransactions(txs)
                  notify(`${txs.length} data penjualan berhasil diimpor otomatis ke Firestore.`)
                }}
              />
            )}

            {resolvedTab === 'settings' && currentPermissions.settings && (
              <SettingsView
                settings={db.settings}
                onUpdateSettings={async (partial) => {
                  await updateSettings(partial)
                  notify('Pengaturan toko tersimpan ke Firestore.')
                }}
                storesList={storesList}
                activeStore={activeStore}
                currentUserEmail={user.email ?? undefined}
                staffMembers={staffMembers}
                onSwitchStore={handleSwitchStore}
                onCreateStore={async (n) => {
                  const id = await createStore(n)
                  notify(`Toko "${n.trim()}" berhasil dibuat & diaktifkan.`)
                  return id
                }}
                onRenameStore={async (id, n) => {
                  await renameStore(id, n)
                  notify(`Nama toko diperbarui menjadi "${n.trim()}".`)
                }}
                onDeleteBranchStore={async (id) => {
                  await deleteBranchStore(id)
                  notify('Toko cabang berhasil dihapus.')
                }}
                onUpsertStaffMember={upsertStaffMember}
                onDeleteStaffMember={deleteStaffMember}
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
          onConfirmPayment={handleConfirmPayment}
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

      {showHeldModal && currentPermissions.pos && (
        <HeldOrdersModal
          heldOrders={db.heldOrders}
          onClose={() => setShowHeldModal(false)}
          onRecall={(order) => void handleRecallHeldOrder(order)}
          onDelete={(id) => void removeHeldOrder(id)}
        />
      )}

      {showShiftModal && currentPermissions.shiftDrawer && (
        <ShiftDrawerModal
          shift={db.activeShift}
          transactions={db.transactions}
          onClose={() => setShowShiftModal(false)}
          onAddMovement={addCashMovement}
          onCloseShift={async (actualDrawerCash) => {
            await closeShiftAndReset(actualDrawerCash)
            resetCartState()
            setCompletedTx(null)
            setShowCheckout(false)
            setShowHeldModal(false)
            setShowShiftModal(false)
            setUndoRemovedTx(null)
            await signOut(auth)
          }}
        />
      )}

      {toast && (
        <div
          className={`no-print fixed ${
            resolvedTab === 'pos' ? 'bottom-20 lg:bottom-5' : 'bottom-5'
          } left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-1.5rem)] px-4 py-2.5 rounded-full bg-[#111111] text-white text-[12.5px] font-semibold shadow-xl flex items-center gap-3`}
        >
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
