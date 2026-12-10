import blade from './blade.js';
import glaive from './glaive.js';
import rapier from './rapier.js';
import hammer from './hammer.js';
import bow from './bow.js';
import staff from './staff.js';

// Registration only. Weapon-specific combat rules stay in their leaf definitions.
export const WEAPONS = Object.freeze({ blade, glaive, rapier, hammer, bow, staff });
