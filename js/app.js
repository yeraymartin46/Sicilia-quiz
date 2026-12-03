/* Sicília Quiz: lógica de la app (profesorado y alumnado) sobre Firebase. */
/* ---------- grades (base 4) ---------- */
const GRADE_LABEL = {1:"NA",2:"AS",3:"AN",4:"AE"};
const GRADE_NAME = {1:"No assolit",2:"Assoliment satisfactori",3:"Assoliment notable",4:"Assoliment excel·lent"};
const DEFAULT_GROUPS = ["1r ESO A","1r ESO B","1r ESO C","2n ESO A","2n ESO B","2n ESO C","3r ESO A","3r ESO B","4t ESO A","4t ESO B"];
let settings = {bands:[50,70,90], entry:packCustom("pinas"), entrySrc:"own", groups:[...DEFAULT_GROUPS], lastGroup:""};
function gradeOf(correct, total){
  const pct = total ? correct/total*100 : 0; const b = settings.bands;
  return pct >= b[2] ? 4 : pct >= b[1] ? 3 : pct >= b[0] ? 2 : 1;
}
function gradeHTML(g){ return `<span class="grade g${g}" title="${GRADE_NAME[g]}"><b>${g}</b><small>${GRADE_LABEL[g]}</small></span>`; }
function gradeAvgHTML(v){ const g=Math.round(v); return `<span class="grade g${Math.min(4,Math.max(1,g))}"><b>${v.toFixed(1).replace(".",",")}</b></span>`; }

/* ---------- state & data ---------- */
let FB = null;              // Firebase helpers (from fb.js)
let quizzes = [];           // teacher's quizzes
let records = [];           // grouped results
const S = { view:"", draft:null, user:null, isTeacher:false, role:"alu", notasTab:"grupo", filt:{materia:"",tema:"",grupo:""}, importText:null, joinErr:"", bandsN:10, loading:true, prefill:"", game:null, ask:{tema:"",materia:"",curso:"",n:"10",lang:"castellano",extra:""} };
const PROF_TABS = [["quizzes","Mis quizzes"],["importar","Crear con IA / importar"],["notas","Notas"],["grupos","Grupos"],["entrada","Pantalla de entrada"],["ajustes","Escala de notas"]];
const ALU_TABS = [["entrar","Entrar en partida"],["misnotas","Mis notas"]];
const ts = v => v && v.toDate ? v.toDate().toISOString() : (typeof v === "string" ? v : new Date().toISOString());

async function loadSettings(){
  const g = await FB.get("settings/grading"); if(g && Array.isArray(g.bands)) settings.bands = g.bands;
  const e = await FB.get("settings/entry"); if(e && (e.custom || e.own)){ settings.entry = normCustom(e.custom || e.own); settings.entrySrc = e.src || "own"; }
  const gr = await FB.get("settings/groups"); if(gr && Array.isArray(gr.list)){ settings.groups = gr.list; settings.lastGroup = gr.last || ""; }
}
async function saveSettings(){
  if(!S.isTeacher) return;
  await FB.set("settings/grading", {bands:settings.bands});
  await FB.set("settings/groups", {list:settings.groups, last:settings.lastGroup||""});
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
  if(file.size > SONG_MAX) throw new Error(`la canción ocupa ${(file.size/1048576).toFixed(1).replace(".",",")} MB y el máximo son 10 MB. Prueba con una versión mp3 o más corta.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ctx = Music.ensure(); let decoded = null;
  try{ decoded = await new Promise((res, rej)=>ctx.decodeAudioData(bytes.slice().buffer, res, rej)); }
  catch(e){ throw new Error("este archivo no se puede reproducir. Usa un mp3 o m4a."); }
  const id = "s-"+uid(), n = Math.ceil(bytes.length/CHUNK), name = file.name.replace(/\.[^.]+$/, "").slice(0,60) || "Canción";
  await FB.set("songs/"+id, {owner:S.user.uid, name, size:bytes.length, chunks:n, seconds:Math.round(decoded.duration), createdAt:FB.now()});
  for(let i=0;i<n;i++){ toast(`Subiendo canción… ${i+1} de ${n}`); await FB.setBytes(`songs/${id}/chunks/${i}`, bytes.subarray(i*CHUNK, (i+1)*CHUNK)); }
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
  if(file.size > MEDIA_MAX) throw new Error(`el GIF ocupa ${(file.size/1048576).toFixed(1).replace(".",",")} MB y el máximo son 5 MB. Prueba con uno más pequeño.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const id = "m-"+uid(), n = Math.ceil(bytes.length/CHUNK);
  await FB.set("media/"+id, {owner:S.user.uid, type:"image/gif", size:bytes.length, chunks:n, createdAt:FB.now()});
  for(let i=0;i<n;i++){ if(n>1) toast(`Subiendo GIF… ${i+1} de ${n}`); await FB.setBytes(`media/${id}/chunks/${i}`, bytes.subarray(i*CHUNK, (i+1)*CHUNK)); }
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
    const rec = (by[k] ||= {id:k, gameCode:r.gameCode, date:ts(r.date), quizId:r.quizId, title:r.title, materia:r.materia, tema:r.tema, grupo:r.grupo||"Sin grupo", total:r.total, results:[], ids:[]});
    rec.ids.push(r.id); rec.results.push({name:r.name, nick:r.nick, email:r.email, correct:r.correct, points:r.points}); });
  records = Object.values(by);
}
async function saveQuiz(q){
  const data = {...q, owner:S.user.uid}; delete data.id;
  const size = JSON.stringify(data).length;
  if(size > 950000) throw new Error("El quiz es demasiado grande (demasiadas imágenes). Quita alguna imagen o usa imágenes más pequeñas.");
  await FB.set("quizzes/"+q.id, data);
}
function save(){ saveSettings().catch(err=>toast("No se pudo guardar: "+err.message)); }
function genId(){ return "q-" + uid(); }

/* ---------- render ---------- */
function render(){
  const tabsEl = $("#tabs"), app = $("#app");
  if(S.loading){ tabsEl.innerHTML=""; app.innerHTML = `<div class="panel center muted" style="margin-top:30px">Cargando…</div>`; return; }
  if(!S.user){ tabsEl.innerHTML=""; app.innerHTML = viewLogin(); return; }
  $("#role-switch").hidden = !S.isTeacher;
  $("#role-prof").setAttribute("aria-pressed", S.role==="prof");
  $("#role-alu").setAttribute("aria-pressed", S.role==="alu");
  const tabs = S.role==="prof" ? PROF_TABS : ALU_TABS;
  const active = S.view==="editor" ? "quizzes" : S.view;
  tabsEl.innerHTML = tabs.map(([k,l])=>`<button data-action="tab" data-v="${k}" aria-current="${active===k}">${l}</button>`).join("")
    + `<span class="spacer"></span><button data-action="logout" class="btn ghost small" style="border-bottom:0">${esc(S.user.email)} · Salir</button>`;
  const v = { grupos:viewGrupos, entrada:viewEntrada, quizzes:viewQuizzes, editor:viewEditor, importar:viewImport, notas:viewNotas, ajustes:viewAjustes, entrar:viewEntrar, misnotas:viewMisNotas }[S.view] || (S.role==="prof"?viewQuizzes:viewEntrar);
  app.innerHTML = v();
  if(S.view==="importar") updateImportPreview();
}
function setRole(r){ S.role=r; S.view = r==="prof" ? "quizzes" : "entrar"; render(); }

const SAMPLE_QUIZZES = [
  {id:"q-frac", code:"482913", title:"Fracciones sin miedo", materia:"Matemáticas", tema:"Fracciones", curso:"1º ESO",
   custom:{pack:"pinas"},
   questions:[
    {text:"¿Cuánto es 1/2 + 1/4?", answers:["2/6","3/4","1/6","2/4"], correct:1, time:20},
    {text:"¿Qué fracción es equivalente a 2/3?", answers:["4/6","3/2","2/6","4/9"], correct:0, time:20},
    {text:"Simplifica 12/18", answers:["6/8","3/4","2/3","4/5"], correct:2, time:20},
    {text:"¿Cuál es mayor?", answers:["3/8","1/3","2/5","5/8"], correct:3, time:15},
    {text:"3/5 de 40 son…", answers:["24","15","8","20"], correct:0, time:20},
    {text:"¿Cuánto es 2/3 × 3/4?", answers:["5/7","6/7","1/2","8/9"], correct:2, time:25},
    {text:"Pasa 0,75 a fracción irreducible", answers:["7/5","3/4","75/10","15/25"], correct:1, time:20},
    {text:"¿Cuánto es 5/6 − 1/3?", answers:["4/3","1/2","4/6","2/9"], correct:1, time:25}
   ]},
  {id:"q-cel", code:"275406", title:"La célula", materia:"Biología y Geología", tema:"La célula", curso:"1º ESO",
   custom:{pack:"lab"},
   questions:[
    {text:"¿Qué orgánulo produce la energía de la célula?", answers:["Ribosoma","Mitocondria","Vacuola","Núcleo"], correct:1, time:20},
    {text:"¿Qué tienen las células vegetales y no las animales?", answers:["Pared celular","Membrana","Citoplasma","Ribosomas"], correct:0, time:20},
    {text:"Las bacterias son células…", answers:["Eucariotas","Vegetales","Procariotas","Animales"], correct:2, time:15},
    {text:"¿Dónde se encuentra el ADN en una célula eucariota?", answers:["En la pared","En la vacuola","En el núcleo","En el cloroplasto"], correct:2, time:20},
    {text:"¿Qué orgánulo realiza la fotosíntesis?", answers:["Cloroplasto","Lisosoma","Aparato de Golgi","Centriolo"], correct:0, time:20},
    {text:"¿Quién observó por primera vez células en el corcho?", answers:["Darwin","Mendel","Pasteur","Robert Hooke"], correct:3, time:20}
   ]},
  {id:"q-past", code:"913358", title:"Past simple: irregular verbs", materia:"Inglés", tema:"Past simple", curso:"2º ESO",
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
function viewQuizzes(){
  return `<div class="stack">
    <div class="row"><div><h1>Mis quizzes</h1><p class="muted">Lanza una partida para que tus alumnos entren con el código, o edita las preguntas y la ambientación.</p></div><div class="spacer"></div>
      <button class="btn" data-action="tab" data-v="importar">Crear con IA / importar</button>
      <button class="btn primary" data-action="new">+ Nuevo quiz</button></div>
    ${quizzes.length?"":`<div class="panel stack center" style="align-items:center"><h3>Todavía no tienes quizzes</h3><p class="muted">Crea uno nuevo, impórtalo desde texto o empieza con tres de ejemplo.</p><button class="btn" data-action="seed">Añadir 3 quizzes de ejemplo</button></div>`}
    <div class="grid">${quizzes.map(q=>`
      <article class="card"><div class="cov">${sceneHTML(q.custom)}${mascotHTML(q.custom,{size:"78px",anim:"none"})}<span class="cov-name">${esc(packName(q.custom))}</span></div>
        <div class="body"><div class="row" style="gap:6px"><span class="chip">${esc(q.materia)}</span><span class="chip">${esc(q.curso)}</span></div>
          <h3>${esc(q.title)}</h3>
          <p class="meta">${esc(q.tema)} · ${q.questions.length} preguntas · ${PRESETS[q.custom.music]?.name||"Música propia"}</p></div>
        <div class="actions"><button class="btn primary small" data-action="host" data-id="${q.id}">Lanzar partida</button>
          <button class="btn small" data-action="edit" data-id="${q.id}">Editar</button>
          <button class="btn small ghost" data-action="dup" data-id="${q.id}">Duplicar</button></div>
      </article>`).join("")}</div></div>`;
}

/* ---------- teacher: editor ---------- */
function newQuestion(){ return {text:"", answers:["","","",""], correct:0, time:20, img:null}; }
function viewEditor(){
  const d = S.draft;
  const qs = d.questions.map((q,i)=>`
    <div class="qcard">
      <div class="qhead"><span class="qnum">${i+1}</span>
        <select class="inp" style="width:auto" data-bind="questions.${i}.time" data-num="1" aria-label="Tiempo">${[10,15,20,25,30,45,60].map(t=>`<option value="${t}" ${q.time==t?"selected":""}>${t} s</option>`).join("")}</select>
        <label class="btn small">Imagen<input type="file" accept="image/*" hidden data-upload="qimg" data-i="${i}"></label>
        <span class="spacer"></span>
        <button class="btn small ghost" data-action="qup" data-i="${i}" ${i===0?"disabled":""} aria-label="Subir">↑</button>
        <button class="btn small ghost" data-action="qdown" data-i="${i}" ${i===d.questions.length-1?"disabled":""} aria-label="Bajar">↓</button>
        <button class="btn small ghost danger" data-action="qdel" data-i="${i}">Eliminar</button></div>
      <textarea class="inp" rows="2" data-bind="questions.${i}.text" placeholder="Escribe la pregunta" style="border:1px solid var(--line);border-radius:9px;padding:9px 11px;background:var(--surface)">${esc(q.text)}</textarea>
      ${q.img?`<div class="row">${imgTag(q.img, 'class="thumb" alt=""')}<button class="btn small ghost danger" data-action="qimgdel" data-i="${i}">Quitar imagen</button></div>`:""}
      <div class="ans-grid">${q.answers.map((a,j)=>`
        <div class="ans-in ${q.correct===j?"ok":""}"><span class="let">${"ABCD"[j]}</span>
          <input type="text" value="${esc(a)}" data-bind="questions.${i}.answers.${j}" placeholder="${j<2?"Respuesta":"Opcional"}">
          <label><input type="radio" name="c${i}" ${q.correct===j?"checked":""} data-action="correct" data-i="${i}" data-j="${j}">Correcta</label></div>`).join("")}</div>
    </div>`).join("");
    return `<div class="stack">
    <div class="row"><button class="btn ghost" data-action="cancel">← Volver</button><div class="spacer"></div>
      ${d._isNew?"":`<button class="btn ghost danger" data-action="delquiz">Eliminar quiz</button>`}
      <button class="btn" data-action="previewgame">Probar como alumno</button>
      <button class="btn primary" data-action="savequiz">Guardar</button></div>
    <div class="cols">
      <div class="stack">
        <div class="panel stack">
          <div class="field"><span class="label">Título</span><input data-bind="title" value="${esc(d.title)}" placeholder="Ej.: Repaso de fracciones"></div>
          <div class="f3">
            <div class="field"><span class="label">Materia</span><input data-bind="materia" value="${esc(d.materia)}" list="dl-materias"></div>
            <div class="field"><span class="label">Tema</span><input data-bind="tema" value="${esc(d.tema)}"></div>
            <div class="field"><span class="label">Curso</span><input data-bind="curso" value="${esc(d.curso)}" list="dl-cursos"></div>
          </div>
          <datalist id="dl-materias">${[...new Set(quizzes.map(q=>q.materia))].map(m=>`<option value="${esc(m)}">`).join("")}</datalist>
          <datalist id="dl-cursos"><option value="1º ESO"><option value="2º ESO"><option value="3º ESO"><option value="4º ESO"></datalist>
        </div>
        ${qs}
        <button class="btn" data-action="qadd" style="align-self:flex-start">+ Añadir pregunta</button>
      </div>
      <aside class="panel stack">
        <h3>Ambientación de esta partida</h3>
        <div class="amb-prev t-${d.custom.palette}" id="amb-prev">${ambPreviewInner(d.custom)}</div>
        ${ambEditorHTML(d.custom, "quiz")}
      </aside>
    </div></div>`;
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
function cleanDraft(d){
  const q = JSON.parse(JSON.stringify(d)); delete q._isNew;
  q.questions = q.questions.map(x=>{ const pairs = x.answers.map((a,j)=>[a.trim(), j===x.correct]).filter(p=>p[0]); return {...x, text:x.text.trim(), answers:pairs.map(p=>p[0]), correct:Math.max(0,pairs.findIndex(p=>p[1]))}; })
    .filter(x=>x.text && x.answers.length>=2);
  return q;
}
function validateDraft(d){
  if(!d.title.trim()) return "Ponle un título al quiz.";
  for(let i=0;i<d.questions.length;i++){ const q=d.questions[i]; if(!q.text.trim()) return `La pregunta ${i+1} no tiene enunciado.`;
    if(q.answers.filter(a=>a.trim()).length<2) return `La pregunta ${i+1} necesita al menos dos respuestas.`;
    if(!q.answers[q.correct]?.trim()) return `Marca una respuesta correcta que no esté vacía en la pregunta ${i+1}.`; }
  if(!d.questions.length) return "Añade al menos una pregunta.";
  return null;
}

/* ---------- teacher: import / AI ---------- */
const IMPORT_EXAMPLE = `Título: El sistema solar
Materia: Ciencias
Tema: El universo
Curso: 1º ESO
Tiempo: 20

1. ¿Cuál es el planeta más grande del sistema solar?
- Saturno
* Júpiter
- Neptuno
- La Tierra

2. ¿Qué planeta está más cerca del Sol?
* Mercurio
- Venus
- Marte
- Júpiter

3. ¿Cuántos planetas tiene el sistema solar?
- 7
* 8
- 9
- 10`;
function readAsk(){ ["tema","materia","curso","n","lang","extra"].forEach(k=>{ const el=$("#ask-"+k); if(el) S.ask[k]=el.value.trim(); }); return S.ask; }
function askPrompt(a){
  const lang = a.lang||"castellano";
  return `Prepárame un cuestionario tipo Kahoot de ${a.n||10} preguntas en ${lang} sobre: ${a.tema||"[TEMA]"}.` +
    (a.materia?` Materia: ${a.materia}.`:"") + (a.curso?` Alumnos de ${a.curso}.`:"") +
    (a.extra?`\nTen en cuenta esto (si hay enlaces, básate en su teoría):\n${a.extra}`:"") +
    `\n\nDevuélvemelo SOLO en este formato de texto, dentro de un bloque de código, sin nada más dentro del bloque:
Título: ...
Materia: ...
Tema: ...
Curso: ...
Tiempo: 25

1. Pregunta
* respuesta correcta
- respuesta incorrecta
- respuesta incorrecta
- respuesta incorrecta

Reglas: entre 2 y 4 respuestas por pregunta, solo una correcta marcada con *, las incorrectas con -. Cambia de sitio la correcta. Respuestas cortas (máximo 75 caracteres). Si una pregunta necesita más tiempo, pon debajo de la pregunta una línea «Tiempo: 30». Mantén las palabras Título, Materia, Tema, Curso y Tiempo tal cual aunque el quiz esté en otro idioma.`;
}
function parseImport(txt){
  txt = (txt||"").trim(); if(!txt) return {error:"Pega aquí el texto del quiz."};
  if(txt.startsWith("{")){ try{ const j = JSON.parse(txt); return {quiz:{title:j.title||j.titulo||"", materia:j.materia||"", tema:j.tema||"", curso:j.curso||"", questions:(j.questions||j.preguntas||[]).map(q=>({text:q.text||q.pregunta, answers:q.answers||q.respuestas, correct:q.correct??q.correcta??0, time:q.time||20}))}}; }catch(e){ return {error:"El JSON no es válido: "+e.message}; } }
  const quiz = {title:"", materia:"", tema:"", curso:"", questions:[]}; let defTime = 20, cur = null; const warn = [];
  for(const raw of txt.split(/\r?\n/)){
    const line = raw.trim(); if(!line) continue;
    let m;
    if((m = line.match(/^(t[ií]tulo|t[ií]tol|materia|mat[eè]ria|tema|curso|curs|tiempo|temps)\s*:\s*(.+)$/i))){
      const k = ({titol:"titulo", curs:"curso", temps:"tiempo"})[m[1].toLowerCase().replace("í","i").replace("è","e")] || m[1].toLowerCase().replace("í","i").replace("è","e"); const v = m[2].trim();
      if(k==="titulo") quiz.title = v; else if(k==="tiempo"){ const n=parseInt(v); if(cur) cur.time = n||cur.time; else defTime = n||20; } else quiz[k] = v;
      continue;
    }
    if((m = line.match(/^([*\-+✓✔]|[a-dA-D][\)\.])\s*(\*)?\s*(.+)$/)) && cur){
      let text = m[3].trim(); let ok = m[1]==="*" || m[1]==="+" || m[1]==="✓" || m[1]==="✔" || !!m[2];
      if(/\((correcta|correct)\)\s*$/i.test(text)){ ok = true; text = text.replace(/\((correcta|correct)\)\s*$/i,"").trim(); }
      if(/\*$/.test(text)){ ok = true; text = text.replace(/\*$/,"").trim(); }
      if(cur.answers.length < 4){ if(ok) cur.correct = cur.answers.length; cur.answers.push(text); } else warn.push(`La pregunta “${cur.text}” tiene más de 4 respuestas; solo se usan las 4 primeras.`);
      continue;
    }
    m = line.match(/^(?:\d+[\.\)]|\?|P\d*[:\.])\s*(.+)$/i);
    cur = {text:(m?m[1]:line).trim(), answers:[], correct:-1, time:defTime, img:null}; quiz.questions.push(cur);
  }
  quiz.questions = quiz.questions.filter(q=>{ if(q.answers.length<2){ warn.push(`“${q.text}” no tiene respuestas y se ha ignorado.`); return false; } if(q.correct<0){ warn.push(`“${q.text}” no tiene respuesta correcta marcada con *; se toma la primera.`); q.correct=0; } return true; });
  quiz.questions.forEach(q=>{ while(q.answers.length<4) q.answers.push(""); });
  if(!quiz.questions.length) return {error:"No he encontrado preguntas. Revisa el formato del ejemplo."};
  return {quiz, warn};
}
function viewImport(){
  if(S.importText===null) S.importText = IMPORT_EXAMPLE;
  return `<div class="stack">
    <div><h1>Crear con IA o importar</h1><p class="muted">Pega aquí un quiz en texto y se convierte en un quiz editable con un clic.</p></div>
    <div class="cols">
      <div class="stack">
        <div class="field"><span class="label">Texto del quiz</span>
          <textarea id="imp" rows="18" class="pre" style="border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--surface)">${esc(S.importText)}</textarea></div>
        <div id="imp-prev"></div>
      </div>
      <aside class="stack">
        <div class="panel stack ask">
          <h3>Pedir un cuestionario a Claude</h3>
          <p class="muted">Rellena lo que quieras y pulsa el botón. Se abre Claude con la petición ya escrita. Cuando te conteste, copia el quiz, pégalo aquí a la izquierda y pulsa “Crear quiz”.</p>
          <label class="field"><span class="label">Tema</span><input id="ask-tema" class="inp" placeholder="Ej.: El complemento directo" value="${esc(S.ask.tema)}"></label>
          <div class="row" style="gap:8px">
            <label class="field" style="flex:1;min-width:120px"><span class="label">Materia</span><input id="ask-materia" class="inp" placeholder="Ej.: Lengua" value="${esc(S.ask.materia)}"></label>
            <label class="field" style="flex:1;min-width:100px"><span class="label">Curso</span><input id="ask-curso" class="inp" placeholder="Ej.: 2º ESO" value="${esc(S.ask.curso)}"></label>
          </div>
          <div class="row" style="gap:8px">
            <label class="field" style="flex:1"><span class="label">Preguntas</span><select id="ask-n" class="inp">${[5,10,15,20,25].map(n=>`<option ${+S.ask.n===n?"selected":""}>${n}</option>`).join("")}</select></label>
            <label class="field" style="flex:1"><span class="label">Idioma</span><select id="ask-lang" class="inp">${["castellano","catalán","inglés"].map(l=>`<option ${S.ask.lang===l?"selected":""}>${l}</option>`).join("")}</select></label>
          </div>
          <label class="field"><span class="label">Enlaces con la teoría o indicaciones (opcional)</span><textarea id="ask-extra" class="inp" rows="4" placeholder="Pega aquí enlaces o escribe qué quieres que entre">${esc(S.ask.extra)}</textarea></label>
          <button class="btn primary" data-action="askclaude" style="justify-content:center">Pedir a Claude</button>
          <button class="btn small ghost" data-action="copyprompt" style="align-self:flex-start">Copiar la petición</button>
        </div>
        <div class="panel stack">
          <h3>Formato</h3>
          <p class="muted">Una línea por pregunta (puede empezar por número). Debajo, las respuestas: <b>*</b> para la correcta y <b>-</b> para las incorrectas. Entre 2 y 4 respuestas. Arriba puedes poner Título, Materia, Tema, Curso y Tiempo (segundos).</p>
          <button class="btn small ghost" data-action="impexample" style="align-self:flex-start">Volver a poner el ejemplo</button>
        </div>
      </aside>
    </div></div>`;
}
function updateImportPreview(){
  const box = $("#imp-prev"); if(!box) return;
  const r = parseImport(S.importText);
  if(r.error){ box.innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
  const q = r.quiz;
  box.innerHTML = `<div class="panel stack">
    <div class="row"><div><span class="label">Vista previa</span><h3>${esc(q.title||"Sin título")}</h3><p class="muted">${esc(q.materia||"Sin materia")} · ${esc(q.tema||"Sin tema")} · ${q.questions.length} preguntas</p></div><div class="spacer"></div>
      <button class="btn primary" data-action="doimport">Crear quiz</button></div>
    ${r.warn.length?`<ul class="muted" style="margin:0;padding-left:18px">${r.warn.map(w=>`<li>${esc(w)}</li>`).join("")}</ul>`:""}
    <ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">${q.questions.map(x=>`<li><b>${esc(x.text)}</b><br><span class="muted">${x.answers.filter(Boolean).map((a,j)=>j===x.correct?`<span class="okmsg">✓ ${esc(a)}</span>`:esc(a)).join(" · ")}</span></li>`).join("")}</ol>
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
  return `<details class="match"><summary><div><b>${esc(r.title)}</b><br><span class="muted" style="font-size:.85rem">${fmtDate(r.date)}${showGroup?` · <span class="chip">${esc(r.grupo)}</span>`:""} · ${r.results.length} alumnos · ${r.total} preguntas</span></div><span class="muted" style="font-size:.8rem">media</span>${gradeAvgHTML(avgOf(r))}</summary>
    <div class="inner"><div class="row" style="margin-bottom:10px"><label class="label" for="rg-${esc(r.id)}">Grupo de esta partida</label>
      <select id="rg-${esc(r.id)}" class="inp" style="width:auto" data-recgrupo="${esc(r.id)}">${groupOpts.map(g=>`<option ${g===r.grupo?"selected":""}>${esc(g)}</option>`).join("")}</select></div>
    <div class="tbl"><table><thead><tr><th>Alumno/a</th><th>Jugador</th><th class="num">Aciertos</th><th class="num">Puntos</th><th>Nota</th></tr></thead><tbody>
    ${[...r.results].sort((a,b)=>a.name.localeCompare(b.name)).map(x=>`<tr><td>${esc(x.name)}</td><td class="muted">${esc(x.nick||"")}</td><td class="num">${x.correct} / ${r.total}</td><td class="num">${x.points}</td><td>${gradeHTML(gradeOf(x.correct,r.total))}</td></tr>`).join("")}
    </tbody></table></div></div></details>`;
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
  if(!recs.length) body = `<div class="panel center muted">Todavía no hay partidas con estos filtros. Cuando termine una partida, las notas aparecerán aquí.</div>`;
  else if(S.notasTab==="alumno"){
    const rows = studentSummary(recs);
    body = `<div class="tbl"><table><thead><tr><th>Alumno/a</th><th>Grupo</th><th class="num">Partidas</th><th class="num">Aciertos</th><th>Nota media</th><th>Última</th></tr></thead><tbody>
      ${rows.map(s=>`<tr><td><b>${esc(s.name)}</b><br><span class="muted" style="font-size:.8rem">${esc(s.email)}</span></td><td>${[...s.grupos].map(g=>`<span class="chip">${esc(g)}</span>`).join(" ")}</td><td class="num">${s.n}</td><td class="num">${Math.round(s.c/s.t*100)} %</td><td>${gradeAvgHTML(s.gsum/s.n)}</td><td>${gradeHTML(s.last.g)}</td></tr>`).join("")}
      </tbody></table></div>`;
  } else if(S.notasTab==="grupo"){
    const order = [...settings.groups, ...new Set(recs.map(r=>r.grupo))];
    const byG = {}; recs.forEach(r=>(byG[r.grupo] ||= []).push(r));
    body = [...new Set(order)].filter(g=>byG[g]).map(g=>{ const list=byG[g], st=groupStats(list);
      const byQuiz = {}; list.forEach(r=>(byQuiz[r.title] ||= []).push(r));
      return `<div class="group-h"><h2>${esc(g)}</h2><span class="count">${st.partidas} partidas · ${st.alumnos} alumnos</span><span class="spacer"></span>${st.media!=null?`<span class="muted" style="font-size:.8rem">media del grupo</span>${gradeAvgHTML(st.media)}`:""}</div>`+
        Object.entries(byQuiz).map(([t,l])=>`<p class="label" style="margin:12px 0 6px">${esc(l[0].materia)} · ${esc(l[0].tema)}</p>`+l.map(r=>matchHTML(r,false)).join("")).join(""); }).join("");
  } else {
    const groups = {};
    recs.forEach(r=>{ (groups[r.materia] ||= {}); (groups[r.materia][r.tema] ||= []).push(r); });
    body = Object.entries(groups).map(([m,ts])=>`<div class="group-h"><h2>${esc(m)}</h2><span class="count">${Object.values(ts).flat().length} partidas</span></div>`+
      Object.entries(ts).map(([t,list])=>`<p class="label" style="margin:12px 0 6px">${esc(t)}</p>`+list.map(r=>matchHTML(r)).join("")).join("")).join("");
  }
  return `<div class="stack">
    <div class="row"><div><h1>Notas</h1><p class="muted">Todas las partidas guardadas. La nota va de 1 a 4 según el porcentaje de aciertos (la rapidez solo cuenta para el ranking del juego).</p></div><div class="spacer"></div>
      <button class="btn" data-action="csv">Copiar para Excel</button></div>
    <div class="row">
      <select class="inp" style="width:auto" data-filt="grupo" aria-label="Grupo">${opt(grupos,S.filt.grupo,"Todos los grupos")}</select>
      <select class="inp" style="width:auto" data-filt="materia" aria-label="Materia">${opt(materias,S.filt.materia,"Todas las materias")}</select>
      <select class="inp" style="width:auto" data-filt="tema" aria-label="Tema">${opt(temas,S.filt.tema,"Todos los temas")}</select>
      <span class="spacer"></span>
      <div class="seg"><button data-action="ntab" data-v="grupo" aria-pressed="${S.notasTab==="grupo"}">Por grupo</button><button data-action="ntab" data-v="alumno" aria-pressed="${S.notasTab==="alumno"}">Por alumno</button><button data-action="ntab" data-v="partida" aria-pressed="${S.notasTab==="partida"}">Por materia y tema</button></div>
    </div>
    ${body}</div>`;
}
function viewGrupos(){
  const used = g => records.filter(r=>r.grupo===g);
  const extra = [...new Set(records.map(r=>r.grupo))].filter(g=>!settings.groups.includes(g));
  return `<div class="stack" style="max-width:820px">
    <div><h1>Grupos</h1><p class="muted">Tus grupos clase. Al lanzar una partida eliges el grupo que juega, y así ves los resultados de cada grupo por separado aunque jueguen el mismo quiz.</p></div>
    <div class="panel row"><input id="newgroup" class="inp" style="flex:1;min-width:180px" maxlength="30" placeholder="Nombre del grupo, p. ej. 1r ESO D"><button class="btn primary" data-action="addgroup">Añadir grupo</button></div>
    <div class="tbl"><table><thead><tr><th>Grupo</th><th class="num">Partidas</th><th class="num">Alumnos</th><th>Media</th><th></th></tr></thead><tbody>
    ${[...settings.groups, ...extra].map(g=>{ const st=groupStats(used(g)), mine=settings.groups.includes(g);
      return `<tr><td><b>${esc(g)}</b>${mine?"":` <span class="muted" style="font-size:.8rem">(ya no está en tu lista)</span>`}</td><td class="num">${st.partidas}</td><td class="num">${st.alumnos}</td><td>${st.media!=null?gradeAvgHTML(st.media):`<span class="muted">—</span>`}</td>
        <td style="white-space:nowrap;text-align:right">${st.partidas?`<button class="btn small" data-action="seegroup" data-v="${esc(g)}">Ver notas</button>`:""}
        ${mine?`<button class="btn small ghost" data-action="rengroup" data-v="${esc(g)}">Renombrar</button><button class="btn small ghost danger" data-action="delgroup" data-v="${esc(g)}">Quitar</button>`:""}</td></tr>`; }).join("")}
    </tbody></table></div>
    <p class="hint">Quitar un grupo de la lista no borra sus notas. Si te equivocaste de grupo al lanzar una partida, puedes cambiarlo desde Notas, dentro de esa partida.</p>
    ${S.renaming?`<div class="panel row"><label class="label" for="rengroup">Nuevo nombre para «${esc(S.renaming)}»</label><input id="rengroup" class="inp" style="flex:1;min-width:160px" maxlength="30" value="${esc(S.renaming)}"><button class="btn primary" data-action="dorename">Guardar</button><button class="btn ghost" data-action="cancelrename">Cancelar</button></div>`:""}
  </div>`;
}
function buildCSV(){
  const rows = [["Fecha","Grupo","Materia","Tema","Quiz","Alumno","Correo","Aciertos","Preguntas","Nota (1-4)"]];
  filteredRecords().forEach(r=>r.results.forEach(x=>rows.push([r.date.slice(0,10),r.grupo,r.materia,r.tema,r.title,x.name,x.email,x.correct,r.total,gradeOf(x.correct,r.total)])));
  return rows.map(r=>r.map(v=>{ v=String(v); return /[;"\n]/.test(v)?`"${v.replace(/"/g,'""')}"`:v; }).join(";")).join("\n");
}

/* ---------- teacher: grade scale ---------- */
function viewAjustes(){
  const b = settings.bands, N = S.bandsN;
  const ranges = [1,2,3,4].map(g=>{ const xs=[]; for(let c=0;c<=N;c++) if(gradeOf(c,N)===g) xs.push(c); return xs; });
  return `<div class="stack" style="max-width:760px">
    <div><h1>Escala de notas</h1><p class="muted">Cada partida se convierte en una nota de 1 a 4 según el porcentaje de aciertos, así funciona igual con 5 preguntas que con 20. El 2 es el aprobado.</p></div>
    <div class="panel stack">
      <div class="f3">
        <div class="field"><span class="label">Mínimo para un 2 (AS)</span><input type="number" min="1" max="99" value="${b[0]}" data-band="0"></div>
        <div class="field"><span class="label">Mínimo para un 3 (AN)</span><input type="number" min="1" max="99" value="${b[1]}" data-band="1"></div>
        <div class="field"><span class="label">Mínimo para un 4 (AE)</span><input type="number" min="1" max="100" value="${b[2]}" data-band="2"></div>
      </div>
      <p class="hint">Porcentaje de aciertos. Por debajo del mínimo del 2, la nota es 1 (NA).</p>
    </div>
    <div class="panel stack">
      <div class="row"><h3>Así queda con</h3><input type="number" class="inp" min="1" max="60" value="${N}" data-bandsn style="width:80px" aria-label="Número de preguntas"><h3>preguntas</h3></div>
      <table class="bandtbl"><tbody>${[4,3,2,1].map(g=>`<tr><td>${gradeHTML(g)}</td><td>${GRADE_NAME[g]}</td><td class="num">${ranges[g-1].length? (ranges[g-1].length>1?`${ranges[g-1][0]} a ${ranges[g-1].at(-1)}`:ranges[g-1][0])+" aciertos" : "—"}</td></tr>`).join("")}</tbody></table>
    </div></div>`;
}


/* ---------- login, entry screen, nickname ---------- */
const GLOGO = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;
function viewLogin(){
  return entryHTML(settings.entry, `<h2>Entra con tu cuenta del instituto</h2>
    <p class="muted">Solo se aceptan cuentas <b>@${DOMAIN}</b>.${S.prefill?" Después de entrar, el código de la partida ya estará puesto.":""}</p>
    <button class="gbtn" data-action="login">${GLOGO}Continuar con Google</button>
    <p class="err" ${S.loginErr?"":"hidden"}>${esc(S.loginErr||"")}</p>`);
}
function viewEntrar(){
  if(S.pendingGame){
    const g = S.pendingGame;
    return entryHTML(g.custom, `<h2>¿Cómo te llamas en el juego?</h2>
      <p class="muted">Este nombre lo verá toda la clase en la pantalla. Tu profesor/a sabrá que eres tú.</p>
      <input id="nick" class="inp" maxlength="16" autocomplete="off" value="${esc(S.nickDraft||"")}" placeholder="Ej.: Laia Rayo" style="font-size:1.3rem;text-align:center;padding:12px;border:2px solid var(--line);border-radius:12px;background:var(--surface)" aria-describedby="nick-msg">
      <p id="nick-msg" class="${S.nickErr?"err":"hint"}">${esc(S.nickErr || NICK_HINT)}</p>
      <button class="btn primary big" data-action="play" style="justify-content:center">¡A jugar!</button>
      <button class="btn ghost small" data-action="backcode">Cambiar de código</button>`);
  }
  return entryHTML(settings.entry, `<h2>Hola, ${esc((S.user.name||"").split(" ")[0])}</h2>
    <p class="muted">${S.prefill?"Has entrado con el enlace de la partida. El código ya está puesto.":"Escribe el código que aparece en la pantalla de clase."}</p>
    <input id="code" class="codein" inputmode="numeric" maxlength="6" placeholder="000000" autocomplete="off" aria-label="Código de la partida" value="${esc(S.prefill||"")}">
    <button class="btn primary big" data-action="join" style="justify-content:center">Entrar</button>
    <p class="err" ${S.joinErr?"":"hidden"}>${esc(S.joinErr)}</p>`);
}
function viewMisNotas(){
  const mine = records.filter(r=>r.results.some(x=>x.email===S.user.email)).sort((a,b)=>b.date.localeCompare(a.date));
  if(!mine.length) return `<div class="stack"><h1>Mis notas</h1><div class="panel center muted">Aún no has jugado ninguna partida. Tus notas aparecerán aquí.</div></div>`;
  const by = {}; mine.forEach(r=>(by[r.materia] ||= []).push(r));
  const all = mine.map(r=>{ const x=r.results.find(y=>y.email===S.user.email); return gradeOf(x.correct,r.total); });
  return `<div class="stack">
    <div><h1>Mis notas</h1><p class="muted">Solo tú ves esta página. Nota de 1 a 4 según tus aciertos; el 2 es aprobado.</p></div>
    <div class="summary">
      <div class="panel"><span class="label">Partidas</span><div class="v">${mine.length}</div></div>
      <div class="panel"><span class="label">Nota media</span><div class="v">${(all.reduce((a,b)=>a+b,0)/all.length).toFixed(1).replace(".",",")}</div></div>
      <div class="panel"><span class="label">Materias</span><div class="v">${Object.keys(by).length}</div></div>
    </div>
    ${Object.entries(by).map(([m,list])=>{ const gs=list.map(r=>gradeOf(r.results.find(y=>y.email===S.user.email).correct,r.total));
      return `<div class="group-h"><h2>${esc(m)}</h2><span class="count">media ${(gs.reduce((a,b)=>a+b,0)/gs.length).toFixed(1).replace(".",",")}</span></div>
      <div class="tbl"><table><thead><tr><th>Fecha</th><th>Tema</th><th>Quiz</th><th class="num">Aciertos</th><th>Nota</th></tr></thead><tbody>
      ${list.map(r=>{ const x=r.results.find(y=>y.email===S.user.email); return `<tr><td>${fmtDate(r.date)}</td><td>${esc(r.tema)}</td><td>${esc(r.title)}</td><td class="num">${x.correct} / ${r.total}</td><td>${gradeHTML(gradeOf(x.correct,r.total))}</td></tr>`; }).join("")}
      </tbody></table></div>`; }).join("")}
  </div>`;
}
function viewEntrada(){
  const own = settings.entrySrc==="own";
  const q = own ? null : quizzes.find(x=>x.id===settings.entrySrc);
  return `<div class="stack">
    <div><h1>Pantalla de entrada</h1><p class="muted">Es lo primero que ven tus alumnos al entrar en la app. La mascota se disfraza según el tema que vayáis a trabajar. Cuando lances una partida, se disfraza automáticamente con la ambientación de ese quiz.</p></div>
    <div class="panel row"><label class="label" for="entrysrc">La mascota va vestida de</label>
      <select id="entrysrc" class="inp" style="width:auto;flex:1;min-width:200px" data-entrysrc>
        <option value="own" ${own?"selected":""}>Una ambientación elegida aquí</option>
        ${quizzes.map(x=>`<option value="${x.id}" ${settings.entrySrc===x.id?"selected":""}>La del quiz «${esc(x.title)}» (${esc(packName(x.custom))})</option>`).join("")}
      </select></div>
    <div class="cols">
      <div id="entry-prev">${entryHTML(entryCustom(), entryCardDemo())}</div>
      <aside class="panel stack">${own ? `<h3>Ambientación de la entrada</h3>${ambEditorHTML(settings.entry, "entry")}` :
        `<h3>Usa la ambientación del quiz</h3><p class="muted">Ahora mismo la entrada se viste como «${esc(q?.title||"")}». Para cambiarla, edita ese quiz o elige “Una ambientación elegida aquí”.</p><button class="btn" data-action="edit" data-id="${q?.id}">Editar ese quiz</button>`}</aside>
    </div></div>`;
}

/* ---------- nicknames & share link ---------- */
const NICK_HINT = "De 3 a 16 caracteres: letras, números y espacios. Sin emojis.";
const gameLink = code => `${location.origin}${location.pathname}#partida-${code}`;
function cleanNick(n){ return (n||"").trim().replace(/\s+/g," "); }
function checkNick(n, taken){
  n = cleanNick(n);
  if(n.length < 3) return "Tu nombre necesita al menos 3 caracteres.";
  if(n.length > 16) return "Máximo 16 caracteres.";
  if(!/^[A-Za-z0-9À-ÿ ._-]+$/.test(n)) return "Solo letras, números, espacios, punto, guion y guion bajo. Sin emojis ni símbolos.";
  if(!/[A-Za-z0-9À-ÿ]/.test(n)) return "Tu nombre tiene que llevar alguna letra o número.";
  if(taken && taken.some(t=>t.toLowerCase()===n.toLowerCase())) return "Ese nombre ya está en la partida. Prueba otro.";
  return null;
}
function shareBoxHTML(code){
  return `<div class="share"><div id="qr" class="qr" aria-label="Código QR de la partida"></div>
    <div class="stack" style="gap:6px;min-width:0"><span class="s-sub" style="text-align:left;font-weight:700">Enlace para Google Classroom</span>
      <code class="linkbox">${esc(gameLink(code))}</code>
      <div class="row" style="gap:8px"><button class="sbtn" data-action="copylink">Copiar enlace</button></div></div></div>`;
}
function drawQR(code){ const el=$("#qr"); if(!el) return; el.innerHTML=""; try{ new QRCode(el,{text:gameLink(code), width:118, height:118, colorDark:"#111111", colorLight:"#ffffff"}); }catch(e){ el.hidden=true; } }

/* ---------- game stage (shared) ---------- */
let G = null;
function openStage(custom){
  const st = $("#stage");
  st.className = "t-" + (custom.palette||"pizarra"); st.hidden = false; document.body.style.overflow = "hidden";
  st.innerHTML = `<div id="sbg">${sceneHTML(custom)}<div class="veil" id="veil" style="opacity:.2"></div>${particlesHTML(custom,16)}</div><div id="sct"></div>`;
  if(!(G && G.mode==="player")) Music.play(custom.music, null, custom.musicStart);
}
function veil(o){ const v=$("#veil"); if(v) v.style.opacity=o; }
function stopGame(){ if(!G) return; clearInterval(G.timer); (G.unsubs||[]).forEach(f=>{ try{ f(); }catch(e){} }); }
function closeStage(){
  if(G && G.mode==="host" && G.phase!=="end") FB.update("games/"+G.code, {phase:"closed"}).catch(()=>{});
  stopGame(); G=null; Music.stop(); $("#stage").hidden = true; $("#stage").innerHTML=""; document.body.style.overflow = "";
  if(location.hash.startsWith("#partida-")) history.replaceState(null, "", location.pathname);
  render();
}
function stageBar(){
  return `<div class="s-bar">
    <b style="font-family:var(--font-display);font-size:1.1rem">${esc(G.title)}</b>
    ${G.mode==="host"?`<span class="pill">Código ${G.code}</span>`:`<span class="pill">${esc(G.nick||"Vista previa")}</span>`}
    ${G.qi>=0 && G.phase!=="end"?`<span class="pill">${G.qi+1} / ${G.total}</span>`:""}
    <span class="spacer" style="flex:1"></span>
    <button class="sbtn" data-action="mute">${Music.muted?"🔇 Sin sonido":"🔊 Sonido"}</button>
    <button class="sbtn" data-action="closestage">Salir</button>
  </div>`;
}
function paint(inner){ $("#sct").innerHTML = stageBar() + `<div class="s-main">${inner}</div>`; }
const M = (o) => mascotHTML(G.custom, o);
const pts = (ms, limit) => Math.max(0, Math.round(1000*(1-.5*Math.min(1, ms/(limit*1000)))));

/* ---------- host (teacher screen) ---------- */
async function hostStart(quiz){
  let code; for(let i=0;i<20;i++){ code = String(100000 + Math.floor(Math.random()*900000)); if(!(await FB.get("games/"+code))) break; }
  const grupo = settings.groups.includes(settings.lastGroup) ? settings.lastGroup : (settings.groups[0] || "Sin grupo");
  await FB.set("games/"+code, {owner:S.user.uid, quizId:quiz.id, title:quiz.title, materia:quiz.materia, tema:quiz.tema, grupo, custom:quiz.custom,
    total:quiz.questions.length, questions:quiz.questions.map(q=>({text:q.text, answers:q.answers, time:q.time, img:q.img||null})), phase:"lobby", qi:-1, reveal:null, createdAt:FB.now()});
  await FB.set(`games/${code}/secret/key`, {correct:quiz.questions.map(q=>q.correct)});
  settings.entrySrc = quiz.id; save();
  G = {mode:"host", code, quiz, title:quiz.title, total:quiz.questions.length, custom:quiz.custom, grupo, players:{}, qi:-1, phase:"lobby", unsubs:[]};
  openStage(quiz.custom); veil(.4); paintLobby();
  G.unsubs.push(FB.watchColl(`games/${code}/players`, null, docs=>{
    docs.forEach(d=>{ if(!G.players[d.id]) G.players[d.id] = {uid:d.id, nick:d.nick, score:0, correct:0}; });
    Object.keys(G.players).forEach(id=>{ if(!docs.some(d=>d.id===id)) delete G.players[id]; });
    if(G.phase==="lobby"){ Music.sfx("join"); updateLobby(); }
  }));
  G.unsubs.push(FB.watchDoc("games/"+code, d=>{ if(d && d.qStart) G.qStart = d.qStart; }));
}
function paintLobby(){
  const c = G.custom;
  paint(`<div class="lobby">
      <div class="lobby-m"><div class="bubble">${esc(c.bubble)}</div>${M({size:"200px"})}</div>
      <div class="joinbox">
        <p class="s-sub">Entrad en la app con la cuenta del instituto y escribid el código</p>
        <div class="bigcode">${G.code}</div>
        <div class="row" style="justify-content:center"><label class="s-sub" for="grupo-sel">Grupo</label>
          <select id="grupo-sel" class="sbtn" data-grupo style="background:var(--s-panel);color:inherit">${settings.groups.map(g=>`<option ${g===G.grupo?"selected":""}>${g}</option>`).join("")}</select></div>
        ${shareBoxHTML(G.code)}
        <p class="s-sub" style="font-size:.85rem">Pulsa un nombre para expulsarlo de la partida.</p>
      </div>
    </div>
    <div class="mid"><h2 style="font-family:var(--font-display)" id="pcount">0 alumnos dentro</h2><button class="s-btn" data-action="hoststart" id="startbtn" disabled>Empezar</button></div>
    <div class="players" id="plist"></div>`);
  drawQR(G.code); updateLobby();
}
function updateLobby(){
  const pl=$("#plist"); if(!pl) return; const ps = Object.values(G.players);
  $("#pcount").textContent = `${ps.length} ${ps.length===1?"alumno":"alumnos"} dentro`; $("#startbtn").disabled = !ps.length;
  pl.innerHTML = ps.map(p=>`<button class="pchip" data-action="kick" data-uid="${p.uid}" title="Pulsa para expulsar">${esc(p.nick)}</button>`).join("");
}
async function hostNext(){
  G.qi++; if(G.qi >= G.total) return hostEnd();
  const q = G.quiz.questions[G.qi];
  G.phase = "question"; G.answers = {}; G.qStart = null; G.t0 = Date.now();
  await FB.update("games/"+G.code, {phase:"question", qi:G.qi, qStart:FB.now(), reveal:null});
  veil(.82); paintHostQuestion();
  if(G.ansUnsub) G.ansUnsub();
  G.ansUnsub = FB.watchColl(`games/${G.code}/answers`, ["qi","==",G.qi], docs=>{ docs.forEach(d=>{ G.answers[d.uid] = d; }); const na=$("#na"); if(na) na.textContent = Object.keys(G.answers).length; });
  G.unsubs.push(G.ansUnsub);
  clearInterval(G.timer); G.timer = setInterval(hostTick, 200);
}
function paintHostQuestion(){
  const q = G.quiz.questions[G.qi];
  paint(`<h1 class="s-title">${esc(q.text)}</h1>
    ${q.img?imgTag(q.img, 'class="qimg" alt=""'):""}
    <div class="mid"><div class="timer" id="tm">${q.time}</div>${M({size:"92px"})}<div class="center"><div class="bigcode" id="na" style="font-size:2.6rem;letter-spacing:0">0</div><span class="s-sub">respuestas</span></div>
      <button class="s-btn" data-action="hostskip">Mostrar respuesta</button></div>
    <div class="answers">${q.answers.map((a,j)=>a?`<div class="answer a${j}"><span class="lt">${"ABCD"[j]}</span>${esc(a)}</div>`:"").join("")}</div>`);
}
function hostTick(){
  const q = G.quiz.questions[G.qi]; const left = Math.max(0, Math.ceil(q.time - (Date.now()-G.t0)/1000));
  const tm=$("#tm"); if(tm) tm.textContent = left;
  const n = Object.keys(G.players).length;
  if(left<=0 || (n && Object.keys(G.answers).length>=n)) hostReveal();
}
async function hostReveal(){
  if(G.phase!=="question") return; G.phase="reveal"; clearInterval(G.timer);
  await new Promise(r=>setTimeout(r, 700)); // let the last answers arrive
  const q = G.quiz.questions[G.qi]; const counts=[0,0,0,0];
  const start = G.qStart && G.qStart.toMillis ? G.qStart.toMillis() : null;
  const ops = [];
  Object.values(G.answers).forEach(a=>{ const p = G.players[a.uid]; if(!p) return; counts[a.choice] = (counts[a.choice]||0)+1;
    if(a.choice===q.correct){ const ms = start && a.at && a.at.toMillis ? a.at.toMillis()-start : q.time*500; if(ms <= q.time*1000+2000){ p.correct++; p.score += pts(ms, q.time); } } });
  Object.values(G.players).forEach(p=>ops.push({type:"update", path:`games/${G.code}/players/${p.uid}`, data:{score:p.score, correct:p.correct}}));
  ops.push({type:"update", path:"games/"+G.code, data:{phase:"reveal", reveal:{qi:G.qi, correct:q.correct, counts}}});
  try{ await FB.batch(ops); }catch(e){ toast("Error al guardar: "+e.message); }
  const max = Math.max(1,...counts); Music.sfx("ok"); veil(.82);
  const ps = Object.values(G.players), top = [...ps].sort((a,b)=>b.score-a.score).slice(0,5);
  const pct = ps.length ? counts[q.correct]/ps.length : 0;
  paint(`<h1 class="s-title">${esc(q.text)}</h1>
    <div class="answers">${q.answers.map((a,j)=>a?`<div class="answer a${j} ${j===q.correct?"right":"dim"}"><span class="lt">${j===q.correct?"✓":"ABCD"[j]}</span>${esc(a)}<span class="cnt">${counts[j]}</span><span class="barf" style="width:${counts[j]/max*100}%"></span></div>`:"").join("")}</div>
    <div class="mid"><div class="row">${M({size:"84px", anim:pct>=.5?"cheer":"sad", mood:pct>=.5?"":"sad"})}<h2 style="font-family:var(--font-display)">${pct>=.5?"¡Muy bien!":"¡Uy! Esta costaba"}<br><span class="s-sub" style="font-size:1rem">Clasificación</span></h2></div>
      <button class="s-btn" data-action="hostnext">${G.qi+1<G.total?"Siguiente pregunta":"Ver resultados"}</button></div>
    <div class="rank">${top.map((p,i)=>`<div><span>${i+1}. ${esc(p.nick)}</span><span>${p.score}</span></div>`).join("")}</div>`);
}
async function hostEnd(){
  G.phase="end"; Music.sfx("end"); veil(.6);
  const roster = {}; (await FB.list(`games/${G.code}/roster`)).forEach(r=>roster[r.id]=r);
  const n = G.total, ps = Object.values(G.players);
  const ops = ps.map(p=>({type:"add", coll:"results", data:{owner:S.user.uid, gameCode:G.code, date:FB.now(), quizId:G.quiz.id, title:G.title, materia:G.quiz.materia, tema:G.quiz.tema, grupo:G.grupo, total:n,
    email:roster[p.uid]?.email||"", name:roster[p.uid]?.name||p.nick, nick:p.nick, correct:p.correct, points:p.score}}));
  ops.push({type:"update", path:"games/"+G.code, data:{phase:"end"}});
  try{ await FB.batch(ops); }catch(e){ toast("No se pudieron guardar las notas: "+e.message); }
  loadRecords(["owner","==",S.user.uid]).catch(()=>{});
  const rk = [...ps].sort((a,b)=>b.score-a.score);
  const pod = [rk[1],rk[0],rk[2]], hs=[110,150,80], cols=["var(--a2)","var(--a3)","var(--a1)"], pl=[2,1,3];
  paint(`<div class="center">${M({size:"150px", anim:"cheer", trophy:true})}</div>
    <h1 class="s-title">¡Fin de la partida!</h1>
    <div class="podium">${pod.map((p,i)=>p?`<div class="p"><span class="nm">${esc(p.nick)}</span><span>${p.score} pts</span><div class="blk" style="height:${hs[i]}px;background:${cols[i]}">${pl[i]}</div></div>`:"").join("")}</div>
    <div class="mid"><h2 style="font-family:var(--font-display)">Notas guardadas</h2><button class="s-btn" data-action="gonotas">Ir a Notas</button></div>
    <div class="s-table"><table><thead><tr><th>Jugador</th><th>Alumno/a</th><th class="num">Aciertos</th><th class="num">Puntos</th><th>Nota</th></tr></thead><tbody>
    ${rk.map(p=>`<tr><td><b>${esc(p.nick)}</b></td><td>${esc(roster[p.uid]?.name||"")}</td><td class="num">${p.correct} / ${n}</td><td class="num">${p.score}</td><td>${gradeHTML(gradeOf(p.correct,n))}</td></tr>`).join("")}</tbody></table></div>`);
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
  G = {mode:"player", code, nick, title:g.title, total:g.total, custom:g.custom, questions:g.questions, qi:-1, phase:"lobby", my:{}, me:{score:0, correct:0}, unsubs:[]};
  openStage(g.custom); veil(.25); paintPlayerLobby(0);
  G.unsubs.push(FB.watchDoc(`games/${code}/players/${S.user.uid}`, d=>{
    if(!d){ if(G.phase!=="end"){ stopGame(); G.phase="kicked"; paint(`<div class="joinbox"><h2 class="s-title">Has salido de la partida</h2><p>Si ha sido un error, vuelve a entrar con el código.</p></div>`); } return; }
    G.me = d; }));
  G.unsubs.push(FB.watchColl(`games/${code}/players`, null, docs=>{ G.count = docs.length; if(G.phase==="lobby") paintPlayerLobby(docs.length); }));
  G.unsubs.push(FB.watchDoc("games/"+code, d=>{ if(d) playerState(d); }));
}
function paintPlayerLobby(n){
  paint(`<div class="lobby"><div class="lobby-m"><div class="bubble">¡Ya estás dentro, ${esc(G.nick)}!</div>${M({size:"190px"})}</div>
    <div class="joinbox"><h2 class="s-title" style="font-size:1.6rem">Espera a que empiece la partida</h2><p class="s-sub">${n} ${n===1?"jugador":"jugadores"} en la sala</p></div></div>`);
}
function playerState(d){
  if(d.phase==="closed"){ stopGame(); G.phase="closed"; paint(`<div class="joinbox"><h2 class="s-title">La partida se ha cerrado</h2></div>`); return; }
  if(d.phase==="question" && (G.phase!=="question" || G.qi!==d.qi)){ G.phase="question"; G.qi=d.qi; G.qStartLocal = Date.now(); playerQuestion(); }
  else if(d.phase==="reveal" && G.phase!=="reveal"){ G.phase="reveal"; playerReveal(d.reveal); }
  else if(d.phase==="end" && G.phase!=="end"){ G.phase="end"; playerEnd(); }
}
function playerQuestion(){
  clearInterval(G.timer); const q = G.questions[G.qi]; veil(.82);
  if(G.my[G.qi]!=null) return paintWaiting();
  paint(`<div class="mid"><div class="timer" id="tm">${q.time}</div>${M({size:"80px"})}<span class="pill" style="background:var(--s-panel);border:1px solid var(--s-line);padding:6px 12px;border-radius:999px;font-weight:700">${G.me.score||0} pts</span></div>
    <h1 class="s-title">${esc(q.text)}</h1>
    ${q.img?imgTag(q.img, 'class="qimg" alt=""'):""}
    <div class="answers">${q.answers.map((a,j)=>a?`<button class="answer a${j}" data-action="pick" data-j="${j}"><span class="lt">${"ABCD"[j]}</span>${esc(a)}</button>`:"").join("")}</div>`);
  G.timer = setInterval(()=>{ const left=Math.max(0,Math.ceil(q.time-(Date.now()-G.qStartLocal)/1000)); const tm=$("#tm"); if(tm) tm.textContent=left; if(left<=0){ clearInterval(G.timer); if(G.my[G.qi]==null){ G.my[G.qi]=-1; paintWaiting("¡Se acabó el tiempo!"); } } }, 200);
}
function paintWaiting(msg){ paint(`<div class="joinbox">${M({size:"130px", anim:"float"})}<h2 class="s-title" style="font-size:1.6rem">${msg||"¡Respuesta enviada!"}</h2><p class="s-sub">Mira la pantalla de clase…</p></div>`); }
async function playerAnswer(j){
  if(G.phase!=="question" || G.my[G.qi]!=null) return;
  G.my[G.qi] = j; clearInterval(G.timer); paintWaiting();
  try{ await FB.set(`games/${G.code}/answers/${G.qi}_${S.user.uid}`, {uid:S.user.uid, qi:G.qi, choice:j, at:FB.now()}); }
  catch(e){ paintWaiting("No ha llegado a tiempo"); }
}
function playerReveal(r){
  clearInterval(G.timer); if(!r) return; const q = G.questions[r.qi]; const mine = G.my[r.qi]; const ok = mine===r.correct;
  Music.sfx(ok?"ok":"bad"); veil(.45);
  setTimeout(()=>{ if(G && G.phase==="reveal") paint(`<div class="fb ${ok?"good":"badf"}">${M({size:"120px", anim:ok?"cheer":"sad", mood:ok?"":"sad"})}<div class="big">${ok?"¡Correcto!":mine==null||mine<0?"¡Se acabó el tiempo!":"No era esa"}</div>
      <div>${ok?"¡Sigue así!":`La respuesta era: <b>${esc(q.answers[r.correct])}</b>`}</div><div>Llevas <b>${G.me.score||0}</b> puntos</div></div>`); }, 400);
}
function playerEnd(){
  stopGame(); Music.sfx("end"); veil(.35);
  setTimeout(()=>{ const n = G.total, c = G.me.correct||0, g = gradeOf(c,n);
    paint(`<div class="center">${M({size:"150px", anim:g>=2?"cheer":"sad", mood:g>=2?"":"sad", trophy:g===4})}</div>
    <h1 class="s-title">${g>=2?"¡Bien hecho!":"¡A repasar un poco!"}</h1>
    <div class="joinbox"><div class="bigcode" style="font-size:4rem;letter-spacing:0">${c} / ${n}</div><p>aciertos · ${G.me.score||0} puntos</p>
      <div style="font-size:1.3rem">${gradeHTML(g)}</div><p class="s-sub">${GRADE_NAME[g]}</p></div>
    <div class="center"><button class="s-btn" data-action="gomisnotas">Ver mis notas</button></div>`); }, 800);
}

/* ---------- local preview for the teacher (nothing is saved) ---------- */
function soloStart(quiz){
  G = {mode:"solo", quiz, title:quiz.title, total:quiz.questions.length, custom:quiz.custom, qi:-1, phase:"q", score:0, correct:0, nick:"Vista previa"};
  openStage(quiz.custom); soloNext();
}
function soloNext(){
  G.qi++; if(G.qi >= G.total) return soloEnd();
  const q = G.quiz.questions[G.qi]; G.phase="q"; G.t0 = Date.now(); veil(.82);
  paint(`<div class="mid"><div class="timer" id="tm">${q.time}</div>${M({size:"80px"})}<span class="pill" style="background:var(--s-panel);border:1px solid var(--s-line);padding:6px 12px;border-radius:999px;font-weight:700">${G.score} pts</span></div>
    <h1 class="s-title">${esc(q.text)}</h1>${q.img?imgTag(q.img, 'class="qimg" alt=""'):""}
    <div class="answers">${q.answers.map((a,j)=>a?`<button class="answer a${j}" data-action="spick" data-j="${j}"><span class="lt">${"ABCD"[j]}</span>${esc(a)}</button>`:"").join("")}</div>`);
  G.timer = setInterval(()=>{ const left=Math.max(0,Math.ceil(q.time-(Date.now()-G.t0)/1000)); const tm=$("#tm"); if(tm) tm.textContent=left; if(left<=0) soloAnswer(-1); }, 200);
}
function soloAnswer(j){
  if(G.phase!=="q") return; clearInterval(G.timer); G.phase="fb";
  const q = G.quiz.questions[G.qi]; const ok = j===q.correct; let p=0; if(ok){ p=pts(Date.now()-G.t0, q.time); G.score+=p; G.correct++; }
  Music.sfx(ok?"ok":"bad"); veil(.45);
  paint(`<div class="fb ${ok?"good":"badf"}">${M({size:"120px", anim:ok?"cheer":"sad", mood:ok?"":"sad"})}<div class="big">${ok?"¡Correcto!":j<0?"¡Se acabó el tiempo!":"No era esa"}</div>
      <div>${ok?`+${p} puntos`:`La respuesta era: <b>${esc(q.answers[q.correct])}</b>`}</div></div>
    <div class="center"><button class="s-btn" data-action="solonext">${G.qi+1<G.total?"Siguiente":"Ver resultado"}</button></div>`);
}
function soloEnd(){
  G.phase="end"; Music.sfx("end"); veil(.35); const n=G.total, g=gradeOf(G.correct,n);
  paint(`<div class="center">${M({size:"150px", anim:"cheer", trophy:g===4})}</div><h1 class="s-title">Vista previa terminada</h1>
    <div class="joinbox"><div class="bigcode" style="font-size:4rem;letter-spacing:0">${G.correct} / ${n}</div><div style="font-size:1.3rem">${gradeHTML(g)}</div><p class="s-sub">En la vista previa no se guarda ninguna nota.</p></div>
    <div class="center"><button class="s-btn" data-action="closestage">Volver al editor</button></div>`);
}

/* ---------- events ---------- */
const run = (p, ok) => Promise.resolve(p).then(()=>{ if(ok) toast(ok); }).catch(e=>{ console.error(e); toast("Algo ha fallado: "+(e.message||e)); });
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
      if(S.view==="notas" || S.view==="grupos") run(loadRecords(["owner","==",S.user.uid]).then(render));
      if(S.view==="misnotas") run(loadRecords(["email","==",S.user.email]).then(render));
      break;
    case "new": S.draft = {id:genId(), title:"", materia:"", tema:"", curso:"1º ESO", custom:packCustom("pizarra"), questions:[newQuestion()], _isNew:true}; S.view="editor"; render(); break;
    case "edit": { const q=JSON.parse(JSON.stringify(findQ())); q.questions.forEach(x=>{ while(x.answers.length<4) x.answers.push(""); }); S.draft=q; S.view="editor"; render(); window.scrollTo(0,0); break; }
    case "dup": { const q=JSON.parse(JSON.stringify(findQ())); q.id=genId(); q.title+=" (copia)"; run(saveQuiz(q).then(()=>{ quizzes.push(q); render(); }), "Quiz duplicado"); break; }
    case "host": run(hostStart(findQ())); break;
    case "cancel": Music.stop(); S.draft=null; S.view="quizzes"; render(); break;
    case "savequiz": case "previewgame": {
      const err = validateDraft(S.draft); if(err){ toast(err); break; }
      const clean = cleanDraft(S.draft);
      if(a==="previewgame"){ soloStart(clean); break; }
      b.disabled = true;
      run(saveQuiz(clean).then(()=>{ const i = quizzes.findIndex(q=>q.id===clean.id); if(i>=0) quizzes[i]=clean; else quizzes.push(clean);
        Music.stop(); S.draft=null; S.view="quizzes"; render(); toast("Quiz guardado"); if(settings.entrySrc===clean.id) save(); })).finally(()=>{ b.disabled=false; });
      break; }
    case "delquiz": if(b.dataset.confirm){ const qid=S.draft.id; run(FB.del("quizzes/"+qid).then(()=>{ quizzes = quizzes.filter(q=>q.id!==qid); S.draft=null; S.view="quizzes"; render(); }), "Quiz eliminado"); } else { b.dataset.confirm="1"; b.textContent="Pulsa otra vez para eliminar"; } break;
    case "qadd": S.draft.questions.push(newQuestion()); render(); break;
    case "qdel": S.draft.questions.splice(+b.dataset.i,1); render(); break;
    case "qup": case "qdown": { const i=+b.dataset.i, j=a==="qup"?i-1:i+1; const qs=S.draft.questions; [qs[i],qs[j]]=[qs[j],qs[i]]; render(); break; }
    case "qimgdel": S.draft.questions[+b.dataset.i].img=null; render(); break;
    case "correct": S.draft.questions[+b.dataset.i].correct=+b.dataset.j; render(); break;
    case "palette": ambTarget().palette=b.dataset.v; if(S.view==="entrada") save(); render(); break;
    case "emojidel": { const c=ambTarget(); const l=emojiList(c.emojis); l.splice(+b.dataset.i,1); c.emojis=l.join(""); S.diyOpen=true; if(S.view==="entrada") save(); render(); break; }
    case "emocat": S.emoCat=b.dataset.v; S.diyOpen=true; render(); break;
    case "emopick": { const c=ambTarget(); const l=emojiList(c.emojis); const x=b.dataset.v; const i=l.indexOf(x);
      if(i>=0) l.splice(i,1); else if(l.length>=4){ toast("Ya tienes 4 emojis. Quita uno tocándolo arriba o en el banco."); break; } else l.push(x);
      c.emojis=l.join(""); S.diyOpen=true; if(S.view==="entrada") save(); render(); break; }
    case "emojiclr": ambTarget().emojis=""; S.diyOpen=true; if(S.view==="entrada") save(); render(); break;
    case "pack": applyPack(ambTarget(), b.dataset.v); if(S.view==="entrada") save(); render(); break;
    case "listen": Music.muted=false; Music.play(S.draft.custom.music, null, S.draft.custom.musicStart); if(String(S.draft.custom.music).startsWith("song:") && !Music.buffers[S.draft.custom.music.slice(5)]) toast("Cargando la canción…"); break;
    case "delsong": if(b.dataset.confirm){ const sid=b.dataset.v; Music.stop(); run(deleteSong(sid).then(()=>{ if(S.draft && S.draft.custom.music==="song:"+sid) S.draft.custom.music="arcade"; render(); }), "Canción borrada"); } else { b.dataset.confirm="1"; b.textContent="Pulsa otra vez para borrarla"; } break;
    case "stopmusic": Music.stop(); break;
    case "copyprompt": copyText(askPrompt(readAsk()), "Petición copiada. Pégala en Claude."); break;
    case "askclaude": { const a=readAsk(); if(!a.tema){ toast("Escribe primero el tema del cuestionario."); $("#ask-tema")?.focus(); break; }
      window.open("https://claude.ai/new?q="+encodeURIComponent(askPrompt(a)), "_blank", "noopener"); break; }
    case "impexample": S.importText = IMPORT_EXAMPLE; render(); break;
    case "doimport": { const r=parseImport(S.importText); if(r.error) break; const q=r.quiz;
      S.draft = {id:genId(), title:q.title||"Quiz importado", materia:q.materia||"Sin materia", tema:q.tema||"General", curso:q.curso||"1º ESO", custom:packCustom("pizarra"), questions:q.questions.map(x=>({...x, img:null})), _isNew:true};
      S.view="editor"; S.importText=null; render(); window.scrollTo(0,0); toast("Revisa el quiz y pulsa Guardar"); break; }
    case "ntab": S.notasTab=b.dataset.v; render(); break;
    case "addgroup": { const n=($("#newgroup").value||"").trim().replace(/\s+/g," "); if(!n) break; if(settings.groups.some(g=>g.toLowerCase()===n.toLowerCase())){ toast("Ese grupo ya existe"); break; } settings.groups.push(n); save(); render(); toast("Grupo añadido"); break; }
    case "delgroup": if(b.dataset.confirm){ settings.groups = settings.groups.filter(g=>g!==b.dataset.v); save(); render(); } else { b.dataset.confirm="1"; b.textContent="¿Seguro?"; } break;
    case "rengroup": S.renaming=b.dataset.v; render(); setTimeout(()=>$("#rengroup")?.focus(),30); break;
    case "cancelrename": S.renaming=null; render(); break;
    case "dorename": { const old=S.renaming, n=($("#rengroup").value||"").trim().replace(/\s+/g," "); if(!n || n===old){ S.renaming=null; render(); break; }
      if(settings.groups.some(g=>g!==old && g.toLowerCase()===n.toLowerCase())){ toast("Ya hay un grupo con ese nombre"); break; }
      const ids = records.filter(r=>r.grupo===old).flatMap(r=>r.ids);
      run(FB.batch(ids.map(id=>({type:"update", path:"results/"+id, data:{grupo:n}}))).then(()=>{ settings.groups = settings.groups.map(g=>g===old?n:g); if(settings.lastGroup===old) settings.lastGroup=n; records.forEach(r=>{ if(r.grupo===old) r.grupo=n; }); S.renaming=null; save(); render(); }), "Grupo renombrado"); break; }
    case "seegroup": S.view="notas"; S.notasTab="grupo"; S.filt={materia:"",tema:"",grupo:b.dataset.v}; render(); window.scrollTo(0,0); break;
    case "seed": { b.disabled=true; const qs = JSON.parse(JSON.stringify(SAMPLE_QUIZZES)).map(q=>({...q, id:genId(), custom:normCustom(q.custom)}));
      qs.forEach(q=>{ delete q.code; q.questions.forEach(x=>x.img=null); });
      run(Promise.all(qs.map(saveQuiz)).then(()=>{ quizzes.push(...qs); render(); }), "Quizzes de ejemplo añadidos"); break; }
    case "csv": copyText(buildCSV(), "Copiado. Pégalo en Excel o Google Sheets"); break;
    case "login": S.loginErr=""; run(FB.signIn()); break;
    case "logout": run(FB.signOut()); break;
    case "join": {
      const c = ($("#code").value||"").replace(/\D/g,"");
      if(c.length<6){ S.joinErr="El código tiene 6 cifras."; render(); break; }
      b.disabled = true;
      run(FB.get("games/"+c).then(async g=>{
        if(!g || g.phase==="closed" || g.phase==="end"){ S.joinErr="No hay ninguna partida abierta con ese código. Revisa la pantalla de clase."; return render(); }
        const mine = await FB.get(`games/${c}/players/${S.user.uid}`);
        S.joinErr=""; S.prefill=""; S.pendingGame = {...g, code:c};
        if(mine){ S.pendingGame.custom = normCustom(g.custom); return playerOpen(c, mine.nick); }   // rejoin after a reload
        if(g.phase!=="lobby"){ S.pendingGame=null; S.joinErr="Esta partida ya ha empezado. Pide a tu profesor/a que la vuelva a lanzar."; return render(); }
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
    case "copylink": copyText(gameLink(G.code), "Enlace copiado. Pégalo en Google Classroom"); break;
    case "kick": { const u=b.dataset.uid; run(FB.batch([{type:"delete", path:`games/${G.code}/players/${u}`},{type:"delete", path:`games/${G.code}/roster/${u}`}]), "Jugador expulsado"); break; }
    case "closestage": closeStage(); break;
    case "mute": Music.muted=!Music.muted; if(Music.muted) Music.stop(); else if(G.mode!=="player") Music.play(G.custom.music, null, G.custom.musicStart); b.textContent = Music.muted?"🔇 Sin sonido":"🔊 Sonido"; break;
    case "hoststart": run(hostNext()); break;
    case "hostskip": run(hostReveal()); break;
    case "hostnext": run(hostNext()); break;
    case "gonotas": closeStage(); S.view="notas"; S.notasTab="partida"; render(); run(loadRecords(["owner","==",S.user.uid]).then(render)); break;
    case "pick": playerAnswer(+b.dataset.j); break;
    case "spick": soloAnswer(+b.dataset.j); break;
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
  const t = e.target;
  if(t.dataset.filt){ S.filt[t.dataset.filt]=t.value; if(t.dataset.filt==="materia") S.filt.tema=""; render(); }
  if(t.dataset.band!==undefined || t.dataset.bandsn!==undefined){ render(); }
  if(t.dataset.grupo!==undefined && G){ G.grupo=t.value; settings.lastGroup=t.value; save(); FB.update("games/"+G.code, {grupo:t.value}).catch(()=>{}); }
  if(t.dataset.recgrupo!==undefined){ const r = records.find(x=>x.id===t.dataset.recgrupo); if(r){ const g=t.value;
    run(FB.batch(r.ids.map(id=>({type:"update", path:"results/"+id, data:{grupo:g}}))).then(()=>{ r.grupo=g; render(); }), "Partida movida a "+g); } }
  if(t.dataset.amb && t.tagName==="SELECT"){ ambTarget()[t.dataset.amb]=t.value; if(t.dataset.amb==="music") Music.stop(); if(S.view==="entrada") save(); render(); }
  if(t.dataset.entrysrc!==undefined){ settings.entrySrc=t.value; save(); render(); }
  if(t.dataset.upload==="song" && t.files && t.files[0]){
    const f = t.files[0]; t.value = "";
    run(uploadSong(f).then(s=>{ SONGS.push(s); if(S.draft){ S.draft.custom.music="song:"+s.id; S.draft.custom.musicStart=0; } render(); toast("Canción subida: "+s.name); }));
    return;
  }
  if(t.dataset.upload && t.files && t.files[0]){
    const f = t.files[0], kind = t.dataset.upload;
    const apply = url=>{ const c=ambTarget();
      if(kind==="bg"){ c.bg=url; c.scene="photo"; } else if(kind==="mascot"){ c.mascotImg=url; c.costume="own"; } else S.draft.questions[+t.dataset.i].img=url;
      if(S.view==="entrada") save(); render(); };
    t.value = "";
    if(f.type==="image/gif" || /\.gif$/i.test(f.name)) run(uploadMedia(f).then(apply), "GIF subido");   // animated: stored as is
    else readImage(f, kind==="bg"?1200:kind==="mascot"?500:700, apply);
  }
});
document.addEventListener("keydown", e=>{
  if(e.key==="Enter" && e.target.id==="nick"){ $('[data-action="play"]').click(); }
  if(e.key==="Enter" && e.target.id==="newgroup"){ $('[data-action="addgroup"]').click(); }
  if(e.key==="Enter" && e.target.id==="rengroup"){ $('[data-action="dorename"]').click(); }
  if(e.key==="Enter" && e.target.id==="code"){ $('[data-action="join"]').click(); }
});
function ambTarget(){ return S.view==="editor" && S.draft ? S.draft.custom : settings.entry; }
document.addEventListener("toggle", e=>{ if(e.target.id==="diy") S.diyOpen = e.target.open; }, true);
function copyText(txt, msg){
  if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(txt).then(()=>toast(msg)).catch(()=>fallbackCopy(txt)); } else fallbackCopy(txt);
}
function fallbackCopy(txt){
  const ta=document.createElement("textarea"); ta.value=txt; ta.style.position="fixed"; ta.style.opacity="0"; document.body.appendChild(ta); ta.select();
  let ok=false; try{ ok=document.execCommand("copy"); }catch(e){} ta.remove(); toast(ok?"Copiado":"No se pudo copiar automáticamente");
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
    if(!email.endsWith("@"+DOMAIN)){ S.loginErr = `La cuenta ${email} no es del instituto. Entra con tu correo @${DOMAIN}.`; await FB.signOut(); return; }
    S.user = {uid:u.uid, email, name:u.displayName||email.split("@")[0]}; S.isTeacher = FB.TEACHERS.includes(email);
    S.loading = true; render();
    try{
      await loadSettings();
      if(S.isTeacher){ await loadTeacherData(); if(!S.prefill){ S.role="prof"; S.view="quizzes"; } }
      else { S.role="alu"; if(S.view!=="misnotas") S.view="entrar"; await loadRecords(["email","==",email]); }
    }catch(e){ console.error(e); toast("No se pudieron cargar los datos: "+e.message); }
    S.loading=false; render();
  });
};
