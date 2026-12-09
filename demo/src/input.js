export function gamepadInput(pad) {
    const b=n=>!!pad.buttons[n]?.pressed, axis=pad.axes[0]||0;
  return {move:Math.abs(axis)>.22?Math.sign(axis):0,aim:Math.abs(pad.axes[3]||0)>.25?-(pad.axes[3]||0):0,down:(pad.axes[1]||0)>.5||b(13),jump:b(0),dodge:b(1),light:b(2),heavy:b(3),parry:b(4),focus:b(5),skill2:b(7),interact:b(6),map:b(8),pause:b(9)};
}
export class Input {
  constructor(canvas) {
    this.canvas=canvas;this.pointer=null;
    this.keys=new Set();this.mouse=new Set();this.pressed=new Set();this.mousePressed=new Set();this.padName='';this.device='键鼠';this.pause=false;this.retry=false;this.help=false;
    window.addEventListener('keydown',e=>{
      if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement) return;
      if(['Space','KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowDown','ShiftLeft','ShiftRight','Escape','Tab'].includes(e.code)) e.preventDefault();
      if(!e.repeat) {this.pressed.add(e.code);if(e.code==='Escape') this.pause=true;if(e.code==='KeyR') this.retry=true;if(e.code==='Tab') this.help=true;if(e.code==='KeyM')this.map=true;}
      this.keys.add(e.code);this.device='键鼠';
    });
    window.addEventListener('keyup',e=>this.keys.delete(e.code));
    const point=e=>{this.pointer={x:e.clientX,y:e.clientY};this.device='键鼠';};
    canvas.addEventListener('mousemove',point);
    canvas.addEventListener('mouseleave',()=>this.pointer=null);
    canvas.addEventListener('mousedown',e=>{e.preventDefault();point(e);this.mouse.add(e.button);this.mousePressed.add(e.button);});
    window.addEventListener('mouseup',e=>this.mouse.delete(e.button));
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    window.addEventListener('blur',()=>{this.clear();this.pause=true;});
    document.addEventListener('visibilitychange',()=>{if(document.hidden){this.clear();this.pause=true;}});
    this.padPause=false;
  }
  clear() {this.keys.clear();this.mouse.clear();this.pointer=null;this.consume();}
  consume() {this.pressed.clear();this.mousePressed.clear();}
  read() {
    const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected);
    let controller=null;this.menu={};
    if(pad) { controller=gamepadInput(pad);this.padName=pad.id;if(controller.pause&&!this.padPause) this.pause=true;this.padPause=controller.pause;
      if(controller.map&&!this.padMap)this.map=true;this.padMap=controller.map;
      const b=n=>!!pad.buttons[n]?.pressed;this.menu={up:b(12)||(pad.axes[1]||0)<-.5,down:b(13)||(pad.axes[1]||0)>.5,left:b(14)||(pad.axes[0]||0)<-.5,right:b(15)||(pad.axes[0]||0)>.5,confirm:b(0),back:b(1)};
      if(controller.move||controller.aim||Object.entries(controller).some(([k,v])=>k!=='pause'&&k!=='move'&&v===true))this.device='手柄';
    } else {this.padName='';this.padPause=false;this.padMap=false;}
    const k=code=>this.keys.has(code), tap=code=>k(code)||this.pressed.has(code);
    const input={move:Number(k('KeyD')||k('ArrowRight'))-Number(k('KeyA')||k('ArrowLeft')),aim:Number(k('KeyW'))-Number(k('KeyS')),down:k('KeyS')||k('ArrowDown'),jump:tap('Space'),light:this.mouse.has(0)||this.mousePressed.has(0)||tap('KeyJ'),heavy:this.mouse.has(2)||this.mousePressed.has(2)||tap('KeyK'),dodge:tap('ShiftLeft')||tap('ShiftRight'),parry:tap('KeyQ'),focus:tap('KeyE'),skill2:tap('KeyF')};
    input.interact=tap('KeyG');
    if(controller) {if(!input.move)input.move=controller.move;if(!input.aim)input.aim=controller.aim;for(const key of ['down','jump','light','heavy','dodge','parry','focus','skill2','interact'])input[key] ||= controller[key];}
    if(this.pointer&&!input.aim&&this.device!=='手柄'){
      const r=this.canvas.getBoundingClientRect(),x=(this.pointer.x-r.left)/r.width*32,y=16-(this.pointer.y-r.top)/r.height*18;
      if(x>=0&&x<=32&&y>=0&&y<=16)input.aimTarget={x,y};
    }
    return input;
  }
}
