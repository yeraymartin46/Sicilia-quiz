// ===== Configuración de Sicília Quiz =====
// 1) Pega aquí la configuración web de tu proyecto de Firebase
//    (Consola de Firebase > Configuración del proyecto > Tus apps > SDK setup and configuration > Config).
export const firebaseConfig = {
  apiKey: "PEGAR_AQUI",
  authDomain: "PEGAR_AQUI",
  projectId: "PEGAR_AQUI",
  storageBucket: "PEGAR_AQUI",
  messagingSenderId: "PEGAR_AQUI",
  appId: "PEGAR_AQUI"
};
// 2) Correos del profesorado (pueden crear quizzes, lanzar partidas y ver todas las notas).
//    Si añades a alguien aquí, añádelo también en firestore.rules.
export const TEACHERS = ["yeraymartin@iesicilia.cat"];
