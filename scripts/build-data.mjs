import { existsSync } from 'node:fs'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(new URL('..', import.meta.url).pathname)
const readJson = path => readFile(resolve(root, path), 'utf8').then(JSON.parse)
const readLines = path => readFile(resolve(root, path), 'utf8').then(value => value.trim().split('\n').filter(Boolean).map(JSON.parse))

const [registry, locations, artistPages] = await Promise.all([
  readJson('data/registry.json'),
  readJson('data/locations.json'),
  readJson('data/artist_pages.json'),
])

const historyFiles = (await readdir(resolve(root, 'data/history'))).filter(name => name.endsWith('.jsonl')).sort()
if (!historyFiles.length) throw new Error('No history snapshots found in data/history')
const history = await readLines(`data/history/${historyFiles.at(-1)}`)
const movesPath = resolve(root, 'data/moves.jsonl')
const moves = existsSync(movesPath) ? await readLines('data/moves.jsonl') : []
const currentById = new Map(history.map(row => [row.artwork_id, row]))
const latestMoveById = new Map()
for (const move of moves) {
  const latestMove = latestMoveById.get(move.artwork_id)
  if (!latestMove || new Date(move.datetime) > new Date(latestMove.datetime)) {
    latestMoveById.set(move.artwork_id, move)
  }
  const current = currentById.get(move.artwork_id)
  if (!current || new Date(move.datetime) > new Date(current.datetime)) {
    currentById.set(move.artwork_id, {
      ...current,
      artwork_id: move.artwork_id,
      datetime: move.datetime,
      location_id: move.to_location_id,
      source: 'movement-research-2023-2026',
      ...(move.to_gallery !== null && move.to_gallery !== undefined ? { gallery: move.to_gallery } : {}),
      ...(move.to_on_view !== null && move.to_on_view !== undefined ? { on_view: move.to_on_view } : {}),
    })
  }
}
const sources = history.reduce((counts, row) => ({
  ...counts,
  [row.source]: (counts[row.source] || 0) + 1,
}), {})

const runtime = {
  meta: {
    last_updated: '2024-11-26T00:00:00Z',
    artwork_count: registry.length,
    location_count: Object.keys(locations).length,
    snapshot_count: history.length,
    unchecked_count: Math.max(0, registry.length - history.length),
    sources,
  },
  locations,
  artworks: registry.map(record => {
    const current = currentById.get(record.artwork_id)
    const review = record.location_review
    const reviewIsNewer = review?.checked_at && (
      !current?.datetime ||
      new Date(review.checked_at) >= new Date(current.datetime)
    )
    const latestMove = latestMoveById.get(record.artwork_id)
    const registryLocationIsMovedDestination = latestMove &&
      record.location_id === latestMove.to_location_id &&
      record.location_id !== current?.location_id
    const effectiveLocationId = reviewIsNewer && review.verdict === 'moved'
      ? record.location_id
      : registryLocationIsMovedDestination
        ? record.location_id
        : current?.location_id || record.location_id
    return {
      ...record,
      image_status: record.image_status || (record.image ? 'unchecked' : 'missing'),
      location_id: effectiveLocationId,
      ...(reviewIsNewer && review?.checked_at ? { last_verified: review.checked_at } : current?.datetime ? { last_verified: current.datetime } : {}),
      ...(reviewIsNewer && review?.source ? { location_source: review.source } : current?.source ? { location_source: current.source } : {}),
      ...(reviewIsNewer && review?.verdict ? { location_verdict: review.verdict } : {}),
      ...(current?.gallery ? { gallery: current.gallery } : {}),
      ...(current?.on_view !== undefined ? { on_view: current.on_view } : {}),
    }
  }),
  artist_pages: artistPages,
  recent_moves: moves,
}

await mkdir(resolve(root, 'public'), { recursive: true })
await writeFile(resolve(root, 'public/data.json'), `${JSON.stringify(runtime, null, 2)}\n`)
