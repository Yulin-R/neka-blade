# 大地图 · 旧巡守图

Deliverable: ui — two-layer expedition map, pixelcore source and Phaser preview.
Anchor: none
Budget: 45 minutes; 640×360 internal, 1×/2×/3× integer display.
FRAME: 640×360, fixed overhead map-table camera; landmarks 32–48px tall.
OPENING VIEW: camp(124,226), Forest Court(266,165), unknown right half.
INPUT: accepted two-layer map and Forest Court palette; V1 only 断碑外缘. Unknown regions have no names/count/levels/coastline.
PLANES: desk z=.88, paper z=.72, surveyed land z=.52, landmarks z=.38; unlit live labels. Overhead map, no parallax quota.
SHAPES: desk full frame; chipped parchment [16,46,608,242]; known world patch [34,100,302,172]; region patch [38,69,475,205]; varied forest masses, stone gateway, tents. Unexplored area is calm paper.
FORMS: ridged timber, paper relief with broad folds, dome trees, beveled stone, pitched tent roofs.
MATERIALS: warm paper fibres 10px/folds80px; rootwood36×8px; leaf clusters10–28px; limestone6–12px. Marks>=2px apart from sparse chamfers.
LIGHT: closed desk, key135deg/elevation42/intensity1, ambient[.24,.27,.23], no backdrop lamps. Camp icon flame emissive110. Export bakes key once.
MOTION: none: still; UI states only.
PALETTE: existing Forest Court leaf/stone/bark/gold plus paper ramp; <=128 export tones; selection accent gold.
FORMAT: two base PNGs, two route PNGs, four individual transparent64×64 landmarks, JSON layout, Phaser ES module; pixelcore only for source/rebuild.
QA: paper texture4×, varied forest silhouettes, camp tent/fire separation, readable route, uncharted region, Chinese live text, UI states, integers, access blocking, deterministic hashes.

## Scope
Write art/world-map/ plus verified short links in README/STATUS/WORLD_AND_STORY. Read existing assets and installed runtimes. No package install, Demo/gameplay/save edits, Git staging/commit/push. Numeric gates are test fixtures only; production levels stay null. Geography remains adjustable draft.

## Decomposition
Desk: ridged plane/rootwood/key/none. Paper: chipped mask/relief/fibre/key/none. Survey: irregular land/shallow relief/grass/key/none. Forest: varied scalloped dome/leaf/key/none. Ruin: arch+stele/bevel/limestone/key/none. Camp: pitched roofs/canvas+wood/key/none. UI: exact ink and gold/unlit/state only.
