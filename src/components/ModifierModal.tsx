import { useEffect, useState } from 'react'
import { Check, Minus, Plus, X } from 'lucide-react'
import type { ModifierGroup, Product, SelectedModifier } from '../types'
import { formatIDR } from '../utils/format'

interface ModifierModalProps {
  product: Product
  modifierGroups: ModifierGroup[]
  initialModifiers?: SelectedModifier[]
  initialNote?: string
  initialQty?: number
  mode: 'add' | 'edit'
  onClose: () => void
  onConfirm: (modifiers: SelectedModifier[], note: string, quantity: number) => void
}

export function ModifierModal({
  product,
  modifierGroups,
  initialModifiers = [],
  initialNote = '',
  initialQty = 1,
  mode,
  onClose,
  onConfirm,
}: ModifierModalProps) {
  const relevantGroups = modifierGroups.filter((g) => product.modifierGroupIds.includes(g.id))

  const [selected, setSelected] = useState<SelectedModifier[]>(() => {
    if (initialModifiers.length > 0) return initialModifiers
    const defaults: SelectedModifier[] = []
    for (const group of relevantGroups) {
      if (group.required && group.options.length > 0) {
        const opt = group.options[0]
        defaults.push({
          groupId: group.id,
          groupName: group.name,
          optionId: opt.id,
          optionLabel: opt.label,
          priceDelta: opt.priceDelta,
        })
      }
    }
    return defaults
  })

  const [note, setNote] = useState(initialNote)
  const [quantity, setQuantity] = useState(initialQty)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const isSelected = (groupId: string, optionId: string) =>
    selected.some((m) => m.groupId === groupId && m.optionId === optionId)

  const toggleOption = (group: ModifierGroup, optionId: string) => {
    const opt = group.options.find((o) => o.id === optionId)
    if (!opt) return

    setSelected((prev) => {
      const exists = prev.some((m) => m.groupId === group.id && m.optionId === optionId)
      if (group.multiSelect) {
        if (exists) {
          return prev.filter((m) => !(m.groupId === group.id && m.optionId === optionId))
        }
        return [
          ...prev,
          {
            groupId: group.id,
            groupName: group.name,
            optionId: opt.id,
            optionLabel: opt.label,
            priceDelta: opt.priceDelta,
          },
        ]
      } else {
        const withoutGroup = prev.filter((m) => m.groupId !== group.id)
        if (exists && !group.required) {
          return withoutGroup
        }
        return [
          ...withoutGroup,
          {
            groupId: group.id,
            groupName: group.name,
            optionId: opt.id,
            optionLabel: opt.label,
            priceDelta: opt.priceDelta,
          },
        ]
      }
    })
  }

  const extrasTotal = selected.reduce((sum, m) => sum + m.priceDelta, 0)
  const unitPrice = product.price + extrasTotal

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onConfirm(selected, note.trim(), quantity)
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white border border-[#E4E4E0] rounded-[18px] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-[#EFECE8] flex items-center justify-between gap-3 bg-[#FAFAF8]">
          <div className="flex items-center gap-3.5 min-w-0">
            {product.imageUrl && (
              <img
                src={product.imageUrl}
                alt={product.name}
                className="w-14 h-12 rounded-[10px] object-cover border border-[#E8E8E4] shrink-0 bg-[#F2F2EF]"
              />
            )}
            <div className="min-w-0">
              <span className="font-mono text-[10.5px] uppercase tracking-wider text-[#8A8A84]">
                {product.sku}
              </span>
              <h2 className="text-[16px] font-bold text-[#111111] leading-snug truncate">
                {product.name}
              </h2>
              <p className="text-[13px] font-bold text-[#D94625] tabular-nums mt-0.5">
                {formatIDR(product.price)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-[#787872] hover:text-[#111111] hover:bg-[#F1F1EE] cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {relevantGroups.map((group) => (
            <div key={group.id}>
              <div className="flex items-center justify-between mb-2">
                <label className="text-[12.5px] font-bold text-[#111111] tracking-tight">
                  {group.name}
                </label>
                <span className="text-[11px] font-medium text-[#8A8A84]">
                  {group.required
                    ? 'Wajib pilih 1'
                    : group.multiSelect
                      ? 'Boleh pilih lebih dari 1'
                      : 'Opsional'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {group.options.map((opt) => {
                  const active = isSelected(group.id, opt.id)
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleOption(group, opt.id)}
                      className={`px-3 py-2.5 rounded-[10px] border text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-[#111111] text-white border-[#111111] shadow-xs'
                          : 'bg-[#FAFAF8] text-[#111111] border-[#E4E4E0] hover:border-[#B8B8B0] hover:bg-white'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                            active
                              ? 'bg-[#111111] border-white text-white'
                              : 'bg-white border-[#C8C8C0]'
                          }`}
                        >
                          {active && <Check className="w-3 h-3 stroke-[3] text-white" />}
                        </span>
                        <span className="text-[13px] font-semibold truncate">{opt.label}</span>
                      </span>
                      {opt.priceDelta > 0 && (
                        <span
                          className={`text-[11px] font-semibold tabular-nums shrink-0 ${
                            active ? 'text-white/80' : 'text-[#787872]'
                          }`}
                        >
                          +{formatIDR(opt.priceDelta)}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}

          <div>
            <label className="block text-[12.5px] font-bold text-[#111111] mb-1.5">
              Catatan Dapur / Barista
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: es sedikit, tanpa sedotan, pisah saus..."
              className="w-full px-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] text-[#111111] placeholder:text-[#8A8A84] focus:outline-none focus:bg-white focus:border-[#111111]"
            />
          </div>

          {mode === 'add' && (
            <div className="flex items-center justify-between pt-1">
              <span className="text-[13px] font-semibold text-[#52524E]">Jumlah Porsi</span>
              <div className="flex items-center bg-[#F2F2EF] rounded-full p-1">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 rounded-full hover:bg-white text-[#111111] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-4 text-[14.5px] font-bold tabular-nums text-[#111111]">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  className="w-8 h-8 rounded-full hover:bg-white text-[#111111] flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-medium text-[#787872]">Subtotal Item</div>
            <div className="text-[17px] font-extrabold text-[#111111] tabular-nums">
              {formatIDR(unitPrice * quantity)}
            </div>
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-[11px] bg-[#D94625] hover:bg-[#C23B1D] active:scale-[0.99] text-white text-[13.5px] font-bold transition-all cursor-pointer shadow-[0_2px_8px_rgba(217,70,37,0.2)]"
          >
            {mode === 'add' ? 'Tambah ke Pesanan' : 'Simpan Perubahan'}
          </button>
        </div>
      </form>
    </div>
  )
}
