import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDirectory, "../..");
const serverPath = path.resolve(scriptDirectory, "../server.mjs");
const evidenceDirectory = path.join(projectRoot, "evidence");

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function startServer() {
  const server = spawn(process.execPath, [serverPath], {
    cwd: projectRoot,
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  server.stdout.setEncoding("utf8");
  server.stderr.setEncoding("utf8");
  server.stdout.on("data", (chunk) => {
    output += chunk;
  });
  server.stderr.on("data", (chunk) => {
    output += chunk;
  });

  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const portMatch = output.match(/PHASER_PROBE_PORT=(\d+)/);
    if (portMatch) {
      return {
        server,
        url: `http://127.0.0.1:${portMatch[1]}/`,
      };
    }

    if (server.exitCode !== null) {
      throw new Error(`Probe server exited before listening.\n${output}`);
    }

    await delay(50);
  }

  server.kill();
  throw new Error(`Probe server did not start in time.\n${output}`);
}

const { server, url } = await startServer();
const browser = await chromium.launch({ headless: true });

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1,
  });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto(url);
  assert.equal(response.status(), 200);
  await page.waitForFunction(() => window.__phaserProbe?.ready === true);

  const rateResults = await page.evaluate(() => (
    [30, 60, 120].map((rate) => window.__phaserProbe.runDeterminismScenario(rate))
  ));

  assert.deepEqual(rateResults[1], rateResults[0]);
  assert.deepEqual(rateResults[2], rateResults[0]);
  assert.equal(rateResults[0].dummyHits, 1);
  assert.equal(rateResults[0].physicsSteps, rateResults[0].simulationTicks);
  assert.equal(rateResults[0].grounded, true);

  const canvas = page.locator("#game canvas");
  await canvas.click();
  const startingX = await page.evaluate(() => window.__phaserProbe.getMetrics().x);
  await page.keyboard.down("d");
  await page.waitForTimeout(250);
  await page.keyboard.up("d");
  const movedX = await page.evaluate(() => window.__phaserProbe.getMetrics().x);
  assert.ok(movedX > startingX + 20);

  await page.keyboard.press("p");
  const pausedX = await page.evaluate(() => window.__phaserProbe.getMetrics().x);
  await page.waitForTimeout(150);
  const stillPausedX = await page.evaluate(() => window.__phaserProbe.getMetrics().x);
  assert.equal(stillPausedX, pausedX);
  await page.keyboard.press("p");

  assert.deepEqual(pageErrors, []);

  await mkdir(evidenceDirectory, { recursive: true });
  await page.screenshot({
    path: path.join(evidenceDirectory, "phaser-probe.png"),
    fullPage: true,
  });
  await writeFile(
    path.join(evidenceDirectory, "phaser-probe.json"),
    `${JSON.stringify({
      phaserVersion: await page.evaluate(() => window.__phaserProbe.version),
      viewport: page.viewportSize(),
      renderRateResults: rateResults,
      keyboardMovement: { startingX, movedX },
      pause: { pausedX, stillPausedX },
      pageErrors,
    }, null, 2)}\n`,
  );

  console.log("Phaser probe browser acceptance passed.");
  console.log("Render-rate scenarios: 30, 60, 120 Hz produced identical states.");
  console.log("Arcade movement, one-hit attack, landing, pause, and page errors verified.");
  console.log("Evidence: evidence/phaser-probe.png and evidence/phaser-probe.json");
} finally {
  await browser.close();
  server.kill();
}
