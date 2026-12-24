let ctx: AudioContext | null = null;
export function soundEnabled(){try{return localStorage.getItem("rc-sound")==="on";}catch{return false;}}
export function setSoundEnabled(enabled:boolean){try{localStorage.setItem("rc-sound",enabled?"on":"off");}catch{/* unavailable */}}
export function playWireSound(){
  if (!soundEnabled() || typeof window==="undefined" || !window.AudioContext) return;
  try {
    ctx??=new AudioContext();
    void ctx.resume().catch(()=>undefined);
    const now=ctx.currentTime;
    for(let i=0;i<3;i++){
      const o=ctx.createOscillator(),g=ctx.createGain(),t=now+i*0.095;
      o.type="sine";o.frequency.value=i===2?480:700;
      g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.025,t+0.012);g.gain.exponentialRampToValueAtTime(0.0001,t+0.065);
      o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+0.07);
    }
  }catch{/* audio is optional */}
}

function ctxNow(): {ctx: AudioContext; now: number} | null {
  if (!soundEnabled() || typeof window==="undefined" || !window.AudioContext) return null;
  try {
    ctx??=new AudioContext();
    void ctx.resume().catch(()=>undefined);
    return {ctx, now: ctx.currentTime};
  }catch{return null;}
}

/** Crisp telegraph-key / stamp click on submitting orders. */
export function playOrderSound(){
  const r=ctxNow();if(!r)return;
  try{
    const o=r.ctx.createOscillator(),g=r.ctx.createGain();
    o.type="square";o.frequency.value=150;
    g.gain.setValueAtTime(0.0001,r.now);g.gain.exponentialRampToValueAtTime(0.05,r.now+0.01);g.gain.exponentialRampToValueAtTime(0.0001,r.now+0.09);
    o.connect(g);g.connect(r.ctx.destination);o.start(r.now);o.stop(r.now+0.1);
  }catch{/* audio is optional */}
}

/** Distant low-pass-filtered rumble when new public gunfire appears. */
export function playArtillerySound(){
  const r=ctxNow();if(!r)return;
  try{
    const dur=1.1;
    const buffer=r.ctx.createBuffer(1,Math.floor(r.ctx.sampleRate*dur),r.ctx.sampleRate);
    const data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*Math.pow(1-i/data.length,2);
    const src=r.ctx.createBufferSource();src.buffer=buffer;
    const filter=r.ctx.createBiquadFilter();filter.type="lowpass";filter.frequency.value=180;
    const g=r.ctx.createGain();
    g.gain.setValueAtTime(0.0001,r.now);g.gain.exponentialRampToValueAtTime(0.12,r.now+0.08);g.gain.exponentialRampToValueAtTime(0.0001,r.now+dur);
    src.connect(filter);filter.connect(g);g.connect(r.ctx.destination);src.start(r.now);src.stop(r.now+dur);
  }catch{/* audio is optional */}
}

/** Urgent two-tone dispatch chime when a crisis activates. */
export function playCrisisSound(){
  const r=ctxNow();if(!r)return;
  try{
    [660,880,660,880].forEach((f,i)=>{
      const o=r.ctx.createOscillator(),g=r.ctx.createGain(),t=r.now+i*0.14;
      o.type="triangle";o.frequency.value=f;
      g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(0.08,t+0.015);g.gain.exponentialRampToValueAtTime(0.0001,t+0.12);
      o.connect(g);g.connect(r.ctx.destination);o.start(t);o.stop(t+0.13);
    });
  }catch{/* audio is optional */}
}
