import { useEffect, useState } from 'react'
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Download,
  LogOut,
  PauseCircle,
  ReceiptText,
  Wallet,
  WifiOff,
} from 'lucide-react'
import type { ActiveTab } from '../types'

interface TopBarProps {
  activeTab: ActiveTab
  onSelectTab: (tab: ActiveTab) => void
  storeName: string
  ownerName?: string
  userLabel?: string
  isOnline: boolean
  canInstall: boolean
  onInstallApp: () => void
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
]

export function TopBar({
  activeTab,
  onSelectTab,
  storeName,
  ownerName,
  userLabel,
  isOnline,
  canInstall,
  onInstallApp,
  activeOrdersCount,
  heldOrdersCount,
  onOpenHeldOrders,
  onOpenShiftModal,
  onSignOut,
}: TopBarProps) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(timer)
  }, [])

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
    <header className="no-print h-[60px] bg-white border-b border-[#E8E8E4] px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 select-none">
      {/* Left: Brand Identity */}
      <div className="flex items-center gap-3 min-w-0">
        <img
          src="/images/loka-logo.jpg"
          alt={storeName}
          className="w-9 h-9 rounded-[10px] object-cover border border-[#E8E8E4] bg-white shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
        />
        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-2">
            <h1 className="font-bold text-[14.5px] tracking-[-0.015em] text-[#111111] truncate">
              {storeName}
            </h1>
            {isOnline ? (
              <span className="hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#ECFDF3] text-[#0F7B47]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0F7B47]" />
                Aktif
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#FEF3C7] text-[#92400E]">
                <WifiOff className="w-3 h-3" />
                Offline
              </span>
            )}
          </div>
          {ownerName && (
            <p className="text-[11px] font-medium text-[#64645F] truncate mt-0.5">
              Pemilik: <span className="font-semibold text-[#3F3F46]">{ownerName}</span>
            </p>
          )}
        </div>
      </div>

      {/* Center: Floating Pill Navigation */}
      <nav className="flex items-center gap-1 bg-[#F1F1EE] p-1 rounded-[11px]">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const isActive = activeTab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-[8px] text-[13px] font-semibold transition-all cursor-pointer ${
                isActive
                  ? 'bg-white text-[#111111] shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                  : 'text-[#64645F] hover:text-[#111111]'
              }`}
            >
              <Icon className="w-4 h-4 stroke-[1.9]" />
              <span className="hidden sm:inline">{item.label}</span>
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
      <div className="flex items-center gap-2 shrink-0">
        {canInstall && (
          <button
            type="button"
            onClick={onInstallApp}
            title="Pasang Loka POS sebagai aplikasi"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] bg-[#111111] hover:bg-[#27272A] text-white text-[12px] font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Install App</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenHeldOrders}
          title="Pesanan yang ditahan"
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] border text-[12.5px] font-semibold transition-colors cursor-pointer ${
            heldOrdersCount > 0
              ? 'bg-[#FFF7ED] border-[#FDBA74] text-[#C2410C] hover:bg-[#FFEDD5]'
              : 'bg-white border-[#E4E4E0] text-[#52524E] hover:border-[#C8C8C0] hover:text-[#111111]'
          }`}
        >
          <PauseCircle className="w-4 h-4 stroke-[1.8]" />
          <span className="hidden lg:inline">Ditahan</span>
          <span className="tabular-nums font-bold">{heldOrdersCount}</span>
        </button>

        <button
          type="button"
          onClick={onOpenShiftModal}
          title="Laci Kas & Ringkasan Shift"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] border border-[#E4E4E0] bg-white text-[#111111] hover:border-[#C8C8C0] hover:bg-[#FAFAF8] text-[12.5px] font-semibold transition-colors cursor-pointer"
        >
          <Wallet className="w-4 h-4 stroke-[1.8] text-[#64645F]" />
          <span className="hidden md:inline">Laci Kas</span>
        </button>

        <div className="hidden xl:flex flex-col items-end pl-3 ml-1 border-l border-[#E8E8E4] leading-tight">
          <span className="text-[13px] font-bold text-[#111111] tabular-nums">
            {formattedClock}
          </span>
          <span className="text-[10.5px] text-[#8A8A84]">
            {userLabel ? `${formattedDate} · ${userLabel}` : formattedDate}
          </span>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          title={userLabel ? `Keluar (${userLabel})` : 'Keluar akun'}
          className="p-2 rounded-[9px] border border-[#E4E4E0] bg-white text-[#64645F] hover:text-[#DC2626] hover:border-[#FECACA] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 stroke-[1.8]" />
        </button>
      </div>
    </header>
  )
}
