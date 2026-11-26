export interface QrisTlvField {
  tag: string
  value: string
}

export interface ParsedQrisInfo {
  valid: boolean
  crcValid: boolean
  isDynamic: boolean
  merchantName: string
  merchantCity: string
  nmid: string
  amount?: number
  raw: string
  error?: string
}

/**
 * ISO/IEC 13239 CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) per EMVCo QRIS spec.
 */
export function computeEmvCrc16(payloadWith6304: string): string {
  let crc = 0xffff
  for (let i = 0; i < payloadWith6304.length; i++) {
    crc ^= payloadWith6304.charCodeAt(i) << 8
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff
      } else {
        crc = (crc << 1) & 0xffff
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export function parseEmvTlv(raw: string): QrisTlvField[] | null {
  const trimmed = raw.trim()
  if (trimmed.length < 12) return null

  const fields: QrisTlvField[] = []
  let idx = 0
  while (idx < trimmed.length) {
    if (idx + 4 > trimmed.length) return null
    const tag = trimmed.slice(idx, idx + 2)
    const lenStr = trimmed.slice(idx + 2, idx + 4)
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) return null
    const len = Number(lenStr)
    if (idx + 4 + len > trimmed.length) return null
    const value = trimmed.slice(idx + 4, idx + 4 + len)
    fields.push({ tag, value })
    idx += 4 + len
  }
  return fields
}

function serializeTlv(fields: QrisTlvField[]): string {
  return fields
    .map((f) => `${f.tag}${String(f.value.length).padStart(2, '0')}${f.value}`)
    .join('')
}

function extractNmid(fields: QrisTlvField[]): string {
  // Tag 51 (ID QRIS Domestic) or 26..45 merchant account info often holds NMID in subtag 02
  const candidateTags = ['51', '26', '27', '28', '29', '30', '31', '32', '33', '34', '35']
  for (const tag of candidateTags) {
    const f = fields.find((x) => x.tag === tag)
    if (!f) continue
    const sub = parseEmvTlv(f.value)
    if (!sub) continue
    const sub02 = sub.find((s) => s.tag === '02')
    if (sub02 && sub02.value) return sub02.value
  }
  return ''
}

export function inspectQrisPayload(raw: string): ParsedQrisInfo {
  const trimmed = raw.trim()
  const fields = parseEmvTlv(trimmed)
  if (!fields) {
    return {
      valid: false,
      crcValid: false,
      isDynamic: false,
      merchantName: '',
      merchantCity: '',
      nmid: '',
      raw: trimmed,
      error: 'Format TLV EMVCo QRIS tidak valid.',
    }
  }

  const f00 = fields.find((f) => f.tag === '00')
  const f01 = fields.find((f) => f.tag === '01')
  const f54 = fields.find((f) => f.tag === '54')
  const f58 = fields.find((f) => f.tag === '58')
  const f59 = fields.find((f) => f.tag === '59')
  const f60 = fields.find((f) => f.tag === '60')
  const f63 = fields.find((f) => f.tag === '63')

  if (!f00 || f00.value !== '01') {
    return {
      valid: false,
      crcValid: false,
      isDynamic: false,
      merchantName: '',
      merchantCity: '',
      nmid: '',
      raw: trimmed,
      error: 'Tag 00 bukan Payload Format Indicator 01.',
    }
  }

  let crcValid = false
  if (f63 && f63.value.length === 4 && trimmed.endsWith(`6304${f63.value}`)) {
    const bodyWithoutCrcVal = trimmed.slice(0, trimmed.length - 4)
    crcValid = computeEmvCrc16(bodyWithoutCrcVal) === f63.value.toUpperCase()
  }

  if (f58 && f58.value !== 'ID') {
    return {
      valid: false,
      crcValid,
      isDynamic: f01?.value === '12',
      merchantName: f59?.value ?? '',
      merchantCity: f60?.value ?? '',
      nmid: extractNmid(fields),
      raw: trimmed,
      error: 'Kode negara QRIS bukan ID.',
    }
  }

  return {
    valid: crcValid,
    crcValid,
    isDynamic: f01?.value === '12',
    merchantName: f59?.value ?? 'Merchant QRIS',
    merchantCity: f60?.value ?? '',
    nmid: extractNmid(fields),
    amount: f54 ? Number(f54.value) : undefined,
    raw: trimmed,
    error: crcValid ? undefined : 'Checksum CRC-16 QRIS tidak cocok.',
  }
}

/**
 * Converts a valid merchant static (or dynamic) QRIS string into a Dynamic QRIS
 * carrying the exact IDR transaction amount in Tag 54 and a valid CRC-16 in Tag 63.
 */
export function buildDynamicQrisPayload(
  merchantQrisRaw: string,
  amountIdr: number
): { payload: string; info: ParsedQrisInfo } | null {
  const info = inspectQrisPayload(merchantQrisRaw)
  if (!info.valid) return null

  const fields = parseEmvTlv(merchantQrisRaw.trim())
  if (!fields) return null

  const cleanAmount = Math.max(1, Math.round(amountIdr))
  const filtered = fields.filter((f) => f.tag !== '01' && f.tag !== '54' && f.tag !== '63')

  const updated: QrisTlvField[] = [
    ...filtered,
    { tag: '01', value: '12' }, // 12 = Dynamic QRIS
    { tag: '54', value: String(cleanAmount) },
  ].sort((a, b) => a.tag.localeCompare(b.tag))

  const body = `${serializeTlv(updated)}6304`
  const crc = computeEmvCrc16(body)
  const payload = `${body}${crc}`

  return {
    payload,
    info: {
      ...info,
      isDynamic: true,
      amount: cleanAmount,
      raw: payload,
    },
  }
}
