import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(new URL('..', import.meta.url).pathname)
const date = process.env.REFRESH_DATE || new Date().toISOString()
const month = date.slice(0, 7)
const userAgent = process.env.REFRESH_USER_AGENT || 'ourworldinart/0.1 (https://github.com/zacheliason/ourworldinart)'
const readJson = path => readFile(resolve(root, path), 'utf8').then(JSON.parse)
const sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms))

const [artworks, locations, registry] = await Promise.all([
  readJson('public/artworks.json'),
  readJson('public/locations.json'),
  existsSync(resolve(root, 'data/artworks.registry.json'))
    ? readJson('data/artworks.registry.json')
    : Promise.resolve([])
])

if (!registry.length) throw new Error('data/artworks.registry.json is missing or empty; run npm run build:registry first')

const normalisation = await readJson('data/normalisation.json')
const normalise = (value, table) => {
  if (!value) return value
  const trimmed = String(value).trim().replace(/\s+/g, ' ')
  return table[trimmed] || trimmed
}

async function fetchJson(url) {
  await sleep(150)
  const response = await fetch(url, { headers: { 'User-Agent': userAgent, Accept: 'application/json' } })
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  return response.json()
}

async function authoritativeLocation(record, artwork) {
  if (record.artic_id) {
    const data = await fetchJson(`https://api.artic.edu/api/v1/artworks/${record.artic_id}?fields=id,title,is_on_view,gallery_title,artist_display`)
    const item = data.data
    return { location: 'Art Institute of Chicago, Chicago, United States', gallery: item.gallery_title || undefined, on_view: item.is_on_view, source: 'artic' }
  }
  if (record.cleveland_id) {
    const item = await fetchJson(`https://openaccess-api.clevelandart.org/api/artworks/${record.cleveland_id}/`).then(data => data.data || data)
    return { location: 'Cleveland Museum of Art, Cleveland, United States', gallery: item.current_location || undefined, on_view: item.on_view, source: 'cleveland' }
  }
  if (record.met_id) {
    const item = await fetchJson(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${record.met_id}`)
    return { location: item.repository || 'Metropolitan Museum of Art, New York, United States', gallery: item.GalleryNumber || undefined, on_view: item.GalleryNumber ? true : undefined, source: 'met' }
  }
  const location = locations[artwork.location_id]
  if (!location) throw new Error('legacy location is missing')
  return { location: normalise(location[3] || location[2], normalisation.location), source: 'legacy-2024' }
}

const previousFiles = (await readdir(resolve(root, 'snapshots')).catch(() => [])).filter(name => name.endsWith('.jsonl')).sort()
const previous = previousFiles.length ? (await readFile(resolve(root, 'snapshots', previousFiles.at(-1)), 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse) : []
const previousById = new Map(previous.map(row => [row.id, row]))
const rows = []
const unchecked = []

for (let index = 0; index < registry.length; index += 1) {
  const record = registry[index]
  const artwork = artworks[index] || artworks.find(item => item.title === record.title && item.artist === record.artist)
  if (!artwork) continue
  try {
    const result = await authoritativeLocation(record, artwork)
    rows.push({ id: record.id, datetime: date, ...result })
  } catch (error) {
    const carried = previousById.get(record.id)
    if (carried) rows.push({ ...carried, datetime: date, source: 'carried' })
    else unchecked.push({ id: record.id, error: error.message })
  }
}

if (!rows.length || (previous.length && rows.length < previous.length * 0.9)) {
  throw new Error(`Refresh guard stopped the run: ${rows.length} rows from ${previous.length} previous rows`)
}

const moves = []
for (const row of rows) {
  const old = previousById.get(row.id)
  if (!old) continue
  const changed = old.location !== row.location || old.gallery !== row.gallery || old.on_view !== row.on_view
  if (changed) moves.push({ id: row.id, datetime: date, from_location: old.location, to_location: row.location, from_gallery: old.gallery, to_gallery: row.gallery, from_on_view: old.on_view, to_on_view: row.on_view })
}

await mkdir(resolve(root, 'snapshots'), { recursive: true })
await mkdir(resolve(root, 'public/data'), { recursive: true })
await writeFile(resolve(root, 'snapshots', `${month}.jsonl`), `${rows.map(row => JSON.stringify(row)).join('\n')}\n`)
await writeFile(resolve(root, 'moves.jsonl'), `${moves.map(row => JSON.stringify(row)).join('\n')}${moves.length ? '\n' : ''}`)
await writeFile(resolve(root, 'public/data/moves.json'), `${JSON.stringify(moves, null, 2)}\n`)
await writeFile(resolve(root, 'public/data/current.json'), `${JSON.stringify(rows, null, 2)}\n`)
await writeFile(resolve(root, 'public/data/meta.json'), `${JSON.stringify({ last_updated: date, artwork_count: artworks.length, location_count: Object.keys(locations).length, snapshot_count: rows.length, unchecked_count: unchecked.length, sources: rows.reduce((counts, row) => ({ ...counts, [row.source]: (counts[row.source] || 0) + 1 }), {}) }, null, 2)}\n`)
console.log(`Refreshed ${rows.length} records; ${moves.length} moves; ${unchecked.length} unchecked`) 
