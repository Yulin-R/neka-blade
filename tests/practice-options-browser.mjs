import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

const base = process.env.NEKA_TEST_URL || 'http://127.0.0.1:4173';
const profileKey = 'forestbound-yulin-0.33-v1';
const savedProfile = {
  version: 1, glaivePoints: 100, challengeGlaivePoints: 100,
  maxFloor: 1, challengeMaxFloor: 1, roomStars: {}, floorBuilds: {},
};
await mkdir('evidence', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
const errors = [], checks = [], routes = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
page.setDefaultTimeout(10000);

async function check(name, fn) {
  await fn(); checks.push(name); console.log('PASS ' + name);
}
async function fresh(profile = savedProfile) {
  await page.goto(base + '/?test=1');
  await page.waitForFunction(() => window.__neka);
  await page.evaluate(({ key, profile }) => {
    localStorage.clear(); localStorage.setItem(key, JSON.stringify(profile));
  }, { key: profileKey, profile });
  await page.reload(); await page.waitForFunction(() => window.__neka);
}
async function showSetup(mode, floor = 1, room = 1) {
  if (mode === 'expedition') await page.locator('#start').click();
  else if (mode === 'challenge') {
    await page.locator('#nav-challenge').click();
    await page.locator(`[data-floor="${floor}"][data-room="${room}"]`).click();
  } else {
    await page.locator('#nav-practice').click();
    await page.locator('#' + mode).click();
    if (mode === 'room-practice') await page.locator(`[data-floor="${floor}"][data-room="${room}"]`).click();
  }
  await page.locator('#setup-dialog').waitFor({ state: 'visible' });
}
async function configure(values) {
  if (!(await page.locator('#practice-enabled').isVisible())) {
    await page.locator('#setup-practice > summary').click();
  }
  await page.locator('#practice-enabled').check();
  for (const [key, value] of Object.entries(values)) {
    await page.locator('#tune-' + key).evaluate((el, value) => {
      el.value = String(value); el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
  }
}
async function launch() {
  await page.locator('#setup-confirm').click();
  await page.locator('#setup-dialog').waitFor({ state: 'hidden' });
}
async function budget() {
  return page.evaluate(() => {
    const t = window.__neka, counter = t.session || t.game;
    const number = value => value === Infinity ? 'unlimited' : value;
    return { remaining: number(counter.remainingRevives), total: number(counter.totalRevives), used: counter.revivesUsed };
  });
}
async function fail() {
  await page.evaluate(() => {
    const t = window.__neka, g = t.game;
    t.advance(1, { move: 1 });
    g.player.protection = 0; g.player.dodgeProtection = 0; g.player.action = null;
    g.hitstop = 0;
    g.damage('test-death-' + g.attempt + '-' + g.frame, '复起流程检查', 8, true);
    t.advance(2);
  });
}
async function hurt(lethal = false) {
  await page.evaluate(lethal => {
    const t = window.__neka, g = t.game;
    t.advance(1, { move: 1 });
    g.player.protection = 0; g.player.dodgeProtection = 0; g.player.action = null; g.hitstop = 0;
    g.damage('test-hurt-' + g.attempt + '-' + g.frame, '护势数量检查', 8, lethal);
    t.render();
  }, lethal);
}
async function returnToMenu() {
  if (await page.locator('#retry-dialog').isVisible()) await page.locator('#retry-return').click();
  else if (await page.locator('#result-dialog').isVisible()) await page.locator('#back-title').click();
  else {
    await page.locator('#pause-button').click();
    await page.locator('#training-camp').click();
  }
  await page.locator('#menu').waitFor({ state: 'visible' });
}
async function clearRoom() {
  const result = await page.evaluate(async () => {
    const t = window.__neka, g = t.game;
    const { roomRoute, bossRoute } = await import('/tests/demo-route.mjs');
    const route = g.boss ? bossRoute(g) : roomRoute(g);
    t.advance(1);
    return { success: route.success, frames: route.frames.length, hits: g.log.hits.length,
      floor: g.options.room?.floor || 0, room: g.boss ? 'boss' : g.options.room?.index || 'single' };
  });
  assert.equal(result.success, true, JSON.stringify(result)); routes.push(result);
}
async function exitPortal() {
  await page.evaluate(() => {
    const t = window.__neka, original = t.game;
    for (let n = 0; n < 650 && t.game === original && !original.paused; n++) {
      t.advance(1, { move: 1, jump: n % 65 === 0 });
    }
  });
}

let failure = null;
try {
  await check('全部出发武器均使用下拉框，切换后下方显示对应介绍与解锁提示', async () => {
    for (const mode of ['expedition', 'challenge', 'single-practice', 'room-practice', 'expedition-practice']) {
      await fresh(); await showSetup(mode);
      assert.equal(await page.locator('#weapon-select').evaluate(el => el.tagName), 'SELECT');
      assert.equal(await page.locator('#pick-blade,#pick-glaive').count(), 0);
      await page.locator('#weapon-select').selectOption('blade');
      assert.match(await page.locator('#weapon-name').textContent(), /巡行刀/);
      const bladeSummary = await page.locator('#weapon-summary').textContent();
      await page.locator('#weapon-select').selectOption('glaive');
      assert.match(await page.locator('#weapon-name').textContent(), /坠星长刀/);
      assert.notEqual(await page.locator('#weapon-summary').textContent(), bladeSummary);
      assert.ok((await page.locator('#weapon-details').textContent()).trim().length > 5);
      assert.equal(await page.locator('#weapon-description').isVisible(), true);
      if (mode === 'expedition') await page.screenshot({ path: 'evidence/weapon-dropdown-description.png' });
      await launch();
      assert.equal(await page.evaluate(() => window.__neka.game.options.weapon), 'glaive');
    }
    await fresh({ ...savedProfile, glaivePoints: 0, challengeGlaivePoints: 0 });
    for (const mode of ['expedition', 'challenge']) {
      await showSetup(mode);
      assert.equal(await page.locator('#weapon-select option[value="glaive"]').isDisabled(), true);
      await page.locator('#setup-cancel').click();
      if (mode === 'expedition') await page.locator('#nav-home').click();
    }
  });

  await check('练习总选择页与关卡选房页可先调节再出发，无需进入战斗或暂停', async () => {
    for (const mode of ['single-practice', 'room-practice', 'expedition-practice']) {
      await fresh(); await page.locator('#nav-practice').click();
      await page.locator('#practice-selection-settings').click();
      await page.locator('#practice-dialog').waitFor({ state: 'visible' });
      await configure({ reviveCount: 5, guardCount: 6 });
      await page.locator('#practice-close').click();
      assert.equal(await page.locator('#menu').isVisible(), true);
      assert.equal(await page.locator('#pause-dialog').isVisible(), false);
      await page.locator('#' + mode).click();
      if (mode === 'room-practice') {
        await page.locator('#room-practice-settings').click();
        assert.equal(await page.locator('#tune-reviveCount').inputValue(), '5');
        await page.locator('#practice-close').click();
        await page.locator('[data-floor="1"][data-room="1"]').click();
      }
      assert.equal(await page.locator('#tune-reviveCount').inputValue(), '5');
      assert.equal(await page.locator('#tune-guardCount').inputValue(), '6');
      await launch();
      assert.deepEqual(await budget(), { remaining: 5, total: 5, used: 0 });
      assert.equal(await page.evaluate(() => window.__neka.game.player.guard), 6);
    }
  });

  await check('三个练习选择页直接配置无约束并带入战斗，首领专项及立即复活控件已移除', async () => {
    for (const mode of ['single-practice', 'room-practice', 'expedition-practice']) {
      await fresh(); await showSetup(mode);
      assert.equal(await page.locator('#setup-practice').isVisible(), true);
      assert.equal(await page.locator('#setup-practice').evaluate(el => el.open), false);
      assert.equal(await page.locator('#practice-enabled').isVisible(), false);
      await page.locator('#setup-practice > summary').click();
      assert.equal(await page.locator('#practice-enabled').isVisible(), true);
      assert.equal(await page.locator('#pause-dialog').isVisible(), false);
      assert.equal(await page.locator('#practice-autoRevive,#boss-numbers,#boss-skills,.boss-settings').count(), 0);
      assert.equal(await page.locator('[data-tune^="boss"],[data-tune="doomCount"],[data-tune="resonanceCount"],[data-tune="coreDuration"]').count(), 0);
      await configure({ reviveCount: 3, guardCount: 4 });
      assert.match(await page.locator('#value-reviveCount').textContent(), /3/);
      assert.match(await page.locator('#value-guardCount').textContent(), /4/);
      if (mode === 'expedition-practice') await page.screenshot({ path: 'evidence/practice-preparation.png' });
      await launch();
      assert.equal(await page.evaluate(() => window.__neka.game.practice.enabled), true);
      assert.equal(await page.evaluate(() => window.__neka.game.player.guard), 4);
      assert.deepEqual(await budget(), { remaining: 3, total: 3, used: 0 });
      assert.match(await page.locator('#revives-value').textContent(), /3\s*\/\s*3/);
      assert.match(await page.locator('#guard-text').textContent(), /4\s*\/\s*4/);
    }
  });

  for (const mode of ['single-practice', 'room-practice', 'expedition-practice']) {
    await check(`${mode} 默认两次复起，死亡默认复起，耗尽后默认本房复活且不保存练习进度`, async () => {
      await fresh(); await showSetup(mode); await launch();
      assert.deepEqual(await budget(), { remaining: 2, total: 2, used: 0 });
      for (let remaining = 2; remaining >= 0; remaining--) {
        await fail(); await page.locator('#retry-dialog').waitFor({ state: 'visible' });
        assert.equal(await page.locator('#retry-next').isVisible(), false);
        assert.equal(await page.locator('#retry-revive').isVisible(), remaining > 0);
        if (remaining > 0) {
          assert.match(await page.locator('#retry-revive').textContent(), new RegExp(`${remaining}\\s*[/／]\\s*(?:总复起\\s*)?2`));
          assert.equal(await page.evaluate(() => document.activeElement.id), 'retry-revive');
          await page.keyboard.press('Enter');
          assert.equal(await page.locator('#retry-dialog').isVisible(), false);
          assert.equal((await budget()).remaining, remaining - 1);
        } else {
          assert.match(await page.locator('#retry-room').textContent(), /本房复活/);
          assert.equal(await page.evaluate(() => document.activeElement.id), 'retry-room');
          await page.screenshot({ path: `evidence/practice-exhausted-${mode}.png` });
          await page.keyboard.press('Enter');
          assert.equal(await page.locator('#retry-dialog').isVisible(), false);
          assert.deepEqual(await budget(), { remaining: 2, total: 2, used: 0 });
        }
      }
      await returnToMenu();
      assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), profileKey), savedProfile);
    });
  }

  await check('零复起配置首次死亡即耗尽，默认本房复活并显示零次预算', async () => {
    await fresh(); await showSetup('room-practice');
    await configure({ reviveCount: 0, guardCount: 2 }); await launch();
    assert.deepEqual(await budget(), { remaining: 0, total: 0, used: 0 });
    await fail(); await page.locator('#retry-dialog').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#retry-revive').isVisible(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'retry-room');
    assert.match(await page.locator('#retry-detail').textContent(), /剩余复起 0\s*\/\s*总复起 0/);
    assert.equal(await page.evaluate(() => window.__neka.session.failed), true);
  });

  await check('护势最少为1，绕过页面传入0时提示错误且保留原设置', async () => {
    await fresh(); await showSetup('single-practice'); await configure({ guardCount: 1 });
    assert.equal(await page.locator('#tune-guardCount').getAttribute('min'), '1');
    assert.equal(await page.locator('#tune-guardCount').inputValue(), '1');
    // Remove the native range boundary to exercise the application validation,
    // rather than the browser silently clamping an out-of-range slider value.
    await page.locator('#tune-guardCount').evaluate(el => {
      el.min = '0'; el.value = '0';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.locator('#practice-error').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#practice-error').getAttribute('role'), 'alert');
    assert.match(await page.locator('#practice-error').textContent(), /护势|guard/i);
    assert.ok(Number(await page.locator('#tune-guardCount').inputValue()) >= 1);
    await launch();
    assert.equal(await page.evaluate(() => window.__neka.game.player.guard), 1);
    const validation = await page.evaluate(async () => {
      const { normalizePracticeOptions } = await import('/src/practice.js');
      const g = window.__neka.game, previous = { ...g.practice };
      const capture = action => {
        try { action(); return null; } catch (error) { return { name: error.name, message: error.message }; }
      };
      return {
        normalize: capture(() => normalizePracticeOptions({ enabled: true, guardCount: 0 })),
        game: capture(() => g.setPracticeOptions({ ...g.practice, guardCount: 0 })),
        before: previous.guardCount, after: g.practice.guardCount, guard: g.player.guard,
      };
    });
    for (const result of [validation.normalize, validation.game]) {
      assert.equal(result?.name, 'RangeError', JSON.stringify(validation));
      assert.match(result.message, /护势|guard/i);
    }
    assert.equal(validation.before, 1); assert.equal(validation.after, 1); assert.equal(validation.guard, 1);
  });

  await check('关卡选择页保留图鉴、武器解锁进度和独立点数，去掉路线数据汇总', async () => {
    await fresh(); await page.locator('#nav-challenge').click();
    assert.match(await page.locator('#hub-content h2').textContent(), /关卡图鉴/);
    assert.equal(await page.locator('#hub-content .dungeon-summary,#hub-content .floor-score').count(), 0);
    assert.equal(await page.locator('#hub-content [data-room]').count(), 20);
    assert.equal(await page.locator('#challenge-collection-progress').isVisible(), true);
    assert.match(await page.locator('#challenge-collection-progress').textContent(), /100\s*\/\s*100/);
    assert.equal(await page.locator('#challenge-points').isVisible(), true);
    assert.match(await page.locator('#challenge-points').textContent(), /100/);
    assert.doesNotMatch(await page.locator('#hub-content').textContent(), /6\s*层\s*·\s*18|全程奖励\s*600|\/\s*40\s*星/);
    await page.screenshot({ path: 'evidence/challenge-compact-atlas.png' });
  });

  await check('有限数量支持20，超过20切换无限；无限复起与护势HUD记录实际消耗', async () => {
    await fresh(); await showSetup('single-practice'); await configure({ reviveCount: 20, guardCount: 20 });
    await launch(); assert.deepEqual(await budget(), { remaining: 20, total: 20, used: 0 });
    assert.equal(await page.evaluate(() => window.__neka.game.player.guard), 20);
    await hurt();
    assert.match(await page.locator('#guard-text').textContent(), /19\s*\/\s*20/);
    await fresh(); await showSetup('single-practice'); await configure({ reviveCount: 21, guardCount: 21 });
    assert.match(await page.locator('#value-reviveCount').textContent(), /无限|∞/);
    assert.match(await page.locator('#value-guardCount').textContent(), /无限|∞/);
    await launch(); assert.deepEqual(await budget(), { remaining: 'unlimited', total: 'unlimited', used: 0 });
    await hurt(); await hurt(true);
    assert.notEqual(await page.evaluate(() => window.__neka.game.phase), 'dead');
    // A normal hit spends one guard; a lethal hit consumes the full current
    // twenty-point guard display. Infinite stock replenishes that display.
    assert.equal(await page.evaluate(() => window.__neka.game.guardSpent), 21);
    assert.match(await page.locator('#guard-text').textContent(), /^消耗护势\s*21\s*\/\s*无限$/);
    assert.equal(await page.locator('#guard-pips > i').count(), 1);
    assert.equal(await page.locator('#guard-pips > i.lost').count(), 0);
    assert.match(await page.locator('#revives-value').textContent(), /(?:消耗\s*)?0\s*\/\s*无限/);
    await page.screenshot({ path: 'evidence/practice-unlimited-guard.png' });
    await fresh(); await showSetup('room-practice'); await configure({ reviveCount: 21, guardCount: 2 }); await launch();
    for (let index = 1; index <= 3; index++) {
      await fail(); await page.locator('#retry-dialog').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#retry-revive').isVisible(), true);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'retry-revive');
      await page.locator('#retry-revive').click();
      assert.deepEqual(await budget(), { remaining: 'unlimited', total: 'unlimited', used: index });
      await page.waitForFunction(index => document.getElementById('revives-value').textContent === `消耗 ${index} / 无限`, index);
      assert.match(await page.locator('#revives-value').textContent(), new RegExp(`(?:消耗\\s*)?${index}\\s*\\/\\s*无限`));
    }
    await page.screenshot({ path: 'evidence/practice-unlimited-revives.png' });
  });

  await check('关卡正常两次复起后第三次死亡判负，星级与两种模式收藏保持隔离', async () => {
    await fresh(); await showSetup('challenge'); await launch();
    assert.deepEqual(await budget(), { remaining: 2, total: 2, used: 0 });
    for (let index = 0; index < 2; index++) {
      await fail(); await page.locator('#retry-dialog').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#retry-revive').isVisible(), true);
      assert.equal(await page.locator('#retry-room').isVisible(), false);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'retry-revive');
      await page.locator('#retry-revive').click();
    }
    await fail(); await page.locator('#result-dialog').waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => window.__neka.session.ledger.result.outcome), 'failure');
    assert.equal(await page.locator('#retry-dialog').isVisible(), false);
    assert.equal(await page.evaluate(() => window.__neka.profile.glaivePoints), 100);
    assert.equal(await page.evaluate(() => window.__neka.profile.challengeGlaivePoints), 100);
    await page.screenshot({ path: 'evidence/challenge-revives-exhausted.png' });
  });

  await check('练习清房后仍需走入入口才弹窗，下一房为默认，重复本房为次选', async () => {
    await fresh(); await showSetup('room-practice'); await launch();
    await clearRoom();
    assert.equal(await page.locator('#retry-dialog').isVisible(), false);
    assert.equal(await page.evaluate(() => window.__neka.game.paused), false);
    await exitPortal(); await page.locator('#retry-dialog').waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'retry-next');
    assert.equal(await page.locator('#retry-next').isVisible(), true);
    assert.equal(await page.locator('#retry-revive').isVisible(), false);
    assert.match(await page.locator('#retry-room').textContent(), /重复本房/);
    await page.screenshot({ path: 'evidence/practice-portal-choice.png' });
    await page.keyboard.press('Enter'); await page.locator('#setup-dialog').waitFor({ state: 'visible' });
    assert.match(await page.locator('#setup-title').textContent(), /房间 2/);
    assert.equal(await page.locator('#weapon-select').isVisible(), true);
    await launch(); assert.equal(await page.evaluate(() => window.__neka.session.room), 2);
  });

  await check('两场首领练习保留原始生命和攻击机制，选择页没有首领专项无约束', async () => {
    for (const floor of [3, 6]) {
      await fresh(); await showSetup('room-practice', floor, 'boss');
      assert.equal(await page.locator('#setup-practice').isVisible(), true);
      await configure({ guardCount: 20 }); await launch();
      assert.equal(await page.evaluate(() => window.__neka.game.boss.maxHp), floor === 3 ? 18 : 26);
      assert.equal(await page.evaluate(() => window.__neka.game.practice.bossHp === undefined), true);
      await clearRoom();
      assert.equal(await page.locator('#retry-dialog').isVisible(), false);
      await exitPortal(); await page.locator('#retry-dialog').waitFor({ state: 'visible' });
      assert.equal(await page.evaluate(() => document.activeElement.id), 'retry-next');
    }
  });

  await check('选择页在常用桌面尺寸无横向溢出，练习参数与出发按钮均可到达', async () => {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 800, height: 650 }]) {
      await fresh(); await page.setViewportSize(viewport); await showSetup('expedition-practice');
      assert.equal(await page.locator('#setup-practice').evaluate(el => el.open), false);
      await page.locator('#setup-practice > summary').click();
      await page.locator('#tune-guardCount').scrollIntoViewIfNeeded();
      assert.equal(await page.locator('#tune-guardCount').isVisible(), true);
      await page.locator('#setup-confirm').scrollIntoViewIfNeeded();
      assert.equal(await page.locator('#setup-confirm').isVisible(), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      const overflow = await page.locator('#setup-dialog .dialog').evaluate(el => ({ client: el.clientWidth, scroll: el.scrollWidth }));
      assert.ok(overflow.scroll <= overflow.client + 1, JSON.stringify(overflow));
      await page.screenshot({ path: `evidence/practice-setup-${viewport.width}.png` });
    }
  });

  await check('护势格数随上限变化，1点保留半空双格，无限为完整单格红色充能且三种尺寸均不遮字', async () => {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 800, height: 650 }]) {
      for (const count of [1, 2, 3, 20, 21]) {
        await fresh(); await page.setViewportSize(viewport); await showSetup('single-practice');
        await page.locator('#weapon-select').selectOption('glaive');
        await configure({ guardCount: count }); await launch();
        if (count === 21) await page.evaluate(() => { window.__neka.game.guardSpent = 123456; window.__neka.render(); });
        const layout = await page.evaluate(() => {
          const rect = selector => {
            const r = document.querySelector(selector).getBoundingClientRect();
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
          };
          return { vitals: rect('.vitals'), body: rect('.vital-body'), weapon: rect('.vital-title small'),
            guard: rect('#guard-text'), focus: rect('.focus-line'), pips: document.querySelectorAll('#guard-pips > i').length,
            filled: document.querySelectorAll('#guard-pips > i:not(.lost)').length,
            charged: document.querySelector('#guard-pips').classList.contains('charged'),
            color: getComputedStyle(document.querySelector('#guard-pips > i')).backgroundColor };
        });
        const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > .5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .5;
        assert.ok(layout.vitals.width <= 311, JSON.stringify({ viewport, count, layout }));
        assert.equal(layout.pips, count === 21 ? 1 : Math.max(2, count));
        assert.equal(layout.filled, count === 21 ? 1 : count);
        assert.equal(layout.charged, count === 21);
        if (count === 21) {
          const color = layout.color.match(/[\d.]+/g).map(Number);
          assert.ok(color[0] > color[1] && color[0] > color[2], JSON.stringify(layout));
        }
        assert.equal(overlaps(layout.guard, layout.weapon), false, JSON.stringify({ viewport, count, layout }));
        assert.equal(overlaps(layout.guard, layout.focus), false, JSON.stringify({ viewport, count, layout }));
        assert.ok(layout.guard.left >= layout.body.left - .5 && layout.guard.right <= layout.body.right + .5, JSON.stringify({ viewport, count, layout }));
        assert.ok(layout.guard.bottom <= layout.vitals.bottom + .5, JSON.stringify({ viewport, count, layout }));
        assert.match(await page.locator('#guard-text').textContent(), count === 21 ? /^消耗护势\s*123456\s*\/\s*无限$/ : new RegExp(`护势 ${count}\\s*\\/\\s*${count}$`));
        await page.screenshot({ path: `evidence/guard-compact-${count === 21 ? 'unlimited' : count === 20 ? 'finite' : 'count-' + count}-${viewport.width}.png` });
        if (count > 1 && count < 21) {
          await hurt();
          assert.equal(await page.locator('#guard-pips > i:not(.lost)').count(), count - 1);
          assert.match(await page.locator('#guard-text').textContent(), new RegExp(`护势 ${count - 1}\\s*\\/\\s*${count}$`));
        }
        if (count === 21) {
          await hurt();
          assert.equal(await page.locator('#guard-pips > i').count(), 1);
          assert.equal(await page.locator('#guard-pips > i.lost').count(), 0);
          assert.match(await page.locator('#guard-text').textContent(), /^消耗护势\s*123457\s*\/\s*无限$/);
        }
      }
    }
  });

  await check('满护势时切换1、2、20、无限再回到1也立即更新格数，不沿用比例缓存', async () => {
    await fresh(); await showSetup('single-practice'); await configure({ guardCount: 1 }); await launch();
    for (const count of [1, 2, 20, 21, 1]) {
      await page.evaluate(count => {
        const t = window.__neka;
        t.game.setPracticeOptions({ ...t.game.practice, guardCount: count });
        t.render();
      }, count);
      const filled = count === 21 ? 1 : count;
      assert.equal(await page.locator('#guard-pips > i').count(), count === 21 ? 1 : Math.max(2, count));
      assert.equal(await page.locator('#guard-pips > i:not(.lost)').count(), filled);
      assert.equal(await page.locator('#guard-pips').evaluate(el => el.classList.contains('charged')), count === 21);
      assert.match(await page.locator('#guard-text').textContent(), count === 21 ? /^消耗护势\s*0\s*\/\s*无限$/ : new RegExp(`护势 ${count}\\s*\\/\\s*${count}$`));
    }
  });
  assert.deepEqual(errors, []);
} catch (error) {
  failure = error.stack || String(error); console.error(failure); process.exitCode = 1;
  await page.screenshot({ path: 'evidence/practice-options-failure.png' }).catch(() => {});
} finally {
  const report = { date: '2026-12-08', version: '0.33', browser: browser.version(), runtime: process.version,
    passed: checks.length, checks, routes, errors, failure };
  await writeFile('evidence/practice-options-report.json', JSON.stringify(report, null, 2) + '\n');
  await browser.close(); console.log(JSON.stringify({ passed: checks.length, routes: routes.length, errors, failure }, null, 2));
}
