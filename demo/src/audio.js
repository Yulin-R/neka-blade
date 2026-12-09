export class Audio {
  constructor(){this.enabled=true;this.context=null;this.volume=.12;}
  unlock(){if(!this.context){const C=window.AudioContext||window.webkitAudioContext;if(C)this.context=new C();}this.context?.resume();}
  play(type){
    if(!this.enabled||!this.context||this.context.state!=='running')return;
    const notes={swing:[420,110,.07,'triangle'],hit:[170,55,.09,'sawtooth'],kill:[290,75,.14,'triangle'],block:[1250,730,.12,'square'],break:[190,52,.2,'sawtooth'],parry:[1100,1700,.16,'sine'],hurt:[95,40,.18,'sawtooth'],death:[150,35,.15,'triangle'],focus:[360,880,.25,'sine'],'aim-lock':[680,680,.045,'sine'],warning:[260,390,.06,'sine'],shot:[680,180,.07,'triangle'],clear:[440,880,.6,'sine'],dodge:[180,75,.08,'triangle'],evade:[600,950,.12,'sine'],jump:[150,230,.05,'sine']};
    notes['focus-end']=[880,360,.18,'sine'];notes.restart=[330,660,.12,'sine'];notes.skill=[520,1260,.18,'sine'];
    notes.shrine=[540,1360,.5,'sine'];
    notes['lethal-warning']=[150,420,.45,'square'];notes.thunder=[80,25,.3,'sawtooth'];
    notes.resonance=[700,1400,.22,'sine'];notes['core-open']=[500,1800,.5,'triangle'];notes.execute=[1400,180,.4,'triangle'];
    const note=notes[type];if(!note)return;
    const [from,to,duration,wave]=note,t=this.context.currentTime,o=this.context.createOscillator(),gain=this.context.createGain();
    o.type=wave;o.frequency.setValueAtTime(from,t);o.frequency.exponentialRampToValueAtTime(to,t+duration);
    gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(this.volume*(wave==='square'?.3:1),t+.008);gain.gain.exponentialRampToValueAtTime(.001,t+duration);
    o.connect(gain);gain.connect(this.context.destination);o.start(t);o.stop(t+duration+.01);
  }
}
