import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WANDERER_SKILL_LOADOUT, WANDERER_ACTIVES, WANDERER_PASSIVES,
  attemptWandererSkillCast, getWandererPassiveEffects, resolveWandererSkillLoadout,
} from '../src/domain/character-skills.js';

test('Wanderer skill registry contains the first-slice passives and active parameters', () => {
  assert.deepEqual(Object.keys(WANDERER_PASSIVES), ['flowing-mind', 'drifting']);
  assert.deepEqual(Object.keys(WANDERER_ACTIVES), ['concentration', 'wind-step', 'wind-wave']);
  assert.deepEqual(DEFAULT_WANDERER_SKILL_LOADOUT, { passiveId: 'flowing-mind', activeId: 'wind-step' });
  assert.equal(WANDERER_PASSIVES['flowing-mind'].parryFocusBonus, 5);
  assert.equal(WANDERER_PASSIVES.drifting.additiveMoveSpeed, 0.10);
  assert.deepEqual(WANDERER_ACTIVES.concentration, {
    id: 'concentration', name: '凝神', focusCost: 50, cooldownTicks: 180,
    durationTicks: 60, enemyTimeScale: 0.4,
  });
  assert.deepEqual(WANDERER_ACTIVES['wind-step'], {
    id: 'wind-step', name: '疾风步', focusCost: 25, cooldownTicks: 300,
    speedMultiplier: 5, maxDistance: 5,
  });
  assert.deepEqual(WANDERER_ACTIVES['wind-wave'], {
    id: 'wind-wave', name: '风浪', focusCost: 30, cooldownTicks: 420,
    radius: 4, pushDistance: 2, pushDurationTicks: 12,
    bossMoveSpeedScale: 0.7, bossDurationTicks: 180,
  });
});

test('missing skillLoadout resolves to a copied legacy default without rewriting the config', () => {
  const config = { talents: ['swift-step'] };
  const resolved = resolveWandererSkillLoadout(config);
  assert.deepEqual(resolved, {
    ok: true, loadout: { passiveId: 'flowing-mind', activeId: 'wind-step' }, isLegacyDefault: true,
  });
  assert.notEqual(resolved.loadout, DEFAULT_WANDERER_SKILL_LOADOUT);
  assert.deepEqual(config, { talents: ['swift-step'] });
});

test('valid saved loadout resolves to an independent copy', () => {
  const config = { skillLoadout: { passiveId: 'drifting', activeId: 'wind-wave' } };
  const resolved = resolveWandererSkillLoadout(config);
  assert.deepEqual(resolved, { ok: true, loadout: config.skillLoadout, isLegacyDefault: false });
  assert.notEqual(resolved.loadout, config.skillLoadout);
});

test('present malformed or unknown loadouts are rejected instead of defaulted', () => {
  for (const skillLoadout of [undefined, null, [], {}, { passiveId: 'unknown', activeId: 'wind-step' },
    { passiveId: 'flowing-mind', activeId: 'unknown' },
    { passiveId: ['flowing-mind'], activeId: 'wind-step' },
    { passiveId: 'flowing-mind', activeId: ['wind-step'] },
    { passiveId: 'constructor', activeId: 'wind-step' },
    { passiveId: 'flowing-mind', activeId: '__proto__' },
    { passiveId: 'flowing-mind', activeId: 'wind-step', extra: true }]) {
    assert.deepEqual(resolveWandererSkillLoadout({ skillLoadout }), { ok: false, reason: 'invalid_skill_loadout' });
  }
  assert.deepEqual(resolveWandererSkillLoadout(null), { ok: false, reason: 'invalid_character_config' });
});

test('passive effects belong only to the selected passive', () => {
  assert.deepEqual(getWandererPassiveEffects({}), {
    ok: true, parryFocusBonus: 5, additiveMoveSpeed: 0,
  });
  assert.deepEqual(getWandererPassiveEffects({ skillLoadout: { passiveId: 'drifting', activeId: 'concentration' } }), {
    ok: true, parryFocusBonus: 0, additiveMoveSpeed: 0.10,
  });
  assert.deepEqual(getWandererPassiveEffects({ skillLoadout: { passiveId: 'bad', activeId: 'concentration' } }), {
    ok: false, reason: 'invalid_skill_loadout',
  });
});

test('skill cast charges the selected cost and sets cooldown on a copied resource snapshot', () => {
  const character = { skillLoadout: { passiveId: 'drifting', activeId: 'wind-step' } };
  const resources = { guard: 2, focus: 40, cooldowns: { dodge: 18, focus: 12 }, metadata: { room: 2 } };
  const before = structuredClone(resources);
  const cast = attemptWandererSkillCast(character, resources, { phase: 'combat', actionKind: 'idle' });

  assert.equal(cast.ok, true);
  assert.equal(cast.skillId, 'wind-step');
  assert.equal(cast.skill, WANDERER_ACTIVES['wind-step']);
  assert.equal(cast.resources.focus, 15);
  assert.deepEqual(cast.resources.cooldowns, { dodge: 18, focus: 12, characterSkill: 300 });
  assert.deepEqual(resources, before);
  assert.notEqual(cast.resources, resources);
  assert.notEqual(cast.resources.cooldowns, resources.cooldowns);
  assert.notEqual(cast.resources.metadata, resources.metadata);
});

test('concentration and wind wave use their own costs and cooldowns in boss combat', () => {
  for (const [activeId, focus, expectedFocus, expectedCooldown] of [
    ['concentration', 50, 0, 180], ['wind-wave', 30, 0, 420],
  ]) {
    const cast = attemptWandererSkillCast({ skillLoadout: { passiveId: 'flowing-mind', activeId } },
      { focus, cooldowns: {} }, { phase: 'boss', actionKind: 'idle' });
    assert.equal(cast.ok, true);
    assert.equal(cast.resources.focus, expectedFocus);
    assert.equal(cast.resources.cooldowns.characterSkill, expectedCooldown);
  }
});

test('casting rejects invalid phase, busy action, insufficient focus, and active cooldown without mutation', () => {
  const config = { skillLoadout: { passiveId: 'flowing-mind', activeId: 'wind-step' } };
  for (const [resources, context, reason] of [
    [{ focus: 100, cooldowns: {} }, { phase: 'camp', actionKind: 'idle' }, 'not_in_combat'],
    [{ focus: 100, cooldowns: {} }, { phase: 'combat', actionKind: 'attack' }, 'action_busy'],
    [{ focus: 24, cooldowns: {} }, { phase: 'combat', actionKind: 'idle' }, 'insufficient_focus'],
    [{ focus: 100, cooldowns: { characterSkill: 1 } }, { phase: 'combat', actionKind: 'idle' }, 'skill_on_cooldown'],
  ]) {
    const before = structuredClone(resources);
    assert.deepEqual(attemptWandererSkillCast(config, resources, context), { ok: false, reason });
    assert.deepEqual(resources, before);
  }
});

test('casting rejects malformed resources and malformed saved loadouts', () => {
  const context = { phase: 'combat', actionKind: 'idle' };
  for (const resources of [null, { focus: -1, cooldowns: {} }, { focus: 101, cooldowns: {} },
    { focus: 100, cooldowns: [] }, { focus: 100, cooldowns: { dodge: -1 } }]) {
    assert.deepEqual(attemptWandererSkillCast({}, resources, context), { ok: false, reason: 'invalid_resources' });
  }
  assert.deepEqual(attemptWandererSkillCast({ skillLoadout: null }, { focus: 100, cooldowns: {} }, context), {
    ok: false, reason: 'invalid_skill_loadout',
  });
});
