import { freezeDefinition } from '../definition.js';

export default freezeDefinition({
  id: 'glaive', name: '坠星长刀', kind: 'melee',
  defaultWeaponSkillId: null,
  damageByTarget: null,
  baseAttackRules: { hitMemory: 'attack', maxTargets: null },
  moves: {
    light1: { start: 10, active: 5, end: 30, range: 3.2, low: -0.9, high: 0.9, cancel: 22, shield: 'block' },
    light2: { start: 14, active: 5, end: 38, range: 3.7, low: -0.9, high: 1, cancel: 30, shield: 'block' },
    air: { start: 9, active: 6, end: 28, range: 3, low: -1.6, high: 0.6, cancel: 22, shield: 'block' },
    heavy: { start: 26, active: 6, end: 56, range: 4.2, low: -1, high: 1, cancel: 48, step: 8, shield: 'break', shieldStaggerTicks: 120, executeExposedBoss: true },
  },
});
