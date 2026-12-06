const DB_NAME = 'devconnect-db';
const DB_VERSION = 3; // Actualizado a versión 3 para dar soporte al almacén 'perfil'

const dbPromise = idb.openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
        if (!db.objectStoreNames.contains('posts')) {
            db.createObjectStore('posts', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('sync-posts')) {
            db.createObjectStore('sync-posts', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('perfil')) {
            db.createObjectStore('perfil', { keyPath: 'id' });
        }
    }
});

// =========================================================================
// ALMACÉN: posts (Caché local del feed)
// =========================================================================
async function guardarPost(post) {
    const db = await dbPromise;
    return db.put('posts', post);
}

async function obtenerPosts() {
    const db = await dbPromise;
    return db.getAll('posts');
}

async function eliminarPost(id) {
    const db = await dbPromise;
    const tx = db.transaction(['posts', 'sync-posts'], 'readwrite');
    await Promise.all([
        tx.objectStore('posts').delete(id),
        tx.objectStore('sync-posts').delete(id),
        tx.done
    ]);
}

// =========================================================================
// ALMACÉN: sync-posts (Cola de sincronización Background Sync)
// =========================================================================
async function guardarPostEnColaSync(post) {
    const db = await dbPromise;
    return db.put('sync-posts', post);
}

async function obtenerPostsColaSync() {
    const db = await dbPromise;
    return db.getAll('sync-posts');
}

async function eliminarPostColaSync(id) {
    const db = await dbPromise;
    return db.delete('sync-posts', id);
}

// =========================================================================
// ALMACÉN: perfil (Persistencia local del usuario activo)
// =========================================================================
async function guardarPerfilLocal(datosPerfil) {
    const db = await dbPromise;
    const registro = {
        id: 'usuario_activo',
        nombre: datosPerfil.nombre || '',
        rol: datosPerfil.rol || '',
        bio: datosPerfil.bio || '',
        actualizadoEn: new Date().toISOString()
    };
    await db.put('perfil', registro);
    return registro;
}

async function obtenerPerfilLocal() {
    const db = await dbPromise;
    return db.get('perfil', 'usuario_activo');
}