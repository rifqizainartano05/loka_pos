import jsQR from 'jsqr'
import QRCode from 'qrcode'
import { inspectQrisPayload, type ParsedQrisInfo } from './qris'

export interface DecodedQrisImageResult {
  rawQrText: string | null
  qrisInfo: ParsedQrisInfo | null
  imageDataUrl: string
}

/**
 * Decodes a QR code from an uploaded image file (PNG/JPG/WebP) using jsQR
 * and checks whether it is a valid EMVCo / Bank Indonesia QRIS payload.
 */
export async function decodeQrisFromImageFile(file: File): Promise<DecodedQrisImageResult> {
  const imageDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'))
    reader.onload = () => resolve(String(reader.result))
    reader.readAsDataURL(file)
  })

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('Format gambar tidak dapat dimuat.'))
    el.src = imageDataUrl
  })

  // Try native size first, then scaled down sizes in case QRIS poster is very large
  const targetWidths = [img.naturalWidth, 900, 600, 420].filter(
    (w, i, arr) => w > 0 && arr.indexOf(w) === i
  )

  for (const w of targetWidths) {
    const scale = w / img.naturalWidth
    const h = Math.max(1, Math.round(img.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) continue
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    const imgData = ctx.getImageData(0, 0, w, h)
    const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
      inversionAttempts: 'attemptBoth',
    })
    if (decoded?.data) {
      const info = inspectQrisPayload(decoded.data)
      return {
        rawQrText: decoded.data,
        qrisInfo: info,
        imageDataUrl,
      }
    }
  }

  return {
    rawQrText: null,
    qrisInfo: null,
    imageDataUrl,
  }
}

export async function renderQrisDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 320,
    color: {
      dark: '#111111',
      light: '#FFFFFF',
    },
  })
}
