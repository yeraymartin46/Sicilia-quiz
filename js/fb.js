// Conexión con Firebase (inicio de sesión con Google y base de datos Firestore).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, onSnapshot, serverTimestamp, writeBatch, Bytes } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, TEACHERS } from "./config.js";

if(firebaseConfig.apiKey === "PEGAR_AQUI"){
  document.getElementById("app").innerHTML = `<div class="panel" style="margin-top:30px"><h2>Falta configurar Firebase</h2><p class="muted">Enganxa la configuració del teu projecte a <code>js/config.js</code>.</p></div>`;
  throw new Error("Firebase sin configurar");
}
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ hd: "iesicilia.cat", prompt: "select_account", hl: "ca" });

const ref = p => doc(db, ...p.split("/"));
const withId = d => ({ id: d.id, ...d.data() });
const q = (coll, cond) => cond ? query(collection(db, ...coll.split("/")), where(cond[0], cond[1], cond[2])) : collection(db, ...coll.split("/"));

window.startApp({
  TEACHERS: TEACHERS.map(e => e.toLowerCase()),
  now: () => serverTimestamp(),
  async get(p){ const s = await getDoc(ref(p)); return s.exists() ? withId(s) : null; },
  set(p, data){ return setDoc(ref(p), data); },
  update(p, data){ return updateDoc(ref(p), data); },
  del(p){ return deleteDoc(ref(p)); },
  async list(coll, cond){ return (await getDocs(q(coll, cond))).docs.map(withId); },
  watchDoc(p, cb){ return onSnapshot(ref(p), s => cb(s.exists() ? withId(s) : null), e => console.error(e)); },
  watchColl(coll, cond, cb){ return onSnapshot(q(coll, cond), s => cb(s.docs.map(withId)), e => console.error(e)); },
  async batch(ops){
    for(let i = 0; i < ops.length; i += 450){
      const b = writeBatch(db);
      ops.slice(i, i + 450).forEach(o => {
        if(o.type === "set") b.set(ref(o.path), o.data);
        else if(o.type === "update") b.update(ref(o.path), o.data);
        else if(o.type === "delete") b.delete(ref(o.path));
        else if(o.type === "add") b.set(doc(collection(db, ...o.coll.split("/"))), o.data);
      });
      await b.commit();
    }
  },
  async signIn(){
    // Google's window opens as a popup. A redirect is not used as a fallback: on github.io it fails in current Chrome (Chromebooks) and Safari.
    try{ await signInWithPopup(auth, provider); }
    catch(e){
      if(e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request" || e.code === "auth/user-cancelled") return;
      if(e.code === "auth/popup-blocked") throw new Error("El navegador ha bloquejat la finestra de Google. Prem la icona de finestra bloquejada a la barra d’adreces, tria «Permet sempre» i torna a prémer «Continua amb Google».");
      if(e.code === "auth/network-request-failed") throw new Error("No hi ha connexió amb Google. Comprova la wifi i torna-ho a provar.");
      if(e.code === "auth/operation-not-supported-in-this-environment" || e.code === "auth/web-storage-unsupported") throw new Error("Aquest navegador no permet iniciar sessió aquí. Obre la pàgina a Chrome (no en mode d’incògnit) i torna-ho a provar.");
      throw e;
    }
  },
  setBytes(p, u8){ return setDoc(ref(p), { data: Bytes.fromUint8Array(u8) }); },
  async getBytes(p){ const s = await getDoc(ref(p)); return s.exists() ? s.data().data.toUint8Array() : new Uint8Array(0); },
  signOut(){ return signOut(auth); },
  onUser(cb){ onAuthStateChanged(auth, cb); }
});
