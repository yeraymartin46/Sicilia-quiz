/* Sicília Quiz: utilidades, música y ambientaciones (fondos, mascota, emojis). */
/* ---------- utilities ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const LS = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } }
};
const uid = () => Math.random().toString(36).slice(2, 10);
const DOMAIN = "iesicilia.cat";
function toast(msg){ document.querySelectorAll(".toast").forEach(x=>x.remove()); const t=document.createElement("div"); t.className="toast"; t.setAttribute("role","status"); t.textContent=msg; document.body.appendChild(t); setTimeout(()=>t.remove(), Math.max(2600, String(msg).length*70)); }
function fmtDate(iso){ const d=new Date(iso); return d.toLocaleDateString("ca-ES",{day:"numeric",month:"short",year:"numeric"}); }
function rng(seed){ let s=seed>>>0; return ()=>{ s=(s*1664525+1013904223)>>>0; return s/4294967296; }; }

/* ---------- themes & music ---------- */
const THEMES = {
  pizarra:{name:"Pissarra", c:["#1e3a2c","#e9b949","#79c3df","#ea7d6f","#b6da78"]},
  neon:{name:"Neó", c:["#110a28","#ff3ea5","#21d8de","#f9c80e","#8a6bff"]},
  mar:{name:"Mediterrani", c:["#0b4466","#ff8a3d","#3fd3e6","#ffd43b","#9be15d"]},
  volca:{name:"Volcà", c:["#2d0f0c","#ff5a36","#ffb020","#f5e6c8","#c46bff"]},
  paper:{name:"Quadern", c:["#fbf8f1","#2856d8","#d8342a","#178a4c","#b7790a"]}
};
/* Músiques originals del joc (fitxers a music/), per moments. loop: [inici, final] en segons del tros que es repeteix. */
const TRACKS = {
  lofi:{name:"Lo-fi", mo:"lobby", loop:[0,24]},
  trap:{name:"Trap", mo:"lobby", loop:[0,27.4286]},
  rap:{name:"Rap clàssic", mo:"lobby", loop:[0,32]},
  dembow:{name:"Dembow", mo:"lobby", loop:[10.1053,30.3158]},
  aventura:{name:"Aventura", mo:"game", loop:[0,27.8261]},
  pensa:{name:"Pensa!", mo:"game", loop:[0,36.9231]},
  retro8:{name:"Retro 8 bits", mo:"game", loop:[0,27.4286]},
  synth:{name:"Retro synth", mo:"game", loop:[0,35.5556]},
  victoria:{name:"Victòria", mo:"podium", loop:[0,25.7143]},
  epica:{name:"Èpica", mo:"podium", loop:[10.9091,32.7273]},
  subidon:{name:"Subidón", mo:"podium", loop:[15,30]},
  anys80:{name:"Anys 80", mo:"podium", loop:[16.5517,33.1034]}
};
const MOMENTS = {lobby:"Benvinguda", game:"Durant el joc", podium:"Podi"};
const MUSIC_V = "20261215m";
/* Què sona en cada moment: "auto" (a l'atzar), una música de TRACKS, "song:<id>" o "none".
   Els quizzes antics només tenien custom.music: si era una cançó pròpia o «sense música» es respecta; si no, a l'atzar. */
function musicChoice(c, mo){
  const k = "music" + mo[0].toUpperCase() + mo.slice(1), v = c && c[k];
  if(v) return v;
  const old = c && c.music; if(old==="none" || String(old||"").startsWith("song:")) return old;
  return "auto";
}
function pickTrack(mo, avoid){
  const ks = Object.keys(TRACKS).filter(k=>TRACKS[k].mo===mo); const pool = ks.length>1 ? ks.filter(k=>k!==avoid) : ks;
  return pool[Math.floor(Math.random()*pool.length)];
}
function musicLabel(c){
  const vs = Object.keys(MOMENTS).map(mo=>musicChoice(c, mo));
  if(vs.every(v=>v==="auto")) return "Música a l’atzar"; if(vs.every(v=>v==="none")) return "Sense música"; return "Música triada";
}
/* Large/animated images are stored apart as "media:<id>"; their blob URLs live here once loaded. */
const mediaURL = {};
const BLANK_IMG = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
function imgTag(v, attrs){
  if(v && String(v).startsWith("media:")){ const id = v.slice(6); return `<img data-media="${esc(id)}" src="${mediaURL[id]||BLANK_IMG}" ${attrs}>`; }
  return `<img src="${v}" ${attrs}>`;
}
let SONGS = []; // teacher's uploaded songs: {id, name, size, chunks}
const Music = {
  ctx:null, timer:null, audio:null, muted:false, src:null, token:0, buffers:{}, loader:null,
  ensure(){ if(!this.ctx){ const AC = window.AudioContext||window.webkitAudioContext; if(!AC) return null; this.ctx = new AC(); } this.ctx.resume && this.ctx.resume(); return this.ctx; },
  /* iPad/iPhone: sense això, la música no se sent si el dispositiu està en silenci. Només a la pantalla del professor/a. */
  loud(){ try{ if(navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback"; }catch(e){} },
  play(preset, customUrl, offset){
    this.stop(); if(this.muted) return; const tok = ++this.token;
    if(typeof preset==="string" && preset.startsWith("song:")){
      const ctx = this.ensure(); if(!ctx || !this.loader) return;
      this.getBuffer(preset.slice(5)).then(buf=>{ if(buf && tok===this.token && !this.muted) this.playBuffer(buf, +offset||0); }).catch(e=>console.warn("No se pudo cargar la canción", e));
      return;
    }
    if(customUrl){ this.audio = new Audio(customUrl); this.audio.loop = true; this.audio.volume = .5; this.audio.play().catch(()=>{}); return; }
    const T = TRACKS[preset]; if(!T) return;
    const ctx = this.ensure(); if(!ctx) return;
    this.trackBuffer(preset).then(buf=>{ if(buf && tok===this.token && !this.muted) this.playBuffer(buf, 0, T.loop); }).catch(e=>console.warn("No s'ha pogut carregar la música", e));
  },
  /* Les músiques del joc es descarreguen només quan fan falta i es guarden a la memòria */
  trackBuffer(key){
    const id = "t:"+key; if(this.buffers[id]) return Promise.resolve(this.buffers[id]);
    if(!this.pending) this.pending = {};
    if(!this.pending[id]) this.pending[id] = fetch(`music/${key}.mp3?v=${MUSIC_V}`).then(r=>{ if(!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(ab=>new Promise((res, rej)=>this.ensure().decodeAudioData(ab, res, rej))).then(b=>this.buffers[id]=b).finally(()=>{ delete this.pending[id]; });
    return this.pending[id];
  },
  preload(keys){ if(!this.ensure()) return; keys.forEach(k=>{ if(TRACKS[k]) this.trackBuffer(k).catch(()=>{}); }); },
  note(midi, t, d, type, vol){
    const ctx=this.ctx, o=ctx.createOscillator(), g=ctx.createGain();
    o.type=type; o.frequency.value = 440*Math.pow(2,(midi-69)/12);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t+d);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t+d+.03);
  },
  sfx(kind){
    if(this.muted) return; const ctx=this.ensure(); if(!ctx) return; const t=ctx.currentTime+.01;
    if(kind==="ok"){ this.note(76,t,.12,"triangle",.12); this.note(83,t+.1,.22,"triangle",.12); }
    else if(kind==="bad"){ this.note(52,t,.18,"sawtooth",.06); this.note(47,t+.14,.28,"sawtooth",.06); }
    else if(kind==="join"){ this.note(88,t,.08,"sine",.08); }
    else if(kind==="end"){ [72,76,79,84].forEach((n,i)=>this.note(n,t+i*.12,.3,"triangle",.1)); }
    else if(kind==="step3"){ this.note(67,t,.25,"triangle",.12); this.hit(t,.12,.18,900); }
    else if(kind==="step2"){ this.note(71,t,.25,"triangle",.12); this.note(74,t+.12,.3,"triangle",.12); this.hit(t,.12,.2,900); }
    else if(kind==="drum"){ // redoble de tambor que accelera i puja de volum (2,2 s)
      let x = 0; for(let i=0;i<60 && x<2.2;i++){ const k = x/2.2; this.hit(t+x, .06, .05+.2*k, 1400); x += .085 - .05*k; }
    }
    else if(kind==="fanfare"){ // plat + fanfàrria de victòria
      this.hit(t, 1.4, .35, 5000); this.note(43,t,.5,"triangle",.25);
      [[72,0,.14],[72,.15,.14],[72,.3,.14],[77,.45,.5],[81,.95,.2],[79,1.15,.2],[84,1.35,1]].forEach(([n,d,l])=>{ this.note(n,t+d,l,"square",.06); this.note(n-12,t+d,l,"triangle",.1); });
    }
  },
  hit(t, d, vol, freq){ // cop de soroll filtrat (tambor/plat)
    const ctx=this.ctx; if(!this.noise){ const len=ctx.sampleRate, buf=ctx.createBuffer(1,len,ctx.sampleRate), ch=buf.getChannelData(0); for(let i=0;i<len;i++) ch[i]=Math.random()*2-1; this.noise=buf; }
    const s=ctx.createBufferSource(), f=ctx.createBiquadFilter(), g=ctx.createGain();
    s.buffer=this.noise; f.type = freq>3000 ? "highpass" : "bandpass"; f.frequency.value=freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t+d);
    s.connect(f).connect(g).connect(ctx.destination); s.start(t, Math.random()*.5); s.stop(t+d+.05);
  },
  async getBuffer(id){
    if(this.buffers[id]) return this.buffers[id];
    const ab = await this.loader(id); if(!ab) return null;
    const buf = await new Promise((res, rej)=>this.ctx.decodeAudioData(ab, res, rej));
    return this.buffers[id] = buf;
  },
  playBuffer(buf, off, loop){
    const ctx=this.ctx, s=ctx.createBufferSource(), g=ctx.createGain(); g.gain.value = loop ? .5 : .55;
    off = Math.min(Math.max(0, off), Math.max(0, buf.duration-1));
    s.buffer=buf; s.loop=true; s.loopStart = loop ? loop[0] : off; s.loopEnd = loop ? Math.min(loop[1], buf.duration) : buf.duration; s.connect(g).connect(ctx.destination); s.start(0, off); this.src=s;
  },
  stop(){ this.token++; if(this.src){ try{ this.src.stop(); }catch(e){} this.src=null; } clearInterval(this.timer); this.timer=null; if(this.audio){ this.audio.pause(); this.audio=null; } }
};
let customAudio = {}; // quizId -> blob URL (kept in memory only)
THEMES.cesped = {name:"Gespa", c:["#123f25","#ffd23f","#4fc3f7","#ff7a5c","#f2f2f2"]};
THEMES.noche = {name:"Nit", c:["#1a0f33","#ff8f1f","#b98cff","#7bea9c","#ffe066"]};

/* ---------- ambientaciones: costumes, scenes, packs ---------- */
const COSTUMES = {
  base:{name:"Sense disfressa"},
  heroe:{name:"Superheroi", hero:true},
  pina:{name:"Futbolista amb cinta", band:"#e53935", prop:"ball"},
  futbol:{name:"Futbolista", pattern:"jersey", prop:"ball"},
  astro:{name:"Astronauta", pattern:"suit", hat:"helmet", prop:"star"},
  explo:{name:"Exploradora", hat:"safari", prop:"lupa"},
  buzo:{name:"Bussejador", hat:"mask", prop:"bubbles"},
  dino:{name:"Dinosaure", back:"spikes", tail:true},
  bruja:{name:"Bruixa", hat:"witch", prop:"pumpkin"},
  cienti:{name:"Científica", pattern:"coat", hat:"goggles", prop:"flask"},
  pirata:{name:"Pirata", hat:"pirate", pattern:"stripes", prop:"sword"},
  pancarta:{name:"Pancarta", banner:"#yotambiénsoyveocuris"},
  streamer:{name:"Streamer", hat:"headset", prop:"pc"},
  afro:{name:"Afro Aitorpinya", hair:"afro", pattern:"tee", tee:"Aitorpinya", shades:"star"}
};
const ANIMS = {bounce:"Saltar", float:"Surar", wave:"Saludar", dance:"Ballar", moon:"Moonwalk", flip:"Tombarella", jelly:"Gelatina", kick:"Puntada de karate", breakdance:"Break dance", guitar:"Guitarra elèctrica", spin:"Baldufa", sixseven:"Six seven"};
/* Banc de pinyes animades: durant la partida, a cada pregunta surt una combinació (disfressa + animació) a l'atzar. */
/* Al banc no hi entren "Ballar" ni "Dinosaure" (SY), però es poden seguir triant a mà per a un quiz. */
const PINA_BANK = {costumes:Object.keys(COSTUMES).filter(k=>k!=="dino"), anims:Object.keys(ANIMS).filter(k=>k!=="dance")};
function pinaHash(str){ let h=2166136261; for(const ch of str){ h^=ch.charCodeAt(0); h=Math.imul(h,16777619); } return h>>>0; }
/* Mateixa pinya per a tothom a la mateixa pregunta (llavor = codi de partida + pregunta), i mai repeteix la de la pregunta anterior. */
function pinaFromBank(seed, i){
  const pick = j => { const h=pinaHash(seed+"#"+j), C=PINA_BANK.costumes, A=PINA_BANK.anims; return {costume:C[h%C.length], anim:A[(h>>>8)%A.length]}; };
  const cur = pick(i); if(i<=0) return cur;
  const prev = pick(i-1);
  if(cur.costume===prev.costume){ const C=PINA_BANK.costumes; cur.costume = C[(C.indexOf(cur.costume)+1+pinaHash(seed+"c"+i)%(C.length-1))%C.length]; }
  if(cur.anim===prev.anim){ const A=PINA_BANK.anims; cur.anim = A[(A.indexOf(cur.anim)+1+pinaHash(seed+"a"+i)%(A.length-1))%A.length]; }
  return cur;
}
let MID = 0;
function starPts(cx, cy, R, r){ const p=[]; for(let i=0;i<10;i++){ const a=Math.PI/5*i-Math.PI/2, rr=i%2?r:R; p.push((cx+rr*Math.cos(a)).toFixed(1)+","+(cy+rr*Math.sin(a)).toFixed(1)); } return p.join(" "); }
/* La piña: protagonista oficial. Estilo cartoon retro: contorno grueso, brazos de goma, guantes y zapatillas. */
const P_OL = "#1a1208";
const P_BODY = "M100 62 C150 62 166 112 164 156 C162 206 136 236 100 236 C64 236 38 206 36 156 C34 112 50 62 100 62Z";
const pHose = d => `<path d="${d}" stroke="${P_OL}" stroke-width="9" fill="none" stroke-linecap="round"/>`;
function pLeaf(a, L, w, fill){
  const r=a*Math.PI/180, dx=Math.sin(r), dy=-Math.cos(r), px=-dy, py=dx, bx=100, by=76, f=n=>n.toFixed(1);
  return `<path d="M${f(bx-px*6)} ${f(by-py*6)} Q${f(bx+dx*L*.55+px*w)} ${f(by+dy*L*.55+py*w)} ${f(bx+dx*L)} ${f(by+dy*L)} Q${f(bx+dx*L*.55-px*w)} ${f(by+dy*L*.55-py*w)} ${f(bx+px*6)} ${f(by+py*6)}Z" fill="${fill}"/>`+
    `<path d="M${f(bx+dx*L*.15)} ${f(by+dy*L*.15)} Q${f(bx+dx*L*.6+px*3)} ${f(by+dy*L*.6+py*3)} ${f(bx+dx*L*.85)} ${f(by+dy*L*.85)}" stroke="#145c2a" stroke-width="2.5" fill="none" opacity=".7"/>`;
}
let P_CROWN = "", P_SKIN = "";
function pCrown(){
  if(P_CROWN) return P_CROWN;
  let s = `<g stroke="${P_OL}" stroke-width="4.5" stroke-linejoin="round">`;
  [[-62,72,16],[62,72,16],[-40,86,17],[40,86,17]].forEach(([a,L,w])=>s+=pLeaf(a,L,w,"#1f7a3a"));
  [[-22,92,16],[22,92,16]].forEach(([a,L,w])=>s+=pLeaf(a,L,w,"#2e9a48"));
  [[-8,100,15],[10,96,15]].forEach(([a,L,w])=>s+=pLeaf(a,L,w,"#45b85a"));
  return P_CROWN = s + `</g>`;
}
function pSkin(){
  if(P_SKIN) return P_SKIN;
  let s = `<g stroke="#a85c14" stroke-width="3" opacity=".75">`;
  for(let i=-5;i<10;i++) s += `<line x1="${i*26}" y1="50" x2="${i*26+200}" y2="250"/><line x1="${i*26+200}" y1="50" x2="${i*26}" y2="250"/>`;
  s += `</g><g fill="none" stroke="#ffe08a" stroke-width="2.5" stroke-linecap="round" opacity=".8">`;
  for(let r=0;r<13;r++) for(let k=-1;k<9;k++){ const x=26+k*26+(r%2?13:0), y=70+r*13; s += `<path d="M${x-4} ${y+2} l4 -5 l4 5"/>`; }
  return P_SKIN = s + `</g><path d="M40 170 Q60 230 100 236 Q150 232 164 170 L170 250 H30Z" fill="#8a3e0c" opacity=".18"/>`;
}
function pGlove(x, y, rot){ return `<g transform="translate(${x} ${y}) rotate(${rot})"><circle r="15" fill="#fff" stroke="${P_OL}" stroke-width="4.5"/><path d="M-6 -6 q4 4 0 10 M2 -8 q4 5 0 11" stroke="${P_OL}" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="-12" y="11" width="24" height="7" rx="3" fill="#fff" stroke="${P_OL}" stroke-width="4"/></g>`; }
function pPointer(){ return `<g stroke="${P_OL}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"><rect x="-6" y="-11" width="10" height="22" rx="4" fill="#fff"/><path d="M2 -12 Q22 -16 26 -6 L50 -8 Q58 -7 58 0 Q58 6 50 6 L28 7 Q30 18 16 18 Q2 18 2 8Z" fill="#fff"/><path d="M18 -4 Q30 -6 30 2 Q30 8 20 8" fill="none" stroke-width="3"/><path d="M12 12 Q20 14 24 12" fill="none" stroke-width="3"/></g>`; }
function pShoe(x, y, flip, col){ return `<g transform="translate(${x} ${y}) scale(${flip} 1)" stroke="${P_OL}" stroke-width="4.5" stroke-linejoin="round"><path d="M-14 -10 Q-16 -22 -4 -22 Q8 -20 10 -10 Q32 -8 34 6 L-18 6 Q-22 -2 -14 -10Z" fill="${col}"/><path d="M-20 6 H36 Q38 14 30 14 H-16 Q-22 14 -20 6Z" fill="#fff"/><path d="M0 -14 l6 4 M4 -18 l6 4" stroke="#fff" stroke-width="3"/></g>`; }
/* Afro: núvol gegant de rínxols negres (darrere la pinya) i serrell arrissat (davant, retallat al cos). */
function afroCloud(cx, cy, rx, ry, n, seed){
  const R = rng(seed), f=v=>v.toFixed(1), pts=[];
  for(let i=0;i<n;i++){ const a=i/n*Math.PI*2+(R()-.5)*.12, k=1+(R()-.5)*.08; pts.push([cx+rx*k*Math.cos(a), cy+ry*k*Math.sin(a)]); }
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for(let i=1;i<=n;i++){ const p=pts[i%n], q=pts[i-1], r=Math.hypot(p[0]-q[0],p[1]-q[1])*.58; d += ` A${f(r)} ${f(r)} 0 0 1 ${f(p[0])} ${f(p[1])}`; }
  let curls = `<g fill="none" stroke="#352d40" stroke-width="3.5" stroke-linecap="round">`;
  for(let i=0;i<70;i++){ const a=R()*Math.PI*2, r=Math.sqrt(R())*.86, x=cx+rx*r*Math.cos(a), y=cy+ry*r*Math.sin(a), z=7+R()*7, rot=R()*360;
    curls += `<path transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})" d="M${f(-z)} 0 a${f(z)} ${f(z)} 0 1 1 ${f(z)} ${f(z*.9)} a${f(z*.5)} ${f(z*.5)} 0 1 1 ${f(-z*.3)} ${f(-z*.8)}"/>`; }
  return `<path d="${d}Z" fill="#141117" stroke="${P_OL}" stroke-width="6" stroke-linejoin="round"/>${curls}</g><path d="M${f(cx-rx*.62)} ${f(cy-ry*.35)} Q${f(cx-rx*.35)} ${f(cy-ry*.78)} ${f(cx+rx*.05)} ${f(cy-ry*.82)}" stroke="#6b6378" stroke-width="9" fill="none" stroke-linecap="round" opacity=".55"/>`;
}
function afroFringe(x0, x1, y, seed){
  const R=rng(seed), f=v=>v.toFixed(1), n=8, w=(x1-x0)/n; let d=`M${x0-6} ${y-40} L${x0} ${y}`;
  for(let i=0;i<n;i++) d += ` A${f(w*.62)} ${f(w*.62)} 0 0 0 ${f(x0+w*(i+1))} ${f(y+(R()-.5)*6)}`;
  return `<path d="${d} L${x1+6} ${y-40}Z" fill="#141117" stroke="${P_OL}" stroke-width="5" stroke-linejoin="round"/>`;
}
let P_AFRO = "";
function mascotSVG(key, o={}){
  const c = COSTUMES[key] || COSTUMES.base, id = "mc"+(++MID), OL = P_OL;
  const hero = !!c.hero, sad = o.mood==="sad";
  const shades = !hero && !sad && !["mask","goggles","pirate"].includes(c.hat);
  let back = "", pat = "", front = "", prop = "", face = "";
  if(hero) back += `<path d="M52 104 Q10 180 6 254 Q40 240 62 256 L100 236 L138 256 Q160 240 194 254 Q190 180 148 104Z" fill="#c8202b" stroke="${OL}" stroke-width="5" stroke-linejoin="round"/><path d="M40 200 Q50 230 54 250 M160 200 Q150 230 146 250" stroke="#8e121b" stroke-width="4" fill="none"/>`;
  if(c.tail) back += `<path d="M50 200 Q-4 216 -18 168 Q12 196 54 180Z" fill="#66bb6a" stroke="${OL}" stroke-width="4.5" stroke-linejoin="round"/>`;
  if(c.back==="spikes"){ back += `<g fill="#ff8f3c" stroke="${OL}" stroke-width="4" stroke-linejoin="round">`; [160,128,52,20].forEach(a=>{ const r=a*Math.PI/180, x=100+62*Math.cos(r), y=150-80*Math.sin(r), tx=100+96*Math.cos(r), ty=150-112*Math.sin(r), px=-Math.sin(r)*16, py=-Math.cos(r)*16;
    back += `<polygon points="${(x+px).toFixed(1)},${(y+py).toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)} ${(x-px).toFixed(1)},${(y-py).toFixed(1)}"/>`; }); back += `</g>`; }
  if(c.pattern==="jersey") pat = `<rect x="0" y="172" width="200" height="80" fill="#ffffff"/><g fill="#e53935"><rect x="50" y="172" width="18" height="80"/><rect x="91" y="172" width="18" height="80"/><rect x="132" y="172" width="18" height="80"/></g><line x1="0" y1="172" x2="200" y2="172" stroke="${OL}" stroke-width="4"/>`;
  if(c.pattern==="suit") pat = `<rect x="0" y="172" width="200" height="80" fill="#e3e9f2"/><line x1="0" y1="172" x2="200" y2="172" stroke="${OL}" stroke-width="4"/><rect x="76" y="184" width="48" height="26" rx="5" fill="#8a99b3" stroke="${OL}" stroke-width="3"/><circle cx="88" cy="197" r="4" fill="#ff5a5a"/><circle cx="100" cy="197" r="4" fill="#ffd23f"/><circle cx="112" cy="197" r="4" fill="#3cc488"/>`;
  if(c.pattern==="coat") pat = `<rect x="0" y="170" width="200" height="80" fill="#ffffff"/><path d="M0 170 H82 L100 200 L118 170 H200" fill="none" stroke="${OL}" stroke-width="4"/><line x1="100" y1="200" x2="100" y2="240" stroke="#9aa7bb" stroke-width="3"/><rect x="124" y="186" width="20" height="16" rx="3" fill="none" stroke="#9aa7bb" stroke-width="3"/>`;
  if(c.pattern==="stripes") pat = `<rect x="0" y="174" width="200" height="80" fill="#ffffff"/><g fill="#c8202b"><rect x="0" y="186" width="200" height="10"/><rect x="0" y="206" width="200" height="10"/><rect x="0" y="226" width="200" height="10"/></g><line x1="0" y1="174" x2="200" y2="174" stroke="${OL}" stroke-width="4"/>`;
  if(c.pattern==="tee") pat = `<path d="M0 194 H80 Q100 206 120 194 H200 V252 H0Z" fill="#7c4dff"/><path d="M0 194 H80 Q100 206 120 194 H200" fill="none" stroke="${OL}" stroke-width="4"/><text x="100" y="221" text-anchor="middle" font-family="'Alfa Slab One',serif" font-size="16" fill="#fff" stroke="${OL}" stroke-width="1.2" paint-order="stroke" textLength="76" lengthAdjust="spacingAndGlyphs">${esc(c.tee)}</text>`;
  if(c.band) pat += `<rect x="20" y="88" width="160" height="14" fill="${c.band}"/><path d="M20 88 H180 M20 102 H180" stroke="${OL}" stroke-width="3.5"/>`;
  /* cara */
  const brows = `<path d="M50 102 q18 -16 40 -8 M112 96 q22 -8 40 6" stroke="${OL}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
  if(shades && c.shades==="star") face += `<g transform="rotate(-5 100 124)" stroke-linejoin="round"><path d="M98 122 Q103 114 108 122" stroke="${OL}" stroke-width="5" fill="none"/><path d="M42 118 L50 120 M158 116 L150 118" stroke="${OL}" stroke-width="5"/><g fill="#1b1f29" stroke="#ffd23f" stroke-width="5"><polygon points="${starPts(74,126,31,15)}"/><polygon points="${starPts(128,124,31,15)}"/></g><g fill="none" stroke="${OL}" stroke-width="2"><polygon points="${starPts(74,126,34,17)}"/><polygon points="${starPts(128,124,34,17)}"/></g><path d="M66 122 l8 -6 M120 120 l8 -6" stroke="#fff" stroke-width="3.5" stroke-linecap="round" opacity=".75"/></g>`;
  else if(shades) face += `<g stroke="${OL}" stroke-width="4.5" stroke-linejoin="round" transform="rotate(-5 100 124)"><path d="M42 116 H158" stroke-width="6"/><path d="M46 114 h48 q0 30 -24 30 q-26 0 -24 -30z" fill="#1b1f29"/><path d="M106 114 h48 q2 30 -24 30 q-24 0 -24 -30z" fill="#1b1f29"/></g><g stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".7" transform="rotate(-5 100 124)"><path d="M56 122 l10 -6 M62 132 l18 -12 M116 122 l10 -6 M122 132 l18 -12"/></g>`+brows;
  else if(hero) face += `<path d="M30 112 Q60 96 100 108 Q140 96 170 112 L164 128 Q150 150 122 146 Q108 140 100 132 Q92 140 78 146 Q50 150 36 128Z" fill="#16181f" stroke="${OL}" stroke-width="4.5" stroke-linejoin="round"/><path d="M28 112 l-22 -8 l8 16z" fill="#16181f" stroke="${OL}" stroke-width="4"/><path d="M58 124 Q72 114 88 126 Q74 134 58 124Z M142 124 Q128 114 112 126 Q126 134 142 124Z" fill="#fff"/><path d="M50 106 L92 116 M150 102 L110 116" stroke="${OL}" stroke-width="7" stroke-linecap="round"/>`;
  else face += `<g stroke="${OL}" stroke-width="4"><path d="M54 126 Q72 108 92 126 Q72 140 54 126Z" fill="#fff"/><path d="M108 124 Q128 106 148 124 Q128 138 108 124Z" fill="#fff"/></g><circle cx="76" cy="126" r="7" fill="${OL}"/><circle cx="130" cy="124" r="7" fill="${OL}"/>`+(sad?`<path d="M54 106 q18 -10 36 6 M112 112 q18 -16 36 -6" stroke="${OL}" stroke-width="6" fill="none" stroke-linecap="round"/>`:brows);
  if(sad) face += `<path d="M78 180 Q100 160 124 178" stroke="${OL}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
  else if(hero) face += `<path d="M80 166 Q104 174 124 158" stroke="${OL}" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M122 154 q6 4 6 10" stroke="${OL}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
  else face += `<g class="mouth"><path d="M66 158 Q100 160 136 150 Q132 196 98 196 Q70 194 66 158Z" fill="#4a1410" stroke="${OL}" stroke-width="5" stroke-linejoin="round"/><path d="M70 160 Q100 161 132 153 L130 164 Q100 170 72 168Z" fill="#fff"/><path d="M84 186 Q100 176 116 186 Q100 196 84 186Z" fill="#e8505b"/></g><path d="M58 150 q8 -6 12 6 M134 146 q10 -6 10 6" stroke="${OL}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
  if(hero) front += `<g stroke="${OL}" stroke-width="4" stroke-linejoin="round"><path d="M76 180 h48 l-6 24 l-18 12 l-18 -12z" fill="#ffd23f"/></g><path d="M108 188 q-8 -6 -16 0 q-4 6 8 8 q12 2 8 9 q-8 6 -16 0" stroke="#c8202b" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  if(c.hat==="helmet") front += `<circle cx="100" cy="146" r="104" fill="rgba(190,225,255,.18)" stroke="#d9e8ff" stroke-width="6"/><path d="M40 100 Q60 60 104 46" stroke="#ffffff" stroke-width="7" fill="none" opacity=".7" stroke-linecap="round"/>`;
  if(c.hat==="safari") front += `<g stroke="${OL}" stroke-width="4" stroke-linejoin="round"><path d="M54 84 Q100 14 146 84Z" fill="#d8b47a"/><ellipse cx="100" cy="84" rx="84" ry="14" fill="#c49a5a"/></g><rect x="58" y="70" width="84" height="9" fill="#6b4a22"/>`;
  if(c.hat==="mask") front += `<line x1="30" y1="124" x2="50" y2="124" stroke="#263238" stroke-width="6"/><line x1="150" y1="124" x2="170" y2="124" stroke="#263238" stroke-width="6"/><rect x="46" y="102" width="108" height="46" rx="22" fill="rgba(160,225,255,.35)" stroke="#ff8a00" stroke-width="6"/><path d="M156 114 Q184 110 180 60" stroke="#ffd23f" stroke-width="9" fill="none" stroke-linecap="round"/>`;
  if(c.hat==="witch") front += `<g stroke="${OL}" stroke-width="4" stroke-linejoin="round"><path d="M60 82 L92 4 Q102 -4 112 8 L142 82Z" fill="#2b2140"/><ellipse cx="100" cy="82" rx="82" ry="13" fill="#2b2140"/></g><rect x="64" y="66" width="76" height="10" fill="#ff8f3c"/>`;
  if(c.hat==="pirate") front += `<path d="M40 112 L150 104" stroke="${OL}" stroke-width="4"/><path d="M54 112 q16 -6 34 2 q2 22 -16 24 q-18 0 -18 -26z" fill="#16181f" stroke="${OL}" stroke-width="4" stroke-linejoin="round"/><g stroke="${OL}" stroke-width="4.5" stroke-linejoin="round"><path d="M22 82 Q40 30 100 40 Q160 30 178 82 Q140 64 100 72 Q60 64 22 82Z" fill="#20222c"/><path d="M22 82 Q100 56 178 82" fill="none" stroke="#ffd23f" stroke-width="4"/></g><g transform="translate(100 56)"><circle cy="-2" r="8" fill="#fff"/><rect x="-5" y="4" width="10" height="5" fill="#fff"/><circle cx="-3" cy="-3" r="2" fill="#20222c"/><circle cx="3" cy="-3" r="2" fill="#20222c"/><path d="M-12 12 L12 -14 M-12 -14 L12 12" stroke="#fff" stroke-width="3"/></g>`;
  if(c.hat==="headset") front += `<g stroke="${OL}" stroke-width="4.5" stroke-linejoin="round"><path d="M30 140 Q26 52 100 50 Q174 52 170 140" fill="none" stroke="#20222c" stroke-width="10"/><path d="M30 140 Q26 52 100 50 Q174 52 170 140" fill="none" stroke="#3a3f52" stroke-width="4"/><rect x="16" y="118" width="26" height="42" rx="11" fill="#7c4dff"/><rect x="158" y="118" width="26" height="42" rx="11" fill="#7c4dff"/><path d="M28 156 Q40 186 66 176" fill="none" stroke="#20222c" stroke-width="5"/><circle cx="70" cy="175" r="7" fill="#20222c"/></g>`;
  if(c.hat==="goggles") front += `<line x1="30" y1="124" x2="52" y2="124" stroke="#5b6b82" stroke-width="6"/><line x1="148" y1="124" x2="170" y2="124" stroke="#5b6b82" stroke-width="6"/><g fill="rgba(200,240,255,.35)" stroke="#5b6b82" stroke-width="6"><circle cx="74" cy="126" r="24"/><circle cx="128" cy="124" r="24"/></g>`;
  if(c.prop==="ball") prop = `<g class="prop-ball"><circle cx="196" cy="262" r="20" fill="#ffffff" stroke="${OL}" stroke-width="3.5"/><polygon points="196,252 205,258 202,268 190,268 187,258" fill="${OL}"/></g>`;
  if(c.prop==="star") prop = `<polygon class="prop-ball" points="${starPts(200,40,20,9)}" fill="#ffd23f" stroke="${OL}" stroke-width="3"/>`;
  if(c.prop==="lupa") prop = `<g><line x1="200" y1="214" x2="186" y2="236" stroke="#6b4a22" stroke-width="9" stroke-linecap="round"/><circle cx="212" cy="198" r="18" fill="rgba(200,240,255,.45)" stroke="#6b4a22" stroke-width="6"/></g>`;
  if(c.prop==="bubbles") prop = `<g class="prop-ball" fill="rgba(255,255,255,.25)" stroke="#ffffff" stroke-width="2.5"><circle cx="186" cy="44" r="9"/><circle cx="196" cy="22" r="6"/><circle cx="184" cy="4" r="4"/></g>`;
  if(c.prop==="pumpkin") prop = `<g stroke="${OL}" stroke-width="3"><rect x="196" y="236" width="7" height="12" rx="2" fill="#3f8f44"/><ellipse cx="200" cy="264" rx="25" ry="19" fill="#ff8f1f"/></g><path d="M190 260 l5 -5 l5 5z M205 260 l5 -5 l5 5z M190 270 q10 8 20 0" fill="#3a1424" stroke="#3a1424" stroke-width="2"/>`;
  if(c.prop==="sword") prop = `<g stroke="${OL}" stroke-width="3.5" stroke-linejoin="round"><path d="M186 82 Q214 40 236 -6 Q226 40 196 90Z" fill="#dfe6ef"/><path d="M174 86 Q190 70 208 92" fill="none" stroke="#ffc23d" stroke-width="6"/></g>`;
  if(c.prop==="pc") prop = `<g stroke="${OL}" stroke-width="4" stroke-linejoin="round"><rect x="158" y="176" width="96" height="66" rx="6" fill="#20222c"/><rect x="166" y="184" width="80" height="50" rx="3" fill="#2f7bff"/><path d="M176 224 l14 -18 l10 12 l8 -8 l16 14z" fill="#7bea9c" stroke-width="2.5"/><rect x="196" y="242" width="20" height="16" fill="#3a3f52"/><rect x="176" y="258" width="60" height="8" rx="3" fill="#3a3f52"/></g><g><rect x="214" y="168" width="44" height="18" rx="5" fill="#e53935" stroke="${OL}" stroke-width="3"/><text x="236" y="182" text-anchor="middle" font-family="Arial,sans-serif" font-weight="900" font-size="13" fill="#fff">LIVE</text></g>`;
  if(c.banner) prop = `<g stroke="${OL}" stroke-linejoin="round"><rect x="-72" y="190" width="11" height="104" fill="#b07a3c" stroke-width="3.5"/><rect x="261" y="190" width="11" height="104" fill="#b07a3c" stroke-width="3.5"/><path d="M-64 204 Q100 220 264 204 L264 282 Q100 298 -64 282Z" fill="#fff8e1" stroke-width="4.5"/></g><text x="100" y="263" text-anchor="middle" font-family="'Alfa Slab One',serif" font-size="40" fill="#7c4dff" textLength="314" lengthAdjust="spacingAndGlyphs">${esc(c.banner)}</text>`;
  if(c.prop==="flask") prop = `<g><path d="M200 196 h16 v20 l18 34 q3 8 -6 8 h-40 q-9 0 -6 -8 l18 -34z" fill="rgba(220,240,255,.85)" stroke="${OL}" stroke-width="3"/><path d="M189 238 h38 l7 12 q2 6 -5 6 h-42 q-7 0 -5 -6z" fill="#3cd17a"/></g>`;
  const trophy = o.trophy ? `<g transform="translate(14 200)"><path d="M-20 -34 h40 v12 q0 22 -20 24 q-20 -2 -20 -24z" fill="#ffc23d" stroke="${OL}" stroke-width="3"/><rect x="-5" y="2" width="10" height="10" fill="#e0a21b"/><rect x="-15" y="12" width="30" height="7" rx="2" fill="#c98a12" stroke="${OL}" stroke-width="2"/></g>` : "";
  const shoe = hero ? "#c8202b" : "#1f5eff";
  const guitar = o.anim==="guitar", six = o.anim==="sixseven";
  const gtr = guitar ? `<g class="gtr" transform="translate(120 205) scale(1.35) translate(-120 -205)" stroke="${OL}" stroke-width="3.5" stroke-linejoin="round"><path d="M110 200 L22 146" stroke="#6b3a12" stroke-width="12" stroke-linecap="round"/><path d="M110 200 L22 146" stroke="#e8d7b0" stroke-width="2"/><path d="M14 132 l20 4 l-6 18 l-20 -6z" fill="#20222c"/><path d="M96 180 Q110 160 128 174 Q140 166 154 178 Q160 196 148 210 Q156 228 136 236 Q116 242 104 228 Q84 220 92 204 Q84 190 96 180Z" fill="#e53935"/><rect x="112" y="196" width="22" height="8" rx="2" fill="#20222c" transform="rotate(32 123 200)"/><circle cx="140" cy="216" r="4" fill="#ffd23f"/><circle cx="128" cy="226" r="4" fill="#ffd23f"/></g>` : "";
  const armR = guitar
    ? `<g class="arm-r arm-strum">${pHose("M158 152 Q170 186 140 200")}${pGlove(134,204,120)}</g>`
    : six ? `<g class="arm-six arm-six-r">${pHose("M158 156 Q186 176 204 160")}${pGlove(210,152,170)}</g>`
    : c.banner && !o.point ? `<g class="arm-r">${pHose("M158 152 Q214 160 254 206")}${pGlove(262,214,250)}</g>`
    : o.point
    ? `<g class="arm-r arm-pt">${pHose("M158 150 Q182 142 206 118")}<g transform="translate(206 118) rotate(-12)">${pPointer()}</g></g>`
    : c.hair ? `<g class="arm-r">${pHose("M158 160 Q186 170 182 192")}${pGlove(182,198,-20)}</g>`
    : `<g class="arm-r">${pHose("M158 152 Q186 132 190 98")}${pGlove(192,90,200)}</g>`;
  return `<svg viewBox="${c.hair?"-60 -120 320 420":"-50 -40 300 340"}" role="img" aria-label="Mascota: pinya${c.hero?" superheroi":key==="base"?"":" — "+esc(c.name)}"><defs><radialGradient id="g${id}" cx=".38" cy=".35" r=".75"><stop offset="0" stop-color="#ffd25a"/><stop offset=".6" stop-color="#f3a62a"/><stop offset="1" stop-color="#d1741a"/></radialGradient><clipPath id="${id}"><path d="${P_BODY}"/></clipPath></defs>
    ${back}<g class="leg leg-l">${pHose("M84 226 Q76 254 62 270")}${pShoe(52,280,o.anim==="moon"?1:-1,shoe)}</g><g class="leg leg-r">${pHose("M116 226 Q124 254 138 270")}${pShoe(148,280,1,shoe)}</g>
    ${c.hair ? `<g class="afro">${P_AFRO || (P_AFRO = afroCloud(100,34,128,112,15,7))}</g>` : `<g class="crown">${pCrown()}</g>`}<path d="${P_BODY}" fill="url(#g${id})"/><g clip-path="url(#${id})">${pSkin()}${pat}${c.hair ? afroFringe(30,170,92,3) : ""}</g><path d="${P_BODY}" fill="none" stroke="${OL}" stroke-width="6"/>
    ${guitar ? "" : six ? `<g class="arm-six arm-six-l">${pHose("M42 160 Q14 180 -4 164")}${pGlove(-10,156,190)}</g>` : c.hair ? `<g class="arm-l">${pHose("M42 160 Q14 170 18 192")}${pGlove(18,198,20)}</g>` : c.banner ? `<g class="arm-l">${pHose("M42 160 Q-14 160 -54 206")}${pGlove(-62,214,110)}</g>` : `<g class="arm-l">${pHose("M42 160 Q20 186 44 204")}${pGlove(50,206,30)}</g>`}
    ${face}${front}${gtr}${guitar ? `<g class="arm-l">${pHose("M42 160 Q26 176 26 152")}${pGlove(26,146,-60)}</g>` : ""}${armR}${guitar || six ? "" : prop}${trophy}</svg>`;
}
function mascotHTML(c, o={}){
  const anim = o.point ? "point" : o.anim || c.anim || "bounce"; /* la que assenyala no es mou sencera: només el braç i el somriure */
  const inner = c.costume==="own" && c.mascotImg ? imgTag(c.mascotImg, 'alt="Mascota"') : mascotSVG(c.costume, {...o, anim});
  return `<div class="mascot m-${anim}${o.point?" m-point":""}" style="--ms:${o.size||"160px"}">${inner}</div>`;
}
const SV = inner => `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${inner}</svg>`;
const SCENE_NAMES = {estadio:"Estadi", espacio:"Espai", selva:"Selva", mar:"Fons del mar", volcan:"Volcà", ciudad:"Ciutat de nit", noche:"Nit de lluna", pizarra:"Pissarra", cuaderno:"Quadern"};
const SCENES = {
  estadio(){ const r=rng(3), cols=["#ff5a5a","#ffd23f","#ffffff","#4fc3f7","#ff9f43","#a29bfe"]; let crowd="", st="";
    for(let y=262;y<414;y+=24) for(let x=6;x<1600;x+=22) crowd+=`<circle cx="${x+((y/24)%2)*11}" cy="${y}" r="7" fill="${cols[Math.floor(r()*6)]}" opacity="${(.5+r()*.45).toFixed(2)}"/>`;
    for(let i=0;i<9;i++) st+=`<rect x="${i*200-100}" y="437" width="100" height="463" fill="#4cb85c"/>`;
    return SV(`<defs><linearGradient id="g-est" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4aa8ff"/><stop offset="1" stop-color="#bfe4ff"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g-est)"/><rect y="236" width="1600" height="194" fill="#26364f"/>${crowd}<rect y="425" width="1600" height="12" fill="#e8eef5"/><rect y="437" width="1600" height="463" fill="#3fa34d"/>${st}<g fill="none" stroke="#ffffff" stroke-width="6" opacity=".85"><line x1="800" y1="437" x2="800" y2="900"/><ellipse cx="800" cy="690" rx="230" ry="110"/><rect x="-10" y="570" width="230" height="250"/><rect x="1380" y="570" width="230" height="250"/></g><g fill="#e8eef5"><rect x="140" y="40" width="10" height="196"/><rect x="95" y="18" width="100" height="40" rx="6"/><rect x="1450" y="40" width="10" height="196"/><rect x="1405" y="18" width="100" height="40" rx="6"/></g>`); },
  espacio(){ const r=rng(5); let s=""; for(let i=0;i<150;i++) s+=`<circle cx="${(r()*1600).toFixed(0)}" cy="${(r()*900).toFixed(0)}" r="${(r()*2.4+.6).toFixed(1)}" fill="#fff" opacity="${(.3+r()*.7).toFixed(2)}"/>`;
    return SV(`<defs><linearGradient id="g-esp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b0d2e"/><stop offset="1" stop-color="#2b1a66"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g-esp)"/>${s}<ellipse cx="1320" cy="230" rx="210" ry="42" fill="none" stroke="#ffd6a8" stroke-width="10" transform="rotate(-18 1320 230)"/><circle cx="1320" cy="230" r="120" fill="#ff8f5a"/><circle cx="1280" cy="200" r="30" fill="#ff7040" opacity=".6"/><circle cx="240" cy="720" r="70" fill="#9bb3ff"/><circle cx="220" cy="700" r="14" fill="#7d95e6"/><circle cx="262" cy="748" r="10" fill="#7d95e6"/>`); },
  selva(){ const r=rng(9), g=["#2e8b47","#3fa34d","#1f6b3a","#57c26a","#17552d"]; let lv="", vn="";
    for(let i=0;i<7;i++){ const x=150+i*220+r()*60; vn+=`<path d="M${x.toFixed(0)} 0 Q${(x+40).toFixed(0)} 150 ${x.toFixed(0)} ${(220+r()*160).toFixed(0)}" stroke="#2c6e3a" stroke-width="6" fill="none"/>`; }
    for(let i=0;i<52;i++){ const e=i%4; let x=r()*1600, y=r()*900; if(e===0) y=r()*190; else if(e===1) y=710+r()*190; else if(e===2) x=r()*230; else x=1370+r()*230;
      lv+=`<ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="${(60+r()*90).toFixed(0)}" ry="${(22+r()*26).toFixed(0)}" fill="${g[Math.floor(r()*5)]}" transform="rotate(${(r()*180).toFixed(0)} ${x.toFixed(0)} ${y.toFixed(0)})"/>`; }
    return SV(`<defs><radialGradient id="g-sel" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="#8fdc96"/><stop offset="1" stop-color="#0f3d22"/></radialGradient></defs><rect width="1600" height="900" fill="url(#g-sel)"/>${vn}${lv}`); },
  mar(){ const r=rng(11); let b="", w="";
    for(let i=0;i<40;i++) b+=`<circle cx="${(r()*1600).toFixed(0)}" cy="${(r()*800).toFixed(0)}" r="${(3+r()*12).toFixed(1)}" fill="none" stroke="#fff" stroke-width="2" opacity="${(.2+r()*.4).toFixed(2)}"/>`;
    for(let i=0;i<14;i++){ const x=40+i*115+r()*40, h=160+r()*200; w+=`<path d="M${x.toFixed(0)} 900 Q${(x-30).toFixed(0)} ${(900-h/2).toFixed(0)} ${(x+10).toFixed(0)} ${(900-h).toFixed(0)}" stroke="${i%2?"#2e9e6a":"#1f7a50"}" stroke-width="14" fill="none" stroke-linecap="round"/>`; }
    return SV(`<defs><linearGradient id="g-mar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3fd0f5"/><stop offset="1" stop-color="#083a6e"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g-mar)"/><g fill="#fff" opacity=".08"><polygon points="300,0 420,0 700,900 520,900"/><polygon points="900,0 980,0 1180,900 1060,900"/></g>${b}<path d="M0 830 Q400 780 800 830 T1600 820 V900 H0Z" fill="#e7cf95"/>${w}`); },
  volcan(){ return SV(`<defs><linearGradient id="g-vol" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffbf69"/><stop offset=".55" stop-color="#ff6e5a"/><stop offset="1" stop-color="#6b2a4a"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g-vol)"/><circle cx="300" cy="200" r="80" fill="#ffe9a8" opacity=".8"/><g fill="#7a5a5a" opacity=".45"><circle cx="830" cy="280" r="50"/><circle cx="870" cy="210" r="60"/><circle cx="820" cy="140" r="45"/></g><polygon points="540,900 760,340 900,340 1140,900" fill="#4a2a2a"/><path d="M760 340 Q830 380 900 340 L880 430 Q830 480 790 430Z" fill="#ff5a1f"/><path d="M0 760 Q400 700 800 770 T1600 740 V900 H0Z" fill="#3b2418"/><g fill="#2f5a2a"><ellipse cx="160" cy="770" rx="90" ry="24" transform="rotate(-20 160 770)"/><ellipse cx="230" cy="760" rx="90" ry="22" transform="rotate(25 230 760)"/><ellipse cx="1400" cy="760" rx="100" ry="24" transform="rotate(-25 1400 760)"/><ellipse cx="1470" cy="770" rx="90" ry="22" transform="rotate(20 1470 770)"/></g>`); },
  noche(){ const r=rng(13); let s=""; for(let i=0;i<90;i++) s+=`<circle cx="${(r()*1600).toFixed(0)}" cy="${(r()*600).toFixed(0)}" r="${(r()*2+.5).toFixed(1)}" fill="#fff" opacity="${(.3+r()*.6).toFixed(2)}"/>`;
    return SV(`<defs><linearGradient id="g-noc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a1a6e"/><stop offset="1" stop-color="#0d0820"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g-noc)"/>${s}<circle cx="1250" cy="210" r="115" fill="#fff4c2"/><circle cx="1210" cy="180" r="18" fill="#efe2a8"/><circle cx="1290" cy="250" r="12" fill="#efe2a8"/><path d="M0 720 Q300 600 650 700 T1300 690 T1600 650 V900 H0Z" fill="#1d1038"/><path d="M0 800 Q400 740 900 810 T1600 780 V900H0Z" fill="#120a26"/><path d="M260 780 L272 520 M270 560 Q230 490 196 486 M272 600 Q320 520 352 520" stroke="#120a26" stroke-width="16" fill="none" stroke-linecap="round"/>`); },
  ciudad(){ const r=rng(21); let b="", w="";
    for(let x=-20;x<1620;){ const bw=90+r()*110, h=220+r()*360, c=["#241a4a","#2d2160","#1c1440"][Math.floor(r()*3)]; b+=`<rect x="${x.toFixed(0)}" y="${(900-h).toFixed(0)}" width="${bw.toFixed(0)}" height="${h.toFixed(0)}" fill="${c}"/>`;
      for(let wy=900-h+24; wy<880; wy+=38) for(let wx=x+14; wx<x+bw-20; wx+=30) if(r()<.45) w+=`<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="14" height="20" fill="#ffd166" opacity="${(.5+r()*.5).toFixed(2)}"/>`;
      x+=bw+6; }
    return SV(`<defs><linearGradient id="g-ciu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b1d6e"/><stop offset=".7" stop-color="#c2427a"/><stop offset="1" stop-color="#ff8f5a"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g-ciu)"/><g fill="#ffd166" opacity=".9"><polygon points="${starPts(1300,170,60,26)}" transform="rotate(12 1300 170)"/></g><path d="M1300 170 L900 -40 L1700 -40Z" fill="#ffd166" opacity=".12"/>${b}${w}`); },
  pizarra(){ const t=["a² + b² = c²","H₂O","π ≈ 3,14","E = mc²","2x + 3 = 7","√49 = 7","CO₂","¾ + ¼ = 1"], r=rng(17);
    return SV(`<rect width="1600" height="900" fill="#1e3a2c"/><g fill="#f3efe2" opacity=".14" font-family="Alfa Slab One, serif">${t.map((s,i)=>{ const x=(80+(i%4)*400+r()*80).toFixed(0), y=(170+Math.floor(i/4)*500+r()*120).toFixed(0); return `<text x="${x}" y="${y}" font-size="${(50+r()*30).toFixed(0)}" transform="rotate(${(-8+r()*16).toFixed(0)} ${x} ${y})">${s}</text>`; }).join("")}</g><rect y="866" width="1600" height="34" fill="#7a5a3a"/>`); },
  cuaderno(){ let l=""; for(let y=60;y<900;y+=44) l+=`<line x1="0" y1="${y}" x2="1600" y2="${y}" stroke="#9cc3e8" stroke-width="2"/>`; return SV(`<rect width="1600" height="900" fill="#fbf8f1"/>${l}<line x1="170" y1="0" x2="170" y2="900" stroke="#e57373" stroke-width="3"/>`); }
};
const sceneCache = {};
function sceneHTML(c){ const inner = c.scene==="photo" && c.bg ? imgTag(c.bg, 'alt=""') : (sceneCache[c.scene] ||= (SCENES[c.scene]||SCENES.pizarra)()); return `<div class="scene">${inner}</div>`; }
function emojiList(s){ s = s||""; let arr; try{ arr = [...new Intl.Segmenter("es",{granularity:"grapheme"}).segment(s)].map(x=>x.segment); }catch(e){ arr = Array.from(s); } return arr.filter(x=>x.trim()).slice(0,4); }
function emojiList2(s){ try{ return [...new Intl.Segmenter("es",{granularity:"grapheme"}).segment(s)].map(x=>x.segment).filter(x=>x.trim()); }catch(e){ return Array.from(s).filter(x=>x.trim()); } }
const EMOJI_MENU = {
  "Esports":"⚽🏀🏐🏈⚾🎾🏓🏸🥅🏒🏑🏏🥊🥋⛳🏹🛹⛸️🎿🏊🚴🤸🏃🏆🥇🏅🎯⏱️👟",
  "Ciència":"🧪🔬🔭⚛️🧬🧲💡🔋⚙️🌡️🧫🦠💊🩺🧠",
  "Llengua i lletres":"📚📖✏️🖊️📝📜🔤🔠💬🗣️🎭📰✒️",
  "Mates":"➕➖✖️➗🔢📐📏🧮💯📊📈🎲",
  "Història i geografia":"🏛️🗺️🌍🌎🌏🧭🏰⚔️🛡️👑🗿⛩️🏺🗽",
  "Natura":"🌿🌳🌵🌸🌻🍀🍁🍂🌊🔥❄️⭐🌙☀️🌈⚡☁️🌋",
  "Animals":"🐶🐱🦁🐯🐼🐨🐸🐵🦊🐻🐧🦜🐠🐙🐬🦕🦖🐝🦋🐞",
  "Menjar":"🍍🍎🍌🍓🍉🍕🍔🌮🍩🍪🍫🍿🥕🥦",
  "Música i art":"🎵🎶🎸🎹🥁🎺🎻🎤🎨🖌️🎬📷",
  "Festes":"🎃👻🦇🎄🎅❄️🎁🎉🎊🎈🥳🐰💝",
  "Espai i viatges":"🚀🛸🪐🌠✈️🚂🚗⛵🗼",
  "Cares i símbols":"😀😎🤓🤩😂🤔😱❤️💛💚💙💜✨💥💫✅❓❗"
};
function particlesHTML(c, n=16){
  const em = emojiList(c.emojis); if(!em.length) return `<div class="fx"></div>`;
  let h = ""; for(let i=0;i<n;i++){ const d=7+Math.random()*9; h += `<span style="left:${(Math.random()*96).toFixed(1)}%;font-size:${(20+Math.random()*26).toFixed(0)}px;animation-duration:${d.toFixed(1)}s;animation-delay:-${(Math.random()*d).toFixed(1)}s;--rot:${Math.random()<.5?"-":""}${(90+Math.random()*270).toFixed(0)}deg">${em[i%em.length]}</span>`; }
  return `<div class="fx">${h}</div>`;
}
const PACKS = {
  pinas:{name:"Futbol i pinyes", scene:"estadio", costume:"pina", palette:"cesped", emojis:"⚽🍍🏆", anim:"bounce", bubble:"Escriu el codi i salta al camp!"},
  espacio:{name:"Viatge espacial", scene:"espacio", costume:"astro", palette:"neon", emojis:"🚀⭐🪐", anim:"float", bubble:"Compte enrere! Escriu el codi"},
  selva:{name:"Expedició a la selva", scene:"selva", costume:"explo", palette:"pizarra", emojis:"🦜🌿🐒", anim:"wave", bubble:"Marxem d’expedició!"},
  mar:{name:"Fons del mar", scene:"mar", costume:"buzo", palette:"mar", emojis:"🐠🫧🐙", anim:"float", bubble:"A l’aigua! Escriu el codi"},
  dinos:{name:"Dinosaures", scene:"volcan", costume:"dino", palette:"volca", emojis:"🦕🌋🦴", anim:"dance", bubble:"Rooaar! Entra a la partida"},
  miedo:{name:"Nit de por", scene:"noche", costume:"bruja", palette:"noche", emojis:"🎃👻🦇", anim:"dance", bubble:"Entra… si goses"},
  lab:{name:"Laboratori", scene:"cuaderno", costume:"cienti", palette:"paper", emojis:"🧪🔬⚛️", anim:"wave", bubble:"Experiment a punt! Entra"},
  heroe:{name:"Superpinya", scene:"ciudad", costume:"heroe", palette:"neon", emojis:"💥⚡🍍", anim:"bounce", bubble:"Superpinya al rescat! Escriu el codi"},
  pizarra:{name:"Pissarra clàssica", scene:"pizarra", costume:"base", palette:"pizarra", emojis:"", anim:"bounce", bubble:"Hola! Escriu el codi"}
};
// Default welcome messages from before the app was in Catalan, so saved quizzes switch language too
const OLD_BUBBLES = {"¡Escribe el código y salta al campo!":PACKS.pinas.bubble, "¡Cuenta atrás! Escribe el código":PACKS.espacio.bubble, "¡Nos vamos de expedición!":PACKS.selva.bubble,
  "¡Al agua! Escribe el código":PACKS.mar.bubble, "¡Rooaar! Entra en la partida":PACKS.dinos.bubble, "Entra… si te atreves":PACKS.miedo.bubble, "¡Experimento listo! Entra":PACKS.lab.bubble,
  "¡Superpiña al rescate! Escribe el código":PACKS.heroe.bubble, "¡Hola! Escribe el código":PACKS.pizarra.bubble};
function applyPack(c, k){ const p = PACKS[k] || PACKS.pizarra; Object.assign(c, {pack:k, scene:p.scene, costume:p.costume, palette:p.palette, emojis:p.emojis, anim:p.anim, bubble:p.bubble, bg:null, mascotImg:null}); return c; }
function packCustom(k){ return applyPack({}, k); }
function normCustom(c){
  c = c || {};
  if(!c.scene){ const k = c.pack || ({pizarra:"pizarra",neon:"espacio",mar:"mar",volca:"dinos",paper:"lab"}[c.theme]) || "pizarra"; const m=c.music, bg=c.bg; applyPack(c, k); if(m && !c.pack) c.music=m; if(bg){ c.bg=bg; c.scene="photo"; } }
  if(OLD_BUBBLES[c.bubble]) c.bubble = OLD_BUBBLES[c.bubble]; // old Spanish default messages -> Catalan
  if(OLD_BUBBLES[c.bubble]) c.bubble = OLD_BUBBLES[c.bubble]; // old Spanish default messages -> Catalan
  delete c.theme; return c;
}
function packName(c){ return PACKS[c.pack]?.name || "Personalitzada"; }
function ambEditorHTML(c, ctx){
  const packs = Object.entries(PACKS).map(([k,p])=>{ const pc = packCustom(k);
    return `<button class="pack" data-action="pack" data-v="${k}" aria-pressed="${c.pack===k}"><span class="pk-prev">${sceneHTML(pc)}${mascotHTML(pc,{size:"58px",anim:"none"})}</span><span class="nm">${p.name}</span></button>`; }).join("");
  const costumeOpts = Object.entries(COSTUMES).map(([k,v])=>`<option value="${k}" ${c.costume===k?"selected":""}>${v.name}</option>`).join("") + (c.mascotImg?`<option value="own" ${c.costume==="own"?"selected":""}>La meva imatge</option>`:"");
  const sceneOpts = Object.entries(SCENE_NAMES).map(([k,v])=>`<option value="${k}" ${c.scene===k?"selected":""}>${v}</option>`).join("") + (c.bg?`<option value="photo" ${c.scene==="photo"?"selected":""}>La meva foto</option>`:"");
  return `<div class="field"><span class="label">Galeria</span><div class="packs">${packs}</div></div>
      <div class="field emo-sec"><span class="label">😀 Emojis que suren (tria’n fins a 4)</span>
        <div class="row emo-row">${emojiList(c.emojis).map((x,i)=>`<button class="emo-chip" data-action="emojidel" data-i="${i}" title="Treure" aria-label="Treure ${x}">${x}<small>✕</small></button>`).join("") || `<span class="hint">Sense emojis</span>`}</div>
        <div class="emo-bank">
          <div class="emo-cats">${Object.keys(EMOJI_MENU).map(g=>`<button class="emo-cat" data-action="emocat" data-v="${g}" aria-pressed="${(S.emoCat||"Esports")===g}">${emojiList2(EMOJI_MENU[g])[0]} ${g}</button>`).join("")}</div>
          <div class="emo-grid">${emojiList2(EMOJI_MENU[S.emoCat]||EMOJI_MENU.Esports).map(x=>`<button class="emo-pick" data-action="emopick" data-v="${x}" aria-pressed="${emojiList(c.emojis).includes(x)}" title="${emojiList(c.emojis).includes(x)?"Treure":"Afegir"}">${x}</button>`).join("")}</div>
          <p class="hint">Toca un emoji per posar-lo o treure’l. Màxim 4.</p>
        </div>
        ${emojiList(c.emojis).length?`<button class="btn small ghost" style="align-self:flex-start" data-action="emojiclr">Treure’ls tots</button>`:""}</div>
    <details class="diy" id="diy" ${S.diyOpen?"open":""}><summary>Fes-ho tu: mascota i fons</summary><div class="stack">
      <div class="field"><span class="label">Disfressa de la mascota</span><select class="inp" data-amb="costume">${costumeOpts}</select>
        <label class="btn small" style="align-self:flex-start">Pujar la meva pròpia mascota<input type="file" accept="image/*" hidden data-upload="mascot"></label></div>
      <div class="field"><span class="label">Animació</span><select class="inp" data-amb="anim">${Object.entries(ANIMS).map(([k,v])=>`<option value="${k}" ${c.anim===k?"selected":""}>${v}</option>`).join("")}</select></div>
      <div class="field"><span class="label">Missatge de benvinguda</span><input data-amb="bubble" value="${esc(c.bubble)}" maxlength="60"></div>
      <div class="field"><span class="label">Fons</span><select class="inp" data-amb="scene">${sceneOpts}</select>
        <label class="btn small" style="align-self:flex-start">Pujar foto de fons<input type="file" accept="image/*" hidden data-upload="bg"></label></div>
      ${ctx==="quiz"?`<div class="field"><span class="label">Colors de les respostes</span><div class="themes">${Object.entries(THEMES).map(([k,t])=>`<button class="theme-opt" data-action="palette" data-v="${k}" aria-pressed="${c.palette===k}"><span class="pv" style="background:${t.c[0]}">${t.c.slice(1).map(x=>`<i style="background:${x}"></i>`).join("")}</span>${t.name}</button>`).join("")}</div></div>`:""}
    </div></details>
    ${ctx==="quiz"?musicFieldHTML(c):""}`;
}
function musicFieldHTML(c){
  const songs = Object.keys(MOMENTS).map(mo=>musicChoice(c, mo)).filter(v=>String(v).startsWith("song:"));
  const sel = mo=>{ const v = musicChoice(c, mo), opt=(val, txt)=>`<option value="${esc(val)}" ${v===val?"selected":""}>${txt}</option>`;
    return `<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><label class="hint" style="min-width:8.5em" for="mu-${mo}">${MOMENTS[mo]}</label>
      <select id="mu-${mo}" class="inp" style="flex:1;min-width:12em" data-amb="music${mo[0].toUpperCase()+mo.slice(1)}">
        ${opt("auto","🎲 A l’atzar (recomanat)")}
        <optgroup label="Músiques del joc">${Object.entries(TRACKS).filter(([,t])=>t.mo===mo).map(([k,t])=>opt(k,t.name)).join("")}</optgroup>
        ${SONGS.length?`<optgroup label="Les meves cançons">${SONGS.map(s=>opt("song:"+s.id, esc(s.name))).join("")}</optgroup>`:""}
        ${String(v).startsWith("song:") && !SONGS.some(s=>"song:"+s.id===v)?`<option value="${esc(v)}" selected>Cançó esborrada (no sonarà)</option>`:""}
        ${opt("none","Sense música")}</select>
      <button class="btn small" data-action="listen" data-v="${mo}">▶ Escoltar</button></div>`; };
  return `<div class="field"><span class="label">Música</span>
      <p class="hint">Si ho deixes a l’atzar, a cada partida sona una música diferent: una a l’entrada, una a cada pregunta i una al podi.</p>
      ${Object.keys(MOMENTS).map(sel).join("")}
      <div class="row" style="gap:8px"><button class="btn small ghost" data-action="stopmusic">Parar</button>
        <label class="btn small">Pujar cançó<input type="file" accept="audio/*,.mp3,.m4a" hidden data-upload="song"></label></div>
      ${songs.length && SONGS.some(s=>songs.includes("song:"+s.id))?`<div class="row" style="gap:8px"><label class="hint" for="mstart">Les meves cançons comencen al segon</label><input id="mstart" class="inp" type="number" min="0" step="1" style="width:90px" data-amb="musicStart" value="${+c.musicStart||0}">
        ${[...new Set(songs)].filter(v=>SONGS.some(s=>"song:"+s.id===v)).map(v=>`<button class="btn small ghost danger" data-action="delsong" data-v="${esc(v.slice(5))}">Esborrar «${esc(SONGS.find(s=>"song:"+s.id===v).name)}»</button>`).join("")}</div>`:""}
      <p class="hint">Puja un mp3 o m4a de fins a 10 MB. La música sona a la pantalla de classe; als dispositius dels alumnes no sona res per no fer soroll.</p></div>`;
}
function ambPreviewInner(c){
  const t = THEMES[c.palette] || THEMES.pizarra;
  return `${sceneHTML(c)}<div class="veil" style="opacity:.15"></div>${particlesHTML(c,10)}<div class="bubble" style="font-size:.9rem">${esc(c.bubble)}</div>${mascotHTML(c,{size:"110px"})}<div class="mini-ans">${t.c.slice(1).map(x=>`<i style="background:${x}"></i>`).join("")}</div>`;
}
function entryCustom(){ if(S.isTeacher && settings.entrySrc && settings.entrySrc!=="own"){ const q = quizzes.find(x=>x.id===settings.entrySrc); if(q) return q.custom; } return settings.entry; }
function entryHTML(c, inner){
  return `<div class="entry t-${c.palette}">${sceneHTML(c)}<div class="veil" style="opacity:.1"></div>${particlesHTML(c,18)}
    <div class="entry-m"><div class="bubble">${esc(c.bubble)}</div>${mascotHTML(c,{size:"220px", point:true})}</div>
    <div class="entry-card">${inner}</div></div>`;
}
function updateAmbPreview(){
  const p = $("#amb-prev"); if(p && S.draft) p.innerHTML = ambPreviewInner(S.draft.custom);
  const e = $("#entry-prev"); if(e) e.innerHTML = entryHTML(entryCustom(), entryCardDemo());
}
function entryCardDemo(){ return `<h2>Hola!</h2><p class="muted">Escriu el codi que surt a la pantalla de classe.</p><div class="codein" style="color:var(--muted)">000000</div><span class="btn primary big" style="justify-content:center">Entrar</span>`; }

