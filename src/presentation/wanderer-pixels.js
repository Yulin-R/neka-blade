// 72×72 production pixel coordinates, sole (36, 65). The neutral front is
// the original revision3/lineup.svg (#hero0), with one symbol per native pixel.
const frontColors = ["#161c29","#314a6a","#547a9e","#81afc5","#101722","#e2d9c9","#aaadb0","#d6b279","#82ced7","#c4e8e0","#343846","#414b58","#536578","#94a8b6","#d2dce0"];
const frontRows = [
  ".......................AAAAA.............",
  "...................AAAAMMMMMAA...........",
  "..................AMNOOOOONOOMAA.........",
  ".................AMNOOOOOONOONMMAA.......",
  "................AMNOOOONNNNOONNNMMA......",
  "...............AMNOOONNNNNNOONNNNNA......",
  "...............AMNOONNNNNNNOONNNNNMA.....",
  "...............AMNOOMMMMMMMMMMMMNNNA.....",
  "...............AMNMMMDDEEEECCCCMMMNMA....",
  "..............AMMMMMDDEEEEEEEEECMMMMA....",
  "..............AMMMMDCEEEEEEEEEEECMMMMA...",
  "..............AMNMMCEEEEEEEEEEEECMMMBA...",
  "..............AMNMMCEEEEEEEEEEEEEMNMBA...",
  "..............AMNMMCEEEIEEEEEIEEEMNMBA...",
  "..............AMNMMCEEEJEEEEEJEEEMNMBA...",
  "..............AMNMMCEEEIEEEEEIEEEMNMBA...",
  "..............AMNMMCEEEEEEEEEEEECMNMA....",
  "..............AMNMMCEEEEEEEEEEEECMMMA....",
  "...............AMMCCCEEEEEEEEEEECMMBA....",
  "A...............AMBCCCCCCCCCCCCCCMBBA....",
  "AAAA.............ABHHHHHHCCCCCCBBBAA.....",
  ".AHHAAAA........AHHHHHHHHHHHHHHBBA.......",
  "..AHHHHHAAA.AAAAMHHHHHHHHHHHHHHHCCAAA....",
  "..AAHHHHHHHAMOOOONCHHHHHHHHHHHHHHHBBBAA..",
  "....AAHHHHMMNNNNNNMDDKKHHHHHHHHHMCBBBBA..",
  "......AAHHMMMMNNNMMDDDKKKCMOOOONMCBBBBA..",
  "........AABBBBMMMMCDDDDKKKMMNNNNMMCBBBBA.",
  "..........ABBBBBBCCDDDDDKKMMNNNNMMCBBBBA.",
  "..........ABBBBBCCCDDDDDCKKMMMNNMMCBBBBBA",
  "...AAAAAAABBBBBBCCCDDDDDCCKKMMMMMMCBBBBBA",
  "....AGGGGABBBBBBCCCDDDDDCCCKKKKMMKKKKKKBA",
  ".....AAAA.ABBBBBCCCDDDDDCCCCKKKKCKKKKKKBA",
  "..........AFFFBCCCCDDDDDCCCCCKKKCKGGGKKA.",
  "..........AAAFACCCCDDDDDCCCCCCKKCKKKKKA..",
  ".............A.ACCCDDDDDCCCCCCCKCKKKKKA..",
  "...............ACCCDDDDCCCCCCCCCCKKKKKA..",
  "...............ACCCDDCCCAAACCCCCCAAAAAA..",
  "................AACCAAAA...AACCAA........",
  "..................AA.........AA..........",
  ".........................................",
  ".........................................",
  "..................AAAA......AAAA.........",
  "..................ALLA......ALLA.........",
  "..................ALLA......ALLA.........",
  "..................ALLA......ALLA.........",
  ".................AGGGGA.....AFFFAAA......",
  ".................AAAAAA.....AAAAAAA......"
];

// Hand-drawn pixel polygons, in the same 72×72 coordinate system as the front.
const wandererViews = (() => {
  const ink = '#161c29', cavity = '#101722';
  const navy = '#314a6a', blue = '#547a9e', ice = '#81afc5';
  const steelDark = '#536578', steel = '#94a8b6', steelLight = '#d2dce0';
  const cloth = '#343846', leather = '#414b58', buckle = '#aaadb0';
  const gold = '#d6b279', ivory = '#e2d9c9';
  const iris = '#82ced7', glint = '#c4e8e0';

  return {
    side(p, rect, part) {
      part('ribbon', () => {
        p(ink, [[34,37],[22,37],[13,33],[15,38],[22,42],[34,42]]);
        p(gold, [[32,38],[22,38],[16,35],[18,38],[23,41],[32,41]]);
        p(ink, [[30,40],[22,43],[15,44],[19,47],[25,46],[34,43]]);
        p(buckle, [[28,42],[22,44],[18,45],[22,45],[29,43]]);
      });
      part('bootFar', () => {
        p(ink, [[30,58],[34,58],[34,62],[36,62],[36,65],[29,65],[29,62],[30,62]]);
        rect(cloth,31,59,2,4);
        rect(steelDark,30,63,4,1);
      });
      part('bootNear', () => {
        p(ink, [[37,58],[41,58],[41,62],[44,62],[44,65],[36,65],[36,62],[37,62]]);
        rect(leather,38,59,2,4);
        rect(ivory,39,63,4,1);
      });
      part('armFar', () => {
        p(ink, [[39,40],[44,41],[47,44],[47,49],[44,51],[40,50]]);
        p(navy, [[41,41],[44,42],[46,45],[46,48],[43,50],[40,48]]);
        rect(cloth,44,47,2,2);
      });
      part('coat', () => {
        p(ink, [[33,37],[40,38],[43,41],[45,47],[43,52],[42,56],[38,58],[29,56],[28,53],[27,47],[29,42]]);
        p(navy, [[33,38],[39,39],[42,41],[44,47],[42,52],[41,55],[38,57],[30,55],[29,52],[28,47],[30,42]]);
        p(blue, [[33,39],[38,40],[41,43],[42,47],[40,53],[37,56],[33,55],[31,51],[31,44]]);
        p(ice, [[33,41],[36,41],[37,44],[36,49],[36,54],[33,54],[32,50],[32,45]]);
        p(gold, [[31,38],[40,38],[42,40],[39,43],[34,42],[31,40]]);
        p(cloth, [[36,42],[38,42],[34,47],[31,50],[29,50],[29,48],[33,45]]);
        p(ink, [[27,46],[33,46],[35,49],[34,54],[32,56],[26,55],[25,52],[25,48]]);
        p(cloth, [[27,47],[32,47],[34,49],[33,54],[30,55],[26,53],[26,49]]);
        p(leather, [[27,47],[32,47],[33,49],[32,51],[27,51],[26,49]]);
        rect(buckle,28,50,3,1);
      });
      part('armNear', () => {
        p(ink, [[35,41],[40,41],[42,44],[42,47],[44,49],[43,52],[39,52],[37,50],[34,46]]);
        p(navy, [[36,42],[39,42],[41,44],[41,47],[43,49],[42,51],[40,51],[38,49],[35,46]]);
        p(blue, [[36,43],[39,43],[40,45],[39,47],[38,48],[36,46]]);
        p(steelDark, [[35,42],[39,41],[41,43],[40,45],[36,45],[34,44]]);
        rect(steel,36,42,4,1);
        rect(buckle,41,49,2,1);
      });
      part('head', () => {
        p(ink, [[32,18],[39,18],[42,20],[44,23],[45,27],[47,29],[47,36],[45,39],[41,41],[33,41],[29,39],[26,35],[26,25],[28,21]]);
        p(navy, [[33,19],[39,19],[41,21],[43,24],[44,28],[46,29],[46,36],[44,38],[41,40],[33,40],[30,38],[27,35],[27,25],[29,22]]);
        p(blue, [[32,20],[38,21],[39,24],[38,31],[39,38],[36,39],[31,37],[28,34],[28,25],[29,22]]);
        p(steelDark, [[33,19],[39,19],[42,21],[44,24],[45,28],[42,29],[39,26],[34,25],[30,27],[28,26],[30,22]]);
        p(steel, [[33,19],[38,19],[42,21],[44,24],[41,25],[37,24],[32,25],[29,26],[30,23]]);
        p(steelLight, [[33,19],[37,19],[38,21],[34,22],[31,24],[30,24],[31,21]]);
        p(cavity, [[41,26],[43,26],[45,28],[46,30],[46,35],[44,37],[40,37],[39,34],[39,30]]);
        rect(iris,43,31,1,3);
        rect(glint,43,32,1,1);
        p(steelDark, [[34,27],[37,27],[38,29],[37,35],[35,36],[33,35],[33,29]]);
        rect(steel,33,28,1,6);
      });
    },

    back(p, rect, part) {
      part('ribbon', () => {
        p(ink, [[33,37],[45,37],[55,34],[61,31],[59,37],[53,41],[39,42]]);
        p(gold, [[34,38],[45,38],[55,35],[58,34],[57,37],[52,40],[39,41]]);
        p(ink, [[36,39],[47,42],[57,44],[55,47],[48,47],[41,44],[34,43]]);
        p(buckle, [[39,41],[46,43],[53,45],[55,45],[54,46],[48,46],[43,44]]);
      });
      part('bootFar', () => {
        p(ink, [[40,58],[44,58],[44,62],[46,62],[46,65],[39,65],[39,62],[40,62]]);
        rect(cloth,41,59,2,4);
        rect(steelDark,40,63,4,1);
      });
      part('bootNear', () => {
        p(ink, [[29,58],[33,58],[33,62],[35,62],[35,65],[28,65],[28,62],[29,62]]);
        rect(leather,30,59,2,4);
        rect(buckle,29,63,4,1);
      });
      part('armFar', () => {
        p(ink, [[45,40],[49,41],[51,45],[51,49],[48,52],[44,51]]);
        p(navy, [[45,41],[48,42],[50,45],[50,49],[48,51],[45,50]]);
        p(blue, [[46,42],[48,43],[49,46],[48,48],[46,46]]);
        rect(steelDark,48,49,2,1);
      });
      part('coat', () => {
        p(ink, [[29,38],[44,38],[47,42],[47,50],[45,55],[42,57],[37,56],[34,57],[30,56],[26,53],[26,43]]);
        p(navy, [[30,39],[43,39],[46,42],[46,50],[44,54],[42,56],[37,55],[34,56],[30,55],[27,52],[27,43]]);
        p(blue, [[31,40],[42,40],[44,43],[44,47],[42,53],[39,54],[37,52],[37,55],[34,55],[30,54],[28,51],[28,44]]);
        p(ice, [[31,41],[34,41],[33,45],[33,52],[32,54],[30,52],[29,47],[29,44]]);
        p(gold, [[30,38],[43,38],[44,40],[41,42],[31,41],[29,40]]);
        p(cloth, [[42,41],[45,42],[40,46],[35,50],[30,51],[29,49],[34,47]]);
        p(ink, [[24,47],[30,46],[33,48],[33,54],[31,57],[24,56],[22,54],[22,49]]);
        p(cloth, [[24,48],[30,47],[32,49],[32,54],[30,56],[24,55],[23,54],[23,50]]);
        p(leather, [[24,48],[30,48],[31,50],[29,52],[24,52],[23,50]]);
        rect(buckle,25,51,4,1);
      });
      part('armNear', () => {
        p(ink, [[26,40],[30,40],[31,43],[29,49],[26,51],[23,50],[21,48],[22,44]]);
        p(navy, [[26,41],[29,41],[30,43],[28,48],[26,50],[23,49],[22,47],[23,44]]);
        p(blue, [[25,42],[28,42],[29,44],[27,47],[24,48],[23,46]]);
        p(steelDark, [[24,41],[28,40],[30,41],[30,43],[27,45],[23,44]]);
        rect(steel,25,41,4,1);
        rect(buckle,23,48,3,1);
      });
      part('head', () => {
        p(ink, [[34,18],[39,18],[43,20],[46,23],[48,27],[49,32],[48,36],[45,39],[41,41],[31,41],[27,38],[24,34],[24,28],[26,23],[29,20]]);
        p(navy, [[34,19],[39,19],[42,21],[45,23],[47,27],[48,32],[47,36],[44,38],[41,40],[31,40],[28,38],[25,34],[25,28],[27,24],[29,21]]);
        p(blue, [[35,20],[40,21],[44,24],[46,28],[46,33],[43,36],[40,39],[33,39],[29,37],[26,33],[26,28],[28,24],[31,22]]);
        p(ice, [[34,20],[38,20],[38,22],[34,23],[31,26],[29,30],[29,35],[27,33],[26,29],[28,24],[31,21]]);
        p(navy, [[38,23],[41,24],[43,27],[44,32],[42,35],[40,36],[41,31],[40,27],[37,25]]);
        rect(steelDark,28,34,1,3);
        rect(steelDark,45,29,1,5);
      });
    },
  };
})();

const PARTS = ['ribbon', 'bootFar', 'bootNear', 'armFar', 'coat', 'armNear', 'head'];
const CELL = 72;

function front(_, rect, part) {
  const layerAt = (x, y) => y >= 59 ? (x < 36 ? 'bootNear' : 'bootFar') :
    y < 40 && x >= 25 ? 'head' : x < 23 ? 'ribbon' : 'coat';

  for (const layer of PARTS) {
    part(layer, () => {
      frontRows.forEach((row, dy) => {
        for (let dx = 0; dx < row.length; dx++) {
          const x = dx + 11, y = dy + 18, code = row.charCodeAt(dx) - 65;
          if (code >= 0 && layerAt(x, y) === layer) rect(frontColors[code], x, y, 1, 1);
        }
      });
    });
  }
}

function layerPixels(draw) {
  /** @type {Record<string, number[][]>} */
  const layers = {};
  let current;
  const rect = (hex, x, y, w, h) => {
    const color = Number.parseInt(hex.slice(1), 16);
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) current.push([xx, yy, color]);
    }
  };
  const polygon = (hex, points) => {
    const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
    for (let y = Math.min(...ys); y < Math.max(...ys); y++) {
      for (let x = Math.min(...xs); x < Math.max(...xs); x++) {
        const px = x + 0.5, py = y + 0.5;
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const [xi, yi] = points[i], [xj, yj] = points[j];
          if ((yi > py) !== (yj > py) && px < xi + (xj - xi) * (py - yi) / (yj - yi)) inside = !inside;
        }
        if (inside) rect(hex, x, y, 1, 1);
      }
    }
  };
  draw(polygon, rect, (name, paint) => {
    current = layers[name] ??= [];
    paint();
  });
  return layers;
}

// Contact → planted compression → passing. The next three phases exchange
// the load. The offsets move individual short boots, never stretch the shins.
const WALK = [
  { bootNear: [3, 0], bootFar: [-3, 0], armNear: [-2, 0], armFar: [2, -1], ribbon: [-1, -1] },
  { bootNear: [1, 0], bootFar: [-2, -2], armNear: [-1, 0], armFar: [1, -1], coat: [0, 1], head: [1, 1], ribbon: [-2, 0] },
  { bootNear: [-2, 0], bootFar: [0, -3], armNear: [1, -1], armFar: [-1, 0], head: [1, 0], ribbon: [-2, 1] },
  { bootNear: [-3, 0], bootFar: [3, 0], armNear: [2, -1], armFar: [-2, 0], ribbon: [-1, 1] },
  { bootNear: [-2, -2], bootFar: [1, 0], armNear: [1, -1], armFar: [-1, 0], coat: [0, 1], head: [1, 1], ribbon: [-2, 0] },
  { bootNear: [0, -3], bootFar: [-2, 0], armNear: [-1, 0], armFar: [1, -1], head: [1, 0], ribbon: [-2, -1] },
];
const IDLE = [{}, { ribbon: [0, -1] }, { ribbon: [-1, -1], head: [0, 1] }, { ribbon: [-1, 0] }];

function compose(layers, offsets, { combat = false, faceOn = true } = {}) {
  const grid = new Int32Array(CELL * CELL);
  for (const layer of PARTS) {
    if (combat && (layer === 'armNear' || layer === 'armFar')) continue;
    const [dx, dy] = offsets[layer] ?? [0, 0];
    const source = layers[layer] ?? [];
    for (const [x, y, color] of source) {
      // Keep the ribbon anchored at the knot while the loose tips lag behind.
      const tip = faceOn ? x < 23 : x > 48;
      const shift = layer !== 'ribbon' || tip;
      grid[(y + (shift ? dy : 0)) * CELL + x + (shift ? dx : 0)] = color;
    }
  }
  const runs = [];
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL;) {
      const color = grid[y * CELL + x];
      let end = x + 1;
      while (end < CELL && grid[y * CELL + end] === color) end++;
      if (color) runs.push(Object.freeze([x, y, end - x, color]));
      x = end;
    }
  }
  return Object.freeze(runs);
}

const frames = Object.fromEntries(Object.entries({ front, ...wandererViews }).map(([view, draw]) => {
  const layers = layerPixels(draw);
  const profile = view === 'side';
  const settings = { faceOn: view !== 'back' };
  return [view, {
    idle: IDLE.map(offsets => compose(layers, offsets, settings)),
    walk: WALK.map(offsets => compose(layers, profile ? offsets : {
      ...offsets,
      bootNear: [0, offsets.bootNear[1]], bootFar: [0, offsets.bootFar[1]],
      head: [0, offsets.head?.[1] ?? 0],
    }, settings)),
    combat: [compose(layers, {}, { ...settings, combat: true })],
  }];
}));

/** Returns [x, y, width, RGB] runs, already composed back to front. */
export function getWandererFrame(view, action = 'idle', frame = 0) {
  const viewFrames = Object.hasOwn(frames, view) ? frames[view] : frames.front;
  const poses = Object.hasOwn(viewFrames, action) ? viewFrames[action] : viewFrames.idle;
  const phase = Number.isFinite(frame) ? Math.floor(frame) : 0;
  return poses[((phase % poses.length) + poses.length) % poses.length];
}
