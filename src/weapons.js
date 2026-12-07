export const MOVES = {
  light1: { start: 5, active: 3, end: 18, range: 1.9, low: -.65, high: .65, cancel: 12 },
  light2: { start: 6, active: 3, end: 22, range: 2.2, low: -.7, high: .7, cancel: 15 },
  air: { start: 5, active: 4, end: 20, range: 1.8, low: -1, high: .5, cancel: 15 },
  heavy: { start: 18, active: 4, end: 42, range: 2.8, low: -.75, high: .75, cancel: 34 },
  parry: { start: 1, active: 7, end: 24, radius:1.5 },
  dodge: { end: 18 }, hurt: { end: 15 },
};
export const LONG_MOVES={
  light1:{start:10,active:5,end:30,range:3.2,low:-.9,high:.9,cancel:22},
  light2:{start:14,active:5,end:38,range:3.7,low:-.9,high:1,cancel:30},
  air:{start:9,active:6,end:28,range:3,low:-1.6,high:.6,cancel:22},
  heavy:{start:26,active:6,end:56,range:4.2,low:-1,high:1,cancel:48,step:8},
  parry:{start:3,active:5,end:32,radius:2},
  dodge:MOVES.dodge,hurt:MOVES.hurt,
};
export const WEAPONS={blade:{name:'巡行刀',description:'快速连斩 · 灵活反弹',moves:MOVES},glaive:{name:'坠星长刀',description:'双手下劈 · 远距踏斩',moves:LONG_MOVES}};
export const movesFor=weapon=>(WEAPONS[weapon]||WEAPONS.blade).moves;
