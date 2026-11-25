// sw.js - Service Worker con precaché del App Shell, Cache First y Background Sync

importScripts('https://cdn.jsdelivr.net/npm/idb@7/build/umd.js');

const CACHE_NAME = 'devconnect-shell-v4';
const FIRESTORE_ENDPOINT = 'https://firestore.googleapis.com/v1/projects/devconnect-pwa-e6814/databases/(default)/documents/posts';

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
    console.log('SW: Guardando recursos estáticos en la caché...');

    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                console.log('SW: Caché abierta:', CACHE_NAME);
                return cache.addAll(STATIC_ASSETS);
            })
            .then(() => {
                console.log('SW: App Shell almacenado completo.');
                return self.skipWaiting();
            })
            .catch(err => {
                console.error('SW: Falló el precaché:', err);
                throw err;
            })
    );
});

// ACTIVATE: Limpiar cachés antiguas y tomar control inmediatamente
self.addEventListener('activate', event => {
    console.log('SW: Activado y listo.');
    event.waitUntil(
        caches.keys().then(keys => {
            return Promise.all(
                keys.filter(key => key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            );
        }).then(() => self.clients.claim())
    );
});

// FETCH: Estrategia Cache First (ignorando tráfico de Firebase y peticiones POST)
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
            .then(response => {
                if (response) {
                    console.log('SW: Sirviendo desde Caché:', event.request.url);
                    return response;
                }
                
                console.log('SW: Buscando en red:', event.request.url);
                return fetch(event.request);
            })
            .catch(err => {
                console.error('SW: Error en fetch/caché:', err);
            })
    );
});

// SYNC: Sincronización automática en segundo plano al recuperar conexión
self.addEventListener('sync', event => {
    console.log('[SW] Evento Sync disparado:', event.tag);

    if (event.tag === 'sync-posts-tag') {
        event.waitUntil(vaciarColaSync());
    }
});

async function vaciarColaSync() {
    const db = await idb.openDB('devconnect-db', 2);
    const pendientes = await db.getAll('sync-posts');

    console.log(`[SW] Procesando ${pendientes.length} registro(s) pendientes en sync-posts...`);

    for (const post of pendientes) {
        try {
            const response = await fetch(FIRESTORE_ENDPOINT, {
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
                console.log('[SW] Registro enviado a Firestore y eliminado de sync-posts:', post.id);
            }
        } catch (error) {
            console.error('[SW] Error al sincronizar registro, se reintentará luego:', error);
            throw error;
        }
    }

    console.log('[SW] Vaciado exitoso de la cola sync-posts.');
}