import type { Category, ModifierGroup, Product, StoreSettings } from '../types'

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: 'Loka POS',
  tagline: '',
  address: '',
  phone: '',
  receiptFooter: 'Terima kasih atas kunjungan Anda.',
  cashierName: '',
  taxEnabled: true,
  taxRate: 10,
  serviceChargeEnabled: false,
  serviceChargeRate: 5,
  tables: [
    'Bar',
    'Meja 01',
    'Meja 02',
    'Meja 03',
    'Meja 04',
    'Meja 05',
    'Meja 06',
    'Meja 07',
    'Meja 08',
  ],
}

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-coffee', name: 'Kopi & Espresso', accent: '#7C2D12', sortOrder: 1 },
  { id: 'cat-noncoffee', name: 'Non-Kopi & Teh', accent: '#0F7B47', sortOrder: 2 },
  { id: 'cat-food', name: 'Makanan', accent: '#D97706', sortOrder: 3 },
  { id: 'cat-pastry', name: 'Pastry & Camilan', accent: '#3F3F46', sortOrder: 4 },
]

export const DEFAULT_MODIFIER_GROUPS: ModifierGroup[] = [
  {
    id: 'mg-temp',
    name: 'Suhu Sajian',
    required: true,
    multiSelect: false,
    options: [
      { id: 'opt-iced', label: 'Iced', priceDelta: 0 },
      { id: 'opt-hot', label: 'Hot', priceDelta: 0 },
    ],
  },
  {
    id: 'mg-sugar',
    name: 'Tingkat Gula',
    required: false,
    multiSelect: false,
    options: [
      { id: 'opt-normal', label: 'Normal Sugar', priceDelta: 0 },
      { id: 'opt-less', label: 'Less Sugar', priceDelta: 0 },
      { id: 'opt-no', label: 'No Sugar', priceDelta: 0 },
    ],
  },
  {
    id: 'mg-addon',
    name: 'Ekstra & Susu',
    required: false,
    multiSelect: true,
    options: [
      { id: 'opt-oat', label: 'Oat Milk', priceDelta: 8000 },
      { id: 'opt-shot', label: 'Extra Espresso Shot', priceDelta: 6000 },
      { id: 'opt-caramel', label: 'Caramel Drizzle', priceDelta: 5000 },
    ],
  },
  {
    id: 'mg-spice',
    name: 'Level Pedas',
    required: false,
    multiSelect: false,
    options: [
      { id: 'opt-mild', label: 'Tidak Pedas', priceDelta: 0 },
      { id: 'opt-med', label: 'Sedang', priceDelta: 0 },
      { id: 'opt-hot-sp', label: 'Pedas', priceDelta: 0 },
    ],
  },
]

// No dummy transactions, no dummy shifts, and no dummy products inserted automatically.
export const EMPTY_PRODUCTS: Product[] = []
