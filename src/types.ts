export type OrderType = 'dine_in' | 'takeaway' | 'delivery'

export type PaymentMethod = 'cash' | 'qris' | 'card' | 'split'

export type KitchenStatus = 'preparing' | 'ready' | 'completed'

export type TransactionStatus = 'paid' | 'void'

export interface ModifierOption {
  id: string
  label: string
  priceDelta: number
}

export interface ModifierGroup {
  id: string
  name: string
  required: boolean
  multiSelect: boolean
  options: ModifierOption[]
}

export interface Category {
  id: string
  name: string
  accent: string
  sortOrder: number
}

export interface Product {
  id: string
  sku: string
  name: string
  categoryId: string
  price: number
  cost: number
  available: boolean
  trackStock: boolean
  stock: number
  lowStockThreshold: number
  accentColor: string
  modifierGroupIds: string[]
  description?: string
  imageUrl?: string
}

export interface SelectedModifier {
  groupId: string
  groupName: string
  optionId: string
  optionLabel: string
  priceDelta: number
}

export interface CartItem {
  cartItemId: string
  productId: string
  sku: string
  name: string
  basePrice: number
  cost: number
  unitPrice: number
  quantity: number
  modifiers: SelectedModifier[]
  note: string
}

export interface DiscountConfig {
  type: 'percent' | 'fixed'
  value: number
  label: string
}

export interface HeldOrder {
  id: string
  label: string
  orderType: OrderType
  tableNumber: string
  customerName: string
  items: CartItem[]
  discount: DiscountConfig | null
  heldAt: string
}

export interface PaymentBreakdown {
  method: PaymentMethod
  cashTendered?: number
  changeAmount?: number
  cashPart?: number
  nonCashPart?: number
  nonCashMethod?: 'qris' | 'card'
  referenceCode?: string
}

export interface Transaction {
  id: string
  invoiceNumber: string
  createdAt: string
  orderType: OrderType
  tableNumber: string
  customerName: string
  cashierName: string
  shiftId: string
  items: CartItem[]
  subtotal: number
  discountAmount: number
  discountLabel?: string
  serviceChargeRate: number
  serviceChargeAmount: number
  taxRate: number
  taxAmount: number
  total: number
  payment: PaymentBreakdown
  kitchenStatus: KitchenStatus
  status: TransactionStatus
  voidReason?: string
  voidedAt?: string
}

export interface CashMovement {
  id: string
  type: 'in' | 'out'
  amount: number
  reason: string
  createdAt: string
  cashierName: string
}

export interface ShiftSession {
  id: string
  openedAt: string
  closedAt?: string
  cashierName: string
  openingCash: number
  closingCashActual?: number
  movements: CashMovement[]
  status: 'open' | 'closed'
}

export interface StoreSettings {
  storeName: string
  tagline: string
  address: string
  phone: string
  receiptFooter: string
  cashierName: string
  taxEnabled: boolean
  taxRate: number
  serviceChargeEnabled: boolean
  serviceChargeRate: number
  tables: string[]
  qrisPayload?: string
  qrisImageFallback?: string
}

export interface FinancialReportTopItem {
  name: string
  qty: number
  revenue: number
}

export interface FinancialReportInvoice {
  invoiceNumber: string
  createdAt: string
  paymentMethod: PaymentMethod
  total: number
  status: TransactionStatus
}

export interface FinancialReport {
  id: string
  reportNumber: string
  openedAt: string
  closedAt: string
  cashierName: string
  namaToko: string
  totalTransactions: number
  paidCount: number
  voidCount: number
  totalItemsSold: number
  subtotal: number
  totalDiscount: number
  totalServiceCharge: number
  totalTax: number
  totalRevenue: number
  totalCost: number
  grossProfit: number
  cashSales: number
  qrisSales: number
  cardSales: number
  splitSales: number
  openingCash: number
  cashIn: number
  cashOut: number
  expectedDrawerCash: number
  actualDrawerCash: number
  topItems: FinancialReportTopItem[]
  invoices: FinancialReportInvoice[]
}

export interface PosDatabase {
  settings: StoreSettings
  categories: Category[]
  modifierGroups: ModifierGroup[]
  products: Product[]
  transactions: Transaction[]
  financialReports: FinancialReport[]
  heldOrders: HeldOrder[]
  activeShift: ShiftSession
  pastShifts: ShiftSession[]
}

export type ActiveTab = 'pos' | 'orders' | 'catalog' | 'reports' | 'settings'

export type StoreRole = 'pemilik' | 'karyawan'

export type StorePermissionKey =
  | 'pos'
  | 'orders'
  | 'voidOrder'
  | 'catalog'
  | 'reports'
  | 'settings'
  | 'shiftDrawer'

export type StorePermissions = Record<StorePermissionKey, boolean>

export interface StaffMember {
  id: string
  storeId: string
  ownerUid: string
  email: string
  displayName: string
  role: StoreRole
  permissions: StorePermissions
  active: boolean
  createdAt?: string
  updatedAt?: string
}

export interface StoreSummary {
  id: string
  namaToko: string
  email: string
  ownerUid: string
  role: StoreRole
  permissions: StorePermissions
  isPrimaryOwner: boolean
  active: boolean
}
