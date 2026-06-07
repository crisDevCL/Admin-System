// ══ FIREBASE CONFIG ══
const firebaseConfig = {
    apiKey: "AIzaSyB5KiIDlLOGM8MQjpkWnnrxXKEcWSUFtbw",
    authDomain: "gestor-vacaciones-acbae.firebaseapp.com",
    projectId: "gestor-vacaciones-acbae",
    storageBucket: "gestor-vacaciones-acbae.firebasestorage.app",
    messagingSenderId: "927424140276",
    appId: "1:927424140276:web:224f9abc1f8e69c8d35fa1"
};
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();

// ══ ESTADOS ══
let colaboradores = [];
let horasExtras = [];
let tasks = JSON.parse(localStorage.getItem('rrhh_tasks') || '[]');
let vacColabId = null;
let unsubColabs = null;
let unsubHoras = null;

// ══ AUTENTICACIÓN ══
auth.onAuthStateChanged(user => {
    if (user) {
        document.getElementById('login-screen').style.display = 'none';
        document.getElementById('app-screen').style.display = 'flex';
        document.getElementById('userAvatar').textContent = (user.email || 'U')[0].toUpperCase();
        document.getElementById('userEmail').textContent = user.email || '';
        iniciarEscucha();
        renderTasks();
        iniciarWidgets(); // Arrancar reloj y clima al entrar
    } else {
        document.getElementById('login-screen').style.display = 'flex';
        document.getElementById('app-screen').style.display = 'none';
        if (unsubColabs) unsubColabs();
        if (unsubHoras) unsubHoras();
    }
});

function ejecutarLogin() {
    const email = document.getElementById('loginEmail').value.trim();
    const pass = document.getElementById('loginPassword').value;
    if (!email || !pass) {
        const err = document.getElementById('login-error');
        err.textContent = 'Ingresa correo y contraseña.';
        err.style.display = 'block';
        return;
    }
    auth.signInWithEmailAndPassword(email, pass).catch(e => {
        document.getElementById('login-error').textContent = e.message;
        document.getElementById('login-error').style.display = 'block';
    });
}
function cerrarSesion() { auth.signOut(); }

// ══ NAVEGACIÓN ══
let navOpen = false;
function toggleNav() {
    navOpen = !navOpen;
    document.getElementById('main-nav').classList.toggle('open', navOpen);
}
function showSection(name) {
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(name + '-section').classList.add('active');
    const navMap = { dashboard: 0, colaboradores: 1, vacaciones: 2, remuneraciones: 3, liquidaciones: 4 };
    document.querySelectorAll('.nav-btn')[navMap[name]]?.classList.add('active');
    if (navOpen) toggleNav();
}

// ══ WIDGETS: RELOJ Y CLIMA ══
function iniciarWidgets() {
    // Reloj
    function actualizarReloj() {
        const ahora = new Date();
        const opcionesFecha = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
        document.getElementById('current-time').textContent = ahora.toLocaleTimeString('es-CL');
        document.getElementById('current-date').textContent = ahora.toLocaleDateString('es-CL', opcionesFecha);
    }
    setInterval(actualizarReloj, 1000);
    actualizarReloj();

    // Clima (Coordenadas ajustadas para la zona interior de la Región de Valparaíso - Hijuelas)
    async function obtenerClima() {
        try {
            const res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=-32.79&longitude=-71.18&current_weather=true');
            const data = await res.json();
            const temp = Math.round(data.current_weather.temperature);
            const code = data.current_weather.weathercode;

            document.getElementById('weather-temp').textContent = `${temp}°C`;

            let desc = "Despejado"; let icon = "☀️";
            if (code === 1 || code === 2 || code === 3) { desc = "Nubosidad parcial"; icon = "⛅"; }
            else if (code >= 45 && code <= 48) { desc = "Niebla"; icon = "🌫️"; }
            else if (code >= 51 && code <= 67) { desc = "Lluvia"; icon = "🌧️"; }
            else if (code >= 71 && code <= 77) { desc = "Nieve"; icon = "❄️"; }
            else if (code >= 80 && code <= 82) { desc = "Chubascos"; icon = "🌦️"; }
            else if (code >= 95) { desc = "Tormenta"; icon = "⛈️"; }

            document.getElementById('weather-desc').textContent = desc;
            document.getElementById('weather-icon').textContent = icon;
        } catch (e) {
            document.getElementById('weather-desc').textContent = "Clima no disponible";
        }
    }
    obtenerClima();
    setInterval(obtenerClima, 30 * 60 * 1000); // Actualiza el clima cada 30 min
}

// ══ LISTENERS DE BASE DE DATOS ══
function iniciarEscucha() {
    unsubColabs = db.collection('colaboradores').onSnapshot(snap => {
        colaboradores = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        renderColabs();
        renderVacaciones();
        updateKPIs();
        poblarSelectColaboradores('horas-colaborador');
    });

    unsubHoras = db.collection('horas_extras').orderBy('fechaRegistro', 'desc').onSnapshot(snap => {
        horasExtras = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        renderHorasExtras();
    }, err => { horasExtras = []; renderHorasExtras(); });
}

function fmtDate(str) {
    if (!str) return '—';
    const [y, m, d] = str.split('-');
    return `${d}/${m}/${y}`;
}

// ══ TAREAS Y KPIS ══
function updateKPIs() {
    // 1. Actualiza el total de colaboradores
    document.getElementById('kpi-colaboradores').textContent = colaboradores.length;

    // 2. Actualiza el total de tareas
    document.getElementById('kpi-tareas').textContent = tasks.length;

    // 3. Calcula y actualiza quiénes tienen vacaciones disponibles
    const conDias = colaboradores.filter(c => {
        if (!c.fechaIngreso) return false;

        const inicio = new Date(c.fechaIngreso);
        const hoy = new Date();
        let meses = (hoy.getFullYear() - inicio.getFullYear()) * 12 - inicio.getMonth() + hoy.getMonth();
        if (hoy.getDate() < inicio.getDate()) meses--;
        meses = meses < 0 ? 0 : meses;

        const ganados = meses * 1.25;
        const tomados = c.diasTomados || 0;

        return (ganados - tomados) > 0;
    }).length;

    document.getElementById('kpi-vacaciones').textContent = conDias;
}

function addTask() {
    const inp = document.getElementById('task-input');
    if (!inp.value.trim()) return;
    tasks.push({ id: Date.now(), text: inp.value.trim() });
    inp.value = '';
    localStorage.setItem('rrhh_tasks', JSON.stringify(tasks));
    renderTasks();
    updateKPIs();
}
function removeTask(id) {
    tasks = tasks.filter(t => t.id !== id);
    localStorage.setItem('rrhh_tasks', JSON.stringify(tasks));
    renderTasks();
    updateKPIs();
}
function renderTasks() {
    const list = document.getElementById('task-list');
    if (!tasks.length) {
        list.innerHTML = '<div class="task-empty">No hay tareas pendientes</div>';
        return;
    }
    list.innerHTML = tasks.map(t => `
    <div class="task-item">
      <span class="task-text">${t.text}</span>
      <button class="task-del" onclick="removeTask(${t.id})">X</button>
    </div>
  `).join('');
}

// ══ COLABORADORES ══
function openColabModal(id) {
    document.getElementById('colab-id').value = '';
    ['nombre', 'rut', 'cargo', 'email', 'fechaIngreso'].forEach(f => document.getElementById(`colab-${f}`).value = '');
    document.getElementById('colab-modal-title').textContent = 'Nuevo Colaborador';

    if (id) {
        const c = colaboradores.find(x => x.id === id);
        if (c) {
            document.getElementById('colab-id').value = c.id;
            document.getElementById('colab-nombre').value = c.nombre || '';
            document.getElementById('colab-rut').value = c.rut || '';
            document.getElementById('colab-cargo').value = c.cargo || '';
            document.getElementById('colab-email').value = c.email || '';
            document.getElementById('colab-fechaIngreso').value = c.fechaIngreso || '';
            document.getElementById('colab-modal-title').textContent = 'Editar Colaborador';
        }
    }

    document.getElementById('colab-modal').classList.add('open');
}
function closeColabModal() { document.getElementById('colab-modal').classList.remove('open'); }

async function guardarColab() {
    const id = document.getElementById('colab-id').value;
    const data = {
        nombre: document.getElementById('colab-nombre').value.trim(),
        rut: document.getElementById('colab-rut').value.trim(),
        cargo: document.getElementById('colab-cargo').value.trim(),
        email: document.getElementById('colab-email').value.trim(),
        fechaIngreso: document.getElementById('colab-fechaIngreso').value
    };

    if (!data.nombre || !data.rut || !data.email) return alert('Por favor, completa nombre, RUT y correo electrónico.');

    try {
        if (id) {
            await db.collection('colaboradores').doc(id).update(data);
        } else {
            data.diasTomados = 0;
            await db.collection('colaboradores').add(data);
        }
        closeColabModal();
    } catch (e) { alert(e.message); }
}

function renderColabs() {
    const tbody = document.getElementById('tabla-colaboradores');
    if (!colaboradores.length) return tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">Sin colaboradores</td></tr>';
    tbody.innerHTML = colaboradores.map(c => `
    <tr>
      <td><strong>${c.nombre}</strong></td><td>${c.rut}</td><td>${c.cargo}</td><td>${c.email}</td><td>${fmtDate(c.fechaIngreso)}</td>
      <td>
        <div class="actions-cell">
          <button class="btn btn-ghost btn-sm" onclick="openColabModal('${c.id}')">Editar</button>
          <button class="btn btn-danger btn-sm" onclick="if(confirm('¿Eliminar colaborador?')) db.collection('colaboradores').doc('${c.id}').delete()">Eliminar</button>
        </div>
      </td>
    </tr>
  `).join('');
}

// ══ VACACIONES ══
function openVacModal(id) {
    vacColabId = id;
    const c = colaboradores.find(x => x.id === id);
    if (!c) return;
    document.getElementById('vac-modal-info').innerHTML = `<strong>${c.nombre}</strong> - Ingresa días a tomar:`;
    document.getElementById('vac-modal').classList.add('open');
}
function closeVacModal() { document.getElementById('vac-modal').classList.remove('open'); vacColabId = null; }

async function confirmarVacaciones() {
    const dias = parseFloat(document.getElementById('vac-dias').value);
    if (!dias || dias <= 0) return alert('Cantidad inválida.');
    const c = colaboradores.find(x => x.id === vacColabId);
    await db.collection('colaboradores').doc(vacColabId).update({ diasTomados: (c.diasTomados || 0) + dias });
    closeVacModal();
}

function renderVacaciones() {
    const tbody = document.getElementById('tabla-vacaciones');
    if (!colaboradores.length) return tbody.innerHTML = '<tr><td colspan="7">Sin registros</td></tr>';
    tbody.innerHTML = colaboradores.map(c => {
        const inicio = new Date(c.fechaIngreso);
        const hoy = new Date();
        let meses = (hoy.getFullYear() - inicio.getFullYear()) * 12 - inicio.getMonth() + hoy.getMonth();
        if (hoy.getDate() < inicio.getDate()) meses--;
        meses = meses < 0 ? 0 : meses;

        const ganados = (meses * 1.25).toFixed(2);
        const tomados = (c.diasTomados || 0).toFixed(2);
        const disp = (ganados - tomados).toFixed(2);
        return `
      <tr>
        <td><strong>${c.nombre}</strong></td><td>${c.cargo}</td><td>${fmtDate(c.fechaIngreso)}</td>
        <td>${ganados}</td><td>${tomados}</td>
        <td><span class="badge ${disp > 0 ? 'badge-green' : 'badge-red'}">${disp}</span></td>
        <td><button class="btn btn-success btn-sm" onclick="openVacModal('${c.id}')">Tomar días</button></td>
      </tr>
    `;
    }).join('');
}

function poblarSelectColaboradores(selectId) {
    const sel = document.getElementById(selectId);
    sel.innerHTML = '<option value="">Seleccionar colaborador...</option>';
    colaboradores.forEach(c => {
        sel.innerHTML += `<option value="${c.id}">${c.nombre}</option>`;
    });
}

// ══ REMUNERACIONES (HORAS EXTRAS) ══
function openHorasModal() {
    document.getElementById('horas-fecha').value = new Date().toISOString().slice(0, 10);
    document.getElementById('horas-cantidad').value = '';
    document.getElementById('horas-modal').classList.add('open');
}
function closeHorasModal() { document.getElementById('horas-modal').classList.remove('open'); }

async function guardarHorasExtras() {
    const colabId = document.getElementById('horas-colaborador').value;
    const fechaTurno = document.getElementById('horas-fecha').value;
    const horas = parseFloat(document.getElementById('horas-cantidad').value);

    if (!colabId || !fechaTurno || !horas) return alert('Completa todos los campos.');
    const colab = colaboradores.find(c => c.id === colabId);

    try {
        await db.collection('horas_extras').add({
            colabId,
            colabNombre: colab.nombre,
            fechaTurno,
            cantidadHoras: horas,
            fechaRegistro: new Date().toISOString()
        });
        closeHorasModal();
    } catch (e) { alert(e.message); }
}

function renderHorasExtras() {
    const tbody = document.getElementById('tabla-horas');
    if (!horasExtras.length) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:40px;color:var(--slate-400)">Sin registros</td></tr>';
        return;
    }
    tbody.innerHTML = horasExtras.map(h => `
    <tr>
      <td><strong>${h.colabNombre}</strong></td>
      <td>${fmtDate(h.fechaTurno)}</td>
      <td><strong>${h.cantidadHoras} hrs</strong></td>
      <td style="font-size: 12px; color: var(--slate-400);">${fmtDate(h.fechaRegistro.slice(0, 10))}</td>
      <td><button class="btn btn-danger btn-sm" onclick="db.collection('horas_extras').doc('${h.id}').delete()">Eliminar</button></td>
    </tr>
  `).join('');
}

// ══ LIQUIDACIONES (ENVÍO UNO A UNO PARA VERCEL) ══
function log(msg) {
    const panel = document.getElementById('log-messages');
    panel.innerHTML += `> ${msg}<br>`;
    panel.scrollTop = panel.scrollHeight;
}

async function iniciarProcesamientoPDF() {
    const fileInput = document.getElementById('pdf-liquidaciones');
    if (!fileInput.files.length) return alert('Por favor selecciona el archivo PDF consolidado primero.');

    const file = fileInput.files[0];
    const consola = document.getElementById('log-consola');
    const panel = document.getElementById('log-messages');
    const btn = document.getElementById('btn-procesar-pdf');

    consola.style.display = 'block';
    panel.innerHTML = '';
    btn.disabled = true;

    log(`Iniciando sistema de envío progresivo para evitar cortes de conexión...`);
    log(`Total de colaboradores en base de datos: ${colaboradores.length}`);
    log(`===================================`);

    let enviados = 0;
    let errores = 0;

    // Procesamos uno por uno mediante un ciclo para evitar el límite de 10 seg de Vercel
    for (let i = 0; i < colaboradores.length; i++) {
        const colab = colaboradores[i];

        // Si no tiene correo, lo saltamos y avisamos
        if (!colab.email) {
            log(`⚠️ [${i + 1}/${colaboradores.length}] Saltando a ${colab.nombre} (No tiene correo registrado)`);
            errores++;
            continue;
        }

        log(`Procesando [${i + 1}/${colaboradores.length}]: ${colab.nombre}...`);

        // Empaquetamos el PDF pero enviamos SOLO la información de este colaborador
        const formData = new FormData();
        formData.append('pdf', file);
        formData.append('colaboradores', JSON.stringify([colab]));

        try {
            // Petición a la API de Python alojada en Vercel
            const respuesta = await fetch('/api/index', {
                method: 'POST',
                body: formData
            });

            if (!respuesta.ok) {
                throw new Error(`Error del servidor: ${respuesta.status}`);
            }

            const resultado = await respuesta.json();

            // Filtramos los mensajes para no mostrar los avisos de las demás páginas
            const mensajesExito = resultado.logs.filter(msg => msg.includes('✓') || msg.includes('❌ Error al enviar'));

            if (mensajesExito.length > 0) {
                mensajesExito.forEach(mensaje => log(`  ${mensaje}`));
                enviados++;
            } else {
                log(`  ⚠️ No se encontró la liquidación de ${colab.nombre} en este PDF.`);
                errores++;
            }

        } catch (error) {
            console.error(error);
            log(`  ❌ Error de conexión al procesar a ${colab.nombre}.`);
            errores++;
        }
    }

    log(`===================================`);
    log(`¡PROCESO FINALIZADO!`);
    log(`Resumen: ${enviados} enviados con éxito | ${errores} errores o no encontrados.`);
    btn.disabled = false;
}

// Cerrar modales clickeando fondo
document.querySelectorAll('.modal-overlay').forEach(el => {
    el.addEventListener('click', e => { if (e.target === el) el.classList.remove('open'); });
});