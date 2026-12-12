import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "../..");
const serverPath = path.resolve(scriptDirectory, "../server.mjs");
const evidenceDirectory = process.env.NEKA_EVIDENCE_ROOT
  ? path.resolve(process.env.NEKA_EVIDENCE_ROOT)
  : path.join(projectRoot, "evidence", "dev-loop-20261211");

async function startServer() {
  const server = spawn(process.execPath, [serverPath], {
    cwd: projectRoot,
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  server.stdout.setEncoding("utf8");
  server.stderr.setEncoding("utf8");
  server.stdout.on("data", (chunk) => { output += chunk; });
  server.stderr.on("data", (chunk) => { output += chunk; });
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const match = output.match(/PHASER_PROBE_PORT=([0-9]+)/);
    if (match) return { server, url: "http://127.0.0.1:" + match[1] + "/" };
    if (server.exitCode !== null) throw new Error("Probe server exited before listening: " + output);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  server.kill();
  throw new Error("Probe server did not start in time: " + output);
}

let server;
let browser;
try {
  const started = await startServer();
  server = started.server;
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto(started.url);
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => window.__phaserProbe?.ready === true);
  assert.equal(await page.evaluate(() => window.__phaserProbe.version), "4.2.1");

  const rateCheck = await page.evaluate(() => window.__phaserProbe.runRenderRateScenarios());
  console.log("PASS: real Phaser Arcade render-rate scenarios");
  assert.equal(rateCheck.passed, true, JSON.stringify(rateCheck));
  assert.deepEqual(rateCheck.renderRates, [30, 60, 120]);
  assert.deepEqual(rateCheck.results[1], rateCheck.results[0]);
  assert.deepEqual(rateCheck.results[2], rateCheck.results[0]);
  const hitboxBoundaries = await page.evaluate(() => window.__phaserProbe.runHitboxBoundaryChecks());
  assert.deepEqual(hitboxBoundaries, { entityBodyEdgeOnly: true, attackHitsEntityBody: true, attackHitsHurtbox: true });
  const swing = rateCheck.results[0].oneHitPerSwing;
  assert.equal(swing.attackCount, 1);
  assert.equal(swing.playerHits, 1);
  assert.equal(swing.targetHealth, 2);
  assert.ok(swing.hitStopTicks > 0);
  const sameTick = rateCheck.results[0].sameTickKill;
  assert.equal(sameTick.playerHits, 1);
  assert.equal(sameTick.targetHealth, 0);
  assert.equal(sameTick.receivedHits, 0);
  assert.equal(sameTick.physicsSteps + sameTick.hitStopTicks, sameTick.simulationTicks);
  assert.equal(sameTick.jumpCount, 1);
  assert.ok(sameTick.platformLandings > 0);

  await page.waitForFunction(() => window.__phaserProbe.getMetrics()?.grounded === true);
  const initialPosition = await page.evaluate(() => window.__phaserProbe.getMetrics().playerPosition.x);
  await page.keyboard.down("d");
  await page.waitForFunction((start) => window.__phaserProbe.getMetrics().playerPosition.x > start + 100, initialPosition);
  const attackPosition = await page.evaluate(() => window.__phaserProbe.getMetrics().playerPosition.x);
  await page.keyboard.up("d");
  await page.keyboard.down("j");
  await page.waitForFunction(() => window.__phaserProbe.getMetrics().playerHits === 1);
  await page.waitForFunction(() => {
    const metrics = window.__phaserProbe.getMetrics();
    return metrics.hitStopTicks >= 2 && metrics.hitStopRemaining === 0;
  });
  const heldAttack = await page.evaluate(() => window.__phaserProbe.getMetrics());
  assert.equal(heldAttack.attackCount, 1, "a held attack key must create one swing");
  assert.equal(heldAttack.playerHits, 1, "one swing may hit a target only once");
  await page.keyboard.up("j");
  console.log("PASS: live movement, attack and hit stop");

  await page.keyboard.down("p");
  await page.waitForFunction(() => window.__phaserProbe.getRuntime().paused);
  await page.keyboard.up("p");
  const pausedTicks = await page.evaluate(() => window.__phaserProbe.getMetrics().simulationTicks);
  const pauseDeadline = await page.evaluate(() => performance.now() + 180);
  await page.waitForFunction((deadline) => performance.now() >= deadline, pauseDeadline);
  assert.equal(await page.evaluate(() => window.__phaserProbe.getMetrics().simulationTicks), pausedTicks);
  await page.keyboard.down("p");
  await page.waitForFunction(() => !window.__phaserProbe.getRuntime().paused);
  await page.keyboard.up("p");
  await page.waitForFunction((ticks) => window.__phaserProbe.getMetrics().simulationTicks > ticks, pausedTicks);
  console.log("PASS: manual pause and resume");
  const hitStopPause = await page.evaluate(() => {
    window.__phaserProbe.setHitStopTicksForTest(3);
    window.__phaserProbe.setPause("manual", true);
    const before = window.__phaserProbe.getMetrics();
    const paused = window.__phaserProbe.simulateRenderDelta(200);
    const during = window.__phaserProbe.getMetrics();
    window.__phaserProbe.setPause("manual", false);
    const resumeBarrier = window.__phaserProbe.simulateRenderDelta(200);
    const afterBarrier = window.__phaserProbe.getMetrics();
    const firstTick = window.__phaserProbe.simulateRenderDelta(1000 / 60);
    const afterFirstTick = window.__phaserProbe.getMetrics();
    window.__phaserProbe.setHitStopTicksForTest(0);
    return { before, paused, during, resumeBarrier, afterBarrier, firstTick, afterFirstTick };
  });
  assert.equal(hitStopPause.before.hitStopRemaining, 3);
  assert.equal(hitStopPause.paused.steps, 0);
  assert.equal(hitStopPause.during.hitStopRemaining, 3);
  assert.equal(hitStopPause.resumeBarrier.steps, 0);
  assert.equal(hitStopPause.afterBarrier.hitStopRemaining, 3);
  assert.equal(hitStopPause.firstTick.steps, 1);
  assert.equal(hitStopPause.afterFirstTick.hitStopRemaining, 2);

  const focusReport = await page.evaluate(() => {
    window.dispatchEvent(new Event("blur"));
    const paused = window.__phaserProbe.getRuntime().paused;
    const ticksAtBlur = window.__phaserProbe.getMetrics().simulationTicks;
    const pausedAdvance = window.__phaserProbe.simulateRenderDelta(200);
    const ticksAfterPauseAttempt = window.__phaserProbe.getMetrics().simulationTicks;
    window.dispatchEvent(new Event("focus"));
    const resumeBarrier = window.__phaserProbe.simulateRenderDelta(200);
    const ticksAfterResumeBarrier = window.__phaserProbe.getMetrics().simulationTicks;
    const nextFrame = window.__phaserProbe.simulateRenderDelta(1000 / 60);
    return { paused, ticksAtBlur, pausedAdvance, ticksAfterPauseAttempt, resumeBarrier, ticksAfterResumeBarrier, nextFrame };
  });
  assert.equal(focusReport.paused, true);
  assert.equal(focusReport.ticksAfterPauseAttempt, focusReport.ticksAtBlur);
  assert.equal(focusReport.pausedAdvance.steps, 0);
  assert.equal(focusReport.resumeBarrier.steps, 0);
  assert.equal(focusReport.ticksAfterResumeBarrier, focusReport.ticksAtBlur);
  assert.ok(focusReport.nextFrame.steps <= 1);
  console.log("PASS: blur and no-backlog recovery");

  const overload = await page.evaluate(() => {
    const before = window.__phaserProbe.getMetrics();
    const result = window.__phaserProbe.simulateRenderDelta(200);
    const after = window.__phaserProbe.getMetrics();
    return { result, ticks: after.simulationTicks - before.simulationTicks, physicsSteps: after.physicsSteps - before.physicsSteps };
  });
  assert.equal(overload.result.steps, 5);
  assert.equal(overload.ticks, 5);
  assert.equal(overload.physicsSteps, 5);
  assert.ok(overload.result.droppedMilliseconds >= 99);
  console.log("PASS: bounded overload and exact physics step count");

  const runtimeBefore = await page.evaluate(() => window.__phaserProbe.getRuntime());
  await page.evaluate(() => window.__phaserProbe.restartScene());
  await page.waitForFunction((creates) => window.__phaserProbe.getRuntime().sceneCreates === creates + 1, runtimeBefore.sceneCreates);
  console.log("PASS: scene restart call resolved");
  await page.waitForFunction(() => window.__phaserProbe.getMetrics() !== null);
  const runtimeAfter = await page.evaluate(() => window.__phaserProbe.getRuntime());
  assert.equal(runtimeAfter.sceneCreates, runtimeBefore.sceneCreates + 1);
  assert.equal(runtimeAfter.globalListeners, runtimeBefore.globalListeners);
  assert.equal(runtimeAfter.worldStepListeners, runtimeBefore.worldStepListeners);
  assert.equal(runtimeAfter.worldStepListeners, 1);

  await page.waitForFunction(() => window.__phaserProbe.getMetrics()?.grounded === true);
  await page.evaluate(() => window.__phaserProbe.prepareHitboxScreenshot());
  const runtimeIdentity = await page.evaluate(() => ({ browser: navigator.userAgent, viewport: { width: innerWidth, height: innerHeight } }));
  await mkdir(evidenceDirectory, { recursive: true });
  await page.screenshot({ path: path.join(evidenceDirectory, "t01-phaser-probe-hitboxes.png"), fullPage: true });
  await writeFile(path.join(evidenceDirectory, "t01-phaser-probe.json"), JSON.stringify({
    phaserVersion: await page.evaluate(() => window.__phaserProbe.version),
    runtime: runtimeIdentity,
    renderRateScenarios: rateCheck,
    hitboxBoundaries,
    heldAttack,
    hitStopPause,
    attackPosition,
    focusRecovery: focusReport,
    overload,
    sceneRestart: { before: runtimeBefore, after: runtimeAfter },
    pageErrors,
  }, null, 2) + "\n");

  assert.deepEqual(pageErrors, []);
  console.log("Phaser probe browser acceptance passed.");
  console.log("Verified: shared Arcade path at 30/60/120 Hz, platform/jump, hit stop, one-hit swing, same-tick kill, pause/blur, bounded overload, scene listener lifecycle.");
  console.log("Evidence: " + path.relative(projectRoot, evidenceDirectory));
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
  }
}
