import { useMemo, useRef, useState } from 'react'
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  GripHorizontal,
  Layers,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import type { StoreSettings, Transaction } from '../types'
import {
  formatDateTime,
  formatIDR,
  formatTime,
  orderTypeLabel,
  paymentMethodLabel,
} from '../utils/format'
import { ReceiptModal } from './ReceiptModal'

interface OrdersViewProps {
  transactions: Transaction[]
  settings: StoreSettings
  canVoid?: boolean
  onVoidTransaction: (txId: string, reason: string) => void
  onFinishQueueOrder: (tx: Transaction) => void
}

interface RailCurtainCardProps {
  tx: Transaction
  onOpenReceipt: (tx: Transaction) => void
  onFinishQueueOrder: (tx: Transaction) => void
}

const SWIPE_DELETE_THRESHOLD = 85

function RailCurtainOrderCard({
  tx,
  onOpenReceipt,
  onFinishQueueOrder,
}: RailCurtainCardProps) {
  const [offsetX, setOffsetX] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [isDerailing, setIsDerailing] = useState(false)

  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    locked: boolean
  } | null>(null)

  const triggerDerailLeft = (fromX = offsetX) => {
    if (isDerailing) return
    setOffsetX(fromX)
    setIsDragging(false)
    setIsDerailing(true)
    window.setTimeout(() => {
      onFinishQueueOrder(tx)
    }, 410)
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDerailing) return
    const target = e.target as HTMLElement | null
    if (target?.closest('button, a, input, select')) return

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      locked: false,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId || isDerailing) return

    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY

    if (!drag.locked) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
      if (Math.abs(dy) > Math.abs(dx)) {
        dragRef.current = null
        return
      }
      drag.locked = true
      setIsDragging(true)
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Ignore if capture unavailable
      }
    }

    // Smooth left swipe to delete; gentle elastic resistance if pulled right
    const nextX = dx < 0 ? Math.max(-180, dx) : Math.min(24, dx * 0.18)
    setOffsetX(nextX)
  }

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    dragRef.current = null

    if (!drag.locked) {
      setIsDragging(false)
      return
    }

    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Ignore
    }

    setIsDragging(false)

    if (offsetX <= -SWIPE_DELETE_THRESHOLD) {
      triggerDerailLeft(offsetX)
      return
    }

    setOffsetX(0)
  }

  const leftIntensity = Math.min(1, Math.max(0, -offsetX / SWIPE_DELETE_THRESHOLD))
  const rotationDeg = offsetX * 0.032

  const cardStyle: React.CSSProperties = !isDerailing
    ? {
        transform: `translate3d(${offsetX}px, 0, 0) rotate(${rotationDeg}deg)`,
        transition: isDragging
          ? 'none'
          : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
      }
    : ({
        '--start-x': `${offsetX}px`,
        '--start-rot': `${rotationDeg}deg`,
      } as React.CSSProperties)

  return (
    <div className="w-[min(85vw,336px)] sm:w-[336px] shrink-0 snap-start flex flex-col items-center">
      {/* Rail Hanger Clip */}
      <div
        className={`relative z-10 w-16 h-3 rounded-t-[6px] bg-[#111111] flex items-center justify-center shadow-xs transition-all duration-300 ${
          isDerailing ? 'opacity-0 -translate-y-1' : 'opacity-100'
        }`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-white/40" />
      </div>

      {/* Curtain Track Container */}
      <div className="relative w-full rounded-[16px] overflow-visible">
        {/* Left-Swipe Red Curtain Reveal */}
        <div
          className={`absolute inset-0 rounded-[16px] overflow-hidden flex border transition-opacity ${
            isDerailing
              ? 'opacity-0 duration-300'
              : offsetX < -4
                ? 'opacity-100 border-[#DC2626]'
                : 'opacity-0 pointer-events-none border-transparent'
          }`}
        >
          <div
            className="flex-1 bg-[#DC2626] text-white flex flex-col items-end justify-center pr-5 transition-opacity"
            style={{ opacity: Math.max(0.4, leftIntensity) }}
          >
            <Trash2 className="w-6 h-6 mb-1" />
            <span className="text-[12.5px] font-bold leading-tight">Hapus</span>
            <span className="text-[10.5px] text-white/85 mt-0.5">
              {leftIntensity >= 1 ? 'Lepas keluar rel' : 'Geser ke kiri'}
            </span>
          </div>
        </div>

        {/* Draggable Foreground Card */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          style={cardStyle}
          className={`relative z-10 rounded-[16px] border border-[#E4E4E0] bg-white flex flex-col justify-between overflow-hidden select-none touch-pan-y cursor-grab active:cursor-grabbing shadow-[0_4px_16px_rgba(0,0,0,0.05)] ${
            isDerailing ? 'animate-derail-left' : ''
          }`}
        >
          <div>
            <div className="px-4 pt-2.5 pb-3 border-b border-[#EFECE8] bg-[#FAFAF8]">
              <div className="flex items-center justify-center mb-1.5 text-[#B4B4AC]">
                <GripHorizontal className="w-4 h-4" />
              </div>

              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-[12px] font-bold text-[#111111]">
                      {tx.invoiceNumber}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white border border-[#E4E4E0] text-[10.5px] font-semibold text-[#111111]">
                      {orderTypeLabel(tx.orderType)}
                      {tx.tableNumber ? ` · ${tx.tableNumber}` : ''}
                    </span>
                  </div>
                  {tx.customerName && (
                    <div className="text-[12px] font-medium text-[#64645F] mt-1">
                      Tamu: {tx.customerName}
                    </div>
                  )}
                </div>

                <div className="text-right shrink-0">
                  <div className="flex items-center justify-end gap-1 text-[11.5px] font-medium text-[#787872] tabular-nums">
                    <Clock className="w-3 h-3" />
                    {formatTime(tx.createdAt)}
                  </div>
                </div>
              </div>
            </div>

            {/* Ticket Items */}
            <div className="p-4 space-y-2.5 min-h-[120px] max-h-[260px] overflow-y-auto">
              {(tx.items ?? []).map((item) => (
                <div key={item.cartItemId} className="flex items-start gap-2.5">
                  <span className="min-w-[26px] h-6 px-1.5 rounded-[6px] bg-[#111111] text-white text-[11.5px] font-bold tabular-nums flex items-center justify-center shrink-0">
                    {item.quantity}x
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold text-[#111111] leading-snug">
                      {item.name}
                    </div>
                    {(item.modifiers ?? []).length > 0 && (
                      <div className="text-[11.5px] text-[#64645F]">
                        {(item.modifiers ?? []).map((m) => m.optionLabel).join(' · ')}
                      </div>
                    )}
                    {item.note && (
                      <div className="text-[11.5px] font-semibold text-[#D94625] mt-0.5">
                        Catatan: {item.note}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Card Footer: Only Struk & Swipe-Left Delete */}
          <div className="px-3.5 py-3 border-t border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onOpenReceipt(tx)}
              className="px-3 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12px] font-semibold text-[#52524E] hover:text-[#111111] cursor-pointer transition-colors"
            >
              Struk
            </button>

            <button
              type="button"
              onClick={() => triggerDerailLeft(0)}
              className="px-3.5 py-1.5 rounded-[8px] border border-[#FECACA] bg-white hover:bg-[#DC2626] hover:border-[#DC2626] hover:text-white text-[#DC2626] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function OrdersView({
  transactions,
  settings,
  canVoid = true,
  onVoidTransaction,
  onFinishQueueOrder,
}: OrdersViewProps) {
  const [subTab, setSubTab] = useState<'queue' | 'history'>('queue')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'void'>('all')
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null)
  const [voidTarget, setVoidTarget] = useState<Transaction | null>(null)
  const [voidReason, setVoidReason] = useState('')
  const railRef = useRef<HTMLDivElement>(null)

  const activeQueue = useMemo(
    () =>
      transactions.filter(
        (t) => t.status === 'paid' && t.kitchenStatus !== 'completed'
      ),
    [transactions]
  )

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return transactions.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (!q) return true
      return (
        (t.invoiceNumber ?? '').toLowerCase().includes(q) ||
        (t.customerName ?? '').toLowerCase().includes(q) ||
        (t.tableNumber ?? '').toLowerCase().includes(q) ||
        (t.items ?? []).some((i) => (i.name ?? '').toLowerCase().includes(q))
      )
    })
  }, [transactions, searchQuery, statusFilter])

  const handleConfirmVoid = (e: React.FormEvent) => {
    e.preventDefault()
    if (!voidTarget || !canVoid) return
    onVoidTransaction(voidTarget.id, voidReason)
    setVoidTarget(null)
    setVoidReason('')
  }

  const scrollRail = (delta: number) => {
    railRef.current?.scrollBy({ left: delta, behavior: 'smooth' })
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#F5F5F3]">
      <div className="px-4 sm:px-6 py-3.5 bg-white border-b border-[#E8E8E4] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1 p-1 rounded-[10px] bg-[#F2F2EF]">
          <button
            type="button"
            onClick={() => setSubTab('queue')}
            className={`px-3.5 py-1.5 rounded-[7px] text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
              subTab === 'queue'
                ? 'bg-white text-[#111111] shadow-xs'
                : 'text-[#64645F] hover:text-[#111111]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Antrian</span>
            {activeQueue.length > 0 && (
              <span className="px-1.5 rounded-full bg-[#D94625] text-white text-[10.5px] font-bold tabular-nums">
                {activeQueue.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3.5 py-1.5 rounded-[7px] text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
              subTab === 'history'
                ? 'bg-white text-[#111111] shadow-xs'
                : 'text-[#64645F] hover:text-[#111111]'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Riwayat Transaksi ({transactions.length})</span>
          </button>
        </div>

        {subTab === 'queue' && activeQueue.length > 0 && (
          <div className="flex items-center gap-3">
            <span className="hidden md:inline text-[12px] text-[#787872]">
              Geser kartu ke kiri untuk hapus pesanan keluar rel
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollRail(-356)}
                title="Geser rel ke kiri"
                className="w-8 h-8 rounded-[8px] border border-[#E4E4E0] bg-[#FAFAF8] hover:border-[#111111] hover:bg-white text-[#111111] flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollRail(356)}
                title="Geser rel ke kanan"
                className="w-8 h-8 rounded-[8px] border border-[#E4E4E0] bg-[#FAFAF8] hover:border-[#111111] hover:bg-white text-[#111111] flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {subTab === 'history' && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-initial min-w-0">
              <Search className="w-3.5 h-3.5 text-[#8A8A84] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari no. struk, tamu, menu..."
                className="pl-8 pr-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[12.5px] w-full sm:w-56 focus:outline-none focus:bg-white focus:border-[#111111]"
              />
            </div>
            <div className="relative">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'paid' | 'void')}
                className="appearance-none pl-3.5 pr-8 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[12.5px] font-semibold focus:outline-none focus:bg-white focus:border-[#111111] cursor-pointer"
              >
                <option value="all">Semua Status</option>
                <option value="paid">Lunas</option>
                <option value="void">Void / Batal</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#64645F] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {subTab === 'queue' ? (
          activeQueue.length === 0 ? (
            <div className="max-w-md mx-auto mt-12 p-8 rounded-[16px] border border-[#E8E8E4] bg-white text-center shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <div className="w-12 h-12 rounded-2xl bg-[#ECFDF3] text-[#0F7B47] flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 className="w-6 h-6 stroke-[1.8]" />
              </div>
              <h3 className="text-[15.5px] font-bold text-[#111111]">Antrian Kosong</h3>
              <p className="text-[13px] text-[#787872] mt-1">
                Pesanan baru dari kasir akan otomatis muncul di rel antrian ini.
              </p>
            </div>
          ) : (
            <div className="relative pt-2">
              {/* Overhead Ticket Rail Bar */}
              <div className="h-[6px] w-full rounded-full bg-[#27272A] shadow-xs" />

              {/* Horizontal Curtain Rail Track */}
              <div
                ref={railRef}
                className="flex items-start gap-5 overflow-x-auto pb-8 px-1 snap-x snap-mandatory -mt-[3px]"
              >
                {activeQueue.map((tx) => (
                  <RailCurtainOrderCard
                    key={tx.id}
                    tx={tx}
                    onOpenReceipt={setReceiptTx}
                    onFinishQueueOrder={onFinishQueueOrder}
                  />
                ))}
              </div>
            </div>
          )
        ) : (
          <div className="rounded-[14px] border border-[#E8E8E4] bg-white overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#EFECE8] bg-[#FAFAF8] text-[11.5px] font-semibold text-[#787872]">
                    <th className="py-3 px-4">No. Struk</th>
                    <th className="py-3 px-4">Waktu</th>
                    <th className="py-3 px-4">Layanan / Meja</th>
                    <th className="py-3 px-4">Ringkasan Menu</th>
                    <th className="py-3 px-4">Metode</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F2EF] text-[13px]">
                  {filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-[#8A8A84]">
                        Tidak ada transaksi yang cocok dengan filter.
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.map((tx) => (
                      <tr key={tx.id} className="hover:bg-[#FAFAF8] transition-colors">
                        <td className="py-3.5 px-4 font-mono text-[12px] font-semibold text-[#111111] whitespace-nowrap">
                          {tx.invoiceNumber}
                        </td>
                        <td className="py-3.5 px-4 text-[12px] text-[#64645F] whitespace-nowrap tabular-nums">
                          {formatDateTime(tx.createdAt)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="font-semibold text-[#111111]">
                            {orderTypeLabel(tx.orderType)}
                          </span>
                          {(tx.tableNumber || tx.customerName) && (
                            <div className="text-[11.5px] text-[#8A8A84]">
                              {[tx.tableNumber, tx.customerName].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 max-w-[260px]">
                          <div className="truncate text-[#111111]">
                            {(tx.items ?? []).map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-[#52524E]">
                          {paymentMethodLabel(tx.payment.method)}
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-bold tabular-nums whitespace-nowrap ${
                            tx.status === 'void'
                              ? 'line-through text-[#989892]'
                              : 'text-[#111111]'
                          }`}
                        >
                          {formatIDR(tx.total)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {tx.status === 'void' ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FEF2F2] text-[#DC2626]">
                              Void
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#ECFDF3] text-[#0F7B47]">
                              Lunas
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setReceiptTx(tx)}
                              className="px-3 py-1 rounded-[7px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12px] font-semibold text-[#111111] cursor-pointer"
                            >
                              Struk
                            </button>
                            {tx.status === 'paid' && canVoid && (
                              <button
                                type="button"
                                onClick={() => setVoidTarget(tx)}
                                className="px-3 py-1 rounded-[7px] text-[#DC2626] hover:bg-[#FEF2F2] text-[12px] font-semibold cursor-pointer"
                              >
                                Void
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {receiptTx && (
        <ReceiptModal
          transaction={receiptTx}
          settings={settings}
          isReprint
          onClose={() => setReceiptTx(null)}
        />
      )}

      {voidTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setVoidTarget(null)}
        >
          <form
            onSubmit={handleConfirmVoid}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white border border-[#E4E4E0] rounded-[18px] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#DC2626]">
                <Ban className="w-4 h-4" />
                <h2 className="text-[15px] font-bold">Batalkan (Void) Transaksi</h2>
              </div>
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="p-1.5 rounded-full text-[#787872] hover:text-[#111111] hover:bg-[#F1F1EE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-[13px] text-[#52524E] leading-relaxed">
                Transaksi <strong className="font-mono text-[#111111]">{voidTarget.invoiceNumber}</strong> senilai{' '}
                <strong className="text-[#111111]">{formatIDR(voidTarget.total)}</strong> akan ditandai VOID dan stok item terlacak akan dikembalikan.
              </p>
              <div>
                <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                  Alasan Pembatalan
                </label>
                <input
                  type="text"
                  required
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                  placeholder="Contoh: Salah input metode bayar / pesanan dibatalkan"
                  className="w-full px-3.5 py-2.5 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
                  autoFocus
                />
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-[#EFECE8] bg-[#FAFAF8] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white text-[12.5px] font-semibold text-[#52524E] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-[9px] bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[12.5px] font-bold cursor-pointer"
              >
                Konfirmasi Void
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
