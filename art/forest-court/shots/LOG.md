
## round 01 · min 16/45 · vs the spec · shots\rounds\r01\sheet.png
- r01.1 远景树冠重复且对比接近战斗层 -> 换独立轮廓并将远景拱廊合并到浅色远林色族
- r01.2 材质块端头缺透明外角 -> 增加阶梯缺口与内角，保持顶面和碰撞线不变
- r01.3 缺真实资产合同验证 -> 加入48块、22帧边距、硬透明、重复构建、单向平台上下穿越检查

COMPLETE (min 17/45): a complete working version exists. From here every round spends the time on the biggest difference or the next lever (process.md §9.1).

## round 02 · min 22/45 · vs the spec · shots\rounds\r02\sheet.png
- r02.1 [plain] upper sky held one 144px flat band -> rebuilt six independent contour bands; largest flat region fell from 23.4% to 10.8%.
- r02.2 [focal] canopy clumps read as cracked stone -> removed creased pattern and added individual rounded leaf blades with computed normals.
- r02.3 [level] fractional scale hints conflicted with the native atlas -> sample placements now all declare 1x; repeatable Phaser collision checks pass.
TICK sky-built (min 24/45): Independent sky PNG has six material bands with curved boundaries and connected cloud masses; no scene-colour keying.
TICK ground-face (min 24/45): Join strip at 1x and 4x: soil has continuous horizontal strata, short embedded stone marks and branching roots; limestone courses meet across tiles.
TICK reads-at-1x (min 24/45): Actual Phaser 1024x576 capture shows the 47px project hero beside the crown arch, stele, ferns and spring; small plants are accents; no authored mover or animation is delivered.

## round 03 · min 28/45 · vs the spec · shots\rounds\r03\sheet.png
- r03.1 [light] GPU diagnostics flag a 0.46-stop play range and deliberately unlit distant plates -> retain soft daylight for reusable PNGs and record this as a source-scene limitation, not a lighting pass.
- r03.2 [framing] source near-plane share is 5.7% -> retain a clear play area; full-poster percentage targets do not govern arbitrary tilemap composition.
- r03.3 [second] repeated geometry is concentrated in soil and limestone tiles -> intentional modular reuse; verify joining edges and alpha rather than erase repetition.
TICK lamp-ramps n/a (min 30/45): No room light, bloom halo or mixed lamp pool is delivered. Spring and lantern are static accent images; a game that adds real lamps must author its own lighting.
TICK own-shadow n/a (min 30/45): Cross-module cast shadows cannot be baked into tiles that will be rearranged. Exported images carry only local form light; world shadows belong to the assembled room.

## round 04 · min 32/45 · vs the spec · shots\rounds\r04\sheet.png
- r04.1 [light] source light range improved from 0.46 to 1.23 stops, but soil still held one dominant facing -> replace its round ridges with a continuous periodic height field and deepen leaf normal bands.
- r04.2 [framing] source layers all used parallax 1, merging diagnostic plane groups -> use the specified sky/far/mid/play/fore scroll factors and match the Phaser preview.
- r04.3 [plain] canopy frame edges clipped visible leaf lobes -> pull the two inward-facing silhouettes inside their frame and bury branch ends under leaves.

## round 05 · min 36/45 · vs the spec · shots\rounds\r05\sheet.png
- r05.1 [light] soil height field returned a flat normal map -> engine API requires an array of tilt levels; use [0.4,0.85] and add a regression assertion that fails on the old scalar.
- r05.2 [framing] parallax/depth groups now separate the distant unlit plates from the action -> retain measured source planes and clear landing silhouettes.
- r05.3 [plain] sky and tile repetition remain deliberately calm -> report reusable-asset exceptions; do not count absence of world shadows as a lighting pass.

## round 06 · min 40/45 · vs the spec · shots\rounds\r06\sheet.png
- r06.1 [light] soil normals: fixed; regression fails with scalar tilt and passes with an array. Play light range is now 0.96 stops, ambient share 51%, and measured two-values/headroom/plane shares pass.
- r06.2 [plain] largest calm region fell from 23.4% to 11.2% -> retain the remaining quiet sky as a composable background, not additional foreground clutter.
- r06.3 [level] final exported package, atlas gutters and three-step sample route pass in Phaser WebGL -> freeze this first asset revision; full combat rooms and user art review remain separate.
SPENT plain (min 44/45): Largest one-colour region moved from 23.4% to 11.2%; six sky bands and leaf framing leave intentional calm space for the reusable background.
  evidence: moved: one flat region of 23.4 % of the frame (r01) -> one flat region of 11.2 % of the frame (r06); the gap is still open (box 0,0 1017x103 #82b9c1, the upper-centre)

HANDOVER (min 44/45, 97 %)

## round 07 · min 603/45 · vs the spec · shots\rounds\r07\sheet.png
- r07.1 (capture round: what still falls short, optional)

HANDOVER (min 607/45, 1348 %)
