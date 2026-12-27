# Our World in Art

An interactive map of artworks and their published museum locations, built with Vue 3, Vite, Mapbox GL JS, and static JSON data.

[Live map](https://ourworldinart.github.io/)

## Why it exists

I built this because I kept wishing I knew where to find paintings by Marc Chagall. It started as a scrape of public Wikipedia and WikiArt information and now keeps a traceable monthly record of published locations.

## How it works

- Vue 3 renders the interface and Mapbox GL JS renders the map.
- `public/data.json` is the single atomic runtime dataset used by the site.
- `data/registry.json` and `data/locations.json` are the canonical refresh inputs.
- `scripts/refresh.mjs` creates monthly snapshots in `data/history/` and appends detected changes to `data/moves.jsonl`.
- `scripts/build-data.mjs` generates the ignored runtime payload before dev and production builds.
- `scripts/validate-images.mjs` checks image URLs during the monthly refresh without making builds network-dependent.
- Location metadata includes a last-verified timestamp and source; unmatched legacy records remain explicitly labeled as `legacy-2024`.
- GitHub Actions runs the build on pull requests and refreshes data monthly.

## Data and licences

The collection combines the original Wikipedia/WikiArt data with Wikidata and museum open data. Planned/implemented adapters cover the Art Institute of Chicago (CC0 images), Cleveland Museum of Art (CC0), the Met (CC0 open-access collection), and legacy museum locations. Source records and image rights remain governed by each provider; the code is MIT licensed. See the linked provider documentation before reusing data.

## Limitations

This is a monthly snapshot, not a live availability service. A pin means an artwork was last published at that museum or gallery; it may be in storage, conservation, or on loan. Missing images mean the source image is unavailable or its link has broken, not that the work does not exist. Check with the museum before travelling.

## Run locally

Use Node.js 20.19+ (20.x) or 22.12+. The repository pins the CI/development
baseline in `.nvmrc` and npm will reject unsupported Node versions.

```sh
nvm use
npm install
cp .env.example .env
# Set VITE_MAPBOX_TOKEN in .env
npm run dev
npm run build
```

Deployments are performed by a dispatch from this source repository to the separate `ourworldinart/ourworldinart.github.io` Pages repository. The target repository builds this source at the requested commit and deploys the resulting artifact. Do not commit API keys, compiled `dist/` files, or `.env` files.

## Project structure

- `src/components/Map.vue`: map, filters, and artwork popup.
- `public/data.json`: generated, ignored runtime dataset containing metadata, locations, artworks, and recent moves.
- `data/registry.json`: stable artwork records and source IDs.
- `data/locations.json`: stable location records.
- `data/artist_pages.json`: artist-to-Wikipedia links used by popups.
- `scripts/refresh.mjs`: monthly snapshot and movement pipeline.
- `data/history/`, `data/moves.jsonl`: location history.
- `.github/workflows/`: build, refresh, link check, and Pages deployment automation.

## Licence

The application code is MIT licensed. Data and images retain the licences of their original sources.
