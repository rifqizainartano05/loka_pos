import { useEffect, useRef, useState } from 'react'
import {
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ClipboardList,
  LogOut,
  Mail,
  PauseCircle,
  ReceiptText,
  Settings,
  Shield,
  Store,
  User,
  Wallet,
  WifiOff,
} from 'lucide-react'
import type {
  ActiveTab,
  StorePermissions,
  StoreRole,
  StoreSummary,
} from '../types'

interface TopBarProps {
  activeTab: ActiveTab
  onSelectTab: (tab: ActiveTab) => void
  storeName: string
  ownerName?: string
  userLabel?: string
  currentRole: StoreRole
  permissions: StorePermissions
  storesList: StoreSummary[]
  activeStore: StoreSummary | null
  onSwitchStore: (storeId: string) => void
  onManageStores?: () => void
  isOnline: boolean
  activeOrdersCount: number
  heldOrdersCount: number
  onOpenHeldOrders: () => void
  onOpenShiftModal: () => void
  onSignOut: () => void
}

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof ReceiptText }[] = [
  { id: 'pos', label: 'Kasir', icon: ReceiptText },
  { id: 'orders', label: 'Pesanan', icon: ClipboardList },
  { id: 'catalog', label: 'Menu & Stok', icon: BookOpen },
  { id: 'reports', label: 'Laporan', icon: BarChart3 },
  { id: 'settings', label: 'Pengaturan', icon: Settings },
]

const MOBILE_GRID_COLS = [
  'grid-cols-1',
  'grid-cols-1',
  'grid-cols-2',
  'grid-cols-3',
  'grid-cols-4',
  'grid-cols-5',
]

export function TopBar({
  activeTab,
  onSelectTab,
  storeName,
  ownerName,
  userLabel,
  currentRole,
  permissions,
  storesList,
  activeStore,
  onSwitchStore,
  onManageStores,
  isOnline,
  activeOrdersCount,
  heldOrdersCount,
  onOpenHeldOrders,
  onOpenShiftModal,
  onSignOut,
}: TopBarProps) {
  const [now, setNow] = useState(() => new Date())
  const [profileOpen, setProfileOpen] = useState(false)
  const [storeMenuOpen, setStoreMenuOpen] = useState(false)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const storeMenuRef = useRef<HTMLDivElement>(null)

  const visibleNavItems = NAV_ITEMS.filter((item) => permissions[item.id])
  const mobileGridClass = MOBILE_GRID_COLS[visibleNavItems.length] ?? 'grid-cols-5'

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!profileOpen && !storeMenuOpen) return
    const handlePointerDown = (e: PointerEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileOpen(false)
      }
      if (storeMenuRef.current && !storeMenuRef.current.contains(e.target as Node)) {
        setStoreMenuOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileOpen(false)
        setStoreMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [profileOpen, storeMenuOpen])

  const formattedClock = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

  const formattedDate = now.toLocaleDateString('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  })

  return (
    <header className="no-print bg-white border-b border-[#E8E8E4] shrink-0 select-none">
      <div className="h-[54px] md:h-[60px] px-3 sm:px-5 md:px-6 flex items-center justify-between gap-2 md:gap-4">
        {/* Left: Brand Identity + Store Switcher */}
        <div className="relative flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 md:flex-initial" ref={storeMenuRef}>
          <img
            src="/images/loka-logo.jpg"
            alt={storeName}
            className="w-8 h-8 md:w-9 md:h-9 rounded-[10px] object-cover border border-[#E8E8E4] bg-white shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
          />
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5 min-w-0">
              {storesList.length > 1 || permissions.settings ? (
                <button
                  type="button"
                  onClick={() => setStoreMenuOpen((v) => !v)}
                  title="Pilih atau kelola toko"
                  aria-haspopup="menu"
                  aria-expanded={storeMenuOpen}
                  className="inline-flex items-center gap-1 max-w-full rounded-[7px] hover:bg-[#F5F5F3] px-1 -mx-1 py-0.5 transition-colors cursor-pointer min-w-0 text-left"
                >
                  <h1 className="font-bold text-[13.5px] sm:text-[14.5px] tracking-[-0.015em] text-[#111111] truncate">
                    {storeName}
                  </h1>
                  <ChevronDown className="w-3.5 h-3.5 text-[#64645F] shrink-0" />
                </button>
              ) : (
                <h1 className="font-bold text-[13.5px] sm:text-[14.5px] tracking-[-0.015em] text-[#111111] truncate">
                  {storeName}
                </h1>
              )}
              <span
                className={`hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                  currentRole === 'pemilik'
                    ? 'bg-[#EEF2FF] text-[#3730A3]'
                    : 'bg-[#FFF7ED] text-[#C2410C]'
                }`}
              >
                {currentRole === 'pemilik' ? 'Pemilik' : 'Karyawan'}
              </span>
              {isOnline ? (
                <span className="hidden xl:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#ECFDF3] text-[#0F7B47] shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0F7B47]" />
                  Aktif
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[10.5px] font-semibold bg-[#FEF3C7] text-[#92400E] shrink-0">
                  <WifiOff className="w-3 h-3" />
                  Offline
                </span>
              )}
            </div>
            {ownerName && (
              <p className="text-[10.5px] sm:text-[11px] font-medium text-[#64645F] truncate mt-0.5">
                {currentRole === 'pemilik' ? 'Pemilik' : 'Kasir / Staf'}:{' '}
                <span className="font-semibold text-[#3F3F46]">{ownerName}</span>
              </p>
            )}
          </div>

          {storeMenuOpen && (
            <div
              role="menu"
              className="absolute left-0 top-full mt-2 w-[min(17.5rem,calc(100vw-1.5rem))] rounded-[13px] border border-[#E4E4E0] bg-white shadow-[0_14px_34px_rgba(0,0,0,0.12)] overflow-hidden z-50"
            >
              <div className="px-3.5 py-2.5 bg-[#FAFAF8] border-b border-[#EFECE8] flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#787872]">
                  <Store className="w-3.5 h-3.5 text-[#64645F]" />
                  <span>Daftar Toko ({storesList.length})</span>
                </div>
              </div>
              <div className="p-1.5 max-h-60 overflow-y-auto space-y-0.5">
                {storesList.map((s) => {
                  const isSelected = activeStore?.id === s.id
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setStoreMenuOpen(false)
                        onSwitchStore(s.id)
                      }}
                      className={`w-full px-3 py-2 rounded-[9px] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#111111] text-white'
                          : 'text-[#111111] hover:bg-[#F5F5F3]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-bold truncate">{s.namaToko}</div>
                        <div
                          className={`text-[10.5px] ${
                            isSelected ? 'text-white/75' : 'text-[#787872]'
                          }`}
                        >
                          {s.role === 'pemilik' ? 'Pemilik' : 'Karyawan'}
                          {s.id === s.ownerUid ? ' · Utama' : ' · Cabang'}
                        </div>
                      </div>
                      {isSelected && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  )
                })}
              </div>
              {permissions.settings && onManageStores && (
                <div className="p-1.5 border-t border-[#EFECE8] bg-[#FAFAF8]">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setStoreMenuOpen(false)
                      onManageStores()
                    }}
                    className="w-full px-3 py-2 rounded-[8px] flex items-center gap-2 text-[12px] font-bold text-[#D94625] hover:bg-[#FFF3EE] transition-colors cursor-pointer text-left"
                  >
                    <Store className="w-3.5 h-3.5 shrink-0" />
                    <span>Kelola Toko &amp; Hak Akses</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Center: Floating Pill Navigation (Tablet/Desktop) */}
        <nav className="hidden md:flex items-center gap-1 bg-[#F1F1EE] p-1 rounded-[11px] shrink-0">
          {visibleNavItems.map((item) => {
            const Icon = item.icon
            const isActive = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative flex items-center gap-1.5 px-2 lg:px-3.5 py-1.5 rounded-[8px] text-[12px] lg:text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-white text-[#111111] shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                    : 'text-[#64645F] hover:text-[#111111]'
                }`}
              >
                <Icon className="w-4 h-4 stroke-[1.9] shrink-0" />
                {item.id === 'catalog' ? (
                  <>
                    <span className="hidden md:inline lg:hidden">Menu</span>
                    <span className="hidden lg:inline">{item.label}</span>
                  </>
                ) : (
                  <span>{item.label}</span>
                )}
                {item.id === 'orders' && activeOrdersCount > 0 && (
                  <span
                    className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10.5px] tabular-nums font-bold ${
                      isActive
                        ? 'bg-[#D94625] text-white'
                        : 'bg-[#D94625]/15 text-[#D94625]'
                    }`}
                  >
                    {activeOrdersCount}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        {/* Right: Actions & Clock */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {permissions.pos && (
            <button
              type="button"
              onClick={onOpenHeldOrders}
              title="Pesanan yang ditahan"
              aria-label="Pesanan ditahan"
              className={`flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-[9px] border text-[12px] sm:text-[12.5px] font-semibold transition-colors cursor-pointer ${
                heldOrdersCount > 0
                  ? 'bg-[#FFF7ED] border-[#FDBA74] text-[#C2410C] hover:bg-[#FFEDD5]'
                  : 'bg-white border-[#E4E4E0] text-[#52524E] hover:border-[#C8C8C0] hover:text-[#111111]'
              }`}
            >
              <PauseCircle className="w-4 h-4 stroke-[1.8]" />
              <span className="hidden lg:inline">Ditahan</span>
              <span className="tabular-nums font-bold">{heldOrdersCount}</span>
            </button>
          )}

          {permissions.shiftDrawer && (
            <button
              type="button"
              onClick={onOpenShiftModal}
              title="Laci Kas & Ringkasan Shift"
              aria-label="Laci Kas"
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-[9px] border border-[#E4E4E0] bg-white text-[#111111] hover:border-[#C8C8C0] hover:bg-[#FAFAF8] text-[12.5px] font-semibold transition-colors cursor-pointer"
            >
              <Wallet className="w-4 h-4 stroke-[1.8] text-[#64645F]" />
              <span className="hidden lg:inline">Laci Kas</span>
            </button>
          )}

          <div className="hidden xl:flex flex-col items-end pl-3 ml-1 border-l border-[#E8E8E4] leading-tight">
            <span className="text-[13px] font-bold text-[#111111] tabular-nums">
              {formattedClock}
            </span>
            <span className="text-[10.5px] text-[#8A8A84]">
              {formattedDate}
            </span>
          </div>

          <div className="relative" ref={profileMenuRef}>
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              title="Profil akun"
              aria-label="Menu profil"
              aria-haspopup="menu"
              aria-expanded={profileOpen}
              className={`p-2 rounded-[9px] border transition-colors cursor-pointer ${
                profileOpen
                  ? 'border-[#111111] bg-[#111111] text-white'
                  : 'border-[#E4E4E0] bg-white text-[#64645F] hover:text-[#111111] hover:border-[#C8C8C0] hover:bg-[#FAFAF8]'
              }`}
            >
              <User className="w-4 h-4 stroke-[1.9]" />
            </button>

            {profileOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-[min(16rem,calc(100vw-1.5rem))] rounded-[12px] border border-[#E4E4E0] bg-white shadow-[0_12px_32px_rgba(0,0,0,0.1)] overflow-hidden z-50"
              >
                <div className="px-3.5 py-3 bg-[#FAFAF8] border-b border-[#EFECE8]">
                  <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#8A8A84]">
                    <Mail className="w-3.5 h-3.5 text-[#64645F]" />
                    <span>
                      {userLabel?.startsWith('+') ? 'Nomor HP' : 'Email'}
                    </span>
                  </div>
                  <p className="mt-1 text-[12.5px] font-semibold text-[#111111] truncate">
                    {userLabel ?? 'Akun terhubung'}
                  </p>
                  <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white border border-[#E4E4E0] text-[#52524E]">
                    <Shield className="w-3 h-3 text-[#64645F]" />
                    <span>{currentRole === 'pemilik' ? 'Pemilik' : 'Karyawan'}</span>
                  </div>
                </div>
                <div className="p-1.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false)
                      onSignOut()
                    }}
                    className="w-full px-3 py-2 rounded-[8px] flex items-center gap-2 text-[12.5px] font-semibold text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer text-left"
                  >
                    <LogOut className="w-4 h-4 stroke-[1.8]" />
                    <span>Keluar</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Navigation Bar (< md) */}
      <nav
        aria-label="Navigasi utama"
        className={`md:hidden border-t border-[#F0F0EC] px-1.5 py-1.5 bg-[#FAFAF8] grid ${mobileGridClass} gap-1`}
      >
        {visibleNavItems.map((item) => {
          const Icon = item.icon
          const isActive = activeTab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 py-1.5 px-0.5 sm:px-1.5 rounded-[8px] text-[10px] sm:text-[11.5px] font-semibold transition-all cursor-pointer min-w-0 ${
                isActive
                  ? 'bg-white text-[#111111] shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                  : 'text-[#64645F] hover:text-[#111111]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 stroke-[1.9] shrink-0" />
              <span className="truncate max-w-full">
                {item.id === 'catalog' ? 'Menu' : item.label}
              </span>
              {item.id === 'orders' && activeOrdersCount > 0 && (
                <span
                  className={`sm:static absolute top-0.5 right-1 px-1 rounded-full text-[9px] sm:text-[9.5px] tabular-nums font-bold shrink-0 ${
                    isActive
                      ? 'bg-[#D94625] text-white'
                      : 'bg-[#D94625]/15 text-[#D94625]'
                  }`}
                >
                  {activeOrdersCount}
                </span>
              )}
            </button>
          )
        })}
      </nav>
    </header>
  )
}
