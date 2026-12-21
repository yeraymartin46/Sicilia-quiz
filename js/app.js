/* Sicília Quiz: lógica de la app (profesorado y alumnado) sobre Firebase. */
/* ---------- grades (base 4) ---------- */
const GRADE_LABEL = {1:"NA",2:"AS",3:"AN",4:"AE"};
const GRADE_NAME = {1:"No assolit",2:"Assoliment satisfactori",3:"Assoliment notable",4:"Assoliment excel·lent"};
const DEFAULT_GROUPS = ["1r ESO A","1r ESO B","1r ESO C","2n ESO A","2n ESO B","2n ESO C","3r ESO A","3r ESO B","4t ESO A","4t ESO B"];
let settings = {bands:[50,70,90], entry:packCustom("pinas"), entrySrc:"own", groups:[...DEFAULT_GROUPS], lastGroup:"", org:{}}; // org: {grupo: [{id, name, quizzes:[quizId]}]} (temas de cada grupo)
function gradeOf(correct, total){
  const pct = total ? correct/total*100 : 0; const b = settings.bands;
  return pct >= b[2] ? 4 : pct >= b[1] ? 3 : pct >= b[0] ? 2 : 1;
}
function gradeHTML(g){ return `<span class="grade g${g}" title="${GRADE_NAME[g]}"><b>${g}</b><small>${GRADE_LABEL[g]}</small></span>`; }
function gradeAvgHTML(v){ const g=Math.round(v); return `<span class="grade g${Math.min(4,Math.max(1,g))}"><b>${v.toFixed(1).replace(".",",")}</b></span>`; }

/* ---------- question types ---------- */
// Old quizzes have no "type": they are 4-option questions.
const QTYPES = {
  quiz:{name:"4 opcions", icon:"🔷"},
  tf:{name:"Vertader o fals", icon:"✅"},
  multi:{name:"Diverses correctes", icon:"☑️"},
  match:{name:"Relacionar", icon:"🔗"},
  order:{name:"Ordenar", icon:"🔢"},
  type:{name:"Escriure la resposta", icon:"⌨️"},
  poll:{name:"Enquesta (sense nota)", icon:"📊"}
};
const LIMITS = {quiz:4, tf:2, multi:4, poll:4, match:5, order:6, type:5};
const qType = q => (q && QTYPES[q.type]) ? q.type : "quiz";
const isGraded = q => qType(q)!=="poll";
const gradedCount = qs => qs.filter(isGraded).length;
function normText(s){ return String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^a-z0-9 ]/g,"").replace(/\s+/g," ").trim(); }
function shuffled(n){ // a random order that is never the original one (when there is more than one item)
  const p=[...Array(n).keys()];
  for(let t=0;t<10;t++){ for(let i=n-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [p[i],p[j]]=[p[j],p[i]]; } if(n<2 || p.some((v,i)=>v!==i)) break; }
  return p;
}
function invert(perm){ const s=[]; perm.forEach((orig,k)=>{ s[orig]=k; }); return s; }
// Splits a quiz into what students may see (pub) and the answer keys (keys), shuffling matching and ordering items.
function buildPlay(quiz){
  const pub=[], keys=[];
  quiz.questions.forEach(q=>{ const t=qType(q), base={type:t, text:q.text, time:q.time||20, img:q.img||null};
    if(t==="match"){ const perm=shuffled(q.pairs.length); pub.push({...base, left:q.pairs.map(p=>({t:p.l||"", img:p.img||null})), right:perm.map(i=>q.pairs[i].r)}); keys.push({seq:invert(perm)}); }
    else if(t==="order"){ const perm=shuffled(q.items.length); pub.push({...base, items:perm.map(i=>q.items[i])}); keys.push({seq:invert(perm)}); }
    else if(t==="type"){ pub.push(base); keys.push({accept:q.accept}); }
    else if(t==="multi"){ pub.push({...base, answers:q.answers}); keys.push({mask:(q.corrects||[]).reduce((m,j)=>m|(1<<j),0)}); }
    else if(t==="poll"){ pub.push({...base, answers:q.answers}); keys.push({}); }
    else { pub.push({...base, answers:q.answers}); keys.push({correct:q.correct||0}); }
  });
  return {pub, keys};
}
function isRight(t, key, a){
  if(!a || a.timeout || !key || t==="poll") return false;
  if(t==="multi") return a.choice===key.mask;
  if(t==="match" || t==="order") return Array.isArray(a.val) && Array.isArray(key.seq) && a.val.length===key.seq.length && a.val.every((v,i)=>v===key.seq[i]);
  if(t==="type") return !!normText(a.text) && (key.accept||[]).some(x=>normText(x)===normText(a.text));
  return a.choice===key.correct;
}
// The right answer, as HTML, for the feedback screens
function rightHTML(q, key){
  const t=qType(q);
  if(t==="multi") return q.answers.filter((a,j)=>key.mask&(1<<j)).map(esc).join(" · ");
  if(t==="match") return q.left.map((L,i)=>`${esc(L.t||"Imatge "+(i+1))} → ${esc(q.right[key.seq[i]])}`).join("<br>");
  if(t==="order") return key.seq.map(k=>esc(q.items[k])).join(" → ");
  if(t==="type") return (key.accept||[]).map(esc).join(" / ");
  if(t==="poll") return "";
  return esc(q.answers[key.correct]);
}
const typePill = q => `<span class="qtype">${QTYPES[qType(q)].icon} ${QTYPES[qType(q)].name}</span>`;
const LETTERS = (t,j) => t==="tf" ? ["✔","✖"][j] : "ABCD"[j];

/* ---------- state & data ---------- */
let FB = null;              // Firebase helpers (from fb.js)
let quizzes = [];           // teacher's quizzes
let records = [];           // grouped results
const S = { qview:(()=>{ try{ return localStorage.getItem("qview")||"materia"; }catch(e){ return "materia"; } })(), view:"", draft:null, user:null, isTeacher:false, role:"alu", notasTab:"grupo", filt:{materia:"",tema:"",grupo:""}, importText:null, joinErr:"", bandsN:10, loading:true, prefill:"", game:null, ask:{tema:"",materia:"",curso:"",n:"10",lang:"català",extra:"",types:["quiz","tf","multi","match","order","type"]} };
const PROF_TABS = [["quizzes","Els meus quizzes"],["importar","Crear amb IA / importar"],["notas","Notes"],["repas","Repàs"],["grupos","Grups"],["entrada","Pantalla d’entrada"],["ajustes","Escala de notes"]];
const ALU_TABS = [["entrar","Entrar a la partida"],["misnotas","Les meves notes"]];
const ts = v => v && v.toDate ? v.toDate().toISOString() : (typeof v === "string" ? v : new Date().toISOString());

async function loadSettings(){
  const g = await FB.get("settings/grading"); if(g && Array.isArray(g.bands)) settings.bands = g.bands;
  const e = await FB.get("settings/entry"); if(e && (e.custom || e.own)){ settings.entry = normCustom(e.custom || e.own); settings.entrySrc = e.src || "own"; }
  const gr = await FB.get("settings/groups"); if(gr && Array.isArray(gr.list)){ settings.groups = gr.list; settings.lastGroup = gr.last || ""; settings.org = (gr.org && typeof gr.org==="object") ? gr.org : {}; }
}
async function saveSettings(){
  if(!S.isTeacher) return;
  await FB.set("settings/grading", {bands:settings.bands});
  await FB.set("settings/groups", {list:settings.groups, last:settings.lastGroup||"", org:settings.org||{}});
  const q = settings.entrySrc!=="own" ? quizzes.find(x=>x.id===settings.entrySrc) : null;
  // students can't read quizzes, so we store the resolved look of the entry screen here
  await FB.set("settings/entry", {src:settings.entrySrc, own:settings.entry, custom: q ? q.custom : null}); // no duplicate copy: keeps the document small enough for GIFs
}
async function loadTeacherData(){
  quizzes = (await FB.list("quizzes", ["owner","==",S.user.uid])).map(q=>({...q, custom:normCustom(q.custom)}));
  quizzes.sort((a,b)=>(a.title||"").localeCompare(b.title||""));
  const e = await FB.get("settings/entry"); if(e && e.own) settings.entry = normCustom(e.own);
  await loadRecords(["owner","==",S.user.uid]);
  try{ await loadSongs(); }catch(e){ console.warn("Canciones no disponibles (¿reglas sin actualizar?)", e); }
}
/* ---------- songs: stored in Firestore in pieces of ~900 KB (Firebase Storage needs a paid plan) ---------- */
const SONG_MAX = 10*1024*1024, CHUNK = 900000;
async function loadSongs(){ SONGS = (await FB.list("songs", ["owner","==",S.user.uid])).map(s=>({id:s.id, name:s.name, size:s.size, chunks:s.chunks})).sort((a,b)=>a.name.localeCompare(b.name)); }
async function uploadSong(file){
  if(file.size > SONG_MAX) throw new Error(`la cançó ocupa ${(file.size/1048576).toFixed(1).replace(".",",")} MB i el màxim són 10 MB. Prova-ho amb una versió mp3 o més curta.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ctx = Music.ensure(); let decoded = null;
  try{ decoded = await new Promise((res, rej)=>ctx.decodeAudioData(bytes.slice().buffer, res, rej)); }
  catch(e){ throw new Error("aquest arxiu no es pot reproduir. Fes servir un mp3 o m4a."); }
  const id = "s-"+uid(), n = Math.ceil(bytes.length/CHUNK), name = file.name.replace(/\.[^.]+$/, "").slice(0,60) | "Cançó";
  await FB.set("songs/"+id, {owner:S.user.uid, name, size:bytes.length, chunks:n, seconds:Math.round(decoded.duration), createdAt:FB.now()});
  for(let i=0;i<n;i++){ toast(`Pujant la cançó… ${i+1} de ${n}`); await FB.setBytes(`songs/${id}/chunks/${i}`, bytes.subarray(i*CHUNK, (i+1)*CHUNK)); }
  Music.buffers[id] = decoded;
  return {id, name, size:bytes.length, chunks:n};
}
async function deleteSong(id){
  const s = SONGS.find(x=>x.id===id); const n = s ? s.chunks : 12;
  await FB.batch([...Array(n).keys()].map(i=>({type:"delete", path:`songs/${id}/chunks/${i}`})));
  await FB.del("songs/"+id); SONGS = SONGS.filter(x=>x.id!==id); delete Music.buffers[id];
}
const MEDIA_MAX = 5*1024*1024, mediaLoading = {};
async function uploadMedia(file){
  if(file.size > MEDIA_MAX) throw new Error(`el GIF ocupa ${(file.size/1048576).toFixed(1).replace(".",",")} MB i el màxim són 5 MB. Prova-ho amb un de més petit.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const id = "m-"+uid(), n = Math.ceil(bytes.length/CHUNK);
  await FB.set("media/"+id, {owner:S.user.uid, type:"image/gif", size:bytes.length, chunks:n, createdAt:FB.now()});
  for(let i=0;i<n;i++){ if(n>1) toast(`Pujant el GIF… ${i+1} de ${n}`); await FB.setBytes(`media/${id}/chunks/${i}`, bytes.subarray(i*CHUNK, (i+1)*CHUNK)); }
  mediaURL[id] = URL.createObjectURL(new Blob([bytes], {type:"image/gif"}));
  return "media:"+id;
}
function loadMedia(id){
  if(mediaURL[id]) return Promise.resolve(mediaURL[id]);
  return mediaLoading[id] ||= (async()=>{
    const meta = await FB.get("media/"+id); if(!meta) return null;
    const parts = await Promise.all([...Array(meta.chunks).keys()].map(i=>FB.getBytes(`media/${id}/chunks/${i}`)));
    return mediaURL[id] = URL.createObjectURL(new Blob(parts, {type:meta.type||"image/gif"}));
  })().catch(e=>{ delete mediaLoading[id]; console.warn("No se pudo cargar la imagen", e); return null; });
}
function hydrateMedia(){ document.querySelectorAll("img[data-media]").forEach(img=>{ const id = img.dataset.media; if(img.src !== mediaURL[id]) loadMedia(id).then(u=>{ if(u && img.src !== u) img.src = u; }); }); }
let hydrateTimer = null;
new MutationObserver(()=>{ clearTimeout(hydrateTimer); hydrateTimer = setTimeout(()=>{ if(FB) hydrateMedia(); }, 30); }).observe(document.body, {childList:true, subtree:true});

Music.loader = async id => {
  if(!S.isTeacher) return null;
  const meta = SONGS.find(s=>s.id===id); if(!meta) return null;
  const parts = await Promise.all([...Array(meta.chunks).keys()].map(i=>FB.getBytes(`songs/${id}/chunks/${i}`)));
  const out = new Uint8Array(parts.reduce((a,p)=>a+p.length,0)); let o=0; parts.forEach(p=>{ out.set(p,o); o+=p.length; });
  return out.buffer;
};

async function loadRecords(cond){
  const rows = await FB.list("results", cond);
  const by = {};
  rows.forEach(r=>{ const k = r.gameCode + "|" + ts(r.date).slice(0,16);
    const rec = (by[k] ||= {id:k, gameCode:r.gameCode, date:ts(r.date), quizId:r.quizId, title:r.title, materia:r.materia, tema:r.tema, grupo:r.grupo||"Sense grup", total:r.total, exam:!!r.exam, results:[], ids:[]});
    rec.ids.push(r.id); rec.results.push({name:r.name, nick:r.nick, email:r.email, correct:r.correct, points:r.points, ok:r.ok, wrong:r.wrong, wrongTxt:r.wrongTxt}); });
  records = Object.values(by);
}
async function saveQuiz(q){
  const data = {...q, owner:S.user.uid}; delete data.id;
  const size = JSON.stringify(data).length;
  if(size > 950000) throw new Error("El quiz és massa gran (massa imatges). Treu alguna imatge o fes servir imatges més petites.");
  await FB.set("quizzes/"+q.id, data);
}
function save(){ saveSettings().catch(err=>toast("No s’ha pogut desar: "+err.message)); }
function genId(){ return "q-" + uid(); }

/* ---------- render ---------- */
function render(){
  const tabsEl = $("#tabs"), app = $("#app");
  if(S.loading){ tabsEl.innerHTML=""; app.innerHTML = `<div class="panel center muted" style="margin-top:30px">Carregant…</div>`; return; }
  if(!S.user){ tabsEl.innerHTML=""; app.innerHTML = viewLogin(); return; }
  $("#role-switch").hidden = !S.isTeacher;
  $("#role-prof").setAttribute("aria-pressed", S.role==="prof");
  $("#role-alu").setAttribute("aria-pressed", S.role==="alu");
  const tabs = S.role==="prof" ? PROF_TABS : ALU_TABS;
  const active = S.view==="editor" ? "quizzes" : S.view;
  tabsEl.innerHTML = tabs.map(([k,l])=>`<button data-action="tab" data-v="${k}" aria-current="${active===k}">${l}</button>`).join("")
    + `<span class="spacer"></span><button data-action="logout" class="btn ghost small" style="border-bottom:0">${esc(S.user.email)} · Sortir</button>`;
  const v = { grupos:viewGrupos, entrada:viewEntrada, quizzes:viewQuizzes, editor:viewEditor, importar:viewImport, notas:viewNotas, repas:viewRepas, ajustes:viewAjustes, entrar:viewEntrar, misnotas:viewMisNotas }[S.view] || (S.role==="prof"?viewQuizzes:viewEntrar);
  app.innerHTML = v();
  if(S.view==="importar") updateImportPreview();
  if(S.view==="entrar" && !G) focusIfMouse(S.pendingGame ? "#nick" : "#code");
}
// On computers (Chromebooks) put the cursor in the box straight away; on tablets this would pop up the keyboard, so skip it.
function focusIfMouse(sel){ if(!matchMedia("(pointer:fine)").matches) return; const el=$(sel); if(el && document.activeElement!==el){ el.focus({preventScroll:true}); try{ const n=el.value.length; el.setSelectionRange(n,n); }catch(e){} } }
function setRole(r){ S.role=r; S.view = r==="prof" ? "quizzes" : "entrar"; render(); }

const SAMPLE_QUIZZES = [
  {id:"q-frac", code:"482913", title:"Fraccions sense por", materia:"Matemàtiques", tema:"Fraccions", curso:"1r ESO",
   custom:{pack:"pinas"},
   questions:[
    {text:"Quant és 1/2 + 1/4?", answers:["2/6","3/4","1/6","2/4"], correct:1, time:20},
    {text:"Quina fracció és equivalent a 2/3?", answers:["4/6","3/2","2/6","4/9"], correct:0, time:20},
    {text:"Simplifica 12/18", answers:["6/8","3/4","2/3","4/5"], correct:2, time:20},
    {text:"Quina és més gran?", answers:["3/8","1/3","2/5","5/8"], correct:3, time:15},
    {text:"3/5 de 40 són…", answers:["24","15","8","20"], correct:0, time:20},
    {text:"Quant és 2/3 × 3/4?", answers:["5/7","6/7","1/2","8/9"], correct:2, time:25},
    {text:"Passa 0,75 a fracció irreductible", answers:["7/5","3/4","75/10","15/25"], correct:1, time:20},
    {text:"Quant és 5/6 − 1/3?", answers:["4/3","1/2","4/6","2/9"], correct:1, time:25}
   ]},
  {id:"q-cel", code:"275406", title:"La cèl·lula", materia:"Biologia i Geologia", tema:"La cèl·lula", curso:"1r ESO",
   custom:{pack:"lab"},
   questions:[
    {text:"Quin orgànul produeix l’energia de la cèl·lula?", answers:["Ribosoma","Mitocondri","Vacúol","Nucli"], correct:1, time:20},
    {text:"Què tenen les cèl·lules vegetals i no les animals?", answers:["Paret cel·lular","Membrana","Citoplasma","Ribosomes"], correct:0, time:20},
    {text:"Els bacteris són cèl·lules…", answers:["Eucariotes","Vegetals","Procariotes","Animals"], correct:2, time:15},
    {text:"On es troba l’ADN en una cèl·lula eucariota?", answers:["A la paret","Al vacúol","Al nucli","Al cloroplast"], correct:2, time:20},
    {text:"Quin orgànul fa la fotosíntesi?", answers:["Cloroplast","Lisosoma","Aparell de Golgi","Centriol"], correct:0, time:20},
    {text:"Qui va observar per primera vegada cèl·lules al suro?", answers:["Darwin","Mendel","Pasteur","Robert Hooke"], correct:3, time:20}
   ]},
  {id:"q-past", code:"913358", title:"Past simple: irregular verbs", materia:"Anglès", tema:"Past simple", curso:"2n ESO",
   custom:{pack:"espacio"},
   questions:[
    {text:"Past simple of “go”", answers:["goed","went","gone","going"], correct:1, time:15},
    {text:"Past simple of “buy”", answers:["bought","buyed","brought","buy"], correct:0, time:15},
    {text:"Yesterday I ___ a great film.", answers:["see","seen","saw","seed"], correct:2, time:20},
    {text:"She ___ to school by bus last week.", answers:["come","comes","came","coming"], correct:2, time:20},
    {text:"Past simple of “think”", answers:["thinked","thank","thought","taught"], correct:2, time:15}
   ]}
];


/* ---------- teacher: quiz list ---------- */
function quizCard(q){
  return `<article class="card"><div class="cov">${sceneHTML(q.custom)}${mascotHTML(q.custom,{size:"78px",anim:"none"})}<span class="cov-name">${esc(packName(q.custom))}</span></div>
    <div class="body"><div class="row" style="gap:6px"><span class="chip">${esc(q.materia||"Sense matèria")}</span></div>
      <h3>${esc(q.title)}</h3>
      ${placesOf(q.id).length?`<div class="row" style="gap:6px">${placesOf(q.id).map(([g,t])=>`<span class="place">📁 ${esc(g)} › ${esc(t)}</span>`).join("")}</div>`:""}
      <p class="meta">${esc(q.tema)} · ${q.questions.length} preguntes · ${musicLabel(q.custom)}</p></div>
    <div class="actions"><button class="btn primary small" data-action="host" data-id="${q.id}">Llançar partida</button>
      <button class="btn small" data-action="hostexam" data-id="${q.id}" title="Cada alumne té les preguntes i les respostes en un ordre diferent i avança al seu ritme">📝 Examen</button>
      <button class="btn small" data-action="edit" data-id="${q.id}">Editar</button>
      <button class="btn small ghost" data-action="dup" data-id="${q.id}">Duplicar</button></div>
  </article>`;
}
function viewQuizzes(){
  const mode = S.qview || "materia";
  const sec = (title, count, list, sub="") => `<div class="group-h"><h2>${title}</h2><span class="count">${count}</span></div>${sub}<div class="grid">${list.map(quizCard).join("")}</div>`;
  const n = k => `${k} ${k===1?"quiz":"quizzes"}`;
  let body = "";
  if(mode==="materia"){
    const by = {}; quizzes.forEach(q=>(by[(q.materia||"").trim()||"Sense matèria"] ||= []).push(q));
    const names = Object.keys(by).sort((a,b)=>a==="Sense matèria"?1:b==="Sense matèria"?-1:a.localeCompare(b));
    body = names.map(m=>{ const temas = {}; by[m].forEach(q=>(temas[(q.tema||"").trim()||"Sense tema"] ||= []).push(q));
      return `<div class="group-h"><h2>📚 ${esc(m)}</h2><span class="count">${n(by[m].length)}</span></div>`+
        Object.keys(temas).sort().map(t=>`<h3 class="sub-h">${esc(t)}</h3><div class="grid">${temas[t].map(quizCard).join("")}</div>`).join(""); }).join("");
  } else if(mode==="grupo"){
    const used = new Set();
    body = settings.groups.map(g=>{ const ts=(settings.org[g]||[]).map(t=>({name:t.name, list:t.quizzes.map(id=>quizzes.find(q=>q.id===id)).filter(Boolean)})).filter(t=>t.list.length);
      ts.forEach(t=>t.list.forEach(q=>used.add(q.id))); if(!ts.length) return "";
      return `<div class="group-h"><h2>👥 ${esc(g)}</h2><span class="count">${n(new Set(ts.flatMap(t=>t.list.map(q=>q.id))).size)}</span></div>`+
        ts.map(t=>`<h3 class="sub-h">📁 ${esc(t.name)}</h3><div class="grid">${t.list.map(quizCard).join("")}</div>`).join(""); }).join("");
    const rest = quizzes.filter(q=>!used.has(q.id));
    if(rest.length) body += sec("Sense grup", n(rest.length), rest, `<p class="hint" style="margin:-4px 0 10px">Obre’ls amb «Editar» i fes servir «Grups i temes d’aquest quiz», o fes-ho des de la pestanya Grups.</p>`);
  } else body = `<div class="grid">${quizzes.map(quizCard).join("")}</div>`;
  return `<div class="stack">
    <div class="row"><div><h1>Els meus quizzes</h1><p class="muted">Llança una partida perquè els teus alumnes hi entrin amb el codi, o edita les preguntes i l’ambientació.</p></div><div class="spacer"></div>
      <button class="btn" data-action="tab" data-v="importar">Crear amb IA / importar</button>
      <button class="btn primary" data-action="new">+ Nou quiz</button></div>
    ${quizzes.length?`<div class="row"><span class="label" style="margin:0">Ordenar</span><div class="seg">
      <button data-action="qview" data-v="materia" aria-pressed="${mode==="materia"}">Per matèria</button>
      <button data-action="qview" data-v="grupo" aria-pressed="${mode==="grupo"}">Per grup</button>
      <button data-action="qview" data-v="todos" aria-pressed="${mode==="todos"}">Tots</button></div></div>`
      :`<div class="panel stack center" style="align-items:center"><h3>Encara no tens quizzes</h3><p class="muted">Crea’n un de nou, importa’l des d’un text o comença amb tres d’exemple.</p><button class="btn" data-action="seed">Afegir 3 quizzes d’exemple</button></div>`}
    ${body}</div>`;
}

/* ---------- teacher: editor ---------- */
function newQuestion(type="quiz"){ return fillQ({type, text:"", answers:["","","",""], correct:0, time:20, img:null}); }
// Makes sure a question being edited has every box its type needs (keeps what was already written)
function fillQ(d){
  const t = d.type = qType(d);
  d.answers = [...(d.answers||[])]; d.corrects = [...(d.corrects||[])]; d.pairs = (d.pairs||[]).map(p=>({l:p.l||"", r:p.r||"", img:p.img||null}));
  d.items = [...(d.items||[])]; d.accept = [...(d.accept||[])]; if(typeof d.correct!=="number") d.correct = 0;
  const isTF = a => a.length>=2 && TF_WORDS.true.includes(normText(a[0])) && TF_WORDS.false.includes(normText(a[1]));
  if(t==="tf"){ if(!isTF(d.answers)) d.answers = ["Vertader","Fals"]; d.answers = d.answers.slice(0,2); if(d.correct>1) d.correct = 0; }
  else { if(isTF(d.answers) && d.answers.filter(Boolean).length===2) d.answers = ["",""]; while(d.answers.length<4) d.answers.push(""); }
  if(t==="match") while(d.pairs.length<3) d.pairs.push({l:"", r:"", img:null});
  if(t==="order") while(d.items.length<4) d.items.push("");
  if(t==="type" && !d.accept.length) d.accept.push("");
  return d;
}
const TF_WORDS = {true:["verdadero","vertader","cert","true","v","si","verdad"], false:["falso","fals","false","f","no","mentira"]};
function editorBody(q, i){
  const t = qType(q);
  if(t==="match") return `<p class="hint">Escriu cada concepte amb la seva parella (en el mateix ordre: el joc els desordena). A l’esquerra pots posar una imatge en lloc de text, o totes dues coses.</p>
    <div class="stack" style="gap:8px">${q.pairs.map((p,k)=>`<div class="pair-in">
      ${p.img?`<span class="pimg">${imgTag(p.img,'alt=""')}<button class="btn small ghost danger" data-action="pimgdel" data-i="${i}" data-k="${k}" aria-label="Treure la imatge">✕</button></span>`:`<label class="btn small" title="Posar una imatge">🖼️<input type="file" accept="image/*" hidden data-upload="pimg" data-i="${i}" data-k="${k}"></label>`}
      <input class="inp" type="text" value="${esc(p.l)}" data-bind="questions.${i}.pairs.${k}.l" placeholder="${p.img?"Text (opcional)":"Concepte"}">
      <span class="eq">=</span>
      <input class="inp" type="text" value="${esc(p.r)}" data-bind="questions.${i}.pairs.${k}.r" placeholder="La seva parella">
      <button class="btn small ghost danger" data-action="pairdel" data-i="${i}" data-k="${k}" ${q.pairs.length<=2?"disabled":""} aria-label="Treure la parella">✕</button></div>`).join("")}</div>
    ${q.pairs.length<LIMITS.match?`<button class="btn small" data-action="pairadd" data-i="${i}" style="align-self:flex-start">+ Afegir parella</button>`:""}`;
  if(t==="order") return `<p class="hint">Escriu els elements <b>en l’ordre correcte</b>. Al joc apareixeran desordenats.</p>
    <div class="stack" style="gap:8px">${q.items.map((it,k)=>`<div class="pair-in"><span class="qnum" style="width:26px;height:26px;font-size:.85rem">${k+1}</span>
      <input class="inp" type="text" value="${esc(it)}" data-bind="questions.${i}.items.${k}" placeholder="${k<2?"Element":"Opcional"}">
      <button class="btn small ghost" data-action="itemup" data-i="${i}" data-k="${k}" ${k===0?"disabled":""} aria-label="Pujar">↑</button>
      <button class="btn small ghost" data-action="itemdown" data-i="${i}" data-k="${k}" ${k===q.items.length-1?"disabled":""} aria-label="Baixar">↓</button>
      <button class="btn small ghost danger" data-action="itemdel" data-i="${i}" data-k="${k}" ${q.items.length<=2?"disabled":""} aria-label="Treure">✕</button></div>`).join("")}</div>
    ${q.items.length<LIMITS.order?`<button class="btn small" data-action="itemadd" data-i="${i}" style="align-self:flex-start">+ Afegir element</button>`:""}`;
  if(t==="type") return `<p class="hint">Respostes que es donen per bones. No importen les majúscules, els accents ni els signes de puntuació.</p>
    <div class="stack" style="gap:8px">${q.accept.map((a,k)=>`<div class="pair-in"><span class="okmsg">✓</span>
      <input class="inp" type="text" value="${esc(a)}" data-bind="questions.${i}.accept.${k}" placeholder="${k?"Una altra forma vàlida (opcional)":"Resposta correcta"}">
      <button class="btn small ghost danger" data-action="accdel" data-i="${i}" data-k="${k}" ${q.accept.length<=1?"disabled":""} aria-label="Treure">✕</button></div>`).join("")}</div>
    ${q.accept.length<LIMITS.type?`<button class="btn small" data-action="accadd" data-i="${i}" style="align-self:flex-start">+ Una altra forma vàlida</button>`:""}`;
  const mark = j => t==="poll" ? "" : t==="multi"
    ? `<label><input type="checkbox" ${q.corrects.includes(j)?"checked":""} data-action="mcorrect" data-i="${i}" data-j="${j}">Correcta</label>`
    : `<label><input type="radio" name="c${i}" ${q.correct===j?"checked":""} data-action="correct" data-i="${i}" data-j="${j}">Correcta</label>`;
  const ok = j => t==="multi" ? q.corrects.includes(j) : t!=="poll" && q.correct===j;
  return `${t==="multi"?`<p class="hint">Marca totes les respostes correctes. Només compta com a encert si l’alumne les marca totes i cap d’incorrecta.</p>`:t==="poll"?`<p class="hint">Enquesta d’opinió: no hi ha resposta correcta i no compta per a la nota.</p>`:""}
    <div class="ans-grid">${q.answers.map((a,j)=>`
    <div class="ans-in ${ok(j)?"ok":""}"><span class="let">${LETTERS(t,j)}</span>
      <input type="text" value="${esc(a)}" data-bind="questions.${i}.answers.${j}" placeholder="${j<2?"Resposta":"Opcional"}">
      ${mark(j)}</div>`).join("")}</div>`;
}
function viewEditor(){
  const d = S.draft;
  const qs = d.questions.map((q,i)=>`
    <div class="qcard">
      <div class="qhead"><span class="qnum">${i+1}</span>
        <select class="inp" style="width:auto" data-qtype="${i}" aria-label="Tipus de pregunta">${Object.entries(QTYPES).filter(([k])=>k!=="poll"||qType(q)==="poll").map(([k,v])=>`<option value="${k}" ${qType(q)===k?"selected":""}>${v.icon} ${v.name}</option>`).join("")}</select>
        <select class="inp" style="width:auto" data-bind="questions.${i}.time" data-num="1" aria-label="Temps">${[10,15,20,25,30,45,60,90,120].map(t=>`<option value="${t}" ${q.time==t?"selected":""}>${t} s</option>`).join("")}</select>
        <label class="btn small">Imatge<input type="file" accept="image/*" hidden data-upload="qimg" data-i="${i}"></label>
        <span class="spacer"></span>
        <button class="btn small ghost" data-action="qup" data-i="${i}" ${i===0?"disabled":""} aria-label="Pujar">↑</button>
        <button class="btn small ghost" data-action="qdown" data-i="${i}" ${i===d.questions.length-1?"disabled":""} aria-label="Baixar">↓</button>
        <button class="btn small ghost danger" data-action="qdel" data-i="${i}">Eliminar</button></div>
      <textarea class="inp" rows="2" data-bind="questions.${i}.text" placeholder="Escriu la pregunta" style="border:1px solid var(--line);border-radius:9px;padding:9px 11px;background:var(--surface)">${esc(q.text)}</textarea>
      ${q.img?`<div class="row">${imgTag(q.img, 'class="thumb" alt=""')}<button class="btn small ghost danger" data-action="qimgdel" data-i="${i}">Treure la imatge</button></div>`:""}
      ${editorBody(q, i)}
    </div>`).join("");
    return `<div class="stack">
    <div class="row"><button class="btn ghost" data-action="cancel">← Tornar</button><div class="spacer"></div>
      ${d._isNew?"":`<button class="btn ghost danger" data-action="delquiz">Eliminar quiz</button>`}
      <button class="btn" data-action="previewgame">Provar com a alumne</button>
      <button class="btn primary" data-action="savequiz">Desar</button></div>
    <div class="cols">
      <div class="stack">
        <div class="panel stack">
          <div class="field"><span class="label">Títol</span><input data-bind="title" value="${esc(d.title)}" placeholder="Ex.: Repàs de fraccions"></div>
          <div class="f2">
            <div class="field"><span class="label">Matèria</span><input data-bind="materia" value="${esc(d.materia)}" list="dl-materias"></div>
            <div class="field"><span class="label">Tema</span><input data-bind="tema" value="${esc(d.tema)}"></div>
          </div>
          <datalist id="dl-materias">${[...new Set(quizzes.map(q=>q.materia))].map(m=>`<option value="${esc(m)}">`).join("")}</datalist>
          <datalist id="dl-cursos"><option value="1r ESO"><option value="2n ESO"><option value="3r ESO"><option value="4t ESO"></datalist>
        </div>
        ${classifyHTML(d)}
        ${qs}
        <div class="panel stack" style="gap:8px"><span class="label">Afegir pregunta</span>
          <div class="row" style="gap:6px">${ADD_TYPES.map(t=>`<button class="btn small" data-action="qadd" data-v="${t}">+ ${QTYPES[t].icon} ${QTYPES[t].name}</button>`).join("")}</div>
          <p class="hint">Pots barrejar tipus en el mateix quiz. També pots canviar el tipus de qualsevol pregunta amb el seu desplegable.</p></div>
      </div>
      <aside class="panel stack">
        <h3>Ambientació d’aquesta partida</h3>
        <div class="amb-prev t-${d.custom.palette}" id="amb-prev">${ambPreviewInner(d.custom)}</div>
        ${ambEditorHTML(d.custom, "quiz")}
      </aside>
    </div></div>`;
}
// Panel del editor: en qué grupos y temas está este quiz
function classifyHTML(d){
  const places = []; settings.groups.forEach(g=>(settings.org[g]||[]).forEach(t=>{ if(t.quizzes.includes(d.id)) places.push({g, t}); }));
  if(!settings.groups.includes(S.clsG)) S.clsG = settings.groups[0] || "";
  const temas = S.clsG ? (settings.org[S.clsG]||[]) : [];
  if(S.clsT!=="new" && !temas.some(t=>t.id===S.clsT)) S.clsT = temas[0]?.id || "new";
  return `<div class="panel stack" style="gap:10px"><span class="label">Grups i temes d’aquest quiz</span>
    ${places.length?`<div class="row" style="gap:6px">${places.map(({g,t})=>`<span class="place">📁 ${esc(g)} › ${esc(t.name)}
      <button class="pl-x" data-action="untema" data-id="${d.id}" data-v="${esc(g)}" data-t="${t.id}" aria-label="Treure de ${esc(g)} › ${esc(t.name)}">✕</button></span>`).join("")}</div>`
      : `<p class="hint" style="margin:0">Aquest quiz encara no és a cap grup. Tria el grup i el tema i prem «Afegir».</p>`}
    ${settings.groups.length?`<div class="row" style="gap:8px">
      <select class="inp" style="width:auto" data-clsg aria-label="Grup">${settings.groups.map(g=>`<option ${g===S.clsG?"selected":""}>${esc(g)}</option>`).join("")}</select>
      <select class="inp" style="width:auto" data-clst aria-label="Tema">${temas.map(t=>`<option value="${t.id}" ${t.id===S.clsT?"selected":""}>📁 ${esc(t.name)}</option>`).join("")}<option value="new" ${S.clsT==="new"?"selected":""}>➕ Tema nou…</option></select>
      ${S.clsT==="new"?`<input id="clsnewtema" class="inp" style="flex:1;min-width:150px" maxlength="40" placeholder="Nom del tema nou" value="${esc(d.tema||"")}">`:""}
      <button class="btn primary small" data-action="clsadd">Afegir</button></div>`
      : `<p class="hint">Primer crea un grup a la pestanya Grups.</p>`}</div>`;
}
function setPath(obj, path, val){ const p = path.split("."); let o = obj; for(let i=0;i<p.length-1;i++) o = o[p[i]]; o[p[p.length-1]] = val; }
function readImage(file, maxW, cb){
  const fr = new FileReader();
  fr.onload = () => { const img = new Image(); img.onload = () => {
      const sc = Math.min(1, maxW/img.width); const c = document.createElement("canvas"); c.width = Math.round(img.width*sc); c.height = Math.round(img.height*sc);
      c.getContext("2d").drawImage(img,0,0,c.width,c.height); cb(c.toDataURL(maxW===500?"image/png":"image/jpeg", .82)); };
    img.src = fr.result; };
  fr.readAsDataURL(file);
}
// Turns an edited question into what is saved (only the fields its type uses, without empty boxes)
function cleanQ(x){
  const t = qType(x), base = {type:t, text:(x.text||"").trim(), time:x.time||20, img:x.img||null};
  if(t==="match") return {...base, pairs:(x.pairs||[]).map(p=>({l:(p.l||"").trim(), r:(p.r||"").trim(), img:p.img||null})).filter(p=>(p.l||p.img) && p.r)};
  if(t==="order") return {...base, items:(x.items||[]).map(s=>String(s).trim()).filter(Boolean)};
  if(t==="type") return {...base, accept:(x.accept||[]).map(s=>String(s).trim()).filter(Boolean)};
  const kept = (x.answers||[]).map((a,j)=>[String(a||"").trim(), j]).filter(p=>p[0]);
  const answers = kept.map(p=>p[0]);
  if(t==="multi") return {...base, answers, corrects:kept.map((p,k)=>(x.corrects||[]).includes(p[1])?k:-1).filter(k=>k>=0)};
  if(t==="poll") return {...base, answers};
  return {...base, answers, correct:Math.max(0, kept.findIndex(p=>p[1]===x.correct))};
}
function cleanDraft(d){
  const q = JSON.parse(JSON.stringify(d)); delete q._isNew;
  q.questions = q.questions.map(cleanQ).filter(x=>!checkQ(x));
  return q;
}
// Problem with a cleaned question, or null if it can be played
function checkQ(q){
  const t = qType(q);
  if(!q.text) return "no té enunciat";
  if(t==="match") return q.pairs.length<2 ? "necessita almenys dues parelles completes" : null;
  if(t==="order") return q.items.length<2 ? "necessita almenys dos elements per ordenar" : null;
  if(t==="type") return q.accept.length<1 ? "necessita almenys una resposta correcta" : null;
  if(q.answers.length<2) return "necessita almenys dues respostes";
  if(t==="multi" && !q.corrects.length) return "necessita almenys una resposta correcta marcada (que no sigui buida)";
  return null;
}
function validateDraft(d){
  if(!d.title.trim()) return "Posa un títol al quiz.";
  if(!d.questions.length) return "Afegeix almenys una pregunta.";
  for(let i=0;i<d.questions.length;i++){ const x=d.questions[i], t=qType(x);
    if(t==="match"){ const half = (x.pairs||[]).findIndex(p=>((p.l||"").trim()||p.img) ? !(p.r||"").trim() : !!(p.r||"").trim()); if(half>=0) return `A la pregunta ${i+1}, la parella ${half+1} està a mitges.`; }
    if((t==="quiz"||t==="tf") && !String(x.answers[x.correct]||"").trim()) return `Marca una resposta correcta que no sigui buida a la pregunta ${i+1}.`;
    const err = checkQ(cleanQ(x)); if(err) return `La pregunta ${i+1} ${err}.`; }
  return null;
}

/* ---------- teacher: import / AI ---------- */
const IMPORT_EXAMPLE = `Títol: El sistema solar
Matèria: Ciències
Tema: L’univers
Curs: 1r ESO
Temps: 20

1. Quin és el planeta més gran del sistema solar?
- Saturn
* Júpiter
- Neptú
- La Terra

2. El Sol és una estrella.
* Vertader
- Fals

3. Quins són planetes rocosos?
* Mercuri
* Mart
- Júpiter
- Urà

4. Relaciona cada planeta amb la seva descripció
Tipus: relacionar
- Mart = El planeta vermell
- Saturn = Té grans anells
- Venus = El més calent

5. Ordena els planetes del més proper al més llunyà del Sol
Tipus: ordenar
- Mercuri
- Venus
- Terra
- Mart

6. Com es diu el satèl·lit de la Terra?
Tipus: escriure
Temps: 30
* Lluna
* La Lluna`;
const ASK_TYPES = ["quiz","tf","multi","match","order","type"];
const ADD_TYPES = ASK_TYPES;
function readAsk(){ ["tema","materia","curso","n","lang","extra"].forEach(k=>{ const el=$("#ask-"+k); if(el) S.ask[k]=el.value.trim(); }); return S.ask; }
const FORMAT_OF = {
  quiz:`Pregunta de 4 opcions
* resposta correcta
- resposta incorrecta
- resposta incorrecta
- resposta incorrecta`,
  tf:`Afirmació de vertader o fals
* Vertader
- Fals`,
  multi:`Pregunta amb diverses respostes correctes
* resposta correcta
* resposta correcta
- resposta incorrecta
- resposta incorrecta`,
  match:`Relaciona cada concepte amb la seva parella
Tipus: relacionar
- concepte = la seva parella
- concepte = la seva parella
- concepte = la seva parella`,
  order:`Ordena del primer a l’últim
Tipus: ordenar
- primer element
- segon element
- tercer element
- quart element`,
  type:`Pregunta de resposta curta
Tipus: escriure
* resposta
* una altra forma vàlida d’escriure-la`
};
const RULE_OF = {
  quiz:"4 opcions: entre 2 i 4 respostes, només una de correcta marcada amb *, les incorrectes amb -. Canvia de lloc la correcta.",
  tf:"Vertader o fals: exactament les dues línies Vertader i Fals (en l’idioma del quiz), amb * a la correcta.",
  multi:"Diverses correctes: 4 respostes, dues o tres marcades amb *.",
  match:"Relacionar: de 3 a 5 parelles, una per línia, amb el signe = entre el concepte i la seva parella, escrites en l’ordre correcte (l’app les desordena).",
  order:"Ordenar: de 3 a 6 elements escrits en l’ordre correcte (l’app els desordena).",
  type:"Escriure la resposta: respostes d’una o dues paraules; afegeix amb * altres formes vàlides d’escriure-la (sense article, amb sinònim…)."
};
function askPrompt(a){
  const lang = a.lang||"català";
  const types = ASK_TYPES.filter(t=>(a.types||ASK_TYPES).includes(t)); if(!types.length) types.push("quiz");
  const mix = types.length>1;
  return `Prepara’m un qüestionari tipus Kahoot de ${a.n||10} preguntes en ${lang} sobre: ${a.tema||(a.doc?"el material que t’enganxo al final":"[TEMA]")}.` +
    (a.materia?` Matèria: ${a.materia}.`:"") + (a.curso?` Alumnes de ${a.curso}.`:"") +
    (mix?` Barreja aquests tipus de pregunta: ${types.map(t=>QTYPES[t].name.toLowerCase()).join(", ")}.`:"") +
    (a.extra?`\nTingues en compte això (si hi ha enllaços, basa’t en la seva teoria):\n${a.extra}`:"") +
    `\n\nCrea’m un fitxer de text descarregable (quiz.txt) que contingui NOMÉS el quiz en aquest format, sense res més:
Títol: ...
Matèria: ...
Tema: ...
Curs: ...
Temps: 25

${types.map((t,i)=>`${i+1}. ${FORMAT_OF[t]}`).join("\n\n")}

Normes: ${types.map(t=>RULE_OF[t]).join(" ")} Respostes curtes (màxim 75 caràcters). Si una pregunta necessita més temps, posa a sota de la pregunta una línia «Temps: 30». Mantén tal qual les paraules Títol, Matèria, Tema, Curs, Temps i Tipus (i relacionar, ordenar, escriure) encara que el quiz sigui en un altre idioma.` +
    (a.doc?`\n\nFes totes les preguntes a partir d’aquest material (${a.doc.name}):\n"""\n${a.doc.text}\n"""`:"");
}
function typeFromWord(w){
  w = normText(w);
  if(/relacion|empare|unir|uneix|match|parell|pareja|conecta|connecta/.test(w)) return "match";
  if(/orden|ordre|order|secuencia|sequencia/.test(w)) return "order";
  if(/escri|corta|curta|short|write|teclea|abierta|oberta/.test(w)) return "type";
  if(/verdad|vertader|true|fals|cert/.test(w)) return "tf";
  if(/varias|varies|diverses|multi|seleccion|seleccio/.test(w)) return "multi";
  if(/opcion|opcio|option|quiz|test|normal|una/.test(w)) return "quiz";
  return null;
}
// Decides the type of an imported question from its lines (unless "Tipo:" said it) and builds it
function finishImported(cur, warn){
  const L = cur.lines, nOk = L.filter(x=>x.ok).length, label = `“${cur.text}”`;
  let t = cur.tipo;
  if(!t){
    if(L.length>=2 && !nOk && L.every(x=>x.text.includes("="))) t = "match";
    else if(L.length===1 && nOk===1) t = "type";
    else if(L.length===2 && TF_WORDS.true.includes(normText(L[0].text)) && TF_WORDS.false.includes(normText(L[1].text))) t = "tf";
    else if(L.length===2 && TF_WORDS.false.includes(normText(L[0].text)) && TF_WORDS.true.includes(normText(L[1].text))){ L.reverse(); t = "tf"; }
    else if(nOk>=2) t = "multi";
    else t = "quiz";
  }
  const q = {type:t, text:cur.text, time:cur.time, img:null};
  const cut = (list, what) => { if(list.length>LIMITS[t]){ warn.push(`${label} té més de ${LIMITS[t]} ${what}; només es fan servir les ${LIMITS[t]} primeres línies.`); return list.slice(0,LIMITS[t]); } return list; };
  if(t==="match"){
    q.pairs = cut(L.filter(x=>x.text.includes("=")).map(x=>{ const i=x.text.indexOf("="); return {l:x.text.slice(0,i).trim(), r:x.text.slice(i+1).trim(), img:null}; }).filter(p=>p.l&&p.r), "parelles");
    if(q.pairs.length<2){ warn.push(`${label} necessita almenys dues parelles «concepte = parella» i s’ha ignorat.`); return null; }
  } else if(t==="order"){
    q.items = cut(L.map(x=>x.text), "elements");
    if(q.items.length<2){ warn.push(`${label} necessita almenys dos elements per ordenar i s’ha ignorat.`); return null; }
  } else if(t==="type"){
    q.accept = cut(L.map(x=>x.text), "respostes vàlides");
    if(!q.accept.length){ warn.push(`${label} no té cap resposta vàlida i s’ha ignorat.`); return null; }
  } else {
    if(t==="tf" && L.length!==2){ warn.push(`${label} és de vertader o fals però no té just dues respostes; es tracta com una pregunta d’opcions.`); q.type = t = "quiz"; }
    const lines = cut(L, "respostes");
    q.answers = lines.map(x=>x.text);
    if(q.answers.length<2){ warn.push(`${label} no té respostes i s’ha ignorat.`); return null; }
    if(t==="multi"){ q.corrects = lines.map((x,j)=>x.ok?j:-1).filter(j=>j>=0); if(!q.corrects.length){ warn.push(`${label} no té cap resposta marcada amb *; es pren la primera.`); q.corrects=[0]; } }
    else if(t!=="poll"){ q.correct = lines.findIndex(x=>x.ok); if(q.correct<0){ warn.push(`${label} no té cap resposta correcta marcada amb *; es pren la primera.`); q.correct=0; } if(nOk>1 && t==="quiz") warn.push(`${label} en té diverses marcades amb *; només compta la primera (posa «Tipus: diverses» si n’hi ha diverses de correctes).`); }
  }
  return q;
}
/* ---------- reading an uploaded file (text, Word, LibreOffice or PDF) as plain text ---------- */
const LIB_URL = {
  jszip:"https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js",
  pdf:"https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.min.mjs",
  pdfWorker:"https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.worker.min.mjs"
};
const libCache = {};
function userErr(msg){ const e = new Error(msg); e.user = true; return e; }
function loadScript(url){ return libCache[url] || (libCache[url] = new Promise((ok, ko)=>{ const s=document.createElement("script"); s.src=url; s.onload=ok; s.onerror=()=>{ delete libCache[url]; ko(userErr("No s’ha pogut carregar el lector de fitxers. Revisa la connexió.")); }; document.head.appendChild(s); })); }
const FILE_ACCEPT = ".txt,.md,.text,.docx,.odt,.pdf,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text";
async function fileText(file){
  const ext = (file.name.match(/\.([a-z0-9]+)$/i)||["",""])[1].toLowerCase();
  if(ext==="docx" || ext==="odt"){
    await loadScript(LIB_URL.jszip);
    const zip = await JSZip.loadAsync(file);
    return ext==="docx" ? docxText(zip) : odtText(zip);
  }
  if(ext==="pdf" || file.type==="application/pdf") return pdfText(file);
  if(ext==="doc") throw userErr("Els fitxers .doc antics no es poden llegir. Al Word, desa’l com a .docx o PDF i torna-ho a provar.");
  if(ext==="pages") throw userErr("Els fitxers de Pages no es poden llegir. A Pages, exporta’l com a Word o PDF i torna-ho a provar.");
  const buf = await file.arrayBuffer();
  let txt = new TextDecoder("utf-8").decode(buf);
  if(txt.includes("�")) txt = new TextDecoder("windows-1252").decode(buf);  // old Windows text files
  return txt.replace(/^﻿/, "");
}
// Word: one line per paragraph; list items get "- " (bullets) or "1. " (numbers) because Word hides those marks
async function docxText(zip){
  const main = zip.file("word/document.xml"); if(!main) throw userErr("Aquest fitxer de Word no es pot llegir.");
  const xml = new DOMParser().parseFromString(await main.async("string"), "application/xml");
  const bullets = new Set();
  const numF = zip.file("word/numbering.xml");
  if(numF){
    const nx = new DOMParser().parseFromString(await numF.async("string"), "application/xml");
    const absBullet = {};
    for(const a of nx.getElementsByTagName("w:abstractNum")){ const f = a.getElementsByTagName("w:numFmt")[0]; absBullet[a.getAttribute("w:abstractNumId")] = !!f && f.getAttribute("w:val")==="bullet"; }
    for(const n of nx.getElementsByTagName("w:num")){ const a = n.getElementsByTagName("w:abstractNumId")[0]; if(a && absBullet[a.getAttribute("w:val")]) bullets.add(n.getAttribute("w:numId")); }
  }
  const styleNum = {};  // list styles ("Llista amb pics"...) carry their numbering in styles.xml
  const stF = zip.file("word/styles.xml");
  if(stF){
    const sx = new DOMParser().parseFromString(await stF.async("string"), "application/xml");
    for(const st of sx.getElementsByTagName("w:style")){ const n = st.getElementsByTagName("w:numId")[0]; if(n) styleNum[st.getAttribute("w:styleId")] = n.getAttribute("w:val"); }
  }
  const counters = {}, out = [];
  for(const p of xml.getElementsByTagName("w:p")){
    let t = "";
    for(const el of p.getElementsByTagName("*")){ const n = el.tagName; if(n==="w:t") t += el.textContent; else if(n==="w:tab") t += " "; else if(n==="w:br" || n==="w:cr") t += "\n"; }
    const num = p.getElementsByTagName("w:numId")[0], ps = p.getElementsByTagName("w:pStyle")[0];
    const id = num ? num.getAttribute("w:val") : ps && styleNum[ps.getAttribute("w:val")];
    if(id && id!=="0" && t.trim() && !/^\s*([*\-+✓✔•]|\d+[\.\)])/.test(t)){
      if(bullets.has(id)) t = "- " + t; else { counters[id] = (counters[id]||0) + 1; t = counters[id] + ". " + t; }
    }
    out.push(t);
  }
  return out.join("\n");
}
async function odtText(zip){
  const main = zip.file("content.xml"); if(!main) throw userErr("Aquest fitxer no es pot llegir.");
  const xml = new DOMParser().parseFromString(await main.async("string"), "application/xml");
  const walk = el => { let t = ""; for(const c of el.childNodes){ if(c.nodeType===3) t += c.nodeValue; else if(c.nodeType===1){ const n = c.tagName; if(n==="text:tab") t += " "; else if(n==="text:line-break") t += "\n"; else if(n==="text:s") t += " ".repeat(+c.getAttribute("text:c")||1); else t += walk(c); } } return t; };
  return [...xml.getElementsByTagName("*")].filter(e=>e.tagName==="text:p" || e.tagName==="text:h").map(walk).join("\n");
}
async function pdfText(file){
  let pdfjs;
  try{ pdfjs = await import(LIB_URL.pdf); }catch(e){ throw userErr("No s’ha pogut carregar el lector de PDF. Revisa la connexió."); }
  pdfjs.GlobalWorkerOptions.workerSrc = LIB_URL.pdfWorker;
  const doc = await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const pages = [];
  for(let i=1;i<=doc.numPages;i++){
    const c = await (await doc.getPage(i)).getTextContent();
    let t = "", lastY = null;
    for(const it of c.items){ const y = it.transform ? Math.round(it.transform[5]) : null;
      if(lastY!==null && y!==null && Math.abs(y-lastY)>2 && !t.endsWith("\n")) t += "\n";
      t += it.str; if(it.hasEOL) t += "\n"; if(y!==null) lastY = y; }
    pages.push(t);
  }
  const txt = pages.join("\n");
  if(!txt.replace(/\s/g,"")) throw userErr("Aquest PDF no té text (sembla una foto o un escaneig). Adjunta’l directament a Claude amb el clip 📎.");
  return txt;
}
function readUpload(input, cb){
  const f = input.files && input.files[0]; input.value = ""; if(!f) return;
  toast("Llegint «"+f.name+"»…");
  fileText(f).then(t=>cb(t.replace(/\r\n?/g,"\n").replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n").trim(), f)).catch(e=>toast(e && e.user ? e.message : "No s’ha pogut llegir el fitxer. Prova de desar-lo com a PDF o .txt."));
}

function parseImport(txt){
  txt = (txt||"").trim(); if(!txt) return {error:"Enganxa aquí el text del quiz."};
  if(txt.startsWith("{")){ try{ const j = JSON.parse(txt); return {warn:[], quiz:{title:j.title||j.titulo||"", materia:j.materia||"", tema:j.tema||"", curso:j.curso||"", questions:(j.questions||j.preguntas||[]).map(q=>cleanQ({...q, text:q.text||q.pregunta||"", answers:q.answers||q.respuestas||[], correct:q.correct??q.correcta??0, time:q.time||20})).filter(q=>!checkQ(q))}}; }catch(e){ return {error:"El JSON no és vàlid: "+e.message}; } }
  const quiz = {title:"", materia:"", tema:"", curso:"", questions:[]}; let defTime = 20, cur = null; const warn = [], raw = [];
  for(const rawLine of txt.split(/\r?\n/)){
    const line = rawLine.trim(); if(!line || /^```/.test(line)) continue;
    let m;
    if((m = line.match(/^(t[ií]tulo|t[ií]tol|title|materia|mat[eè]ria|subject|tema|topic|curso|curs|tiempo|temps|time|tipo|tipus|type)\s*:\s*(.+)$/i))){
      const k0 = normText(m[1]); const k = ({titol:"titulo", title:"titulo", curs:"curso", temps:"tiempo", time:"tiempo", subject:"materia", topic:"tema", tipus:"tipo", type:"tipo"})[k0] || k0; const v = m[2].trim();
      if(k==="titulo") quiz.title = v;
      else if(k==="tiempo"){ const n=parseInt(v); if(cur) cur.time = n||cur.time; else defTime = n||20; }
      else if(k==="tipo"){ const t = typeFromWord(v); if(!t) warn.push(`No conec el tipus «${v}»; es dedueix per les respostes.`); else if(cur) cur.tipo = t; }
      else quiz[k] = v;
      continue;
    }
    if(cur && (m = line.match(/^([*\-+✓✔•]|[a-fA-F][\)\.])\s*(\*)?\s*(.+)$/))){
      let text = m[3].trim(); let ok = m[1]==="*" || m[1]==="+" || m[1]==="✓" || m[1]==="✔" || !!m[2];
      if(/\((correcta|correct|correcte)\)\s*$/i.test(text)){ ok = true; text = text.replace(/\((correcta|correct|correcte)\)\s*$/i,"").trim(); }
      if(/\*$/.test(text)){ ok = true; text = text.replace(/\*$/,"").trim(); }
      cur.lines.push({text, ok}); continue;
    }
    if(cur && cur.tipo==="match" && line.includes("=") && !/^\d+[\.\)]/.test(line)){ cur.lines.push({text:line, ok:false}); continue; }
    m = line.match(/^(?:\d+[\.\)]|\?|P\d*[:\.])\s*(.+)$/i);
    cur = {text:(m?m[1]:line).trim(), lines:[], tipo:null, time:defTime}; raw.push(cur);
  }
  quiz.questions = raw.map(c=>finishImported(c, warn)).filter(Boolean);
  if(!quiz.questions.length) return {error:"No he trobat preguntes. Revisa el format de l’exemple."};
  return {quiz, warn};
}
function viewImport(){
  if(S.importText===null) S.importText = IMPORT_EXAMPLE;
  return `<div class="stack">
    <div><h1>Crear amb IA o importar</h1><p class="muted">Enganxa aquí un quiz en text, o puja’l en un fitxer, i es converteix en un quiz editable amb un clic.</p></div>
    <div class="cols">
      <div class="stack">
        <div class="field"><div class="row" style="gap:8px;align-items:center"><span class="label">Text del quiz</span><div class="spacer"></div>
            <label class="btn small">📄 Pujar un fitxer<input type="file" hidden data-upload="quizfile" accept="${FILE_ACCEPT}"></label></div>
          <p class="hint" style="margin:0">Enganxa el text o puja un fitxer amb el quiz (text, Word o PDF).</p>
          <textarea id="imp" rows="8" class="pre" style="height:230px;border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--surface)">${esc(S.importText)}</textarea></div>
        <div id="imp-prev"></div>
      </div>
      <aside class="stack">
        <div class="panel stack ask">
          <h3>Demanar un qüestionari a Claude</h3>
          <p class="muted">Puja els teus apunts (o escriu el tema), prem «Demanar a Claude» i Claude farà les preguntes a partir del teu material. Claude et donarà un fitxer <b>quiz.txt</b>: descarrega’l, torna aquí, prem <b>📄 Pujar un fitxer</b> i després “Crear quiz”.</p>
          <div class="field"><span class="label">Apunts d’on sortiran les preguntes (opcional)</span>
            ${S.ask.doc?`<div class="row" style="gap:8px;align-items:center"><span class="chip" style="text-transform:none">📎 ${esc(S.ask.doc.name)}</span><span class="hint">${S.ask.doc.words} paraules</span><div class="spacer"></div><button class="btn small ghost danger" data-action="askdocdel" aria-label="Treure els apunts">✕</button></div>
              <p class="hint" style="margin:0">Claude farà les preguntes a partir d’aquest material.</p>`
            :`<label class="btn" style="justify-content:center">📎 Pujar apunts (PDF, Word o text)<input type="file" hidden data-upload="askdoc" accept="${FILE_ACCEPT}"></label>`}</div>
          <label class="field"><span class="label">Tema</span><input id="ask-tema" class="inp" placeholder="Ex.: El complement directe" value="${esc(S.ask.tema)}"></label>
          <div class="row" style="gap:8px">
            <label class="field" style="flex:1;min-width:120px"><span class="label">Matèria</span><input id="ask-materia" class="inp" placeholder="Ex.: Llengua" value="${esc(S.ask.materia)}"></label>
            <label class="field" style="flex:1;min-width:100px"><span class="label">Curs</span><input id="ask-curso" class="inp" placeholder="Ex.: 2n ESO" value="${esc(S.ask.curso)}"></label>
          </div>
          <div class="row" style="gap:8px">
            <label class="field" style="flex:1"><span class="label">Preguntes</span><select id="ask-n" class="inp">${[5,10,15,20,25].map(n=>`<option ${+S.ask.n===n?"selected":""}>${n}</option>`).join("")}</select></label>
            <label class="field" style="flex:1"><span class="label">Idioma</span><select id="ask-lang" class="inp">${["català","castellà","anglès"].map(l=>`<option ${S.ask.lang===l?"selected":""}>${l}</option>`).join("")}</select></label>
          </div>
          <div class="field"><span class="label">Tipus de pregunta</span><div class="row" style="gap:6px">${ASK_TYPES.map(t=>{ const on=(S.ask.types||ASK_TYPES).includes(t); return `<button class="btn small ${on?"primary":"ghost"}" data-action="asktype" data-v="${t}" aria-pressed="${on}">${QTYPES[t].icon} ${QTYPES[t].name}</button>`; }).join("")}</div></div>
          <label class="field"><span class="label">Enllaços amb la teoria o indicacions (opcional)</span><textarea id="ask-extra" class="inp" rows="4" placeholder="Enganxa aquí enllaços o escriu què vols que hi entri">${esc(S.ask.extra)}</textarea></label>
          <button class="btn primary" data-action="askclaude" style="justify-content:center">Demanar a Claude</button>
          ${S.askSent?`<div id="ask-steps" class="panel stack" style="border:2px solid var(--accent,#1f5eff)">
            <b>Ara, a Claude:</b>
            <ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">
              <li>Si el quadre on s’escriu està <b>buit</b>, fes-hi clic i prem <b>Ctrl+V</b> (a l’iPad, mantén-hi el dit i tria <b>Enganxar</b>). La petició ja està copiada.</li>
              <li>Prem la <b>fletxa d’enviar</b> i espera que Claude acabi.</li>
              <li>Descarrega el fitxer <b>quiz.txt</b> que et dona, torna aquí i prem <b>📄 Pujar un fitxer</b>.</li></ol>
            <div class="row" style="gap:8px"><button class="btn small" data-action="askcopy">Copiar la petició un altre cop</button><button class="btn small" data-action="askopen">Obrir Claude</button></div></div>`:""}
          <button class="btn small ghost" data-action="copyprompt" style="align-self:flex-start">Copiar la petició</button>
        </div>
        <div class="panel stack">
          <h3>Format</h3>
          <p class="muted">Una línia per pregunta (pot començar amb un número). A sota, les respostes: <b>*</b> per a la correcta i <b>-</b> per a les incorrectes. A dalt pots posar Títol, Matèria, Tema, Curs i Temps (segons).</p>
          <ul class="fmt">
            <li><b>🔷 4 opcions:</b> una <b>*</b> i la resta <b>-</b>.</li>
            <li><b>✅ Vertader o fals:</b> dues línies, <b>Vertader</b> i <b>Fals</b>, amb <b>*</b> a la bona.</li>
            <li><b>☑️ Diverses correctes:</b> posa <b>*</b> a totes les bones.</li>
            <li><b>🔗 Relacionar:</b> línia <code>Tipus: relacionar</code> i després <code>- concepte = parella</code>. Les imatges es posen després a l’editor.</li>
            <li><b>🔢 Ordenar:</b> línia <code>Tipus: ordenar</code> i els elements amb <b>-</b> en l’ordre correcte.</li>
            <li><b>⌨️ Escriure la resposta:</b> línia <code>Tipus: escriure</code> i les respostes vàlides amb <b>*</b>.</li>
          </ul>
          <button class="btn small ghost" data-action="impexample" style="align-self:flex-start">Tornar a posar l’exemple</button>
        </div>
      </aside>
    </div></div>`;
}
function previewAnswers(x){
  const t = qType(x), ok = a => `<span class="okmsg">✓ ${esc(a)}</span>`;
  if(t==="match") return x.pairs.map(p=>`${esc(p.l)} = ${esc(p.r)}`).join(" · ");
  if(t==="order") return x.items.map((it,k)=>`${k+1}. ${esc(it)}`).join(" → ");
  if(t==="type") return x.accept.map(ok).join(" / ");
  return x.answers.map((a,j)=>(t==="multi" ? x.corrects.includes(j) : t!=="poll" && j===x.correct) ? ok(a) : esc(a)).join(" · ");
}
function updateImportPreview(){
  const box = $("#imp-prev"); if(!box) return;
  const r = parseImport(S.importText);
  if(r.error){ box.innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
  const q = r.quiz;
  box.innerHTML = `<div class="panel stack">
    <div class="row"><div><span class="label">Previsualització</span><h3>${esc(q.title||"Sense títol")}</h3><p class="muted">${esc(q.materia||"Sense matèria")} · ${esc(q.tema||"Sense tema")} · ${q.questions.length} preguntes</p></div><div class="spacer"></div>
      <button class="btn primary" data-action="doimport">Crear quiz</button></div>
    ${r.warn.length?`<ul class="muted" style="margin:0;padding-left:18px">${r.warn.map(w=>`<li>${esc(w)}</li>`).join("")}</ul>`:""}
    <ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px;max-height:230px;overflow:auto">${q.questions.map(x=>`<li><b>${esc(x.text)}</b> <span class="chip">${QTYPES[qType(x)].icon} ${QTYPES[qType(x)].name}</span><br><span class="muted">${previewAnswers(x)}</span></li>`).join("")}</ol>
  </div>`;
}

/* ---------- teacher: grades ---------- */
function filteredRecords(){
  return records.filter(r=>(!S.filt.materia||r.materia===S.filt.materia)&&(!S.filt.tema||r.tema===S.filt.tema)&&(!S.filt.grupo||r.grupo===S.filt.grupo))
    .sort((a,b)=>b.date.localeCompare(a.date));
}
function opt(list, sel, all){ return `<option value="">${all}</option>`+list.map(x=>`<option ${x===sel?"selected":""}>${esc(x)}</option>`).join(""); }
function studentSummary(recs){
  const map = new Map();
  for(const r of recs) for(const x of r.results){
    const s = map.get(x.email) || {name:x.name, email:x.email, n:0, c:0, t:0, gsum:0, last:null, grupos:new Set()}; s.grupos.add(r.grupo);
    s.n++; s.c+=x.correct; s.t+=r.total; s.gsum+=gradeOf(x.correct,r.total); s.last = s.last && s.last.date > r.date ? s.last : {date:r.date, g:gradeOf(x.correct,r.total)};
    map.set(x.email, s);
  }
  return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
function avgOf(r){ return r.results.reduce((a,x)=>a+gradeOf(x.correct,r.total),0)/Math.max(1,r.results.length); }
function matchHTML(r, showGroup=true){
  const groupOpts = [...new Set([...settings.groups, r.grupo])];
  const del = S.delRec===r.id;
  return `<details class="match"${del?" open":""}><summary><div><b>${esc(r.title)}</b>${r.exam?` <span class="chip">📝 Examen</span>`:""}<br><span class="muted" style="font-size:.85rem">${fmtDate(r.date)}${showGroup?` · <span class="chip">${esc(r.grupo)}</span>`:""} · ${r.results.length} alumnes · ${r.total} preguntes</span></div><span class="muted" style="font-size:.8rem">mitjana</span>${gradeAvgHTML(avgOf(r))}</summary>
    <div class="inner"><div class="row" style="margin-bottom:10px"><label class="label" for="rg-${esc(r.id)}">Grup d’aquesta partida</label>
      <select id="rg-${esc(r.id)}" class="inp" style="width:auto" data-recgrupo="${esc(r.id)}">${groupOpts.map(g=>`<option ${g===r.grupo?"selected":""}>${esc(g)}</option>`).join("")}</select></div>
    <div class="tbl"><table><thead><tr><th>Alumne/a</th><th>Jugador</th><th class="num">Encerts</th><th class="num">Punts</th><th>Nota</th></tr></thead><tbody>
    ${[...r.results].sort((a,b)=>a.name.localeCompare(b.name)).map(x=>`<tr><td>${esc(x.name)}</td><td class="muted">${esc(x.nick||"")}</td><td class="num">${x.correct} / ${r.total}</td><td class="num">${x.points}</td><td>${gradeHTML(gradeOf(x.correct,r.total))}</td></tr>`).join("")}
    </tbody></table></div>
    ${del ? `<div class="g-del" style="margin-top:12px"><b>Vols eliminar aquesta partida de les notes?</b>
        <p class="hint">S’esborraran les notes ${r.results.length===1?"de l’alumne/a que hi va jugar":`dels ${r.results.length} alumnes que hi van jugar`}, també de «Les meves notes» de l’alumnat i de Repàs. No es pot desfer. El quiz no s’esborra: el podràs tornar a jugar.</p>
        <div class="row"><button class="btn danger" data-action="dodelrec" data-v="${esc(r.id)}">Sí, eliminar-la per sempre</button><button class="btn ghost" data-action="canceldelrec">Cancel·la</button></div></div>`
      : `<div class="row" style="margin-top:12px"><span class="spacer"></span><button class="btn small ghost danger" data-action="delrec" data-v="${esc(r.id)}">🗑️ Eliminar aquesta partida de les notes</button></div>`}
    </div></details>`;
}
function groupStats(list){
  const students = new Set(list.flatMap(r=>r.results.map(x=>x.email)));
  const all = list.flatMap(r=>r.results.map(x=>gradeOf(x.correct,r.total)));
  return {partidas:list.length, alumnos:students.size, media: all.length ? all.reduce((a,b)=>a+b,0)/all.length : null};
}
function viewNotas(){
  const materias = [...new Set(records.map(r=>r.materia))].sort();
  const temas = [...new Set(records.filter(r=>!S.filt.materia||r.materia===S.filt.materia).map(r=>r.tema))].sort();
  const grupos = [...new Set([...settings.groups.filter(g=>records.some(r=>r.grupo===g)), ...records.map(r=>r.grupo)])];
  const recs = filteredRecords();
  let body = "";
  if(!recs.length) body = `<div class="panel center muted">Encara no hi ha partides amb aquests filtres. Quan acabi una partida, les notes apareixeran aquí.</div>`;
  else if(S.notasTab==="alumno"){
    const rows = studentSummary(recs);
    body = `<div class="tbl"><table><thead><tr><th>Alumne/a</th><th>Grup</th><th class="num">Partides</th><th class="num">Encerts</th><th>Nota mitjana</th><th>Última</th></tr></thead><tbody>
      ${rows.map(s=>`<tr><td><b>${esc(s.name)}</b><br><span class="muted" style="font-size:.8rem">${esc(s.email)}</span></td><td>${[...s.grupos].map(g=>`<span class="chip">${esc(g)}</span>`).join(" ")}</td><td class="num">${s.n}</td><td class="num">${Math.round(s.c/s.t*100)} %</td><td>${gradeAvgHTML(s.gsum/s.n)}</td><td>${gradeHTML(s.last.g)}</td></tr>`).join("")}
      </tbody></table></div>`;
  } else if(S.notasTab==="grupo"){
    const order = [...settings.groups, ...new Set(recs.map(r=>r.grupo))];
    const byG = {}; recs.forEach(r=>(byG[r.grupo] ||= []).push(r));
    body = [...new Set(order)].filter(g=>byG[g]).map(g=>{ const list=byG[g], st=groupStats(list);
      const byQuiz = {}; list.forEach(r=>(byQuiz[r.title] ||= []).push(r));
      return `<div class="group-h"><h2>${esc(g)}</h2><span class="count">${st.partidas} partides · ${st.alumnos} alumnes</span><span class="spacer"></span>${st.media!=null?`<span class="muted" style="font-size:.8rem">mitjana del grup</span>${gradeAvgHTML(st.media)}`:""}</div>`+
        Object.entries(byQuiz).map(([t,l])=>`<p class="label" style="margin:12px 0 6px">${esc(l[0].materia)} · ${esc(l[0].tema)}</p>`+l.map(r=>matchHTML(r,false)).join("")).join(""); }).join("");
  } else {
    const groups = {};
    recs.forEach(r=>{ (groups[r.materia] ||= {}); (groups[r.materia][r.tema] ||= []).push(r); });
    body = Object.entries(groups).map(([m,ts])=>`<div class="group-h"><h2>${esc(m)}</h2><span class="count">${Object.values(ts).flat().length} partides</span></div>`+
      Object.entries(ts).map(([t,list])=>`<p class="label" style="margin:12px 0 6px">${esc(t)}</p>`+list.map(r=>matchHTML(r)).join("")).join("")).join("");
  }
  return `<div class="stack">
    <div class="row"><div><h1>Notes</h1><p class="muted">Totes les partides desades. La nota va de l’1 al 4 segons el percentatge d’encerts (la rapidesa només compta per al rànquing del joc).</p></div><div class="spacer"></div>
      <button class="btn" data-action="csv">Copiar per a Excel</button></div>
    <div class="row">
      <select class="inp" style="width:auto" data-filt="grupo" aria-label="Grup">${opt(grupos,S.filt.grupo,"Tots els grups")}</select>
      <select class="inp" style="width:auto" data-filt="materia" aria-label="Matèria">${opt(materias,S.filt.materia,"Totes les matèries")}</select>
      <select class="inp" style="width:auto" data-filt="tema" aria-label="Tema">${opt(temas,S.filt.tema,"Tots els temes")}</select>
      <span class="spacer"></span>
      <div class="seg"><button data-action="ntab" data-v="grupo" aria-pressed="${S.notasTab==="grupo"}">Per grup</button><button data-action="ntab" data-v="alumno" aria-pressed="${S.notasTab==="alumno"}">Per alumne</button><button data-action="ntab" data-v="partida" aria-pressed="${S.notasTab==="partida"}">Per matèria i tema</button></div>
    </div>
    ${body}</div>`;
}
/* ---------- teacher: groups, each one with its temas and quizzes ---------- */
const temasOf = g => (settings.org[g] ||= []);
function placesOf(qid){ const out=[]; settings.groups.forEach(g=>(settings.org[g]||[]).forEach(t=>{ if(t.quizzes.includes(qid)) out.push([g,t.name]); })); return out; }
const cleanName = v => String(v||"").trim().replace(/\s+/g," ");
const matOf = m => cleanName(m) || "Sense matèria";
function viewGrupos(){
  const used = g => records.filter(r=>r.grupo===g);
  const qById = id => quizzes.find(q=>q.id===id);
  const groupBox = g => {
    const st = groupStats(used(g)), temas = temasOf(g), open = S.openG===g;
    const inTemas = new Set(temas.flatMap(t=>t.quizzes.filter(qById)));
    const played = [...new Set(used(g).map(r=>r.quizId))].filter(id=>qById(id) && !inTemas.has(id)); // played with this group but not in any tema yet
    const nQ = inTemas.size + played.length;
    // Grupo > Materia > Tema: cada tema va en la materia de sus quizzes (la más repetida)
    const NOM = "Encara sense matèria";
    const temaMat = t => { const c={}; t.quizzes.map(qById).filter(Boolean).forEach(q=>{ const m=matOf(q.materia); c[m]=(c[m]||0)+1; });
      return Object.keys(c).sort((a,b)=>c[b]-c[a])[0] || NOM; };
    const mats = {}; const M = m => (mats[m] ||= {temas:[], played:[]});
    temas.forEach(t=>M(temaMat(t)).temas.push(t));
    played.forEach(id=>M(matOf(qById(id).materia)).played.push(id));
    used(g).forEach(r=>M(matOf(r.materia)));
    const matNames = Object.keys(mats).sort((a,b)=>a===NOM?1:b===NOM?-1:a.localeCompare(b));
    const peek = nQ ? `<div class="g-peek">${matNames.map(m=>{ const parts = mats[m].temas.filter(t=>t.quizzes.some(qById)).map(t=>`<i>${esc(t.name)}:</i> ${t.quizzes.map(qById).filter(Boolean).map(q=>esc(q.title)).join(" · ")}`);
          if(mats[m].played.length) parts.push(`<i>sense tema:</i> ${mats[m].played.map(id=>esc(qById(id).title)).join(" · ")}`);
          return parts.length ? `<div><span class="tema-name">📚 ${esc(m)}</span> — ${parts.join(" ; ")}</div>` : ""; }).join("")}</div>` : `<div class="g-peek muted">Encara no té quizzes.</div>`;
    const head = `<button class="g-head" data-action="gopen" data-v="${esc(g)}" aria-expanded="${open}">
        <span class="g-arrow" aria-hidden="true">${open?"▾":"▸"}</span><b class="g-name">${esc(g)}</b>
        <span class="muted g-count">${temas.length} ${temas.length===1?"tema":"temes"} · ${nQ} ${nQ===1?"quiz":"quizzes"} · ${st.partidas} ${st.partidas===1?"partida":"partides"}</span>
        <span class="spacer"></span>${st.media!=null?gradeAvgHTML(st.media):""}</button>`;
    if(!open) return `<div class="gbox">${head}${peek}</div>`;
    const playedBox = played => !played.length ? "" : `<div class="tema"><div class="tema-h"><span class="tema-name">🕑 Jugats amb aquest grup, sense tema</span></div>
        <p class="hint" style="margin:4px 0">Aquests quizzes ja els has jugat amb ${esc(g)}. Pots posar-los en un tema amb el desplegable.</p>
        <ul class="tema-q">${played.map(qById).map(q=>`<li><span class="tq-title"><b>${esc(q.title)}</b> <span class="muted" style="font-size:.82rem">· ${q.questions.length} preguntes</span></span>
          <button class="btn small primary" data-action="hostg" data-id="${q.id}" data-v="${esc(g)}">▶ Llançar</button>
          ${temas.length?`<select class="inp" style="width:auto" data-moveq="${q.id}" data-v="${esc(g)}" aria-label="Posar ${esc(q.title)} en un tema"><option value="">Posar en un tema…</option>${temas.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select>`:""}</li>`).join("")}</ul></div>`;
    const delBox = S.delG===g ? `<div class="g-del"><b>Vols eliminar el grup «${esc(g)}»?</b>
        <p class="hint">També s’esborren els seus temes. Els teus quizzes <b>no</b> s’esborren: continuen a «Els meus quizzes».</p>
        <div class="row">${st.partidas
          ? `<button class="btn" data-action="dodelgroup" data-v="${esc(g)}">Eliminar el grup i conservar-ne les notes</button>
             <button class="btn danger" data-action="dodelgroupnotes" data-v="${esc(g)}">Eliminar el grup i ${st.partidas===1?"la seva partida":`les seves ${st.partidas} partides`} amb notes (per sempre)</button>`
          : `<button class="btn danger" data-action="dodelgroup" data-v="${esc(g)}">Sí, eliminar</button>`}
          <button class="btn ghost" data-action="canceldelgroup">Cancel·lar</button></div>
        ${st.partidas?`<p class="hint">Si conserves les notes, les continuaràs veient a la pestanya Notes i els teus alumnes també. Si les esborres, desapareixen per a tothom i no es poden recuperar.</p>`:""}</div>` : "";
    const renBox = S.renaming===g ? `<div class="row"><input id="rengroup" class="inp" style="flex:1;min-width:160px" maxlength="30" value="${esc(g)}" aria-label="Nou nom del grup"><button class="btn primary" data-action="dorename">Desar</button><button class="btn ghost" data-action="cancelrename">Cancel·lar</button></div>` : "";
    const temaBox = t => { const ti = temas.indexOf(t);
      const list = t.quizzes.map(qById).filter(Boolean), free = quizzes.filter(q=>!t.quizzes.includes(q.id));
      const ren = S.renT===t.id;
      return `<div class="tema">
        <div class="tema-h">${ren
          ? `<input id="rentema" class="inp" style="flex:1;min-width:140px" maxlength="40" value="${esc(t.name)}" aria-label="Nou nom del tema"><button class="btn small primary" data-action="dorentema" data-v="${esc(g)}" data-t="${t.id}">Desar</button><button class="btn small ghost" data-action="cancelrentema">Cancel·lar</button>`
          : `<span class="tema-name">📁 ${esc(t.name)}</span><span class="spacer"></span>
             <button class="btn small ghost" data-action="temaup" data-v="${esc(g)}" data-t="${t.id}" ${ti===0?"disabled":""} aria-label="Pujar tema">↑</button>
             <button class="btn small ghost" data-action="temadown" data-v="${esc(g)}" data-t="${t.id}" ${ti===temasOf(g).length-1?"disabled":""} aria-label="Baixar tema">↓</button>
             <button class="btn small ghost" data-action="rentema" data-t="${t.id}">Canviar el nom</button>
             <button class="btn small ghost danger" data-action="deltema" data-v="${esc(g)}" data-t="${t.id}">${S.delT===t.id?"Prem un altre cop per treure’l":"Treure tema"}</button>`}</div>
        ${list.length?`<ul class="tema-q">${list.map(q=>`<li><span class="tq-title"><b>${esc(q.title)}</b> <span class="muted" style="font-size:.82rem">· ${q.questions.length} preguntes</span></span>
            <button class="btn small primary" data-action="hostg" data-id="${q.id}" data-v="${esc(g)}">▶ Llançar</button>
            <button class="btn small ghost" data-action="edit" data-id="${q.id}">Editar</button>
            <button class="btn small ghost danger" data-action="untema" data-id="${q.id}" data-v="${esc(g)}" data-t="${t.id}" aria-label="Treure ${esc(q.title)} d’aquest tema">✕</button></li>`).join("")}</ul>`
          : `<p class="hint" style="margin:6px 0">Aquest tema encara no té quizzes.</p>`}
        ${free.length?`<select class="inp addq" data-addq data-v="${esc(g)}" data-t="${t.id}" aria-label="Afegir un quiz al tema ${esc(t.name)}">
            <option value="">+ Afegir un quiz a aquest tema…</option>${free.map(q=>`<option value="${q.id}">${esc(q.title)}${q.tema?` (${esc(q.tema)})`:""}</option>`).join("")}</select>`
          : quizzes.length?"":`<p class="hint">Primer crea algun quiz a «Els meus quizzes».</p>`}
      </div>`; };
    return `<div class="gbox open">${head}
      <div class="g-body">
        <div class="row" style="gap:8px">
          <input id="newtema" class="inp" style="flex:1;min-width:180px" maxlength="40" placeholder="Tema nou, p. ex. Fraccions">
          <button class="btn primary" data-action="addtema" data-v="${esc(g)}">+ Afegir tema</button></div>
        ${matNames.length?matNames.map(m=>{ const recs=used(g).filter(r=>matOf(r.materia)===m), ms=groupStats(recs);
            const nq = new Set([...mats[m].temas.flatMap(t=>t.quizzes.filter(qById)), ...mats[m].played]).size;
            return `<section class="mat"><div class="mat-h"><h3>📚 ${esc(m)}</h3><span class="muted g-count">${nq} ${nq===1?"quiz":"quizzes"} · ${ms.partidas} ${ms.partidas===1?"partida":"partides"}</span>
                <span class="spacer"></span>${ms.media!=null?`<span class="muted" style="font-size:.8rem">mitjana</span>${gradeAvgHTML(ms.media)}`:""}</div>
              ${ms.partidas?`<div class="row" style="gap:6px"><button class="btn small" data-action="xlsmat" data-v="${esc(g)}" data-m="${esc(m)}">📥 Full de càlcul de ${esc(m)}</button>
                <button class="btn small ghost" data-action="seemat" data-v="${esc(g)}" data-m="${esc(m)}">📊 Veure notes</button></div>`:""}
              ${playedBox(mats[m].played)}${mats[m].temas.map(temaBox).join("")}</section>`; }).join("")
          :`<p class="hint">Crea un tema (per exemple «Fraccions») i després afegeix-hi els seus quizzes. Els temes es col·loquen sols dins de la matèria dels seus quizzes.</p>`}
        ${renBox}${delBox}
        <div class="row g-foot">
          ${st.partidas?`<button class="btn small" data-action="seegroup" data-v="${esc(g)}">📊 Veure notes del grup</button>
            <button class="btn small" data-action="xlsgroup" data-v="${esc(g)}">📥 Full de càlcul de tot el grup</button>`:""}
          <span class="spacer"></span>
          <button class="btn small ghost" data-action="rengroup" data-v="${esc(g)}">Canviar el nom del grup</button>
          <button class="btn small ghost danger" data-action="delgroup" data-v="${esc(g)}">🗑 Eliminar grup</button></div>
      </div></div>`;
  };
  return `<div class="stack" style="max-width:860px">
    <div><h1>Grups</h1><p class="muted">Toca un grup per obrir-lo. A dins veuràs les seves matèries, i a cada matèria els seus temes i quizzes (la matèria surt sola de cada quiz). Quan llancis un quiz des d’aquí, la partida es desa en aquest grup.</p></div>
    <div class="panel row"><input id="newgroup" class="inp" style="flex:1;min-width:180px" maxlength="30" placeholder="Nom del grup, p. ex. 1r ESO D"><button class="btn primary" data-action="addgroup">Afegir grup</button></div>
    ${settings.groups.length?settings.groups.map(groupBox).join(""):`<div class="panel center muted">No tens grups. Afegeix el primer a dalt.</div>`}
    <p class="hint">Si t’has equivocat de grup en llançar una partida, el pots canviar des de Notes, dins d’aquella partida.</p>
  </div>`;
}
// Hoja de cálculo de un grupo: una fila por alumno, una columna por partida (nota 1-4) y la media final
function loadXLSX(){ return window.XLSX ? Promise.resolve(window.XLSX) : new Promise((res, rej)=>{ const sc=document.createElement("script");
  sc.src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; sc.onload=()=>res(window.XLSX); sc.onerror=()=>rej(new Error("no s’ha pogut carregar el generador de fulls de càlcul. Revisa la connexió.")); document.head.appendChild(sc); }); }
async function groupSheet(g, m){
  const recs = records.filter(r=>r.grupo===g && (!m || matOf(r.materia)===m)).sort((a,b)=>a.date.localeCompare(b.date));
  if(!recs.length){ toast("Aquest grup encara no té partides"); return; }
  const XLSX = await loadXLSX();
  const dd = iso => { const d=new Date(iso); return `${d.getDate()}/${d.getMonth()+1}`; };
  const studs = new Map();
  recs.forEach((r,ci)=>r.results.forEach(x=>{ const k=(x.email||x.name||"").toLowerCase();
    const s = studs.get(k) || {name:x.name||x.nick||"", email:x.email||"", g:{}}; s.g[ci] = gradeOf(x.correct, r.total); studs.set(k, s); }));
  const head = ["Alumne/a","Correu", ...recs.map(r=>`${r.title} (${dd(r.date)})`), "Partides jugades", "Mitjana final (1-4)"];
  const rows = [...studs.values()].sort((a,b)=>a.name.localeCompare(b.name)).map(s=>{ const gs=Object.values(s.g);
    return [s.name, s.email, ...recs.map((r,ci)=>s.g[ci] ?? ""), gs.length, Math.round(gs.reduce((a,b)=>a+b,0)/gs.length*100)/100]; });
  const avg = col => { const v=rows.map(r=>r[col]).filter(x=>x!==""); return v.length ? Math.round(v.reduce((a,b)=>a+b,0)/v.length*100)/100 : ""; };
  const foot = ["Mitjana del grup","", ...recs.map((r,ci)=>avg(2+ci)), "", avg(head.length-1)];
  const info = [[m ? `Notes de ${m} · grup ${g}` : `Notes del grup ${g}`],[`Escala: 1 NA · 2 AS · 3 AN · 4 AE. Buit = no va jugar aquella partida. La mitjana final només compta les partides jugades.`],[]];
  const ws = XLSX.utils.aoa_to_sheet([...info, head, ...rows, [], foot]);
  ws["!cols"] = head.map((h,i)=>({wch: i===0?26 : i===1?30 : Math.min(28, Math.max(10, h.length))}));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Notes");
  const day = new Date().toISOString().slice(0,10);
  XLSX.writeFile(wb, `Notes ${m ? m.replace(/[\\/:*?"<>|]/g,"-")+" " : ""}${g.replace(/[\\/:*?"<>|]/g,"-")} ${day}.xlsx`);
}
function buildCSV(){
  const rows = [["Data","Grup","Matèria","Tema","Quiz","Alumne","Correu","Encerts","Preguntes","Nota (1-4)"]];
  filteredRecords().forEach(r=>r.results.forEach(x=>rows.push([r.date.slice(0,10),r.grupo,r.materia,r.tema,r.title,x.name,x.email,x.correct,r.total,gradeOf(x.correct,r.total)])));
  return rows.map(r=>r.map(v=>{ v=String(v); return /[;"\n]/.test(v)?`"${v.replace(/"/g,'""')}"`:v; }).join(";")).join("\n");
}

/* ---------- teacher: grade scale ---------- */
function viewAjustes(){
  const b = settings.bands, N = S.bandsN;
  const ranges = [1,2,3,4].map(g=>{ const xs=[]; for(let c=0;c<=N;c++) if(gradeOf(c,N)===g) xs.push(c); return xs; });
  return `<div class="stack" style="max-width:760px">
    <div><h1>Escala de notes</h1><p class="muted">Cada partida es converteix en una nota de l’1 al 4 segons el percentatge d’encerts; així funciona igual amb 5 preguntes que amb 20. El 2 és l’aprovat.</p></div>
    <div class="panel stack">
      <div class="f3">
        <div class="field"><span class="label">Mínim per a un 2 (AS)</span><input type="number" min="1" max="99" value="${b[0]}" data-band="0"></div>
        <div class="field"><span class="label">Mínim per a un 3 (AN)</span><input type="number" min="1" max="99" value="${b[1]}" data-band="1"></div>
        <div class="field"><span class="label">Mínim per a un 4 (AE)</span><input type="number" min="1" max="100" value="${b[2]}" data-band="2"></div>
      </div>
      <p class="hint">Percentatge d’encerts. Per sota del mínim del 2, la nota és 1 (NA).</p>
    </div>
    <div class="panel stack">
      <div class="row"><h3>Així queda amb</h3><input type="number" class="inp" min="1" max="60" value="${N}" data-bandsn style="width:80px" aria-label="Nombre de preguntes"><h3>preguntes</h3></div>
      <table class="bandtbl"><tbody>${[4,3,2,1].map(g=>`<tr><td>${gradeHTML(g)}</td><td>${GRADE_NAME[g]}</td><td class="num">${ranges[g-1].length? (ranges[g-1].length>1?`${ranges[g-1][0]} a ${ranges[g-1].at(-1)}`:ranges[g-1][0])+" encerts" : "—"}</td></tr>`).join("")}</tbody></table>
    </div></div>`;
}


/* ---------- login, entry screen, nickname ---------- */
const GLOGO = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;
function viewLogin(){
  return entryHTML(settings.entry, `<h2>Entra amb el teu compte de l’institut</h2>
    <p class="muted">Només s’accepten comptes <b>@${DOMAIN}</b>.${S.prefill?" Després d’entrar, el codi de la partida ja estarà posat.":""}</p>
    <button class="gbtn" data-action="login">${GLOGO}Continua amb Google</button>
    <p class="err" ${S.loginErr?"":"hidden"}>${esc(S.loginErr||"")}</p>`);
}
function viewEntrar(){
  if(S.pendingGame){
    const g = S.pendingGame;
    return entryHTML(g.custom, `<h2>Com et dius al joc?</h2>
      <p class="muted">Aquest nom el veurà tota la classe a la pantalla. El teu professor/a sabrà que ets tu.</p>
      <input id="nick" class="inp" maxlength="16" autocomplete="off" value="${esc(S.nickDraft||"")}" placeholder="Ex.: Laia Llamp" style="font-size:1.3rem;text-align:center;padding:12px;border:2px solid var(--line);border-radius:12px;background:var(--surface)" aria-describedby="nick-msg">
      <p id="nick-msg" class="${S.nickErr?"err":"hint"}">${esc(S.nickErr || NICK_HINT)}</p>
      <button class="btn primary big" data-action="play" style="justify-content:center">A jugar!</button>
      <button class="btn ghost small" data-action="backcode">Canviar de codi</button>`);
  }
  return entryHTML(settings.entry, `<h2>Hola, ${esc((S.user.name||"").split(" ")[0])}</h2>
    <p class="muted">${S.prefill?"Has entrat amb l’enllaç de la partida. El codi ja està posat.":"Escriu el codi que surt a la pantalla de classe."}</p>
    <input id="code" class="codein" inputmode="numeric" maxlength="6" placeholder="000000" autocomplete="off" aria-label="Codi de la partida" value="${esc(S.prefill||"")}">
    <button class="btn primary big" data-action="join" style="justify-content:center">Entrar</button>
    <p class="err" ${S.joinErr?"":"hidden"}>${esc(S.joinErr)}</p>`);
}
function viewMisNotas(){
  const mine = records.filter(r=>r.results.some(x=>x.email===S.user.email)).sort((a,b)=>b.date.localeCompare(a.date));
  if(!mine.length) return `<div class="stack"><h1>Les meves notes</h1><div class="panel center muted">Encara no has jugat cap partida. Les teves notes apareixeran aquí.</div></div>`;
  const by = {}; mine.forEach(r=>(by[r.materia] ||= []).push(r));
  const all = mine.map(r=>{ const x=r.results.find(y=>y.email===S.user.email); return gradeOf(x.correct,r.total); });
  return `<div class="stack">
    <div><h1>Les meves notes</h1><p class="muted">Només tu veus aquesta pàgina. Nota de l’1 al 4 segons els teus encerts; el 2 és aprovat.</p></div>
    <div class="summary">
      <div class="panel"><span class="label">Partides</span><div class="v">${mine.length}</div></div>
      <div class="panel"><span class="label">Nota mitjana</span><div class="v">${(all.reduce((a,b)=>a+b,0)/all.length).toFixed(1).replace(".",",")}</div></div>
      <div class="panel"><span class="label">Matèries</span><div class="v">${Object.keys(by).length}</div></div>
    </div>
    ${Object.entries(by).map(([m,list])=>{ const gs=list.map(r=>gradeOf(r.results.find(y=>y.email===S.user.email).correct,r.total));
      return `<div class="group-h"><h2>${esc(m)}</h2><span class="count">mitjana ${(gs.reduce((a,b)=>a+b,0)/gs.length).toFixed(1).replace(".",",")}</span></div>
      <div class="tbl"><table><thead><tr><th>Data</th><th>Tema</th><th>Quiz</th><th class="num">Encerts</th><th>Nota</th></tr></thead><tbody>
      ${list.map(r=>{ const x=r.results.find(y=>y.email===S.user.email); return `<tr><td>${fmtDate(r.date)}</td><td>${esc(r.tema)}</td><td>${esc(r.title)}</td><td class="num">${x.correct} / ${r.total}</td><td>${gradeHTML(gradeOf(x.correct,r.total))}</td></tr>`; }).join("")}
      </tbody></table></div>`; }).join("")}
    ${misRepasHTML(mine)}
  </div>`;
}
function viewEntrada(){
  const own = settings.entrySrc==="own";
  const q = own ? null : quizzes.find(x=>x.id===settings.entrySrc);
  return `<div class="stack">
    <div><h1>Pantalla d’entrada</h1><p class="muted">És el primer que veuen els teus alumnes quan entren a l’app. La mascota es disfressa segons el tema que treballareu. Quan llancis una partida, es disfressa automàticament amb l’ambientació d’aquell quiz.</p></div>
    <div class="panel row"><label class="label" for="entrysrc">La mascota va vestida de</label>
      <select id="entrysrc" class="inp" style="width:auto;flex:1;min-width:200px" data-entrysrc>
        <option value="own" ${own?"selected":""}>Una ambientació triada aquí</option>
        ${quizzes.map(x=>`<option value="${x.id}" ${settings.entrySrc===x.id?"selected":""}>La del quiz «${esc(x.title)}» (${esc(packName(x.custom))})</option>`).join("")}
      </select></div>
    <div class="cols">
      <div id="entry-prev">${entryHTML(entryCustom(), entryCardDemo())}</div>
      <aside class="panel stack">${own ? `<h3>Ambientació de l’entrada</h3>${ambEditorHTML(settings.entry, "entry")}` :
        `<h3>Fa servir l’ambientació del quiz</h3><p class="muted">Ara mateix l’entrada es vesteix com «${esc(q?.title||"")}». Per canviar-la, edita aquell quiz o tria “Una ambientació triada aquí”.</p><button class="btn" data-action="edit" data-id="${q?.id}">Editar aquell quiz</button>`}</aside>
    </div></div>`;
}

/* ---------- nicknames & share link ---------- */
const NICK_HINT = "De 3 a 16 caràcters: lletres, números i espais. Sense emojis.";
const gameLink = code => `${location.origin}${location.pathname}#partida-${code}`;
function cleanNick(n){ return (n||"").trim().replace(/\s+/g," "); }
function checkNick(n, taken){
  n = cleanNick(n);
  if(n.length < 3) return "El teu nom necessita almenys 3 caràcters.";
  if(n.length > 16) return "Màxim 16 caràcters.";
  if(!/^[A-Za-z0-9À-ÿ ._-]+$/.test(n)) return "Només lletres, números, espais, punt, guió i guió baix. Sense emojis ni símbols.";
  if(!/[A-Za-z0-9À-ÿ]/.test(n)) return "El teu nom ha de tenir alguna lletra o número.";
  if(taken && taken.some(t=>t.toLowerCase()===n.toLowerCase())) return "Aquest nom ja és a la partida. Prova’n un altre.";
  return null;
}
function shareBoxHTML(code){
  return `<div class="share"><div id="qr" class="qr" aria-label="Codi QR de la partida"></div>
    <div class="stack" style="gap:6px;min-width:0"><span class="s-sub" style="text-align:left;font-weight:700">Enllaç per a Google Classroom</span>
      <code class="linkbox">${esc(gameLink(code))}</code>
      <div class="row" style="gap:8px"><button class="sbtn" data-action="copylink">Copiar l’enllaç</button></div></div></div>`;
}
function drawQR(code){ const el=$("#qr"); if(!el) return; el.innerHTML=""; try{ new QRCode(el,{text:gameLink(code), width:118, height:118, colorDark:"#111111", colorLight:"#ffffff"}); }catch(e){ el.hidden=true; } }

/* ---------- game stage (shared) ---------- */
let G = null;
function openStage(custom){
  const st = $("#stage");
  st.className = "t-" + (custom.palette||"pizarra"); st.hidden = false; document.body.style.overflow = "hidden";
  st.innerHTML = `<div id="sbg">${sceneHTML(custom)}<div class="veil" id="veil" style="opacity:.2"></div>${particlesHTML(custom,16)}</div><div id="sct"></div><div id="reqs"></div>`;
  if(G && G.mode!=="player"){ G.track = {}; Music.preload(Object.keys(MOMENTS).map(mo=>{ const v = musicChoice(custom, mo); return v==="auto" ? (G.track["next_"+mo] = pickTrack(mo)) : v; })); }
  if(G && G.mode==="host") playMoment("lobby");
}
/* Música de cada moment (entrada, cada pregunta, podi). «A l'atzar» tria una música del moment, diferent de l'anterior. */
function playMoment(mo){
  if(!G || G.mode==="player") return; G.moment = mo; if(Music.muted) return;
  const tr = G.track || (G.track = {}), v = musicChoice(G.custom, mo);
  if(v==="none"){ Music.stop(); Music.cur = null; return; }
  let k = v;
  if(v==="auto"){ k = tr["next_"+mo] || pickTrack(mo, tr[mo]); delete tr["next_"+mo]; }
  else if(Music.cur===v && (Music.src || Music.timer)) return; // la mateixa música triada a mà: continua sense tornar a començar
  tr[mo] = k; Music.cur = k;
  Music.play(k, null, String(k).startsWith("song:") ? G.custom.musicStart : 0);
  if(v==="auto" && mo==="game") Music.preload([tr.next_game = pickTrack("game", k)]);
}
function veil(o){ const v=$("#veil"); if(v) v.style.opacity=o; }
function stopGame(){ if(!G) return; clearInterval(G.timer); (G.podT||[]).forEach(clearTimeout); (G.unsubs||[]).forEach(f=>{ try{ f(); }catch(e){} }); }
function closeStage(){
  if(G && G.mode==="host" && G.phase!=="end") FB.update("games/"+G.code, {phase:"closed"}).catch(()=>{});
  stopGame(); G=null; Music.stop(); $("#stage").hidden = true; $("#stage").innerHTML=""; document.body.style.overflow = ""; fsExit();
  if(location.hash.startsWith("#partida-")) history.replaceState(null, "", location.pathname);
  render();
}
function stageBar(){
  return `<div class="s-bar">
    <b style="font-family:var(--font-display);font-size:1.1rem">${esc(G.title)}</b>
    ${G.mode==="host"?`<span class="pill">Codi ${G.code}</span>`:`<span class="pill">${esc(G.nick||"Previsualització")}</span>`}
    ${G.exam ? "" : G.qi>=0 && G.phase!=="end"?`<span class="pill">${G.qi+1} / ${G.total}</span>`:""}
    <span class="spacer" style="flex:1"></span>
    <button class="sbtn" data-action="mute">${Music.muted?"🔇 Sense so":"🔊 So"}</button>
    ${fsOK() && !(G.mode==="player" && G.exam)?`<button class="sbtn" data-action="fullscreen" id="fsbtn">${fsLabel()}</button>`:""}
    <button class="sbtn" data-action="closestage">Sortir</button>
  </div>`;
}
/* Pantalla completa: a l'ordinador i als Chromebooks funciona sempre; a l'iPad, amb iPadOS 12 o posterior (a l'iPhone no existeix i el botó no surt). */
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
const fsOK = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const fsLabel = () => fsEl() ? "↙ Surt de pantalla completa" : "⛶ Pantalla completa";
function fsToggle(){
  const d=document, el=d.documentElement;
  try{
    if(fsEl()){ const p=(d.exitFullscreen||d.webkitExitFullscreen).call(d); if(p&&p.catch) p.catch(()=>{}); return; }
    const p=(el.requestFullscreen||el.webkitRequestFullscreen).call(el); if(p&&p.catch) p.catch(()=>toast("Aquest dispositiu no permet la pantalla completa"));
  }catch(e){ toast("Aquest dispositiu no permet la pantalla completa"); }
}
function fsExit(){ if(fsEl()) fsToggle(); }
["fullscreenchange","webkitfullscreenchange"].forEach(ev=>document.addEventListener(ev, ()=>{ const b=$("#fsbtn"); if(b) b.textContent=fsLabel(); examFsChange(); }));
function paint(inner){ $("#sct").innerHTML = stageBar() + `<div class="s-main">${inner}</div>`; }
const M = (o) => mascotHTML(G.custom, o);
/* Durant les preguntes: a cada pregunta surt una pinya diferent del banc (si el quiz usa una mascota pròpia, es manté). */
/* Pantalles de pregunta: la pinya va gran en una columna al costat de la pregunta (a sota en pantalles estretes). */
const QWRAP = (inner, m) => `<div class="qwrap"><div class="qpina">${m || MQ({size:"260px"})}</div><div class="qbody">${inner}</div></div>`;
const MQ = (o) => { if(G.custom && G.custom.costume==="own" && G.custom.mascotImg) return M(o); const p = pinaFromBank(String(G.code||""), G.qi||0); return mascotHTML({costume:p.costume}, {...o, anim:p.anim}); };
const pts = (ms, limit) => Math.max(0, Math.round(1000*(1-.5*Math.min(1, ms/(limit*1000)))));

/* ---------- host (teacher screen) ---------- */
async function hostStart(quiz, exam=false){
  let code; for(let i=0;i<20;i++){ code = String(100000 + Math.floor(Math.random()*900000)); if(!(await FB.get("games/"+code))) break; }
  const grupo = settings.groups.includes(settings.lastGroup) ? settings.lastGroup : (settings.groups[0] || "Sense grup");
  const play = buildPlay(quiz), graded = gradedCount(quiz.questions);
  await FB.set("games/"+code, {owner:S.user.uid, quizId:quiz.id, title:quiz.title, materia:quiz.materia, tema:quiz.tema, grupo, custom:quiz.custom,
    total:quiz.questions.length, graded, questions:play.pub, mode:exam?"exam":"live", phase:"lobby", qi:-1, reveal:null, createdAt:FB.now()});
  await FB.set(`games/${code}/secret/key`, {keys:play.keys});
  if(!quiz.repas){ settings.entrySrc = quiz.id; save(); }
  G = {mode:"host", exam, code, quiz, pub:play.pub, keys:play.keys, title:quiz.title, total:quiz.questions.length, graded, custom:quiz.custom, grupo, players:{}, qi:-1, phase:"lobby", unsubs:[], log:{}};
  openStage(quiz.custom); veil(.4); paintLobby();
  G.unsubs.push(FB.watchColl(`games/${code}/players`, null, docs=>{
    docs.forEach(d=>{ if(!G.players[d.id]) G.players[d.id] = {uid:d.id, nick:d.nick, score:d.score||0, correct:d.correct||0}; G.players[d.id].fsOut = d.fsOut||0; });
    Object.keys(G.players).forEach(id=>{ if(!docs.some(d=>d.id===id)) delete G.players[id]; });
    if(G.phase==="lobby"){ Music.sfx("join"); updateLobby(); }
    else if(G.phase==="exam") updateExamHost();
  }));
  G.unsubs.push(FB.watchDoc("games/"+code, d=>{ if(d && d.qStart) G.qStart = d.qStart; }));
  G.unsubs.push(FB.watchColl(`games/${code}/requests`, null, paintReqs));
}
/* Alumnes expulsats que demanen tornar a entrar: el professor/a decideix (avís a sobre de qualsevol pantalla). */
function paintReqs(docs){
  const el=$("#reqs"); if(!el || !G || G.mode!=="host") return;
  if(docs.length > (G.nReqs||0)) Music.sfx("join"); G.nReqs = docs.length;
  el.innerHTML = docs.map(r=>`<div class="req"><span>🙋 <b>${esc(r.nick)}</b> vol tornar a entrar</span>
    <button class="s-btn" data-action="readmit" data-uid="${r.id}">Deixar entrar</button><button class="s-btn ghost" data-action="denyreq" data-uid="${r.id}">No</button></div>`).join("");
}
async function hostKick(u){
  const p = G.players[u] || {}, nick = p.nick || "";
  try{ await FB.batch([{type:"set", path:`games/${G.code}/kicked/${u}`, data:{nick, score:p.score||0, correct:p.correct||0}},{type:"delete", path:`games/${G.code}/players/${u}`}]); }
  catch(e){ console.warn(e); // regles antigues: expulsa com abans
    await FB.batch([{type:"delete", path:`games/${G.code}/players/${u}`},{type:"delete", path:`games/${G.code}/roster/${u}`}]); }
}
async function hostReadmit(u){
  const k = await FB.get(`games/${G.code}/kicked/${u}`);
  if(!k){ await FB.del(`games/${G.code}/requests/${u}`); return; }
  await FB.batch([{type:"set", path:`games/${G.code}/players/${u}`, data:{nick:k.nick, score:k.score||0, correct:k.correct||0}},
    {type:"delete", path:`games/${G.code}/kicked/${u}`},{type:"delete", path:`games/${G.code}/requests/${u}`}]);
}
function paintLobby(){
  const c = G.custom;
  paint(`<div class="lobby">
      <div class="lobby-m"><div class="bubble">${esc(c.bubble)}</div>${M({size:"200px"})}</div>
      <div class="joinbox">
        ${G.exam?`<span class="pill" style="align-self:center">📝 Mode examen</span><p class="s-sub">Cada alumne tindrà les preguntes i les respostes en un ordre diferent i anirà al seu ritme. No es mostren les respostes correctes fins al final.</p>`:""}
        <p class="s-sub">Entreu a l’app amb el compte de l’institut i escriviu el codi</p>
        <div class="bigcode">${G.code}</div>
        <div class="row" style="justify-content:center"><label class="s-sub" for="grupo-sel">Grup</label>
          <select id="grupo-sel" class="sbtn" data-grupo style="background:var(--s-panel);color:inherit">${settings.groups.map(g=>`<option ${g===G.grupo?"selected":""}>${g}</option>`).join("")}</select></div>
        ${shareBoxHTML(G.code)}
        <p class="s-sub" style="font-size:.85rem">Prem un nom per expulsar-lo de la partida. Podrà demanar-te per tornar a entrar i tu decidiràs.</p>
      </div>
    </div>
    <div class="mid"><h2 style="font-family:var(--font-display)" id="pcount">0 alumnes dins</h2><button class="s-btn" data-action="hoststart" id="startbtn" disabled>${G.exam?"Començar l’examen":"Començar"}</button></div>
    <div class="players" id="plist"></div>`);
  drawQR(G.code); updateLobby();
}
function updateLobby(){
  const pl=$("#plist"); if(!pl) return; const ps = Object.values(G.players);
  $("#pcount").textContent = `${ps.length} ${ps.length===1?"alumne":"alumnes"} dins`; $("#startbtn").disabled = !ps.length;
  pl.innerHTML = ps.map(p=>`<button class="pchip" data-action="kick" data-uid="${p.uid}" title="Prem per expulsar">${esc(p.nick)}</button>`).join("");
}
async function hostNext(){
  G.qi++; if(G.qi >= G.total) return hostEnd();
  const q = G.quiz.questions[G.qi];
  G.phase = "question"; G.answers = {}; G.qStart = null; G.t0 = Date.now();
  await FB.update("games/"+G.code, {phase:"question", qi:G.qi, qStart:FB.now(), reveal:null});
  veil(.82); paintHostQuestion(); playMoment("game");
  if(G.ansUnsub) G.ansUnsub();
  G.ansUnsub = FB.watchColl(`games/${G.code}/answers`, ["qi","==",G.qi], docs=>{ docs.forEach(d=>{ G.answers[d.uid] = d; }); const na=$("#na"); if(na) na.textContent = Object.keys(G.answers).length; });
  G.unsubs.push(G.ansUnsub);
  clearInterval(G.timer); G.timer = setInterval(hostTick, 200);
}
// What the class screen shows while students answer (no answers marked)
function showQHTML(q){
  const t = qType(q);
  if(t==="match") return `<div class="match-g"><div class="mcol">${q.left.map((L,i)=>`<div class="mitem"><span class="mn">${i+1}</span>${L.img?imgTag(L.img,'class="mimg" alt=""'):""}${L.t?`<span>${esc(L.t)}</span>`:""}</div>`).join("")}</div>
    <div class="mcol">${q.right.map(r=>`<div class="mitem"><span>${esc(r)}</span></div>`).join("")}</div></div>`;
  if(t==="order") return `<div class="ord">${q.items.map(it=>`<div class="oitem"><span>${esc(it)}</span></div>`).join("")}</div>`;
  if(t==="type") return `<div class="joinbox"><p style="font-size:1.3rem;font-weight:700;text-align:center">⌨️ Escriviu la resposta al vostre dispositiu</p></div>`;
  return `${t==="multi"?`<p class="s-sub">Hi pot haver més d’una resposta correcta</p>`:""}<div class="answers">${q.answers.map((a,j)=>a?`<div class="answer a${j}"><span class="lt">${LETTERS(t,j)}</span>${esc(a)}</div>`:"").join("")}</div>`;
}
function paintHostQuestion(){
  const q = G.pub[G.qi];
  paint(QWRAP(`<div class="center">${typePill(q)}</div><h1 class="s-title">${esc(q.text)}</h1>
    ${q.img?imgTag(q.img, 'class="qimg" alt=""'):""}
    <div class="mid"><div class="timer" id="tm">${q.time}</div><div class="center"><div class="bigcode" id="na" style="font-size:2.6rem;letter-spacing:0">0</div><span class="s-sub">respostes</span></div>
      <button class="s-btn" data-action="hostskip">Mostrar la resposta</button></div>
    ${showQHTML(q)}`));
}
function hostTick(){
  const q = G.pub[G.qi]; const left = Math.max(0, Math.ceil(q.time - (Date.now()-G.t0)/1000));
  const tm=$("#tm"); if(tm) tm.textContent = left;
  const n = Object.keys(G.players).length;
  if(left<=0 || (n && Object.keys(G.answers).length>=n)) hostReveal();
}
// The class screen after a question: right answer, how many got it and the ranking
function revealHTML(q, r){
  const t = qType(q), max = Math.max(1, ...r.counts);
  if(t==="match") return `<div class="pairs-rev">${q.left.map((L,i)=>`<div><span class="mn">${i+1}</span>${L.img?imgTag(L.img,'class="mimg" alt=""'):""}${L.t?`<b>${esc(L.t)}</b>`:""}<span class="arrow">→</span><b>${esc(q.right[r.seq[i]])}</b></div>`).join("")}</div>`;
  if(t==="order") return `<div class="pairs-rev">${r.seq.map((k,i)=>`<div><span class="mn">${i+1}</span><b>${esc(q.items[k])}</b></div>`).join("")}</div>`;
  if(t==="type") return `<div class="joinbox"><span class="s-sub">Resposta correcta</span><div class="bigcode" style="font-size:clamp(2rem,6vw,3.4rem);letter-spacing:0">${esc(r.accept[0])}</div>${r.accept.length>1?`<span class="s-sub">També val: ${r.accept.slice(1).map(esc).join(" / ")}</span>`:""}</div>
    ${(r.top||[]).length?`<div class="rank"><span class="s-sub">El que heu escrit</span>${r.top.map(x=>`<div><span>${x.ok?"✓ ":""}${esc(x.t)}</span><span>${x.n}</span></div>`).join("")}</div>`:""}`;
  const right = j => t==="multi" ? !!(r.mask & (1<<j)) : j===r.correct;
  return `<div class="answers">${q.answers.map((a,j)=>a?`<div class="answer a${j} ${t==="poll"?"":right(j)?"right":"dim"}"><span class="lt">${t!=="poll"&&right(j)?"✓":LETTERS(t,j)}</span>${esc(a)}<span class="cnt">${r.counts[j]||0}</span><span class="barf" style="width:${(r.counts[j]||0)/max*100}%"></span></div>`:"").join("")}</div>`;
}
async function hostReveal(){
  if(G.phase!=="question") return; G.phase="reveal"; clearInterval(G.timer);
  await new Promise(r=>setTimeout(r, 700)); // let the last answers arrive
  const q = G.pub[G.qi], t = qType(q), key = G.keys[G.qi]; const counts=[0,0,0,0], typed = {};
  const start = G.qStart && G.qStart.toMillis ? G.qStart.toMillis() : null;
  const ops = []; let nRight = 0, nAns = 0;
  Object.values(G.answers).forEach(a=>{ const p = G.players[a.uid]; if(!p) return; nAns++;
    const c = Number.isInteger(a.choice) ? a.choice : -1;
    if(t==="multi"){ for(let j=0;j<4;j++) if(c>0 && (c & (1<<j))) counts[j]++; }
    else if(c>=0 && c<4) counts[c]++;
    if(t==="type"){ const k = normText(a.text); if(k) (typed[k] ||= {t:String(a.text).slice(0,60), n:0, ok:isRight(t,key,a)}).n++; }
    if(isRight(t, key, a)){ const ms = start && a.at && a.at.toMillis ? a.at.toMillis()-start : q.time*500; if(ms <= q.time*1000+2000){ nRight++; p.correct++; p.score += pts(ms, q.time); a._ok = true; } } });
  logQuestion(q, uid=>!!(G.answers[uid] && G.answers[uid]._ok)); // repàs: who got this question right or wrong
  const reveal = {qi:G.qi, type:t, ...key, counts, nRight, nAns, top: t==="type" ? Object.values(typed).sort((a,b)=>b.n-a.n).slice(0,5) : null};
  Object.values(G.players).forEach(p=>ops.push({type:"update", path:`games/${G.code}/players/${p.uid}`, data:{score:p.score, correct:p.correct}}));
  ops.push({type:"update", path:"games/"+G.code, data:{phase:"reveal", reveal}});
  try{ await FB.batch(ops); }catch(e){ toast("Error en desar: "+e.message); }
  Music.sfx("ok"); veil(.82);
  const ps = Object.values(G.players), top = [...ps].sort((a,b)=>b.score-a.score).slice(0,5);
  const pct = ps.length ? nRight/ps.length : 0, poll = t==="poll";
  const good = poll || pct>=.5;
  paint(QWRAP(`<div class="center">${typePill(q)}</div><h1 class="s-title">${esc(q.text)}</h1>
    ${revealHTML(q, reveal)}
    <div class="mid"><div class="row"><h2 style="font-family:var(--font-display)">${poll?"Gràcies per votar!":pct>=.5?"Molt bé!":"Ui! Aquesta costava"}<br><span class="s-sub" style="font-size:1rem">${poll?`${nAns} vots · no compta per a la nota`:`${nRight} de ${ps.length} ${nRight===1?"l’ha encertada":"l’han encertada"}`}</span></h2></div>
      <button class="s-btn" data-action="hostnext">${G.qi+1<G.total?"Següent pregunta":"Veure resultats"}</button></div>
    <div class="rank"><span class="s-sub">Classificació</span>${top.map((p,i)=>`<div><span>${i+1}. ${esc(p.nick)}</span><span>${p.score}</span></div>`).join("")}</div>`, M({size:"260px", anim:good?"cheer":"sad", mood:good?"":"sad"})));
}
async function hostEnd(){
  G.phase="end"; veil(.6);
  const roster = {}; (await FB.list(`games/${G.code}/roster`)).forEach(r=>roster[r.id]=r);
  const n = G.graded, ps = Object.values(G.players);
  const ops = !n ? [] : ps.map(p=>({type:"add", coll:"results", data:{owner:S.user.uid, gameCode:G.code, date:FB.now(), quizId:G.quiz.id, title:G.title, materia:G.quiz.materia, tema:G.quiz.tema, grupo:G.grupo, total:n, ...(G.exam?{exam:true, fsOut:p.fsOut||0}:{}),
    email:roster[p.uid]?.email||"", name:roster[p.uid]?.name||p.nick, nick:p.nick, correct:p.correct, points:p.score, ...logOf(p.uid), ...(G.quiz.repas?{repas:true}:{})}}));
  ops.push({type:"update", path:"games/"+G.code, data:{phase:"end"}});
  try{ await FB.batch(ops); }catch(e){ toast("No s’han pogut desar les notes: "+e.message); }
  loadRecords(["owner","==",S.user.uid]).catch(()=>{});
  const rk = [...ps].sort((a,b)=>b.score-a.score || b.correct-a.correct || a.nick.localeCompare(b.nick));
  if(G.exam){ paint(`<div class="center">${M({size:"150px", anim:"cheer"})}</div>
    <h1 class="s-title">Examen acabat</h1>
    <div class="mid"><h2 style="font-family:var(--font-display)">Notes desades</h2><button class="s-btn" data-action="gonotas">Anar a Notes</button></div>
    <div class="s-table"><table><thead><tr><th>Jugador</th><th>Alumne/a</th><th class="num">Sortides</th><th class="num">Encerts</th><th>Nota</th></tr></thead><tbody>
    ${rk.map(p=>`<tr><td><b>${esc(p.nick)}</b></td><td>${esc(roster[p.uid]?.name||"")}</td><td class="num">${p.fsOut?`⚠️ ${p.fsOut}`:"0"}</td><td class="num">${p.correct} / ${n}</td><td>${n?gradeHTML(gradeOf(p.correct,n)):"—"}</td></tr>`).join("")}</tbody></table></div>
    <p class="s-sub center" style="font-size:.85rem">«Sortides»: quantes vegades cada alumne ha sortit de la pantalla completa o de l'examen.</p>`); return; }
  paint(`<div class="pod-show" id="podshow">
    <div class="pod-head"><div id="podm">${M({size:"130px", anim:"drum"})}</div><h1 class="s-title" id="podtit">Qui guanyarà?</h1></div>
    ${podiumHTML(rk)}
    <div class="center"><button class="sbtn pod-skip" data-action="podskip">Saltar animació ⏭</button></div></div>
    <div class="pod-rest">
    <div class="mid"><h2 style="font-family:var(--font-display)">${n?"Notes desades":"Només hi havia enquestes: no es desen notes"}</h2><button class="s-btn" data-action="gonotas">Anar a Notes</button></div>
    <div class="s-table"><table><thead><tr><th>Jugador</th><th>Alumne/a</th><th class="num">Encerts</th><th class="num">Punts</th><th>Nota</th></tr></thead><tbody>
    ${rk.map(p=>`<tr><td><b>${esc(p.nick)}</b></td><td>${esc(roster[p.uid]?.name||"")}</td><td class="num">${p.correct} / ${n}</td><td class="num">${p.score}</td><td>${n?gradeHTML(gradeOf(p.correct,n)):"—"}</td></tr>`).join("")}</tbody></table></div></div>`);
  podiumShow(rk);
}

/* ---------- final podium: 3r, 2n, redoble i 1r amb confeti ---------- */
function podiumHTML(rk){
  const pod = [rk[1],rk[0],rk[2]], hs=[110,150,80], cols=["var(--a2)","var(--a3)","var(--a1)"], pl=[2,1,3], medal=["🥈","🥇","🥉"];
  return `<div class="podium">${pod.map((p,i)=>p?`<div class="p" data-pl="${pl[i]}">${pl[i]===1?`<span class="crown" aria-hidden="true">👑</span>`:""}
    <span class="nm">${medal[i]} ${esc(p.nick)}</span><span class="pts">${p.score} pts</span>
    <div class="blk" style="--h:${hs[i]}px;background:${cols[i]}"><span class="q" aria-hidden="true">?</span><span class="n">${pl[i]}</span></div></div>`:"").join("")}</div>`;
}
function podiumShow(rk){
  const box = $("#podshow"); if(!box) return;
  const T = G.podT = [], at = (ms, f)=>T.push(setTimeout(()=>{ if(G && G.phase==="end" && document.contains(box)) f(); }, ms));
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const show = pl=>{ const el = box.querySelector(`.p[data-pl="${pl}"]`); if(el){ el.classList.add("up"); Music.sfx("step"+pl); } };
  Music.stop();
  // Sense jugadors o amb «menys moviment» activat: directament al final
  if(!rk.length || reduce){ podiumFinish(rk, true); return; }
  let t = 700;
  if(rk[2]){ at(t, ()=>show(3)); t += 1500; }
  if(rk[1]){ at(t, ()=>show(2)); t += 1400; }
  at(t, ()=>{ box.classList.add("drumroll"); Music.sfx("drum"); });
  at(t + 2300, ()=>podiumFinish(rk));
}
function podiumFinish(rk, quiet){
  const box = $("#podshow"); if(!box || box.classList.contains("done")) return;
  (G.podT||[]).forEach(clearTimeout); G.podT = [];
  box.classList.remove("drumroll"); box.classList.add("done");
  box.querySelectorAll(".p").forEach(el=>el.classList.add("up"));
  const m = $("#podm"); if(m) m.innerHTML = M({size:"150px", anim:"cheer", trophy:true});
  const tit = $("#podtit"); if(tit) tit.innerHTML = rk[0] ? `Guanya <span class="win">${esc(rk[0].nick)}</span>!` : "Fi de la partida!";
  if(!rk[0]) return;
  if(!quiet) Music.sfx("fanfare");
  confetti(quiet ? 60 : 160);
  // La música del podi comença quan acaba la fanfàrria
  G.podT.push(setTimeout(()=>{ if(G && G.phase==="end" && G.mode!=="player") playMoment("podium"); }, 3200));
}
/* Pluja de confeti sobre l'escenari; s'esborra sola */
function confetti(n){
  const st = $("#stage"); if(!st || st.hidden) return;
  const cols = ["#ff3ea5","#21d8de","#f9c80e","#8a6bff","#ff5a36","#9be15d","#ffffff"];
  const layer = document.createElement("div"); layer.className = "confetti"; layer.setAttribute("aria-hidden","true");
  let h = "";
  for(let i=0;i<n;i++){
    const w = 6 + Math.random()*8, round = Math.random()<.3;
    h += `<i style="left:${Math.random()*100}%;width:${w}px;height:${round?w:w*1.7}px;background:${cols[i%cols.length]};${round?"border-radius:50%;":""}--dx:${(Math.random()*2-1)*120}px;--r:${(Math.random()<.5?-1:1)*(360+Math.random()*720)}deg;animation-duration:${2.6+Math.random()*2.6}s;animation-delay:${Math.random()*(n>100?1.6:.6)}s"></i>`;
  }
  layer.innerHTML = h; st.appendChild(layer);
  setTimeout(()=>layer.remove(), 7500);
}

/* ---------- exam mode: every student gets their own random order and goes at their own pace ---------- */
async function examHostStart(){
  if(G.phase!=="lobby") return;
  G.phase="exam"; G.exAns={};
  await FB.update("games/"+G.code, {phase:"exam", examStart:FB.now()});
  veil(.82); paintExamHost(); playMoment("game");
  G.unsubs.push(FB.watchColl(`games/${G.code}/answers`, null, docs=>{ docs.forEach(d=>{ G.exAns[d.id]=d; }); updateExamHost(); }));
}
function paintExamHost(){
  paint(QWRAP(`<div class="center"><span class="pill">📝 Mode examen</span></div><h1 class="s-title">${esc(G.title)}</h1>
    <div class="mid"><div class="center"><div class="bigcode" id="exdone" style="font-size:2.6rem;letter-spacing:0">0 / 0</div><span class="s-sub">han acabat</span></div>
      <button class="s-btn" data-action="examend" id="examend">Acabar l'examen</button></div>
    <p class="s-sub center">Els alumnes que arribin tard encara poden entrar amb el codi <b>${G.code}</b>.</p>
    <div class="rank" id="exlist"></div>`));
  updateExamHost();
}
function examProgress(){
  const n = {}; Object.values(G.exAns||{}).forEach(a=>{ n[a.uid]=(n[a.uid]||0)+1; });
  return Object.values(G.players).map(p=>({p, n:Math.min(G.total, n[p.uid]||0)}));
}
function updateExamHost(){
  const box=$("#exlist"); if(!box || G.phase!=="exam") return;
  const rows = examProgress().sort((a,b)=>a.p.nick.localeCompare(b.p.nick)), done = rows.filter(r=>r.n>=G.total).length;
  $("#exdone").textContent = `${done} / ${rows.length}`;
  box.innerHTML = rows.length ? rows.map(r=>`<div><span>${r.n>=G.total?"✅ ":""}${esc(r.p.nick)}${r.p.fsOut?` <span title="Vegades que ha sortit de l'examen">⚠️ ha sortit ${r.p.fsOut} ${r.p.fsOut===1?"cop":"cops"}</span>`:""}</span><span>${r.n} / ${G.total}</span></div>`).join("") : `<div><span>Encara no hi ha ningú</span><span></span></div>`;
}
async function examHostEnd(b){
  if(G.phase!=="exam") return;
  const left = examProgress().filter(r=>r.n<G.total).length;
  if(left && !b.dataset.confirm){ b.dataset.confirm="1"; b.textContent = `${left} ${left===1?"alumne no ha":"alumnes no han"} acabat. Prem un altre cop per acabar`; return; }
  G.phase="grading"; b.disabled = true; b.textContent = "Corregint…";
  await new Promise(r=>setTimeout(r, 900)); // let the last answers arrive
  Object.values(G.players).forEach(p=>{ p.correct=0; p.score=0; });
  Object.values(G.exAns).forEach(a=>{ const p=G.players[a.uid], q=G.pub[a.qi]; if(p && q && isRight(qType(q), G.keys[a.qi], a)) p.correct++; });
  try{ await FB.batch(Object.values(G.players).map(p=>({type:"update", path:`games/${G.code}/players/${p.uid}`, data:{score:0, correct:p.correct}}))); }
  catch(e){ toast("No s’ha pogut desar: "+e.message); }
  return hostEnd();
}
// A number from a text, to give each student (and each question) the same random order if they reload the page
function seedOf(str){ let h=2166136261; for(let i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,16777619); } return h>>>0; }
function permOf(n, R){ const p=[...Array(n).keys()]; for(let i=n-1;i>0;i--){ const j=Math.floor(R()*(i+1)); [p[i],p[j]]=[p[j],p[i]]; } return p; }
// The question as this student sees it (answers in their own order) and how to turn their answer back
function examView(q, seed){
  const t = qType(q), R = rng(seed);
  if(t==="match"){ const L=permOf(q.left.length,R), Rt=permOf(q.right.length,R); return {q:{...q, left:L.map(i=>q.left[i]), right:Rt.map(i=>q.right[i])}, L, Rt}; }
  if(t==="order"){ const P=permOf(q.items.length,R); return {q:{...q, items:P.map(i=>q.items[i])}, P}; }
  if(t==="quiz" || t==="multi" || t==="poll"){ const P=permOf(q.answers.length,R); return {q:{...q, answers:P.map(i=>q.answers[i])}, P}; }
  return {q, P:null}; // true/false and typed answers keep their order
}
function examBack(t, m, a){
  if(t==="match" && a.val){ const v=[]; a.val.forEach((k,i)=>{ v[m.L[i]] = m.Rt[k]; }); return {...a, val:v}; }
  if(t==="order" && a.val) return {...a, val:a.val.map(k=>m.P[k])};
  if(t==="multi" && m.P){ let mask=0; m.P.forEach((orig,j)=>{ if(a.choice & (1<<j)) mask |= 1<<orig; }); return {...a, choice:mask}; }
  if((t==="quiz" || t==="poll") && m.P) return {...a, choice:m.P[a.choice]};
  return a;
}
async function examPlayerStart(){
  if(G.phase!=="lobby") return; G.phase="exam";
  try{ (await FB.list(`games/${G.code}/answers`, ["uid","==",S.user.uid])).forEach(a=>{ G.my[a.qi]=a; }); }catch(e){ console.warn(e); }
  G.order = permOf(G.total, rng(seedOf(G.code+"|"+S.user.uid)));
  examNext();
}
function examNext(){
  if(!G || G.phase!=="exam") return;
  const k = G.order.findIndex(i=>G.my[i]==null);
  if(k<0){ G.exq=null; return paintExamDone(); }
  G.pos = k; G.qi = G.order[k];
  const v = examView(G.questions[G.qi], seedOf(G.code+"|"+S.user.uid+"|"+G.qi)); G.exq = v.q; G.exmap = v; G.sending = false;
  if(examNeedsFs()) return paintFsGate();
  const q = G.exq; resetSel(q); veil(.82);
  paint(QWRAP(`<div class="mid"><span class="pill" style="background:var(--s-panel);border:1px solid var(--s-line);padding:6px 12px;border-radius:999px;font-weight:700">Pregunta ${k+1} de ${G.total}</span>${typePill(q)}</div>
    <h1 class="s-title">${esc(q.text)}</h1>
    ${q.img?imgTag(q.img, 'class="qimg" alt=""'):""}
    <div id="ansbox" class="stack" style="gap:12px">${answerUI(q)}</div>
    <p class="s-sub center" style="font-size:.85rem">Quan envies una resposta ja no la podràs canviar.</p>`));
  if(qType(q)==="type") focusIfMouse("#typein");
}
/* Pantalla completa obligatòria a l'examen (on el dispositiu la permet: Chromebooks i ordinadors; a l'iPhone no existeix).
   Cada vegada que un alumne en surt, o canvia de pestanya o d'aplicació, es compta i el professor/a ho veu. */
const examActive = () => G && G.mode==="player" && G.exam && G.phase==="exam" && G.exq;
const examNeedsFs = () => fsOK() && !fsEl();
function paintFsGate(){
  paint(`<div class="joinbox">${M({size:"120px", anim:"float"})}<h2 class="s-title" style="font-size:1.6rem">📝 Posa la pantalla completa</h2>
    <p class="s-sub">L'examen només es pot fer a pantalla completa. Si en surts, el teu professor/a ho veurà.</p>
    <button class="s-btn" data-action="fullscreen" style="align-self:center">⛶ Pantalla completa</button></div>`);
}
function examLeft(){
  if(!examActive()) return;
  G.fsOut = (G.fsOut ?? G.me.fsOut ?? 0) + 1;
  FB.update(`games/${G.code}/players/${S.user.uid}`, {fsOut:G.fsOut}).catch(e=>console.warn(e));
}
function examFsChange(){
  if(!examActive()) return;
  if(fsEl()){ if(!$("#ansbox")) examNext(); }
  else { examLeft(); paintFsGate(); }
}
document.addEventListener("visibilitychange", ()=>{ if(document.hidden && examActive() && !examNeedsFs()) examLeft(); });
function paintExamDone(){
  paint(`<div class="joinbox">${M({size:"130px", anim:"cheer"})}<h2 class="s-title" style="font-size:1.6rem">Examen entregat!</h2><p class="s-sub">Has respost totes les preguntes. Quan el teu professor/a acabi l'examen, veuràs la teva nota aquí.</p></div>`);
}
async function examAnswer(a){
  if(G.phase!=="exam" || !G.exq || G.sending || G.my[G.qi]!=null) return;
  const qi = G.qi, t = qType(G.exq), orig = examBack(t, G.exmap, a);
  G.sending = true; const box=$("#ansbox"); if(box) box.style.opacity=.5;
  const doc = {uid:S.user.uid, qi, choice:orig.choice, at:FB.now()};
  if(orig.val) doc.val = orig.val; if(orig.text!=null) doc.text = orig.text;
  try{ await FB.set(`games/${G.code}/answers/${qi}_${S.user.uid}`, doc); G.my[qi] = orig; Music.sfx("join"); examNext(); }
  catch(e){ console.error(e); G.sending = false; if(box) box.style.opacity=1;
    if(G.phase==="exam") toast("No s'ha pogut enviar la resposta. Comprova el wifi i torna-ho a provar."); }
}

/* ---------- player (student device) ---------- */
async function playerJoin(code, nick){
  const uidv = S.user.uid;
  await FB.set(`games/${code}/players/${uidv}`, {nick, score:0, correct:0});
  await FB.set(`games/${code}/roster/${uidv}`, {nick, name:S.user.name, email:S.user.email});
  playerOpen(code, nick);
}
function playerOpen(code, nick){
  const g = S.pendingGame; S.pendingGame = null;
  G = {mode:"player", exam:g.mode==="exam", code, nick, title:g.title, total:g.total, graded:g.graded ?? g.total, custom:g.custom, questions:g.questions, qi:-1, phase:"lobby", my:{}, me:{score:0, correct:0}, unsubs:[]};
  openStage(g.custom); veil(.25); paintPlayerLobby(0);
  G.unsubs.push(FB.watchDoc(`games/${code}/players/${S.user.uid}`, d=>{
    if(!d){ if(G.phase!=="end" && G.phase!=="closed") playerKicked(); return; }
    G.me = d; }));
  G.unsubs.push(FB.watchColl(`games/${code}/players`, null, docs=>{ G.count = docs.length; G.board = docs; if(G.phase==="lobby") paintPlayerLobby(docs.length); else updPos(); }));
  G.unsubs.push(FB.watchDoc("games/"+code, d=>{ if(d) playerState(d); }));
}
/* Alumne expulsat: pot demanar tornar a entrar, però només entra si el professor/a hi està d'acord. */
function playerKicked(){
  stopGame(); G.unsubs = []; G.phase = "kicked"; G.req = "none";
  const code = G.code, uid = S.user.uid; let had = false;
  G.unsubs.push(FB.watchDoc(`games/${code}/requests/${uid}`, d=>{
    if(!G || G.phase!=="kicked") return;
    if(d){ had = true; G.req = "wait"; } else if(had){ had = false; G.req = "no"; }
    paintKicked();
  }));
  G.unsubs.push(FB.watchDoc(`games/${code}/players/${uid}`, async d=>{
    if(!d || !G || G.phase!=="kicked") return;
    const g = await FB.get("games/"+code); if(!g || !G || G.phase!=="kicked") return;
    stopGame(); S.pendingGame = {...g, code, custom:normCustom(g.custom)}; playerOpen(code, d.nick); toast("Ja tornes a ser a la partida!");
  }));
  G.unsubs.push(FB.watchDoc("games/"+code, d=>{
    if(G && G.phase==="kicked" && (!d || d.phase==="closed" || d.phase==="end")){ stopGame(); G.phase="closed"; paint(`<div class="joinbox"><h2 class="s-title">La partida s’ha acabat</h2></div>`); }
  }));
  paintKicked();
}
function paintKicked(){
  const r = G.req;
  paint(`<div class="joinbox">${M({size:"130px"})}<h2 class="s-title" style="font-size:1.5rem">${r==="wait"?"Esperant el teu professor/a…":"T’han tret de la partida"}</h2>
    <p class="s-sub">${r==="wait"?"Ja li has demanat tornar a entrar. Quan et deixi, tornaràs a la partida tu sol/a.":r==="no"?"El teu professor/a no t’ha deixat tornar a entrar. Si vols, li pots tornar a demanar.":"Si vols tornar a jugar, demana-ho. Només hi tornaràs si el teu professor/a t’hi deixa."}</p>
    ${r==="wait"?"":`<button class="s-btn" data-action="askback">🙋 Demanar per tornar a entrar</button>`}</div>`);
}
function playerKickedOpen(g, code, k){
  G = {mode:"player", exam:g.mode==="exam", code, nick:k.nick, title:g.title, total:g.total, custom:normCustom(g.custom), qi:-1, phase:"kicked", my:{}, me:{}, unsubs:[]};
  openStage(G.custom); veil(.25); playerKicked();
}
function paintPlayerLobby(n){
  paint(`<div class="lobby"><div class="lobby-m"><div class="bubble">Ja hi ets, ${esc(G.nick)}!</div>${M({size:"190px", anim:"moon"})}</div>
    <div class="joinbox"><h2 class="s-title" style="font-size:1.6rem">${G.exam?"Espera que comenci l’examen":"Espera que comenci la partida"}</h2>${G.exam?`<p class="s-sub">📝 Mode examen: cada alumne té les preguntes en un ordre diferent. Ves al teu ritme.</p>`:""}<p class="s-sub">${n} ${n===1?"jugador":"jugadors"} a la sala</p></div></div>`);
}
function playerState(d){
  if(d.phase==="closed"){ stopGame(); G.phase="closed"; paint(`<div class="joinbox"><h2 class="s-title">La partida s’ha tancat</h2></div>`); return; }
  if(d.phase==="exam"){ if(G.exam && G.phase==="lobby") examPlayerStart(); return; }
  if(d.phase==="question" && (G.phase!=="question" || G.qi!==d.qi)){ G.phase="question"; G.qi=d.qi; G.qStartLocal = Date.now(); playerQuestion(); }
  else if(d.phase==="reveal" && G.phase!=="reveal"){ G.phase="reveal"; playerReveal(d.reveal); }
  else if(d.phase==="end" && G.phase!=="end"){ G.phase="end"; playerEnd(); }
}
/* answering, shared by students and the teacher's preview */
const curQ = () => (G.exam && G.exq) || G.questions[G.qi];
function resetSel(q){ G.sel = {set:[], pick:(q.left||[]).map(()=>null), cur:0, seq:[]}; }
// The part of the screen where the student answers (redrawn on every tap)
function answerUI(q){
  const t = qType(q), s = G.sel;
  if(t==="type") return `<div class="typebox"><input id="typein" class="typein" maxlength="60" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="send" placeholder="Escriu la teva resposta" aria-label="La teva resposta"><button class="s-btn" data-action="send">Enviar</button></div>`;
  if(t==="multi") return `<p class="s-sub">Toca totes les que siguin correctes i prem Enviar</p>
    <div class="answers">${q.answers.map((a,j)=>{ const on=s.set.includes(j); return a?`<button class="answer a${j} ${on?"sel":""}" data-action="mpick" data-j="${j}" aria-pressed="${on}"><span class="lt">${on?"✓":"ABCD"[j]}</span>${esc(a)}</button>`:""; }).join("")}</div>
    <div class="center"><button class="s-btn" data-action="send" ${s.set.length?"":"disabled"}>Enviar</button></div>
    <p class="keyhint">Amb el teclat: A, B, C o D per marcar i Intro per enviar</p>`;
  if(t==="match"){ const done = s.pick.every(v=>v!=null);
    return `<p class="s-sub">${done?"Fet! Prem Enviar, o toca una parella per canviar-la":"Toca el número marcat i després la seva parella de la dreta"}</p>
    <div class="match-g play"><div class="mcol">${q.left.map((L,i)=>`<button class="mitem ${s.cur===i?"cur":""} ${s.pick[i]!=null?"done c"+i:""}" data-action="mleft" data-i="${i}"><span class="mn">${i+1}</span>${L.img?imgTag(L.img,'class="mimg" alt=""'):""}${L.t?`<span>${esc(L.t)}</span>`:""}</button>`).join("")}</div>
      <div class="mcol">${q.right.map((r,k)=>{ const i=s.pick.indexOf(k); return `<button class="mitem ${i>=0?"done c"+i:""}" data-action="mright" data-k="${k}">${i>=0?`<span class="mn">${i+1}</span>`:`<span class="mn empty"></span>`}<span>${esc(r)}</span></button>`; }).join("")}</div></div>
    <div class="center"><button class="s-btn" data-action="send" ${done?"":"disabled"}>Enviar</button></div>`; }
  if(t==="order"){ const done = s.seq.length===q.items.length;
    return `<p class="s-sub">${done?"Fet! Prem Enviar, o toca’n un per treure’l":"Toca els elements en l’ordre correcte, començant pel primer"}</p>
    <div class="ord play">${q.items.map((it,k)=>{ const p=s.seq.indexOf(k); return `<button class="oitem ${p>=0?"done":""}" data-action="opick" data-k="${k}"><span class="mn ${p>=0?"":"empty"}">${p>=0?p+1:""}</span><span>${esc(it)}</span></button>`; }).join("")}</div>
    <div class="center row" style="justify-content:center"><button class="s-btn ghost" data-action="oreset" ${s.seq.length?"":"disabled"}>Tornar a començar</button><button class="s-btn" data-action="send" ${done?"":"disabled"}>Enviar</button></div>`; }
  return `<div class="answers">${q.answers.map((a,j)=>a?`<button class="answer a${j}" data-action="pick" data-j="${j}"><span class="lt">${LETTERS(t,j)}</span>${esc(a)}</button>`:"").join("")}</div>
    <p class="keyhint">${t==="tf"?"Amb el teclat: V = vertader, F = fals":"Amb el teclat: prem A, B, C o D"}</p>`;
}
function paintAnswerUI(){ const box=$("#ansbox"); if(box && G.sel) box.innerHTML = answerUI(curQ()); }
function questionScreen(q, score){
  resetSel(q);
  paint(QWRAP(`<div class="mid"><div class="timer" id="tm">${q.time}</div>${typePill(q)}<span class="pill" style="background:var(--s-panel);border:1px solid var(--s-line);padding:6px 12px;border-radius:999px;font-weight:700">${score} pts</span></div>
    <h1 class="s-title">${esc(q.text)}</h1>
    ${q.img?imgTag(q.img, 'class="qimg" alt=""'):""}
    <div id="ansbox" class="stack" style="gap:12px">${answerUI(q)}</div>`));
  if(qType(q)==="type") focusIfMouse("#typein");
}
function selTap(action, n){ // taps that build an answer before sending it
  const q = curQ(), s = G.sel; if(!q || !s) return;
  if(action==="mpick"){ const i=s.set.indexOf(n); if(i>=0) s.set.splice(i,1); else s.set.push(n); }
  if(action==="mleft"){ s.pick[n] = null; s.cur = n; }
  if(action==="mright"){
    const owner = s.pick.indexOf(n);
    if(s.cur==null || s.cur<0){ if(owner>=0){ s.pick[owner]=null; s.cur=owner; } }
    else { if(owner>=0) s.pick[owner] = null; s.pick[s.cur] = n; }
    if(s.cur!=null && s.pick[s.cur]!=null){ const next = s.pick.findIndex(v=>v==null); s.cur = next; }
  }
  if(action==="opick"){ const p=s.seq.indexOf(n); if(p>=0) s.seq.splice(p,1); else s.seq.push(n); }
  if(action==="oreset") s.seq = [];
  paintAnswerUI();
}
function sendAnswer(){
  const q = curQ(), t = qType(q), s = G.sel; if(!q || !s) return;
  let a;
  if(t==="multi"){ if(!s.set.length) return; a = {choice:s.set.reduce((m,j)=>m|(1<<j),0)}; }
  else if(t==="match"){ if(s.pick.some(v=>v==null)) return; a = {choice:0, val:[...s.pick]}; }
  else if(t==="order"){ if(s.seq.length!==q.items.length) return; a = {choice:0, val:[...s.seq]}; }
  else if(t==="type"){ const v = ($("#typein")?.value||"").trim(); if(!v){ toast("Escriu la teva resposta abans d’enviar."); $("#typein")?.focus(); return; } a = {choice:0, text:v.slice(0,60)}; }
  else return;
  submitAnswer(a);
}
function submitAnswer(a){ if(!G) return; if(G.exam && G.mode==="player") examAnswer(a); else if(G.mode==="solo") soloAnswer(a); else if(G.mode==="player") playerAnswer(a); }
function playerQuestion(){
  clearInterval(G.timer); const q = curQ(); veil(.82);
  if(G.my[G.qi]!=null) return paintWaiting();
  questionScreen(q, G.me.score||0);
  G.timer = setInterval(()=>{ const left=Math.max(0,Math.ceil(q.time-(Date.now()-G.qStartLocal)/1000)); const tm=$("#tm"); if(tm) tm.textContent=left; if(left<=0){ clearInterval(G.timer); if(G.my[G.qi]==null){ G.my[G.qi]={timeout:true}; paintWaiting("S’ha acabat el temps!"); } } }, 200);
}
function paintWaiting(msg){ paint(`<div class="joinbox">${M({size:"220px", anim:"float"})}<h2 class="s-title" style="font-size:1.6rem">${msg||"Resposta enviada!"}</h2>${posHTML()}<p class="s-sub">Mira la pantalla de classe…</p></div>`); }
/* Posició a la classificació general: es veu després de contestar i s'actualitza sola quan canvien els punts */
function myPos(){
  const b = G && G.board || [], me = b.find(p=>p.id===S.user.uid), sc = me ? (me.score||0) : (G.me.score||0);
  if(!b.length || !b.some(p=>(p.score||0)>0)) return null; // encara no ha puntuat ningú
  return {pos: 1 + b.filter(p=>p.id!==S.user.uid && (p.score||0) > sc).length, n: b.length};
}
function posInner(){ const r = myPos(); if(!r) return "";
  return `${r.pos<=3?["🥇","🥈","🥉"][r.pos-1]:"🏁"} Vas en la posició <b>${r.pos}</b> de ${r.n}`; }
function posHTML(){ const t = posInner(); return `<div class="mypos" id="mypos"${t?"":" hidden"}>${t}</div>`; }
function updPos(){ const el = $("#mypos"); if(!el) return; const t = posInner(); el.innerHTML = t; el.hidden = !t; }
async function playerAnswer(a){
  if(G.phase!=="question" || G.my[G.qi]!=null) return;
  G.my[G.qi] = a; clearInterval(G.timer); paintWaiting();
  const doc = {uid:S.user.uid, qi:G.qi, choice:a.choice, at:FB.now()};
  if(a.val) doc.val = a.val; if(a.text!=null) doc.text = a.text;
  try{ await FB.set(`games/${G.code}/answers/${G.qi}_${S.user.uid}`, doc); }
  catch(e){ paintWaiting("No ha arribat a temps"); }
}
function feedbackHTML(q, key, mine, extra){
  const t = qType(q);
  if(t==="poll") return `<div class="fb good">${M({size:"220px", anim:"cheer"})}<div class="big">${mine && !mine.timeout?"Vot registrat!":"Enquesta"}</div><div>Aquesta pregunta no compta per a la nota.</div>${extra||""}</div>`;
  const ok = isRight(t, key, mine);
  return `<div class="fb ${ok?"good":"badf"}">${M({size:"220px", anim:ok?"cheer":"sad", mood:ok?"":"sad"})}<div class="big">${ok?"Correcte!":!mine||mine.timeout?"S’ha acabat el temps!":"No era això"}</div>
    ${ok?"":`<div>La resposta correcta era:<br><b>${rightHTML(q, key)}</b></div>`}${extra||""}</div>`;
}
function playerReveal(r){
  clearInterval(G.timer); if(!r) return; const q = G.questions[r.qi]; const mine = G.my[r.qi]; const t = qType(q);
  const ok = isRight(t, r, mine);
  Music.sfx(t==="poll"||ok?"ok":"bad"); veil(.45);
  setTimeout(()=>{ if(G && G.phase==="reveal") paint(feedbackHTML(q, r, mine, `<div>${ok?"Continua així! ":""}Portes <b>${G.me.score||0}</b> punts</div>${posHTML()}`)); }, 400);
}
function playerEnd(){
  stopGame(); Music.sfx("end"); veil(.35);
  setTimeout(()=>{ const n = G.graded, c = G.me.correct||0, g = gradeOf(c,n);
    if(!n){ paint(`<div class="center">${M({size:"150px", anim:"cheer"})}</div><h1 class="s-title">Gràcies per participar!</h1><div class="center"><button class="s-btn" data-action="closestage">Sortir</button></div>`); return; }
    const me = G.me.score||0, pos = 1 + (G.board||[]).filter(p=>p.id!==S.user.uid && (p.score||0) > me).length, top = me>0 && pos<=3;
    paint(`<div class="center">${M({size:"150px", anim:g>=2||top?"cheer":"sad", mood:g>=2||top?"":"sad", trophy:g===4||(top && pos===1)})}</div>
    ${top?`<div class="podpos p${pos}">${["🥇","🥈","🥉"][pos-1]} Has quedat ${["1r","2n","3r"][pos-1]}!</div>`:""}
    <h1 class="s-title">${g>=2?"Ben fet!":"Toca repassar una mica!"}</h1>
    <div class="joinbox"><div class="bigcode" style="font-size:4rem;letter-spacing:0">${c} / ${n}</div><p>${G.exam?"encerts":`encerts · ${G.me.score||0} punts`}</p>
      <div style="font-size:1.3rem">${gradeHTML(g)}</div><p class="s-sub">${GRADE_NAME[g]}</p></div>
    <div class="center"><button class="s-btn" data-action="gomisnotas">Veure les meves notes</button></div>`);
    if(top || g>=2) confetti(top ? 120 : 50); }, 800);
}

/* ---------- local preview for the teacher (nothing is saved) ---------- */
function soloStart(quiz){
  const play = buildPlay(quiz);
  G = {mode:"solo", quiz, questions:play.pub, keys:play.keys, title:quiz.title, total:quiz.questions.length, graded:gradedCount(quiz.questions), custom:quiz.custom, qi:-1, phase:"q", score:0, correct:0, nick:"Previsualització"};
  openStage(quiz.custom); soloNext();
}
function soloNext(){
  G.qi++; if(G.qi >= G.total) return soloEnd();
  const q = curQ(); G.phase="q"; G.t0 = Date.now(); veil(.82);
  questionScreen(q, G.score); playMoment("game");
  G.timer = setInterval(()=>{ const left=Math.max(0,Math.ceil(q.time-(Date.now()-G.t0)/1000)); const tm=$("#tm"); if(tm) tm.textContent=left; if(left<=0) soloAnswer({timeout:true}); }, 200);
}
function soloAnswer(a){
  if(G.phase!=="q") return; clearInterval(G.timer); G.phase="fb";
  const q = curQ(), t = qType(q), key = G.keys[G.qi]; const ok = isRight(t, key, a); let p=0; if(ok){ p=pts(Date.now()-G.t0, q.time); G.score+=p; G.correct++; }
  Music.sfx(t==="poll"||ok?"ok":"bad"); veil(.45);
  paint(`${feedbackHTML(q, key, a, ok?`<div>+${p} punts</div>`:"")}
    <div class="center"><button class="s-btn" data-action="solonext">${G.qi+1<G.total?"Següent":"Veure el resultat"}</button></div>`);
}
function soloEnd(){
  G.phase="end"; Music.sfx("end"); veil(.35); const n=G.graded, g=gradeOf(G.correct,n);
  paint(`<div class="center">${M({size:"150px", anim:"cheer", trophy:n&&g===4})}</div><h1 class="s-title">Previsualització acabada</h1>
    <div class="joinbox"><div class="bigcode" style="font-size:4rem;letter-spacing:0">${G.correct} / ${n}</div>${n?`<div style="font-size:1.3rem">${gradeHTML(g)}</div>`:""}<p class="s-sub">A la previsualització no es desa cap nota.</p></div>
    <div class="center"><button class="s-btn" data-action="closestage">Tornar a l’editor</button></div>`);
}

/* ---------- events ---------- */
const run = (p, ok) => Promise.resolve(p).then(()=>{ if(ok) toast(ok); }).catch(e=>{ console.error(e); toast("Alguna cosa ha fallat: "+(e.message||e)); });
let saveTimer = null;
function saveSoon(){ clearTimeout(saveTimer); saveTimer = setTimeout(save, 800); }
document.addEventListener("click", e=>{
  if(!Music.ctx || Music.ctx.state!=="running") Music.ensure(); // iPad/iPhone: sound must be unlocked by a tap
  const b = e.target.closest("[data-action]"); if(!b) return;
  const a = b.dataset.action, id = b.dataset.id;
  const findQ = () => quizzes.find(q=>q.id===id);
  switch(a){
    case "role": setRole(b.dataset.v); break;
    case "tab": S.view = b.dataset.v; S.draft=null; Music.stop(); render(); window.scrollTo(0,0);
      if(S.view==="notas" || S.view==="grupos" || S.view==="repas") run(loadRecords(["owner","==",S.user.uid]).then(render));
      if(S.view==="misnotas") run(loadRecords(["email","==",S.user.email]).then(render));
      break;
    case "new": S.draft = {id:genId(), title:"", materia:"", tema:"", curso:"1r ESO", custom:packCustom("pizarra"), questions:[newQuestion()], _isNew:true}; S.view="editor"; render(); break;
    case "edit": { const q=JSON.parse(JSON.stringify(findQ())); q.questions = q.questions.map(fillQ); S.draft=q; S.view="editor"; render(); window.scrollTo(0,0); break; }
    case "dup": { const q=JSON.parse(JSON.stringify(findQ())); q.id=genId(); q.title+=" (còpia)"; run(saveQuiz(q).then(()=>{ quizzes.push(q); render(); }), "Quiz duplicat"); break; }
    case "host": run(hostStart(findQ())); break;
    case "hostexam": run(hostStart(findQ(), true)); break;
    case "examend": run(examHostEnd(b)); break;
    case "cancel": Music.stop(); S.draft=null; S.view="quizzes"; render(); break;
    case "savequiz": case "previewgame": {
      const err = validateDraft(S.draft); if(err){ toast(err); break; }
      const clean = cleanDraft(S.draft);
      if(a==="previewgame"){ soloStart(clean); break; }
      b.disabled = true;
      run(saveQuiz(clean).then(()=>{ const i = quizzes.findIndex(q=>q.id===clean.id); if(i>=0) quizzes[i]=clean; else quizzes.push(clean);
        Music.stop(); S.draft=null; S.view="quizzes"; render(); toast("Quiz desat"); if(settings.entrySrc===clean.id) save(); })).finally(()=>{ b.disabled=false; });
      break; }
    case "delquiz": if(b.dataset.confirm){ const qid=S.draft.id; run(FB.del("quizzes/"+qid).then(()=>{ quizzes = quizzes.filter(q=>q.id!==qid); Object.values(settings.org).forEach(ts=>ts.forEach(t=>{ t.quizzes=t.quizzes.filter(x=>x!==qid); })); save(); S.draft=null; S.view="quizzes"; render(); }), "Quiz eliminat"); } else { b.dataset.confirm="1"; b.textContent="Torna a prémer per eliminar"; } break;
    case "qadd": { const t=b.dataset.v||"quiz"; const q=newQuestion(t); if(t==="type") q.time=30; S.draft.questions.push(q); render(); setTimeout(()=>{ const all=document.querySelectorAll(".qcard"); all[all.length-1]?.scrollIntoView({behavior:"smooth", block:"center"}); }, 30); break; }
    case "qdel": S.draft.questions.splice(+b.dataset.i,1); render(); break;
    case "qup": case "qdown": { const i=+b.dataset.i, j=a==="qup"?i-1:i+1; const qs=S.draft.questions; [qs[i],qs[j]]=[qs[j],qs[i]]; render(); break; }
    case "qimgdel": S.draft.questions[+b.dataset.i].img=null; render(); break;
    case "correct": S.draft.questions[+b.dataset.i].correct=+b.dataset.j; render(); break;
    case "mcorrect": { const c=S.draft.questions[+b.dataset.i].corrects, j=+b.dataset.j, k=c.indexOf(j); if(k>=0) c.splice(k,1); else c.push(j); render(); break; }
    case "pairadd": { const q=S.draft.questions[+b.dataset.i]; if(q.pairs.length<LIMITS.match) q.pairs.push({l:"", r:"", img:null}); render(); break; }
    case "pairdel": S.draft.questions[+b.dataset.i].pairs.splice(+b.dataset.k,1); render(); break;
    case "pimgdel": S.draft.questions[+b.dataset.i].pairs[+b.dataset.k].img=null; render(); break;
    case "itemadd": { const q=S.draft.questions[+b.dataset.i]; if(q.items.length<LIMITS.order) q.items.push(""); render(); break; }
    case "itemdel": S.draft.questions[+b.dataset.i].items.splice(+b.dataset.k,1); render(); break;
    case "itemup": case "itemdown": { const it=S.draft.questions[+b.dataset.i].items, k=+b.dataset.k, j=a==="itemup"?k-1:k+1; [it[k],it[j]]=[it[j],it[k]]; render(); break; }
    case "accadd": { const q=S.draft.questions[+b.dataset.i]; if(q.accept.length<LIMITS.type) q.accept.push(""); render(); break; }
    case "accdel": S.draft.questions[+b.dataset.i].accept.splice(+b.dataset.k,1); render(); break;
    case "asktype": { readAsk(); const l=S.ask.types, t=b.dataset.v, k=l.indexOf(t); if(k>=0){ if(l.length>1) l.splice(k,1); else toast("Deixa almenys un tipus de pregunta."); } else l.push(t); render(); break; }
    case "palette": ambTarget().palette=b.dataset.v; if(S.view==="entrada") save(); render(); break;
    case "emojidel": { const c=ambTarget(); const l=emojiList(c.emojis); l.splice(+b.dataset.i,1); c.emojis=l.join(""); if(S.view==="entrada") save(); render(); break; }
    case "emocat": S.emoCat=b.dataset.v; render(); break;
    case "emopick": { const c=ambTarget(); const l=emojiList(c.emojis); const x=b.dataset.v; const i=l.indexOf(x);
      if(i>=0) l.splice(i,1); else if(l.length>=4){ toast("Ja tens 4 emojis. Treu-ne un tocant-lo a dalt o al banc."); break; } else l.push(x);
      c.emojis=l.join(""); if(S.view==="entrada") save(); render(); break; }
    case "emojiclr": ambTarget().emojis=""; S.diyOpen=true; if(S.view==="entrada") save(); render(); break;
    case "pack": applyPack(ambTarget(), b.dataset.v); if(S.view==="entrada") save(); render(); break;
    case "listen": { Music.muted=false; const mo=b.dataset.v||"lobby", c=S.draft.custom; let v=musicChoice(c, mo);
      if(v==="none"){ Music.stop(); toast("En aquest moment no sona música"); break; }
      if(v==="auto"){ v = pickTrack(mo, S.lastListen); toast(`A l’atzar: ara sona «${TRACKS[v].name}»`); } S.lastListen = v;
      Music.play(v, null, c.musicStart);
      if(String(v).startsWith("song:") ? !Music.buffers[v.slice(5)] : !Music.buffers["t:"+v]) toast("Carregant la música…"); break; }
    case "delsong": if(b.dataset.confirm){ const sid=b.dataset.v; Music.stop(); run(deleteSong(sid).then(()=>{ if(S.draft){ const c=S.draft.custom; if(c.music==="song:"+sid) delete c.music; Object.keys(MOMENTS).forEach(mo=>{ const k="music"+mo[0].toUpperCase()+mo.slice(1); if(c[k]==="song:"+sid) c[k]="auto"; }); } render(); }), "Cançó esborrada"); } else { b.dataset.confirm="1"; b.textContent="Torna a prémer per esborrar-la"; } break;
    case "stopmusic": Music.stop(); break;
    case "copyprompt": copyText(askPrompt(readAsk()), "Petició copiada. Enganxa-la a Claude."); break;
    case "askclaude": { const a=readAsk(); if(!a.tema && !a.doc){ toast("Escriu primer el tema del qüestionari o puja els apunts."); $("#ask-tema")?.focus(); break; }
      const pr=askPrompt(a);
      const url="https://claude.ai/new?q="+encodeURIComponent(pr);
      // Always copy the request too: on iPad the Claude app (or a long request) opens Claude with an empty box, and then it is pasted
      copyText(pr, "✅ Petició copiada. Si a Claude el quadre surt buit, enganxa-la amb Ctrl+V.");
      window.open(url.length<=8000 ? url : "https://claude.ai/new", "_blank", "noopener");
      S.askSent=true; render(); $("#ask-steps")?.scrollIntoView({behavior:"smooth", block:"center"}); break; }
    case "askcopy": copyText(askPrompt(readAsk()), "✅ Petició copiada. Ara prem «Obrir Claude»."); break;
    case "askopen": window.open("https://claude.ai/new", "_blank", "noopener"); break;
    case "askdocdel": readAsk(); S.ask.doc=null; S.askSent=false; render(); break;
    case "impexample": S.importText = IMPORT_EXAMPLE; render(); break;
    case "doimport": { const r=parseImport(S.importText); if(r.error) break; const q=r.quiz;
      S.draft = {id:genId(), title:q.title||"Quiz importat", materia:q.materia||"Sense matèria", tema:q.tema||"General", curso:q.curso||"1r ESO", custom:packCustom("pizarra"), questions:q.questions.map(x=>fillQ({...x, img:null})), _isNew:true};
      S.view="editor"; S.importText=null; render(); window.scrollTo(0,0); toast("Revisa el quiz i prem Desar"); break; }
    case "ntab": S.notasTab=b.dataset.v; render(); break;
    case "delrec": S.delRec=b.dataset.v; render(); setTimeout(()=>$(".match[open] .g-del")?.scrollIntoView({block:"center", behavior:"smooth"}),30); break;
    case "canceldelrec": S.delRec=null; render(); break;
    case "dodelrec": { const r=records.find(x=>x.id===b.dataset.v); if(!r){ S.delRec=null; render(); break; }
      b.disabled = true;
      run(FB.batch(r.ids.map(id=>({type:"delete", path:"results/"+id}))).then(()=>{
        records = records.filter(x=>x!==r); S.delRec=null; render(); }).catch(e=>{ b.disabled=false; throw e; }), "Partida eliminada de les notes"); break; }
    case "addgroup": { const n=($("#newgroup").value||"").trim().replace(/\s+/g," "); if(!n) break; if(settings.groups.some(g=>g.toLowerCase()===n.toLowerCase())){ toast("Aquest grup ja existeix"); break; } settings.groups.push(n); save(); render(); toast("Grup afegit"); break; }
    case "delgroup": S.delG=b.dataset.v; S.renaming=null; render(); setTimeout(()=>$(".g-del")?.scrollIntoView({block:"center", behavior:"smooth"}),30); break;
    case "canceldelgroup": S.delG=null; render(); break;
    case "dodelgroup": case "dodelgroupnotes": { const g=b.dataset.v, withNotes = a==="dodelgroupnotes";
      const ids = withNotes ? records.filter(r=>r.grupo===g).flatMap(r=>r.ids) : [];
      b.disabled = true;
      run(FB.batch(ids.map(id=>({type:"delete", path:"results/"+id}))).then(()=>{
        if(withNotes) records = records.filter(r=>r.grupo!==g);
        settings.groups = settings.groups.filter(x=>x!==g); delete settings.org[g];
        if(settings.lastGroup===g) settings.lastGroup=""; S.delG=null; S.openG=null; save(); render(); }), withNotes?"Grup i notes eliminats":"Grup eliminat"); break; }
    case "gopen": S.openG = S.openG===b.dataset.v ? null : b.dataset.v; S.delG=null; S.renaming=null; S.renT=null; S.delT=null; render(); break;
    case "addtema": { const g=b.dataset.v, n=cleanName($("#newtema").value); if(!n) { $("#newtema").focus(); break; }
      if(temasOf(g).some(t=>t.name.toLowerCase()===n.toLowerCase())){ toast("Aquest tema ja existeix en aquest grup"); break; }
      temasOf(g).push({id:"t-"+uid(), name:n, quizzes:[]}); save(); render(); toast("Tema afegit"); break; }
    case "rentema": S.renT=b.dataset.t; S.delT=null; render(); setTimeout(()=>$("#rentema")?.focus(),30); break;
    case "cancelrentema": S.renT=null; render(); break;
    case "dorentema": { const t=temasOf(b.dataset.v).find(x=>x.id===b.dataset.t), n=cleanName($("#rentema").value); if(t && n) t.name=n; S.renT=null; save(); render(); break; }
    case "deltema": if(S.delT===b.dataset.t){ settings.org[b.dataset.v] = temasOf(b.dataset.v).filter(t=>t.id!==b.dataset.t); S.delT=null; save(); render(); toast("Tema tret (els quizzes no s’esborren)"); } else { S.delT=b.dataset.t; render(); } break;
    case "temaup": case "temadown": { const L=temasOf(b.dataset.v), i=L.findIndex(t=>t.id===b.dataset.t), j=i+(a==="temaup"?-1:1);
      if(i>=0 && j>=0 && j<L.length){ [L[i],L[j]]=[L[j],L[i]]; save(); render(); } break; }
    case "untema": { const t=temasOf(b.dataset.v).find(x=>x.id===b.dataset.t); if(t){ t.quizzes=t.quizzes.filter(x=>x!==id); save(); render(); } break; }
    case "clsadd": { const g=S.clsG, qid=S.draft.id; if(!g) break; let t;
      if(S.clsT==="new"){ const n=cleanName($("#clsnewtema")?.value); if(!n){ $("#clsnewtema")?.focus(); toast("Escriu el nom del tema"); break; }
        t = temasOf(g).find(x=>x.name.toLowerCase()===n.toLowerCase()) || (temasOf(g).push({id:"t-"+uid(), name:n, quizzes:[]}), temasOf(g)[temasOf(g).length-1]); S.clsT=t.id; }
      else t = temasOf(g).find(x=>x.id===S.clsT);
      if(!t) break; if(t.quizzes.includes(qid)){ toast("Ja és en aquest tema"); break; }
      t.quizzes.push(qid); save(); render(); toast(`Afegit a ${g} › ${t.name}`); break; }
    case "xlsgroup": run(groupSheet(b.dataset.v)); break;
    case "xlsmat": run(groupSheet(b.dataset.v, b.dataset.m)); break;
    case "seemat": S.view="notas"; S.notasTab="grupo"; S.filt={materia:(records.find(r=>r.grupo===b.dataset.v && matOf(r.materia)===b.dataset.m)||{}).materia||"", tema:"", grupo:b.dataset.v}; render(); window.scrollTo(0,0); break;
    case "qview": S.qview=b.dataset.v; try{ localStorage.setItem("qview", S.qview); }catch(e){} render(); break;
    case "hostg": settings.lastGroup=b.dataset.v; run(hostStart(findQ())); break;
    case "rengroup": S.renaming=b.dataset.v; S.delG=null; render(); setTimeout(()=>$("#rengroup")?.focus(),30); break;
    case "cancelrename": S.renaming=null; render(); break;
    case "dorename": { const old=S.renaming, n=($("#rengroup").value||"").trim().replace(/\s+/g," "); if(!n || n===old){ S.renaming=null; render(); break; }
      if(settings.groups.some(g=>g!==old && g.toLowerCase()===n.toLowerCase())){ toast("Ja hi ha un grup amb aquest nom"); break; }
      const ids = records.filter(r=>r.grupo===old).flatMap(r=>r.ids);
      run(FB.batch(ids.map(id=>({type:"update", path:"results/"+id, data:{grupo:n}}))).then(()=>{ settings.groups = settings.groups.map(g=>g===old?n:g); if(settings.org[old]){ settings.org[n]=settings.org[old]; delete settings.org[old]; } if(S.openG===old) S.openG=n; if(settings.lastGroup===old) settings.lastGroup=n; records.forEach(r=>{ if(r.grupo===old) r.grupo=n; }); S.renaming=null; save(); render(); }), "Nom del grup canviat"); break; }
    case "seegroup": S.view="notas"; S.notasTab="grupo"; S.filt={materia:"",tema:"",grupo:b.dataset.v}; render(); window.scrollTo(0,0); break;
    case "seed": { b.disabled=true; const qs = JSON.parse(JSON.stringify(SAMPLE_QUIZZES)).map(q=>({...q, id:genId(), custom:normCustom(q.custom)}));
      qs.forEach(q=>{ delete q.code; q.questions.forEach(x=>x.img=null); });
      run(Promise.all(qs.map(saveQuiz)).then(()=>{ quizzes.push(...qs); render(); }), "Quizzes d’exemple afegits"); break; }
    case "csv": copyText(buildCSV(), "Copiat. Enganxa-ho a Excel o Google Sheets"); break;
    case "login": S.loginErr=""; FB.signIn().catch(e=>{ console.error(e); S.loginErr = e.message || String(e); render(); }); break;
    case "logout": run(FB.signOut()); break;
    case "join": {
      const c = ($("#code").value||"").replace(/\D/g,"");
      if(c.length<6){ S.joinErr="El codi té 6 xifres."; render(); break; }
      b.disabled = true;
      run(FB.get("games/"+c).then(async g=>{
        if(!g || g.phase==="closed" || g.phase==="end"){ S.joinErr="No hi ha cap partida oberta amb aquest codi. Revisa la pantalla de classe."; return render(); }
        const mine = await FB.get(`games/${c}/players/${S.user.uid}`);
        S.joinErr=""; S.prefill=""; S.pendingGame = {...g, code:c};
        if(mine){ S.pendingGame.custom = normCustom(g.custom); return playerOpen(c, mine.nick); }   // rejoin after a reload
        const kicked = await FB.get(`games/${c}/kicked/${S.user.uid}`).catch(()=>null);
        if(kicked){ S.pendingGame = null; render(); return playerKickedOpen(g, c, kicked); }
        if(g.phase!=="lobby" && !(g.mode==="exam" && g.phase==="exam")){ S.pendingGame=null; S.joinErr="Aquesta partida ja ha començat. Demana al teu professor/a que la torni a llançar."; return render(); }
        S.pendingGame.custom = normCustom(g.custom); S.nickErr=""; render(); setTimeout(()=>$("#nick")?.focus(),50);
      })).finally(()=>{ b.disabled=false; });
      break; }
    case "backcode": S.pendingGame=null; S.nickErr=""; render(); break;
    case "play": {
      const n = cleanNick($("#nick").value); const g = S.pendingGame;
      b.disabled = true;
      run(FB.list(`games/${g.code}/players`).then(async ps=>{
        const err = checkNick(n, ps.filter(p=>p.id!==S.user.uid).map(p=>p.nick));
        if(err){ S.nickDraft=$("#nick").value; S.nickErr=err; render(); return $("#nick")?.focus(); }
        S.nickDraft=n; S.nickErr=""; await playerJoin(g.code, n);
      })).finally(()=>{ b.disabled=false; });
      break; }
    case "copylink": copyText(gameLink(G.code), "Enllaç copiat. Enganxa’l a Google Classroom"); break;
    case "kick": run(hostKick(b.dataset.uid), "Jugador expulsat"); break;
    case "readmit": { b.disabled = true; run(hostReadmit(b.dataset.uid), "Ha tornat a entrar"); break; }
    case "denyreq": { b.disabled = true; run(FB.del(`games/${G.code}/requests/${b.dataset.uid}`)); break; }
    case "askback": { if(!G || G.phase!=="kicked") break; b.disabled = true;
      FB.set(`games/${G.code}/requests/${S.user.uid}`, {nick:G.nick, at:FB.now()}).catch(e=>{ console.error(e); b.disabled = false; toast("No s’ha pogut enviar. Torna-ho a provar."); });
      break; }
    case "closestage":
      if(G && G.mode==="host" && G.exam && G.phase==="exam" && !b.dataset.confirm){ b.dataset.confirm="1"; b.textContent="Prem un altre cop: l’examen es tancarà sense notes"; break; }
      closeStage(); break;
    case "fullscreen": fsToggle(); break;
    case "podskip": podiumFinish(Object.values(G.players).sort((a,b)=>b.score-a.score)); break;
    case "mute": Music.muted=!Music.muted; if(Music.muted) Music.stop(); else if(G.mode!=="player"){ Music.cur = null; playMoment(G.moment||"lobby"); } b.textContent = Music.muted?"🔇 Sense so":"🔊 So"; break;
    case "hoststart": run(G.exam ? examHostStart() : hostNext()); break;
    case "hostskip": run(hostReveal()); break;
    case "hostnext": run(hostNext()); break;
    case "gonotas": closeStage(); S.view="notas"; S.notasTab="partida"; render(); run(loadRecords(["owner","==",S.user.uid]).then(render)); break;
    case "pick": submitAnswer({choice:+b.dataset.j}); break;
    case "mpick": selTap(a, +b.dataset.j); break;
    case "opick": case "mright": selTap(a, +b.dataset.k); break;
    case "oreset": selTap(a, 0); break;
    case "mleft": selTap(a, +b.dataset.i); break;
    case "send": sendAnswer(); break;
    case "solonext": soloNext(); break;
    case "gomisnotas": closeStage(); S.view="misnotas"; render(); run(loadRecords(["email","==",S.user.email]).then(render)); break;
  }
});
document.addEventListener("input", e=>{
  const t = e.target;
  if(t.dataset.bind && S.draft){ setPath(S.draft, t.dataset.bind, t.dataset.num ? +t.value : t.value); }
  if(t.dataset.amb && t.tagName==="INPUT"){ ambTarget()[t.dataset.amb]= t.type==="number" ? Math.max(0, +t.value||0) : t.value; if(S.view==="entrada") saveSoon(); updateAmbPreview(); }
  if(t.id==="imp"){ S.importText = t.value; updateImportPreview(); }
  if(t.dataset.band){ const v=Math.max(1,Math.min(100,+t.value||1)); settings.bands[+t.dataset.band]=v; settings.bands.sort((a,b)=>a-b); saveSoon(); }
  if(t.dataset.bandsn!==undefined){ S.bandsN=Math.max(1,Math.min(60,+t.value||1)); }
  if(t.id==="nick"){ const err = t.value.trim() ? checkNick(t.value) : null; const m=$("#nick-msg"); if(m){ m.className = err?"err":"hint"; m.textContent = err || NICK_HINT; } }
  if(t.id==="code"){ t.value=t.value.replace(/\D/g,"").slice(0,6); }
});
document.addEventListener("change", e=>{
  if(e.target.dataset.clsg!==undefined){ S.clsG=e.target.value; S.clsT=""; render(); return; }
  if(e.target.dataset.clst!==undefined){ S.clsT=e.target.value; render(); if(S.clsT==="new") setTimeout(()=>$("#clsnewtema")?.focus(),30); return; }
  if(e.target.dataset.moveq && e.target.value){ const t=temasOf(e.target.dataset.v).find(x=>x.id===e.target.value);
    if(t && !t.quizzes.includes(e.target.dataset.moveq)){ t.quizzes.push(e.target.dataset.moveq); save(); render(); toast("Quiz afegit a «"+t.name+"»"); } return; }
  if(e.target.dataset.addq!==undefined && e.target.value){ const t=temasOf(e.target.dataset.v).find(x=>x.id===e.target.dataset.t);
    if(t && !t.quizzes.includes(e.target.value)){ t.quizzes.push(e.target.value); save(); render(); toast("Quiz afegit al tema"); } return; }
  const t = e.target;
  if(t.dataset.filt){ S.filt[t.dataset.filt]=t.value; if(t.dataset.filt==="materia") S.filt.tema=""; render(); }
  if(t.dataset.band!==undefined || t.dataset.bandsn!==undefined){ render(); }
  if(t.dataset.grupo!==undefined && G){ G.grupo=t.value; settings.lastGroup=t.value; save(); FB.update("games/"+G.code, {grupo:t.value}).catch(()=>{}); }
  if(t.dataset.recgrupo!==undefined){ const r = records.find(x=>x.id===t.dataset.recgrupo); if(r){ const g=t.value;
    run(FB.batch(r.ids.map(id=>({type:"update", path:"results/"+id, data:{grupo:g}}))).then(()=>{ r.grupo=g; render(); }), "Partida moguda a "+g); } }
  if(t.dataset.amb && t.tagName==="SELECT"){ ambTarget()[t.dataset.amb]=t.value; if(t.dataset.amb.startsWith("music")) Music.stop(); if(S.view==="entrada") save(); render(); }
  if(t.dataset.qtype!==undefined && S.draft){ const q=S.draft.questions[+t.dataset.qtype]; q.type=t.value; fillQ(q); if(t.value==="type" && q.time<30) q.time=30; render(); }
  if(t.dataset.entrysrc!==undefined){ settings.entrySrc=t.value; save(); render(); }
  if(t.dataset.upload==="quizfile"){ readUpload(t, txt=>{ if(!txt){ toast("El fitxer és buit."); return; } S.importText=txt; render(); const r=parseImport(txt); toast(r.error?"Fitxer carregat, però no hi he trobat preguntes. Revisa el format.":"Fitxer carregat: "+r.quiz.questions.length+" preguntes. Revisa-les i prem «Crear quiz»."); }); return; }
  if(t.dataset.upload==="askdoc"){ readAsk(); readUpload(t, (txt, f)=>{ if(!txt){ toast("El fitxer és buit."); return; }
      const MAX=150000; const cut=txt.length>MAX; S.ask.doc={name:f.name, text:cut?txt.slice(0,MAX):txt, words:(txt.match(/\S+/g)||[]).length};
      render(); toast(cut?"Apunts carregats. Són molt llargs: només s’enviarà la primera part.":"Apunts carregats: "+f.name); }); return; }
  if(t.dataset.upload==="song" && t.files && t.files[0]){
    const f = t.files[0]; t.value = "";
    run(uploadSong(f).then(s=>{ SONGS.push(s); if(S.draft){ Object.assign(S.draft.custom, {musicLobby:"song:"+s.id, musicGame:"song:"+s.id, musicStart:0}); } render(); toast("Cançó pujada: "+s.name); }));
    return;
  }
  if(t.dataset.upload && t.files && t.files[0]){
    const f = t.files[0], kind = t.dataset.upload;
    const apply = url=>{ const c=ambTarget();
      if(kind==="bg"){ c.bg=url; c.scene="photo"; } else if(kind==="mascot"){ c.mascotImg=url; c.costume="own"; } else if(kind==="pimg") S.draft.questions[+t.dataset.i].pairs[+t.dataset.k].img=url; else S.draft.questions[+t.dataset.i].img=url;
      if(S.view==="entrada") save(); render(); };
    t.value = "";
    if(f.type==="image/gif" || /\.gif$/i.test(f.name)) run(uploadMedia(f).then(apply), "GIF pujat");   // animated: stored as is
    else readImage(f, kind==="bg"?1200:kind==="mascot"?500:kind==="pimg"?360:700, apply);
  }
});
// Keyboard answers (Chromebooks): 1-4 or A-D pick an option, V/F for true/false, numbers build matching/ordering, Enter sends.
function answerKey(e){
  if(!G || !G.sel || !$("#ansbox") || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
  if(!((G.mode==="solo" && G.phase==="q") || (G.mode==="player" && G.phase==="question" && G.my[G.qi]==null) || (G.mode==="player" && G.phase==="exam" && G.exq && !G.sending))) return false;
  const q = curQ(), t = qType(q), k = e.key.toLowerCase(); if(t==="type") return false;
  let n = /^[1-9]$/.test(k) ? +k-1 : -1;
  if(n<0 && /^[a-d]$/.test(k) && (t==="quiz" || t==="multi" || t==="poll")) n = "abcd".indexOf(k);
  if(n<0 && t==="tf" && (k==="v" || k==="f")) n = k==="v" ? 0 : 1;
  if(k==="enter"){ if(t==="multi" || t==="match" || t==="order"){ sendAnswer(); return true; } return false; }
  if(k==="backspace" && t==="order" && G.sel.seq.length){ G.sel.seq.pop(); paintAnswerUI(); return true; }
  if(n<0) return false;
  if(t==="quiz" || t==="tf" || t==="poll"){ const b = $(`[data-action="pick"][data-j="${n}"]`); if(b){ b.click(); return true; } return false; }
  if(t==="multi"){ if(q.answers[n]){ selTap("mpick", n); return true; } return false; }
  if(t==="order"){ if(n<q.items.length){ selTap("opick", n); return true; } return false; }
  if(t==="match"){ if(n<q.left.length){ selTap("mleft", n); return true; } return false; }
  return false;
}
document.addEventListener("keydown", e=>{
  if(!/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && answerKey(e)){ e.preventDefault(); return; }
  if(e.key==="Enter" && e.target.id==="nick"){ $('[data-action="play"]').click(); }
  if(e.key==="Enter" && e.target.id==="newgroup"){ $('[data-action="addgroup"]').click(); }
  if(e.key==="Enter" && e.target.id==="clsnewtema"){ $('[data-action="clsadd"]').click(); }
  if(e.key==="Enter" && e.target.id==="newtema"){ $('[data-action="addtema"]').click(); }
  if(e.key==="Enter" && e.target.id==="rentema"){ $('[data-action="dorentema"]').click(); }
  if(e.key==="Enter" && e.target.id==="rengroup"){ $('[data-action="dorename"]').click(); }
  if(e.key==="Enter" && e.target.id==="typein"){ e.preventDefault(); sendAnswer(); }
  if(e.key==="Enter" && e.target.id==="code"){ $('[data-action="join"]').click(); }
});
function ambTarget(){ return S.view==="editor" && S.draft ? S.draft.custom : settings.entry; }
document.addEventListener("toggle", e=>{ if(e.target.id==="diy") S.diyOpen = e.target.open; }, true);
function copyText(txt, msg){
  if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(txt).then(()=>toast(msg)).catch(()=>fallbackCopy(txt)); } else fallbackCopy(txt);
}
function fallbackCopy(txt){
  const ta=document.createElement("textarea"); ta.value=txt; ta.style.position="fixed"; ta.style.opacity="0"; document.body.appendChild(ta); ta.select();
  let ok=false; try{ ok=document.execCommand("copy"); }catch(e){} ta.remove(); toast(ok?"Copiat":"No s’ha pogut copiar automàticament");
}
function readHash(){ const m = location.hash.match(/^#partida-(\d{6})$/); if(m){ S.prefill=m[1]; S.pendingGame=null; S.role="alu"; S.view="entrar"; } }
window.addEventListener("hashchange", ()=>{ readHash(); if(!G) render(); });

/* ---------- start (called by fb.js once Firebase is ready) ---------- */
window.startApp = function(fb){
  FB = fb; readHash(); render();
  FB.onUser(async u=>{
    stopGame(); G=null; $("#stage").hidden=true;
    if(!u){ S.user=null; S.loading=false; try{ await loadSettings(); }catch(e){} render(); return; }
    const email = (u.email||"").toLowerCase();
    if(!email.endsWith("@"+DOMAIN)){ S.loginErr = `El compte ${email} no és de l’institut. Entra amb el teu correu @${DOMAIN}.`; await FB.signOut(); return; }
    S.user = {uid:u.uid, email, name:u.displayName||email.split("@")[0]}; S.isTeacher = FB.TEACHERS.includes(email);
    S.loading = true; render();
    try{
      await loadSettings();
      if(S.isTeacher){ await loadTeacherData(); if(!S.prefill){ S.role="prof"; S.view="quizzes"; } }
      else { S.role="alu"; if(S.view!=="misnotas") S.view="entrar"; await loadRecords(["email","==",email]); }
    }catch(e){ console.error(e); toast("No s’han pogut carregar les dades: "+e.message); }
    S.loading=false; render();
  });
};
