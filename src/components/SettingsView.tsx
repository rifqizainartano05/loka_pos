import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Edit3,
  ImagePlus,
  Plus,
  QrCode,
  Save,
  Settings,
  ShieldCheck,
  Store,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import type {
  StaffMember,
  StorePermissions,
  StoreRole,
  StoreSettings,
  StoreSummary,
} from '../types'
import {
  DEFAULT_EMPLOYEE_PERMISSIONS,
  OWNER_PERMISSIONS,
} from '../hooks/usePosStore'
import { inspectQrisPayload } from '../utils/qris'
import { decodeQrisFromImageFile } from '../utils/qrisImage'
import { TactileCheckbox } from './TactileCheckbox'

interface SettingsViewProps {
  settings: StoreSettings
  onUpdateSettings: (partial: Partial<StoreSettings>) => Promise<void>
  storesList: StoreSummary[]
  activeStore: StoreSummary | null
  currentUserEmail?: string
  staffMembers: StaffMember[]
  onSwitchStore: (storeId: string) => void
  onCreateStore: (namaToko: string) => Promise<string>
  onRenameStore: (storeId: string, namaToko: string) => Promise<void>
  onDeleteBranchStore: (storeId: string) => Promise<void>
  onUpsertStaffMember: (params: {
    email: string
    displayName: string
    role: StoreRole
    permissions: StorePermissions
    active: boolean
    password?: string
  }) => Promise<void>
  onDeleteStaffMember: (emailLower: string) => Promise<void>
}

const PERMISSION_ITEMS: { key: keyof StorePermissions; label: string }[] = [
  { key: 'pos', label: 'Kasir (POS)' },
  { key: 'orders', label: 'Riwayat Pesanan' },
  { key: 'voidOrder', label: 'Void Transaksi' },
  { key: 'catalog', label: 'Menu & Stok' },
  { key: 'reports', label: 'Laporan Penjualan' },
  { key: 'settings', label: 'Pengaturan Toko' },
  { key: 'shiftDrawer', label: 'Laci Kas & Tutup Shift' },
]

export function SettingsView({
  settings,
  onUpdateSettings,
  storesList,
  activeStore,
  currentUserEmail,
  staffMembers,
  onSwitchStore,
  onCreateStore,
  onRenameStore,
  onDeleteBranchStore,
  onUpsertStaffMember,
  onDeleteStaffMember,
}: SettingsViewProps) {
  const [settingsForm, setSettingsForm] = useState<StoreSettings>(settings)
  const [tablesInput, setTablesInput] = useState(settings.tables.join(', '))
  const [savingSettings, setSavingSettings] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)
  const [settingsError, setSettingsError] = useState('')
  const [qrisUploadMsg, setQrisUploadMsg] = useState('')
  const qrisFileInputRef = useRef<HTMLInputElement>(null)

  // Multi-store management state
  const [newStoreName, setNewStoreName] = useState('')
  const [creatingStore, setCreatingStore] = useState(false)
  const [storeFeedback, setStoreFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)
  const [renamingStoreId, setRenamingStoreId] = useState<string | null>(null)
  const [renamingStoreName, setRenamingStoreName] = useState('')
  const [savingRename, setSavingRename] = useState(false)
  const [confirmDeleteStoreId, setConfirmDeleteStoreId] = useState<string | null>(null)
  const [deletingStore, setDeletingStore] = useState(false)

  // RBAC staff access state
  const [editingStaffEmail, setEditingStaffEmail] = useState<string | null>(null)
  const [staffName, setStaffName] = useState('')
  const [staffEmail, setStaffEmail] = useState('')
  const [staffPassword, setStaffPassword] = useState('')
  const [staffRole, setStaffRole] = useState<StoreRole>('karyawan')
  const [staffActive, setStaffActive] = useState(true)
  const [staffPerms, setStaffPerms] = useState<StorePermissions>({
    ...DEFAULT_EMPLOYEE_PERMISSIONS,
  })
  const [savingStaff, setSavingStaff] = useState(false)
  const [staffFeedback, setStaffFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)
  const [confirmDeleteStaffEmail, setConfirmDeleteStaffEmail] = useState<string | null>(
    null
  )
  const [deletingStaff, setDeletingStaff] = useState(false)

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = newStoreName.trim()
    if (!trimmed || creatingStore) return
    setCreatingStore(true)
    setStoreFeedback(null)
    try {
      await onCreateStore(trimmed)
      setNewStoreName('')
      setStoreFeedback({
        type: 'success',
        message: `Toko "${trimmed}" berhasil dibuat dan diaktifkan.`,
      })
    } catch (err) {
      setStoreFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat toko baru.',
      })
    } finally {
      setCreatingStore(false)
    }
  }

  const handleSaveRename = async (storeId: string) => {
    const trimmed = renamingStoreName.trim()
    if (!trimmed || savingRename) return
    setSavingRename(true)
    setStoreFeedback(null)
    try {
      await onRenameStore(storeId, trimmed)
      setRenamingStoreId(null)
      setRenamingStoreName('')
      setStoreFeedback({
        type: 'success',
        message: `Nama toko diperbarui menjadi "${trimmed}".`,
      })
    } catch (err) {
      setStoreFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengubah nama toko.',
      })
    } finally {
      setSavingRename(false)
    }
  }

  const handleConfirmDeleteStore = async (storeId: string) => {
    if (deletingStore) return
    setDeletingStore(true)
    setStoreFeedback(null)
    try {
      await onDeleteBranchStore(storeId)
      setConfirmDeleteStoreId(null)
      setStoreFeedback({
        type: 'success',
        message: 'Toko cabang berhasil dihapus.',
      })
    } catch (err) {
      setStoreFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menghapus toko cabang.',
      })
    } finally {
      setDeletingStore(false)
    }
  }

  const resetStaffForm = () => {
    setEditingStaffEmail(null)
    setStaffName('')
    setStaffEmail('')
    setStaffPassword('')
    setStaffRole('karyawan')
    setStaffActive(true)
    setStaffPerms({ ...DEFAULT_EMPLOYEE_PERMISSIONS })
  }

  const startEditStaff = (member: StaffMember) => {
    setEditingStaffEmail(member.email)
    setStaffName(member.displayName)
    setStaffEmail(member.email)
    setStaffPassword('')
    setStaffRole(member.role)
    setStaffActive(member.active)
    setStaffPerms({ ...member.permissions })
    setStaffFeedback(null)
  }

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingStaff) return
    const cleanEmail = staffEmail.trim().toLowerCase()
    const cleanName = staffName.trim()
    if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
      setStaffFeedback({
        type: 'error',
        message: 'Nama dan email anggota yang valid wajib diisi.',
      })
      return
    }
    if (
      staffPassword.trim().length > 0 &&
      (staffPassword.trim().length < 6 ||
        !/[A-Za-z]/.test(staffPassword) ||
        !/[0-9]/.test(staffPassword))
    ) {
      setStaffFeedback({
        type: 'error',
        message:
          'Kata sandi awal harus minimal 6 karakter serta mengandung huruf dan angka.',
      })
      return
    }

    setSavingStaff(true)
    setStaffFeedback(null)
    try {
      await onUpsertStaffMember({
        email: cleanEmail,
        displayName: cleanName,
        role: staffRole,
        permissions:
          staffRole === 'pemilik' ? { ...OWNER_PERMISSIONS } : { ...staffPerms },
        active: staffActive,
        password: editingStaffEmail ? undefined : staffPassword.trim() || undefined,
      })
      setStaffFeedback({
        type: 'success',
        message: editingStaffEmail
          ? `Hak akses ${cleanName} (${cleanEmail}) diperbarui.`
          : `${cleanName} (${cleanEmail}) berhasil ditambahkan sebagai ${
              staffRole === 'pemilik' ? 'Pemilik' : 'Karyawan'
            }.`,
      })
      resetStaffForm()
    } catch (err) {
      setStaffFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyimpan hak akses staf.',
      })
    } finally {
      setSavingStaff(false)
    }
  }

  const handleToggleStaffActive = async (member: StaffMember) => {
    setStaffFeedback(null)
    try {
      await onUpsertStaffMember({
        email: member.email,
        displayName: member.displayName,
        role: member.role,
        permissions: member.permissions,
        active: !member.active,
      })
      setStaffFeedback({
        type: 'success',
        message: `Akun ${member.displayName} ${!member.active ? 'diaktifkan' : 'dinonaktifkan'}.`,
      })
    } catch (err) {
      setStaffFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal mengubah status staf.',
      })
    }
  }

  const handleDeleteStaff = async (emailLower: string) => {
    if (deletingStaff) return
    setDeletingStaff(true)
    setStaffFeedback(null)
    try {
      await onDeleteStaffMember(emailLower)
      setConfirmDeleteStaffEmail(null)
      if (editingStaffEmail === emailLower) resetStaffForm()
      setStaffFeedback({
        type: 'success',
        message: `Akses untuk ${emailLower} telah dihapus.`,
      })
    } catch (err) {
      setStaffFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menghapus akses staf.',
      })
    } finally {
      setDeletingStaff(false)
    }
  }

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
              Kelola identitas toko, tarif pajak, biaya layanan, daftar meja, dan QRIS toko.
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
                  step="any"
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
                  step="any"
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

        {/* Card 2: Multi-Store Management (> 1 Toko dalam satu aplikasi) */}
        <section
          id="section-kelola-toko"
          className="rounded-[16px] border border-[#E8E8E4] bg-white p-5 sm:p-6 space-y-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-[10px] bg-[#111111] text-white flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-[16px] font-bold text-[#111111]">
                  Kelola Toko &amp; Cabang
                </h3>
                <p className="text-[12px] text-[#787872]">
                  Buat dan kelola lebih dari satu toko atau cabang dalam satu akun aplikasi.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#F5F5F3] border border-[#E4E4E0] text-[11.5px] font-bold text-[#3F3F46] tabular-nums">
              {storesList.length} Toko Terdaftar
            </span>
          </div>

          <form onSubmit={handleCreateBranch} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              value={newStoreName}
              onChange={(e) => setNewStoreName(e.target.value)}
              placeholder="Nama toko atau cabang baru (cth: Kopi Loka Kemang)"
              className="flex-1 px-3.5 py-2 rounded-[9px] border border-[#E4E4E0] bg-[#F7F7F5] text-[13px] focus:outline-none focus:bg-white focus:border-[#111111]"
            />
            <button
              type="submit"
              disabled={creatingStore || !newStoreName.trim()}
              className="px-4 py-2 rounded-[9px] bg-[#D94625] hover:bg-[#C23B1D] disabled:opacity-50 text-white text-[12.5px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
              {creatingStore ? 'Membuat...' : 'Tambah Toko'}
            </button>
          </form>

          {storeFeedback && (
            <div
              className={`p-3 rounded-[9px] border text-[12px] font-semibold flex items-center justify-between gap-2 ${
                storeFeedback.type === 'success'
                  ? 'bg-[#ECFDF3] border-[#A7F3D0] text-[#0F7B47]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
              }`}
            >
              <span>{storeFeedback.message}</span>
              <button
                type="button"
                onClick={() => setStoreFeedback(null)}
                className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            {storesList.map((store) => {
              const isActive = activeStore?.id === store.id
              const isRenaming = renamingStoreId === store.id
              const isConfirmingDelete = confirmDeleteStoreId === store.id
              const isPrimaryStore = store.id === store.ownerUid
              const isOwnerOfStore = store.role === 'pemilik' || store.isPrimaryOwner

              return (
                <div
                  key={store.id}
                  className={`p-3.5 rounded-[12px] border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    isActive
                      ? 'border-[#111111] bg-[#FAFAF8]'
                      : 'border-[#E8E8E4] bg-white'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    {isRenaming ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={renamingStoreName}
                          onChange={(e) => setRenamingStoreName(e.target.value)}
                          className="flex-1 min-w-[160px] px-3 py-1.5 rounded-[8px] border border-[#111111] bg-white text-[13px] font-semibold focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={savingRename || !renamingStoreName.trim()}
                          onClick={() => handleSaveRename(store.id)}
                          className="px-3 py-1.5 rounded-[8px] bg-[#0F7B47] text-white text-[12px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingStoreId(null)
                            setRenamingStoreName('')
                          }}
                          className="px-3 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white text-[12px] font-semibold text-[#52524E] cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13.5px] font-bold text-[#111111] truncate">
                          {store.namaToko}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isPrimaryStore
                              ? 'bg-[#EEF2FF] text-[#3730A3]'
                              : 'bg-[#F5F5F3] text-[#52524E]'
                          }`}
                        >
                          {isPrimaryStore ? 'Toko Utama' : 'Cabang'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isOwnerOfStore
                              ? 'bg-[#ECFDF3] text-[#0F7B47]'
                              : 'bg-[#FFF7ED] text-[#C2410C]'
                          }`}
                        >
                          {isOwnerOfStore ? 'Pemilik' : 'Karyawan'}
                        </span>
                        {isActive && (
                          <span className="px-2 py-0.5 rounded-full bg-[#111111] text-white text-[10px] font-bold">
                            Aktif Saat Ini
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {!isRenaming && (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onSwitchStore(store.id)}
                          className="px-3 py-1.5 rounded-[8px] bg-[#111111] hover:bg-[#27272A] text-white text-[12px] font-bold cursor-pointer"
                        >
                          Buka Toko
                        </button>
                      )}
                      {isOwnerOfStore && (
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingStoreId(store.id)
                            setRenamingStoreName(store.namaToko)
                            setConfirmDeleteStoreId(null)
                          }}
                          className="px-2.5 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12px] font-semibold text-[#3F3F46] flex items-center gap-1 cursor-pointer"
                          title="Ubah nama toko"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Ubah Nama
                        </button>
                      )}
                      {!isPrimaryStore && store.isPrimaryOwner && (
                        isConfirmingDelete ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingStore}
                              onClick={() => handleConfirmDeleteStore(store.id)}
                              className="px-2.5 py-1.5 rounded-[8px] bg-[#DC2626] text-white text-[11.5px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              {deletingStore ? 'Menghapus...' : 'Ya, Hapus'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteStoreId(null)}
                              className="px-2.5 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white text-[11.5px] font-semibold text-[#52524E] cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteStoreId(store.id)}
                            className="p-1.5 rounded-[8px] border border-[#E4E4E0] text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                            title="Hapus toko cabang"
                            aria-label="Hapus toko cabang"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        {/* Card 3: Role-Based Access Control (Pemilik & Karyawan) */}
        <section
          id="section-hak-akses"
          className="rounded-[16px] border border-[#E8E8E4] bg-white p-5 sm:p-6 space-y-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-[10px] bg-[#0F7B47] text-white flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-[16px] font-bold text-[#111111]">
                  Kelola Hak Akses (Pemilik &amp; Karyawan)
                </h3>
                <p className="text-[12px] text-[#787872]">
                  Atur anggota staf untuk toko <strong>{activeStore?.namaToko ?? settings.storeName}</strong> beserta batasan fitur per peran.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[#ECFDF3] text-[11.5px] font-bold text-[#0F7B47] tabular-nums">
              {staffMembers.length} Anggota
            </span>
          </div>

          <form
            onSubmit={handleSaveStaff}
            className="p-4 rounded-[12px] border border-[#E8E8E4] bg-[#FAFAF8] space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-bold text-[#111111]">
                <UserPlus className="w-4 h-4 text-[#0F7B47]" />
                <span>
                  {editingStaffEmail
                    ? `Edit Akses: ${editingStaffEmail}`
                    : 'Tambah Karyawan / Pemilik Baru'}
                </span>
              </div>
              {editingStaffEmail && (
                <button
                  type="button"
                  onClick={resetStaffForm}
                  className="text-[12px] font-semibold text-[#64645F] hover:text-[#111111] cursor-pointer"
                >
                  Batal Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11.5px] font-bold text-[#52524E] mb-1">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Nama kasir / rekan pemilik"
                  className="w-full px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-white text-[13px] focus:outline-none focus:border-[#111111]"
                />
              </div>

              <div>
                <label className="block text-[11.5px] font-bold text-[#52524E] mb-1">
                  Email Akun *
                </label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingStaffEmail)}
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="kasir@contoh.com"
                  className="w-full px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-white disabled:bg-[#EFECE8] disabled:text-[#64645F] text-[13px] focus:outline-none focus:border-[#111111]"
                />
              </div>

              <div>
                <label className="block text-[11.5px] font-bold text-[#52524E] mb-1">
                  Peran Akses
                </label>
                <div className="grid grid-cols-2 gap-1.5 bg-white p-1 rounded-[9px] border border-[#E4E4E0]">
                  <button
                    type="button"
                    onClick={() => {
                      setStaffRole('karyawan')
                      if (!editingStaffEmail) {
                        setStaffPerms({ ...DEFAULT_EMPLOYEE_PERMISSIONS })
                      }
                    }}
                    className={`py-1.5 rounded-[7px] text-[12px] font-bold cursor-pointer transition-colors ${
                      staffRole === 'karyawan'
                        ? 'bg-[#FFF7ED] text-[#C2410C] border border-[#FDBA74]'
                        : 'text-[#64645F] hover:text-[#111111]'
                    }`}
                  >
                    Karyawan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStaffRole('pemilik')
                      setStaffPerms({ ...OWNER_PERMISSIONS })
                    }}
                    className={`py-1.5 rounded-[7px] text-[12px] font-bold cursor-pointer transition-colors ${
                      staffRole === 'pemilik'
                        ? 'bg-[#EEF2FF] text-[#3730A3] border border-[#C7D2FE]'
                        : 'text-[#64645F] hover:text-[#111111]'
                    }`}
                  >
                    Pemilik
                  </button>
                </div>
              </div>
            </div>

            {!editingStaffEmail && (
              <div>
                <label className="block text-[11.5px] font-bold text-[#52524E] mb-1">
                  Kata Sandi Login Awal (Opsional — isi jika ingin sekalian buatkan akun baru)
                </label>
                <input
                  type="password"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  placeholder="Kosongkan jika email sudah terdaftar di LOKA POS"
                  className="w-full px-3 py-2 rounded-[9px] border border-[#E4E4E0] bg-white text-[13px] focus:outline-none focus:border-[#111111]"
                />
              </div>
            )}

            <div className="pt-1 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-bold text-[#3F3F46]">
                  Izin Fitur yang Diberikan:
                </span>
                <TactileCheckbox
                  checked={staffActive}
                  onChange={(checked) => setStaffActive(checked)}
                  label="Status Akun Aktif"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {PERMISSION_ITEMS.map((item) => {
                  const checked =
                    staffRole === 'pemilik' ? true : Boolean(staffPerms[item.key])
                  return (
                    <div
                      key={item.key}
                      className={`px-3 py-2 rounded-[9px] border bg-white ${
                        staffRole === 'pemilik' ? 'opacity-70' : ''
                      } border-[#E8E8E4]`}
                    >
                      <TactileCheckbox
                        checked={checked}
                        disabled={staffRole === 'pemilik'}
                        onChange={(val) =>
                          setStaffPerms((prev) => ({ ...prev, [item.key]: val }))
                        }
                        label={item.label}
                      />
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingStaff}
                className="px-4 py-2 rounded-[9px] bg-[#0F7B47] hover:bg-[#0B6339] disabled:opacity-50 text-white text-[12.5px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Check className="w-4 h-4" />
                {savingStaff
                  ? 'Menyimpan...'
                  : editingStaffEmail
                  ? 'Simpan Perubahan Akses'
                  : 'Simpan Anggota'}
              </button>
            </div>
          </form>

          {staffFeedback && (
            <div
              className={`p-3 rounded-[9px] border text-[12px] font-semibold flex items-center justify-between gap-2 ${
                staffFeedback.type === 'success'
                  ? 'bg-[#ECFDF3] border-[#A7F3D0] text-[#0F7B47]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
              }`}
            >
              <span>{staffFeedback.message}</span>
              <button
                type="button"
                onClick={() => setStaffFeedback(null)}
                className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {staffMembers.length === 0 ? (
            <div className="p-6 rounded-[12px] border border-dashed border-[#D8D8D4] text-center text-[12.5px] text-[#787872]">
              Belum ada anggota tim tambahan pada toko ini. Tambahkan karyawan atau pemilik bersama menggunakan formulir di atas.
            </div>
          ) : (
            <div className="space-y-2.5">
              {staffMembers.map((member) => {
                const isSelf =
                  currentUserEmail &&
                  member.email.toLowerCase() === currentUserEmail.toLowerCase()
                const isConfirmDelete = confirmDeleteStaffEmail === member.email
                const enabledLabels =
                  member.role === 'pemilik'
                    ? ['Semua Fitur (Akses Penuh)']
                    : PERMISSION_ITEMS.filter((p) => member.permissions[p.key]).map(
                        (p) => p.label
                      )

                return (
                  <div
                    key={member.email}
                    className={`p-3.5 rounded-[12px] border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      member.active
                        ? 'border-[#E8E8E4] bg-white'
                        : 'border-[#FECACA] bg-[#FEF2F2]/40'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13.5px] font-bold text-[#111111]">
                          {member.displayName}
                        </span>
                        <span className="text-[12px] text-[#64645F]">{member.email}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            member.role === 'pemilik'
                              ? 'bg-[#EEF2FF] text-[#3730A3]'
                              : 'bg-[#FFF7ED] text-[#C2410C]'
                          }`}
                        >
                          {member.role === 'pemilik' ? 'Pemilik' : 'Karyawan'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            member.active
                              ? 'bg-[#ECFDF3] text-[#0F7B47]'
                              : 'bg-[#FEF2F2] text-[#DC2626]'
                          }`}
                        >
                          {member.active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {enabledLabels.length > 0 ? (
                          enabledLabels.map((lbl) => (
                            <span
                              key={lbl}
                              className="px-2 py-0.5 rounded-md bg-[#F5F5F3] text-[10.5px] font-medium text-[#52524E]"
                            >
                              {lbl}
                            </span>
                          ))
                        ) : (
                          <span className="text-[11px] text-[#DC2626]">
                            Tidak ada modul aktif
                          </span>
                        )}
                      </div>
                    </div>

                    {!isSelf && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditStaff(member)}
                          className="px-2.5 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12px] font-semibold text-[#3F3F46] cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStaffActive(member)}
                          className="px-2.5 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white hover:border-[#111111] text-[12px] font-semibold text-[#3F3F46] cursor-pointer"
                        >
                          {member.active ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        {isConfirmDelete ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingStaff}
                              onClick={() => handleDeleteStaff(member.email)}
                              className="px-2.5 py-1.5 rounded-[8px] bg-[#DC2626] text-white text-[11.5px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              Ya, Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteStaffEmail(null)}
                              className="px-2 py-1.5 rounded-[8px] border border-[#E4E4E0] bg-white text-[11.5px] font-semibold text-[#52524E] cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteStaffEmail(member.email)}
                            className="p-1.5 rounded-[8px] border border-[#E4E4E0] text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                            title="Hapus anggota"
                            aria-label="Hapus anggota"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
