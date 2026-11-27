import { Clock, Play, Trash2, X } from 'lucide-react'
import type { HeldOrder } from '../types'
import { formatIDR, formatTime, orderTypeLabel } from '../utils/format'

interface HeldOrdersModalProps {
  heldOrders: HeldOrder[]
  onClose: () => void
  onRecall: (order: HeldOrder) => void
  onDelete: (heldId: string) => void
}

export function HeldOrdersModal({
  heldOrders,
  onClose,
  onRecall,
  onDelete,
}: HeldOrdersModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white border border-[#E4E4E0] rounded-[18px] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        <div className="px-5 py-4 border-b border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between">
          <div>
            <h2 className="text-[15.5px] font-bold text-[#111111]">Pesanan Ditahan</h2>
            <p className="text-[12px] text-[#787872]">
              Lanjutkan pesanan pelanggan yang sempat ditunda
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#787872] hover:text-[#111111] hover:bg-[#F1F1EE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-2.5 bg-[#F5F5F3]">
          {heldOrders.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[#8A8A84] bg-white rounded-[12px] border border-[#E8E8E4]">
              Tidak ada pesanan yang sedang ditahan.
            </div>
          ) : (
            heldOrders.map((order) => {
              const subtotal = order.items.reduce(
                (sum, item) => sum + item.unitPrice * item.quantity,
                0
              )
              const qty = order.items.reduce((sum, item) => sum + item.quantity, 0)
              return (
                <div
                  key={order.id}
                  className="p-3.5 rounded-[12px] border border-[#E8E8E4] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[13.5px] text-[#111111] truncate">
                        {order.label}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[#F2F2EF] text-[#52524E] text-[10.5px] font-semibold">
                        {orderTypeLabel(order.orderType)}
                        {order.tableNumber ? ` · ${order.tableNumber}` : ''}
                      </span>
                    </div>
                    <div className="text-[12px] text-[#64645F] truncate mt-0.5">
                      {order.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-[11.5px] text-[#8A8A84] tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatTime(order.heldAt)}
                      </span>
                      <span>{qty} item</span>
                      <span className="font-bold text-[#111111]">{formatIDR(subtotal)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onDelete(order.id)}
                      title="Hapus"
                      className="p-2 rounded-[9px] border border-[#E4E4E0] text-[#8A8A84] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRecall(order)}
                      className="px-3.5 py-2 rounded-[9px] bg-[#111111] hover:bg-[#27272A] text-white text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      Muat
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
