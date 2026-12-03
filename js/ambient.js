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
function fmtDate(iso){ const d=new Date(iso); return d.toLocaleDateString("es-ES",{day:"numeric",month:"short",year:"numeric"}); }
function rng(seed){ let s=seed>>>0; return ()=>{ s=(s*1664525+1013904223)>>>0; return s/4294967296; }; }

/* ---------- themes & music ---------- */
const THEMES = {
  pizarra:{name:"Pizarra", c:["#1e3a2c","#e9b949","#79c3df","#ea7d6f","#b6da78"]},
  neon:{name:"Neón", c:["#110a28","#ff3ea5","#21d8de","#f9c80e","#8a6bff"]},
  mar:{name:"Mediterrani", c:["#0b4466","#ff8a3d","#3fd3e6","#ffd43b","#9be15d"]},
  volca:{name:"Volcà", c:["#2d0f0c","#ff5a36","#ffb020","#f5e6c8","#c46bff"]},
  paper:{name:"Cuaderno", c:["#fbf8f1","#2856d8","#d8342a","#178a4c","#b7790a"]}
};
const PRESETS = {
  none:{name:"Sin música"},
  arcade:{name:"Arcade", bpm:150, wave:"square", vol:.035, lead:[72,76,79,76,74,77,81,77,72,76,79,84,83,79,74,71], bass:[48,48,53,55], bwave:"triangle"},
  tension:{name:"Cuenta atrás", bpm:112, wave:"sawtooth", vol:.025, lead:[69,null,72,null,69,null,75,74,69,null,72,null,68,null,71,null], bass:[45,45,44,44], bwave:"triangle"},
  relax:{name:"Tranquila", bpm:84, wave:"sine", vol:.06, lead:[67,71,74,71,64,67,71,67,65,69,72,69,62,67,71,74], bass:[43,40,41,38], bwave:"sine"},
  fiesta:{name:"Fiesta", bpm:128, wave:"triangle", vol:.07, lead:[76,79,83,79,77,81,84,81,74,77,81,77,76,79,83,88], bass:[52,57,50,55], bwave:"square"}
};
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
  play(preset, customUrl, offset){
    this.stop(); if(this.muted) return; const tok = ++this.token;
    if(typeof preset==="string" && preset.startsWith("song:")){
      const ctx = this.ensure(); if(!ctx || !this.loader) return;
      this.getBuffer(preset.slice(5)).then(buf=>{ if(buf && tok===this.token && !this.muted) this.playBuffer(buf, +offset||0); }).catch(e=>console.warn("No se pudo cargar la canción", e));
      return;
    }
    if(customUrl){ this.audio = new Audio(customUrl); this.audio.loop = true; this.audio.volume = .5; this.audio.play().catch(()=>{}); return; }
    const P = PRESETS[preset]; if(!P || !P.lead) return;
    const ctx = this.ensure(); if(!ctx) return;
    const spb = 60 / P.bpm / 2; let step = 0; let t = ctx.currentTime + .06;
    this.timer = setInterval(()=>{
      while(t < ctx.currentTime + .25){
        const n = P.lead[step % P.lead.length]; if(n != null) this.note(n, t, spb*.9, P.wave, P.vol);
        if(step % 4 === 0) this.note(P.bass[Math.floor(step/4) % P.bass.length], t, spb*3.6, P.bwave, P.vol*1.6);
        step++; t += spb;
      }
    }, 60);
  },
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
  },
  async getBuffer(id){
    if(this.buffers[id]) return this.buffers[id];
    const ab = await this.loader(id); if(!ab) return null;
    const buf = await new Promise((res, rej)=>this.ctx.decodeAudioData(ab, res, rej));
    return this.buffers[id] = buf;
  },
  playBuffer(buf, off){
    const ctx=this.ctx, s=ctx.createBufferSource(), g=ctx.createGain(); g.gain.value=.55;
    off = Math.min(Math.max(0, off), Math.max(0, buf.duration-1));
    s.buffer=buf; s.loop=true; s.loopStart=off; s.loopEnd=buf.duration; s.connect(g).connect(ctx.destination); s.start(0, off); this.src=s;
  },
  stop(){ this.token++; if(this.src){ try{ this.src.stop(); }catch(e){} this.src=null; } clearInterval(this.timer); this.timer=null; if(this.audio){ this.audio.pause(); this.audio=null; } }
};
let customAudio = {}; // quizId -> blob URL (kept in memory only)
THEMES.cesped = {name:"Césped", c:["#123f25","#ffd23f","#4fc3f7","#ff7a5c","#f2f2f2"]};
THEMES.noche = {name:"Noche", c:["#1a0f33","#ff8f1f","#b98cff","#7bea9c","#ffe066"]};

/* ---------- ambientaciones: costumes, scenes, packs ---------- */
const COSTUMES = {
  base:{name:"Sin disfraz", body:"#3f7dff", dark:"#2a5bd0"},
  pina:{name:"Piña futbolista", body:"#f7c23c", dark:"#d4921a", pattern:"pina", back:"leaves", band:"#e53935", prop:"ball"},
  futbol:{name:"Futbolista", body:"#3f7dff", dark:"#2a5bd0", pattern:"jersey", band:"#ffffff", prop:"ball"},
  astro:{name:"Astronauta", body:"#eef2f8", dark:"#aeb9cc", pattern:"suit", hat:"helmet", prop:"star"},
  explo:{name:"Exploradora", body:"#8cc152", dark:"#5f9a2e", hat:"safari", prop:"lupa"},
  buzo:{name:"Buceador", body:"#4fc3f7", dark:"#1e95c9", hat:"mask", prop:"bubbles"},
  dino:{name:"Dinosaurio", body:"#66bb6a", dark:"#3f8f44", pattern:"spots", back:"spikes", tail:true},
  bruja:{name:"Bruja", body:"#a77be0", dark:"#7b4fb8", hat:"witch", prop:"pumpkin"},
  cienti:{name:"Científica", body:"#ffb3c7", dark:"#e07a98", pattern:"coat", hat:"goggles", prop:"flask"}
};
const ANIMS = {bounce:"Botar", float:"Flotar", wave:"Saludar", dance:"Bailar"};
let MID = 0;
function starPts(cx, cy, R, r){ const p=[]; for(let i=0;i<10;i++){ const a=Math.PI/5*i-Math.PI/2, rr=i%2?r:R; p.push((cx+rr*Math.cos(a)).toFixed(1)+","+(cy+rr*Math.sin(a)).toFixed(1)); } return p.join(" "); }
function mascotSVG(key, o={}){
  const c = COSTUMES[key] || COSTUMES.base, id = "mc"+(++MID), B = c.body, D = c.dark;
  let back = "", pat = "", front = "", prop = "";
  if(c.tail) back += `<path d="M48 190 Q-4 206 -14 160 Q12 186 52 168Z" fill="${B}" stroke="${D}" stroke-width="3"/>`;
  if(c.back==="leaves") back += `<g fill="#3fa34d" stroke="#2c7a37" stroke-width="2.5"><path d="M100 72 Q70 46 56 16 Q92 34 100 72Z"/><path d="M100 72 Q130 46 144 16 Q108 34 100 72Z"/><path d="M100 72 Q86 30 100 -4 Q114 30 100 72Z"/><path d="M100 76 Q60 64 40 44 Q82 46 100 76Z"/><path d="M100 76 Q140 64 160 44 Q118 46 100 76Z"/></g>`;
  if(c.back==="spikes"){ back += `<g fill="#ff8f3c" stroke="#d9661c" stroke-width="2">`; [155,125,95,65,35].forEach(a=>{ const r=a*Math.PI/180, x=100+66*Math.cos(r), y=140-72*Math.sin(r), tx=100+100*Math.cos(r), ty=140-104*Math.sin(r), px=-Math.sin(r)*16, py=-Math.cos(r)*16;
    back += `<polygon points="${(x+px).toFixed(1)},${(y+py).toFixed(1)} ${tx.toFixed(1)},${ty.toFixed(1)} ${(x-px).toFixed(1)},${(y-py).toFixed(1)}"/>`; }); back += `</g>`; }
  if(c.pattern==="pina"){ pat = `<g clip-path="url(#${id})" stroke="${D}" stroke-width="4" opacity=".55">`; for(let i=-3;i<9;i++) pat += `<line x1="${i*28}" y1="60" x2="${i*28+170}" y2="230"/><line x1="${i*28+170}" y1="60" x2="${i*28}" y2="230"/>`; pat += `</g>`; }
  if(c.pattern==="jersey") pat = `<g clip-path="url(#${id})"><rect x="0" y="168" width="200" height="80" fill="#ffffff"/><g fill="#e53935"><rect x="44" y="168" width="18" height="80"/><rect x="91" y="168" width="18" height="80"/><rect x="138" y="168" width="18" height="80"/></g></g>`;
  if(c.pattern==="suit") pat = `<g clip-path="url(#${id})"><rect x="0" y="170" width="200" height="80" fill="#cfd8e6"/><rect x="76" y="180" width="48" height="26" rx="5" fill="#8a99b3"/><circle cx="88" cy="193" r="4" fill="#ff5a5a"/><circle cx="100" cy="193" r="4" fill="#ffd23f"/><circle cx="112" cy="193" r="4" fill="#3cc488"/></g>`;
  if(c.pattern==="spots") pat = `<g fill="${D}"><circle cx="52" cy="182" r="10"/><circle cx="148" cy="188" r="12"/><circle cx="132" cy="80" r="8"/><circle cx="66" cy="84" r="7"/><circle cx="100" cy="206" r="9"/></g>`;
  if(c.pattern==="coat") pat = `<g clip-path="url(#${id})"><rect x="0" y="166" width="200" height="80" fill="#ffffff"/><path d="M100 166 L84 166 L100 196 L116 166Z" fill="${B}"/><line x1="100" y1="196" x2="100" y2="230" stroke="#cfd8e6" stroke-width="3"/><rect x="122" y="182" width="20" height="16" rx="3" fill="none" stroke="#cfd8e6" stroke-width="3"/></g>`;
  if(c.band) front += `<rect x="20" y="82" width="160" height="12" fill="${c.band}" clip-path="url(#${id})"/>`;
  if(c.hat==="helmet") front += `<circle cx="100" cy="132" r="96" fill="rgba(190,225,255,.22)" stroke="#d9e8ff" stroke-width="6"/><path d="M48 92 Q66 56 108 46" stroke="#ffffff" stroke-width="7" fill="none" opacity=".75" stroke-linecap="round"/><line x1="100" y1="36" x2="100" y2="12" stroke="#d9e8ff" stroke-width="5"/><circle cx="100" cy="9" r="8" fill="#ff5a5a"/>`;
  if(c.hat==="safari") front += `<path d="M52 76 Q100 8 148 76Z" fill="#d8b47a"/><ellipse cx="100" cy="76" rx="84" ry="14" fill="#c49a5a"/><rect x="54" y="63" width="92" height="9" fill="#6b4a22"/>`;
  if(c.hat==="mask") front += `<line x1="26" y1="118" x2="52" y2="118" stroke="#263238" stroke-width="6"/><line x1="148" y1="118" x2="174" y2="118" stroke="#263238" stroke-width="6"/><rect x="48" y="96" width="104" height="44" rx="21" fill="rgba(160,225,255,.35)" stroke="#ff8a00" stroke-width="6"/><path d="M156 108 Q182 104 178 54" stroke="#ffd23f" stroke-width="9" fill="none" stroke-linecap="round"/>`;
  if(c.hat==="witch") front += `<path d="M58 72 L92 -6 Q102 -14 112 -2 L144 72Z" fill="#2b2140"/><ellipse cx="100" cy="72" rx="82" ry="13" fill="#2b2140"/><rect x="62" y="56" width="80" height="11" fill="#ff8f3c"/><rect x="94" y="54" width="14" height="15" fill="none" stroke="#ffd23f" stroke-width="3"/>`;
  if(c.hat==="goggles") front += `<line x1="28" y1="116" x2="52" y2="116" stroke="#5b6b82" stroke-width="6"/><line x1="148" y1="116" x2="172" y2="116" stroke="#5b6b82" stroke-width="6"/><g fill="rgba(200,240,255,.35)" stroke="#5b6b82" stroke-width="6"><circle cx="76" cy="118" r="23"/><circle cx="124" cy="118" r="23"/></g>`;
  if(c.prop==="ball") prop = `<g class="prop-ball"><circle cx="170" cy="222" r="20" fill="#ffffff" stroke="#222" stroke-width="2.5"/><polygon points="170,212 179,218 176,228 164,228 161,218" fill="#222"/><path d="M170 212 L170 203 M179 218 L188 214 M176 228 L182 237 M164 228 L158 237 M161 218 L152 214" stroke="#222" stroke-width="2"/></g>`;
  if(c.prop==="star") prop = `<polygon class="prop-ball" points="${starPts(184,132,20,9)}" fill="#ffd23f" stroke="#e0a21b" stroke-width="2"/>`;
  if(c.prop==="lupa") prop = `<g><line x1="172" y1="154" x2="158" y2="176" stroke="#6b4a22" stroke-width="9" stroke-linecap="round"/><circle cx="184" cy="138" r="18" fill="rgba(200,240,255,.45)" stroke="#6b4a22" stroke-width="6"/></g>`;
  if(c.prop==="bubbles") prop = `<g class="prop-ball" fill="rgba(255,255,255,.25)" stroke="#ffffff" stroke-width="2.5"><circle cx="186" cy="44" r="9"/><circle cx="196" cy="22" r="6"/><circle cx="184" cy="4" r="4"/></g>`;
  if(c.prop==="pumpkin") prop = `<g><rect x="166" y="190" width="7" height="12" rx="2" fill="#3f8f44"/><ellipse cx="170" cy="218" rx="25" ry="19" fill="#ff8f1f"/><path d="M160 202 Q156 218 160 234 M180 202 Q184 218 180 234" stroke="#d96a0b" stroke-width="3" fill="none"/><path d="M160 214 l5 -5 l5 5z M175 214 l5 -5 l5 5z M160 224 q10 8 20 0" fill="#3a1424" stroke="#3a1424" stroke-width="2"/></g>`;
  if(c.prop==="flask") prop = `<g><path d="M174 130 h16 v20 l18 34 q3 8 -6 8 h-40 q-9 0 -6 -8 l18 -34z" fill="rgba(220,240,255,.75)" stroke="#5b6b82" stroke-width="3"/><path d="M163 172 h38 l7 12 q2 6 -5 6 h-42 q-7 0 -5 -6z" fill="#3cd17a"/><circle cx="178" cy="164" r="3" fill="#3cd17a"/><circle cx="186" cy="154" r="2" fill="#3cd17a"/></g>`;
  const mouth = o.mood==="sad" ? `<path d="M86 160 Q100 146 114 160" stroke="#3a1424" stroke-width="5" fill="none" stroke-linecap="round"/>` : `<path d="M82 148 Q100 172 118 148 Z" fill="#3a1424"/><path d="M92 158 Q100 166 108 158 Z" fill="#ff7b9c"/>`;
  const trophy = o.trophy ? `<g transform="translate(26 150)"><path d="M-20 -34 h40 v12 q0 22 -20 24 q-20 -2 -20 -24z" fill="#ffc23d" stroke="#c98a12" stroke-width="2"/><path d="M-20 -28 q-12 0 -10 10 q2 8 12 8 M20 -28 q12 0 10 10 q-2 8 -12 8" stroke="#ffc23d" stroke-width="4" fill="none"/><rect x="-5" y="2" width="10" height="10" fill="#e0a21b"/><rect x="-15" y="12" width="30" height="7" rx="2" fill="#c98a12"/></g>` : "";
  return `<svg viewBox="-24 -16 248 266" role="img" aria-label="Mascota: ${esc(c.name)}"><defs><clipPath id="${id}"><ellipse cx="100" cy="140" rx="72" ry="78"/></clipPath></defs>
    ${back}<ellipse cx="72" cy="216" rx="22" ry="11" fill="${D}"/><ellipse cx="128" cy="216" rx="22" ry="11" fill="${D}"/>
    <g class="arm-l"><ellipse cx="32" cy="152" rx="13" ry="24" fill="${D}" transform="rotate(25 32 152)"/></g>
    <g class="arm-r"><ellipse cx="168" cy="152" rx="13" ry="24" fill="${D}" transform="rotate(-25 168 152)"/></g>
    <ellipse cx="100" cy="140" rx="72" ry="78" fill="${B}"/>${pat}
    <ellipse cx="76" cy="118" rx="15" ry="17" fill="#fff"/><ellipse cx="124" cy="118" rx="15" ry="17" fill="#fff"/>
    <circle cx="79" cy="121" r="8" fill="#1d1a2b"/><circle cx="127" cy="121" r="8" fill="#1d1a2b"/><circle cx="82" cy="117" r="3" fill="#fff"/><circle cx="130" cy="117" r="3" fill="#fff"/>
    <ellipse cx="56" cy="146" rx="9" ry="6" fill="#ff7b9c" opacity=".55"/><ellipse cx="144" cy="146" rx="9" ry="6" fill="#ff7b9c" opacity=".55"/>
    ${mouth}${front}${prop}${trophy}</svg>`;
}
function mascotHTML(c, o={}){
  const anim = o.anim || c.anim || "bounce";
  const inner = c.costume==="own" && c.mascotImg ? imgTag(c.mascotImg, 'alt="Mascota"') : mascotSVG(c.costume, o);
  return `<div class="mascot m-${anim}" style="--ms:${o.size||"160px"}">${inner}</div>`;
}
const SV = inner => `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${inner}</svg>`;
const SCENE_NAMES = {estadio:"Estadio", espacio:"Espacio", selva:"Selva", mar:"Fondo del mar", volcan:"Volcán", noche:"Noche de luna", pizarra:"Pizarra", cuaderno:"Cuaderno"};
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
  pizarra(){ const t=["a² + b² = c²","H₂O","π ≈ 3,14","E = mc²","2x + 3 = 7","√49 = 7","CO₂","¾ + ¼ = 1"], r=rng(17);
    return SV(`<rect width="1600" height="900" fill="#1e3a2c"/><g fill="#f3efe2" opacity=".14" font-family="Bricolage Grotesque, sans-serif" font-weight="700">${t.map((s,i)=>{ const x=(80+(i%4)*400+r()*80).toFixed(0), y=(170+Math.floor(i/4)*500+r()*120).toFixed(0); return `<text x="${x}" y="${y}" font-size="${(50+r()*30).toFixed(0)}" transform="rotate(${(-8+r()*16).toFixed(0)} ${x} ${y})">${s}</text>`; }).join("")}</g><rect y="866" width="1600" height="34" fill="#7a5a3a"/>`); },
  cuaderno(){ let l=""; for(let y=60;y<900;y+=44) l+=`<line x1="0" y1="${y}" x2="1600" y2="${y}" stroke="#9cc3e8" stroke-width="2"/>`; return SV(`<rect width="1600" height="900" fill="#fbf8f1"/>${l}<line x1="170" y1="0" x2="170" y2="900" stroke="#e57373" stroke-width="3"/>`); }
};
const sceneCache = {};
function sceneHTML(c){ const inner = c.scene==="photo" && c.bg ? imgTag(c.bg, 'alt=""') : (sceneCache[c.scene] ||= (SCENES[c.scene]||SCENES.pizarra)()); return `<div class="scene">${inner}</div>`; }
function emojiList(s){ s = s||""; let arr; try{ arr = [...new Intl.Segmenter("es",{granularity:"grapheme"}).segment(s)].map(x=>x.segment); }catch(e){ arr = Array.from(s); } return arr.filter(x=>x.trim()).slice(0,4); }
function emojiList2(s){ try{ return [...new Intl.Segmenter("es",{granularity:"grapheme"}).segment(s)].map(x=>x.segment).filter(x=>x.trim()); }catch(e){ return Array.from(s).filter(x=>x.trim()); } }
const EMOJI_MENU = {
  "Deportes":"⚽🏀🏐🏈⚾🎾🏓🏸🥅🏒🏑🏏🥊🥋⛳🏹🛹⛸️🎿🏊🚴🤸🏃🏆🥇🏅🎯⏱️👟",
  "Ciencia":"🧪🔬🔭⚛️🧬🧲💡🔋⚙️🌡️🧫🦠💊🩺🧠",
  "Lengua y letras":"📚📖✏️🖊️📝📜🔤🔠💬🗣️🎭📰✒️",
  "Mates":"➕➖✖️➗🔢📐📏🧮💯📊📈🎲",
  "Historia y geografía":"🏛️🗺️🌍🌎🌏🧭🏰⚔️🛡️👑🗿⛩️🏺🗽",
  "Naturaleza":"🌿🌳🌵🌸🌻🍀🍁🍂🌊🔥❄️⭐🌙☀️🌈⚡☁️🌋",
  "Animales":"🐶🐱🦁🐯🐼🐨🐸🐵🦊🐻🐧🦜🐠🐙🐬🦕🦖🐝🦋🐞",
  "Comida":"🍍🍎🍌🍓🍉🍕🍔🌮🍩🍪🍫🍿🥕🥦",
  "Música y arte":"🎵🎶🎸🎹🥁🎺🎻🎤🎨🖌️🎬📷",
  "Fiestas":"🎃👻🦇🎄🎅❄️🎁🎉🎊🎈🥳🐰💝",
  "Espacio y viajes":"🚀🛸🪐🌠✈️🚂🚗⛵🗼",
  "Caras y símbolos":"😀😎🤓🤩😂🤔😱❤️💛💚💙💜✨💥💫✅❓❗"
};
function particlesHTML(c, n=16){
  const em = emojiList(c.emojis); if(!em.length) return `<div class="fx"></div>`;
  let h = ""; for(let i=0;i<n;i++){ const d=7+Math.random()*9; h += `<span style="left:${(Math.random()*96).toFixed(1)}%;font-size:${(20+Math.random()*26).toFixed(0)}px;animation-duration:${d.toFixed(1)}s;animation-delay:-${(Math.random()*d).toFixed(1)}s;--rot:${Math.random()<.5?"-":""}${(90+Math.random()*270).toFixed(0)}deg">${em[i%em.length]}</span>`; }
  return `<div class="fx">${h}</div>`;
}
const PACKS = {
  pinas:{name:"Fútbol y piñas", scene:"estadio", costume:"pina", palette:"cesped", emojis:"⚽🍍🏆", music:"fiesta", anim:"bounce", bubble:"¡Escribe el código y salta al campo!"},
  espacio:{name:"Viaje espacial", scene:"espacio", costume:"astro", palette:"neon", emojis:"🚀⭐🪐", music:"tension", anim:"float", bubble:"¡Cuenta atrás! Escribe el código"},
  selva:{name:"Expedición a la selva", scene:"selva", costume:"explo", palette:"pizarra", emojis:"🦜🌿🐒", music:"relax", anim:"wave", bubble:"¡Nos vamos de expedición!"},
  mar:{name:"Fondo del mar", scene:"mar", costume:"buzo", palette:"mar", emojis:"🐠🫧🐙", music:"relax", anim:"float", bubble:"¡Al agua! Escribe el código"},
  dinos:{name:"Dinosaurios", scene:"volcan", costume:"dino", palette:"volca", emojis:"🦕🌋🦴", music:"arcade", anim:"dance", bubble:"¡Rooaar! Entra en la partida"},
  miedo:{name:"Noche de miedo", scene:"noche", costume:"bruja", palette:"noche", emojis:"🎃👻🦇", music:"tension", anim:"dance", bubble:"Entra… si te atreves"},
  lab:{name:"Laboratorio", scene:"cuaderno", costume:"cienti", palette:"paper", emojis:"🧪🔬⚛️", music:"arcade", anim:"wave", bubble:"¡Experimento listo! Entra"},
  pizarra:{name:"Pizarra clásica", scene:"pizarra", costume:"base", palette:"pizarra", emojis:"", music:"arcade", anim:"bounce", bubble:"¡Hola! Escribe el código"}
};
function applyPack(c, k){ const p = PACKS[k] || PACKS.pizarra; Object.assign(c, {pack:k, scene:p.scene, costume:p.costume, palette:p.palette, emojis:p.emojis, music:p.music, anim:p.anim, bubble:p.bubble, bg:null, mascotImg:null}); return c; }
function packCustom(k){ return applyPack({}, k); }
function normCustom(c){
  c = c || {};
  if(!c.scene){ const k = c.pack || ({pizarra:"pizarra",neon:"espacio",mar:"mar",volca:"dinos",paper:"lab"}[c.theme]) || "pizarra"; const m=c.music, bg=c.bg; applyPack(c, k); if(m && !c.pack) c.music=m; if(bg){ c.bg=bg; c.scene="photo"; } }
  delete c.theme; return c;
}
function packName(c){ return PACKS[c.pack]?.name || "Personalizada"; }
function ambEditorHTML(c, ctx){
  const packs = Object.entries(PACKS).map(([k,p])=>{ const pc = packCustom(k);
    return `<button class="pack" data-action="pack" data-v="${k}" aria-pressed="${c.pack===k}"><span class="pk-prev">${sceneHTML(pc)}${mascotHTML(pc,{size:"58px",anim:"none"})}</span><span class="nm">${p.name}</span></button>`; }).join("");
  const costumeOpts = Object.entries(COSTUMES).map(([k,v])=>`<option value="${k}" ${c.costume===k?"selected":""}>${v.name}</option>`).join("") + (c.mascotImg?`<option value="own" ${c.costume==="own"?"selected":""}>Mi imagen</option>`:"");
  const sceneOpts = Object.entries(SCENE_NAMES).map(([k,v])=>`<option value="${k}" ${c.scene===k?"selected":""}>${v}</option>`).join("") + (c.bg?`<option value="photo" ${c.scene==="photo"?"selected":""}>Mi foto</option>`:"");
  return `<div class="field"><span class="label">Galería</span><div class="packs">${packs}</div></div>
      <div class="field emo-sec"><span class="label">😀 Emojis que flotan (elige hasta 4)</span>
        <div class="row emo-row">${emojiList(c.emojis).map((x,i)=>`<button class="emo-chip" data-action="emojidel" data-i="${i}" title="Quitar" aria-label="Quitar ${x}">${x}<small>✕</small></button>`).join("") || `<span class="hint">Sin emojis</span>`}</div>
        <div class="emo-bank">
          <div class="emo-cats">${Object.keys(EMOJI_MENU).map(g=>`<button class="emo-cat" data-action="emocat" data-v="${g}" aria-pressed="${(S.emoCat||"Deportes")===g}">${emojiList2(EMOJI_MENU[g])[0]} ${g}</button>`).join("")}</div>
          <div class="emo-grid">${emojiList2(EMOJI_MENU[S.emoCat]||EMOJI_MENU.Deportes).map(x=>`<button class="emo-pick" data-action="emopick" data-v="${x}" aria-pressed="${emojiList(c.emojis).includes(x)}" title="${emojiList(c.emojis).includes(x)?"Quitar":"Añadir"}">${x}</button>`).join("")}</div>
          <p class="hint">Toca un emoji para ponerlo o quitarlo. Máximo 4.</p>
        </div>
        ${emojiList(c.emojis).length?`<button class="btn small ghost" style="align-self:flex-start" data-action="emojiclr">Quitar todos</button>`:""}</div>
    <details class="diy" id="diy" ${S.diyOpen?"open":""}><summary>Hazlo tú: mascota y fondo</summary><div class="stack">
      <div class="field"><span class="label">Disfraz de la mascota</span><select class="inp" data-amb="costume">${costumeOpts}</select>
        <label class="btn small" style="align-self:flex-start">Subir mi propia mascota<input type="file" accept="image/*" hidden data-upload="mascot"></label></div>
      <div class="field"><span class="label">Animación</span><select class="inp" data-amb="anim">${Object.entries(ANIMS).map(([k,v])=>`<option value="${k}" ${c.anim===k?"selected":""}>${v}</option>`).join("")}</select></div>
      <div class="field"><span class="label">Mensaje de bienvenida</span><input data-amb="bubble" value="${esc(c.bubble)}" maxlength="60"></div>
      <div class="field"><span class="label">Fondo</span><select class="inp" data-amb="scene">${sceneOpts}</select>
        <label class="btn small" style="align-self:flex-start">Subir foto de fondo<input type="file" accept="image/*" hidden data-upload="bg"></label></div>
      ${ctx==="quiz"?`<div class="field"><span class="label">Colores de las respuestas</span><div class="themes">${Object.entries(THEMES).map(([k,t])=>`<button class="theme-opt" data-action="palette" data-v="${k}" aria-pressed="${c.palette===k}"><span class="pv" style="background:${t.c[0]}">${t.c.slice(1).map(x=>`<i style="background:${x}"></i>`).join("")}</span>${t.name}</button>`).join("")}</div></div>`:""}
    </div></details>
    ${ctx==="quiz"?`<div class="field"><span class="label">Música</span>
      <select class="inp" data-amb="music">${Object.entries(PRESETS).map(([k,p])=>`<option value="${k}" ${c.music===k?"selected":""}>${p.name}</option>`).join("")}
        ${SONGS.length?`<optgroup label="Mis canciones">${SONGS.map(s=>`<option value="song:${s.id}" ${c.music==="song:"+s.id?"selected":""}>${esc(s.name)}</option>`).join("")}</optgroup>`:""}
        ${String(c.music).startsWith("song:") && !SONGS.some(s=>"song:"+s.id===c.music)?`<option value="${esc(c.music)}" selected>Canción borrada (no sonará)</option>`:""}</select>
      <div class="row" style="gap:8px"><button class="btn small" data-action="listen">▶ Escuchar</button><button class="btn small ghost" data-action="stopmusic">Parar</button>
        <label class="btn small">Subir canción<input type="file" accept="audio/*,.mp3,.m4a" hidden data-upload="song"></label></div>
      ${String(c.music).startsWith("song:") && SONGS.some(s=>"song:"+s.id===c.music)?`<div class="row" style="gap:8px"><label class="hint" for="mstart">Empezar en el segundo</label><input id="mstart" class="inp" type="number" min="0" step="1" style="width:90px" data-amb="musicStart" value="${+c.musicStart||0}">
        <button class="btn small ghost danger" data-action="delsong" data-v="${esc(c.music.slice(5))}">Borrar canción</button></div>`:""}
      <p class="hint">Sube un mp3 o m4a de hasta 10 MB. Tus canciones suenan en la pantalla de clase; en los móviles de los alumnos no suena nada para no hacer ruido.</p></div>`:""}`;
}
function ambPreviewInner(c){
  const t = THEMES[c.palette] || THEMES.pizarra;
  return `${sceneHTML(c)}<div class="veil" style="opacity:.15"></div>${particlesHTML(c,10)}<div class="bubble" style="font-size:.9rem">${esc(c.bubble)}</div>${mascotHTML(c,{size:"110px"})}<div class="mini-ans">${t.c.slice(1).map(x=>`<i style="background:${x}"></i>`).join("")}</div>`;
}
function entryCustom(){ if(S.isTeacher && settings.entrySrc && settings.entrySrc!=="own"){ const q = quizzes.find(x=>x.id===settings.entrySrc); if(q) return q.custom; } return settings.entry; }
function entryHTML(c, inner){
  return `<div class="entry t-${c.palette}">${sceneHTML(c)}<div class="veil" style="opacity:.1"></div>${particlesHTML(c,18)}
    <div class="entry-m"><div class="bubble">${esc(c.bubble)}</div>${mascotHTML(c,{size:"220px"})}</div>
    <div class="entry-card">${inner}</div></div>`;
}
function updateAmbPreview(){
  const p = $("#amb-prev"); if(p && S.draft) p.innerHTML = ambPreviewInner(S.draft.custom);
  const e = $("#entry-prev"); if(e) e.innerHTML = entryHTML(entryCustom(), entryCardDemo());
}
function entryCardDemo(){ return `<h2>¡Hola!</h2><p class="muted">Escribe el código que aparece en la pantalla de clase.</p><div class="codein" style="color:var(--muted)">000000</div><span class="btn primary big" style="justify-content:center">Entrar</span>`; }

