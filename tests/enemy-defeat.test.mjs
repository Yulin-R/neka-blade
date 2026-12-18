import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.Phaser = { Scene: class {} };
const { ExpeditionScene } = await import('../src/scenes/expedition-scene.js');

function setup(facing = 1, hitSourceSide) {
  const rectangles = [];
  let style;
  const graphics = {
    clear() { rectangles.length = 0; return this; },
    fillStyle(color, alpha) { style = { color, alpha }; return this; },
    fillRect(x, y, width, height) {
      rectangles.push({ x, y, width, height, ...style });
      return this;
    },
  };
  for (const method of ['lineStyle', 'beginPath', 'moveTo', 'lineTo', 'strokePath']) {
    graphics[method] = () => graphics;
  }
  const label = { setText() { return this; }, setPosition() { return this; } };
  const enemy = {
    state: { enemyId: 'pursuer-a', x: 430, y: 454, direction: facing, phase: 'dead' },
    combat: { alive: false, health: 0 },
    definition: { name: '追击者' },
    typeId: 'pursuer',
    defeatedAt: 30,
    hitSourceSide,
  };
  const scene = new ExpeditionScene();
  Object.assign(scene, {
    enemyArt: graphics,
    enemyWarning: { clear() {} },
    enemyLabels: new Map([[enemy.state.enemyId, label]]),
    enemies: [enemy],
    roomNumber: 1,
    metrics: { simulationTicks: enemy.defeatedAt },
  });
  return { scene, enemy, rectangles };
}

function draw(sample, age) {
  sample.scene.metrics.simulationTicks = sample.enemy.defeatedAt + age;
  const before = structuredClone(sample.enemy);
  sample.scene.drawEnemy();
  assert.deepEqual(sample.enemy, before, 'drawing never changes enemy state or death settlement');
  return sample.rectangles.map(rectangle => ({ ...rectangle }));
}

function rectangleWithColor(rectangles, color) {
  const rectangle = rectangles.find(value => value.color === color);
  assert.ok(rectangle, 'expected enemy body part to be drawn');
  return rectangle;
}

const centerX = rectangle => rectangle.x + rectangle.width / 2;

for (const facing of [-1, 1]) {
  for (const fromFront of [false, true]) {
    test(`defeat falls away from a ${fromFront ? 'front' : 'rear'} hit while facing ${facing}`, () => {
      const sourceSide = fromFront ? facing : -facing;
      const sample = setup(facing, sourceSide);
      const start = draw(sample, 0);
      const collapsed = draw(sample, 5);
      for (const color of [0x543d39, 0x806b56]) {
        const displacement = centerX(rectangleWithColor(collapsed, color))
          - centerX(rectangleWithColor(start, color));
        assert.equal(Math.sign(displacement), -sourceSide, 'body and head fall away from the hit');
      }
      const head = rectangleWithColor(collapsed, 0x806b56);
      const eye = rectangleWithColor(collapsed, 0xb85e4d);
      assert.equal(Math.sign(centerX(eye) - centerX(head)), facing,
        'the face keeps its original direction while falling');
    });
  }
}

test('a defeat without recorded source falls opposite its facing', () => {
  for (const facing of [-1, 1]) {
    const sample = setup(facing);
    const start = rectangleWithColor(draw(sample, 0), 0x543d39);
    const collapsed = rectangleWithColor(draw(sample, 5), 0x543d39);
    assert.equal(Math.sign(centerX(collapsed) - centerX(start)), -facing);
  }
});

test('defeat holds an opaque collapsed pose before fading within its original lifetime', () => {
  const sample = setup(1, -1);
  for (const age of [0, 5, 8]) {
    const rectangles = draw(sample, age);
    for (const color of [0x543d39, 0x806b56, 0xb85e4d]) {
      assert.equal(rectangleWithColor(rectangles, color).alpha, 1,
        `body and face stay opaque at age ${age}`);
    }
  }
  const middle = rectangleWithColor(draw(sample, 13), 0x543d39);
  const last = rectangleWithColor(draw(sample, 17), 0x543d39);
  assert.equal(middle.alpha, 0.5);
  assert.ok(last.alpha > 0 && last.alpha < middle.alpha, 'the last visible tick fades further');
  assert.deepEqual(draw(sample, 18), [], 'nothing remains after the existing 18 tick lifetime');
  assert.deepEqual(draw(sample, -1), [], 'the defeat cue cannot appear before the kill tick');
});
