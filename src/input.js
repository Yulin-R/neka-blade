export const DEFAULT_BINDINGS=Object.freeze({left:'KeyA',right:'KeyD',down:'KeyS',jump:'Space',light:'KeyJ',heavy:'KeyK',dodge:'ShiftLeft',parry:'KeyQ',focus:'KeyE',retry:'KeyR',pause:'Escape',help:'Tab'});
const bindingKey='forestbound-controls-v1';
const validCode=code=>typeof code==='string'&&/^(Key[A-Z]|Digit[0-9]|Numpad[A-Za-z0-9]+|Arrow(Left|Right|Up|Down)|Space|Tab|Escape|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Minus|Equal|Backquote|CapsLock|F([1-9]|1[0-2]))$/.test(code);
export function normalizeBindings(raw){
  const out={...DEFAULT_BINDINGS};
  if(!raw||typeof raw!=='object')return out;
  const used=new Set();
  for(const action of Object.keys(out))if(validCode(raw[action])&&!used.has(raw[action])){out[action]=raw[action];used.add(raw[action]);}else return {...DEFAULT_BINDINGS};
  return out;
}
export function keyLabel(code){return ({Space:'空格',Escape:'Esc',ShiftLeft:'左 Shift',ShiftRight:'右 Shift',ControlLeft:'左 Ctrl',ControlRight:'右 Ctrl',AltLeft:'左 Alt',AltRight:'右 Alt',ArrowLeft:'←',ArrowRight:'→',ArrowDown:'↓',ArrowUp:'↑',Backquote:String.fromCharCode(96),BracketLeft:'[',BracketRight:']',Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/',Backslash:'\\',Minus:'-',Equal:'='})[code]||code.replace(/^Key|^Digit/,'');}
export function gamepadInput(pad) {
  const b=n=>!!pad.buttons[n]?.pressed,axis=pad.axes[0]||0;
  return {move:Math.abs(axis)>.22?Math.sign(axis):0,down:(pad.axes[1]||0)>.5||b(13),jump:b(0),dodge:b(1),light:b(2),heavy:b(3),parry:b(4),focus:b(5),pause:b(9)};
}
export class Input {
  constructor(canvas) {
    this.bindings={...DEFAULT_BINDINGS};
    try{this.bindings=normalizeBindings(JSON.parse(localStorage.getItem(bindingKey)));}catch{}
    this.keys=new Set();this.mouse=new Set();this.pressed=new Set();this.mousePressed=new Set();this.padName='';this.device='键鼠';this.pause=false;this.retry=false;this.help=false;this.bindingCapture=null;
    window.addEventListener('keydown',e=>{
      if(this.bindingCapture){
        e.preventDefault();e.stopImmediatePropagation();if(e.repeat)return;
        if(e.code==='Escape'){this.cancelBinding();return;}
        if(!validCode(e.code))return;
        const capture=this.bindingCapture;this.bindingCapture=null;
        const result=this.setBinding(capture.action,e.code);this.clear();capture.resolve(result);return;
      }
      if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||e.target instanceof HTMLTextAreaElement||e.target?.isContentEditable)return;
      if(Object.values(this.bindings).includes(e.code)||['ArrowLeft','ArrowRight','ArrowDown','ShiftRight'].includes(e.code))e.preventDefault();
      if(!e.repeat){this.pressed.add(e.code);for(const action of ['pause','retry','help'])if(e.code===this.bindings[action])this[action]=true;}
      this.keys.add(e.code);this.device='键鼠';
    },true);
    window.addEventListener('keyup',e=>this.keys.delete(e.code));
    canvas.addEventListener('mousedown',e=>{e.preventDefault();this.mouse.add(e.button);this.mousePressed.add(e.button);this.device='键鼠';});
    window.addEventListener('mouseup',e=>this.mouse.delete(e.button));
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    window.addEventListener('blur',()=>{this.clear();this.pause=true;this.cancelBinding();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden){this.clear();this.pause=true;this.cancelBinding();}});
    this.padPause=false;
  }
  setBinding(action,code){
    if(!(action in DEFAULT_BINDINGS)||!validCode(code))throw new Error('无效的键位');
    const swapped=Object.keys(this.bindings).find(k=>k!==action&&this.bindings[k]===code);
    if(swapped)this.bindings[swapped]=this.bindings[action];
    this.bindings[action]=code;this.clear();this.pause=false;this.retry=false;this.help=false;this.persistBindings();return {action,code,swapped:swapped||null};
  }
  persistBindings(){try{localStorage.setItem(bindingKey,JSON.stringify(this.bindings));}catch{}}
  resetBindings(){this.cancelBinding();this.bindings={...DEFAULT_BINDINGS};this.clear();this.persistBindings();}
  bindingLabel(action){return keyLabel(this.bindings[action]);}
  awaitBinding(action){
    if(!(action in DEFAULT_BINDINGS))return Promise.reject(new Error('无效的动作'));
    this.cancelBinding();this.clear();this.pause=false;this.retry=false;this.help=false;
    return new Promise(resolve=>{this.bindingCapture={action,resolve};});
  }
  cancelBinding(){if(this.bindingCapture){const capture=this.bindingCapture;this.bindingCapture=null;capture.resolve({cancelled:true});}this.clear();}
  clear(){this.keys.clear();this.mouse.clear();this.consume();}
  consume(){this.pressed.clear();this.mousePressed.clear();}
  read(){
    const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected);
    let controller=null;this.menu={};
    if(pad){controller=gamepadInput(pad);this.padName=pad.id;if(controller.pause&&!this.padPause)this.pause=true;this.padPause=controller.pause;
      const b=n=>!!pad.buttons[n]?.pressed;this.menu={up:b(12)||(pad.axes[1]||0)<-.5,down:b(13)||(pad.axes[1]||0)>.5,left:b(14)||(pad.axes[0]||0)<-.5,right:b(15)||(pad.axes[0]||0)>.5,confirm:b(0),back:b(1)};
      if(controller.move||Object.entries(controller).some(([k,v])=>k!=='pause'&&k!=='move'&&v===true))this.device='手柄';
    }else{this.padName='';this.padPause=false;}
    if(this.bindingCapture)return {move:0};
    const k=code=>this.keys.has(code),tap=code=>k(code)||this.pressed.has(code),held=action=>k(this.bindings[action]),pressed=action=>tap(this.bindings[action]);
    const alias=(action,code)=>this.bindings[action]===DEFAULT_BINDINGS[action]&&k(code);
    const input={move:Number(held('right')||alias('right','ArrowRight'))-Number(held('left')||alias('left','ArrowLeft')),down:held('down')||alias('down','ArrowDown'),jump:pressed('jump'),light:this.mouse.has(0)||this.mousePressed.has(0)||pressed('light'),heavy:this.mouse.has(2)||this.mousePressed.has(2)||pressed('heavy'),dodge:pressed('dodge')||(this.bindings.dodge==='ShiftLeft'&&tap('ShiftRight')),parry:pressed('parry'),focus:pressed('focus')};
    if(controller){if(!input.move)input.move=controller.move;for(const key of ['down','jump','light','heavy','dodge','parry','focus'])input[key] ||= controller[key];}
    return input;
  }
}
