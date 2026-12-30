let listaGastosPage = [];

const STORAGE_MOVIMIENTOS_DIA = 'parabolica_movimientos_dia_v1';

function textoSeguro(valor) {
    if (valor === null || valor === undefined) return '';
    return String(valor).trim();
}

function formatoPesos(valor) {
    if (typeof formatearPesos === 'function') return formatearPesos(valor);
    const num = Number(valor) || 0;
    return '$' + Math.round(num).toLocaleString('es-CO');
}

function obtenerFechaLocalISO(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function obtenerPeriodoMes(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
}

function formatearFechaCorta(valor) {
    const raw = textoSeguro(valor);
    if (!raw) return '-';
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    const fecha = new Date(raw);
    if (!isNaN(fecha.getTime())) return fecha.toISOString().slice(0, 10);
    return raw;
}

document.addEventListener("input", function (e) {
    if (e.target.classList.contains("formato-pesos")) {
        const valorLimpio = textoSeguro(e.target.value).replace(/\D/g, "");
        e.target.value = valorLimpio !== "" ? Number(valorLimpio).toLocaleString("es-CO") : "";
    }
});

function limpiarPesos(valorConPuntos) {
    if (valorConPuntos === null || valorConPuntos === undefined || valorConPuntos === '') return 0;
    if (typeof valorConPuntos === 'number') return valorConPuntos;
    const limpio = String(valorConPuntos).replace(/\./g, "").replace(/\D/g, "");
    return limpio ? Number(limpio) : 0;
}

function registrarMovimientoDia({ tipo, monto, concepto = '', referencia = '' }) {
    const valor = Number(monto) || 0;
    if (valor <= 0) return;

    const ahora = new Date();
    let movimientos = [];
    try {
        const raw = localStorage.getItem(STORAGE_MOVIMIENTOS_DIA);
        movimientos = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(movimientos)) movimientos = [];
    } catch (_) {
        movimientos = [];
    }

    movimientos.push({
        id: `MOV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ts: ahora.getTime(),
        fecha: obtenerFechaLocalISO(ahora),
        mes_periodo: obtenerPeriodoMes(ahora),
        tipo,
        monto: valor,
        concepto: textoSeguro(concepto),
        referencia: textoSeguro(referencia)
    });
    localStorage.setItem(STORAGE_MOVIMIENTOS_DIA, JSON.stringify(movimientos));
}

async function enviarApi(sheetName, payload) {
    const sesion = typeof obtenerSesionUsuario === 'function' ? obtenerSesionUsuario() : null;
    const bodyConRol = Object.assign({}, payload, { _rol: sesion ? sesion.rol : 'EMPLEADO' });
    const res = await fetch(`${API_URL}?sheet=${encodeURIComponent(sheetName)}`, {
        method: 'POST',
        body: JSON.stringify(bodyConRol)
    });
    const texto = await res.text();
    let data = {};
    try {
        data = JSON.parse(texto);
    } catch (_) {
        data = { ok: res.ok };
    }
    if (data && data.error) throw new Error(data.error);
    return data;
}

function exigirSesion() {
    if (sessionStorage.getItem('parabolica_auth') !== 'true') {
        alert('Debes iniciar sesión en el panel administrativo.');
        window.location.href = 'admin.html';
        return false;
    }
    return true;
}

function aplicarBloqueoInterfazGastos() {
    const contenedor = document.querySelector('main, .container') || document.body;
    if (typeof mostrarBannerEstadoJornada === 'function') {
        mostrarBannerEstadoJornada(contenedor);
    }
}

async function cargarGastos() {
    if (!exigirSesion()) return;
    aplicarBloqueoInterfazGastos();
    try {
        const res = await fetch(`${API_URL}?sheet=gastos`);
        const data = await res.json();
        listaGastosPage = Array.isArray(data) ? data : [];
        renderizarTablaGastos();
    } catch (error) {
        console.error(error);
        alert('Error al cargar gastos.');
    }
}

function renderizarTablaGastos() {
    const tbody = document.getElementById('tablaAdminGastos');
    if (!tbody) return;
    const esDuenoActivo = typeof esRolDueno === 'function' ? esRolDueno() : true;

    if (listaGastosPage.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:#64748b;">No hay gastos registrados.</td></tr>';
        return;
    }

    tbody.innerHTML = [...listaGastosPage].reverse().map(g => {
        const fecha = formatearFechaCorta(g.fecha);
        const concepto = textoSeguro(g.concepto) || '-';
        const monto = parseFloat(g.monto) || 0;

        return `
        <tr>
            <td>${fecha}</td>
            <td>${concepto}</td>
            <td style="color:#dc2626; font-weight:600;">${formatoPesos(monto)}</td>
            <td>${esDuenoActivo ? `<button class="btn-danger" onclick="eliminarGasto('${encodeURIComponent(concepto)}')">Borrar</button>` : '<span style="color:#94a3b8; font-size:0.8rem;">Solo Dueño</span>'}</td>
        </tr>
        `;
    }).join('');
}

async function registrarGasto() {
    if (typeof estaBloqueadoPorCierreEmpleado === 'function' && estaBloqueadoPorCierreEmpleado()) {
        return alert('🔒 El cierre diario ya se realizó. No puedes registrar gastos hasta mañana.');
    }

    const concepto = document.getElementById('gastoConcepto').value.trim();
    const monto = limpiarPesos(document.getElementById('gastoMonto').value);
    const fecha = document.getElementById('gastoFecha').value || obtenerFechaLocalISO();

    if (!concepto || monto <= 0) {
        return alert('Ingresa un concepto y un monto válido para el gasto.');
    }

    try {
        const idGasto = `GAS-${Date.now()}`;
        await enviarApi('gastos', {
            data: [{ id_gasto: idGasto, fecha, concepto, monto }]
        });

        registrarMovimientoDia({ tipo: 'GASTO', monto, concepto, referencia: idGasto });

        document.getElementById('gastoConcepto').value = '';
        document.getElementById('gastoMonto').value = '';
        document.getElementById('gastoFecha').value = '';
        alert('Gasto registrado.');
        cargarGastos();
    } catch (error) {
        console.error(error);
        alert('Error al registrar el gasto: ' + error.message);
    }
}

async function eliminarGasto(conceptoCodificado) {
    if (typeof esRolDueno === 'function' && !esRolDueno()) {
        return alert('Solo el dueño (Administrador) puede eliminar gastos.');
    }

    const concepto = decodeURIComponent(conceptoCodificado);
    if (!confirm(`¿Eliminar el gasto "${concepto}"?`)) return;

    try {
        await enviarApi('gastos', {
            _method: 'DELETE',
            where: { concepto }
        });
        alert('Gasto eliminado.');
        cargarGastos();
    } catch (error) {
        console.error(error);
        alert('Error al eliminar gasto: ' + error.message);
    }
}

cargarGastos();