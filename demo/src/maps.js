// Collision, scenery and map markers consume the same hand-authored room data.
export const MAPS={
  glade:{name:'苔石阶地',theme:'glade',platforms:[{left:7,right:13,y:3.5},{left:16,right:23,y:6},{left:25.5,right:29.5,y:8.5}],wall:{left:14,right:15,bottom:1,top:3.5},shrine:{x:28,y:8.5}},
  canopy:{name:'树冠栈道',theme:'canopy',platforms:[{left:6,right:13.5,y:3.5},{left:16,right:24,y:6},{left:26,right:30,y:8.5}],wall:{left:14,right:15,bottom:1,top:3.5},shrine:{x:28.5,y:8.5}},
  ruins:{name:'月井断廊',theme:'ruins',platforms:[{left:6.5,right:13,y:3.5},{left:16,right:24.5,y:6},{left:26,right:30,y:8.5}],wall:{left:14,right:15,bottom:1,top:3.2},shrine:{x:28,y:8.5}},
};
export function mapGeometry(g){
  const wall=g.wall;return 'M0 170H320'+g.platforms.map(p=>'M'+p.left*10+' '+(180-p.y*10)+'H'+p.right*10).join('')+(wall.top?'M'+wall.left*10+' 170V'+(180-wall.top*10)+'H'+wall.right*10+'V170':'');
}
