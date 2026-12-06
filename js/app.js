if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js')
        .then(reg => console.log('¡Éxito! Service Worker registrado correctamente.', reg))
        .catch(err => console.warn('Error al registrar el Service Worker:', err));
}

// Estado en memoria para búsqueda reactiva y sincronización con el perfil
let postsEnMemoria = [];
let nombreUsuarioActivo = 'Jair Prieto';

document.addEventListener('DOMContentLoaded', () => {
    const formulario = document.getElementById('form-post');
    const modal = document.getElementById('modal-post');
    const btnFab = document.getElementById('btn-fab');
    const btnCerrar = document.getElementById('btn-cerrar-modal');
    const btnCancelar = document.getElementById('btn-cancelar-modal');
    const btnSync = document.getElementById('btn-sync');
    const iconoSync = document.getElementById('icono-sync');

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

    // =====================================================================
    // MÓDULO 1: BOTÓN DE RECARGA CON ANIMACIÓN DE ESTADO
    // =====================================================================
    if (btnSync) {
        btnSync.addEventListener('click', async () => {
            if (iconoSync && iconoSync.classList.contains('fa-spin')) return;

            if (iconoSync) iconoSync.classList.add('fa-spin');
            btnSync.disabled = true;

            try {
                // 1. Disparar sincronización si hay red
                if (navigator.onLine && 'serviceWorker' in navigator && 'SyncManager' in window) {
                    const registration = await navigator.serviceWorker.ready;
                    await registration.sync.register('sync-posts-tag');
                    console.log('[App] Sincronización manual disparada desde el Header.');
                }

                // 2. Refrescar contenido desde la nube o respaldo local
                if (navigator.onLine && typeof dbFirestore !== 'undefined') {
                    await refrescarPostsDesdeNube();
                } else {
                    await cargarYRenderizarPosts();
                }
            } catch (error) {
                console.error('[App] Error al recargar contenido:', error);
            } finally {
                setTimeout(() => {
                    if (iconoSync) iconoSync.classList.remove('fa-spin');
                    btnSync.disabled = false;
                }, 600);
            }
        });
    }

    // =====================================================================
    // MÓDULO 2: MOTOR DE BÚSQUEDA Y FILTRADO REACTIVO EN EL CLIENTE
    // =====================================================================
    const navInicio = document.getElementById('nav-inicio');
    const navBuscar = document.getElementById('nav-buscar');
    const contenedorBusqueda = document.getElementById('contenedor-busqueda');
    const inputBusqueda = document.getElementById('input-busqueda');
    const btnLimpiarBusqueda = document.getElementById('btn-limpiar-busqueda');

    const cerrarBuscador = () => {
        if (!contenedorBusqueda) return;
        contenedorBusqueda.classList.add('hidden');
        if (inputBusqueda) inputBusqueda.value = '';
        if (btnLimpiarBusqueda) btnLimpiarBusqueda.classList.add('hidden');
        if (navBuscar) navBuscar.classList.remove('text-blue-600');
        if (navInicio) navInicio.classList.add('text-blue-600');
        renderizarFeed(postsEnMemoria);
    };

    if (navBuscar) {
        navBuscar.addEventListener('click', (e) => {
            e.preventDefault();
            const estaOculto = contenedorBusqueda.classList.contains('hidden');
            if (estaOculto) {
                contenedorBusqueda.classList.remove('hidden');
                navBuscar.classList.add('text-blue-600');
                if (navInicio) navInicio.classList.remove('text-blue-600');
                inputBusqueda?.focus();
            } else {
                cerrarBuscador();
            }
        });
    }

    if (navInicio) {
        navInicio.addEventListener('click', (e) => {
            e.preventDefault();
            cerrarBuscador();
        });
    }

    if (inputBusqueda) {
        inputBusqueda.addEventListener('input', () => {
            const termino = inputBusqueda.value.trim().toLowerCase();
            if (btnLimpiarBusqueda) {
                btnLimpiarBusqueda.classList.toggle('hidden', termino.length === 0);
            }
            aplicarFiltroBusqueda();
        });
    }

    if (btnLimpiarBusqueda) {
        btnLimpiarBusqueda.addEventListener('click', () => {
            inputBusqueda.value = '';
            btnLimpiarBusqueda.classList.add('hidden');
            inputBusqueda.focus();
            renderizarFeed(postsEnMemoria);
        });
    }

    // =====================================================================
    // MÓDULO 3: MODAL DE PERFIL PERSISTIDO EN INDEXEDDB Y CLOUD FIRESTORE
    // =====================================================================
    const navPerfil = document.getElementById('nav-perfil');
    const modalPerfil = document.getElementById('modal-perfil');
    const btnCerrarPerfil = document.getElementById('btn-cerrar-perfil');
    const btnCancelarPerfil = document.getElementById('btn-cancelar-perfil');
    const formPerfil = document.getElementById('form-perfil');

    const inputPerfilNombre = document.getElementById('perfil-nombre');
    const inputPerfilRol = document.getElementById('perfil-rol');
    const inputPerfilBio = document.getElementById('perfil-bio');

    const abrirModalPerfil = () => {
        modalPerfil.classList.remove('hidden');
        modalPerfil.classList.add('flex');
    };

    const cerrarModalPerfil = () => {
        modalPerfil.classList.add('hidden');
        modalPerfil.classList.remove('flex');
    };

    async function cargarPerfilUsuario() {
        // 1. Leer primero de IndexedDB (almacén 'perfil', registro 'usuario_activo')
        try {
            const perfilLocal = await obtenerPerfilLocal();
            if (perfilLocal) {
                if (inputPerfilNombre) inputPerfilNombre.value = perfilLocal.nombre || '';
                if (inputPerfilRol) inputPerfilRol.value = perfilLocal.rol || '';
                if (inputPerfilBio) inputPerfilBio.value = perfilLocal.bio || '';
                if (perfilLocal.nombre) nombreUsuarioActivo = perfilLocal.nombre;
            }
        } catch (err) {
            console.warn('[IndexedDB] Error al leer perfil local:', err);
        }

        // 2. Si hay conexión, sincronizar desde Cloud Firestore (colección 'perfiles')
        if (navigator.onLine && typeof dbFirestore !== 'undefined') {
            try {
                const docSnap = await dbFirestore.collection('perfiles').doc('usuario_activo').get();
                if (docSnap.exists) {
                    const datosRemotos = docSnap.data();
                    if (inputPerfilNombre) inputPerfilNombre.value = datosRemotos.nombre || '';
                    if (inputPerfilRol) inputPerfilRol.value = datosRemotos.rol || '';
                    if (inputPerfilBio) inputPerfilBio.value = datosRemotos.bio || '';
                    if (datosRemotos.nombre) nombreUsuarioActivo = datosRemotos.nombre;

                    await guardarPerfilLocal(datosRemotos);
                }
            } catch (err) {
                console.warn('[Firestore] No se pudo obtener el perfil remoto:', err);
            }
        }
    }

    if (navPerfil) {
        navPerfil.addEventListener('click', async (e) => {
            e.preventDefault();
            await cargarPerfilUsuario();
            abrirModalPerfil();
        });
    }

    if (btnCerrarPerfil) btnCerrarPerfil.addEventListener('click', cerrarModalPerfil);
    if (btnCancelarPerfil) btnCancelarPerfil.addEventListener('click', cerrarModalPerfil);

    if (formPerfil) {
        formPerfil.addEventListener('submit', async (e) => {
            e.preventDefault();

            const datosPerfil = {
                nombre: inputPerfilNombre.value.trim(),
                rol: inputPerfilRol.value.trim(),
                bio: inputPerfilBio.value.trim()
            };

            if (!datosPerfil.nombre) return;

            try {
                // Guardar en IndexedDB (almacén 'perfil', key 'usuario_activo')
                await guardarPerfilLocal(datosPerfil);
                nombreUsuarioActivo = datosPerfil.nombre;

                // Sincronizar en Cloud Firestore (colección 'perfiles', doc 'usuario_activo')
                if (navigator.onLine && typeof dbFirestore !== 'undefined') {
                    await dbFirestore.collection('perfiles').doc('usuario_activo').set({
                        ...datosPerfil,
                        actualizadoEn: firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true });
                    console.log('[Firestore] Perfil sincronizado en perfiles/usuario_activo');
                }

                cerrarModalPerfil();
            } catch (error) {
                console.error('[App] Error al guardar perfil:', error);
                alert('No se pudo guardar el perfil. Intenta de nuevo.');
            }
        });
    }

    // =====================================================================
    // INICIALIZACIÓN DE DATOS AL CARGAR LA APP
    // =====================================================================
    // 1. Cargar perfil guardado (se mantiene al presionar F5)
    cargarPerfilUsuario();

    // 2. Cargar respaldo local desde IndexedDB
    cargarYRenderizarPosts();

    // 3. Activar escucha en TIEMPO REAL desde Cloud Firestore
    if (typeof dbFirestore !== 'undefined') {
        escucharPostsEnTiempoReal();
    }

    // 4. Escuchar la creación de nuevos elementos
    if (formulario) {
        formulario.addEventListener('submit', async (e) => {
            e.preventDefault();

            const textoInput = document.getElementById('input-contenido').value;
            if (!textoInput.trim()) return;

            const hayInternet = navigator.onLine;

            const nuevoPost = {
                id: Date.now().toString(),
                autor: nombreUsuarioActivo,
                contenido: textoInput.trim(),
                fecha: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                pendiente: !hayInternet
            };

            await guardarPost(nuevoPost);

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

// =========================================================================
// OPERACIONES EN CLOUD FIRESTORE (REMOTO)
// =========================================================================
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

function mapearDocsFirestore(snapshot) {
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
    return postsRemotos;
}

async function refrescarPostsDesdeNube() {
    const snapshot = await dbFirestore.collection('posts').orderBy('fecha', 'desc').get();
    const postsRemotos = mapearDocsFirestore(snapshot);
    postsEnMemoria = postsRemotos;
    aplicarFiltroBusqueda();
}

function escucharPostsEnTiempoReal() {
    dbFirestore.collection('posts')
        .orderBy('fecha', 'desc')
        .onSnapshot(snapshot => {
            console.log('[Firestore] Cambio detectado en la nube. Actualizando feed...');
            const postsRemotos = mapearDocsFirestore(snapshot);
            if (postsRemotos.length > 0) {
                postsEnMemoria = postsRemotos;
                aplicarFiltroBusqueda();
            }
        }, error => {
            console.warn('[Firestore] Error en snapshot listener:', error);
        });
}

// =========================================================================
// RENDERIZADO CSR, FILTRADO Y PERSISTENCIA LOCAL (INDEXEDDB)
// =========================================================================
function aplicarFiltroBusqueda() {
    const inputBusqueda = document.getElementById('input-busqueda');
    const termino = inputBusqueda ? inputBusqueda.value.trim().toLowerCase() : '';

    if (!termino) {
        renderizarFeed(postsEnMemoria);
        return;
    }

    const filtrados = postsEnMemoria.filter(post => {
        const contenido = (post.contenido || '').toLowerCase();
        const autor = (post.autor || '').toLowerCase();
        return contenido.includes(termino) || autor.includes(termino);
    });

    renderizarFeed(filtrados, termino);
}

function renderizarFeed(posts, terminoBusqueda = '') {
    const feedContainer = document.getElementById('feed');
    if (!feedContainer) return;

    feedContainer.innerHTML = '';

    if (posts.length === 0) {
        const mensajeVacio = terminoBusqueda
            ? `No se encontraron publicaciones para "<strong>${terminoBusqueda}</strong>".`
            : 'No hay publicaciones aún. Toca el botón azul para agregar una.';
        feedContainer.innerHTML = `<p class="text-center text-gray-500 py-8 text-sm">${mensajeVacio}</p>`;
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
    postsEnMemoria = [...posts].reverse();
    aplicarFiltroBusqueda();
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