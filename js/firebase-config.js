// js/firebase-config.js - Inicialización de Firebase (Versión Compat)

const firebaseConfig = {
  apiKey: "AIzaSyC8ZffsMzbNHfo9w_QaE0s4HU2SNlkiUVE",
  authDomain: "devconnect-pwa-e6814.firebaseapp.com",
  projectId: "devconnect-pwa-e6814",
  storageBucket: "devconnect-pwa-e6814.firebasestorage.app",
  messagingSenderId: "1076487055160",
  appId: "1:1076487055160:web:9199e8c7047eb8481143cd"
};

// Inicializamos Firebase
firebase.initializeApp(firebaseConfig);

// Obtenemos referencia a Cloud Firestore y la exponemos globalmente
const dbFirestore = firebase.firestore();
window.dbFirestore = dbFirestore;

console.log('[Firebase] SDK conectado e inicializado correctamente.');