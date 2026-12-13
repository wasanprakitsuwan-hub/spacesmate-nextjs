/**
 * Shrink a listing photo in the browser before it is posted.
 *
 * Vercel rejects request bodies around 4.5 MB, and a phone JPEG is often
 * larger than that. The upload then comes back as an HTML error page, which
 * the form used to report as a lost connection. Resizing here keeps the POST
 * under that limit. The server still re-encodes with sharp; this only makes
 * the request small enough to arrive.
 *
 * The numbers below are the ones named in imageUploadHint (lib/wizard-i18n).
 */
export const LISTING_IMAGE_MAX_EDGE = 1920
export const LISTING_IMAGE_MAX_BYTES = 2 * 1024 * 1024

const START_QUALITY = 0.9
const MIN_QUALITY = 0.72

const RASTER_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])
const RASTER_EXT = /\.(jpe?g|png|webp)$/i
const HEIC_EXT = /\.(heic|heif)$/i

export type PrepareImageCode = 'not-image' | 'heic-failed' | 'compress-failed' | 'still-too-large'

export class PrepareImageFailure extends Error {
  readonly code: PrepareImageCode
  constructor(code: PrepareImageCode) {
    super(code)
    this.name = 'PrepareImageFailure'
    this.code = code
  }
}

type Heic2Any = (opts: { blob: Blob; toType?: string; quality?: number }) => Promise<Blob | Blob[]>

export function isHeicFile(file: File): boolean {
  const type = file.type.toLowerCase()
  return type === 'image/heic'
    || type === 'image/heif'
    || type === 'image/heic-sequence'
    || type === 'image/heif-sequence'
    || HEIC_EXT.test(file.name)
}

function isRasterFile(file: File): boolean {
  const type = file.type.toLowerCase()
  return RASTER_TYPES.has(type) || RASTER_EXT.test(file.name)
}

function jpegName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '') || 'photo'
  return `${base}.jpg`
}

/**
 * A non-JSON body (Vercel's 413 page is HTML) and an explicit 413 both mean
 * the file was too large to accept. Status 0 is a dropped connection.
 */
export function readUploadPayload(status: number, raw: string): { url?: string; error?: string; failure?: 'network' | 'too-large' } {
  if (status === 0) return { failure: 'network' }
  if (status === 413) return { failure: 'too-large' }
  const text = raw.trim()
  if (!text) return status >= 400 ? { failure: 'too-large' } : {}
  try {
    const data = JSON.parse(text) as unknown
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { failure: 'too-large' }
    const rec = data as { url?: unknown; error?: unknown }
    return {
      url: typeof rec.url === 'string' ? rec.url : undefined,
      error: typeof rec.error === 'string' ? rec.error : undefined,
    }
  } catch {
    return { failure: 'too-large' }
  }
}

async function loadBitmap(blob: Blob): Promise<ImageBitmap> {
  // 'from-image' bakes in the EXIF orientation so a sideways iPhone photo is
  // upright in the file we send. Older browsers reject the option; the second
  // call still decodes, and the server's sharp().rotate() remains as a backstop
  // for anything we pass through unchanged.
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' })
  } catch {
    return await createImageBitmap(blob)
  }
}

function scaledSize(width: number, height: number, edge: number): { w: number; h: number } {
  const long = Math.max(width, height)
  const scale = long > edge ? edge / long : 1
  return {
    w: Math.max(1, Math.round(width * scale)),
    h: Math.max(1, Math.round(height * scale)),
  }
}

function encodeJpeg(bitmap: ImageBitmap, width: number, height: number, quality: number): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.reject(new Error('canvas'))
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, width, height)
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('encode'))), 'image/jpeg', quality)
  })
}

async function compressBitmap(bitmap: ImageBitmap, filename: string): Promise<File> {
  let edge = LISTING_IMAGE_MAX_EDGE
  let quality = START_QUALITY

  for (let attempt = 0; attempt < 10; attempt++) {
    const { w, h } = scaledSize(bitmap.width, bitmap.height, edge)
    const blob = await encodeJpeg(bitmap, w, h, quality)
    if (blob.size <= LISTING_IMAGE_MAX_BYTES) {
      return new File([blob], jpegName(filename), { type: 'image/jpeg', lastModified: Date.now() })
    }
    if (quality > MIN_QUALITY + 0.001) {
      quality = Math.max(MIN_QUALITY, Math.round((quality - 0.08) * 100) / 100)
      continue
    }
    // Prefer a slightly smaller frame over a mushy one. 1280px on the long
    // edge is the floor; past that the photo is not a useful listing image.
    if (edge <= 1280) break
    edge = Math.round(edge * 0.8)
    quality = 0.84
  }
  throw new PrepareImageFailure('still-too-large')
}

async function convertHeic(file: Blob): Promise<Blob> {
  // Loaded only when a HEIC file could not be decoded natively, so the
  // decoder stays out of the first page load.
  const mod = await import('heic2any') as { default?: unknown }
  const exported = mod.default ?? mod
  const heic2any = (typeof exported === 'function' ? exported : (exported as { default: Heic2Any }).default) as Heic2Any
  const out = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 })
  const blob = Array.isArray(out) ? out[0] : out
  if (!blob || blob.size === 0) throw new Error('empty heic conversion')
  return blob
}

async function fileFromBitmap(bitmap: ImageBitmap, filename: string, source: Blob, allowPassthrough: boolean): Promise<File> {
  if (bitmap.width < 1 || bitmap.height < 1) throw new Error('empty image')
  const long = Math.max(bitmap.width, bitmap.height)
  if (allowPassthrough && long <= LISTING_IMAGE_MAX_EDGE && source.size <= LISTING_IMAGE_MAX_BYTES && source instanceof File) {
    return source
  }
  if (allowPassthrough && long <= LISTING_IMAGE_MAX_EDGE && source.size <= LISTING_IMAGE_MAX_BYTES) {
    return new File([source], filename, { type: source.type || 'image/jpeg', lastModified: Date.now() })
  }
  return compressBitmap(bitmap, filename)
}

/**
 * Returns a JPEG/PNG/WebP small enough to post.
 * HEIC is decoded natively where the browser can (Safari, including iPhones)
 * and otherwise via a lazily loaded converter. A failed HEIC conversion is
 * reported separately so the form can tell the owner to switch format.
 */
export async function prepareListingImage(file: File): Promise<File> {
  const heic = isHeicFile(file)
  if (!heic && !isRasterFile(file)) throw new PrepareImageFailure('not-image')

  try {
    const bitmap = await loadBitmap(file)
    try {
      return await fileFromBitmap(bitmap, file.name, file, !heic)
    } finally {
      bitmap.close()
    }
  } catch (err) {
    if (err instanceof PrepareImageFailure) throw err
    if (!heic) throw new PrepareImageFailure('compress-failed')
  }

  let jpeg: Blob
  try {
    jpeg = await convertHeic(file)
  } catch {
    throw new PrepareImageFailure('heic-failed')
  }

  const named = jpegName(file.name)
  try {
    const bitmap = await loadBitmap(jpeg)
    try {
      const asFile = new File([jpeg], named, { type: 'image/jpeg', lastModified: file.lastModified })
      return await fileFromBitmap(bitmap, named, asFile, true)
    } finally {
      bitmap.close()
    }
  } catch (err) {
    if (err instanceof PrepareImageFailure) throw err
    throw new PrepareImageFailure('compress-failed')
  }
}
