import type { StoreSettings } from '../types'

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
