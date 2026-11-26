import { useState } from 'react'
import { ChevronDown, Percent, Tag, X } from 'lucide-react'
import type { DiscountConfig } from '../types'
import { formatIDR } from '../utils/format'

interface DiscountModalProps {
  subtotal: number
  currentDiscount: DiscountConfig | null
  onClose: () => void
  onApply: (discount: DiscountConfig | null) => void
}

const PRESET_PERCENTS = [5, 10, 15, 20, 50]

export function DiscountModal({
  subtotal,
  currentDiscount,
  onClose,
  onApply,
}: DiscountModalProps) {
  const [type, setType] = useState<'percent' | 'fixed'>(currentDiscount?.type ?? 'percent')
  const [valueStr, setValueStr] = useState<string>(
    currentDiscount ? String(currentDiscount.value) : ''
  )
  const [label, setLabel] = useState<string>(currentDiscount?.label ?? '')

  const numericValue = Math.max(0, Number(valueStr.replace(/\D/g, '')) || 0)
  const clampedValue = type === 'percent' ? Math.min(100, numericValue) : Math.min(subtotal, numericValue)
  const previewSavings =
    type === 'percent' ? Math.round((subtotal * clampedValue) / 100) : clampedValue

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault()
    if (clampedValue <= 0) {
      onApply(null)
      onClose()
      return
    }
    const autoLabel =
      label.trim() ||
      (type === 'percent' ? `Diskon ${clampedValue}%` : `Potongan ${formatIDR(clampedValue)}`)
    onApply({
      type,
      value: clampedValue,
      label: autoLabel,
    })
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleApply}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white border border-[#E4E4E0] rounded-[18px] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#EFECE8] flex items-center justify-between bg-[#FAFAF8]">
          <div className="flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#D94625]" />
            <h2 className="text-[15px] font-bold text-[#111111]">Diskon Transaksi</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#787872] hover:text-[#111111] hover:bg-[#F1F1EE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2F2EF] rounded-[10px]">
            <button
              type="button"
              onClick={() => {
                setType('percent')
                setValueStr('')
              }}
              className={`py-1.5 rounded-[7px] text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                type === 'percent'
                  ? 'bg-white text-[#111111] shadow-xs'
                  : 'text-[#64645F] hover:text-[#111111]'
              }`}
            >
              <Percent className="w-3.5 h-3.5" />
              Persentase (%)
            </button>
            <button
              type="button"
              onClick={() => {
                setType('fixed')
                setValueStr('')
              }}
              className={`py-1.5 rounded-[7px] text-[12.5px] font-semibold cursor-pointer transition-all ${
                type === 'fixed'
                  ? 'bg-white text-[#111111] shadow-xs'
                  : 'text-[#64645F] hover:text-[#111111]'
              }`}
            >
              Nominal (Rp)
            </button>
          </div>

          {type === 'percent' && (
            <div>
              <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                Pilih Cepat Diskon (%)
              </label>
              <div className="relative">
                <select
                  value={
                    PRESET_PERCENTS.includes(clampedValue)
                      ? String(clampedValue)
                      : clampedValue > 0
                        ? 'custom'
                        : ''
                  }
                  onChange={(e) => {
                    const val = e.target.value
                    if (!val || val === 'custom') return
                    setValueStr(val)
                    setLabel(`Promo ${val}%`)
                  }}
                  className="w-full appearance-none pl-3.5 pr-9 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#FAFAF8] text-[13.5px] font-semibold text-[#111111] focus:outline-none focus:bg-white focus:border-[#111111] cursor-pointer"
                >
                  <option value="">-- Pilih persentase diskon --</option>
                  {PRESET_PERCENTS.map((pct) => (
                    <option key={pct} value={String(pct)}>
                      Diskon {pct}%
                    </option>
                  ))}
                  {clampedValue > 0 && !PRESET_PERCENTS.includes(clampedValue) && (
                    <option value="custom">Custom — {clampedValue}%</option>
                  )}
                </select>
                <ChevronDown className="w-4 h-4 text-[#64645F] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[12px] font-bold text-[#52524E] mb-1">
              {type === 'percent' ? 'Besaran Diskon (%)' : 'Potongan Harga (Rp)'}
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={valueStr}
              onChange={(e) => setValueStr(e.target.value.replace(/\D/g, ''))}
              placeholder={type === 'percent' ? 'Contoh: 10' : 'Contoh: 15000'}
              className="w-full px-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#F7F7F5] text-[16px] font-bold text-[#111111] tabular-nums focus:outline-none focus:bg-white focus:border-[#111111]"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#52524E] mb-1">
              Label Struk (Opsional)
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Contoh: Member / Karyawan / Promo Pagi"
              className="w-full px-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] text-[#111111] focus:outline-none focus:bg-white focus:border-[#111111]"
            />
          </div>

          <div className="p-3.5 rounded-[10px] bg-[#ECFDF3] border border-[#A7F3D0] flex items-center justify-between">
            <span className="text-[12.5px] font-medium text-[#065F46]">
              Potongan dari {formatIDR(subtotal)}
            </span>
            <span className="text-[14.5px] font-extrabold text-[#0F7B47] tabular-nums">
              -{formatIDR(previewSavings)}
            </span>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between gap-2">
          {currentDiscount ? (
            <button
              type="button"
              onClick={() => {
                onApply(null)
                onClose()
              }}
              className="px-3.5 py-2 rounded-[9px] text-[#DC2626] hover:bg-[#FEF2F2] text-[12.5px] font-semibold cursor-pointer"
            >
              Hapus Diskon
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white text-[12.5px] font-semibold text-[#52524E] hover:text-[#111111] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-[9px] bg-[#111111] hover:bg-[#27272A] text-white text-[12.5px] font-bold cursor-pointer"
            >
              Terapkan
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
