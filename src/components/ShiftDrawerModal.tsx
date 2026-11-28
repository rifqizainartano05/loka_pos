import { useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Lock, Wallet, X } from 'lucide-react'
import type { ShiftSession, Transaction } from '../types'
import { formatDateTime, formatIDR, formatNumber, formatTime } from '../utils/format'

interface ShiftDrawerModalProps {
  shift: ShiftSession
  transactions: Transaction[]
  onClose: () => void
  onAddMovement: (type: 'in' | 'out', amount: number, reason: string) => Promise<void>
  onCloseShift: (actualDrawerCash?: number) => Promise<void> | void
}

export function ShiftDrawerModal({
  shift,
  transactions,
  onClose,
  onAddMovement,
  onCloseShift,
}: ShiftDrawerModalProps) {
  const [movType, setMovType] = useState<'in' | 'out'>('out')
  const [movAmountStr, setMovAmountStr] = useState('')
  const [movReason, setMovReason] = useState('')
  const [movError, setMovError] = useState('')
  const [savingMov, setSavingMov] = useState(false)

  const [showCloseForm, setShowCloseForm] = useState(false)
  const [actualCashStr, setActualCashStr] = useState('')
  const [closing, setClosing] = useState(false)
  const [closeError, setCloseError] = useState('')

  const shiftPaidTxs = transactions.filter((t) => t.status === 'paid')

  const cashSales = shiftPaidTxs.reduce((sum, t) => {
    if (t.payment.method === 'cash') return sum + t.total
    if (t.payment.method === 'split') return sum + (t.payment.cashPart ?? 0)
    return sum
  }, 0)

  const nonCashSales = shiftPaidTxs.reduce((sum, t) => {
    if (t.payment.method === 'qris' || t.payment.method === 'card') return sum + t.total
    if (t.payment.method === 'split') return sum + (t.payment.nonCashPart ?? 0)
    return sum
  }, 0)

  const totalCashIn = shift.movements
    .filter((m) => m.type === 'in')
    .reduce((s, m) => s + m.amount, 0)
  const totalCashOut = shift.movements
    .filter((m) => m.type === 'out')
    .reduce((s, m) => s + m.amount, 0)

  const expectedDrawerCash = shift.openingCash + cashSales + totalCashIn - totalCashOut

  const handleAddMovement = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingMov) return
    const amt = Number(movAmountStr.replace(/\D/g, '')) || 0
    if (amt <= 0) return
    setMovError('')
    setSavingMov(true)
    try {
      await onAddMovement(movType, amt, movReason)
      setMovAmountStr('')
      setMovReason('')
    } catch {
      setMovError('Gagal mencatat arus kas ke Firestore.')
    } finally {
      setSavingMov(false)
    }
  }

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault()
    if (closing) return
    const countedCash =
      actualCashStr.trim() !== ''
        ? Math.max(0, Number(actualCashStr.replace(/\D/g, '')) || 0)
        : expectedDrawerCash
    setCloseError('')
    setClosing(true)
    try {
      await onCloseShift(countedCash)
      setShowCloseForm(false)
      onClose()
    } catch {
      setCloseError('Gagal menutup shift & menyimpan rekap. Periksa koneksi internet Anda.')
      setClosing(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white border border-[#E4E4E0] rounded-[18px] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-[10px] bg-[#F2F2EF] flex items-center justify-center text-[#111111] shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15.5px] font-bold text-[#111111] truncate">
                Laci Kas & Shift Aktif
              </h2>
              <p className="text-[11.5px] text-[#787872] truncate">
                Mulai {formatDateTime(shift.openedAt)}
                {shift.cashierName ? ` · ${shift.cashierName}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#787872] hover:text-[#111111] hover:bg-[#F1F1EE] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-5">
          <div className="p-4 rounded-[12px] border border-[#E8E8E4] bg-[#FAFAF8] space-y-2.5">
            <div className="flex justify-between text-[13px]">
              <span className="text-[#64645F]">Modal Awal Laci</span>
              <span className="font-bold tabular-nums text-[#111111]">
                {formatIDR(shift.openingCash)}
              </span>
            </div>
            <div className="flex justify-between text-[13px]">
              <span className="text-[#64645F]">Penjualan Tunai ({shiftPaidTxs.length} trx)</span>
              <span className="font-bold text-[#0F7B47] tabular-nums">
                +{formatIDR(cashSales)}
              </span>
            </div>
            <div className="flex justify-between text-[13px]">
              <span className="text-[#64645F]">Kas Masuk Tambahan</span>
              <span className="font-bold text-[#0F7B47] tabular-nums">
                +{formatIDR(totalCashIn)}
              </span>
            </div>
            <div className="flex justify-between text-[13px]">
              <span className="text-[#64645F]">Kas Keluar (Belanja/Petty)</span>
              <span className="font-bold text-[#DC2626] tabular-nums">
                -{formatIDR(totalCashOut)}
              </span>
            </div>
            <div className="pt-2.5 border-t border-[#E4E4E0] flex justify-between items-baseline">
              <span className="text-[13.5px] font-bold text-[#111111]">Estimasi Uang di Laci</span>
              <span className="text-[20px] font-extrabold text-[#111111] tabular-nums">
                {formatIDR(expectedDrawerCash)}
              </span>
            </div>
            <div className="flex justify-between text-[12px] text-[#8A8A84] pt-0.5">
              <span>Penjualan Non-Tunai (QRIS/EDC)</span>
              <span className="font-semibold tabular-nums">{formatIDR(nonCashSales)}</span>
            </div>
          </div>

          {!showCloseForm ? (
            <>
              <form
                onSubmit={handleAddMovement}
                className="p-4 rounded-[12px] border border-[#E8E8E4] bg-[#F7F7F5] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-bold text-[#111111]">
                    Catat Arus Kas Laci
                  </span>
                  <div className="flex gap-1 p-0.5 rounded-[8px] bg-[#E8E8E4]">
                    <button
                      type="button"
                      onClick={() => setMovType('out')}
                      className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                        movType === 'out'
                          ? 'bg-[#DC2626] text-white'
                          : 'text-[#52524E]'
                      }`}
                    >
                      <ArrowUpRight className="w-3 h-3" />
                      Kas Keluar
                    </button>
                    <button
                      type="button"
                      onClick={() => setMovType('in')}
                      className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                        movType === 'in'
                          ? 'bg-[#0F7B47] text-white'
                          : 'text-[#52524E]'
                      }`}
                    >
                      <ArrowDownLeft className="w-3 h-3" />
                      Kas Masuk
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={movAmountStr ? formatNumber(Number(movAmountStr)) : ''}
                    onChange={(e) => setMovAmountStr(e.target.value.replace(/\D/g, ''))}
                    placeholder="Nominal (Rp)"
                    className="sm:col-span-4 px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-white text-[13px] font-semibold tabular-nums focus:outline-none focus:border-[#111111]"
                  />
                  <input
                    type="text"
                    value={movReason}
                    onChange={(e) => setMovReason(e.target.value)}
                    placeholder="Keterangan (misal: beli es batu)"
                    className="sm:col-span-5 px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-white text-[13px] focus:outline-none focus:border-[#111111]"
                  />
                  <button
                    type="submit"
                    disabled={savingMov}
                    className="sm:col-span-3 px-3 py-2 rounded-[9px] bg-[#111111] hover:bg-[#27272A] text-white text-[12.5px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingMov ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
                {movError && (
                  <p className="text-[12px] font-medium text-[#DC2626]">{movError}</p>
                )}
              </form>

              {shift.movements.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[12px] font-bold text-[#64645F]">
                    Catatan Arus Kas Shift Ini
                  </div>
                  <div className="divide-y divide-[#F2F2EF] border border-[#E8E8E4] rounded-[12px] bg-white overflow-hidden">
                    {shift.movements.map((m) => (
                      <div key={m.id} className="px-4 py-2.5 flex items-center justify-between text-[12.5px]">
                        <div>
                          <span className="font-semibold text-[#111111]">{m.reason}</span>
                          <span className="ml-2 text-[11px] text-[#8A8A84] tabular-nums">
                            {formatTime(m.createdAt)}
                          </span>
                        </div>
                        <span
                          className={`font-bold tabular-nums ${
                            m.type === 'in' ? 'text-[#0F7B47]' : 'text-[#DC2626]'
                          }`}
                        >
                          {m.type === 'in' ? '+' : '-'}
                          {formatIDR(m.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <form
              onSubmit={handleCloseShift}
              className="p-4 rounded-[12px] border border-[#D4D4CE] bg-[#FAFAF8] space-y-3"
            >
              <div className="text-[13.5px] font-bold text-[#111111]">
                Rekap & Tutup Shift Saat Ini
              </div>
              <div className="p-3 rounded-[9px] bg-[#FEF2F2] border border-[#FECACA] text-[12px] leading-relaxed text-[#991B1B]">
                {transactions.length > 0 ? (
                  <>
                    Menutup shift akan mengirim 1 rekap laporan keuangan ({transactions.length}{' '}
                    pesanan) ke Firestore <code className="font-mono">laporan_jualan</code>, mereset
                    data riwayat pesanan, antrean, &amp; pesanan ditahan kembali ke{' '}
                    <strong>0%</strong> (menu tetap tersimpan), lalu mengeluarkan akun secara otomatis.
                  </>
                ) : (
                  <>
                    Belum ada riwayat pesanan pada shift ini, sehingga{' '}
                    <strong>tidak ada laporan kosong yang dikirim</strong> ke Firestore{' '}
                    <code className="font-mono">laporan_jualan</code>. Menu &amp; pengaturan tetap
                    tersimpan dan akun akan keluar secara otomatis.
                  </>
                )}
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-[#52524E] mb-1">
                  Hitung Uang Fisik di Laci (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={actualCashStr !== '' ? formatNumber(Number(actualCashStr)) : ''}
                  onChange={(e) => setActualCashStr(e.target.value.replace(/\D/g, ''))}
                  placeholder={String(expectedDrawerCash)}
                  className="w-full px-3.5 py-2.5 rounded-[9px] border border-[#E4E4E0] bg-white text-[16px] font-bold tabular-nums focus:outline-none focus:border-[#111111]"
                />
              </div>
              {closeError && (
                <div className="p-2.5 rounded-[8px] bg-[#FEF2F2] border border-[#FECACA] text-[12px] font-medium text-[#DC2626]">
                  {closeError}
                </div>
              )}
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={closing}
                  onClick={() => {
                    setShowCloseForm(false)
                    setCloseError('')
                  }}
                  className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white text-[12.5px] font-semibold text-[#52524E] cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={closing}
                  className="px-4 py-2 rounded-[9px] bg-[#D94625] hover:bg-[#C23B1D] text-white text-[12.5px] font-bold cursor-pointer disabled:opacity-50"
                >
                  {closing ? 'Menutup Shift...' : 'Tutup Shift'}
                </button>
              </div>
            </form>
          )}
        </div>

        {!showCloseForm && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setActualCashStr(String(expectedDrawerCash))
                setCloseError('')
                setShowCloseForm(true)
              }}
              className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12.5px] font-semibold text-[#111111] flex items-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-[#D94625]" />
              Tutup Shift
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-[9px] bg-[#111111] text-white text-[12.5px] font-bold cursor-pointer"
            >
              Selesai
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
