import { WEAPONS } from './content/weapons/index.js';
import { WEAPON_SKILLS } from './content/weapon-skills/index.js';
import { createWeaponLoadout as createLoadout, replaceWeaponSkill as replaceSkill, requestWeaponSkill as requestSkill } from './domain/weapon-loadout.js';

export { WEAPONS, WEAPON_SKILLS };

export const createWeaponLoadout = (weaponId, instanceId) => createLoadout(weaponId, instanceId, WEAPONS);
export const replaceWeaponSkill = (loadout, skillId, { phase } = {}) => replaceSkill(loadout, skillId, { phase, weapons: WEAPONS, skills: WEAPON_SKILLS });
export const requestWeaponSkill = loadout => requestSkill(loadout, { weapons: WEAPONS, skills: WEAPON_SKILLS });
