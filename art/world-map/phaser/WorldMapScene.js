import { evaluateAccess } from '../access.mjs';

// Export a Scene factory so the consumer keeps control of its Phaser import and game flow.
export function createWorldMapScene(Phaser, options = {}) {
  const assetBase = options.assetBase ?? new URL('../assets/', import.meta.url).href;
  const asset = file => assetBase.replace(/\/?$/, '/') + file;
  const prefix = (options.key ?? 'WorldMap') + ':';
  const font = '"Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  return class WorldMapScene extends Phaser.Scene {
    constructor() { super(options.key ?? 'WorldMap'); this.view = 'world'; this.selected = null; this.whitebox = false; this.hitboxes = false; this.loadErrors = []; }
    preload() {
      this.load.json(prefix + 'data', asset('map-data.json'));
      for (const name of ['world-base','forest-base','world-routes','forest-routes','landmark-camp','landmark-court','landmark-stele','landmark-unknown']) this.load.image(prefix + name, asset(name + '.png'));
      this.load.on('loaderror', file => this.loadErrors.push(file.url));
    }
    create() {
      this.dataSet = this.cache.json.get(prefix + 'data');
      if (!this.dataSet || this.loadErrors.length) throw new Error('World map assets failed: ' + this.loadErrors.join(', '));
      this.progress = options.progress ?? {};
      this.mapLayer = this.add.container(0,0);
      this.uiLayer = this.add.container(0,0);
      // Phaser may replay the same queued DOM event when another key arrives before POST_STEP.
      const handledKeys = new WeakSet();
      this.input.keyboard.on('keydown', event => {
        if (handledKeys.has(event)) return;
        handledKeys.add(event);
        switch (event.code) {
          case 'Escape': this.setView('world'); break;
          case 'ArrowLeft': case 'ArrowUp': this.moveSelection(-1); break;
          case 'ArrowRight': case 'ArrowDown': this.moveSelection(1); break;
          case 'Enter': case 'NumpadEnter': this.activate(); break;
        }
      });
      this.setView(options.initialView === 'forest' ? 'forest' : 'world');
      options.onReady?.(this);
    }
    text(x,y,label,size=12,color='#e2d2aa') {
      return this.add.text(Math.round(x),Math.round(y),label,{fontFamily:font,fontSize:size,color,resolution:1}).setOrigin(0,0);
    }
    button(x,y,w,h,label,onClick,enabled=true) {
      const c = this.add.container(x,y);
      const fill = this.add.rectangle(0,0,w,h,enabled?0x3d4b3c:0x354039).setOrigin(0).setStrokeStyle(1,enabled?0x939061:0x596044);
      const text = this.text(w/2,h/2,label,12,enabled?'#e2d2aa':'#939061').setOrigin(.5);
      c.add([fill,text]);
      if (enabled) {
        fill.setInteractive({useHandCursor:true});
        fill.on('pointerover',()=>fill.setStrokeStyle(1,0xf0daa0));
        fill.on('pointerout',()=>{fill.setFillStyle(0x3d4b3c);fill.setStrokeStyle(1,0x939061);text.y=h/2;});
        fill.on('pointerdown',()=>{fill.setFillStyle(0x2b3935);text.y=h/2+1;});
        fill.on('pointerup',()=>{text.y=h/2;fill.setFillStyle(0x3d4b3c);onClick();});
      }
      return c;
    }
    setView(view) {
      if (!this.dataSet.views[view]) return;
      this.view=view;
      this.selected=this.dataSet.views[view].nodes.find(n=>n.kind===(view==='world'?'region':'dungeon')).id;
      this.draw();
    }
    setProgress(progress) { this.progress=progress; this.draw(); }
    access(node) {
      const own=evaluateAccess(node,this.progress);
      if(this.view!=='forest'||node.kind==='camp'||own.code==='unreleased')return own;
      const parent=this.dataSet.views.world.nodes.find(n=>n.id==='forest-court');
      const regional=evaluateAccess(parent,this.progress);
      if(regional.code==='unreleased')return regional;
      const reasons=[...new Set([...regional.reasons,...own.reasons])];
      return {allowed:reasons.length===0,code:reasons.length?'requirements':'available',reasons};
    }
    moveSelection(delta) {
      const nodes=this.dataSet.views[this.view].nodes,index=nodes.findIndex(n=>n.id===this.selected);
      this.selected=nodes[(index+delta+nodes.length)%nodes.length].id; this.draw();
    }
    selectNode(id) {
      const node=this.dataSet.views[this.view].nodes.find(n=>n.id===id);
      if (!node) return;
      this.selected=id;
      if(node.kind==='region')this.setView('forest'); else this.draw();
    }
    setWhitebox(value) { this.whitebox=Boolean(value);this.draw(); }
    setHitboxes(value) { this.hitboxes=Boolean(value);this.draw(); }
    activate() {
      const node=this.dataSet.views[this.view].nodes.find(n=>n.id===this.selected);
      const access=this.access(node);
      if(!access.allowed)return;
      if(node.action==='open-forest'){this.setView('forest');return;}
      if(node.action==='camp'){options.onCamp?.(node);this.events.emit('camp-selected',node);return;}
      if(node.action==='route-preview'){
        // This is an integration event, never a fabricated battle scene or settlement.
        const selection={regionId:'forest-court',dungeonId:node.id,difficulty:'normal'};
        options.onExpedition?.(selection);
        this.events.emit('expedition-selected',selection);
      }
    }
    draw() {
      this.mapLayer.removeAll(true);this.uiLayer.removeAll(true);
      const view=this.dataSet.views[this.view],selected=view.nodes.find(n=>n.id===this.selected);
      const access=this.access(selected);
      if(!this.whitebox){
        this.mapLayer.add(this.add.image(0,0,prefix+this.view+'-base').setOrigin(0));
        this.mapLayer.add(this.add.image(0,0,prefix+this.view+'-routes').setOrigin(0));
      }else{
        const g=this.add.graphics().fillStyle(0x28382f).fillRect(0,0,640,360).fillStyle(0xb9b49c).fillRect(16,46,608,242);
        g.fillStyle(0x7e8b6c).fillPoints(view.outline.map(([x,y])=>({x,y})),true);
        g.lineStyle(1,0xe6dfbc,.25);for(let x=16;x<625;x+=16)g.lineBetween(x,46,x,288);for(let y=48;y<289;y+=16)g.lineBetween(16,y,624,y);
        for(const route of view.routes){g.lineStyle(route.style==='future'?1:3,0x35483b,1);for(let i=1;i<route.points.length;i++){const a=route.points[i-1],b=route.points[i];g.lineBetween(...a,...b);}}
        this.mapLayer.add(g);
      }
      this.nodeObjects=[];
      const focus=this.add.graphics();
      for(const node of view.nodes){
        const allowed=this.access(node).allowed;
        const image=this.whitebox?this.add.rectangle(node.x,node.y,40,40,node.availability==='unreleased'?0x70796b:0x425b45):this.add.image(node.x,node.y,prefix+'landmark-'+node.icon);
        image.setInteractive({useHandCursor:true});
        const baseY=node.y;
        image.on('pointerover',()=>{if(allowed)image.setY(baseY-1);});
        image.on('pointerout',()=>image.setY(baseY));
        image.on('pointerdown',()=>image.setY(baseY+1));
        image.on('pointerup',()=>this.selectNode(node.id));
        if(node.availability==='unreleased')image.setAlpha(.66);
        this.mapLayer.add(image);this.nodeObjects.push(image);
        const label=this.text(node.x,node.y+32,node.name,13,'#253e33').setOrigin(.5,0);
        label.setInteractive({useHandCursor:true}).on('pointerup',()=>this.selectNode(node.id));
        this.mapLayer.add(label);
        if(node.id===this.selected){focus.lineStyle(1,0xf0daa0).strokeRect(node.x-33,node.y-33,66,66);focus.lineStyle(1,0x394b43).strokeRect(node.x-35,node.y-35,70,70);}
        if(this.hitboxes)focus.lineStyle(1,0xf0daa0).strokeRect(node.x-32,node.y-32,64,64);
      }
      this.mapLayer.add(focus);
      this.mapLayer.add(this.text(view.blankLabel.x,view.blankLabel.y,view.blankLabel.text,17,'#6a624d').setOrigin(.5));
      this.mapLayer.add(this.text(view.blankLabel.x,view.blankLabel.y+23,view.blankLabel.subtext,11,'#6a624d').setOrigin(.5));
      const bars=this.add.graphics().fillStyle(0x202f2b).fillRect(8,5,624,34).fillRect(8,299,624,54);
      bars.lineStyle(1,0x747550).strokeRect(8,299,624,54);this.uiLayer.add(bars);
      this.uiLayer.add(this.button(16,12,100,20,'世界旧图',()=>this.setView('world')));
      this.uiLayer.add(this.button(124,12,100,20,'森之王庭',()=>this.setView('forest')));
      this.uiLayer.add(this.text(620,15,view.subtitle,11).setOrigin(1,0));
      const requirements=selected.requirements;
      const gateText=selected.kind==='camp'?'安全整备据点':selected.availability==='unreleased'?'尚未开放':requirements.minLevel==null?'最低 / 推荐等级：待配置':'最低 Lv.'+requirements.minLevel+' / 推荐 '+(requirements.recommendedLevel??'待配置');
      this.uiLayer.add(this.text(20,307,selected.name+'  ·  '+gateText,12));
      const description=access.allowed?selected.description:access.reasons.join('；');
        const info=this.text(20,328,description,11);info.setWordWrapWidth(490);this.uiLayer.add(info);
      const action=selected.kind==='region'?'查看地区':selected.kind==='camp'?'返回营地':selected.availability==='unreleased'?'尚未开放':'路线预览';
      this.uiLayer.add(this.button(541,315,78,25,action,()=>this.activate(),access.allowed));
      this.events.emit('map-change',this.inspect());
      options.onChange?.(this.inspect());
    }
    inspect() {
      const node=this.dataSet.views[this.view].nodes.find(n=>n.id===this.selected);
      return {phaser:Phaser.VERSION,view:this.view,selected:this.selected,whitebox:this.whitebox,hitboxes:this.hitboxes,access:this.access(node),missingTextures:this.dataSet.files.filter(f=>!this.textures.exists(prefix+f.replace('.png',''))),loadErrors:[...this.loadErrors],size:[640,360]};
    }
  };
}
