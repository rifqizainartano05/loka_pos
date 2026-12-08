import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  ImagePlus,
  QrCode,
  ShieldCheck,
  Split,
  X,
} from 'lucide-react'
import type { PaymentBreakdown, PaymentMethod, StoreSettings } from '../types'
import { formatIDR, formatNumber } from '../utils/format'
import { buildDynamicQrisPayload, inspectQrisPayload } from '../utils/qris'
import { decodeQrisFromImageFile, renderQrisDataUrl } from '../utils/qrisImage'

interface CheckoutModalProps {
  total: number
  settings: StoreSettings
  orderSummaryLabel: string
  onClose: () => void
  onSaveQrisSettings: (patch: Partial<StoreSettings>) => void
  onConfirmPayment: (payment: PaymentBreakdown) => Promise<void> | void
}

const QUICK_CASH_BILLS = [20000, 50000, 100000, 150000, 200000]

export function CheckoutModal({
  total,
  settings,
  orderSummaryLabel,
  onClose,
  onSaveQrisSettings,
  onConfirmPayment,
}: CheckoutModalProps) {
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [cashInput, setCashInput] = useState<string>(String(total))
  const [refCode, setRefCode] = useState<string>('')
  const [splitCashStr, setSplitCashStr] = useState<string>(
    String(Math.floor(total / 2 / 1000) * 1000)
  )
  const [splitNonCashMethod, setSplitNonCashMethod] = useState<'qris' | 'card'>('qris')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  // Real QRIS state
  const [qrisQrDataUrl, setQrisQrDataUrl] = useState<string>('')
  const [qrisManualInput, setQrisManualInput] = useState<string>(settings.qrisPayload ?? '')
  const [qrisSetupError, setQrisSetupError] = useState<string>('')
  const [showQrisConfig, setShowQrisConfig] = useState<boolean>(false)
  const qrisFileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const dynamicQris = useMemo(() => {
    if (!settings.qrisPayload) return null
    return buildDynamicQrisPayload(settings.qrisPayload, total)
  }, [settings.qrisPayload, total])

  useEffect(() => {
    let active = true
    if (!dynamicQris) {
      setQrisQrDataUrl('')
      return
    }
    renderQrisDataUrl(dynamicQris.payload)
      .then((url) => {
        if (active) setQrisQrDataUrl(url)
      })
      .catch(() => {
        if (active) setQrisQrDataUrl('')
      })
    return () => {
      active = false
    }
  }, [dynamicQris])

  const cashTendered = Number(cashInput.replace(/\D/g, '')) || 0
  const changeAmount = Math.max(0, cashTendered - total)
  const isCashEnough = cashTendered >= total

  // Determine dropdown value matching current cashTendered
  const dropdownCashValue = useMemo(() => {
    if (cashTendered === total) return 'exact'
    if (QUICK_CASH_BILLS.includes(cashTendered)) return String(cashTendered)
    return 'custom'
  }, [cashTendered, total])

  const splitCashPart = Math.min(total, Number(splitCashStr.replace(/\D/g, '')) || 0)
  const splitNonCashPart = Math.max(0, total - splitCashPart)

  const appendDigit = (digit: string) => {
    setCashInput((prev) => {
      const clean = prev === String(total) ? '' : prev.replace(/\D/g, '')
      const next = clean + digit
      return next.slice(0, 9)
    })
  }

  const handleSaveManualQris = () => {
    setQrisSetupError('')
    const trimmed = qrisManualInput.trim()
    if (!trimmed) {
      setQrisSetupError('Tempel string QRIS merchant terlebih dahulu.')
      return
    }
    const check = inspectQrisPayload(trimmed)
    if (!check.valid) {
      setQrisSetupError(check.error || 'String QRIS tidak valid.')
      return
    }
    onSaveQrisSettings({ qrisPayload: trimmed, qrisImageFallback: undefined })
    setShowQrisConfig(false)
  }

  const handleUploadQrisImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setQrisSetupError('')
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const res = await decodeQrisFromImageFile(file)
      if (res.rawQrText && res.qrisInfo?.valid) {
        onSaveQrisSettings({
          qrisPayload: res.rawQrText,
          qrisImageFallback: undefined,
        })
        setQrisManualInput(res.rawQrText)
        setShowQrisConfig(false)
      } else {
        // Store uploaded sticker image directly if QR couldn't be decoded as EMVCo
        onSaveQrisSettings({
          qrisPayload: undefined,
          qrisImageFallback: res.imageDataUrl,
        })
        setShowQrisConfig(false)
      }
    } catch {
      setQrisSetupError('Gagal membaca gambar QRIS.')
    } finally {
      if (qrisFileRef.current) qrisFileRef.current.value = ''
    }
  }

  const hasConfiguredQris = Boolean(dynamicQris || settings.qrisImageFallback)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setSubmitError('')

    let payment: PaymentBreakdown
    if (method === 'cash') {
      if (!isCashEnough) return
      payment = {
        method: 'cash',
        cashTendered,
        changeAmount,
      }
    } else if (method === 'qris') {
      if (!hasConfiguredQris) return
      payment = {
        method: 'qris',
        referenceCode: refCode.trim() || `QRIS-${Date.now().toString().slice(-5)}`,
      }
    } else if (method === 'card') {
      payment = {
        method: 'card',
        referenceCode: refCode.trim() || `EDC-${Date.now().toString().slice(-4)}`,
      }
    } else {
      payment = {
        method: 'split',
        cashPart: splitCashPart,
        nonCashPart: splitNonCashPart,
        nonCashMethod: splitNonCashMethod,
        referenceCode: refCode.trim() || undefined,
      }
    }

    setSubmitting(true)
    try {
      await onConfirmPayment(payment)
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan transaksi. Periksa koneksi atau izin akses.'
      setSubmitError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const canConfirm =
    !submitting &&
    (method === 'cash' ? isCashEnough : method === 'qris' ? hasConfiguredQris : true)

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white border border-[#E4E4E0] rounded-[18px] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#EFECE8] bg-[#FAFAF8] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11.5px] font-semibold text-[#787872] truncate">
              Pembayaran · {orderSummaryLabel}
            </div>
            <div className="text-[21px] sm:text-[24px] font-extrabold tracking-[-0.02em] text-[#111111] tabular-nums">
              {formatIDR(total)}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-[#787872] hover:text-[#111111] hover:bg-[#F1F1EE] cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Payment Method Segmented Bar */}
        <div className="px-4 sm:px-6 pt-3.5 sm:pt-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-[11px] bg-[#F2F2EF]">
            {[
              { id: 'cash' as const, label: 'Tunai', icon: Banknote },
              { id: 'qris' as const, label: 'QRIS', icon: QrCode },
              { id: 'card' as const, label: 'Kartu/EDC', icon: CreditCard },
              { id: 'split' as const, label: 'Split', icon: Split },
            ].map((m) => {
              const Icon = m.icon
              const active = method === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  className={`py-2 px-2 rounded-[8px] text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    active
                      ? 'bg-white text-[#111111] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                      : 'text-[#64645F] hover:text-[#111111]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{m.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
          {method === 'cash' && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5">
              <div className="sm:col-span-7 space-y-3.5">
                {/* Dropdown Quick Cash (Uang Pas -> Rp 200.000) */}
                <div>
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1.5">
                    Pilih Cepat Nominal Tunai
                  </label>
                  <div className="relative">
                    <select
                      value={dropdownCashValue}
                      onChange={(e) => {
                        const val = e.target.value
                        if (val === 'exact') {
                          setCashInput(String(total))
                        } else if (val !== 'custom') {
                          setCashInput(val)
                        }
                      }}
                      className="w-full appearance-none pl-3.5 pr-9 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-[#FAFAF8] text-[13.5px] font-semibold text-[#111111] focus:outline-none focus:bg-white focus:border-[#111111] cursor-pointer"
                    >
                      <option value="exact">Uang Pas — {formatIDR(total)}</option>
                      {QUICK_CASH_BILLS.map((amt) => (
                        <option key={amt} value={String(amt)} disabled={amt < total}>
                          {formatIDR(amt)}
                          {amt < total ? ' (Kurang)' : ''}
                        </option>
                      ))}
                      {dropdownCashValue === 'custom' && (
                        <option value="custom">Nominal Custom — {formatIDR(cashTendered)}</option>
                      )}
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#64645F] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1.5">
                    Uang Diterima
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[14px] font-bold text-[#8A8A84]">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={cashTendered > 0 ? formatNumber(cashTendered) : ''}
                      onChange={(e) => setCashInput(e.target.value.replace(/\D/g, ''))}
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-[11px] border border-[#D4D4CE] bg-[#F7F7F5] text-[20px] font-extrabold text-[#111111] tabular-nums focus:outline-none focus:bg-white focus:border-[#111111]"
                      autoFocus
                    />
                  </div>
                </div>

                {/* Change Calculation */}
                <div
                  className={`p-3.5 rounded-[11px] border flex items-center justify-between ${
                    isCashEnough
                      ? 'bg-[#ECFDF3] border-[#A7F3D0]'
                      : 'bg-[#FEF2F2] border-[#FECACA]'
                  }`}
                >
                  <span
                    className={`text-[13px] font-semibold ${
                      isCashEnough ? 'text-[#065F46]' : 'text-[#991B1B]'
                    }`}
                  >
                    {isCashEnough ? 'Kembalian' : 'Uang Kurang'}
                  </span>
                  <span
                    className={`text-[19px] font-extrabold tabular-nums ${
                      isCashEnough ? 'text-[#0F7B47]' : 'text-[#DC2626]'
                    }`}
                  >
                    {isCashEnough ? formatIDR(changeAmount) : formatIDR(total - cashTendered)}
                  </span>
                </div>
              </div>

              {/* Clean Numpad */}
              <div className="sm:col-span-5 grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'C'].map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      if (key === 'C') setCashInput('')
                      else appendDigit(key)
                    }}
                    className={`py-3 rounded-[10px] border text-[15px] font-bold active:scale-[0.97] cursor-pointer transition-all ${
                      key === 'C'
                        ? 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626] hover:bg-[#FEE2E2]'
                        : 'bg-[#F7F7F5] border-[#E4E4E0] text-[#111111] hover:bg-[#EFECE8]'
                    }`}
                  >
                    {key}
                  </button>
                ))}
              </div>
            </div>
          )}

          {method === 'qris' && (
            <div className="space-y-3">
              {hasConfiguredQris && !showQrisConfig ? (
                <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-[12px] border border-[#E4E4E0] bg-[#FAFAF8]">
                  <div className="shrink-0 flex flex-col items-center">
                    {dynamicQris && qrisQrDataUrl ? (
                      <img
                        src={qrisQrDataUrl}
                        alt="Dynamic QRIS"
                        className="w-44 h-44 bg-white p-2 border border-[#E4E4E0] rounded-[12px] shadow-xs object-contain"
                      />
                    ) : settings.qrisImageFallback ? (
                      <img
                        src={settings.qrisImageFallback}
                        alt="QRIS Merchant"
                        className="w-44 h-44 bg-white p-2 border border-[#E4E4E0] rounded-[12px] shadow-xs object-contain"
                      />
                    ) : null}

                    {dynamicQris ? (
                      <span className="mt-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF3] text-[#0F7B47] text-[10.5px] font-bold">
                        <ShieldCheck className="w-3 h-3" />
                        QRIS Dinamis · {dynamicQris.info.merchantName}
                      </span>
                    ) : (
                      <span className="mt-2 text-[11px] font-semibold text-[#787872]">
                        QRIS Statis · {settings.storeName}
                      </span>
                    )}
                  </div>

                  <div className="flex-1 space-y-3 w-full">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[12px] font-medium text-[#787872]">Tagihan QRIS</div>
                        <div className="text-[22px] font-extrabold text-[#111111] tabular-nums">
                          {formatIDR(total)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowQrisConfig(true)}
                        className="px-2.5 py-1 rounded-[7px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[11.5px] font-semibold text-[#52524E] cursor-pointer"
                      >
                        Ganti QRIS
                      </button>
                    </div>

                    {dynamicQris ? (
                      <div className="p-2.5 rounded-[9px] bg-white border border-[#E8E8E4] text-[11.5px] space-y-0.5">
                        <div className="flex justify-between">
                          <span className="text-[#787872]">Merchant</span>
                          <span className="font-semibold text-[#111111]">
                            {dynamicQris.info.merchantName}
                          </span>
                        </div>
                        {dynamicQris.info.nmid && (
                          <div className="flex justify-between">
                            <span className="text-[#787872]">NMID</span>
                            <span className="font-mono text-[#111111]">{dynamicQris.info.nmid}</span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span className="text-[#787872]">Nominal Otomatis</span>
                          <span className="font-bold text-[#0F7B47]">Aktif (Tag 54)</span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[12px] text-[#64645F] leading-relaxed">
                        Pelanggan scan gambar QRIS toko Anda dan memasukkan nominal{' '}
                        <strong className="text-[#111111]">{formatIDR(total)}</strong> secara manual.
                      </p>
                    )}

                    <div>
                      <label className="block text-[11.5px] font-bold text-[#52524E] mb-1">
                        No. Referensi / RRN (Opsional)
                      </label>
                      <input
                        type="text"
                        value={refCode}
                        onChange={(e) => setRefCode(e.target.value)}
                        placeholder="Contoh: RRN 449102"
                        className="w-full px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-white font-mono text-[12.5px] focus:outline-none focus:border-[#111111]"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-[12px] border border-[#E4E4E0] bg-[#FAFAF8] space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <div className="w-9 h-9 rounded-[10px] bg-white border border-[#E4E4E0] flex items-center justify-center shrink-0 text-[#111111]">
                        <QrCode className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-[13.5px] font-bold text-[#111111]">
                          Hubungkan QRIS Merchant Asli
                        </h4>
                        <p className="text-[12px] text-[#64645F] leading-snug mt-0.5">
                          Unggah foto/stiker QRIS toko Anda (BCA, Mandiri, BRI, GoPay, Dana, dll.) atau tempel string EMVCo QRIS. Nominal tagihan akan otomatis tertanam ke QR dinamis.
                        </p>
                      </div>
                    </div>
                    {hasConfiguredQris && (
                      <button
                        type="button"
                        onClick={() => setShowQrisConfig(false)}
                        className="text-[12px] font-semibold text-[#64645F] hover:text-[#111111] cursor-pointer shrink-0"
                      >
                        Batal
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => qrisFileRef.current?.click()}
                      className="px-3.5 py-2 rounded-[9px] bg-[#111111] hover:bg-[#27272A] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      Unggah Gambar QRIS (.PNG / .JPG)
                    </button>
                    <input
                      ref={qrisFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleUploadQrisImage}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11.5px] font-bold text-[#52524E]">
                      Atau Tempel String EMVCo QRIS (`000201...`)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={qrisManualInput}
                        onChange={(e) => setQrisManualInput(e.target.value)}
                        placeholder="00020101021126670016COM.NOBUBANK.WWW..."
                        className="flex-1 px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-white font-mono text-[11.5px] focus:outline-none focus:border-[#111111]"
                      />
                      <button
                        type="button"
                        onClick={handleSaveManualQris}
                        className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12px] font-bold text-[#111111] cursor-pointer shrink-0"
                      >
                        Pasang
                      </button>
                    </div>
                  </div>

                  {qrisSetupError && (
                    <div className="flex items-center gap-1.5 text-[12px] font-medium text-[#DC2626]">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{qrisSetupError}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {method === 'card' && (
            <div className="p-4 rounded-[12px] border border-[#E4E4E0] bg-[#FAFAF8] space-y-3.5">
              <div className="flex items-center justify-between border-b border-[#E8E8E4] pb-3">
                <span className="text-[13px] font-semibold text-[#64645F]">
                  Total Gesek EDC / Kartu
                </span>
                <span className="text-[20px] font-extrabold text-[#111111] tabular-nums">
                  {formatIDR(total)}
                </span>
              </div>
              <div>
                <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                  Approval Code / 4 Digit Terakhir Kartu (Opsional)
                </label>
                <input
                  type="text"
                  value={refCode}
                  onChange={(e) => setRefCode(e.target.value)}
                  placeholder="Contoh: BCA *4419 / APPR 102938"
                  className="w-full px-3.5 py-2.5 rounded-[9px] border border-[#E4E4E0] bg-white font-mono text-[13px] focus:outline-none focus:border-[#111111]"
                  autoFocus
                />
              </div>
            </div>
          )}

          {method === 'split' && (
            <div className="p-4 rounded-[12px] border border-[#E4E4E0] bg-[#FAFAF8] space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                    Bayar Tunai (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={splitCashPart > 0 ? formatNumber(splitCashPart) : ''}
                    onChange={(e) => setSplitCashStr(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-white text-[15px] font-bold tabular-nums focus:outline-none focus:border-[#111111]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-bold text-[#52524E] mb-1">
                    Sisa Non-Tunai
                  </label>
                  <div className="px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#EFECE8] text-[15px] font-bold text-[#111111] tabular-nums">
                    {formatIDR(splitNonCashPart)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[12px] font-medium text-[#64645F]">Metode Sisa:</span>
                {(['qris', 'card'] as const).map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSplitNonCashMethod(sub)}
                    className={`px-3.5 py-1 rounded-full border text-[12px] font-semibold cursor-pointer transition-colors ${
                      splitNonCashMethod === sub
                        ? 'bg-[#111111] text-white border-[#111111]'
                        : 'bg-white border-[#E4E4E0] text-[#52524E]'
                    }`}
                  >
                    {sub === 'qris' ? 'QRIS' : 'Kartu / EDC'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-[#EFECE8] bg-[#FAFAF8] space-y-2.5">
          {submitError && (
            <div className="p-2.5 rounded-[9px] bg-[#FEF2F2] border border-[#FECACA] text-[12px] font-semibold text-[#DC2626]">
              {submitError}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-[10px] border border-[#E4E4E0] bg-white text-[13px] font-semibold text-[#52524E] hover:text-[#111111] disabled:opacity-50 cursor-pointer"
            >
              Kembali
            </button>
            <button
              type="submit"
              disabled={!canConfirm}
              className="flex-1 sm:flex-initial justify-center px-5 sm:px-6 py-2.5 rounded-[10px] bg-[#0F7B47] hover:bg-[#0B6339] disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.99] text-white text-[13.5px] font-bold flex items-center gap-2 cursor-pointer transition-all shadow-[0_2px_8px_rgba(15,123,71,0.22)]"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {submitting ? 'Menyimpan Transaksi...' : 'Konfirmasi & Cetak Struk'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
