import { freezeDefinition } from '../definition.js';

export default freezeDefinition({
  id: 'staff', name: '星枝法杖', kind: 'ranged',
  defaultWeaponSkillId: null,
  damageByTarget: null,
  baseAttackRules: { originHeight: 1.1, originOffset: 0.45 },
  moves: {
    light1: { start: 16, active: 1, end: 34, cancel: null, shield: 'block', projectile: { speed: 13, lifetimeTicks: 54, angles: [0], targetsPerProjectile: 1, hitMemory: 'projectile' } },
    light2: { start: 18, active: 1, end: 36, cancel: null, shield: 'block', projectile: { speed: 13, lifetimeTicks: 54, angles: [0], targetsPerProjectile: 1, hitMemory: 'projectile' } },
    air: { start: 16, active: 1, end: 34, cancel: null, shield: 'block', projectile: { speed: 13, lifetimeTicks: 54, angles: [0], targetsPerProjectile: 1, hitMemory: 'projectile' } },
    heavy: { start: 36, active: 1, end: 60, cancel: 52, shield: 'break', shieldStaggerTicks: 90, projectile: { speed: 10, lifetimeTicks: 60, angles: [-0.22, 0, 0.22], targetsPerProjectile: 1, hitMemory: 'attack' } },
  },
});
