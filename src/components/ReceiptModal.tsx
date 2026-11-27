import { useEffect, useState } from 'react'
import { Check, Copy, Printer, RotateCcw, X } from 'lucide-react'
import type { StoreSettings, Transaction } from '../types'
import {
  buildReceiptPlainText,
  formatDateTime,
  formatIDR,
  orderTypeLabel,
  paymentMethodLabel,
} from '../utils/format'

interface ReceiptModalProps {
  transaction: Transaction
  settings: StoreSettings
  isReprint?: boolean
  onClose: () => void
  onNewOrder?: () => void
}

export function ReceiptModal({
  transaction,
  settings,
  isReprint = false,
  onClose,
  onNewOrder,
}: ReceiptModalProps) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (onNewOrder) onNewOrder()
        else onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, onNewOrder])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildReceiptPlainText(transaction, settings))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Ignore if clipboard blocked
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white border border-[#E4E4E0] rounded-[18px] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div className="no-print px-5 py-3.5 border-b border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="text-[14px] font-bold text-[#111111]">
              {isReprint ? 'Pratinjau Struk' : 'Transaksi Berhasil'}
            </span>
            {transaction.status === 'void' ? (
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#FEF2F2] text-[#DC2626]">
                VOID
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[#ECFDF3] text-[#0F7B47]">
                LUNAS
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#787872] hover:text-[#111111] hover:bg-[#F1F1EE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Thermal Paper Preview */}
        <div className="p-5 overflow-y-auto flex justify-center bg-[#ECECE8]">
          <div className="w-full max-w-[330px] drop-shadow-md">
            <div className="no-print receipt-edge-top" />
            <div
              id="thermal-receipt-print"
              className="bg-white px-5 py-4 font-mono text-[11.5px] leading-[1.45] text-[#111111]"
            >
              <div className="text-center pb-3 border-b border-dashed border-[#C8C8C0]">
                <div className="text-[14px] font-bold uppercase tracking-wide">
                  {settings.storeName}
                </div>
                {settings.tagline && (
                  <div className="text-[10px] text-[#64645F]">{settings.tagline}</div>
                )}
                {settings.address && (
                  <div className="text-[10px] text-[#64645F] mt-1">{settings.address}</div>
                )}
                {settings.phone && (
                  <div className="text-[10px] text-[#64645F]">Telp: {settings.phone}</div>
                )}
              </div>

              <div className="py-2.5 border-b border-dashed border-[#C8C8C0] space-y-0.5 text-[10.5px]">
                <div className="flex justify-between">
                  <span className="text-[#64645F]">No. Struk</span>
                  <span className="font-semibold tabular-nums">{transaction.invoiceNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64645F]">Waktu</span>
                  <span className="tabular-nums">{formatDateTime(transaction.createdAt)}</span>
                </div>
                {transaction.cashierName && (
                  <div className="flex justify-between">
                    <span className="text-[#64645F]">Kasir</span>
                    <span>{transaction.cashierName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#64645F]">Tipe</span>
                  <span className="font-semibold">
                    {orderTypeLabel(transaction.orderType)}
                    {transaction.orderType === 'dine_in' && transaction.tableNumber
                      ? ` · ${transaction.tableNumber}`
                      : ''}
                  </span>
                </div>
                {transaction.customerName && (
                  <div className="flex justify-between">
                    <span className="text-[#64645F]">Tamu</span>
                    <span>{transaction.customerName}</span>
                  </div>
                )}
              </div>

              <div className="py-2.5 border-b border-dashed border-[#C8C8C0] space-y-2">
                {transaction.items.map((item) => (
                  <div key={item.cartItemId}>
                    <div className="font-semibold text-[#111111]">{item.name}</div>
                    {item.modifiers.length > 0 && (
                      <div className="text-[10px] text-[#64645F] pl-2">
                        + {item.modifiers.map((m) => m.optionLabel).join(', ')}
                      </div>
                    )}
                    {item.note && (
                      <div className="text-[10px] italic text-[#64645F] pl-2">
                        * {item.note}
                      </div>
                    )}
                    <div className="flex justify-between text-[11px] tabular-nums pl-2">
                      <span className="text-[#64645F]">
                        {item.quantity} x {formatIDR(item.unitPrice)}
                      </span>
                      <span className="font-semibold">
                        {formatIDR(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="py-2.5 border-b border-dashed border-[#C8C8C0] space-y-1 text-[11px]">
                <div className="flex justify-between tabular-nums">
                  <span className="text-[#64645F]">Subtotal</span>
                  <span>{formatIDR(transaction.subtotal)}</span>
                </div>
                {transaction.discountAmount > 0 && (
                  <div className="flex justify-between tabular-nums text-[#0F7B47]">
                    <span>{transaction.discountLabel || 'Diskon'}</span>
                    <span>-{formatIDR(transaction.discountAmount)}</span>
                  </div>
                )}
                {transaction.serviceChargeAmount > 0 && (
                  <div className="flex justify-between tabular-nums">
                    <span className="text-[#64645F]">
                      Service ({transaction.serviceChargeRate}%)
                    </span>
                    <span>{formatIDR(transaction.serviceChargeAmount)}</span>
                  </div>
                )}
                {transaction.taxAmount > 0 && (
                  <div className="flex justify-between tabular-nums">
                    <span className="text-[#64645F]">PB1 ({transaction.taxRate}%)</span>
                    <span>{formatIDR(transaction.taxAmount)}</span>
                  </div>
                )}

                <div className="flex justify-between text-[13.5px] font-bold pt-1.5 border-t border-[#E4E4E0] tabular-nums">
                  <span>TOTAL</span>
                  <span>{formatIDR(transaction.total)}</span>
                </div>
              </div>

              <div className="py-2.5 border-b border-dashed border-[#C8C8C0] space-y-0.5 text-[10.5px]">
                <div className="flex justify-between">
                  <span className="text-[#64645F]">Pembayaran</span>
                  <span className="font-semibold">
                    {paymentMethodLabel(transaction.payment.method)}
                  </span>
                </div>
                {transaction.payment.method === 'cash' &&
                  transaction.payment.cashTendered !== undefined && (
                    <>
                      <div className="flex justify-between tabular-nums">
                        <span className="text-[#64645F]">Tunai Diterima</span>
                        <span>{formatIDR(transaction.payment.cashTendered)}</span>
                      </div>
                      <div className="flex justify-between font-bold tabular-nums">
                        <span className="text-[#64645F]">Kembali</span>
                        <span>{formatIDR(transaction.payment.changeAmount ?? 0)}</span>
                      </div>
                    </>
                  )}
                {transaction.payment.method === 'split' && (
                  <>
                    <div className="flex justify-between tabular-nums">
                      <span className="text-[#64645F]">Tunai</span>
                      <span>{formatIDR(transaction.payment.cashPart ?? 0)}</span>
                    </div>
                    <div className="flex justify-between tabular-nums">
                      <span className="text-[#64645F]">
                        {transaction.payment.nonCashMethod === 'card' ? 'Kartu' : 'QRIS'}
                      </span>
                      <span>{formatIDR(transaction.payment.nonCashPart ?? 0)}</span>
                    </div>
                  </>
                )}
                {transaction.payment.referenceCode && (
                  <div className="flex justify-between">
                    <span className="text-[#64645F]">Ref</span>
                    <span>{transaction.payment.referenceCode}</span>
                  </div>
                )}
              </div>

              <div className="pt-3 text-center space-y-2">
                <div>
                  <span
                    className={`ink-stamp text-[10px] ${
                      transaction.status === 'void' ? 'text-[#DC2626]' : 'text-[#0F7B47]'
                    }`}
                  >
                    {transaction.status === 'void' ? 'VOID / BATAL' : 'LUNAS'}
                  </span>
                </div>
                {transaction.status === 'void' && transaction.voidReason && (
                  <div className="text-[10px] text-[#DC2626]">
                    Alasan: {transaction.voidReason}
                  </div>
                )}
                {settings.receiptFooter && (
                  <div className="text-[10px] text-[#64645F] whitespace-pre-line pt-1">
                    {settings.receiptFooter}
                  </div>
                )}
              </div>
            </div>
            <div className="no-print receipt-edge-bottom" />
          </div>
        </div>

        <div className="no-print px-4 sm:px-5 py-3.5 border-t border-[#EFECE8] bg-[#FAFAF8] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12.5px] font-semibold text-[#111111] flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12.5px] font-semibold text-[#52524E] hover:text-[#111111] flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#0F7B47]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Tersalin' : 'Salin Teks'}
            </button>
          </div>
          {onNewOrder ? (
            <button
              type="button"
              onClick={onNewOrder}
              className="px-4 py-2 rounded-[9px] bg-[#D94625] hover:bg-[#C23B1D] text-white text-[12.5px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Transaksi Baru
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-[9px] bg-[#111111] text-white text-[12.5px] font-bold cursor-pointer"
            >
              Tutup
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
