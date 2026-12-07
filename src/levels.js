export const FLOORS=[
  {name:'鹿径边境',subtitle:'循着蓝色路标，进入遗迹。',color:'#87cb7e',tint:null,rooms:[
    [['chaser',8,1],['archer',11,3.5],['shield',25,1]],
    [['chaser',9,1],['archer',20,6],['shield',19,1],['chaser',27,1]],
    [['chaser',8,1],['chaser',25,1],['archer',10.5,3.5],['archer',20,6],['shield',17,1],['shield',28,1]],
  ]},
  {name:'藤蔓哨站',subtitle:'平台交错，弩手守住高处。',color:'#69c7ae',tint:'#3ea58b10',rooms:[
    [['archer',9,3.5],['archer',21,6],['chaser',7,1],['shield',26,1]],
    [['shield',10,1],['chaser',12,1],['archer',18,6],['chaser',27,1],['shield',29,1]],
    [['chaser',7,1],['shield',11,1],['archer',12,3.5],['archer',22,6],['shield',19,1],['chaser',28,1]],
  ]},
  {name:'断碑圣所',subtitle:'金色冠记的精英接近得更快。',color:'#d8c587',tint:'#dab86314',rooms:[
    [['chaser',8,1,true],['shield',12,1],['archer',19,6],['shield',24,1],['chaser',28,1]],
    [['shield',8,1],['archer',11,3.5],['chaser',18,1,true],['archer',22,6],['shield',27,1]],
    [['chaser',7,1,true],['chaser',11,1],['archer',9,3.5],['shield',18,1],['archer',21,6],['shield',26,1,true]],
  ]},
  {name:'月色回廊',subtitle:'近处盾阵，远处符弩。',color:'#b8b2df',tint:'#5f69b824',rooms:[
    [['shield',8,1],['shield',12,1,true],['archer',10,3.5],['chaser',19,1,true],['archer',21,6],['chaser',28,1]],
    [['chaser',7,1,true],['archer',12,3.5],['archer',18,6],['shield',19,1],['shield',24,1],['chaser',29,1,true]],
    [['shield',9,1,true],['chaser',12,1],['archer',8,3.5],['archer',22,6],['shield',18,1],['chaser',25,1,true],['shield',29,1]],
  ]},
  {name:'琥珀深庭',subtitle:'守卫密集，利用失衡逐一打开缺口。',color:'#edb77b',tint:'#c37a3c20',rooms:[
    [['chaser',7,1,true],['shield',11,1,true],['archer',9,3.5],['archer',20,6],['shield',18,1],['chaser',26,1],['shield',29,1]],
    [['shield',7,1],['chaser',11,1,true],['archer',12,3.5],['shield',18,1,true],['archer',22,6],['chaser',25,1,true],['shield',29,1]],
    [['chaser',7,1,true],['shield',10,1,true],['archer',8,3.5],['archer',12,3.5],['archer',22,6],['shield',19,1],['chaser',26,1,true]],
  ]},
  {name:'王庭根心',subtitle:'穿过最后的守阵，唤醒古树王庭。',color:'#e4a4b8',tint:'#8e497a20',rooms:[
    [['chaser',7,1,true],['shield',11,1,true],['archer',9,3.5],['archer',20,6],['shield',18,1,true],['chaser',25,1,true],['shield',29,1]],
    [['shield',7,1,true],['chaser',11,1,true],['archer',12,3.5],['archer',18,6],['shield',19,1,true],['chaser',25,1,true],['shield',29,1,true]],
    [['chaser',7,1,true],['shield',11,1,true],['archer',8,3.5],['archer',12,3.5],['archer',21,6],['shield',18,1,true],['chaser',25,1,true],['shield',29,1,true]],
  ]},
];
export function battleOptions(run){
  const floor=FLOORS[run.floor-1];
  return {weapon:run.weapon,boon:run.build,training:'all',dungeonLevel:run.dungeonLevel,weaponLevel:run.weaponLevel,autoRetry:false,
    room:{floor:run.floor,index:run.room,name:floor.name,tint:floor.tint,boss:run.stage==='boss'?run.floor:0,
      enemies:structuredClone(floor.rooms[run.room-1])}};
}
