const API_URL = 'https://script.google.com/macros/s/AKfycbwbZhSE9YILHD8cKFrEZKbdnJlsoqq1o0xGurUjYHh_0MZScJP8Nlwl631aAc2o5naC4w/exec';

const ADMIN_USER = 'admin';
const ADMIN_PASS = '12345';

const CAJEROS_CONFIG = [
    { user: 'cajero1', pass: '1234', rol: 'EMPLEADO', nombre: 'Cajero 1' },
    { user: 'cajero2', pass: '1234', rol: 'EMPLEADO', nombre: 'Cajero 2' }
];

// Compatibilidad por si algún archivo consulta EMPLEADO_USER / EMPLEADO_PASS
const EMPLEADO_USER = CAJEROS_CONFIG[0].user;
const EMPLEADO_PASS = CAJEROS_CONFIG[0].pass;

const STORAGE_ESTADO_CIERRE_DIA = 'parabolica_dia_cerrado_fecha_v1';

const EMPRESA_CONFIG = {
    nombre: 'Asociación Comunitaria Antena Parabólica De Todo TV',
    nit: '900679957-2',
    telefono: '3203460567',
    tarifaBaseMensual: 23000
};

function formatearPesos(valor) {
    const num = parseFloat(valor) || 0;
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(num);
}

function obtenerFechaHoyLocalConfig(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function obtenerSesionUsuario() {
    try {
        const raw = sessionStorage.getItem('parabolica_usuario_sesion');
        if (raw) {
            const sesion = JSON.parse(raw);
            if (sesion && sesion.rol === 'ADMIN') {
                return Object.assign({}, sesion, { nombre: 'Administrador' });
            }
            return sesion;
        }
    } catch (_) {}
    if (sessionStorage.getItem('parabolica_auth') === 'true') {
        return { user: ADMIN_USER, rol: 'ADMIN', nombre: 'Administrador' };
    }
    return null;
}

function esRolDueno() {
    const sesion = obtenerSesionUsuario();
    return Boolean(sesion && sesion.rol === 'ADMIN');
}

function esRolEmpleado() {
    const sesion = obtenerSesionUsuario();
    return Boolean(sesion && sesion.rol === 'EMPLEADO');
}

function marcarDiaComoCerradoLocal(fechaISO = obtenerFechaHoyLocalConfig()) {
    localStorage.setItem(STORAGE_ESTADO_CIERRE_DIA, fechaISO);
}

function estaDiaCerradoHoyLocal() {
    const fechaCerrada = localStorage.getItem(STORAGE_ESTADO_CIERRE_DIA) || '';
    return fechaCerrada === obtenerFechaHoyLocalConfig();
}

function estaBloqueadoPorCierreEmpleado() {
    if (esRolDueno()) return false;
    return estaDiaCerradoHoyLocal();
}

function mostrarBannerEstadoJornada(contenedorDestino) {
    if (!contenedorDestino) return;
    const sesion = obtenerSesionUsuario();
    if (!sesion) return;

    let banner = document.getElementById('banner-rol-jornada');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'banner-rol-jornada';
        banner.style.cssText = 'margin: 10px 0 16px 0; padding: 10px 14px; border-radius: 8px; font-size: 0.88rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;';
        contenedorDestino.prepend(banner);
    }

    const bloqueado = estaBloqueadoPorCierreEmpleado();
    if (esRolDueno()) {
        banner.style.background = '#eff6ff';
        banner.style.border = '1px solid #93c5fd';
        banner.style.color = '#1e3a8a';
        banner.innerHTML = `<span>👑 <strong>Modo Administrador (${sesion.nombre}):</strong> Acceso total habilitado (editar, eliminar y corregir).</span>`;
    } else if (bloqueado) {
        banner.style.background = '#fef2f2';
        banner.style.border = '1px solid #fca5a5';
        banner.style.color = '#991b1b';
        banner.innerHTML = `<span>🔒 <strong>Jornada Cerrada (${sesion.nombre}):</strong> El cierre de hoy ya fue realizado. Las operaciones están bloqueadas hasta mañana.</span>`;
    } else {
        banner.style.background = '#f0fdf4';
        banner.style.border = '1px solid #86efac';
        banner.style.color = '#166534';
        banner.innerHTML = `<span>🧑‍💼 <strong>Modo Cajero (${sesion.nombre}):</strong> Jornada activa. Recuerda hacer el cierre al salir (cierre automático a las 7:00 p. m.).</span>`;
    }
}