// ===== Configuración de Sicília Quiz =====
// 1) Pega aquí la configuración web de tu proyecto de Firebase
//    (Consola de Firebase > Configuración del proyecto > Tus apps > SDK setup and configuration > Config).
export const firebaseConfig = {
  apiKey: "AIzaSyBlt8P2fkMHLQK13H3K3XFVtCGS1iwfATk",
  authDomain: "sicilia-quiz.firebaseapp.com",
  projectId: "sicilia-quiz",
  storageBucket: "sicilia-quiz.firebasestorage.app",
  messagingSenderId: "538548291319",
  appId: "1:538548291319:web:b9ab671c45519d752575f2"
};
// 2) Correos del profesorado (pueden crear quizzes, lanzar partidas y ver todas las notas).
//    Si añades a alguien aquí, añádelo también en firestore.rules.
export const TEACHERS = ["yeraymartin@iesicilia.cat"];
