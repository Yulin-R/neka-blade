import { freezeDefinition } from '../definition.js';

export default freezeDefinition({
  id: 'blade', name: '巡行刀', kind: 'melee',
  defaultWeaponSkillId: null,
  damageByTarget: null, // Pending target-specific damage rules; never infer from a single power value.
  baseAttackRules: { hitMemory: 'attack', maxTargets: null },
  moves: {
    light1: { start: 5, active: 3, end: 18, range: 1.9, low: -0.65, high: 0.65, cancel: 12, shield: 'block' },
    light2: { start: 6, active: 3, end: 22, range: 2.2, low: -0.7, high: 0.7, cancel: 15, shield: 'block' },
    air: { start: 5, active: 4, end: 20, range: 1.8, low: -1, high: 0.5, cancel: 15, shield: 'block' },
    heavy: { start: 18, active: 4, end: 42, range: 2.8, low: -0.75, high: 0.75, cancel: 34, shield: 'break', shieldStaggerTicks: 90, executeExposedBoss: true },
  },
});
