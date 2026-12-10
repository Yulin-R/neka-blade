import { freezeDefinition } from '../definition.js';

export default freezeDefinition({
  id: 'hammer', name: '裂岩重锤', kind: 'melee',
  defaultWeaponSkillId: null,
  damageByTarget: null,
  baseAttackRules: { hitMemory: 'attack', maxTargets: null },
  moves: {
    light1: { start: 15, active: 5, end: 42, range: 2, low: -0.9, high: 0.9, cancel: 34, shield: 'break', shieldStaggerTicks: 90 },
    light2: { start: 18, active: 5, end: 48, range: 2.2, low: -0.9, high: 1, cancel: 40, shield: 'break', shieldStaggerTicks: 90 },
    air: { start: 15, active: 5, end: 42, range: 2, low: -1.2, high: 0.8, cancel: 34, shield: 'break', shieldStaggerTicks: 90 },
    heavy: { start: 40, active: 6, end: 84, range: 2.8, low: -1, high: 1, cancel: 76, shield: 'execute', executeExposedBoss: true },
  },
});
