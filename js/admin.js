let listaPagosPortada = [];

const STORAGE_MOVIMIENTOS_DIA = 'parabolica_movimientos_dia_v1';
const STORAGE_ULTIMO_CIERRE_TS = 'parabolica_ultimo_cierre_ts_v1';

function textoSeguroPortada(valor) {
    if (valor === null || valor === undefined) return '';
    return String(valor).trim();
}

function formatoPesosSeguro(valor) {
    if (typeof formatearPesos === 'function') {
        return formatearPesos(valor);
    }
    const num = Number(valor) || 0;
    return '$' + Math.round(num).toLocaleString('es-CO');
}

function obtenerEstadoPagoPortada(pago) {
    const total = parseFloat(pago.monto) || 0;
    const abonado = parseFloat(pago.abonado) || 0;
    const raw = String(pago.estado || pago.ESTADO || '').trim().toUpperCase();

    if (raw === 'PAGADO' || raw === 'CANCELADO') return 'PAGADO';
    if (total > 0 && (abonado >= total || (pago.saldo !== undefined && pago.saldo !== '' && Number(pago.saldo) === 0))) {
        return 'PAGADO';
    }
    if (raw === 'ABONO' || raw === 'ABONADO' || (abonado > 0 && abonado < total)) return 'ABONADO';
    return 'PENDIENTE';
}

function calcularSaldoFacturaPortada(pago) {
    if (obtenerEstadoPagoPortada(pago) === 'PAGADO') return 0;
    const total = parseFloat(pago.monto) || 0;
    const abonado = parseFloat(pago.abonado) || 0;
    return Math.max(0, total - abonado);
}

function leerMovimientosDiaPortada() {
    try {
        const raw = localStorage.getItem(STORAGE_MOVIMIENTOS_DIA);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
    } catch (_) {
        return [];
    }
}

function obtenerUltimoCierreTsPortada() {
    const raw = localStorage.getItem(STORAGE_ULTIMO_CIERRE_TS);
    const num = raw ? Number(raw) : 0;
    return isNaN(num) ? 0 : num;
}

function calcularResumenHoyPortada() {
    const cerradoHoyLocal = typeof estaDiaCerradoHoyLocal === 'function' && estaDiaCerradoHoyLocal();
    if (cerradoHoyLocal) {
        return {
            recaudadoHoy: 0,
            gastosHoy: 0,
            balanceNetoHoy: 0
        };
    }

    const corteTs = obtenerUltimoCierreTsPortada();
    const movimientos = leerMovimientosDiaPortada().filter(m => (Number(m.ts) || 0) > corteTs);

    let recaudadoHoy = 0;
    let gastosHoy = 0;

    movimientos.forEach(m => {
        const monto = parseFloat(m.monto) || 0;
        if (m.tipo === 'GASTO') {
            gastosHoy += monto;
        } else {
            recaudadoHoy += monto;
        }
    });

    return {
        recaudadoHoy,
        gastosHoy,
        balanceNetoHoy: recaudadoHoy - gastosHoy
    };
}

function pintarResumenHoyPortada(resumen) {
    document.getElementById('statRecaudado').innerText = formatoPesosSeguro(resumen.recaudadoHoy);
    document.getElementById('statGastos').innerText = formatoPesosSeguro(resumen.gastosHoy);
    document.getElementById('statBalance').innerText = formatoPesosSeguro(resumen.balanceNetoHoy);
}

function aplicarPermisosPortadaPorRol() {
    const vistaAdmin = document.getElementById('vistaAdmin');
    if (typeof mostrarBannerEstadoJornada === 'function') {
        mostrarBannerEstadoJornada(vistaAdmin);
    }

    const inputNuevoUser = document.getElementById('nuevoAdminUser');
    if (inputNuevoUser && typeof esRolDueno === 'function' && !esRolDueno()) {
        const cajaCredenciales = inputNuevoUser.closest('.panel-section, .card, section, div');
        if (cajaCredenciales) cajaCredenciales.style.display = 'none';
    }
}

function verificarSesion() {
    if (sessionStorage.getItem('parabolica_auth') === 'true') {
        document.getElementById('vistaLogin').classList.add('hidden');
        document.getElementById('vistaAdmin').classList.remove('hidden');
        aplicarPermisosPortadaPorRol();
        cargarResumenPortada();
    }
}

async function iniciarSesion() {
    const user = document.getElementById('loginUser').value.trim();
    const pass = document.getElementById('loginPass').value.trim();

    if (!user || !pass) {
        return alert('Ingresa usuario y contraseña.');
    }

    try {
        const res = await fetch(`${API_URL}?sheet=usuarios`, {
            method: 'POST',
            body: JSON.stringify({ _action: 'LOGIN', user, pass })
        });
        const data = await res.json();

        if (!data || !data.ok || !data.usuario) {
            return alert(data?.error || 'Usuario o contraseña incorrectos.');
        }

        const usuarioSesion = Object.assign({}, data.usuario);
        if (usuarioSesion.rol === 'ADMIN') {
            usuarioSesion.nombre = 'Administrador';
        }

        sessionStorage.setItem('parabolica_auth', 'true');
        sessionStorage.setItem('parabolica_usuario_sesion', JSON.stringify(usuarioSesion));
        verificarSesion();
    } catch (error) {
        console.error(error);
        alert('No se pudo validar el acceso en este momento.');
    }
}

function cerrarSesion() {
    sessionStorage.removeItem('parabolica_auth');
    sessionStorage.removeItem('parabolica_usuario_sesion');
    location.reload();
}

async function cargarResumenPortada() {
    pintarResumenHoyPortada(calcularResumenHoyPortada());

    try {
        const [resCierre, resPagos] = await Promise.all([
            fetch(`${API_URL}?sheet=estado_cierre_hoy`),
            fetch(`${API_URL}?sheet=pagos`)
        ]);

        const dataCierre = await resCierre.json();
        if (dataCierre && dataCierre.cerrado) {
            if (typeof marcarDiaComoCerradoLocal === 'function') {
                marcarDiaComoCerradoLocal(dataCierre.fecha);
            }
            localStorage.setItem(STORAGE_ULTIMO_CIERRE_TS, String(Date.now()));
            localStorage.setItem(STORAGE_MOVIMIENTOS_DIA, '[]');
            pintarResumenHoyPortada({ recaudadoHoy: 0, gastosHoy: 0, balanceNetoHoy: 0 });
            aplicarPermisosPortadaPorRol();
        } else {
            pintarResumenHoyPortada(calcularResumenHoyPortada());
        }

        const dataPagos = await resPagos.json();
        listaPagosPortada = Array.isArray(dataPagos) ? dataPagos : [];

        const deudas = listaPagosPortada.reduce((acc, p) => acc + calcularSaldoFacturaPortada(p), 0);
        document.getElementById('statDeudas').innerText = formatoPesosSeguro(deudas);
    } catch (error) {
        console.error('Error cargando cartera en portada:', error);
    }
}

function cambiarCredencialesAdmin() {
    if (typeof esRolDueno === 'function' && !esRolDueno()) {
        return alert('Solo el Administrador puede modificar las credenciales.');
    }

    const nuevoUser = document.getElementById('nuevoAdminUser').value.trim();
    const nuevoPass = document.getElementById('nuevoAdminPass').value.trim();

    if (!nuevoUser || !nuevoPass) {
        return alert('Completa tanto el nuevo usuario como la nueva contraseña.');
    }

    localStorage.setItem('parabolica_custom_user', nuevoUser);
    localStorage.setItem('parabolica_custom_pass', nuevoPass);
    document.getElementById('nuevoAdminUser').value = '';
    document.getElementById('nuevoAdminPass').value = '';
    alert('Credenciales del Administrador actualizadas para este navegador.');
}

function cambiarCredencialesCajero(numeroCajero = 1) {
    if (typeof esRolDueno === 'function' && !esRolDueno()) {
        return alert('Solo el Administrador puede modificar las credenciales de los cajeros.');
    }

    const keyUser = `parabolica_cajero${numeroCajero}_user`;
    const keyPass = `parabolica_cajero${numeroCajero}_pass`;
    const nuevoUser = prompt(`Nuevo usuario para Cajero ${numeroCajero}:`, localStorage.getItem(keyUser) || `cajero${numeroCajero}`);
    if (nuevoUser === null || !nuevoUser.trim()) return;
    const nuevoPass = prompt(`Nueva contraseña para Cajero ${numeroCajero}:`);
    if (nuevoPass === null || !nuevoPass.trim()) return;

    localStorage.setItem(keyUser, nuevoUser.trim());
    localStorage.setItem(keyPass, nuevoPass.trim());
    alert(`Credenciales de Cajero ${numeroCajero} actualizadas.`);
}

verificarSesion();