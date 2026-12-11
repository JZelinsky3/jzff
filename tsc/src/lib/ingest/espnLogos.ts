// Team logos ESPN managers upload themselves. SERVER ONLY.
//
// ESPN keeps those on mystique-api.fantasy.espn.com and answers 401 to anyone
// not logged in, so the raw link is a broken image on our pages. When the
// league's source has its ESPN login saved (swid + espn_s2), the sync fetches
// each one with that login and keeps a small public copy in the espn-logos
// bucket. Without a login, or when ESPN has dropped the image (it answers 404
// even logged in), the manager keeps the default avatar.
//
// ESPN gives every upload a new id, so the id names the file: a copy is made
// once and every later sync just reuses it.

import { createAdminClient } from '@/lib/supabase/admin'
import { parallelLimit, type EspnAuth } from '@/lib/platforms/espn'

const BUCKET = 'espn-logos'
const HOST_RE = /^https?:\/\/mystique-api\.fantasy\.espn\.com\/apis\/v1\/domains\/lm\/images\/([0-9a-f-]{36})\/?$/i
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
const SIZE = 256
const MAX_BYTES = 8 * 1024 * 1024

/** The ESPN image id of a logo the manager uploaded, or null for any other logo. */
export function uploadedLogoId(url: string | null | undefined): string | null {
  return url ? (HOST_RE.exec(url.trim())?.[1]?.toLowerCase() ?? null) : null
}

type Shrunk = { body: Buffer; type: string; ext: string }

/** Square it down to an avatar. Falls back to the original bytes if sharp can't load. */
async function shrink(bytes: Buffer, type: string): Promise<Shrunk | null> {
  try {
    const sharp = (await import('sharp')).default
    const body = await sharp(bytes, { animated: false })
      .resize(SIZE, SIZE, { fit: 'cover' })
      .webp({ quality: 82 })
      .toBuffer()
    return { body, type: 'image/webp', ext: 'webp' }
  } catch {
    const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' } as Record<string, string>)[type]
    if (!ext || bytes.length > 2 * 1024 * 1024) return null
    return { body: bytes, type: type === 'image/jpg' ? 'image/jpeg' : type, ext }
  }
}

/**
 * Raw ESPN logo URL -> public URL of our copy, for every uploaded logo we could
 * get. Anything missing from the map has no usable copy.
 */
export async function mirrorUploadedLogos(
  urls: Iterable<string | null | undefined>,
  auth: EspnAuth | undefined,
  warnings: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const byId = new Map<string, string>()
  for (const u of urls) {
    const id = uploadedLogoId(u)
    if (id && u) byId.set(id, u)
  }
  if (byId.size === 0) return out
  if (!auth?.swid || !auth?.espnS2) return out

  const db = createAdminClient()
  const bucket = db.storage.from(BUCKET)
  const publicUrl = (path: string) => bucket.getPublicUrl(path).data.publicUrl

  // Copies made on an earlier sync.
  const have = new Map<string, string>()
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket.list('', { limit: 1000, offset })
    if (error) {
      warnings.push(`ESPN logos: could not list stored copies (${error.message})`)
      return out
    }
    for (const f of data ?? []) have.set(f.name.replace(/\.[a-z]+$/, ''), f.name)
    if (!data || data.length < 1000) break
  }

  const swid = auth.swid.startsWith('{') ? auth.swid : `{${auth.swid}}`
  const headers = { 'User-Agent': UA, Accept: '*/*', Cookie: `SWID=${swid}; espn_s2=${auth.espnS2}` }
  let failed = 0

  await parallelLimit([...byId], 4, async ([id, raw]) => {
    const stored = have.get(id)
    if (stored) {
      out.set(raw, publicUrl(stored))
      return
    }
    try {
      const res = await fetch(raw, { headers, cache: 'no-store' })
      const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
      if (!res.ok || !type.startsWith('image/')) {
        failed++
        return
      }
      const bytes = Buffer.from(await res.arrayBuffer())
      if (bytes.length === 0 || bytes.length > MAX_BYTES) {
        failed++
        return
      }
      const img = await shrink(bytes, type)
      if (!img) {
        failed++
        return
      }
      const path = `${id}.${img.ext}`
      const up = await bucket.upload(path, img.body, { contentType: img.type, cacheControl: '31536000', upsert: true })
      if (up.error) {
        failed++
        return
      }
      out.set(raw, publicUrl(path))
    } catch {
      failed++
    }
  })

  if (failed > 0) {
    warnings.push(`ESPN logos: ${failed} of ${byId.size} uploaded team logos could not be fetched from ESPN; those managers keep the default avatar.`)
  }
  return out
}
