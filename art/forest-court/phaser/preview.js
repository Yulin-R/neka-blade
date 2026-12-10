const W=1024,H=576,TILE=32;
const SUN={sources:[[82,190],[255,200],[452,204]],radius:760,color:0xffe8bc,intensity:.15,rotation:Math.PI/4,inner:Math.PI/10,outer:Math.PI/2.6,z:28};
function makeSunShafts(scene){
  const texture=scene.textures.createCanvas('court-sunshafts',W,H),ctx=texture.getContext(),image=ctx.createImageData(W,H),rays=[
    {from:[82,190],to:[382,490],width:[14,68],alpha:38,phase:.4},
    {from:[255,200],to:[565,510],width:[18,88],alpha:31,phase:1.8},
    {from:[452,204],to:[752,504],width:[15,74],alpha:27,phase:3.1},
  ];
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    let alpha=0;
    for(const ray of rays){
      const dx=ray.to[0]-ray.from[0],dy=ray.to[1]-ray.from[1],length2=dx*dx+dy*dy;
      const t=((x-ray.from[0])*dx+(y-ray.from[1])*dy)/length2;if(t<0||t>1)continue;
      const side=Math.abs((x-ray.from[0])*dy-(y-ray.from[1])*dx)/Math.sqrt(length2),width=ray.width[0]+(ray.width[1]-ray.width[0])*t;
      if(side>=width)continue;
      const smooth=v=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v);};
      const along=smooth(t/.09)*(1-smooth((t-.78)/.22)),across=1-smooth(side/width);
      const breakup=.82+.18*Math.sin(x*.017+ray.phase)*Math.sin(y*.012-ray.phase*.7);
      alpha=Math.max(alpha,ray.alpha*along*across*across*breakup);
    }
    if(alpha>1){const i=(y*W+x)*4;image.data[i]=255;image.data[i+1]=220;image.data[i+2]=164;image.data[i+3]=Math.round(alpha);}
  }
  ctx.putImageData(image,0,0);texture.refresh();
}
class CourtScene extends Phaser.Scene {
  constructor(){super('court');this.debug=false;this.whitebox=false;this.lighting=true;}
  preload(){
    this.load.image({key:'terrain',url:'../assets/terrain.png',normalMap:'../assets/terrain-normal.png'});
    this.load.atlas({key:'props',textureURL:'../assets/props.png',normalMap:'../assets/props-normal.png',atlasURL:'../assets/props.json'});
    for(const kind of ['sky','far','mid'])this.load.image(kind,'../assets/background-'+kind+'.png');
    this.load.image({key:'hero',url:'../assets/reference-hero.png',normalMap:'../assets/reference-hero-normal.png'});
    this.load.image('room-shadow','../assets/sample-room-shadow.png');
    this.load.tilemapTiledJSON('room','../assets/sample-room.json');
  }
  create(){
    this.lights.enable().setAmbientColor(0xe8eedf);
    this.sunLights=SUN.sources.map(([x,y])=>this.lights.addConeLight(x,y,SUN.radius,SUN.color,SUN.intensity,SUN.rotation,SUN.inner,SUN.outer,SUN.z));
    this.lanternLight=this.lights.addLight(306,382,112,0xffb86b,.32);
    this.springLight=this.lights.addLight(710,235,138,0x8eeaff,.28);
    makeSunShafts(this);
    this.artObjects=[];
    for(const [i,kind]of ['sky','far','mid'].entries())this.artObjects.push(this.add.image(0,0,kind).setOrigin(0).setScrollFactor([0,.22,.5][i]));
    this.sunShafts=this.add.image(0,0,'court-sunshafts').setOrigin(0).setDepth(12).setBlendMode(Phaser.BlendModes.ADD);
    this.roomShadow=this.add.image(0,0,'room-shadow').setOrigin(0).setDepth(11);
    this.map=this.make.tilemap({key:'room'});
    const tiles=this.map.addTilesetImage('forest-court','terrain',32,32,0,0);
    this.solid=this.map.createLayer('Solid',tiles,0,0).setDepth(10);
    this.oneway=this.map.createLayer('OneWay',tiles,0,0).setDepth(10);
    for(const layer of [this.solid,this.oneway]){layer.lighting=true;layer.selfShadow={enabled:true,penumbra:.22,diffuseFlatThreshold:.32};}
    this.solid.setCollisionByExclusion([-1]);
    this.oneway.forEachTile(tile=>{if(tile.index>=0)tile.setCollision(false,false,true,false);});
    for(const obj of this.map.getObjectLayer('Props').objects){
      const behind=/court-arch|root-tree|column|banner/.test(obj.name);
      this.artObjects.push(this.add.image(obj.x,obj.y,'props',obj.name).setOrigin(.5,1).setDepth(behind?5:15).setLighting(true).setSelfShadow(true,.22,.32));
    }
    this.player=this.physics.add.image(84,420,'hero').setDepth(20).setCollideWorldBounds(true).setLighting(true).setSelfShadow(true,.22,.32);
    this.player.body.setSize(22,50).setOffset(25,12);
    this.physics.add.collider(this.player,this.solid);
    this.physics.add.collider(this.player,this.oneway);
    this.keys=this.input.keyboard.addKeys({left:'A',right:'D',jump:'SPACE',reset:'R'});
    this.input.keyboard.on('keydown-SPACE',()=>{if(this.player.body.blocked.down)this.player.setVelocityY(-384);});
    this.cursors=this.input.keyboard.createCursorKeys();
    this.white=this.add.graphics().setDepth(11).setVisible(false);
    for(const layer of [this.solid,this.oneway])layer.forEachTile(t=>{if(t.index<0)return;this.white.fillStyle(layer===this.oneway?0x9cbdab:0x718a7b,1).fillRect(t.pixelX,t.pixelY,32,layer===this.oneway?12:32);this.white.lineStyle(1,0xd4e4d2,.4).strokeRect(t.pixelX,t.pixelY,32,layer===this.oneway?12:32);});
    this.lines=this.add.graphics().setDepth(30).setVisible(false);
    this.drawDebug();
    document.getElementById('whitebox').onclick=()=>{this.whitebox=!this.whitebox;for(const o of this.artObjects)o.setVisible(!this.whitebox);this.solid.setVisible(!this.whitebox);this.oneway.setVisible(!this.whitebox);this.white.setVisible(this.whitebox);for(const o of [this.sunShafts,this.roomShadow])o.setVisible(this.lighting&&!this.whitebox);document.getElementById('whitebox').classList.toggle('active',this.whitebox);};
    document.getElementById('debug').onclick=()=>{this.debug=!this.debug;this.lines.setVisible(this.debug);document.getElementById('debug').classList.toggle('active',this.debug);};
    document.getElementById('lighting').onclick=()=>{this.lighting=!this.lighting;this.applyLighting();document.getElementById('lighting').classList.toggle('active',this.lighting);};
    document.getElementById('reset').onclick=()=>this.resetPlayer();
    this.applyLighting();
    const inspect=()=>({phaser:Phaser.VERSION,renderer:this.game.renderer.type===Phaser.WEBGL?'WebGL':'Canvas',missingTextures:['terrain','props','sky','far','mid','hero','court-sunshafts','room-shadow'].filter(k=>!this.textures.exists(k)).length,tileSize:TILE,tileCount:this.solid.getTilesWithin().filter(t=>t.index>=0).length+this.oneway.getTilesWithin().filter(t=>t.index>=0).length,debug:this.debug,whitebox:this.whitebox,lighting:this.lighting,visibleLights:this.lights.visibleLights,sunlight:{sources:SUN.sources.map(([x,y])=>({x,y})),direction:[Math.cos(SUN.rotation),Math.sin(SUN.rotation)],radius:SUN.radius,z:SUN.z,shafts:this.sunShafts.visible,shaftsDepth:this.sunShafts.depth,shadow:this.roomShadow.visible,shadowDepth:this.roomShadow.depth,selfShadow:this.solid.selfShadow.enabled&&this.oneway.selfShadow.enabled},normalMaps:{terrain:!!this.textures.get('terrain').dataSource[0],props:!!this.textures.get('props').dataSource[0],hero:!!this.textures.get('hero').dataSource[0]}});
    window.__court={ready:true,scene:this,player:this.player,inspect};
    document.getElementById('status').textContent='PHASER 4.2.1 · 素材已就绪';
  }
  resetPlayer(){this.player.setPosition(84,420);this.player.body.reset(84,420);this.player.setVelocity(0,0);}
  applyLighting(){
    this.lights[this.lighting?'enable':'disable']();
    for(const o of [...this.artObjects,this.player])if(o?.setLighting){const lit=this.lighting&&(o===this.player||o.texture.key==='props');o.setLighting(lit);o.setSelfShadow(lit,.22,.32);}
    for(const layer of [this.solid,this.oneway])if(layer){layer.lighting=this.lighting;layer.selfShadow={enabled:this.lighting,penumbra:.22,diffuseFlatThreshold:.32};}
    this.sunShafts?.setVisible(this.lighting&&!this.whitebox);
    this.roomShadow?.setVisible(this.lighting&&!this.whitebox);
  }
  drawDebug(){this.lines.clear().lineStyle(1,0xe2c477,1);this.solid.forEachTile(t=>{if(t.index>=0)this.lines.strokeRect(t.pixelX+.5,t.pixelY+.5,31,31);});this.lines.lineStyle(2,0x7fe5d5,1);this.oneway.forEachTile(t=>{if(t.index>=0)this.lines.lineBetween(t.pixelX,t.pixelY,t.pixelX+32,t.pixelY);});}
  update(){if(!this.player)return;const left=this.keys.left.isDown||this.cursors.left.isDown,right=this.keys.right.isDown||this.cursors.right.isDown;this.player.setVelocityX(left?-224:right?224:0);if(Phaser.Input.Keyboard.JustDown(this.keys.reset)||this.player.y>555)this.resetPlayer();}
}
const game=new Phaser.Game({type:Phaser.WEBGL,parent:'game',width:W,height:H,pixelArt:true,roundPixels:true,antialias:false,backgroundColor:'#203e38',banner:false,maxLights:8,selfShadow:false,physics:{default:'arcade',arcade:{gravity:{y:768},debug:false}},scene:CourtScene});
for(const button of document.querySelectorAll('[data-tab]'))button.onclick=()=>{
  const tab=button.dataset.tab;
  document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b===button));
  document.getElementById('game').style.display=tab==='scene'?'flex':'none';
  document.getElementById('atlas').style.display=tab==='scene'?'none':'block';
  if(tab!=='scene'){const image=document.getElementById('atlas-image');image.src='../assets/'+tab+'.png';image.style.width=tab==='terrain'?'768px':'1024px';}
};
