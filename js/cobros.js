let listaClientesCobros = [];
let listaPagosCobros = [];
let filtroCubiculoActual = 'TODOS';

const STORAGE_MOVIMIENTOS_DIA = 'parabolica_movimientos_dia_v1';

// Asegura que al imprimir desde cobros.html solo se muestre #area-tiquete
(function asegurarEstilosImpresionCobros() {
    if (document.getElementById('estilo-impresion-cobros')) return;
    const style = document.createElement('style');
    style.id = 'estilo-impresion-cobros';
    style.textContent = `
        @media print {
            @page {
                size: auto;
                margin: 3mm;
            }
            body > *:not(#area-tiquete) {
                display: none !important;
            }
            html, body {
                margin: 0 !important;
                padding: 0 !important;
                height: auto !important;
                overflow: visible !important;
            }
            #area-tiquete {
                display: block !important;
                position: static !important;
                width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
            }
            #area-tiquete > div {
                width: 100% !important;
                max-width: 76mm !important;
                padding: 4px 6px !important;
                margin: 0 auto !important;
                border: none !important;
                border-radius: 0 !important;
                box-shadow: none !important;
                font-size: 9.5px !important;
                line-height: 1.2 !important;
                zoom: 0.88;
                page-break-inside: avoid !important;
                break-inside: avoid !important;
                page-break-after: auto !important;
                break-after: auto !important;
            }
            #area-tiquete img {
                max-height: 36px !important;
                margin-bottom: 2px !important;
            }
        }
    `;
    document.head.appendChild(style);
})();

function textoSeguro(valor) {
    if (valor === null || valor === undefined) return '';
    return String(valor).trim();
}

function buscarClientePorPago(pago) {
    if (!pago || !Array.isArray(listaClientesCobros)) return null;

    const docPago = textoSeguro(pago.documento).toLowerCase();
    const codPago = textoSeguro(pago.codigo_usuario).toLowerCase();
    const nomPago = textoSeguro(pago.nombre).toLowerCase();

    return listaClientesCobros.find(c => {
        const docC = textoSeguro(c.documento).toLowerCase();
        const codC = textoSeguro(c.codigo_usuario).toLowerCase();
        const nomC = textoSeguro(c.nombre).toLowerCase();

        if (docPago && docC && docC === docPago) return true;
        if (codPago && codC && codC === codPago) return true;
        if (nomPago && nomC && nomC === nomPago) return true;
        return false;
    }) || null;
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

function obtenerEstadoEspanol(pago) {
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

function calcularSaldoFactura(pago) {
    if (obtenerEstadoEspanol(pago) === 'PAGADO') return 0;
    const total = parseFloat(pago.monto) || 0;
    const abonado = parseFloat(pago.abonado) || 0;
    return Math.max(0, total - abonado);
}

function calcularDeudaTotalCliente(documento) {
    const docLimpio = textoSeguro(documento);
    return listaPagosCobros
        .filter(p => textoSeguro(p.documento) === docLimpio)
        .reduce((acc, p) => acc + calcularSaldoFactura(p), 0);
}

function esCobroProporcionalDias(concepto) {
    const upper = textoSeguro(concepto).toUpperCase();
    return upper.includes('DÍAS HASTA EL 30') || upper.includes('DIAS HASTA EL 30');
}

function esConceptoMensualidad(concepto) {
    const upper = textoSeguro(concepto).toUpperCase();
    return upper.includes('MENSUALIDAD') || upper.includes('CONSUMO');
}

function esConceptoMatricula(concepto) {
    const upper = textoSeguro(concepto)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase();
    return upper.includes('MATRICULA');
}

function normalizarClavePeriodo(mesRaw) {
    const str = textoSeguro(mesRaw).toLowerCase().replace(/\s+de\s+/g, ' ').trim();
    const mesesMap = {
        enero: '01', january: '01',
        febrero: '02', february: '02',
        marzo: '03', march: '03',
        abril: '04', april: '04',
        mayo: '05', may: '05',
        junio: '06', june: '06',
        julio: '07', july: '07',
        agosto: '08', august: '08',
        septiembre: '09', setiembre: '09', september: '09',
        octubre: '10', october: '10',
        noviembre: '11', november: '11',
        diciembre: '12', december: '12'
    };
    const match = str.match(/^([a-záéíóú]+)\s+(\d{4})$/);
    if (match && mesesMap[match[1]]) {
        return `${match[2]}-${mesesMap[match[1]]}`;
    }
    return str;
}

function obtenerFechaLimitePagoTiquete(pago) {
    const guardada = textoSeguro(pago.fecha_limite_pago);
    if (/^\d{4}-\d{2}-\d{2}/.test(guardada)) {
        return guardada.slice(0, 10);
    }

    let baseDate = new Date();
    const matchId = textoSeguro(pago.id_factura).match(/(\d{13})/);
    if (matchId) {
        const ts = Number(matchId[1]);
        const d = new Date(ts);
        if (!isNaN(d.getTime())) baseDate = d;
    }

    const limite = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 12);
    return obtenerFechaLocalISO(limite);
}

function estaFacturaVencida(pago) {
    if (calcularSaldoFactura(pago) <= 0) return false;
    const hoyISO = obtenerFechaLocalISO(new Date());
    const limiteISO = obtenerFechaLimitePagoTiquete(pago);
    return hoyISO > limiteISO;
}

function contarMesesMensualidadPendientes(documento) {
    const docLimpio = textoSeguro(documento);
    const periodosVencidos = new Set();

    listaPagosCobros.forEach(item => {
        if (textoSeguro(item.documento) !== docLimpio) return;
        if (!esConceptoMensualidad(item.concepto)) return;
        if (!estaFacturaVencida(item)) return;

        const clavePeriodo = normalizarClavePeriodo(item.mes) || textoSeguro(item.id_factura);
        periodosVencidos.add(clavePeriodo);
    });

    return periodosVencidos.size;
}

function clasificarIngresoConcepto(concepto) {
    const upper = textoSeguro(concepto).toUpperCase();
    if (esConceptoMensualidad(upper)) return 'MENSUALIDAD';
    if (esConceptoMatricula(upper)) return 'MATRICULA';
    if (upper.includes('RECONEXION') || upper.includes('RECONEXIÓN')) return 'RECONEXION';
    return 'ADICIONAL';
}

function registrarMovimientoDia({ tipo, monto, concepto = '', referencia = '' }) {
    const valor = Number(monto) || 0;
    if (valor <= 0) return;

    const ahora = new Date();
    const conceptoLimpio = textoSeguro(concepto) || (tipo === 'GASTO' ? 'GASTO' : 'MENSUALIDAD');
    const subtipo = tipo === 'GASTO' ? 'GASTO' : clasificarIngresoConcepto(conceptoLimpio);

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
        subtipo,
        monto: valor,
        concepto: conceptoLimpio,
        referencia: textoSeguro(referencia)
    });
    localStorage.setItem(STORAGE_MOVIMIENTOS_DIA, JSON.stringify(movimientos));
}

async function enviarApi(sheetName, payload) {
    const sesion = typeof obtenerSesionUsuario === 'function' ? obtenerSesionUsuario() : null;
    const bodyConRol = Object.assign({}, payload, { _rol: sesion ? sesion.rol : 'EMPLEADO' });
    const res = await fetch(`${API_URL}?sheet=${encodeURIComponent(sheetName)}`, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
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

function aplicarBloqueoInterfazCobros() {
    const contenedor = document.querySelector('main, .container') || document.body;
    if (typeof mostrarBannerEstadoJornada === 'function') {
        mostrarBannerEstadoJornada(contenedor);
    }
}

async function cargarDatosCobros() {
    if (!exigirSesion()) return;
    aplicarBloqueoInterfazCobros();
    try {
        const [resCli, resPag] = await Promise.all([
            fetch(`${API_URL}?sheet=clientes`),
            fetch(`${API_URL}?sheet=pagos`)
        ]);
        const dataCli = await resCli.json();
        const dataPag = await resPag.json();
        listaClientesCobros = Array.isArray(dataCli) ? dataCli : [];
        listaPagosCobros = Array.isArray(dataPag) ? dataPag : [];
        llenarSelectorClientes();
        renderizarTablaPagos();
    } catch (error) {
        console.error(error);
        alert('Error cargando datos de cobros.');
    }
}

function llenarSelectorClientes() {
    const select = document.getElementById('cobroClienteDoc');
    if (!select) return;
    select.innerHTML = '<option value="">Selecciona un cliente...</option>' +
        listaClientesCobros.map(c => {
            const doc = textoSeguro(c.documento);
            const cod = textoSeguro(c.codigo_usuario) || 'S/C';
            const nom = textoSeguro(c.nombre);
            return `<option value="${doc}">[${cod}] ${nom} - CC ${doc}</option>`;
        }).join('');
}

function autocompletarValorConcepto() {
    const tipo = document.getElementById('cobroTipoConcepto').value;
    const inputValor = document.getElementById('cobroValorExtra');
    if (tipo === 'MENSUALIDAD') inputValor.value = '23.000';
    else if (tipo === 'MATRICULA') inputValor.value = '25.000';
    else if (tipo === 'RECONEXION') inputValor.value = '15.000';
    else inputValor.value = '';
}

function actualizarBarrasCubiculos() {
    const barraMensualidades = document.getElementById('barraAccionMensualidades');
    const barraCortes = document.getElementById('barraAccionCortes');

    if (barraMensualidades) {
        barraMensualidades.style.display = filtroCubiculoActual === 'MENSUALIDAD' ? 'flex' : 'none';
    }
    if (barraCortes) {
        barraCortes.style.display = filtroCubiculoActual === 'CORTES' ? 'flex' : 'none';
    }
}

function cambiarCubiculoCobros(cubiculo) {
    filtroCubiculoActual = cubiculo || 'TODOS';
    const botones = document.querySelectorAll('#filtrosCubiculosCobros button[data-filtro-concepto]');
    botones.forEach(btn => {
        const activo = btn.getAttribute('data-filtro-concepto') === filtroCubiculoActual;
        btn.className = activo ? 'btn-primary' : 'btn-secondary';
    });
    actualizarBarrasCubiculos();
    renderizarTablaPagos();
}

async function crearCobroIndividual() {
    if (typeof estaBloqueadoPorCierreEmpleado === 'function' && estaBloqueadoPorCierreEmpleado()) {
        return alert('🔒 El cierre diario ya se realizó. No puedes crear nuevos cobros hasta mañana.');
    }

    const doc = textoSeguro(document.getElementById('cobroClienteDoc').value);
    const tipo = document.getElementById('cobroTipoConcepto').value;
    const detalle = document.getElementById('cobroDetalleExtra').value.trim();
    const valor = limpiarPesos(document.getElementById('cobroValorExtra').value);
    const descuento = limpiarPesos(document.getElementById('cobroDescuento')?.value);
    const motivoDescuento = textoSeguro(document.getElementById('cobroMotivoDescuento')?.value);

    if (!doc) return alert('Selecciona un cliente primero.');
    if (!valor || valor <= 0) return alert('Ingresa un valor válido.');
    if (descuento > valor) return alert('El descuento no puede ser mayor al valor del cobro.');

    const cliente = listaClientesCobros.find(c => textoSeguro(c.documento) === doc);
    if (!cliente) return alert('No se encontró el cliente seleccionado.');

    const fechaHoy = new Date().toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
    const montoFinal = Math.max(0, valor - descuento);
    const fechaLimitePago = tipo === 'MENSUALIDAD'
        ? obtenerFechaLocalISO(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + 12))
        : '';

    let conceptoTexto = detalle ? `${tipo} (${detalle})` : tipo;
    if (descuento > 0) {
        conceptoTexto += motivoDescuento
            ? ` | Desc: -${formatoPesos(descuento)} (${motivoDescuento})`
            : ` | Desc: -${formatoPesos(descuento)}`;
    }

    try {
        await enviarApi('pagos', {
            data: [{
                id_factura: `${doc}-${Date.now()}`,
                codigo_usuario: textoSeguro(cliente.codigo_usuario),
                documento: doc,
                nombre: textoSeguro(cliente.nombre),
                mes: fechaHoy,
                concepto: conceptoTexto,
                monto: montoFinal,
                abonado: 0,
                saldo: montoFinal,
                estado: montoFinal === 0 ? 'PAGADO' : 'PENDIENTE',
                descuento,
                motivo_descuento: motivoDescuento,
                fecha_limite_pago: fechaLimitePago
            }]
        });

        document.getElementById('cobroDetalleExtra').value = '';
        if (document.getElementById('cobroDescuento')) document.getElementById('cobroDescuento').value = '';
        if (document.getElementById('cobroMotivoDescuento')) document.getElementById('cobroMotivoDescuento').value = '';
        alert('Cobro registrado al cliente.');
        cargarDatosCobros();
    } catch (error) {
        console.error(error);
        alert('Error al registrar el cobro: ' + error.message);
    }
}

function renderizarTablaPagos() {
    actualizarBarrasCubiculos();

    const tbody = document.getElementById('tablaAdminPagos');
    const filtro = (document.getElementById('buscarPagoInput')?.value || '').toLowerCase().trim();
    const bloqueadoHoy = typeof estaBloqueadoPorCierreEmpleado === 'function' && estaBloqueadoPorCierreEmpleado();
    const esDuenoActivo = typeof esRolDueno === 'function' ? esRolDueno() : true;

    const pagosFiltrados = [...listaPagosCobros].reverse().filter(p => {
        const estado = obtenerEstadoEspanol(p);
        const saldo = calcularSaldoFactura(p);
        if (estado === 'PAGADO' || saldo <= 0) return false;

        const docPago = textoSeguro(p.documento);
        const conceptoStr = textoSeguro(p.concepto);
        const mesesMoraCliente = contarMesesMensualidadPendientes(docPago);

        if (filtroCubiculoActual === 'MENSUALIDAD' && !esConceptoMensualidad(conceptoStr)) {
            return false;
        }
        if (filtroCubiculoActual === 'MATRICULA' && !esConceptoMatricula(conceptoStr)) {
            return false;
        }
        if (filtroCubiculoActual === 'CORTES' && mesesMoraCliente < 2) {
            return false;
        }

        if (!filtro) return true;
        return (
            textoSeguro(p.codigo_usuario).toLowerCase().includes(filtro) ||
            textoSeguro(p.nombre).toLowerCase().includes(filtro) ||
            docPago.toLowerCase().includes(filtro) ||
            textoSeguro(p.mes).toLowerCase().includes(filtro) ||
            conceptoStr.toLowerCase().includes(filtro)
        );
    });

    const listaFinalPagos = filtroCubiculoActual === 'CORTES'
        ? pagosFiltrados.filter((item, idx, arr) => {
            const docActual = textoSeguro(item.documento);
            return arr.findIndex(x => textoSeguro(x.documento) === docActual) === idx;
        })
        : pagosFiltrados;

    const totalDeudaMostrada = listaFinalPagos.reduce((acc, p) => acc + calcularSaldoFactura(p), 0);
    const boxResumenDeuda = document.getElementById('resumenDeudaFiltro');
    if (boxResumenDeuda) {
        const etiquetaCubiculo = filtroCubiculoActual === 'TODOS'
            ? 'Todos'
            : (filtroCubiculoActual === 'MENSUALIDAD'
                ? 'Mensualidades'
                : (filtroCubiculoActual === 'MATRICULA' ? 'Matrículas' : 'Cortes (2+ meses vencidos)'));
        boxResumenDeuda.innerHTML = filtro
            ? `<span>📌 <strong>Total Deuda [${etiquetaCubiculo}] ("${filtro}"):</strong></span><strong style="font-size: 1.05rem;">${formatoPesos(totalDeudaMostrada)}</strong>`
            : `<span>📌 <strong>Total Por Cobrar [${etiquetaCubiculo}]:</strong></span><strong style="font-size: 1.05rem;">${formatoPesos(totalDeudaMostrada)}</strong>`;
    }

    if (listaFinalPagos.length === 0) {
        const msgVacio = filtroCubiculoActual === 'CORTES'
            ? 'No hay clientes con 2 o más meses de mensualidad vencidos.'
            : 'No se encontraron cobros pendientes con ese criterio.';
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:#64748b;">${msgVacio}</td></tr>`;
        return;
    }

    tbody.innerHTML = listaFinalPagos.map(p => {
        const estado = obtenerEstadoEspanol(p);
        const docPago = textoSeguro(p.documento);
        const idFactura = textoSeguro(p.id_factura);
        const clienteInfo = buscarClientePorPago(p);
        const codCasa = textoSeguro(p.codigo_usuario) || (clienteInfo ? textoSeguro(clienteInfo.codigo_usuario) : '') || '-';
        const telSoloDigitos = clienteInfo ? textoSeguro(clienteInfo.telefono).replace(/\D/g, '') : '';
        const telefono = telSoloDigitos ? `57${telSoloDigitos}` : '';

        const total = parseFloat(p.monto) || 0;
        const abonado = estado === 'PAGADO' ? total : (parseFloat(p.abonado) || 0);
        const saldo = calcularSaldoFactura(p);
        const deudaAcumuladaCliente = calcularDeudaTotalCliente(docPago);
        const mesesMora = contarMesesMensualidadPendientes(docPago);
        const debeCortar = mesesMora >= 2;

        let badgeClass = 'badge-pendiente';
        if (estado === 'PAGADO') badgeClass = 'badge-pagado';
        else if (estado === 'ABONADO') badgeClass = 'badge-warning';

        const avisoCorteWp = debeCortar
            ? ` ⚠️ Tienes ${mesesMora} mensualidades vencidas y tu servicio aplica para corte en De Todo TV.`
            : '';
        const mensajeWp = encodeURIComponent(`Hola ${textoSeguro(p.nombre)} (Cód. ${codCasa}), te recordamos tu saldo en ${textoSeguro(p.concepto) || 'Mensualidad'} (${textoSeguro(p.mes)}): ${formatoPesos(saldo)}. Tu deuda total acumulada es de ${formatoPesos(deudaAcumuladaCliente)}.${avisoCorteWp} ¡Muchas gracias!`);
        const linkWp = telefono ? `https://wa.me/${telefono}?text=${mensajeWp}` : `https://wa.me/?text=${mensajeWp}`;

        let accionesPagoHtml = '';
        if (!bloqueadoHoy) {
            if (estado !== 'PAGADO') {
                accionesPagoHtml += `<button class="btn-warning" onclick="registrarAbono('${idFactura}')">💵 Abonar</button>`;
                accionesPagoHtml += `<button class="btn-primary" onclick="alternarEstadoPago('${idFactura}', '${estado}', ${total})">Pago Completo</button>`;
            } else if (esDuenoActivo) {
                accionesPagoHtml += `<button class="btn-primary" onclick="alternarEstadoPago('${idFactura}', '${estado}', ${total})">Marcar Pendiente</button>`;
            }
        }

        return `
        <tr>
            <td><strong>${codCasa}</strong></td>
            <td>
                ${textoSeguro(p.nombre)}<br>
                <span style="font-size:0.75rem; color:#64748b;">CC: ${docPago}</span><br>
                <span style="font-size:0.74rem; color:#b91c1c; font-weight:600;">Deuda Total: ${formatoPesos(deudaAcumuladaCliente)}</span>
                ${debeCortar ? `<br><span class="badge badge-suspendido" style="margin-top:4px; display:inline-block;">✂️ CORTE (${mesesMora} meses)</span>` : ''}
            </td>
            <td><strong>${textoSeguro(p.concepto) || 'MENSUALIDAD'}</strong><br><span style="font-size:0.8rem; color:#475569;">${textoSeguro(p.mes)}</span></td>
            <td>${formatoPesos(total)}</td>
            <td style="color:#16a34a; font-weight:600;">${formatoPesos(abonado)}</td>
            <td style="color:#dc2626; font-weight:600;">${formatoPesos(saldo)}</td>
            <td><span class="badge ${badgeClass}">${estado}</span></td>
            <td class="acciones-btns">
                ${estado !== 'PAGADO' ? `<a href="${linkWp}" target="_blank" class="btn-success" style="padding: 8px 10px; text-decoration:none; display:inline-block; font-size:0.75rem;">💬 Wp</a>` : ''}
                ${accionesPagoHtml}
                <button class="btn-secondary" onclick="imprimirTiquetePorId('${idFactura}')">🖨️ Tiquete</button>
            </td>
        </tr>
        `;
    }).join('');
}

async function sincronizarPagosSilencioso() {
    try {
        const resPag = await fetch(`${API_URL}?sheet=pagos`);
        const dataPag = await resPag.json();
        if (Array.isArray(dataPag)) {
            listaPagosCobros = dataPag;
            renderizarTablaPagos();
        }
    } catch (error) {
        console.warn('Sincronización en segundo plano pendiente:', error);
    }
}

async function registrarAbono(idFactura) {
    if (typeof estaBloqueadoPorCierreEmpleado === 'function' && estaBloqueadoPorCierreEmpleado()) {
        return alert('🔒 El cierre diario ya se realizó. No puedes registrar abonos hasta mañana.');
    }

    const idx = listaPagosCobros.findIndex(item => textoSeguro(item.id_factura) === textoSeguro(idFactura));
    if (idx === -1) return;

    const pagoOriginal = Object.assign({}, listaPagosCobros[idx]);
    const total = parseFloat(pagoOriginal.monto) || 0;
    const abonadoActual = parseFloat(pagoOriginal.abonado) || 0;
    const saldoActual = calcularSaldoFactura(pagoOriginal);

    const entrada = prompt(`Cliente: ${textoSeguro(pagoOriginal.nombre)}\nTotal factura: ${formatoPesos(total)}\nAbonado hasta ahora: ${formatoPesos(abonadoActual)}\nSaldo pendiente: ${formatoPesos(saldoActual)}\n\n¿Cuánto dinero va a abonar hoy? (Escribe solo números, ej: 10000)`);
    if (entrada === null) return;

    const nuevoAbono = limpiarPesos(entrada);
    if (nuevoAbono <= 0) return alert('Monto inválido.');

    const totalAbonado = abonadoActual + nuevoAbono;
    const nuevoSaldo = Math.max(0, total - totalAbonado);
    const nuevoEstado = nuevoSaldo === 0 ? 'PAGADO' : 'ABONADO';
    const updates = { abonado: totalAbonado, saldo: nuevoSaldo, estado: nuevoEstado };

    listaPagosCobros[idx] = Object.assign({}, pagoOriginal, updates);
    renderizarTablaPagos();

    registrarMovimientoDia({
        tipo: esConceptoMensualidad(pagoOriginal.concepto) ? 'MENSUALIDAD' : 'OTROS',
        monto: nuevoAbono,
        concepto: textoSeguro(pagoOriginal.concepto) || 'MENSUALIDAD',
        referencia: textoSeguro(idFactura)
    });

    alert(nuevoSaldo === 0 ? '¡Con este abono quedó PAGADO COMPLETO!' : `Abono registrado. Saldo pendiente: ${formatoPesos(nuevoSaldo)}`);

    try {
        await enviarApi('pagos', {
            _method: 'PATCH',
            where: { id_factura: textoSeguro(idFactura) },
            updates
        });
        sincronizarPagosSilencioso();
    } catch (error) {
        console.error(error);
        listaPagosCobros[idx] = pagoOriginal;
        renderizarTablaPagos();
        alert('No se pudo guardar el abono en la hoja: ' + error.message);
    }
}

async function alternarEstadoPago(idFactura, estadoActual, total) {
    if (typeof estaBloqueadoPorCierreEmpleado === 'function' && estaBloqueadoPorCierreEmpleado()) {
        return alert('🔒 El cierre diario ya se realizó. No puedes modificar pagos hasta mañana.');
    }

    const marcarPagado = estadoActual !== 'PAGADO';
    if (!marcarPagado && typeof esRolDueno === 'function' && !esRolDueno()) {
        return alert('Solo el dueño (Administrador) puede revertir un pago a pendiente.');
    }

    const idx = listaPagosCobros.findIndex(item => textoSeguro(item.id_factura) === textoSeguro(idFactura));
    const pagoOriginal = idx !== -1 ? Object.assign({}, listaPagosCobros[idx]) : null;
    const montoTotal = parseFloat(total) || (pagoOriginal ? parseFloat(pagoOriginal.monto) || 0 : 0);
    const saldoPendiente = pagoOriginal ? calcularSaldoFactura(pagoOriginal) : montoTotal;

    const datosActualizar = marcarPagado
        ? { estado: 'PAGADO', abonado: montoTotal, saldo: 0 }
        : { estado: 'PENDIENTE', abonado: 0, saldo: montoTotal };

    if (idx !== -1) {
        listaPagosCobros[idx] = Object.assign({}, pagoOriginal, datosActualizar);
        renderizarTablaPagos();
    }

    if (marcarPagado && saldoPendiente > 0) {
        registrarMovimientoDia({
            tipo: esConceptoMensualidad(pagoOriginal?.concepto) ? 'MENSUALIDAD' : 'OTROS',
            monto: saldoPendiente,
            concepto: textoSeguro(pagoOriginal?.concepto) || 'MENSUALIDAD',
            referencia: textoSeguro(idFactura)
        });
    }

    try {
        await enviarApi('pagos', {
            _method: 'PATCH',
            where: { id_factura: textoSeguro(idFactura) },
            updates: datosActualizar
        });
        sincronizarPagosSilencioso();
    } catch (error) {
        console.error(error);
        if (idx !== -1 && pagoOriginal) {
            listaPagosCobros[idx] = pagoOriginal;
            renderizarTablaPagos();
        }
        alert('Error al actualizar el estado del pago: ' + error.message);
    }
}

function obtenerDesgloseClienteTiquete(docPago, facturaActual) {
    const idActual = textoSeguro(facturaActual.id_factura);
    const periodoActual = normalizarClavePeriodo(facturaActual.mes);

    const pendientes = listaPagosCobros.filter(item => {
        return textoSeguro(item.documento) === docPago && calcularSaldoFactura(item) > 0;
    });

    let mesesVencidos = 0;
    let saldoAnterior = 0;
    let otrosConceptos = 0;
    let deudaTotalSinDuplicados = calcularSaldoFactura(facturaActual);
    const periodosContados = new Set();

    if (esConceptoMensualidad(facturaActual.concepto) && periodoActual) {
        periodosContados.add(periodoActual);
    }

    pendientes.forEach(item => {
        const idItem = textoSeguro(item.id_factura);
        if (idItem === idActual) return;

        const saldoItem = calcularSaldoFactura(item);

        if (esConceptoMensualidad(item.concepto)) {
            const clavePeriodo = normalizarClavePeriodo(item.mes) || idItem;
            if (periodosContados.has(clavePeriodo)) return;
            periodosContados.add(clavePeriodo);

            deudaTotalSinDuplicados += saldoItem;
            if (estaFacturaVencida(item)) {
                mesesVencidos += 1;
                saldoAnterior += saldoItem;
            }
        } else {
            otrosConceptos += saldoItem;
            deudaTotalSinDuplicados += saldoItem;
        }
    });

    return {
        mesesVencidos,
        saldoAnterior,
        otrosConceptos,
        deudaTotalGeneral: deudaTotalSinDuplicados,
        descFactura: parseFloat(facturaActual.descuento) || 0,
        motivoDesc: textoSeguro(facturaActual.motivo_descuento)
    };
}

function construirHtmlTiquete(pago, esUltimoEnLote = true) {
    const empresaNombre = typeof EMPRESA_CONFIG !== 'undefined'
        ? EMPRESA_CONFIG.nombre
        : 'Asociación Comunitaria Antena Parabólica De Todo TV';
    const empresaNit = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.nit : '900679957-2';
    const empresaTel = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.telefono : '3203460567';

    const docPago = textoSeguro(pago.documento);
    const clienteInfo = buscarClientePorPago(pago);
    const codCasa = textoSeguro(pago.codigo_usuario) || (clienteInfo ? textoSeguro(clienteInfo.codigo_usuario) : '') || '-';
    const nombreCliente = textoSeguro(pago.nombre) || (clienteInfo ? textoSeguro(clienteInfo.nombre) : '') || '-';
    const direccionCliente = clienteInfo
        ? (textoSeguro(clienteInfo.direccion || clienteInfo.DIRECCION) || '-')
        : (textoSeguro(pago.direccion || pago.DIRECCION) || '-');
    const telefonoCliente = clienteInfo ? textoSeguro(clienteInfo.telefono).replace(/\|/g, '') : '';
    const tarifaBase = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.tarifaBaseMensual : 23000;
    const tarifaCliente = clienteInfo ? (parseFloat(clienteInfo.tarifa) || tarifaBase) : tarifaBase;

    const estaSuspendido = clienteInfo && String(clienteInfo.servicio || '').toUpperCase() === 'SUSPENDIDO';
    const estadoServicioTexto = estaSuspendido ? 'SUSPENDIDO' : 'ACTIVO';
    const estadoServicioColor = estaSuspendido
        ? 'background:#fee2e2; color:#991b1b; border:1px solid #fca5a5;'
        : 'background:#dcfce7; color:#166534; border:1px solid #86efac;';

    const facturasCliente = listaPagosCobros.filter(p => {
        if (docPago && textoSeguro(p.documento) === docPago) return true;
        if (codCasa !== '-' && textoSeguro(p.codigo_usuario) === codCasa) return true;
        return textoSeguro(p.nombre) === nombreCliente;
    });
    const listaParaDesglose = facturasCliente.length > 0 ? facturasCliente : [pago];
    const deudaTotalCliente = listaParaDesglose.reduce((acc, f) => acc + calcularSaldoFactura(f), 0);

    const desglose = obtenerDesgloseClienteTiquete(docPago, pago);
    const fechaLimitePago = obtenerFechaLimitePagoTiquete(pago);
    const mostrarPlazo = esConceptoMensualidad(pago.concepto) || desglose.mesesVencidos > 0 || obtenerEstadoEspanol(pago) !== 'PAGADO';

    const fechaConsulta = new Date().toLocaleString('es-CO', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });

    const detalleConceptosHtml = listaParaDesglose.map(f => {
        const estado = obtenerEstadoEspanol(f);
        const total = parseFloat(f.monto) || 0;
        const abonado = estado === 'PAGADO' ? total : (parseFloat(f.abonado) || 0);
        const saldo = calcularSaldoFactura(f);
        const mesLimpio = textoSeguro(f.mes);
        const conceptoLimpio = textoSeguro(f.concepto) || 'MENSUALIDAD';

        let badgeStyle = 'background:#fee2e2; color:#991b1b;';
        if (estado === 'PAGADO') badgeStyle = 'background:#dcfce7; color:#166534;';
        else if (estado === 'ABONADO') badgeStyle = 'background:#fef3c7; color:#92400e;';

        return `
            <div style="padding:7px 0; border-bottom:1px solid #e2e8f0; font-size:11.5px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                    <div>
                        <strong style="color:#0f172a;">${conceptoLimpio}</strong>
                        ${mesLimpio ? `<span style="color:#64748b;"> — ${mesLimpio}</span>` : ''}
                    </div>
                    <span style="font-size:10px; font-weight:700; padding:2px 7px; border-radius:999px; ${badgeStyle}">
                        ${estado}
                    </span>
                </div>
                <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; margin-top:4px; color:#475569; font-size:11px;">
                    <span>Valor: <strong>${formatoPesos(total)}</strong></span>
                    <span style="color:#15803d;">Abonado: <strong>${formatoPesos(abonado)}</strong></span>
                    <span style="color:#b91c1c;">Saldo: <strong>${formatoPesos(saldo)}</strong></span>
                </div>
            </div>
        `;
    }).join('');

    const avisoCorteHtml = desglose.mesesVencidos >= 2
        ? `<div style="margin-top:8px; background:#fef2f2; border:1px solid #fca5a5; color:#991b1b; font-size:10.5px; font-weight:700; padding:6px 8px; border-radius:6px; text-align:center;">
            ⚠️ AVISO DE CORTE: Acumula ${desglose.mesesVencidos} meses vencidos (2 o más meses de mora).
           </div>`
        : '';

    const saltoPagina = esUltimoEnLote ? '' : 'page-break-after: always;';

    return `
        <div style="font-family: 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; width: 300px; padding: 16px 14px; color: #0f172a; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; line-height: 1.38; margin: 0 auto 14px auto; ${saltoPagina}">
            <div style="text-align:center; padding-bottom:10px; border-bottom:2px solid #0f172a;">
                <img src="img/logo.png" alt="Logo" style="max-width: 72px; max-height: 72px; width: auto; height: auto; object-fit: contain; display: block; margin: 0 auto 6px auto;">
                <div style="font-size:13px; font-weight:800; letter-spacing:0.3px; text-transform:uppercase;">${empresaNombre}</div>
                <div style="font-size:11px; color:#334155; margin-top:3px; font-weight:600;">NIT: ${empresaNit} · Tel: ${empresaTel}</div>
                <div style="font-size:11px; color:#0f172a; font-weight:700; margin-top:4px;">Tiquete / Estado de Cuenta del Suscriptor</div>
            </div>

            <div style="margin-top:10px; font-size:11.5px; background:#f8fafc; padding:8px 10px; border-radius:6px; border:1px solid #e2e8f0;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                    <span style="color:#64748b; font-size:10.5px;">Consultado: ${fechaConsulta}</span>
                    <span style="font-size:10px; font-weight:700; padding:2px 7px; border-radius:999px; ${estadoServicioColor}">${estadoServicioTexto}</span>
                </div>
                <div style="margin-bottom:2px;"><strong>Código Casa:</strong> ${codCasa}</div>
                <div style="margin-bottom:2px;"><strong>Suscriptor:</strong> ${nombreCliente}</div>
                <div style="margin-bottom:2px;"><strong>Dirección:</strong> ${direccionCliente}</div>
                ${telefonoCliente ? `<div style="margin-bottom:2px;"><strong>Teléfono:</strong> ${telefonoCliente}</div>` : ''}
                <div><strong>Tarifa mensual:</strong> ${formatoPesos(tarifaCliente)}</div>
            </div>

            <div style="margin-top:12px;">
                <div style="font-size:11px; font-weight:800; text-transform:uppercase; color:#334155; border-bottom:1px solid #0f172a; padding-bottom:4px;">Detalle de Cobros</div>
                ${detalleConceptosHtml}
            </div>

            ${avisoCorteHtml}

            <div style="margin-top:12px; background:#f8fafc; border:1.5px solid #0f172a; border-radius:6px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:12px; font-weight:800; color:#0f172a;">TOTAL A PAGAR:</span>
                <span style="font-size:15px; font-weight:800; color:#0f172a;">${formatoPesos(deudaTotalCliente)}</span>
            </div>

            ${mostrarPlazo ? `
            <div style="margin-top:10px; font-size:10.5px; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:6px; padding:7px 9px; color:#334155;">
                <strong>Plazo de pago (12 días):</strong> Hasta <strong>${fechaLimitePago}</strong> · Presente este recibo al cancelar.
            </div>` : ''}

            <div style="margin-top:10px; text-align:center; font-size:10px; color:#64748b;">
                Las mensualidades se generan los 30 de cada mes (el día 1 inicia el conteo hasta el día 30).
            </div>
        </div>
    `;
}

function imprimirTiquetePorId(idFactura) {
    const pago = listaPagosCobros.find(p => textoSeguro(p.id_factura) === textoSeguro(idFactura));
    if (!pago) return alert('No se encontró la factura seleccionada.');

    const area = document.getElementById('area-tiquete');
    if (!area) return alert('No se encontró el contenedor #area-tiquete en la página.');

    area.innerHTML = construirHtmlTiquete(pago, true);
    area.style.display = 'block';
    window.print();
    area.style.display = 'none';
}

cargarDatosCobros();