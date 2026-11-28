import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ImagePlus, QrCode, Save, Settings, ShieldCheck } from 'lucide-react'
import type { StoreSettings } from '../types'
import { inspectQrisPayload } from '../utils/qris'
import { decodeQrisFromImageFile } from '../utils/qrisImage'
import { TactileCheckbox } from './TactileCheckbox'

interface SettingsViewProps {
  settings: StoreSettings
  onUpdateSettings: (partial: Partial<StoreSettings>) => Promise<void>
}

export function SettingsView({ settings, onUpdateSettings }: SettingsViewProps) {
  const [settingsForm, setSettingsForm] = useState<StoreSettings>(settings)
  const [tablesInput, setTablesInput] = useState(settings.tables.join(', '))
  const [savingSettings, setSavingSettings] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const [qrisUploadMsg, setQrisUploadMsg] = useState('')
  const qrisFileInputRef = useRef<HTMLInputElement>(null)

  const parsedQrisPreview = useMemo(() => {
    if (!settingsForm.qrisPayload?.trim()) return null
    return inspectQrisPayload(settingsForm.qrisPayload)
  }, [settingsForm.qrisPayload])

  useEffect(() => {
    setSettingsForm(settings)
    setTablesInput(settings.tables.join(', '))
  }, [settings])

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

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F5F5F3]">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[19px] font-extrabold tracking-[-0.02em] text-[#111111]">
              Pengaturan Toko, Pajak &amp; Meja
            </h2>
            <p className="text-[12.5px] text-[#787872]">
              Tersimpan terpisah di Cloud Firestore subcollection{' '}
              <code className="font-mono text-[11px] bg-[#E8E8E4] px-1.5 py-0.5 rounded">
                stores/{'{uid}'}/pengaturan_toko
              </code>
              .
            </p>
          </div>
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#ECFDF3] text-[12px] font-semibold text-[#0F7B47]">
              <Check className="w-3.5 h-3.5" />
              Tersimpan ke Firestore
            </span>
          )}
        </div>

        <form
          onSubmit={handleSaveSettings}
          className="p-5 sm:p-6 rounded-[14px] border border-[#E8E8E4] bg-white space-y-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
        >
          <div className="flex items-center gap-2 border-b border-[#EFECE8] pb-3">
            <Settings className="w-4 h-4 text-[#D94625]" />
            <h3 className="text-[14.5px] font-bold text-[#111111]">
              Identitas Toko &amp; Struk
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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

          <div className="pt-1 border-t border-[#EFECE8] space-y-3">
            <h4 className="text-[13.5px] font-bold text-[#111111] pt-2">
              Pajak &amp; Biaya Layanan
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-3.5 rounded-[10px] border border-[#E8E8E4] bg-[#FAFAF8] flex items-center justify-between gap-2">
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

              <div className="p-3.5 rounded-[10px] border border-[#E8E8E4] bg-[#FAFAF8] flex items-center justify-between gap-2">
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
          </div>

          <div className="pt-1 border-t border-[#EFECE8] space-y-3.5">
            <h4 className="text-[13.5px] font-bold text-[#111111] pt-2">
              Pengaturan Meja &amp; Catatan Struk
            </h4>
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
          </div>

          {/* QRIS Merchant Configuration */}
          <div className="p-4 rounded-[12px] border border-[#E8E8E4] bg-[#FAFAF8] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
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
      </div>
    </div>
  )
}
