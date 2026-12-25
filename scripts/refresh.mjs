import { existsSync } from 'node:fs'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(new URL('..', import.meta.url).pathname)
const date = process.env.REFRESH_DATE || new Date().toISOString()
const month = date.slice(0, 7)
const userAgent = process.env.REFRESH_USER_AGENT || 'ourworldinart/0.1 (https://github.com/zacheliason/ourworldinart)'
const readJson = path => readFile(resolve(root, path), 'utf8').then(JSON.parse)
const sleep = milliseconds => new Promise(resolveSleep => setTimeout(resolveSleep, milliseconds))

const [registry, locations, current] = await Promise.all([
  readJson('data/registry.json'),
  readJson('data/locations.json'),
  existsSync(resolve(root, 'public/data.json')) ? readJson('public/data.json') : Promise.resolve({}),
])

if (!registry.length) throw new Error('data/registry.json is missing or empty')

async function fetchJson(url) {
  await sleep(150)
  const response = await fetch(url, {
    headers: { 'User-Agent': userAgent, Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  return response.json()
}

async function authoritativeLocation(record) {
  const refs = record.source_refs || {}
  if (refs.artic) {
    const data = await fetchJson(`https://api.artic.edu/api/v1/artworks/${refs.artic}?fields=id,is_on_view,gallery_title`)
    const item = data.data
    return { location_id: record.location_id, gallery: item.gallery_title || undefined, on_view: item.is_on_view, source: 'artic' }
  }
  if (refs.cleveland) {
    const data = await fetchJson(`https://openaccess-api.clevelandart.org/api/artworks/${refs.cleveland}/`)
    const item = data.data || data
    return { location_id: record.location_id, gallery: item.current_location || undefined, on_view: item.on_view, source: 'cleveland' }
  }
  if (refs.met) {
    const item = await fetchJson(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${refs.met}`)
    return { location_id: record.location_id, gallery: item.GalleryNumber || undefined, on_view: item.GalleryNumber ? true : undefined, source: 'met' }
  }
  if (!locations[record.location_id]) throw new Error('legacy location is missing')
  return { location_id: record.location_id, source: 'legacy-2024' }
}

const historyFiles = (await readdir(resolve(root, 'data/history')).catch(() => []))
  .filter(name => name.endsWith('.jsonl'))
  .sort()
const previous = historyFiles.length
  ? (await readFile(resolve(root, 'data/history', historyFiles.at(-1)), 'utf8'))
      .trim()
      .split('\n')
      .filter(Boolean)
      .map(JSON.parse)
  : []
const previousById = new Map(previous.map(row => [row.artwork_id, row]))
const rows = []
const unchecked = []

for (const record of registry) {
  try {
    rows.push({ artwork_id: record.artwork_id, datetime: date, ...await authoritativeLocation(record) })
  } catch (error) {
    const carried = previousById.get(record.artwork_id)
    if (carried) rows.push({ ...carried, datetime: date, source: 'carried' })
    else unchecked.push({ artwork_id: record.artwork_id, error: error.message })
  }
}

if (!rows.length || (previous.length && rows.length < previous.length * 0.9)) {
  throw new Error(`Refresh guard stopped the run: ${rows.length} rows from ${previous.length} previous rows`)
}

const moves = []
for (const row of rows) {
  const old = previousById.get(row.artwork_id)
  if (!old) continue
  const changed = old.location_id !== row.location_id || old.gallery !== row.gallery || old.on_view !== row.on_view
  if (changed) {
    moves.push({
      artwork_id: row.artwork_id,
      datetime: date,
      from_location_id: old.location_id,
      to_location_id: row.location_id,
      from_gallery: old.gallery,
      to_gallery: row.gallery,
      from_on_view: old.on_view,
      to_on_view: row.on_view,
    })
  }
}

const runtimeArtworks = registry.map(record => ({ ...record }))
const meta = {
  last_updated: date,
  artwork_count: runtimeArtworks.length,
  location_count: Object.keys(locations).length,
  snapshot_count: rows.length,
  unchecked_count: unchecked.length,
  sources: rows.reduce((counts, row) => ({ ...counts, [row.source]: (counts[row.source] || 0) + 1 }), {}),
}
const runtime = {
  meta,
  locations,
  artworks: runtimeArtworks,
  artist_pages: current.artist_pages || {},
  recent_moves: moves,
}

await mkdir(resolve(root, 'data/history'), { recursive: true })
await writeFile(resolve(root, 'data/history', `${month}.jsonl`), `${rows.map(row => JSON.stringify(row)).join('\n')}\n`)
await writeFile(resolve(root, 'data/moves.jsonl'), `${moves.map(row => JSON.stringify(row)).join('\n')}${moves.length ? '\n' : ''}`)
await writeFile(resolve(root, 'public/data.json'), `${JSON.stringify(runtime, null, 2)}\n`)
console.log(`Refreshed ${rows.length} records; ${moves.length} moves; ${unchecked.length} unchecked`)
