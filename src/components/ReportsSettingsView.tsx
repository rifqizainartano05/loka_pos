import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Clock,
  Download,
  FileText,
  ImagePlus,
  Info,
  QrCode,
  Save,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react'
import type { PosDatabase, StoreSettings } from '../types'
import {
  exportTransactionsToCsv,
  formatDateTime,
  formatIDR,
  isSameLocalDay,
  paymentMethodLabel,
} from '../utils/format'
import { inspectQrisPayload } from '../utils/qris'
import { decodeQrisFromImageFile } from '../utils/qrisImage'
import { TactileCheckbox } from './TactileCheckbox'

interface ReportsSettingsViewProps {
  db: PosDatabase
  onUpdateSettings: (partial: Partial<StoreSettings>) => Promise<void>
  onDeleteFinancialReport: (reportId: string) => Promise<void>
  onClearTransactions: () => Promise<void>
  onImportDatabase: (nextDb: PosDatabase) => Promise<void>
}

export function ReportsSettingsView({
  db,
  onUpdateSettings,
  onDeleteFinancialReport,
  onClearTransactions,
  onImportDatabase,
}: ReportsSettingsViewProps) {
  const [period, setPeriod] = useState<'today' | 'all'>('today')
  const [settingsForm, setSettingsForm] = useState<StoreSettings>(db.settings)
  const [tablesInput, setTablesInput] = useState(db.settings.tables.join(', '))
  const [savingSettings, setSavingSettings] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const [importError, setImportError] = useState('')
  const [clearingTx, setClearingTx] = useState(false)
  const [deletingReportId, setDeletingReportId] = useState<string | null>(null)
  const [reportError, setReportError] = useState('')
  const [qrisUploadMsg, setQrisUploadMsg] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const qrisFileInputRef = useRef<HTMLInputElement>(null)

  const parsedQrisPreview = useMemo(() => {
    if (!settingsForm.qrisPayload?.trim()) return null
    return inspectQrisPayload(settingsForm.qrisPayload)
  }, [settingsForm.qrisPayload])

  useEffect(() => {
    setSettingsForm(db.settings)
    setTablesInput(db.settings.tables.join(', '))
  }, [db.settings])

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

  const archiveSummary = useMemo(() => {
    return db.financialReports.reduce(
      (acc, r) => ({
        revenue: acc.revenue + (Number(r.totalRevenue) || 0),
        grossProfit: acc.grossProfit + (Number(r.grossProfit) || 0),
        paidCount: acc.paidCount + (Number(r.paidCount) || 0),
      }),
      { revenue: 0, grossProfit: 0, paidCount: 0 }
    )
  }, [db.financialReports])

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingSettings) return
    setSettingsError('')
    setSavedNotice(false)
    setSavingSettings(true)
    const parsedTables = tablesInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    try {
      await onUpdateSettings({
        ...settingsForm,
        tables: parsedTables.length > 0 ? parsedTables : ['Meja 01'],
      })
      setSavedNotice(true)
      setTimeout(() => setSavedNotice(false), 2200)
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : 'Gagal menyimpan pengaturan ke Firestore.'
      )
    } finally {
      setSavingSettings(false)
    }
  }

  const handleBackupJson = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `loka-kasir-backup-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError('')
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as PosDatabase
      if (!parsed.settings || !Array.isArray(parsed.products) || !Array.isArray(parsed.transactions)) {
        setImportError('Format file backup JSON tidak valid.')
        return
      }
      await onImportDatabase(parsed)
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Gagal membaca atau mengunggah file JSON ke Firestore.'
      )
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 bg-[#F5F5F3]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[19px] font-extrabold tracking-[-0.02em] text-[#111111]">
            Laporan Penjualan & Pengaturan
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

          <button
            type="button"
            onClick={() => exportTransactionsToCsv(scopedOrders)}
            className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12.5px] font-semibold text-[#111111] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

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
              Totalan di atas dihitung real-time dari riwayat pesanan dan{' '}
              <strong>belum masuk ke Firestore</strong> subcollection{' '}
              <code className="font-mono text-[11px] bg-white/80 px-1 rounded">laporan_jualan</code>
              . Klik menu <strong>Laci Kas → Tutup Shift</strong> untuk merekap dan menyimpan 1
              dokumen laporan keuangan ke Firestore.
            </>
          ) : (
            <>
              Belum ada riwayat pesanan pada shift berjalan. Selama riwayat pesanan masih kosong,{' '}
              <strong>tidak ada data kosong yang dikirim</strong> ke Firestore subcollection{' '}
              <code className="font-mono text-[11px] bg-[#F2F2EF] px-1 rounded">
                laporan_jualan
              </code>{' '}
              (termasuk saat Tutup Shift).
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
              <div className="flex justify-between gap-2">
                <span className="text-[#64645F]">Arsip Firestore (laporan_jualan)</span>
                <span className="font-semibold text-[#111111] tabular-nums">
                  {db.financialReports.length} laporan
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Arsip Laporan Keuangan (Firestore laporan_jualan — saved ONLY via Tutup Shift when orders exist) */}
      <div className="p-5 rounded-[14px] border border-[#E8E8E4] bg-white space-y-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE8] pb-3">
          <div className="min-w-0">
            <h3 className="text-[14.5px] font-bold text-[#111111] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#D94625] shrink-0" />
              Arsip Laporan Keuangan (Firestore)
            </h3>
            <p className="text-[12px] text-[#787872] mt-0.5">
              Direkap ke subcollection{' '}
              <code className="font-mono text-[11px] bg-[#F2F2EF] px-1 rounded">
                stores/{'{uid}'}/laporan_jualan
              </code>{' '}
              hanya saat tombol <strong>Tutup Shift</strong> diklik dan terdapat riwayat pesanan.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#F2F2EF] text-[12px] font-bold text-[#111111] tabular-nums">
            {db.financialReports.length} laporan
          </span>
        </div>

        {reportError && (
          <div className="p-3 rounded-[9px] bg-[#FEF2F2] border border-[#FECACA] text-[12px] font-medium text-[#DC2626]">
            {reportError}
          </div>
        )}

        {db.financialReports.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-[10px] bg-[#FAFAF8] border border-[#E8E8E4]">
              <div className="text-[11px] font-semibold text-[#787872]">
                Akumulasi Omzet Arsip
              </div>
              <div className="text-[16px] font-extrabold text-[#111111] tabular-nums mt-0.5">
                {formatIDR(archiveSummary.revenue)}
              </div>
            </div>
            <div className="p-3 rounded-[10px] bg-[#FAFAF8] border border-[#E8E8E4]">
              <div className="text-[11px] font-semibold text-[#787872]">
                Akumulasi Laba Kotor
              </div>
              <div className="text-[16px] font-extrabold text-[#0F7B47] tabular-nums mt-0.5">
                {formatIDR(archiveSummary.grossProfit)}
              </div>
            </div>
            <div className="p-3 rounded-[10px] bg-[#FAFAF8] border border-[#E8E8E4]">
              <div className="text-[11px] font-semibold text-[#787872]">
                Total Transaksi Lunas
              </div>
              <div className="text-[16px] font-extrabold text-[#111111] tabular-nums mt-0.5">
                {archiveSummary.paidCount} struk
              </div>
            </div>
          </div>
        )}

        {db.financialReports.length === 0 ? (
          <div className="p-6 rounded-[12px] border border-dashed border-[#E4E4E0] bg-[#FAFAF8] text-center space-y-1">
            <div className="text-[13.5px] font-semibold text-[#111111]">
              Belum ada arsip laporan keuangan di Firestore
            </div>
            <p className="text-[12px] text-[#787872] max-w-xl mx-auto">
              Laporan keuangan baru akan tercatat ke Firestore setelah Anda menyelesaikan pesanan di
              kasir dan mengklik <strong>Laci Kas → Tutup Shift</strong>.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {db.financialReports.map((rep) => {
              const cashDiff = rep.actualDrawerCash - rep.expectedDrawerCash
              return (
                <div
                  key={rep.id}
                  className="p-4 rounded-[12px] border border-[#E8E8E4] bg-[#FAFAF8] space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12px] font-bold px-2 py-0.5 rounded bg-[#111111] text-white">
                          {rep.reportNumber}
                        </span>
                        <span className="text-[13px] font-bold text-[#111111]">
                          {rep.namaToko || 'Toko'}
                        </span>
                        {rep.cashierName && (
                          <span className="text-[12px] text-[#64645F]">
                            · Kasir: {rep.cashierName}
                          </span>
                        )}
                      </div>
                      <div className="text-[11.5px] text-[#787872] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {formatDateTime(rep.openedAt)} → {formatDateTime(rep.closedAt)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={deletingReportId === rep.id}
                      onClick={async () => {
                        if (
                          deletingReportId ||
                          !window.confirm(
                            `Hapus arsip laporan keuangan ${rep.reportNumber} dari Firestore?`
                          )
                        ) {
                          return
                        }
                        setReportError('')
                        setDeletingReportId(rep.id)
                        try {
                          await onDeleteFinancialReport(rep.id)
                        } catch (err) {
                          setReportError(
                            err instanceof Error
                              ? err.message
                              : 'Gagal menghapus arsip laporan keuangan.'
                          )
                        } finally {
                          setDeletingReportId(null)
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-[8px] border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[#DC2626] text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {deletingReportId === rep.id ? 'Menghapus...' : 'Hapus'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-2.5 rounded-[9px] bg-white border border-[#E8E8E4]">
                      <div className="text-[11px] text-[#787872]">Total Omzet</div>
                      <div className="text-[14px] font-extrabold text-[#111111] tabular-nums">
                        {formatIDR(rep.totalRevenue)}
                      </div>
                      <div className="text-[10.5px] text-[#8A8A84] tabular-nums">
                        Subtotal: {formatIDR(rep.subtotal)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-[9px] bg-white border border-[#E8E8E4]">
                      <div className="text-[11px] text-[#787872]">Laba Kotor</div>
                      <div className="text-[14px] font-extrabold text-[#0F7B47] tabular-nums">
                        {formatIDR(rep.grossProfit)}
                      </div>
                      <div className="text-[10.5px] text-[#8A8A84] tabular-nums">
                        HPP: {formatIDR(rep.totalCost)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-[9px] bg-white border border-[#E8E8E4]">
                      <div className="text-[11px] text-[#787872]">Transaksi</div>
                      <div className="text-[14px] font-extrabold text-[#111111] tabular-nums">
                        {rep.paidCount} lunas
                      </div>
                      <div className="text-[10.5px] text-[#8A8A84] tabular-nums">
                        {rep.voidCount} void · {rep.totalItemsSold} item
                      </div>
                    </div>
                    <div className="p-2.5 rounded-[9px] bg-white border border-[#E8E8E4]">
                      <div className="text-[11px] text-[#787872]">Kas Aktual Laci</div>
                      <div className="text-[14px] font-extrabold text-[#111111] tabular-nums">
                        {formatIDR(rep.actualDrawerCash)}
                      </div>
                      <div
                        className={`text-[10.5px] font-medium tabular-nums ${
                          cashDiff === 0
                            ? 'text-[#0F7B47]'
                            : cashDiff > 0
                              ? 'text-[#0284C7]'
                              : 'text-[#DC2626]'
                        }`}
                      >
                        Selisih: {cashDiff >= 0 ? '+' : ''}
                        {formatIDR(cashDiff)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-[#52524E] pt-1">
                    <span>
                      Tunai: <strong className="tabular-nums">{formatIDR(rep.cashSales)}</strong>
                    </span>
                    <span>
                      QRIS: <strong className="tabular-nums">{formatIDR(rep.qrisSales)}</strong>
                    </span>
                    <span>
                      Kartu: <strong className="tabular-nums">{formatIDR(rep.cardSales)}</strong>
                    </span>
                    <span>
                      Split: <strong className="tabular-nums">{formatIDR(rep.splitSales)}</strong>
                    </span>
                    <span>
                      Pajak: <strong className="tabular-nums">{formatIDR(rep.totalTax)}</strong>
                    </span>
                    <span>
                      Service:{' '}
                      <strong className="tabular-nums">{formatIDR(rep.totalServiceCharge)}</strong>
                    </span>
                    <span>
                      Diskon:{' '}
                      <strong className="tabular-nums">{formatIDR(rep.totalDiscount)}</strong>
                    </span>
                  </div>

                  {rep.topItems.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#EFECE8]">
                      <span className="text-[11px] font-semibold text-[#787872]">Menu Terlaris:</span>
                      {rep.topItems.slice(0, 5).map((item, idx) => (
                        <span
                          key={`${rep.id}-item-${idx}`}
                          className="px-2 py-0.5 rounded bg-white border border-[#E8E8E4] text-[11px] font-medium text-[#111111]"
                        >
                          {item.name} ({item.qty}x)
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Store & Tax Settings + Data Backup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <form
          onSubmit={handleSaveSettings}
          className="lg:col-span-7 p-5 rounded-[14px] border border-[#E8E8E4] bg-white space-y-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
        >
          <div className="flex items-center justify-between border-b border-[#EFECE8] pb-3">
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-[#D94625]" />
              <h3 className="text-[14.5px] font-bold text-[#111111]">
                Pengaturan Toko, Pajak & Meja
              </h3>
            </div>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0F7B47]">
                <Check className="w-3.5 h-3.5" />
                Tersimpan
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                Nama Kedai / Usaha
              </label>
              <input
                type="text"
                value={settingsForm.storeName}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, storeName: e.target.value })
                }
                className="w-full px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                Nama Kasir Aktif
              </label>
              <input
                type="text"
                value={settingsForm.cashierName}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, cashierName: e.target.value })
                }
                placeholder="Opsional (misal: Shift Pagi)"
                className="w-full px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                Alamat (untuk Struk)
              </label>
              <input
                type="text"
                value={settingsForm.address}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, address: e.target.value })
                }
                className="w-full px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                No. Telepon / WhatsApp
              </label>
              <input
                type="text"
                value={settingsForm.phone}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, phone: e.target.value })
                }
                className="w-full px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-[10px] border border-[#E8E8E4] bg-[#FAFAF8] flex items-center justify-between gap-2">
              <TactileCheckbox
                checked={settingsForm.taxEnabled}
                onChange={(checked) =>
                  setSettingsForm({ ...settingsForm, taxEnabled: checked })
                }
                label="Pajak Resto / PB1 (%)"
              />
              <input
                type="number"
                min={0}
                max={30}
                value={settingsForm.taxRate}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    taxRate: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-16 px-2 py-1 rounded-[7px] border border-[#E4E4E0] bg-white text-[12.5px] font-bold text-right tabular-nums"
              />
            </div>

            <div className="p-3 rounded-[10px] border border-[#E8E8E4] bg-[#FAFAF8] flex items-center justify-between gap-2">
              <TactileCheckbox
                checked={settingsForm.serviceChargeEnabled}
                onChange={(checked) =>
                  setSettingsForm({
                    ...settingsForm,
                    serviceChargeEnabled: checked,
                  })
                }
                label="Service Charge (%)"
              />
              <input
                type="number"
                min={0}
                max={20}
                value={settingsForm.serviceChargeRate}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    serviceChargeRate: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-16 px-2 py-1 rounded-[7px] border border-[#E4E4E0] bg-white text-[12.5px] font-bold text-right tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#52524E] mb-1">
              Daftar Meja Dine-in (pisahkan dengan koma)
            </label>
            <input
              type="text"
              value={tablesInput}
              onChange={(e) => setTablesInput(e.target.value)}
              className="w-full px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-bold text-[#52524E] mb-1">
              Catatan Kaki Struk
            </label>
            <textarea
              rows={2}
              value={settingsForm.receiptFooter}
              onChange={(e) =>
                setSettingsForm({ ...settingsForm, receiptFooter: e.target.value })
              }
              className="w-full px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[12.5px] focus:outline-none focus:bg-white focus:border-[#111111]"
            />
          </div>

          {/* QRIS Merchant Configuration */}
          <div className="p-4 rounded-[12px] border border-[#E8E8E4] bg-[#FAFAF8] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#111111]" />
                <span className="text-[13px] font-bold text-[#111111]">
                  QRIS Merchant Asli (Dinamis Otomatis)
                </span>
              </div>
              {parsedQrisPreview?.valid && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF3] text-[#0F7B47] text-[11px] font-bold">
                  <ShieldCheck className="w-3 h-3" />
                  {parsedQrisPreview.merchantName}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => qrisFileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12px] font-semibold text-[#111111] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                Unggah Gambar QRIS Toko
              </button>
              {(settingsForm.qrisPayload || settingsForm.qrisImageFallback) && (
                <button
                  type="button"
                  onClick={() => {
                    setSettingsForm({
                      ...settingsForm,
                      qrisPayload: undefined,
                      qrisImageFallback: undefined,
                    })
                    setQrisUploadMsg('')
                  }}
                  className="px-2.5 py-1.5 rounded-[8px] text-[12px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                >
                  Hapus QRIS
                </button>
              )}
              <input
                ref={qrisFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  setQrisUploadMsg('')
                  const file = e.target.files?.[0]
                  if (!file) return
                  try {
                    const res = await decodeQrisFromImageFile(file)
                    if (res.rawQrText && res.qrisInfo?.valid) {
                      setSettingsForm((prev) => ({
                        ...prev,
                        qrisPayload: res.rawQrText ?? undefined,
                        qrisImageFallback: undefined,
                      }))
                      setQrisUploadMsg(
                        `Terbaca: ${res.qrisInfo.merchantName}${res.qrisInfo.nmid ? ` (${res.qrisInfo.nmid})` : ''}`
                      )
                    } else {
                      setSettingsForm((prev) => ({
                        ...prev,
                        qrisPayload: undefined,
                        qrisImageFallback: res.imageDataUrl,
                      }))
                      setQrisUploadMsg(
                        'Gambar QRIS tersimpan sebagai gambar statis (string EMVCo tidak terdeteksi).'
                      )
                    }
                  } catch {
                    setQrisUploadMsg('Gagal membaca file gambar QRIS.')
                  } finally {
                    if (qrisFileInputRef.current) qrisFileInputRef.current.value = ''
                  }
                }}
              />
            </div>

            <div>
              <label className="block text-[11.5px] font-semibold text-[#64645F] mb-1">
                String EMVCo QRIS (`000201...`)
              </label>
              <input
                type="text"
                value={settingsForm.qrisPayload ?? ''}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    qrisPayload: e.target.value.trim() || undefined,
                  })
                }
                placeholder="Tempel payload QRIS statis toko atau unggah gambar QRIS di atas"
                className="w-full px-3 py-2 rounded-[8px] border border-[#E4E4E0] bg-white font-mono text-[11.5px] focus:outline-none focus:border-[#111111]"
              />
              {parsedQrisPreview && !parsedQrisPreview.valid && (
                <p className="mt-1 text-[11.5px] text-[#DC2626] font-medium">
                  {parsedQrisPreview.error}
                </p>
              )}
              {qrisUploadMsg && (
                <p className="mt-1 text-[11.5px] text-[#0F7B47] font-medium">{qrisUploadMsg}</p>
              )}
            </div>
          </div>

          {settingsError && (
            <div className="p-3 rounded-[9px] bg-[#FEF2F2] border border-[#FECACA] text-[12px] font-medium text-[#DC2626]">
              {settingsError}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="px-5 py-2.5 rounded-[10px] bg-[#111111] hover:bg-[#27272A] text-white text-[12.5px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>

        <div className="lg:col-span-5 p-5 rounded-[14px] border border-[#E8E8E4] bg-white flex flex-col justify-between space-y-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="space-y-3">
            <h3 className="text-[14.5px] font-bold text-[#111111] border-b border-[#EFECE8] pb-3">
              Cadangan & Sinkronisasi Firestore
            </h3>
            <p className="text-[13px] text-[#64645F] leading-relaxed">
              Seluruh data toko &amp; transaksi tersimpan di Cloud Firestore (<code className="font-mono text-[11px] bg-[#F2F2EF] px-1.5 py-0.5 rounded">stores/{'{uid}'}</code> untuk data akun toko) beserta subcollection terpisah: <code className="font-mono text-[11px] bg-[#F2F2EF] px-1 rounded">menu_categories</code>, <code className="font-mono text-[11px] bg-[#F2F2EF] px-1 rounded">menu_products</code>, <code className="font-mono text-[11px] bg-[#F2F2EF] px-1 rounded">kasir_holds</code>, <code className="font-mono text-[11px] bg-[#F2F2EF] px-1 rounded">pesanan_orders</code>, dan <code className="font-mono text-[11px] bg-[#F2F2EF] px-1 rounded">laporan_jualan</code> (khusus rekap Tutup Shift jika ada pesanan). Pengaturan &amp; laci kas disimpan lokal di browser.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleBackupJson}
                className="px-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#FAFAF8] hover:border-[#111111] text-[12.5px] font-semibold text-[#111111] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Backup JSON
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#FAFAF8] hover:border-[#111111] text-[12.5px] font-semibold text-[#111111] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                Restore JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportJson}
                className="hidden"
              />
            </div>

            {importError && (
              <p className="text-[12px] text-[#DC2626] font-medium">{importError}</p>
            )}
          </div>

          <div className="pt-4 border-t border-[#EFECE8] space-y-2.5">
            <div className="text-[12px] font-bold text-[#787872]">
              Manajemen Riwayat Transaksi
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={clearingTx}
                onClick={async () => {
                  if (
                    clearingTx ||
                    !window.confirm(
                      'Hapus seluruh riwayat transaksi, antrian, dan rekap shift di Firestore (menu & kategori tetap dipertahankan)?'
                    )
                  ) {
                    return
                  }
                  setImportError('')
                  setClearingTx(true)
                  try {
                    await onClearTransactions()
                  } catch (err) {
                    setImportError(
                      err instanceof Error ? err.message : 'Gagal mengosongkan transaksi di Firestore.'
                    )
                  } finally {
                    setClearingTx(false)
                  }
                }}
                className="px-3.5 py-2 rounded-[9px] border border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {clearingTx ? 'Mengosongkan...' : 'Kosongkan Transaksi'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
