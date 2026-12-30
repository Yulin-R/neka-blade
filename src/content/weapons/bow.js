import { freezeDefinition } from '../definition.js';

export default freezeDefinition({
  id: 'bow', name: '林弦弓', kind: 'ranged',
  defaultWeaponSkillId: null,
  damageByTarget: null,
  baseAttackRules: { originHeight: 1.1, originOffset: 0.45 },
  moves: {
    light1: { start: 14, active: 1, end: 30, cancel: 24, shield: 'block', projectile: { speed: 30, lifetimeTicks: 17, angles: [0], targetsPerProjectile: 1, hitMemory: 'projectile' } },
    light2: { start: 16, active: 1, end: 32, cancel: 26, shield: 'block', projectile: { speed: 30, lifetimeTicks: 17, angles: [0], targetsPerProjectile: 1, hitMemory: 'projectile' } },
    air: { start: 14, active: 1, end: 30, cancel: 24, shield: 'block', projectile: { speed: 30, lifetimeTicks: 17, angles: [0], targetsPerProjectile: 1, hitMemory: 'projectile' } },
    heavy: { start: 40, active: 1, end: 90, cancel: 50, shield: 'break', shieldStaggerTicks: 90, projectile: { speed: 36, lifetimeTicks: 20, angles: [0], targetsPerProjectile: 3, hitMemory: 'projectile' } },
  },
});
