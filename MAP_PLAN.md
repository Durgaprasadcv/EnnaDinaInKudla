# MAP_PLAN.md — Real neighbourhood from OpenStreetMap (M4, items V and W)

Status: **P1 is playable on the owner's PC** with the full 10 km baked. The home plot, street life and friend sit on the real roads, with a guided route between home and the friend.

Setup: put `lat`, `lon`, `radiusKm` and optionally `friend: { lat, lon }` in `map.local.json`, then `npm run map:fetch`, `npm run map:buildings` and `npm run map:bake`. Buildings come from OpenStreetMap plus VIDA's combined Google, Microsoft and OSM outlines (ODbL); storeys are guesses from size where no height is tagged. Road stubs that point at another road within 150 m are joined. `friend.view: { lat, lon, heading }` places the friend's modelled house. Fetching uses a fixed world grid of about 2.7 km blocks, so the map servers never see the centre point. `npm run dev` picks the map up; public builds never include it and use the practice loop.

## Owner decisions (29 Dec 2026)

| Question | Decision |
| --- | --- |
| Privacy | **The map data stays local.** The repo is public, so the downloaded map, the centre point and anything that would reveal the home location never get committed. The fetch script and the map builder are committed; if no local map exists, the game falls back to today's road loop. |
| Size | **10 km radius** around home, built in phases (see below). |
| Contents | Roads and lanes, buildings, **real elevation (hills)**, and landmarks the owner names. |
| Map edge | **Soft wall** that stops vehicles, plus a HUD message that the map ends here. |

## Privacy rules (all agents)

- The centre point lives only in the gitignored `map.local.json` on the owner's PC (`{ "lat": …, "lon": …, "radiusKm": 10 }`). Copy it from `reference/README.md`.
- The fetched and baked data lives only in the gitignored `public/map-local/`.
- Never commit coordinates, street or place names from the real map, screenshots of the real map, or test fixtures cut from it. Tests use a small synthetic tile.
- Keep game coordinates in metres relative to home (home = origin), so no code or log needs latitude or longitude.

## How it works

```
map.local.json ──> tools/fetch-map.mjs ──> public/map-local/raw/   (OSM + elevation, per tile)
                   tools/bake-map.mjs  ──> public/map-local/tiles/ (compact game tiles + manifest.json)
                                            │
game: src/world/map/ ── loads manifest ─────┘── streams tiles around the player
       (no manifest → current road loop)
```

1. **Fetch (once, on the owner's PC).** Split the 10 km circle into **500 m × 500 m tiles** (about 1,260 tiles). For each tile, download:
   - OpenStreetMap roads, buildings, water and land use from the **Overpass API**, one query per tile, with a polite delay and retry, resumable if interrupted.
   - Elevation from the public **AWS Terrain Tiles** (Terrarium PNG, about 30 m resolution).
2. **Bake.** Convert latitude and longitude to metres around home and simplify the lines. Write each tile as a compact JSON file:
   - **Roads:** centre lines with a width from the road type (lane about 3 m, residential about 5 m, main road about 8 m).
   - **Buildings:** footprint polygons with a height (from `building:levels` if tagged, otherwise about 6 m).
   - **Ground:** a 17 × 17 height grid (about 31 m spacing).
   - **Water and green areas:** polygons.
   - **Manifest:** the tile list, with a low-detail road layer for the minimap.
3. **Stream in the game.** Load the 3 × 3 tiles around the player at full detail and the next ring as roads and ground only. Unload tiles that are far away. Merge each tile into a few meshes (one for roads, one for walls, one for roofs) to keep draw calls low.

## Kudla drive

The local bake also writes a drive from home to the temple, tea shop and beach and back home when the stops are connected by drivable roads. The temple and tea stops use the existing street-scene placements. The beach stop is a road approach near mapped sand. To choose a specific beach approach, set an optional `tourBeach` with `lat` and `lon` in the private `map.local.json` and rebake. The public game uses a separate fictional drive with the same stop order.

## Phases

| Phase | Area | Done when |
| --- | --- | --- |
| **P1 — Home core** | 1 km radius (about 13 tiles) | You can drive out of the real courtyard, down your real lane, onto the nearby main roads and back home. Buildings, hills and the edge wall all work. Steady 60 fps on the owner's PC. |
| **P2 — City** | the full 10 km radius | Tiles stream without visible pauses while driving at top speed. The minimap shows the whole area. |
| **P3 — Landmarks** | places the owner names | Each landmark is hand-modelled and labelled on the minimap. First two, chosen by the owner: **the temple near home** and **the beach near home**. Their names and positions stay in the local-only `reference/README.md`; in code they are just `temple` and `beach`. |
| **P4 — Life on real roads** | — | Autos and pedestrians follow the real road network instead of the old loop. |

P1 locks the tile format, the streaming, slopes and collision on a small area before scaling up. It is the same code as P2, just with more tiles.

## Work by agent

| Agent | Work |
| --- | --- |
| **Claude 1 · World & Assets** | `tools/fetch-map.mjs`, `tools/bake-map.mjs`, `src/world/map/` tile meshes (roads, buildings with Mangalore-tile or flat roofs, ground, water, greenery), landmarks, and fitting the house blockout onto the real plot: the courtyard sits level at the home's real elevation, and the lane exit faces the real lane. |
| **Claude 2 · Core Gameplay** | Tile streaming, `groundHeightAt` from the height grid, vehicles that follow slopes (pitch and roll from the ground), collision against rotated building footprints (today's collision only handles axis-aligned boxes), the edge wall, the home and spawn anchors in map space, and the fallback to the road loop when there is no local map. |
| **Codex 1 · UI** | Minimap from the manifest's road layer, with zoom and landmark labels; the "map ends here" message; the **"© OpenStreetMap contributors"** credit on the pause screen (required by the OSM licence, ODbL). |
| **Codex 2 · QA** | A synthetic test tile in `tests/`; a frame-time check while driving across tile edges; drives from home to the map edge and back, with both vehicles. |

## Shared contract to agree first

`MapTile { id, origin: [x, z], roads: Road[], buildings: Building[], heights: number[] (17×17), water: Polygon[], green: Polygon[] }`, plus `MapManifest { tileSize, tiles: string[], overview: Road[] }`. Coordinates are metres from home, +X east, −Z north, matching `FINAL_PLAN.md`.

## Risks

- **Overpass limits:** 1,260 queries take a while. Run them once, cache the results, and resume after an interruption.
- **Steep lanes:** real slopes may be steeper than the driving model handles. Clamp the climb and test early on the home lane.
- **Data gaps:** many small lanes or buildings may be missing from OSM. Landmarks and hand fixes fill the important ones.
- **Load size:** the full 10 km bake may be 50 to 100 MB on disk. It stays local and streams in, so a session only reads the tiles it reaches.
