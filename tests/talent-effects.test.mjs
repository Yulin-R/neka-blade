import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getExpeditionStartingGuard, getParryOpeningExpiryTick, getTalentAttackDamageBonus,
  getTalentEvasionFocusGain, getTalentMoveSpeedBonus, isParryOpeningActive,
} from '../src/domain/talent-effects.js';

const character = (...talents) => ({ talents });

test('light and heavy talents affect only their matching base attacks', () => {
  const build = character('keen-edge', 'heavy-commitment');
  assert.equal(getTalentAttackDamageBonus(build, 'light1', { isBaseAttack: true }), 0.05);
  assert.equal(getTalentAttackDamageBonus(build, 'light2', { isBaseAttack: true }), 0.05);
  assert.equal(getTalentAttackDamageBonus(build, 'heavy', { isBaseAttack: true }), 0.05);
  assert.equal(getTalentAttackDamageBonus(build, 'air', { isBaseAttack: true }), 0.05);
  assert.equal(getTalentAttackDamageBonus(build, 'light1'), 0);
  assert.equal(getTalentAttackDamageBonus(build, 'role-active', { isBaseAttack: true }), 0);
});

test('parry opening adds to the matching attack talent without rounding', () => {
  const build = character('keen-edge', 'heavy-commitment', 'parry-opening');
  assert.ok(Math.abs(getTalentAttackDamageBonus(build, 'light1', { isBaseAttack: true, parryOpeningActive: true }) - 0.15) < 1e-12);
  assert.ok(Math.abs(getTalentAttackDamageBonus(build, 'heavy', { isBaseAttack: true, parryOpeningActive: true }) - 0.15) < 1e-12);
  assert.ok(Math.abs(getTalentAttackDamageBonus(build, 'air', { isBaseAttack: true, parryOpeningActive: true }) - 0.15) < 1e-12);
  assert.equal(getTalentAttackDamageBonus(build, 'weapon-active', { parryOpeningActive: true }), 0);
});

test('parry opening lasts 90 ticks and is inactive at the expiry tick', () => {
  const build = character('parry-opening');
  assert.equal(getParryOpeningExpiryTick(build, 20), 110);
  assert.equal(isParryOpeningActive(build, 20, 20), true);
  assert.equal(isParryOpeningActive(build, 20, 109), true);
  assert.equal(isParryOpeningActive(build, 20, 110), false);
  assert.equal(isParryOpeningActive(character(), 20, 20), false);
  assert.equal(getParryOpeningExpiryTick(build, -1), null);
});

test('swift-step exposes an additive five-percent movement bonus', () => {
  assert.equal(getTalentMoveSpeedBonus(character('swift-step')), 0.05);
  assert.equal(getTalentMoveSpeedBonus(character()), 0);
});

test('evasion focus is granted only for a new successful dodge outcome', () => {
  const build = character('evasive-focus');
  assert.equal(getTalentEvasionFocusGain(build, { id: 'enemy:1', kind: 'dodged' }), 5);
  assert.equal(getTalentEvasionFocusGain(build, { id: 'enemy:1', kind: 'dodged' }, ['enemy:1']), 0);
  assert.equal(getTalentEvasionFocusGain(build, { id: 'enemy:2', kind: 'hit' }), 0);
  assert.equal(getTalentEvasionFocusGain(build, { kind: 'dodged' }), 0);
  assert.equal(getTalentEvasionFocusGain(character(), { id: 'enemy:1', kind: 'dodged' }), 0);
});

test('guarded-start grants one initial guard up to the supplied cap', () => {
  const build = character('guarded-start');
  assert.equal(getExpeditionStartingGuard(build, 2), 3);
  assert.equal(getExpeditionStartingGuard(build, 3), 3);
  assert.equal(getExpeditionStartingGuard(build, 0, 2), 1);
  assert.equal(getExpeditionStartingGuard(character(), 2), 2);
  assert.equal(getExpeditionStartingGuard(build, -1), -1);
});
