import { useMemo, useRef, useState } from 'react'
import { Download, Info, Upload, X } from 'lucide-react'
import type { PosDatabase, Transaction } from '../types'
import {
  exportTransactionsToCsv,
  formatDateTime,
  formatIDR,
  isSameLocalDay,
  paymentMethodLabel,
} from '../utils/format'
import { exportSalesJson, parseSalesImportFile } from '../utils/catalogCsv'

interface ReportsSettingsViewProps {
  db: PosDatabase
  storeName?: string
  onImportTransactions?: (transactions: Transaction[]) => Promise<void>
}

export function ReportsSettingsView({
  db,
  storeName,
  onImportTransactions,
}: ReportsSettingsViewProps) {
  const [period, setPeriod] = useState<'today' | 'all'>('today')
  const importFileRef = useRef<HTMLInputElement>(null)
  const [importingSales, setImportingSales] = useState(false)
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  const handleImportSalesFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !onImportTransactions) return

    setImportingSales(true)
    setImportFeedback(null)
    try {
      const rawText = await file.text()
      const parsed = parseSalesImportFile(
        rawText,
        file.name,
        db.transactions,
        db.settings
      )
      if (parsed.transactionsToImport.length === 0) {
        setImportFeedback({
          type: 'error',
          message:
            'Tidak ada transaksi penjualan baru yang valid di file tersebut (atau nomor invoice sudah ada).',
        })
        return
      }
      await onImportTransactions(parsed.transactionsToImport)
      const skipNote =
        parsed.skippedRows > 0 ? ` (${parsed.skippedRows} baris dilewati/duplikat)` : ''
      setImportFeedback({
        type: 'success',
        message: `Berhasil mengimpor ${parsed.transactionsToImport.length} data transaksi penjualan${skipNote}.`,
      })
    } catch (err) {
      setImportFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal mengimpor data penjualan.',
      })
    } finally {
      setImportingSales(false)
    }
  }

  const scopedOrders = useMemo(() => {
    const today = new Date()
    return db.transactions.filter((t) => {
      if (period === 'today') return isSameLocalDay(t.createdAt, today)
      return true
    })
  }, [db.transactions, period])

  const paidOrders = useMemo(
    () => scopedOrders.filter((t) => t.status === 'paid'),
    [scopedOrders]
  )

  const metrics = useMemo(() => {
    let revenue = 0
    let totalCost = 0
    let totalDiscount = 0
    let totalServiceCharge = 0
    let totalTax = 0

    const byPayment: Record<'cash' | 'qris' | 'card' | 'split', { count: number; total: number }> = {
      cash: { count: 0, total: 0 },
      qris: { count: 0, total: 0 },
      card: { count: 0, total: 0 },
      split: { count: 0, total: 0 },
    }

    const itemMap = new Map<string, { key: string; name: string; qty: number; revenue: number }>()
    const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      total: 0,
      count: 0,
    }))

    for (const t of paidOrders) {
      const txTotal = Number(t.total) || 0
      const txDiscount = Number(t.discountAmount) || 0
      const txService = Number(t.serviceChargeAmount) || 0
      const txTax = Number(t.taxAmount) || 0
      const txCost = (t.items ?? []).reduce(
        (sum, item) => sum + (Number(item.cost) || 0) * (Number(item.quantity) || 0),
        0
      )

      revenue += txTotal
      totalDiscount += txDiscount
      totalServiceCharge += txService
      totalTax += txTax
      totalCost += txCost

      const method = t.payment?.method
      if (method && method in byPayment) {
        byPayment[method].count += 1
        byPayment[method].total += txTotal
      }

      const d = new Date(t.createdAt)
      if (!Number.isNaN(d.getTime())) {
        const h = d.getHours()
        const bucket = hourBuckets[h]
        if (bucket) {
          bucket.total += txTotal
          bucket.count += 1
        }
      }

      for (const item of t.items ?? []) {
        const qty = Number(item.quantity) || 0
        const unitPrice = Number(item.unitPrice) || 0
        const key = item.productId || item.name
        const prev = itemMap.get(key) ?? {
          key,
          name: item.name,
          qty: 0,
          revenue: 0,
        }
        prev.qty += qty
        prev.revenue += unitPrice * qty
        itemMap.set(key, prev)
      }
    }

    const netSalesBeforeTax = revenue - totalTax - totalServiceCharge
    const grossProfit = netSalesBeforeTax - totalCost
    const aov = paidOrders.length > 0 ? Math.round(revenue / paidOrders.length) : 0
    const voidCount = scopedOrders.filter((t) => t.status === 'void').length

    const topItems = Array.from(itemMap.values())
      .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
      .slice(0, 7)

    const maxHourly = Math.max(1, ...hourBuckets.map((b) => b.total))

    return {
      revenue,
      grossProfit,
      aov,
      totalDiscount,
      totalServiceCharge,
      totalTax,
      paidCount: paidOrders.length,
      voidCount,
      byPayment,
      topItems,
      hourBuckets,
      maxHourly,
    }
  }, [paidOrders, scopedOrders])

  const activeShiftCashSales = useMemo(() => {
    return db.transactions
      .filter((t) => t.status === 'paid')
      .reduce((sum, t) => {
        if (t.payment.method === 'cash') return sum + (Number(t.total) || 0)
        if (t.payment.method === 'split') return sum + (Number(t.payment.cashPart) || 0)
        return sum
      }, 0)
  }, [db.transactions])

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-[#F5F5F3]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-extrabold tracking-[-0.02em] text-[#111111]">
            Laporan Penjualan
          </h2>
          <p className="text-[12.5px] text-[#787872]">
            Seluruh metrik dihitung langsung dari riwayat transaksi tersimpan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex p-1 rounded-[10px] bg-[#E8E8E4]">
            <button
              type="button"
              onClick={() => setPeriod('today')}
              className={`px-3.5 py-1.5 rounded-[7px] text-[12px] font-semibold cursor-pointer transition-all ${
                period === 'today'
                  ? 'bg-white text-[#111111] shadow-xs'
                  : 'text-[#64645F] hover:text-[#111111]'
              }`}
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => setPeriod('all')}
              className={`px-3.5 py-1.5 rounded-[7px] text-[12px] font-semibold cursor-pointer transition-all ${
                period === 'all'
                  ? 'bg-white text-[#111111] shadow-xs'
                  : 'text-[#64645F] hover:text-[#111111]'
              }`}
            >
              Semua Waktu
            </button>
          </div>

          <input
            ref={importFileRef}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={handleImportSalesFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => exportTransactionsToCsv(scopedOrders)}
            disabled={scopedOrders.length === 0}
            className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] disabled:opacity-45 disabled:cursor-not-allowed text-[12.5px] font-semibold text-[#111111] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
          <button
            type="button"
            onClick={() => exportSalesJson(scopedOrders, storeName)}
            disabled={scopedOrders.length === 0}
            className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] disabled:opacity-45 disabled:cursor-not-allowed text-[12.5px] font-semibold text-[#111111] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor JSON
          </button>
          {onImportTransactions && (
            <button
              type="button"
              disabled={importingSales}
              onClick={() => importFileRef.current?.click()}
              className="px-3.5 py-2 rounded-[9px] border border-[#0F7B47]/35 bg-[#ECFDF3] hover:bg-[#DDFBE9] disabled:opacity-50 text-[12.5px] font-bold text-[#0F7B47] flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Impor otomatis data penjualan dari CSV atau JSON tanpa ketik manual"
            >
              <Upload className="w-3.5 h-3.5" />
              {importingSales ? 'Mengimpor...' : 'Impor Penjualan'}
            </button>
          )}
        </div>
      </div>

      {importFeedback && (
        <div
          className={`px-4 py-3 rounded-[11px] border text-[12.5px] font-semibold flex items-center justify-between gap-3 ${
            importFeedback.type === 'success'
              ? 'bg-[#ECFDF3] border-[#A7F3D0] text-[#0F7B47]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
          }`}
        >
          <span>{importFeedback.message}</span>
          <button
            type="button"
            onClick={() => setImportFeedback(null)}
            className="p-1 rounded-md hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Tutup pemberitahuan impor"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sync status banner explaining manual Tutup Shift archiving */}
      <div
        className={`p-3.5 rounded-[12px] border flex items-start gap-2.5 text-[12.5px] leading-relaxed ${
          db.transactions.length > 0
            ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
            : 'border-[#E4E4E0] bg-white text-[#52524E]'
        }`}
      >
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="min-w-0">
          {db.transactions.length > 0 ? (
            <>
              Terdapat <strong>{db.transactions.length} pesanan aktif</strong> pada shift ini.
              Total penjualan di atas dihitung langsung dari riwayat pesanan dan baru direkap ke
              laporan keuangan ketika Anda mengklik <strong>Laci Kas → Tutup Shift</strong>.
            </>
          ) : (
            <>
              Belum ada riwayat pesanan pada shift berjalan. Ringkasan laporan akan otomatis
              terisi setelah transaksi pertama selesai.
            </>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 sm:p-5 rounded-[14px] border border-[#E8E8E4] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="text-[12px] font-semibold text-[#787872]">Total Omzet</div>
          <div className="mt-1.5 text-[23px] font-extrabold tracking-[-0.02em] text-[#111111] tabular-nums">
            {formatIDR(metrics.revenue)}
          </div>
          <div className="mt-1 text-[11.5px] text-[#8A8A84] tabular-nums">
            Termasuk pajak {formatIDR(metrics.totalTax)}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-[14px] border border-[#E8E8E4] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="text-[12px] font-semibold text-[#787872]">Transaksi Lunas</div>
          <div className="mt-1.5 text-[23px] font-extrabold tracking-[-0.02em] text-[#111111] tabular-nums">
            {metrics.paidCount}
          </div>
          <div className="mt-1 text-[11.5px] text-[#8A8A84]">
            {metrics.voidCount > 0 ? `${metrics.voidCount} transaksi void` : '0 transaksi void'}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-[14px] border border-[#E8E8E4] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="text-[12px] font-semibold text-[#787872]">Rata-rata Struk</div>
          <div className="mt-1.5 text-[23px] font-extrabold tracking-[-0.02em] text-[#111111] tabular-nums">
            {formatIDR(metrics.aov)}
          </div>
          <div className="mt-1 text-[11.5px] text-[#8A8A84] tabular-nums">
            Diskon diberikan: {formatIDR(metrics.totalDiscount)}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-[14px] border border-[#E8E8E4] bg-white shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="text-[12px] font-semibold text-[#787872]">Estimasi Laba Kotor</div>
          <div className="mt-1.5 text-[23px] font-extrabold tracking-[-0.02em] text-[#0F7B47] tabular-nums">
            {formatIDR(metrics.grossProfit)}
          </div>
          <div className="mt-1 text-[11.5px] text-[#8A8A84]">
            Penjualan bersih dikurangi HPP
          </div>
        </div>
      </div>

      {/* Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 space-y-4">
          <div className="p-5 rounded-[14px] border border-[#E8E8E4] bg-white space-y-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <h3 className="text-[14px] font-bold text-[#111111]">
              Komposisi Metode Pembayaran
            </h3>
            <div className="space-y-3">
              {(['cash', 'qris', 'card', 'split'] as const).map((m) => {
                const entry = metrics.byPayment[m]
                const pct = metrics.revenue > 0 ? Math.round((entry.total / metrics.revenue) * 100) : 0
                return (
                  <div key={m} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="font-semibold text-[#111111]">
                        {paymentMethodLabel(m)}{' '}
                        <span className="text-[11.5px] font-normal text-[#8A8A84]">
                          ({entry.count}x)
                        </span>
                      </span>
                      <span className="font-bold text-[#111111] tabular-nums">
                        {formatIDR(entry.total)}{' '}
                        <span className="text-[#8A8A84] font-medium">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F2F2EF] overflow-hidden">
                      <div
                        className="h-full bg-[#D94625] rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="p-5 rounded-[14px] border border-[#E8E8E4] bg-white space-y-3 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-bold text-[#111111]">
                Distribusi Jam Ramai (00:00 – 23:00)
              </h3>
              <span className="text-[11.5px] text-[#8A8A84]">Omzet per jam</span>
            </div>
            <div className="overflow-x-auto pb-1">
              <div className="h-36 min-w-[540px] sm:min-w-0 flex items-end gap-1 pt-4">
              {metrics.hourBuckets.map((b) => {
                const heightPct = Math.round((b.total / metrics.maxHourly) * 100)
                return (
                  <div
                    key={b.hour}
                    title={`${String(b.hour).padStart(2, '0')}:00 · ${b.count} trx · ${formatIDR(b.total)}`}
                    className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group"
                  >
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-[4px] transition-all ${
                          b.total > 0
                            ? 'bg-[#111111] group-hover:bg-[#D94625]'
                            : 'bg-[#F2F2EF]'
                        }`}
                        style={{ height: b.total > 0 ? `${Math.max(10, heightPct)}%` : '4px' }}
                      />
                    </div>
                    <span className="text-[9.5px] font-medium text-[#8A8A84] tabular-nums">
                      {String(b.hour).padStart(2, '0')}
                    </span>
                  </div>
                )
              })}
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 p-5 rounded-[14px] border border-[#E8E8E4] bg-white flex flex-col shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <h3 className="text-[14px] font-bold text-[#111111] mb-3">Menu Terlaris</h3>
          {metrics.topItems.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-[13px] text-[#8A8A84] py-8">
              Belum ada data penjualan pada periode ini.
            </div>
          ) : (
            <div className="divide-y divide-[#F2F2EF]">
              {metrics.topItems.map((item, index) => (
                <div
                  key={item.key}
                  className="py-2.5 flex items-center justify-between gap-2 text-[13px]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-[#F2F2EF] text-[11px] font-bold text-[#52524E] flex items-center justify-center shrink-0 tabular-nums">
                      {index + 1}
                    </span>
                    <span className="font-semibold text-[#111111] truncate">{item.name}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold text-[#111111] tabular-nums">
                      {item.qty} terjual
                    </div>
                    <div className="text-[11.5px] text-[#8A8A84] tabular-nums">
                      {formatIDR(item.revenue)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 pt-4 border-t border-[#EFECE8] space-y-2">
            <div className="text-[12px] font-bold text-[#64645F]">
              Ringkasan Shift Berjalan (Pesanan)
            </div>
            <div className="p-3 rounded-[10px] border border-[#E8E8E4] bg-[#FAFAF8] space-y-1 text-[12px]">
              <div className="flex justify-between gap-2">
                <span className="text-[#64645F]">Pesanan Shift Aktif</span>
                <span className="font-semibold text-[#111111] tabular-nums">
                  {db.transactions.length} pesanan
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64645F]">Mulai Sesi Laci Kas</span>
                <span className="font-medium text-[#111111] tabular-nums">
                  {formatDateTime(db.activeShift.openedAt)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64645F]">Penjualan Tunai Berjalan</span>
                <span className="font-bold text-[#0F7B47] tabular-nums">
                  {formatIDR(activeShiftCashSales)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
