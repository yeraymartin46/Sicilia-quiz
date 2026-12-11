/* Sicília Quiz: repàs de les preguntes més fallades.
   Cada partida guarda, per a cada alumne, quines preguntes ha encertat (ok) i quines ha fallat (wrong),
   amb una empremta curta de cada pregunta. Amb això el professorat veu les més fallades i en pot fer un quiz de repàs. */

// Short fingerprint of a question (same for the quiz in the editor and for the version played in class)
function qSig(q){
  const t = qType(q);
  let extra = [];
  if(t==="match") extra = q.pairs ? q.pairs.map(p=>p.l||"") : (q.left||[]).map(L=>L.t||"");
  else if(t==="order") extra = [...(q.items||[])].sort();
  else if(t!=="type") extra = q.answers||[];
  const str = t+"|"+normText(q.text)+"|"+normText(extra.join(" / "));
  let h = 0x811c9dc5; for(let i=0;i<str.length;i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h>>>0).toString(36);
}
// Called by hostReveal after each question: notes who got it right
function logQuestion(q, isOk){
  if(!G || !G.log || G.exam || !isGraded(q)) return; // exam games do not feed the review
  const k = qSig(q), txt = String(q.text||"").slice(0,160);
  Object.keys(G.players).forEach(id=>{ const l = (G.log[id] ||= {ok:[], wrong:[], wrongTxt:[]});
    if(isOk(id)) l.ok.push(k); else { l.wrong.push(k); l.wrongTxt.push(txt); } });
}
const logOf = id => { if(G && G.exam) return {}; const l = G && G.log && G.log[id]; return l ? {ok:l.ok, wrong:l.wrong, wrongTxt:l.wrongTxt} : {ok:[], wrong:[], wrongTxt:[]}; };

/* ---------- professorat: pestanya «Repàs» ---------- */
S.rep = {grupo:"", materia:"", quiz:"", n:10};
// All questions of the teacher's quizzes, by fingerprint
function questionIndex(){
  const idx = {};
  quizzes.forEach(qz=>(qz.questions||[]).forEach(q=>{ if(!isGraded(q)) return; const k=qSig(q); if(!idx[k]) idx[k] = {q, quiz:qz}; }));
  return idx;
}
// Fail statistics, with the group filter applied
function failStats(){
  const idx = questionIndex(), st = {};
  let tracked = 0;
  records.filter(r=>!r.exam && (!S.rep.grupo || r.grupo===S.rep.grupo)).forEach(r=>r.results.forEach(x=>{
    if(!Array.isArray(x.wrong)) return; tracked++;
    (x.ok||[]).forEach(k=>{ if(idx[k]) (st[k] ||= {k, ...idx[k], ok:0, bad:0, who:new Set()}).ok++; });
    x.wrong.forEach(k=>{ if(idx[k]){ const s=(st[k] ||= {k, ...idx[k], ok:0, bad:0, who:new Set()}); s.bad++; s.who.add(x.name||x.email); } });
  }));
  const list = Object.values(st).map(s=>({...s, n:s.ok+s.bad, pct:s.bad/Math.max(1,s.ok+s.bad)}));
  return {list, tracked};
}
const matName = m => (m||"").trim() || "Sense matèria";
function repasSelection(list){ return list.filter(s=>s.bad>0).sort((a,b)=>b.pct-a.pct || b.bad-a.bad); }
function viewRepas(){
  const R = S.rep, {list, tracked} = failStats();
  const grupos = [...new Set([...settings.groups.filter(g=>records.some(r=>r.grupo===g)), ...records.map(r=>r.grupo)])];
  const materias = [...new Set(list.map(s=>matName(s.quiz.materia)))].sort();
  if(R.materia && !materias.includes(R.materia)) R.materia = "";
  const quizOpts = [...new Map(list.filter(s=>!R.materia || matName(s.quiz.materia)===R.materia).map(s=>[s.quiz.id, s.quiz])).values()];
  if(R.quiz && !quizOpts.some(q=>q.id===R.quiz)) R.quiz = "";
  const shown = repasSelection(list.filter(s=>(!R.materia || matName(s.quiz.materia)===R.materia) && (!R.quiz || s.quiz.id===R.quiz)));
  const byM = {}; shown.forEach(s=>(byM[matName(s.quiz.materia)] ||= []).push(s));
  const sel = (k, opts, all) => `<select class="inp" style="width:auto" data-rep="${k}" aria-label="${all}"><option value="">${all}</option>${opts.map(([v,l])=>`<option value="${esc(v)}" ${v===R[k]?"selected":""}>${esc(l)}</option>`).join("")}</select>`;
  let body;
  if(!tracked) body = `<div class="panel center muted">Encara no hi ha dades de repàs${R.grupo?" per a aquest grup":""}. A partir d'ara, cada partida que acabi guardarà quines preguntes falla cada alumne, i les més fallades apareixeran aquí.</div>`;
  else if(!shown.length) body = `<div class="panel center muted">Cap pregunta fallada amb aquests filtres. Molt bé! 🎉</div>`;
  else body = Object.entries(byM).sort((a,b)=>a[0].localeCompare(b[0])).map(([m,l])=>{
    const n = Math.min(R.n, l.length);
    return `<div class="group-h"><h2>📚 ${esc(m)}</h2><span class="count">${l.length} ${l.length===1?"pregunta fallada":"preguntes fallades"}</span><span class="spacer"></span>
        <button class="btn small ghost" data-action="rep-try" data-m="${esc(m)}">Prova-ho tu</button>
        <button class="btn primary small" data-action="rep-host" data-m="${esc(m)}">Llançar repàs (${n} ${n===1?"pregunta":"preguntes"})</button></div>
      <div class="tbl"><table><thead><tr><th class="num">#</th><th>Pregunta</th><th>Quiz</th><th>Han fallat</th></tr></thead><tbody>
      ${l.map((s,i)=>`<tr class="${i<R.n?"":"rep-out"}"><td class="num">${i+1}</td><td><b>${esc(s.q.text)}</b><br><span class="muted" style="font-size:.8rem">${QTYPES[qType(s.q)].icon} ${QTYPES[qType(s.q)].name}</span></td>
        <td class="muted" style="font-size:.85rem">${esc(s.quiz.title)}${s.quiz.tema && s.quiz.tema!==s.quiz.title?`<br>${esc(s.quiz.tema)}`:""}</td>
        <td><div class="rep-bar" title="${esc([...s.who].sort().join(", "))}"><span style="width:${Math.round(s.pct*100)}%"></span></div><span style="font-size:.85rem"><b>${Math.round(s.pct*100)} %</b> · ${s.bad} de ${s.n}</span></td></tr>`).join("")}
      </tbody></table></div>`; }).join("");
  return `<div class="stack">
    <div><h1>Repàs</h1><p class="muted">Les preguntes que més falla l'alumnat, de més a menys fallada (no hi compten els exàmens). Amb un botó en fas un quiz de repàs amb les primeres de la llista i el llances com una partida normal (les notes es guarden amb el tema «Repàs»). Passa el dit o el ratolí per sobre de la barra per veure qui l'ha fallada.</p></div>
    <div class="row">
      ${sel("grupo", grupos.map(g=>[g,g]), "Tots els grups")}
      ${sel("materia", materias.map(m=>[m,m]), "Totes les matèries")}
      ${sel("quiz", quizOpts.map(q=>[q.id,q.title]), "Tots els quizzes")}
      <span class="spacer"></span>
      <label class="label" style="margin:0" for="rep-n">Preguntes del repàs</label>
      <select class="inp" style="width:auto" id="rep-n" data-rep="n">${[5,10,15,20,30].map(v=>`<option ${v===R.n?"selected":""}>${v}</option>`).join("")}</select>
    </div>
    ${body}</div>`;
}
// Builds the review quiz for one subject from the current filters
function buildRepas(m){
  const R = S.rep, {list} = failStats();
  const pick = repasSelection(list.filter(s=>matName(s.quiz.materia)===m && (!R.quiz || s.quiz.id===R.quiz))).slice(0, R.n);
  if(!pick.length) return null;
  const count = {}; pick.forEach(s=>count[s.quiz.id]=(count[s.quiz.id]||0)+1);
  const main = pick.find(s=>count[s.quiz.id]===Math.max(...Object.values(count))).quiz;
  const one = Object.keys(count).length===1;
  return {id:"repas", repas:true, title:"Repàs · "+(one ? main.title : m)+(R.grupo?" · "+R.grupo:""), materia:main.materia, tema:"Repàs", curso:main.curso,
    custom:main.custom, questions:pick.map(s=>JSON.parse(JSON.stringify(s.q)))};
}
document.addEventListener("click", e=>{
  const b = e.target.closest("[data-action^='rep-']"); if(!b) return;
  const quiz = buildRepas(b.dataset.m); if(!quiz){ toast("No hi ha preguntes fallades per fer el repàs."); return; }
  if(b.dataset.action==="rep-host"){
    if(S.rep.grupo && settings.groups.includes(S.rep.grupo)){ settings.lastGroup = S.rep.grupo; } // the lobby starts with the group being reviewed
    run(hostStart(quiz));
  } else soloStart(quiz);
});
document.addEventListener("change", e=>{
  const k = e.target.dataset.rep; if(k===undefined) return;
  S.rep[k] = k==="n" ? +e.target.value : e.target.value;
  if(k==="materia") S.rep.quiz = "";
  render();
});

/* ---------- alumnat: «Preguntes per repassar» a Les meves notes ---------- */
function misRepasHTML(mine){
  const me = S.user.email, pend = {};
  [...mine].filter(r=>!r.exam).sort((a,b)=>a.date.localeCompare(b.date)).forEach(r=>{ const x = r.results.find(y=>y.email===me); if(!x || !Array.isArray(x.wrong)) return;
    (x.ok||[]).forEach(k=>{ delete pend[k]; }); // answered right later: no longer pending
    x.wrong.forEach((k,i)=>{ const p = (pend[k] ||= {text:(x.wrongTxt||[])[i]||"", materia:matName(r.materia), tema:r.tema, n:0}); p.n++; }); });
  const items = Object.values(pend).filter(p=>p.text);
  if(!items.length) return "";
  const byM = {}; items.forEach(p=>(byM[p.materia] ||= []).push(p));
  return `<div class="group-h"><h2>🔁 Preguntes per repassar</h2><span class="count">${items.length}</span></div>
    <p class="muted" style="margin-top:-4px">Les preguntes que has fallat i encara no has encertat en cap partida posterior. Quan n'encertis una, desapareixerà de la llista.</p>
    ${Object.entries(byM).sort((a,b)=>a[0].localeCompare(b[0])).map(([m,l])=>`<p class="label" style="margin:12px 0 6px">${esc(m)}</p>
      <div class="tbl"><table><tbody>${l.sort((a,b)=>b.n-a.n).map(p=>`<tr><td>${esc(p.text)}</td><td class="muted" style="font-size:.85rem">${esc(p.tema||"")}</td><td class="num" style="white-space:nowrap">${p.n>1?`fallada ${p.n} cops`:""}</td></tr>`).join("")}</tbody></table></div>`).join("")}`;
}
