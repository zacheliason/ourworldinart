import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(new URL('..', import.meta.url).pathname)
const registryPath = resolve(root, 'data/registry.json')
const checkedAt = process.env.IMAGE_CHECK_DATE || new Date().toISOString()
const concurrency = Number(process.env.IMAGE_CONCURRENCY || 8)
const timeoutMs = Number(process.env.IMAGE_TIMEOUT_MS || 10000)
const userAgent = process.env.REFRESH_USER_AGENT || 'ourworldinart/0.1 (https://github.com/zacheliason/ourworldinart)'
const registry = JSON.parse(await readFile(registryPath, 'utf8'))
const candidates = registry.filter(record => record.image)
let nextIndex = 0
let checked = 0

async function checkImage(url) {
  const signal = AbortSignal.timeout(timeoutMs)
  let response = await fetch(url, {
    method: 'HEAD',
    redirect: 'follow',
    signal,
    headers: { 'User-Agent': userAgent },
  })

  if ([403, 405, 501].includes(response.status)) {
    response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal,
      headers: { 'Range': 'bytes=0-0', 'User-Agent': userAgent },
    })
  }

  const contentType = response.headers.get('content-type') || ''
  if (!response.ok) return { status: 'broken', error: `HTTP ${response.status}` }
  if (contentType && !contentType.startsWith('image/')) return { status: 'broken', error: `Content-Type ${contentType}` }
  return { status: 'available' }
}

async function worker() {
  while (nextIndex < candidates.length) {
    const record = candidates[nextIndex]
    nextIndex += 1
    try {
      Object.assign(record, await checkImage(record.image))
    } catch (error) {
      record.image_status = 'unchecked'
      record.image_error = error.name === 'TimeoutError' ? 'timeout' : error.message
    }
    record.image_checked_at = checkedAt
    checked += 1
    if (checked % 100 === 0 || checked === candidates.length) {
      console.log(`Checked ${checked}/${candidates.length} images`)
    }
  }
}

await Promise.all(Array.from({ length: Math.min(concurrency, candidates.length) }, worker))
for (const record of registry) {
  if (!record.image) {
    record.image_status = 'missing'
    record.image_checked_at = checkedAt
    delete record.image_error
  }
}

await writeFile(registryPath, `${JSON.stringify(registry, null, 2)}\n`)
const counts = registry.reduce((result, record) => {
  const status = record.image_status || 'unchecked'
  result[status] = (result[status] || 0) + 1
  return result
}, {})
console.log(`Image validation complete: ${JSON.stringify(counts)}`)
