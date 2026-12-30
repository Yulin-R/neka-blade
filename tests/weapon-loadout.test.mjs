import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { WEAPONS, WEAPON_SKILLS, createWeaponLoadout, replaceWeaponSkill as replaceDefault, requestWeaponSkill } from '../src/weapons.js';
import { createWeaponLoadout as createLoadout, replaceWeaponSkill, requestWeaponSkill as requestSkill } from '../src/domain/weapon-loadout.js';

// Binding samples only: these are not game skills and contain no combat values.
const skills = Object.freeze({
  fixtureA: { canEquip: () => true },
  fixtureB: { canEquip: () => true },
  fixtureMelee: { canEquip: weapon => weapon.kind === 'melee' },
});
const camp = { phase: 'camp', weapons: WEAPONS, skills };
const loaded = (weaponId = 'blade', instanceId = 'weapon-1') => {
  const result = createWeaponLoadout(weaponId, instanceId);
  assert.equal(result.ok, true);
  return result.loadout;
};
const replace = (loadout, id, options = camp) => replaceWeaponSkill(loadout, id, options);

test('six independent weapon definitions and nested values are immutable', async () => {
  assert.equal(Object.keys(WEAPONS).length, 6);
  assert.equal(Object.isFrozen(WEAPONS), true);
  for (const [id, definition] of Object.entries(WEAPONS)) {
    const leaf = await import('../src/content/weapons/' + id + '.js');
    assert.equal(leaf.default, definition);
    assert.equal(definition.id, id);
    assert.equal(definition.damageByTarget, null);
    const checkFrozen = value => {
      if (!value || typeof value !== 'object') return;
      assert.equal(Object.isFrozen(value), true);
      Object.values(value).forEach(checkFrozen);
    };
    checkFrozen(definition);
  }
  assert.throws(() => { WEAPONS.blade.moves.light1.start = 999; }, TypeError);
});

test('all 24 base attacks match the adopted 5.1 source timing, range and cancellation', async () => {
  const source = await readFile(new URL('../demo/assets/武器介绍/武器数据汇总（5.1版）.md', import.meta.url), 'utf8');
  const byName = Object.fromEntries(Object.values(WEAPONS).map(weapon => [weapon.name, weapon]));
  const moveNames = { '轻攻击1段': 'light1', '轻攻击2段': 'light2', '重攻击': 'heavy', '空中轻攻击': 'air' };
  let checked = 0, geometryChecked = 0, table = '';
  for (const line of source.replace(/\r\n?/g, '\n').split('\n')) {
    const cells = line.split('|').slice(1, -1).map(cell => cell.trim());
    if (cells[0] === '武器') {
      table = cells[2] === '起手（帧）' ? 'timing' : cells[1] === '轻1：下界～上界' ? 'geometry' : '';
    }
    const weapon = byName[cells[0]], key = moveNames[cells[1]];
    if (table === 'geometry' && weapon?.kind === 'melee' && cells.length === 5) {
      for (const [index, id] of ['light1', 'light2', 'heavy', 'air'].entries()) {
        const [low, high] = cells[index + 1].split('～').map(Number);
        assert.equal(weapon.moves[id].low, low);
        assert.equal(weapon.moves[id].high, high);
        geometryChecked++;
      }
    }
    if (table !== 'timing' || !weapon || !key) continue;
    const move = weapon.moves[key];
    const expectedBow = {
      light1: [14, 1, 30, 24], light2: [16, 1, 32, 26],
      air: [14, 1, 30, 24], heavy: [40, 1, 90, 50],
    };
    const expected = weapon.id === 'bow' ? expectedBow[key] : null;
    assert.equal(move.start, expected?.[0] ?? Number(cells[2]), weapon.id + ':' + key + ':start');
    assert.equal(move.active, expected?.[1] ?? Number(cells[3]));
    assert.equal(move.end - move.start - move.active, expected ? expected[2] - expected[0] - expected[1] : Number(cells[4]));
    assert.equal(move.end, expected?.[2] ?? Number(cells[5].split('／')[0]));
    const cancel = cells.at(-1);
    assert.equal(move.cancel, expected?.[3] ?? (cancel.startsWith('无提前') ? null : Number.parseInt(cancel, 10)));
    if (cells.length === 8) assert.equal(move.range, Number(cells[6]));
    checked++;
  }
  assert.equal(checked, 24);
  assert.equal(geometryChecked, 16);
});

test('projectile lifetime and target memory belong to the base attack definition', () => {
  for (const key of ['light1', 'light2', 'air']) {
    assert.equal(WEAPONS.bow.moves[key].projectile.speed, 30);
    assert.equal(WEAPONS.bow.moves[key].projectile.lifetimeTicks, 17);
    assert.equal(WEAPONS.staff.moves[key].projectile.speed, 13);
    assert.equal(WEAPONS.staff.moves[key].projectile.lifetimeTicks, 54);
  }
  assert.deepEqual(WEAPONS.bow.moves.heavy.projectile, {
    speed: 36, lifetimeTicks: 20, angles: [0], targetsPerProjectile: 3, hitMemory: 'projectile',
  });
  assert.deepEqual(WEAPONS.staff.moves.heavy.projectile, {
    speed: 10, lifetimeTicks: 60, angles: [-0.22, 0, 0.22], targetsPerProjectile: 1, hitMemory: 'attack',
  });
  assert.equal(WEAPONS.hammer.moves.light1.shield, 'break');
  assert.equal(WEAPONS.hammer.moves.heavy.shield, 'execute');
  assert.equal(WEAPONS.glaive.moves.heavy.shieldStaggerTicks, 120);
});

test('production skill registry is empty; every default slot denies casting without mutation', () => {
  assert.deepEqual(WEAPON_SKILLS, {});
  assert.equal(Object.isFrozen(WEAPON_SKILLS), true);
  for (const id of Object.keys(WEAPONS)) {
    assert.equal(WEAPONS[id].defaultWeaponSkillId, null);
    const loadout = loaded(id);
    assert.deepEqual(loadout, { instanceId: 'weapon-1', weaponId: id, weaponSkillId: null });
    const before = JSON.stringify(loadout);
    assert.deepEqual(requestWeaponSkill(loadout), { ok: false, reason: 'weapon_skill_unassigned' });
    assert.equal(JSON.stringify(loadout), before);
  }
});

test('replacing a weapon active changes only the selected instance binding', () => {
  const first = loaded('hammer', 'first'), second = loaded('hammer', 'second');
  const originalMoves = JSON.stringify(WEAPONS.hammer.moves);
  const a = replace(first, 'fixtureA');
  const b = replace(a.loadout, 'fixtureB');
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.deepEqual(b.loadout, { ...first, weaponSkillId: 'fixtureB' });
  assert.equal(first.weaponSkillId, null);
  assert.equal(a.loadout.weaponSkillId, 'fixtureA');
  assert.equal(second.weaponSkillId, null);
  assert.equal(JSON.stringify(WEAPONS.hammer.moves), originalMoves);
  assert.equal(WEAPONS.hammer.defaultWeaponSkillId, null);
  assert.equal(Object.isFrozen(b.loadout), true);
  assert.deepEqual(replace(b.loadout, null).loadout, first);
});

test('unknown or incompatible replacement fails atomically, including prototype names', () => {
  const loadout = loaded('bow');
  for (const id of ['missing', 'constructor', '__proto__']) {
    assert.deepEqual(replace(loadout, id), { ok: false, reason: 'unknown_weapon_skill' });
  }
  assert.deepEqual(replace(loadout, 'fixtureMelee'), { ok: false, reason: 'incompatible_weapon_skill' });
  assert.equal(loadout.weaponSkillId, null);
  assert.deepEqual(createLoadout('constructor', 'first', WEAPONS), { ok: false, reason: 'unknown_weapon' });
  assert.deepEqual(createLoadout('blade', '', WEAPONS), { ok: false, reason: 'invalid_weapon_instance' });
});

test('only camp permits replacing or clearing bindings; missing phase does not bypass the lock', () => {
  const loadout = replace(loaded(), 'fixtureA').loadout;
  for (const phase of ['expedition', 'combat', 'pause', undefined]) {
    for (const id of ['fixtureB', null]) {
      assert.deepEqual(replace(loadout, id, { ...camp, phase }), { ok: false, reason: 'loadout_locked' });
    }
  }
  assert.equal(loadout.weaponSkillId, 'fixtureA');
  assert.deepEqual(replaceDefault(loadout, null), { ok: false, reason: 'loadout_locked' });
});

test('unknown saved skill bindings stay unavailable without a silent fallback', () => {
  const saved = { ...loaded(), weaponSkillId: 'removed-skill' };
  assert.deepEqual(requestWeaponSkill(saved), { ok: false, reason: 'unknown_weapon_skill' });
  assert.equal(saved.weaponSkillId, 'removed-skill');
});

test('a binding sample cannot run effects or inherit hammer rules as a skill', () => {
  const loadout = replace(loaded('hammer'), 'fixtureA').loadout;
  assert.deepEqual(requestSkill(loadout, camp), { ok: false, reason: 'weapon_skill_not_implemented' });
  assert.deepEqual(requestSkill({ ...loadout, weaponId: 'missing' }, camp), { ok: false, reason: 'unknown_weapon' });
  assert.deepEqual(requestSkill({ ...loadout, weaponId: 'bow', weaponSkillId: 'fixtureMelee' }, camp), {
    ok: false, reason: 'incompatible_weapon_skill',
  });
  assert.equal('cost' in skills.fixtureA, false);
  assert.equal('cooldown' in skills.fixtureA, false);
});

test('formal modules have no Demo/Phaser dependency and the domain imports no content', async () => {
  const collect = async directory => {
    const entries = await readdir(directory, { withFileTypes: true });
    const result = [];
    for (const entry of entries) {
      const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
      if (entry.isDirectory()) result.push(...await collect(path));
      else if (entry.name.endsWith('.js')) result.push(path);
    }
    return result;
  };
  for (const path of await collect(new URL('../src/', import.meta.url))) {
    const source = await readFile(path, 'utf8');
    const imports = [...source.matchAll(/(?:from\s*|import\s*)['"]([^'"]+)['"]/g)].map(match => match[1]);
    for (const dependency of imports) {
      assert.doesNotMatch(dependency, /demo|phaser/i);
      if (path.pathname.includes('/domain/')) assert.doesNotMatch(dependency, /content|weapons/);
      if (path.pathname.includes('/content/weapons/') && !path.pathname.endsWith('/index.js')) {
        assert.equal(dependency, '../definition.js');
      }
    }
  }
});
