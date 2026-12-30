Deliverable: still — 森之王庭模块化地图素材包与 Phaser 4.2.1 可操作预览。
Anchor: none
Budget: 45 minutes, continuing the clock started in the repository root.

FRAME 1024×576 native pixels; 32×32 tiles; existing approximately 50px character silhouette is about 1.6 tiles. Output 1× PNG; display at integer 1×/2× with letterboxing. This is the first production art scale, not a player-physics change.
OPENING VIEW A sunlit court reclaimed by the forest: three ground masses, suspended rootwood, pale broken architecture, a crown-shaped root arch, a turquoise spring on the optional upper route.
INPUT User named the first region 森之王庭 and authorized reusable Phaser map textures. Existing direction: blue-green forest, pale ruins, readable platform edges, layered distance. The new region name does not rename older progression.
PLANES sky 18–30% / L72–92; distant forest 15–25% / L58–74; court ruins 15–25% / L42–65; play 20–35% / L20–80; foreground framing 8–12% / L16–34. No foreground obstacle covers a landing.
SHAPES left root tree [0,.02,.22,.87]; rear crown arch [.36,.12,.28,.70]; distant forest [0,.32,1,.60]; ground [0,.83,.25,.17], [.40,.83,.23,.17], [.75,.78,.25,.22]; rootwood [.25,.72,.19,.056]; stone [.48,.61,.19,.11]; optional spring [.63,.38,.10,.14]; right column [.88,.60,.07,.18].
FORMS cylindrical bark and roots; relieved chipped stone; layered leaf lobes; 16px-period local ridges in soil and limestone faces, aligned across 32px tiles; flat silhouette only in distant planes.
MATERIALS 6px grass clusters; 12–24px soil strata; stone courses 16×12px; grain follows platforms and trunks; fern leaves are 2–4px clusters. Silhouette variants share recipes.
LIGHT (revised 2026-12-11 from the user's greenhouse-light reference) warm daylight enters from broad gaps beneath the upper-left canopy and travels diagonally down-right (azimuth 135°, low elevation 25°). The locked Phaser sample uses three low cone lights, soft shafts above terrain but behind the hero, and normal-map self-shadow. Pixelcore uses matching soft plumes, solid ground/ledge receivers, form-caster props and separate landing pools. These casts belong to the assembled room; reusable tiles and props remain unlit albedo with normals. The reference informs light placement/direction only; forest-court layout, palette and tile shapes stay original.
MOTION none: still. Phaser moves the existing static hero only as a scale and collision reference; no environment or character animation promised.
LIGHT VALUES Pixelcore key intensity 1.05; near ambient [0.18,0.20,0.18], far [0.28,0.32,0.29], warm sun [1,0.84,0.62]. Plan fill near 0.47 / far 0.58 records approximate perceived shade tones, not raw ambient channels (translate.md §7). Phaser cone sources [(82,190),(255,200),(452,204)], z 28, radius 760, intensity 0.15; ambient 0xe8eedf. The two renderers use separate light models.
PALETTE umber / moss jade / pale limestone / rootwood / turquoise / sky mint; <=256 colors per PNG; accent <2%.
FORMAT RGBA terrain tileset, RGBA props + Phaser JSON, separate sky/far/mid backgrounds, Tiled-compatible tileset and room, named IDs, source, build/acceptance, README and preview.
BANNED reference textures, bitmap inputs, random gameplay generation, root dependency changes, frozen Demo/probe edits.
QA grass/soil join and corners; wood end join; stone fill/corners; alpha and gutters; legible landings; actual Phaser WebGL loading and collision; repeated build hashes.

## Engineering boundary

Allowed writes: art/forest-court/, current-task entry in the local STATUS snapshot (archived to ignored evidence/forest-court-20261210/ on completion), evidence/forest-court-20261210/. Existing dirty files preserved. Pixelcore refreshed root .t0 automatically; retain that start. Existing Node/Playwright/Chrome, local HTTP and pixelcore only. No dependency installation, remote art downloads, stage/commit/push, or external repository access. Subagent mode off for this new task.
