import { freezeDefinition } from '../definition.js';

export default freezeDefinition({
  id: 'bow', name: '林弦弓', kind: 'ranged',
  defaultWeaponSkillId: null,
  damageByTarget: null,
  baseAttackRules: { originHeight: 1.1, originOffset: 0.45 },
  moves: {
    light1: { start: 12, active: 1, end: 30, cancel: null, shield: 'block', projectile: { speed: 16, lifetimeTicks: 48, angles: [0], targetsPerProjectile: 1, hitMemory: 'projectile' } },
    light2: { start: 14, active: 1, end: 32, cancel: null, shield: 'block', projectile: { speed: 16, lifetimeTicks: 48, angles: [0], targetsPerProjectile: 1, hitMemory: 'projectile' } },
    air: { start: 12, active: 1, end: 30, cancel: null, shield: 'block', projectile: { speed: 16, lifetimeTicks: 48, angles: [0], targetsPerProjectile: 1, hitMemory: 'projectile' } },
    heavy: { start: 30, active: 1, end: 54, cancel: 46, shield: 'break', shieldStaggerTicks: 90, projectile: { speed: 22, lifetimeTicks: 54, angles: [0], targetsPerProjectile: 3, hitMemory: 'projectile' } },
  },
});
