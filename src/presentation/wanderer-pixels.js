// 72×72 production pixel coordinates, sole (36, 65). The neutral front is
// the original revision3/lineup.svg (#hero0), with one symbol per native pixel.
const frontColors = ["#161c29","#314a6a","#547a9e","#81afc5","#101722","#e2d9c9","#aaadb0","#efa43b","#82ced7","#c4e8e0","#343846","#414b58","#536578","#94a8b6","#d2dce0"];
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
  const ink = '#141820', cavity = '#101721';
  const navy = '#263953', blue = '#47617c', ice = '#7b92a8';
  const steelDark = '#495864';
  const cloth = '#2d3038', leather = '#564237', buckle = '#b17845';
  const copper = '#ca7047', copperLight = '#e68d5c', ivory = '#e4ddce';
  const iris = '#67d8c5';

  return {
    side(p, rect, part) {
      part('mantle', () => {
        // The folded chart forms a short garment edge, with no separate case
        // below it. This shoulder layer follows the torso behind the near arm.
        p(ink, [[16,35],[22,35],[27,39],[30,43],[30,47],[27,48],[23,45],[19,41],[16,38]]);
        p(ivory, [[17,36],[21,36],[25,39],[28,43],[29,46],[27,47],[24,44],[20,40],[17,38]]);
        p(buckle, [[25,38],[28,39],[30,41],[29,43],[26,42],[24,40]]);
        rect(iris, 22, 42, 2, 1);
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
        p(cloth, [[37,41],[39,42],[35,47],[31,50],[29,50],[29,48],[33,45]]);
        p(ink, [[26,37],[31,38],[33,40],[31,42],[27,41],[25,39]]);
        p(copper, [[27,38],[30,39],[32,40],[30,41],[27,40],[26,39]]);
        rect(copperLight, 28, 39, 2, 1);
      });
      part('armNear', () => {
        p(ink, [[33,39],[37,38],[41,40],[43,43],[40,46],[35,45],[32,42]]);
        p(buckle, [[34,40],[37,39],[40,41],[41,43],[39,45],[35,44],[33,42]]);
        rect(copperLight,35,40,3,1);
        p(ink, [[35,41],[40,41],[42,44],[42,47],[44,49],[43,52],[39,52],[37,50],[34,46]]);
        p(navy, [[36,42],[39,42],[41,44],[41,47],[43,49],[42,51],[40,51],[38,49],[35,46]]);
        p(blue, [[36,43],[39,43],[40,45],[39,47],[38,48],[36,46]]);
        p(steelDark, [[35,42],[39,41],[41,43],[40,45],[36,45],[34,44]]);
        rect(ice,36,42,4,1);
        rect(buckle,41,49,2,1);
      });
      part('head', () => {
        p(ink, [[22,30],[17,27],[13,22],[20,24],[16,20],[24,22],[25,18],[30,20],[34,17],[40,18],[43,21],[45,25],[46,29],[46,34],[43,38],[39,40],[32,40],[27,38],[23,34]]);
        p(navy, [[24,30],[19,27],[17,23],[23,25],[20,22],[25,24],[27,20],[31,21],[34,18],[39,20],[42,23],[44,27],[45,31],[44,34],[42,37],[38,39],[32,39],[28,37],[25,33]]);
        p(blue, [[24,27],[21,25],[23,25],[21,23],[26,24],[28,21],[31,22],[34,19],[37,20],[39,22],[41,25],[39,27],[34,25],[29,26]]);
        p(ice, [[25,24],[28,24],[28,22],[31,22],[34,19],[37,20],[39,23],[34,23],[30,24]]);
        p(steelDark, [[37,25],[41,25],[44,28],[45,31],[43,34],[40,35],[38,32]]);
        p(cavity, [[40,28],[43,29],[45,31],[45,34],[42,37],[39,35],[39,31]]);
        p(ivory, [[41,30],[43,30],[44,32],[44,34],[42,36],[40,35],[40,32]]);
        rect(cavity,40,31,5,4);
        rect(iris,41,32,4,2);
        rect(iris,45,32,1,1);
      });
    },

    back(p, rect, part) {
      part('mantle', () => {
        p(ink, [[52,35],[44,35],[41,38],[41,42],[45,45],[54,45],[56,43],[55,39],[54,36]]);
        p(ivory, [[52,36],[45,36],[42,38],[42,41],[45,43],[53,44],[54,42],[54,39],[53,37]]);
        rect(ivory, 43, 39, 10, 3);
        p(buckle, [[54,39],[48,39],[45,40],[46,41],[51,40],[54,40]]);
        rect(iris, 51, 42, 2, 1);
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
        p(copper, [[30,38],[43,38],[44,40],[41,42],[31,41],[29,40]]);
        p(copperLight, [[31,38],[40,38],[41,39],[35,40],[31,39]]);
        p(cloth, [[42,41],[45,42],[40,46],[35,50],[30,51],[29,49],[34,47]]);
        p(ink, [[46,37],[41,38],[39,40],[41,42],[45,41],[47,39]]);
        p(copper, [[45,38],[42,39],[40,40],[42,41],[45,40],[46,39]]);
        rect(copperLight, 42, 39, 2, 1);
      });
      part('armNear', () => {
        p(ink, [[26,40],[30,40],[31,43],[29,49],[26,51],[23,50],[21,48],[22,44]]);
        p(navy, [[26,41],[29,41],[30,43],[28,48],[26,50],[23,49],[22,47],[23,44]]);
        p(blue, [[25,42],[28,42],[29,44],[27,47],[24,48],[23,46]]);
        p(steelDark, [[24,41],[28,40],[30,41],[30,43],[27,45],[23,44]]);
        rect(ice,25,41,4,1);
        rect(buckle,23,48,3,1);
      });
      part('head', () => {
        p(ink, [[39,17],[34,16],[35,14],[31,18],[27,17],[22,20],[19,24],[17,29],[18,34],[21,38],[25,40],[35,40],[42,38],[47,34],[50,29],[54,27],[58,22],[51,24],[55,20],[47,22],[45,18],[40,20]]);
        p(navy, [[39,18],[34,17],[35,15],[32,19],[27,18],[23,21],[20,25],[18,29],[19,34],[22,37],[26,39],[35,39],[42,37],[46,33],[49,29],[53,27],[56,23],[50,25],[53,21],[47,23],[45,19],[40,21]]);
        p(blue, [[37,19],[33,18],[33,17],[30,20],[26,19],[23,23],[21,27],[21,32],[24,36],[28,38],[35,38],[41,36],[45,32],[47,28],[50,26],[46,26],[43,24],[39,24]]);
        p(ice, [[36,19],[33,18],[30,20],[27,20],[24,23],[22,27],[22,32],[25,34],[27,29],[30,25],[35,23]]);
        rect(steelDark,28,34,1,3);
        rect(steelDark,45,29,1,5);
      });
    },
  };
})();

const PARTS = ['mantle', 'ribbon', 'bootFar', 'bootNear', 'armFar', 'coat', 'armNear', 'head'];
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
// A readied bow shifts the shoulders toward the grip and settles the coat,
// giving the equipped ranged weapon a distinct rest silhouette.
const BOW_IDLE = [
  { armNear: [2, 0], armFar: [0, -1], coat: [0, 1], ribbon: [-1, 0] },
  { armNear: [2, -1], armFar: [-1, -1], coat: [0, 1], head: [0, 1], ribbon: [-2, 0] },
  { armNear: [1, -1], armFar: [-1, 0], coat: [1, 1], head: [0, 1], ribbon: [-2, 1] },
  { armNear: [1, 0], armFar: [0, -1], coat: [0, 0], head: [-1, 0], ribbon: [-1, 1] },
];
const BOW_ACTION_POSES = {
  bowLight1: [
    { bootNear: [0, 0], bootFar: [0, 0], coat: [-1, 0], head: [-1, 0], ribbon: [-1, 0] },
    { bootNear: [1, 0], bootFar: [-1, -1], coat: [-2, 1], head: [-2, 0], ribbon: [-3, -1] },
    { bootNear: [2, 0], bootFar: [-2, -1], coat: [-3, 2], head: [-3, 1], ribbon: [-5, -2] },
    { bootNear: [3, 0], bootFar: [-2, 0], coat: [1, 1], head: [1, 0], ribbon: [-4, 2] },
    { bootNear: [2, 0], bootFar: [-1, 0], coat: [3, 1], head: [2, 1], ribbon: [-6, 2] },
    { bootNear: [1, 0], bootFar: [0, 0], coat: [0, 1], head: [0, 1], ribbon: [-2, 1] },
  ],
  bowLight2: [
    { bootNear: [-1, 0], bootFar: [1, 0], coat: [-1, 0], head: [-1, 0], ribbon: [-2, 0] },
    { bootNear: [0, 0], bootFar: [0, -1], coat: [-2, 1], head: [-2, 1], ribbon: [-4, -1] },
    { bootNear: [2, 0], bootFar: [-2, -1], coat: [-4, 2], head: [-3, 1], ribbon: [-6, -2] },
    { bootNear: [4, 0], bootFar: [-3, 0], coat: [2, 0], head: [2, 0], ribbon: [-7, 1] },
    { bootNear: [3, 0], bootFar: [-2, 0], coat: [4, 1], head: [3, 1], ribbon: [-8, 2] },
    { bootNear: [1, 0], bootFar: [1, 0], coat: [-1, 1], head: [-1, 0], ribbon: [-2, 2] },
  ],
  bowAir: [
    { bootNear: [1, -1], bootFar: [-1, -2], coat: [-1, -1], head: [-1, 0], ribbon: [-3, -1] },
    { bootNear: [3, -3], bootFar: [-2, -4], coat: [-2, -1], head: [-2, 0], ribbon: [-5, -2] },
    { bootNear: [4, -5], bootFar: [-3, -3], coat: [-3, -2], head: [-2, -1], ribbon: [-6, -3] },
    { bootNear: [4, -4], bootFar: [-3, -1], coat: [1, -1], head: [1, 0], ribbon: [-5, 1] },
    { bootNear: [2, -2], bootFar: [-1, 0], coat: [2, 0], head: [2, 0], ribbon: [-6, 2] },
    { bootNear: [1, -1], bootFar: [0, 0], coat: [0, 1], head: [0, 1], ribbon: [-2, 2] },
  ],
  bowHeavy: [
    { bootNear: [-1, 0], bootFar: [1, 0], coat: [-1, 0], head: [-1, 0], ribbon: [-1, 0] },
    { bootNear: [0, 0], bootFar: [-1, -1], coat: [-2, 1], head: [-2, 0], ribbon: [-3, -1] },
    { bootNear: [1, 0], bootFar: [-2, -1], coat: [-3, 2], head: [-3, 1], ribbon: [-5, -2] },
    { bootNear: [3, 0], bootFar: [-3, -1], coat: [-4, 3], head: [-4, 1], ribbon: [-7, -3] },
    { bootNear: [4, 0], bootFar: [-4, 0], coat: [-5, 3], head: [-4, 1], ribbon: [-8, -3] },
    { bootNear: [5, 0], bootFar: [-4, 0], coat: [1, 1], head: [1, 0], ribbon: [-5, 2] },
    { bootNear: [3, 0], bootFar: [-2, 0], coat: [4, 2], head: [3, 1], ribbon: [-8, 3] },
    { bootNear: [1, 0], bootFar: [1, 0], coat: [-1, 1], head: [-1, 1], ribbon: [-2, 2] },
  ],
};
const ACTION_POSES = {
  ...BOW_ACTION_POSES,
  light1Windup: [
    { bootNear: [0, 0], bootFar: [0, 0], coat: [-1, 0], head: [-1, 0], ribbon: [-1, 0] },
    { bootNear: [1, 0], bootFar: [-1, 0], coat: [-2, 1], head: [-2, 1], ribbon: [-3, -1] },
    { bootNear: [2, 0], bootFar: [-2, 0], coat: [-2, 2], head: [-3, 1], ribbon: [-4, -1] },
  ],
  light1Strike: [
    { bootNear: [2, 0], bootFar: [-1, 0], coat: [1, 1], head: [1, 0], ribbon: [-3, 1] },
    { bootNear: [4, 0], bootFar: [-3, 0], coat: [3, 0], head: [2, 0], ribbon: [-5, 1] },
    { bootNear: [5, 0], bootFar: [-3, 0], coat: [4, 1], head: [3, 0], ribbon: [-6, 2] },
  ],
  light1Recovery: [
    { bootNear: [3, 0], bootFar: [-2, 0], coat: [3, 1], head: [2, 1], ribbon: [-5, 2] },
    { bootNear: [2, 0], bootFar: [-1, 0], coat: [1, 2], head: [0, 1], ribbon: [-3, 2] },
    { bootNear: [1, 0], bootFar: [0, 0], coat: [0, 1], head: [-1, 1], ribbon: [-1, 1] },
  ],
  light2Windup: { bootNear: [-2, 0], bootFar: [2, 0], coat: [-2, 1], head: [-2, 1], ribbon: [-1, -2] },
  light2Strike: [
    { bootNear: [0, 0], bootFar: [-2, 0], coat: [2, 1], head: [1, 0], ribbon: [-3, 1] },
    { bootNear: [2, 0], bootFar: [-2, 0], coat: [4, 0], head: [3, 0], ribbon: [-5, 1] },
    { bootNear: [4, 0], bootFar: [-3, 0], coat: [5, 1], head: [4, 1], ribbon: [-7, 2] },
  ],
  light2Recovery: { bootNear: [0, 0], bootFar: [1, 0], coat: [-1, 2], head: [-1, 1], ribbon: [-1, 2] },
  heavyWindup: [
    { bootNear: [-1, 0], bootFar: [1, 0], coat: [-1, 0], head: [-1, 0], ribbon: [-1, 0] },
    { bootNear: [1, 0], bootFar: [-2, 0], coat: [-2, 1], head: [-2, 0], ribbon: [-3, -1] },
    { bootNear: [3, 0], bootFar: [-4, 0], coat: [-3, 2], head: [-3, 1], ribbon: [-5, -2] },
  ],
  heavyStrike: [
    { bootNear: [2, 0], bootFar: [-2, 0], coat: [0, 1], head: [0, 0], ribbon: [-4, 1] },
    { bootNear: [4, 0], bootFar: [-3, 0], coat: [3, 1], head: [2, 0], ribbon: [-6, 1] },
    { bootNear: [6, 0], bootFar: [-4, 0], coat: [5, 2], head: [4, 1], ribbon: [-8, 2] },
  ],
  heavyRecovery: [
    { bootNear: [5, 0], bootFar: [-4, 0], coat: [5, 3], head: [4, 2], ribbon: [-8, 3] },
    { bootNear: [3, 0], bootFar: [-2, 0], coat: [2, 3], head: [1, 2], ribbon: [-4, 2] },
    { bootNear: [0, 0], bootFar: [1, 0], coat: [-1, 1], head: [-1, 1], ribbon: [-1, 1] },
  ],
  airWindup: { bootNear: [2, -2], bootFar: [-2, -3], coat: [-1, -1], head: [-1, 0], ribbon: [-4, -1] },
  airStrike: { bootNear: [3, -4], bootFar: [-2, -2], coat: [2, -1], head: [2, 0], ribbon: [-5, 1] },
  airRecovery: { bootNear: [0, -1], bootFar: [0, -2], coat: [0, 0], head: [0, 0], ribbon: [-2, 2] },
  // Five parry beats: raise, set, hold, recoil, and recover.
  parry: [
    { bootNear: [-1, 0], bootFar: [1, 0], coat: [-2, 0], head: [-1, 0], ribbon: [-2, 0] },
    { bootNear: [-1, 0], bootFar: [1, 0], coat: [-2, 1], head: [-2, 0], ribbon: [-3, -1] },
    { bootNear: [0, 0], bootFar: [1, 0], coat: [-1, 1], head: [-1, 1], ribbon: [-4, 0] },
    { bootNear: [1, 0], bootFar: [0, 0], coat: [1, 1], head: [1, 1], ribbon: [-2, 1] },
    { bootNear: [0, 0], bootFar: [1, 0], coat: [0, 1], head: [0, 1], ribbon: [-1, 1] },
  ],
  dodge: [
    { bootNear: [0, 0], bootFar: [0, 0], coat: [-1, 2], head: [-1, 1], ribbon: [-2, 0] },
    { bootNear: [-2, 0], bootFar: [1, 0], coat: [1, 4], head: [1, 3], ribbon: [-4, 1] },
    { bootNear: [1, 0], bootFar: [-1, 0], coat: [3, 4], head: [2, 4], ribbon: [-6, 2] },
    { bootNear: [4, 0], bootFar: [-3, 0], coat: [5, 2], head: [3, 1], ribbon: [-8, 1] },
    { bootNear: [2, 0], bootFar: [-2, 0], coat: [2, 1], head: [1, 0], ribbon: [-4, 1] },
    { bootNear: [0, 0], bootFar: [0, 0], coat: [0, 1], head: [-1, 0], ribbon: [-1, 1] },
  ],
  // Four hurt beats: impact, recoil, catch, and return.
  hurt: [
    { bootNear: [-1, 0], bootFar: [1, 0], coat: [-2, 1], head: [-4, 1], ribbon: [3, 1] },
    { bootNear: [-1, 0], bootFar: [1, 0], coat: [-3, 2], head: [-5, 2], ribbon: [4, 2] },
    { bootNear: [0, 0], bootFar: [1, 0], coat: [-2, 1], head: [-3, 1], ribbon: [2, 1] },
    { bootNear: [0, 0], bootFar: [1, 0], coat: [-1, 0], head: [-1, 0], ribbon: [0, 0] },
  ],
  jumpRise: { bootNear: [2, -2], bootFar: [-2, -4], coat: [0, -1], head: [0, 0], ribbon: [-4, -1] },
  jumpFall: { bootNear: [2, 0], bootFar: [-2, -1], coat: [0, 1], head: [0, 0], ribbon: [-3, 1] },
};

function compose(layers, offsets, { combat = false, faceOn = true } = {}) {
  const grid = new Int32Array(CELL * CELL);
  for (const layer of PARTS) {
    if (combat && (layer === 'armNear' || layer === 'armFar')) continue;
    const [dx, dy] = layer === 'mantle'
      ? offsets.coat ?? [0, 0]
      : offsets[layer] ?? [0, 0];
    const source = layers[layer] ?? [];
    for (const [x, y, color] of source) {
      // Keep loose ribbon tips lagging while the shoulder mantle follows the torso.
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
  const actionFrames = profile
    ? Object.fromEntries(Object.entries(ACTION_POSES).map(([action, keyframes]) => [
      action, (Array.isArray(keyframes) ? keyframes : [keyframes])
        .map(offsets => compose(layers, offsets, { ...settings, combat: true })),
    ]))
    : {};
  return [view, {
    idle: IDLE.map(offsets => compose(layers, offsets, settings)),
    bowIdle: profile
      ? BOW_IDLE.map(offsets => compose(layers, offsets, settings))
      : IDLE.map(offsets => compose(layers, offsets, settings)),
    walk: WALK.map(offsets => compose(layers, profile ? offsets : {
      ...offsets,
      bootNear: [0, offsets.bootNear[1]], bootFar: [0, offsets.bootFar[1]],
      head: [0, offsets.head?.[1] ?? 0],
    }, settings)),
    combat: [compose(layers, {}, { ...settings, combat: true })],
    ...actionFrames,
  }];
}));

/** Returns the authored sequence length, including repeated held poses. */
export function getWandererFrameCount(view, action = 'idle') {
  const viewFrames = Object.hasOwn(frames, view) ? frames[view] : frames.front;
  return (Object.hasOwn(viewFrames, action) ? viewFrames[action] : viewFrames.idle).length;
}

/** Returns [x, y, width, RGB] runs, already composed back to front. */
export function getWandererFrame(view, action = 'idle', frame = 0) {
  const viewFrames = Object.hasOwn(frames, view) ? frames[view] : frames.front;
  const poses = Object.hasOwn(viewFrames, action) ? viewFrames[action] : viewFrames.idle;
  const phase = Number.isFinite(frame) ? Math.floor(frame) : 0;
  const index = Object.hasOwn(ACTION_POSES, action)
    ? Math.max(0, Math.min(poses.length - 1, phase))
    : ((phase % poses.length) + poses.length) % poses.length;
  return poses[index];
}
