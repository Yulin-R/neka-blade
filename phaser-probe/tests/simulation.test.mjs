import assert from "node:assert/strict";
import test from "node:test";
import { FixedStepClock } from "../simulation.js";

function runAtRenderRate(renderHz) {
  const clock = new FixedStepClock();
  const state = {
    x: 0,
    y: 0,
    velocityY: 0,
    ticks: 0,
  };
  const frameCount = renderHz * 2;

  for (let frame = 0; frame < frameCount; frame += 1) {
    clock.advance(1000 / renderHz, (stepSeconds) => {
      state.ticks += 1;
      state.x += (state.ticks <= 60 ? 120 : -60) * stepSeconds;
      state.velocityY += 900 * stepSeconds;
      state.y += state.velocityY * stepSeconds;
    });
  }

  return state;
}

test("the same two seconds of input produce the same 60 Hz simulation state", () => {
  const states = [30, 60, 120].map(runAtRenderRate);

  assert.deepEqual(states[1], states[0]);
  assert.deepEqual(states[2], states[0]);
  assert.equal(states[0].ticks, 120);
});

test("a long render stall is bounded and reports discarded simulation time", () => {
  const clock = new FixedStepClock();
  let stepCount = 0;

  const result = clock.advance(200, () => {
    stepCount += 1;
  });

  assert.equal(stepCount, 5);
  assert.equal(result.steps, 5);
  assert.ok(result.droppedMilliseconds >= 99);
  assert.ok(result.alpha >= 0 && result.alpha < 1);
});
