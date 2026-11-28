if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js')
        .then(reg => console.log('¡Éxito! Service Worker registrado correctamente.', reg))
        .catch(err => console.warn('Error al registrar el Service Worker:', err));
}

document.addEventListener('DOMContentLoaded', () => {
    const formulario = document.getElementById('form-post');
    const modal = document.getElementById('modal-post');
    const btnFab = document.getElementById('btn-fab');
    const btnCerrar = document.getElementById('btn-cerrar-modal');
    const btnCancelar = document.getElementById('btn-cancelar-modal');
    const btnSync = document.getElementById('btn-sync');

    const abrirModal = () => {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    };
    const cerrarModal = () => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    };

    if (btnFab) btnFab.addEventListener('click', abrirModal);
    if (btnCerrar) btnCerrar.addEventListener('click', cerrarModal);
    if (btnCancelar) btnCancelar.addEventListener('click', cerrarModal);

    // Botón manual de sincronización en el Header
    if (btnSync) {
        btnSync.addEventListener('click', async () => {
            if (!navigator.onLine) {
                alert('Sigues sin conexión a internet. Conéctate para sincronizar.');
                return;
            }
            if ('serviceWorker' in navigator && 'SyncManager' in window) {
                const registration = await navigator.serviceWorker.ready;
                await registration.sync.register('sync-posts-tag');
                console.log('[App] Sincronización manual disparada desde el Header.');
            }
        });
    }

    // 1. Cargar respaldo local desde IndexedDB
    cargarYRenderizarPosts();

    // 2. Activar escucha en TIEMPO REAL desde Cloud Firestore
    if (typeof dbFirestore !== 'undefined') {
        escucharPostsEnTiempoReal();
    }

    // 3. Escuchar la creación de nuevos elementos
    if (formulario) {
        formulario.addEventListener('submit', async (e) => {
            e.preventDefault();

            const textoInput = document.getElementById('input-contenido').value;
            if (!textoInput.trim()) return;

            const hayInternet = navigator.onLine;

            const nuevoPost = {
                id: Date.now().toString(),
                autor: 'Jair Prieto',
                contenido: textoInput.trim(),
                fecha: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                pendiente: !hayInternet // Marca si se creó sin conexión
            };

            // Guardamos en IndexedDB / Respaldo local offline
            await guardarPost(nuevoPost);

            // Limpiamos formulario, cerramos modal y actualizamos pantalla
            formulario.reset();
            cerrarModal();
            await cargarYRenderizarPosts();

            if (hayInternet && typeof dbFirestore !== 'undefined') {
                try {
                    await guardarPostEnFirebase(nuevoPost);
                } catch (err) {
                    nuevoPost.pendiente = true;
                    await guardarPost(nuevoPost);
                    await cargarYRenderizarPosts();
                    await registrarBackgroundSync(nuevoPost);
                }
            } else {
                await registrarBackgroundSync(nuevoPost);
            }
        });
    }
});

// Registrar tarea en SyncManager y guardar en cola temporal sync-posts
async function registrarBackgroundSync(post) {
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
        try {
            await guardarPostEnColaSync(post);
            const registration = await navigator.serviceWorker.ready;
            await registration.sync.register('sync-posts-tag');
            console.log('[App] Tarea Background Sync registrada: sync-posts-tag');
        } catch (error) {
            console.error('[App] Error al registrar Background Sync:', error);
        }
    } else {
        console.warn('[App] SyncManager no soportado en este navegador.');
    }
}


// OPERACIONES EN CLOUD FIRESTORE (REMOTO)

async function guardarPostEnFirebase(post) {
    try {
        const docRef = await dbFirestore.collection('posts').add({
            autor: post.autor,
            contenido: post.contenido,
            fecha: firebase.firestore.FieldValue.serverTimestamp()
        });
        console.log('[Firestore] Documento guardado con ID:', docRef.id);
        return docRef.id;
    } catch (error) {
        console.error('[Firestore] Error al guardar en la nube:', error);
        throw error;
    }
}

function escucharPostsEnTiempoReal() {
    dbFirestore.collection('posts')
        .orderBy('fecha', 'desc')
        .onSnapshot(snapshot => {
            console.log('[Firestore] Cambio detectado en la nube. Actualizando feed...');
            const postsRemotos = [];
            snapshot.forEach(doc => {
                const data = doc.data();
                let horaFormateada = 'Ahora';
                if (data.fecha && typeof data.fecha.toDate === 'function') {
                    horaFormateada = data.fecha.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                } else if (typeof data.fecha === 'string') {
                    horaFormateada = data.fecha;
                }

                postsRemotos.push({
                    id: doc.id,
                    autor: data.autor || 'Usuario',
                    contenido: data.contenido || '',
                    fecha: horaFormateada,
                    esRemoto: true,
                    pendiente: false
                });
            });

            if (postsRemotos.length > 0) {
                renderizarFeed(postsRemotos);
            }
        }, error => {
            console.warn('[Firestore] Error en snapshot listener:', error);
        });
}

// RENDERIZADO CSR Y PERSISTENCIA LOCAL (INDEXEDDB)

function renderizarFeed(posts) {
    const feedContainer = document.getElementById('feed');
    if (!feedContainer) return;

    feedContainer.innerHTML = '';

    if (posts.length === 0) {
        feedContainer.innerHTML = '<p class="text-center text-gray-500 py-8 text-sm">No hay publicaciones aún. Toca el botón azul para agregar una.</p>';
        return;
    }

    posts.forEach(post => {
        const insigniaPendiente = post.pendiente
            ? `<span class="ml-2 px-2 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-300 rounded-full"><i class="fa-solid fa-clock mr-1"></i>Pendiente de red</span>`
            : '';

        feedContainer.innerHTML += `
            <article class="bg-white p-4 rounded-lg shadow mb-4 flex justify-between items-start">
                <div>
                    <div class="flex items-center flex-wrap mb-1">
                        <span class="font-bold text-gray-800 text-sm mr-2">${post.autor}</span>
                        <span class="text-xs text-gray-400">${post.fecha}</span>
                        ${insigniaPendiente}
                    </div>
                    <p class="text-gray-700 text-sm">${post.contenido}</p>
                </div>
                <button onclick="borrarPostHandler('${post.id}', ${Boolean(post.esRemoto)})" class="text-red-500 hover:text-red-700 text-xs p-1" title="Eliminar">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </article>
        `;
    });
}

async function cargarYRenderizarPosts() {
    const posts = await obtenerPosts();
    renderizarFeed([...posts].reverse());
}

async function borrarPostHandler(id, esRemoto = false) {
    if (esRemoto && typeof dbFirestore !== 'undefined') {
        try {
            await dbFirestore.collection('posts').doc(id).delete();
            console.log('[Firestore] Documento eliminado de la nube:', id);
        } catch (error) {
            console.error('[Firestore] Error al eliminar en la nube:', error);
        }
    } else {
        await eliminarPost(id);
        await cargarYRenderizarPosts();
    }
}