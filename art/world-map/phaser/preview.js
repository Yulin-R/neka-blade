import { createWorldMapScene } from './WorldMapScene.js';
const detail=document.getElementById('detail');
let scene;
const Scene=createWorldMapScene(Phaser,{
  onReady(value){scene=value;window.__worldMap={ready:true,scene,inspect:()=>scene.inspect()};document.getElementById('status').textContent='PHASER '+Phaser.VERSION+' · 地图已就绪';},
  onChange(state){detail.textContent=state.access.allowed?'当前选择：'+(state.selected==='forest-court'?'森之王庭':state.selected==='stele-outskirts'?'断碑外缘':state.selected==='camp'?'守望营地':'王庭深处'):state.access.reasons.join('；');},
  onCamp(){detail.textContent='营地入口已选中：修习、制作与档案由正式营地场景接管。';},
  onExpedition(selection){detail.textContent='路线预览：鹿径入口 → 断桥夹道 → 棘枪前庭 → 整备 → 撤离或断碑守卫。';window.__worldMap.lastSelection=selection;}
});
const game=new Phaser.Game({type:Phaser.WEBGL,parent:'game',width:640,height:360,pixelArt:true,roundPixels:true,antialias:false,backgroundColor:'#202f2b',banner:false,scene:Scene});
document.getElementById('world').onclick=()=>scene?.setView('world');
document.getElementById('forest').onclick=()=>scene?.setView('forest');
for(const [id,method] of [['whitebox','setWhitebox'],['hitboxes','setHitboxes']])document.getElementById(id).onclick=event=>{if(!scene)return;const pressed=event.currentTarget.getAttribute('aria-pressed')!=='true';scene[method](pressed);event.currentTarget.setAttribute('aria-pressed',String(pressed));};
function resize(){const scale=Number(document.getElementById('scale').value);game.scale.setZoom(scale);document.getElementById('game').style.width=640*scale+'px';document.getElementById('game').style.height=360*scale+'px';}
document.getElementById('scale').onchange=resize;
resize();
