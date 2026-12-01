// ============================================================
//  CONFIGURACIÓN DE "FINANZAS DEL HOGAR"
//  Edita este archivo UNA sola vez antes de subir la app.
// ============================================================
window.APP_CONFIG = {

  // 1) Pega aquí la configuración de tu proyecto Firebase
  //    (Consola Firebase > Configuración del proyecto > Tus apps > App web > "Config").
  //    Mientras lo dejes en null, la app funciona en MODO PRUEBA:
  //    los datos se guardan solo en el teléfono donde la abras (no se comparten).
  firebase: {
    apiKey: "AIzaSyDMsSEMh6vXq6NlZ-0cDkbC8BsTnPWx14Q",
    authDomain: "finanzas-jym.firebaseapp.com",
    projectId: "finanzas-jym",
    storageBucket: "finanzas-jym.firebasestorage.app",
    messagingSenderId: "594309707808",
    appId: "1:594309707808:web:1840bec1904e0a05b6e445"
  },
  /* Ejemplo:
  firebase: {
    apiKey: "AIza....",
    authDomain: "finanzas-hogar-xxxx.firebaseapp.com",
    projectId: "finanzas-hogar-xxxx",
    storageBucket: "finanzas-hogar-xxxx.appspot.com",
    messagingSenderId: "1234567890",
    appId: "1:1234567890:web:abcdef123456"
  },
  */

  // 2) Identificador del hogar (cualquier texto sin espacios). Ambos usan el mismo.
  hogarId: "hogar-perero-campozano",

  // 3) Correos autorizados y el nombre con que aparece cada uno.
  //    Deben ser los mismos correos que pongas en las reglas de Firestore.
  usuarios: {
    "juanperero92@hotmail.com": "Juan",
    "melycampozano@hotmail.com": "Melissa"
  },

  // 4) Personas del hogar (para filtrar y asignar movimientos)
  personas: ["Juan", "Melissa"],

  // 5) Con cuántos días de anticipación mostrar alertas de pago
  diasAlerta: 7
};
