importScripts('https://cdn.jsdelivr.net/npm/idb@7/build/umd.js');

const CACHE_NAME = 'devconnect-shell-v5';
const FIREBASE_PROJECT_ID = 'devconnect-pwa-e6814';
const FIRESTORE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/posts`;

const STATIC_ASSETS = [
    './',
    './index.html',
    './css/style.css',
    './js/firebase-config.js',
    './js/db.js',
    './js/app.js',
    './manifest.json',
    './images/icon-192x192.png',
    './images/icon-512x512.png',
    'https://cdn.jsdelivr.net/npm/idb@7/build/umd.js'
];

// INSTALL: Precaché de recursos
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(STATIC_ASSETS))
            .then(() => self.skipWaiting())
    );
});

// ACTIVATE: Limpiar cachés antiguas y tomar control
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys => {
            return Promise.all(
                keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
            );
        }).then(() => self.clients.claim())
    );
});

// FETCH: Estrategia Cache First
self.addEventListener('fetch', event => {
    if (
        event.request.method !== 'GET' ||
        event.request.url.includes('firestore.googleapis.com') ||
        event.request.url.includes('gstatic.com') ||
        event.request.url.includes('google.com')
    ) {
        return;
    }

    event.respondWith(
        caches.match(event.request)
            .then(response => response || fetch(event.request))
            .catch(err => console.error('SW: Error en fetch/caché:', err))
    );
});

// SYNC: para la Sincronización automática hacia Cloud Firestore
self.addEventListener('sync', event => {
    console.log('[SW-Sync] Evento sync recibido:', event.tag);

    if (event.tag === 'sync-posts-tag') {
        event.waitUntil(sincronizarPostsConFirestore());
    }
});

async function sincronizarPostsConFirestore() {
    const db = await idb.openDB('devconnect-db', 2);
    const pendientes = await db.getAll('sync-posts');

    console.log(`[SW-Sync] Registros en cola sync-posts: ${pendientes.length}`);

    for (const post of pendientes) {
        try {
            const response = await fetch(FIRESTORE_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fields: {
                        autor: { stringValue: post.autor },
                        contenido: { stringValue: post.contenido },
                        fecha: { timestampValue: new Date().toISOString() }
                    }
                })
            });

            if (response.ok) {
                const tx = db.transaction('sync-posts', 'readwrite');
                await tx.objectStore('sync-posts').delete(post.id);
                await tx.done;
                console.log('[SW-Sync] Post enviado a Cloud Firestore y eliminado de sync-posts:', post.id);
            }
        } catch (error) {
            console.error('[SW-Sync] Error al transmitir registro, se reintentará:', error);
            throw error;
        }
    }

    console.log('[SW-Sync] Sincronización completada.');
}