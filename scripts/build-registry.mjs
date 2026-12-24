import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const root = resolve(new URL('..', import.meta.url).pathname)
const artworks = JSON.parse(await readFile(resolve(root, 'public/artworks.json'), 'utf8'))
const registry = artworks.map((artwork, index) => ({
  id: artwork.qid || `legacy:${index}`,
  title: artwork.title || '',
  artist: artwork.artist || '',
  location_id: artwork.location_id,
  image: artwork.image || null,
  met_id: artwork.met_id || null,
  artic_id: artwork.artic_id || null,
  cleveland_id: artwork.cleveland_id || null
}))

const output = resolve(root, 'data/artworks.registry.json')
await mkdir(dirname(output), { recursive: true })
await writeFile(output, `${JSON.stringify(registry, null, 2)}\n`)
console.log(`Wrote ${registry.length} registry records to ${output}`)
