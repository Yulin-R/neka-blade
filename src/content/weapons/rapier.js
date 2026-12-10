import { freezeDefinition } from '../definition.js';

export default freezeDefinition({
  id: 'rapier', name: '风针细剑', kind: 'melee',
  defaultWeaponSkillId: null,
  damageByTarget: null,
  baseAttackRules: { hitMemory: 'attack', maxTargets: null },
  moves: {
    light1: { start: 3, active: 2, end: 13, range: 1.6, low: -0.45, high: 0.45, cancel: 10, shield: 'block' },
    light2: { start: 4, active: 2, end: 15, range: 1.8, low: -0.5, high: 0.5, cancel: 12, shield: 'block' },
    air: { start: 3, active: 3, end: 15, range: 1.6, low: -0.8, high: 0.45, cancel: 12, shield: 'block' },
    heavy: { start: 10, active: 3, end: 29, range: 4, low: -0.3, high: 0.3, cancel: 23, shield: 'break', shieldStaggerTicks: 90, executeExposedBoss: true },
  },
});
