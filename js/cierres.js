let listaCierresPage = [];
let timerCierreAuto7PM = null;

const STORAGE_MOVIMIENTOS_DIA = 'parabolica_movimientos_dia_v1';
const STORAGE_ULTIMO_CIERRE_TS = 'parabolica_ultimo_cierre_ts_v1';

// Asegura que al imprimir solo se muestre #area-tiquete con su contenido
(function asegurarEstilosImpresion() {
    if (document.getElementById('estilo-impresion-cierres')) return;
    const style = document.createElement('style');
    style.id = 'estilo-impresion-cierres';
    style.textContent = `
        @media print {
            body * {
                visibility: hidden !important;
            }
            #area-tiquete,
            #area-tiquete * {
                visibility: visible !important;
            }
            #area-tiquete {
                display: block !important;
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                width: 100% !important;
            }
        }
    `;
    document.head.appendChild(style);
})();

function textoSeguro(valor) {
    if (valor === null || valor === undefined) return '';
    return String(valor).trim();
}

function formatoPesos(valor) {
    if (typeof formatearPesos === 'function') return formatearPesos(valor);
    const num = Number(valor) || 0;
    return '$' + Math.round(num).toLocaleString('es-CO');
}

function formatearFechaCorta(valor) {
    const raw = textoSeguro(valor);
    if (!raw) return '-';
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    const fecha = new Date(raw);
    if (!isNaN(fecha.getTime())) return fecha.toISOString().slice(0, 10);
    return raw;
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

function extraerPeriodoYYYYMM(cierre) {
    const rawPeriodo = textoSeguro(cierre.mes_periodo);
    if (/^\d{4}-\d{2}$/.test(rawPeriodo)) return rawPeriodo;

    const fechaCorta = formatearFechaCorta(rawPeriodo || cierre.fecha);
    if (/^\d{4}-\d{2}-\d{2}$/.test(fechaCorta)) {
        return fechaCorta.slice(0, 7);
    }
    return '';
}

function leerMovimientosDia() {
    try {
        const raw = localStorage.getItem(STORAGE_MOVIMIENTOS_DIA);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
    } catch (_) {
        return [];
    }
}

function guardarMovimientosDia(movimientos) {
    localStorage.setItem(STORAGE_MOVIMIENTOS_DIA, JSON.stringify(movimientos));
}

function obtenerUltimoCierreTs() {
    const raw = localStorage.getItem(STORAGE_ULTIMO_CIERRE_TS);
    const num = raw ? Number(raw) : 0;
    return isNaN(num) ? 0 : num;
}

function establecerUltimoCierreTs(ts) {
    localStorage.setItem(STORAGE_ULTIMO_CIERRE_TS, String(ts));
}

function yaExisteCierreParaFecha(fechaISO = obtenerFechaLocalISO()) {
    return listaCierresPage.some(c => formatearFechaCorta(c.fecha) === fechaISO);
}

function calcularResumenHoy() {
    const hoyISO = obtenerFechaLocalISO();
    const cerradoHoy = yaExisteCierreParaFecha(hoyISO) ||
        (typeof estaDiaCerradoHoyLocal === 'function' && estaDiaCerradoHoyLocal());

    if (cerradoHoy) {
        return {
            recaudo_mensualidades: 0,
            recaudo_matriculas: 0,
            recaudo_reconexiones: 0,
            recaudo_adicionales: 0,
            detalle_otros: {},
            recaudos_otros: 0,
            total_recaudado: 0,
            total_gastos: 0,
            balance_neto: 0
        };
    }

    const corteTs = obtenerUltimoCierreTs();
    const movimientos = leerMovimientosDia().filter(m => (Number(m.ts) || 0) > corteTs);

    let recaudoMensualidades = 0;
    let recaudoMatriculas = 0;
    let recaudoReconexiones = 0;
    let recaudoAdicionales = 0;
    let totalGastosHoy = 0;
    const detallePorConcepto = {};

    movimientos.forEach(m => {
        const monto = parseFloat(m.monto) || 0;
        if (monto <= 0) return;

        if (m.tipo === 'GASTO') {
            totalGastosHoy += monto;
            return;
        }

        const conceptoNombre = textoSeguro(m.concepto) || 'Cobro adicional';
        const upper = conceptoNombre.toUpperCase();
        const subtipo = textoSeguro(m.subtipo) || (
            upper.includes('MENSUALIDAD') || upper.includes('CONSUMO') ? 'MENSUALIDAD' :
            upper.includes('MATRICULA') || upper.includes('MATRÍCULA') ? 'MATRICULA' :
            upper.includes('RECONEXION') || upper.includes('RECONEXIÓN') ? 'RECONEXION' :
            'ADICIONAL'
        );

        if (subtipo === 'MENSUALIDAD') {
            recaudoMensualidades += monto;
        } else {
            if (subtipo === 'MATRICULA') recaudoMatriculas += monto;
            else if (subtipo === 'RECONEXION') recaudoReconexiones += monto;
            else recaudoAdicionales += monto;

            detallePorConcepto[conceptoNombre] = (detallePorConcepto[conceptoNombre] || 0) + monto;
        }
    });

    const recaudosOtros = recaudoMatriculas + recaudoReconexiones + recaudoAdicionales;
    const totalRecaudadoHoy = recaudoMensualidades + recaudosOtros;

    return {
        recaudo_mensualidades: recaudoMensualidades,
        recaudo_matriculas: recaudoMatriculas,
        recaudo_reconexiones: recaudoReconexiones,
        recaudo_adicionales: recaudoAdicionales,
        detalle_otros: detallePorConcepto,
        recaudos_otros: recaudosOtros,
        total_recaudado: totalRecaudadoHoy,
        total_gastos: totalGastosHoy,
        balance_neto: totalRecaudadoHoy - totalGastosHoy
    };
}

function construirHtmlDesgloseIngresos(cierre) {
    const mens = parseFloat(cierre.recaudo_mensualidades) || 0;
    const otros = parseFloat(cierre.recaudos_otros) || 0;
    let html = `<div style="display:flex; justify-content:space-between; margin-bottom:4px;"><span style="color:#475569;">Mensualidades:</span><strong style="color:#0f172a;">${formatoPesos(mens)}</strong></div>`;

    const detalleMap = cierre.detalle_otros && typeof cierre.detalle_otros === 'object'
        ? cierre.detalle_otros
        : null;

    const entradasDetalle = detalleMap
        ? Object.entries(detalleMap).filter(([, val]) => Number(val) > 0)
        : [];

    if (entradasDetalle.length > 0) {
        entradasDetalle.forEach(([nombreConcepto, valorConcepto]) => {
            html += `<div style="display:flex; justify-content:space-between; margin-bottom:4px; padding-left:6px;"><span style="color:#334155;">• ${nombreConcepto}:</span><strong style="color:#0f172a;">${formatoPesos(valorConcepto)}</strong></div>`;
        });
    } else if (otros > 0) {
        const mat = parseFloat(cierre.recaudo_matriculas) || 0;
        const rec = parseFloat(cierre.recaudo_reconexiones) || 0;
        const adi = parseFloat(cierre.recaudo_adicionales) || 0;

        if (mat + rec + adi > 0) {
            if (mat > 0) html += `<div style="display:flex; justify-content:space-between; margin-bottom:4px; padding-left:6px;"><span style="color:#334155;">• Matrículas:</span><strong style="color:#0f172a;">${formatoPesos(mat)}</strong></div>`;
            if (rec > 0) html += `<div style="display:flex; justify-content:space-between; margin-bottom:4px; padding-left:6px;"><span style="color:#334155;">• Reconexiones:</span><strong style="color:#0f172a;">${formatoPesos(rec)}</strong></div>`;
            if (adi > 0) html += `<div style="display:flex; justify-content:space-between; margin-bottom:4px; padding-left:6px;"><span style="color:#334155;">• Cobros adicionales:</span><strong style="color:#0f172a;">${formatoPesos(adi)}</strong></div>`;
        } else {
            html += `<div style="display:flex; justify-content:space-between; margin-bottom:4px; padding-left:6px;"><span style="color:#334155;">• Matrículas / Reconexiones / Adicionales:</span><strong style="color:#0f172a;">${formatoPesos(otros)}</strong></div>`;
        }
    }

    return html;
}

function actualizarTarjetasHoy() {
    const hoy = calcularResumenHoy();
    const elRec = document.getElementById('hoyRecaudado');
    const elGas = document.getElementById('hoyGastos');
    const elBal = document.getElementById('hoyBalance');
    if (elRec) elRec.innerText = formatoPesos(hoy.total_recaudado);
    if (elGas) elGas.innerText = formatoPesos(hoy.total_gastos);
    if (elBal) elBal.innerText = formatoPesos(hoy.balance_neto);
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

function aplicarBloqueoInterfazCierres() {
    const contenedor = document.querySelector('main, .container') || document.body;
    if (typeof mostrarBannerEstadoJornada === 'function') {
        mostrarBannerEstadoJornada(contenedor);
    }
}

async function ejecutarCierreAutomatico7PM() {
    const ahora = new Date();
    const hoyISO = obtenerFechaLocalISO(ahora);
    if (ahora.getHours() < 19) return;
    if (yaExisteCierreParaFecha(hoyISO) || (typeof estaDiaCerradoHoyLocal === 'function' && estaDiaCerradoHoyLocal())) {
        if (typeof marcarDiaComoCerradoLocal === 'function') marcarDiaComoCerradoLocal(hoyISO);
        establecerUltimoCierreTs(Date.now());
        guardarMovimientosDia([]);
        actualizarTarjetasHoy();
        aplicarBloqueoInterfazCierres();
        return;
    }

    const resumenHoy = calcularResumenHoy();
    const cierreAuto = {
        id_cierre: `CIE-AUTO-${Date.now()}`,
        fecha: hoyISO,
        hora_cierre: '19:00:00 (Auto)',
        mes_periodo: obtenerPeriodoMes(ahora),
        responsable: 'Sistema (Cierre Automático 7:00 p. m.)',
        recaudo_mensualidades: resumenHoy.recaudo_mensualidades,
        recaudo_matriculas: resumenHoy.recaudo_matriculas,
        recaudo_reconexiones: resumenHoy.recaudo_reconexiones,
        recaudo_adicionales: resumenHoy.recaudo_adicionales,
        detalle_otros: resumenHoy.detalle_otros,
        recaudos_otros: resumenHoy.recaudos_otros,
        total_recaudado: resumenHoy.total_recaudado,
        total_gastos: resumenHoy.total_gastos,
        balance_neto: resumenHoy.balance_neto
    };

    try {
        await enviarApi('cierres_diarios', { data: [cierreAuto] });
        establecerUltimoCierreTs(ahora.getTime());
        guardarMovimientosDia([]);
        if (typeof marcarDiaComoCerradoLocal === 'function') marcarDiaComoCerradoLocal(hoyISO);
        listaCierresPage.push(cierreAuto);
        actualizarTarjetasHoy();
        llenarSelectorMesesCierre();
        renderizarHistorialCierres();
        aplicarBloqueoInterfazCierres();
    } catch (error) {
        console.error('Error en cierre automático 7:00 PM:', error);
    }
}

function iniciarMonitorCierre7PM() {
    if (timerCierreAuto7PM) clearInterval(timerCierreAuto7PM);
    timerCierreAuto7PM = setInterval(() => {
        ejecutarCierreAutomatico7PM();
    }, 30000);
}

async function cargarCierres() {
    if (!exigirSesion()) return;
    actualizarTarjetasHoy();
    try {
        const res = await fetch(`${API_URL}?sheet=cierres_diarios`);
        const data = await res.json();
        listaCierresPage = Array.isArray(data) ? data : [];

        const hoyISO = obtenerFechaLocalISO();
        if (yaExisteCierreParaFecha(hoyISO)) {
            if (typeof marcarDiaComoCerradoLocal === 'function') marcarDiaComoCerradoLocal(hoyISO);
            establecerUltimoCierreTs(Date.now());
            guardarMovimientosDia([]);
        }

        actualizarTarjetasHoy();
        llenarSelectorMesesCierre();
        renderizarHistorialCierres();
        aplicarBloqueoInterfazCierres();
        await ejecutarCierreAutomatico7PM();
        iniciarMonitorCierre7PM();
    } catch (error) {
        console.error(error);
        alert('Error al cargar cierres diarios: ' + error.message);
    }
}

function llenarSelectorMesesCierre() {
    const select = document.getElementById('filtroMesCierre');
    if (!select) return;

    const valorActual = select.value || 'TODOS';
    const periodos = Array.from(new Set(
        listaCierresPage
            .map(c => extraerPeriodoYYYYMM(c))
            .filter(p => /^\d{4}-\d{2}$/.test(p))
    )).sort().reverse();

    const mesActual = obtenerPeriodoMes();
    if (!periodos.includes(mesActual)) periodos.unshift(mesActual);

    select.innerHTML = '<option value="TODOS">Todos los meses</option>' +
        periodos.map(p => `<option value="${p}">${p}</option>`).join('');

    select.value = Array.from(select.options).some(opt => opt.value === valorActual) ? valorActual : mesActual;
}

function renderizarHistorialCierres() {
    const tbody = document.getElementById('tablaCierresDiarios');
    const filtroMes = document.getElementById('filtroMesCierre')?.value || 'TODOS';

    const cierresFiltrados = [...listaCierresPage].filter(c => {
        const periodo = extraerPeriodoYYYYMM(c);
        return filtroMes === 'TODOS' || periodo === filtroMes;
    });

    let sumMensualidades = 0;
    let sumOtros = 0;
    let sumRecaudado = 0;
    let sumGastos = 0;
    let sumNeto = 0;

    cierresFiltrados.forEach(c => {
        const mens = parseFloat(c.recaudo_mensualidades) || 0;
        const otros = parseFloat(c.recaudos_otros) || 0;
        const rec = parseFloat(c.total_recaudado) || (mens + otros);
        const gas = parseFloat(c.total_gastos) || 0;
        const neto = (c.balance_neto !== undefined && c.balance_neto !== '')
            ? (parseFloat(c.balance_neto) || 0)
            : (rec - gas);

        sumMensualidades += mens;
        sumOtros += otros;
        sumRecaudado += rec;
        sumGastos += gas;
        sumNeto += neto;
    });

    document.getElementById('mesTotalRecaudado').innerText = formatoPesos(sumRecaudado);
    document.getElementById('mesDesgloseConceptos').innerText = `Mens: ${formatoPesos(sumMensualidades)} · Otros: ${formatoPesos(sumOtros)}`;
    document.getElementById('mesTotalGastos').innerText = formatoPesos(sumGastos);
    document.getElementById('mesBalanceNeto').innerText = formatoPesos(sumNeto);

    if (!tbody) return;
    if (cierresFiltrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#64748b;">No hay cierres diarios registrados para este filtro.</td></tr>';
        return;
    }

    tbody.innerHTML = [...cierresFiltrados].reverse().map(c => {
        const idCierre = textoSeguro(c.id_cierre);
        const fecha = formatearFechaCorta(c.fecha);
        const hora = textoSeguro(c.hora_cierre) || '-';
        const resp = textoSeguro(c.responsable) || 'Cajero';
        const mens = parseFloat(c.recaudo_mensualidades) || 0;
        const otros = parseFloat(c.recaudos_otros) || 0;
        const rec = parseFloat(c.total_recaudado) || (mens + otros);
        const gas = parseFloat(c.total_gastos) || 0;
        const neto = (c.balance_neto !== undefined && c.balance_neto !== '')
            ? (parseFloat(c.balance_neto) || 0)
            : (rec - gas);

        return `
        <tr>
            <td><strong>${fecha}</strong></td>
            <td>${hora}</td>
            <td>${resp}</td>
            <td>${formatoPesos(mens)}</td>
            <td>${formatoPesos(otros)}</td>
            <td style="color:#16a34a; font-weight:600;">${formatoPesos(rec)}</td>
            <td style="color:#ca8a04; font-weight:600;">${formatoPesos(gas)}</td>
            <td style="color:#2563eb; font-weight:700;">${formatoPesos(neto)}</td>
            <td><button class="btn-secondary" onclick="imprimirTiqueteCierrePorId('${encodeURIComponent(idCierre)}')">🖨️ Tiquete</button></td>
        </tr>
        `;
    }).join('');
}

function imprimirTiqueteCierreDatos(cierre) {
    const empresaNombre = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.nombre : 'Asociación Comunitaria Antena Parabólica De Todo TV';
    const empresaNit = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.nit : '900679957-2';
    const empresaTel = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.telefono : '3203460567';

    const mens = parseFloat(cierre.recaudo_mensualidades) || 0;
    const otros = parseFloat(cierre.recaudos_otros) || 0;
    const totalRec = parseFloat(cierre.total_recaudado) || (mens + otros);
    const totalGas = parseFloat(cierre.total_gastos) || 0;
    const balanceNeto = (cierre.balance_neto !== undefined && cierre.balance_neto !== '')
        ? (parseFloat(cierre.balance_neto) || 0)
        : (totalRec - totalGas);

    const area = document.getElementById("area-tiquete");
    if (!area) return alert('No se encontró el contenedor #area-tiquete en la página.');

    area.innerHTML = `
        <div id="tiquete-cierre-impresion" style="font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; width: 300px; padding: 16px 14px; color: #0f172a; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; line-height: 1.38;">
            <div style="text-align:center; padding-bottom:10px; border-bottom:2px solid #0f172a;">
                <img src="img/logo.png" alt="Logo Asociación" style="max-width: 72px; max-height: 72px; width: auto; height: auto; object-fit: contain; display: block; margin: 0 auto 6px auto;">
                <div style="font-size:13px; font-weight:800; letter-spacing:0.3px; text-transform:uppercase;">${empresaNombre}</div>
                <div style="font-size:11px; color:#334155; margin-top:3px; font-weight:600;">NIT: ${empresaNit} · Tel: ${empresaTel}</div>
                <div style="font-size:11px; color:#0f172a; font-weight:700; margin-top:4px;">TIQUETE DE CIERRE DIARIO DE CAJA</div>
            </div>
            <div style="margin-top:10px; font-size:11.5px; background:#f8fafc; padding:8px 10px; border-radius:6px; border:1px solid #e2e8f0;">
                <div style="display:flex; justify-content:space-between; margin-bottom:3px;"><span style="color:#64748b;">Fecha:</span><strong style="color:#0f172a;">${formatearFechaCorta(cierre.fecha)}</strong></div>
                <div style="display:flex; justify-content:space-between; margin-bottom:3px;"><span style="color:#64748b;">Hora Cierre:</span><strong style="color:#0f172a;">${textoSeguro(cierre.hora_cierre) || '-'}</strong></div>
                <div><span style="color:#64748b;">Responsable:</span><strong style="color:#0f172a;"> ${textoSeguro(cierre.responsable) || 'Cajero'}</strong></div>
            </div>
            <div style="margin-top:12px; border-top:1px solid #e2e8f0; border-bottom:1px solid #e2e8f0; padding:8px 0; font-size:12px;">
                ${construirHtmlDesgloseIngresos(cierre)}
                <div style="display:flex; justify-content:space-between; margin-top:6px; margin-bottom:4px; border-top:1px dashed #e2e8f0; padding-top:4px;"><span style="color:#15803d; font-weight:600;">Total recaudado hoy:</span><strong style="color:#15803d;">${formatoPesos(totalRec)}</strong></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#b45309; font-weight:600;">Total gastos hoy:</span><strong style="color:#b45309;">-${formatoPesos(totalGas)}</strong></div>
            </div>
            <div style="margin-top:12px; background:#eff6ff; border:1.5px solid #93c5fd; border-radius:6px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:11.5px; font-weight:800; color:#1e40af;">BALANCE NETO DEL DÍA:</span>
                <span style="font-size:14px; font-weight:800; color:#1e40af;">${formatoPesos(balanceNeto)}</span>
            </div>
            <div style="margin-top:14px; font-size:11px; color:#334155;">
                <div style="margin-bottom:6px;">Declaro que este es el valor recogido y entregado correspondiente al cierre del día:</div>
                <div style="margin-top:26px; border-top:1px solid #0f172a; padding-top:4px; text-align:center;">Firma Cajero (${textoSeguro(cierre.responsable) || 'Responsable'})</div>
                <div style="margin-top:24px; border-top:1px dashed #64748b; padding-top:4px; text-align:center; color:#64748b;">Recibido / Revisado Administrador</div>
            </div>
        </div>
    `;

    area.style.display = "block";
    window.print();
    area.style.display = "none";
}

function imprimirTiqueteCierrePorId(idCodificado) {
    const idBuscado = decodeURIComponent(idCodificado);
    const cierre = listaCierresPage.find(item => textoSeguro(item.id_cierre) === idBuscado);
    if (!cierre) return alert('No se encontró el cierre diario seleccionado.');
    imprimirTiqueteCierreDatos(cierre);
}

function imprimirTiqueteResumenMes() {
    const filtroMes = document.getElementById('filtroMesCierre')?.value || obtenerPeriodoMes();
    const cierresDelMes = [...listaCierresPage].filter(c => {
        const periodo = extraerPeriodoYYYYMM(c);
        return filtroMes === 'TODOS' || periodo === filtroMes;
    });

    if (cierresDelMes.length === 0) {
        return alert(`No hay cierres diarios registrados para ${filtroMes === 'TODOS' ? 'ningún mes' : filtroMes}.`);
    }

    cierresDelMes.sort((a, b) => {
        const fa = `${formatearFechaCorta(a.fecha)} ${textoSeguro(a.hora_cierre)}`;
        const fb = `${formatearFechaCorta(b.fecha)} ${textoSeguro(b.hora_cierre)}`;
        return fa.localeCompare(fb);
    });

    let totalMensualidades = 0;
    let totalOtros = 0;
    let totalRecaudado = 0;
    let totalGastos = 0;
    let totalNeto = 0;

    const filasDiasHtml = cierresDelMes.map(c => {
        const fecha = formatearFechaCorta(c.fecha);
        const resp = textoSeguro(c.responsable) || 'Cajero';
        const mens = parseFloat(c.recaudo_mensualidades) || 0;
        const otros = parseFloat(c.recaudos_otros) || 0;
        const rec = parseFloat(c.total_recaudado) || (mens + otros);
        const gas = parseFloat(c.total_gastos) || 0;
        const neto = (c.balance_neto !== undefined && c.balance_neto !== '')
            ? (parseFloat(c.balance_neto) || 0)
            : (rec - gas);

        totalMensualidades += mens;
        totalOtros += otros;
        totalRecaudado += rec;
        totalGastos += gas;
        totalNeto += neto;

        return `
            <div style="padding: 6px 0; border-bottom: 1px dashed #cbd5e1; font-size: 11px;">
                <div style="display:flex; justify-content:space-between; font-weight:700; color:#0f172a;">
                    <span>📅 ${fecha} (${resp})</span>
                    <span style="color:#1e40af;">Neto: ${formatoPesos(neto)}</span>
                </div>
                <div style="display:flex; justify-content:space-between; color:#475569; margin-top:2px;">
                    <span>Recogido: ${formatoPesos(rec)}</span>
                    <span>Gastos: -${formatoPesos(gas)}</span>
                </div>
            </div>
        `;
    }).join('');

    const empresaNombre = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.nombre : 'Asociación Comunitaria Antena Parabólica De Todo TV';
    const empresaNit = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.nit : '900679957-2';
    const empresaTel = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.telefono : '3203460567';
    const tituloPeriodo = filtroMes === 'TODOS' ? 'HISTÓRICO GENERAL' : `PERIODO ${filtroMes} (CORTE AL 30)`;

    const area = document.getElementById("area-tiquete");
    if (!area) return alert('No se encontró el contenedor #area-tiquete en la página.');

    area.innerHTML = `
        <div id="tiquete-resumen-mensual" style="font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; width: 310px; padding: 16px 14px; color: #0f172a; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; line-height: 1.38;">
            <div style="text-align:center; padding-bottom:10px; border-bottom:2px solid #0f172a;">
                <img src="img/logo.png" alt="Logo Asociación" style="max-width: 72px; max-height: 72px; width: auto; height: auto; object-fit: contain; display: block; margin: 0 auto 6px auto;">
                <div style="font-size:13px; font-weight:800; letter-spacing:0.3px; text-transform:uppercase;">${empresaNombre}</div>
                <div style="font-size:11px; color:#334155; margin-top:3px; font-weight:600;">NIT: ${empresaNit} · Tel: ${empresaTel}</div>
                <div style="font-size:11px; color:#1e40af; font-weight:800; margin-top:4px;">RESUMEN CONSOLIDADO DEL MES</div>
                <div style="font-size:10.5px; color:#475569; font-weight:600;">${tituloPeriodo} · ${cierresDelMes.length} ${cierresDelMes.length === 1 ? 'día cerrado' : 'días cerrados'}</div>
            </div>
            <div style="margin-top:10px;">
                <div style="font-size:10.5px; font-weight:800; text-transform:uppercase; color:#334155; border-bottom:1px solid #0f172a; padding-bottom:4px; margin-bottom:4px;">Detalle Día por Día</div>
                ${filasDiasHtml}
            </div>
            <div style="margin-top:12px; border-top:2px solid #0f172a; padding-top:8px; font-size:11.5px;">
                <div style="display:flex; justify-content:space-between; margin-bottom:3px;"><span style="color:#475569;">Total mensualidades mes:</span><strong>${formatoPesos(totalMensualidades)}</strong></div>
                <div style="display:flex; justify-content:space-between; margin-bottom:3px;"><span style="color:#475569;">Matrículas / Reconexiones / Adicionales:</span><strong>${formatoPesos(totalOtros)}</strong></div>
                <div style="display:flex; justify-content:space-between; margin-bottom:3px;"><span style="color:#15803d; font-weight:700;">Total recaudado en el mes:</span><strong style="color:#15803d;">${formatoPesos(totalRecaudado)}</strong></div>
                <div style="display:flex; justify-content:space-between;"><span style="color:#b45309; font-weight:700;">Total gastos en el mes:</span><strong style="color:#b45309;">-${formatoPesos(totalGastos)}</strong></div>
            </div>
            <div style="margin-top:12px; background:#eff6ff; border:1.5px solid #93c5fd; border-radius:6px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:11px; font-weight:800; color:#1e40af;">INGRESO NETO DEL MES:</span>
                <span style="font-size:14px; font-weight:800; color:#1e40af;">${formatoPesos(totalNeto)}</span>
            </div>
            <div style="margin-top:10px; text-align:center; font-size:10px; color:#64748b;">Base para revisión mensual y liquidación de trabajadores · Impreso el ${new Date().toLocaleDateString('es-CO')}</div>
        </div>
    `;

    area.style.display = "block";
    window.print();
    area.style.display = "none";
}

async function cerrarDiaEImprimir() {
    if (typeof estaBloqueadoPorCierreEmpleado === 'function' && estaBloqueadoPorCierreEmpleado()) {
        return alert('🔒 El cierre de hoy ya fue registrado. La jornada está cerrada hasta mañana.');
    }

    const resumenHoy = calcularResumenHoy();
    const confirmar = confirm(
        `¿Confirmar el cierre del día e imprimir el tiquete para firma?\n\n` +
        `• Recaudo mensualidades: ${formatoPesos(resumenHoy.recaudo_mensualidades)}\n` +
        `• Otros recaudos (Matrículas / Reconexiones / Adicionales): ${formatoPesos(resumenHoy.recaudos_otros)}\n` +
        `• Total recaudado hoy: ${formatoPesos(resumenHoy.total_recaudado)}\n` +
        `• Gastos hoy: ${formatoPesos(resumenHoy.total_gastos)}\n` +
        `• Balance neto hoy: ${formatoPesos(resumenHoy.balance_neto)}\n\n` +
        `Al confirmar, el balance del día se reiniciará a $0 y se cerrará la jornada para los cajeros.`
    );
    if (!confirmar) return;

    const sesionActual = typeof obtenerSesionUsuario === 'function' ? obtenerSesionUsuario() : null;
    const responsableDefecto = sesionActual ? sesionActual.nombre : 'Cajero';
    const responsableIngresado = prompt('Nombre o cargo de quien entrega el cierre:', responsableDefecto);
    if (responsableIngresado === null) return;
    const responsable = textoSeguro(responsableIngresado) || responsableDefecto;

    const ahora = new Date();
    const hoyISO = obtenerFechaLocalISO(ahora);
    const cierreData = {
        id_cierre: `CIE-${Date.now()}`,
        fecha: hoyISO,
        hora_cierre: ahora.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        mes_periodo: obtenerPeriodoMes(ahora),
        responsable,
        recaudo_mensualidades: resumenHoy.recaudo_mensualidades,
        recaudo_matriculas: resumenHoy.recaudo_matriculas,
        recaudo_reconexiones: resumenHoy.recaudo_reconexiones,
        recaudo_adicionales: resumenHoy.recaudo_adicionales,
        detalle_otros: resumenHoy.detalle_otros,
        recaudos_otros: resumenHoy.recaudos_otros,
        total_recaudado: resumenHoy.total_recaudado,
        total_gastos: resumenHoy.total_gastos,
        balance_neto: resumenHoy.balance_neto
    };

    try {
        await enviarApi('cierres_diarios', { data: [cierreData] });
        establecerUltimoCierreTs(ahora.getTime());
        guardarMovimientosDia([]);
        if (typeof marcarDiaComoCerradoLocal === 'function') marcarDiaComoCerradoLocal(hoyISO);
        listaCierresPage.push(cierreData);

        actualizarTarjetasHoy();
        llenarSelectorMesesCierre();
        renderizarHistorialCierres();
        aplicarBloqueoInterfazCierres();
        imprimirTiqueteCierreDatos(cierreData);
        await cargarCierres();
    } catch (error) {
        console.error(error);
        alert('Error al guardar el cierre diario en Google Sheets: ' + error.message);
    }
}

cargarCierres();