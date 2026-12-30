let listaClientes = [];
let listaPagos = [];
let datosCargados = false;
let cargandoDatos = false;

function textoLimpio(valor) {
    if (valor === null || valor === undefined) return '';
    return String(valor).trim();
}

function formatearPesosSeguro(valor) {
    const numero = Number(valor) || 0;
    if (typeof formatearPesos === 'function') {
        return formatearPesos(numero);
    }
    return new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        maximumFractionDigits: 0
    }).format(numero);
}

function formatearMesTexto(valorMes) {
    const texto = textoLimpio(valorMes);
    if (!texto) return '';

    const matchIso = texto.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
    if (matchIso) {
        const anio = Number(matchIso[1]);
        const mesNum = Number(matchIso[2]);
        const dia = Number(matchIso[3]);

        const fechaUTC = new Date(Date.UTC(anio, mesNum - 1, dia, 12, 0, 0));
        if (!isNaN(fechaUTC.getTime())) {
            const nombreMes = fechaUTC.toLocaleDateString('es-CO', {
                month: 'long',
                timeZone: 'UTC'
            });
            return dia === 1 ? `${nombreMes} de ${anio}` : `${dia} de ${nombreMes} de ${anio}`;
        }
    }

    return texto;
}

function obtenerEstadoEspanol(pago) {
    const total = parseFloat(pago.monto ?? pago.MONTO ?? pago.valor ?? pago.total ?? 0) || 0;
    const abonado = parseFloat(pago.abonado ?? pago.ABONADO ?? 0) || 0;
    const raw = String(pago.estado ?? pago.ESTADO ?? '').trim().toUpperCase();

    if (raw === 'PAGADO' || raw === 'CANCELADO') return 'PAGADO';
    if (total > 0 && (abonado >= total || (pago.saldo !== undefined && pago.saldo !== '' && Number(pago.saldo) === 0))) {
        return 'PAGADO';
    }
    if (raw === 'ABONO' || raw === 'ABONADO' || (abonado > 0 && abonado < total)) return 'ABONADO';
    return 'PENDIENTE';
}

function calcularSaldoFactura(pago) {
    const estado = obtenerEstadoEspanol(pago);
    if (estado === 'PAGADO') return 0;
    const total = parseFloat(pago.monto ?? pago.MONTO ?? pago.valor ?? pago.total ?? 0) || 0;
    const abonado = parseFloat(pago.abonado ?? pago.ABONADO ?? 0) || 0;
    return Math.max(0, total - abonado);
}

async function asegurarDatosCargados() {
    if (datosCargados) return true;
    if (cargandoDatos) return false;

    cargandoDatos = true;
    const contenedor = document.getElementById('contenedorModulos');
    contenedor.innerHTML = '<p style="text-align:center; color:#475569;">Consultando información...</p>';

    try {
        const [resClientes, resPagos] = await Promise.all([
            fetch(`${API_URL}?sheet=clientes`),
            fetch(`${API_URL}?sheet=pagos`)
        ]);

        const dataClientes = await resClientes.json();
        const dataPagos = await resPagos.json();

        listaClientes = Array.isArray(dataClientes) ? dataClientes : [];
        listaPagos = Array.isArray(dataPagos) ? dataPagos : [];
        datosCargados = true;
        return true;
    } catch (error) {
        contenedor.innerHTML = '<p style="text-align:center; color:#dc2626; font-weight:600;">Error al cargar la información. Revisa tu conexión.</p>';
        return false;
    } finally {
        cargandoDatos = false;
    }
}

function buscarClienteExacto(datoIngresado) {
    const consulta = textoLimpio(datoIngresado).toLowerCase();
    if (!consulta) return null;

    return listaClientes.find(cliente => {
        const codCasa = textoLimpio(cliente.codigo_usuario ?? cliente.CODIGO_USUARIO ?? '').toLowerCase();
        const documento = textoLimpio(cliente.documento ?? cliente.DOCUMENTO ?? '').toLowerCase();
        return (codCasa && codCasa === consulta) || (documento && documento === consulta);
    }) || null;
}

function renderizarTiqueteCliente(cliente, datoConsultado) {
    const contenedor = document.getElementById('contenedorModulos');
    const btnLimpiar = document.getElementById('btnLimpiarConsulta');
    if (btnLimpiar) btnLimpiar.classList.remove('hidden');

    if (!cliente) {
        contenedor.innerHTML = `
            <div style="background:#fef2f2; border:1px solid #fecaca; color:#991b1b; padding:14px 16px; border-radius:10px; text-align:center; font-size:0.9rem;">
                No se encontró ningún suscriptor con el código de casa o cédula <strong>"${textoLimpio(datoConsultado)}"</strong>. Verifica que esté escrito exactamente igual.
            </div>
        `;
        return;
    }

    const empresaNombre = typeof EMPRESA_CONFIG !== 'undefined'
        ? EMPRESA_CONFIG.nombre
        : 'Asociación Comunitaria Antena Parabólica De Todo TV';
    const empresaNit = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.nit : '900679957-2';
    const empresaTel = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.telefono : '3203460567';

    const docCliente = textoLimpio(cliente.documento ?? cliente.DOCUMENTO);
    const codCasa = textoLimpio(cliente.codigo_usuario ?? cliente.CODIGO_USUARIO) || '-';
    const nombreCliente = textoLimpio(cliente.nombre ?? cliente.NOMBRE) || '-';
    const direccionCliente = textoLimpio(cliente.direccion ?? cliente.DIRECCION) || '-';
    const tarifaBase = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.tarifaBaseMensual : 23000;
    const tarifaCliente = parseFloat(cliente.tarifa ?? cliente.TARIFA) || tarifaBase;

    const docClienteNorm = docCliente.toLowerCase();
    const codCasaNorm = codCasa !== '-' ? codCasa.toLowerCase() : '';

    const pagosSeguros = Array.isArray(listaPagos) ? listaPagos : [];
    const facturasCliente = pagosSeguros.filter(p => {
        const docPago = textoLimpio(p.documento ?? p.DOCUMENTO ?? p.cedula ?? p.CEDULA).toLowerCase();
        const codPago = textoLimpio(
            p.codigo_usuario ?? p.CODIGO_USUARIO ?? p.codigo_casa ?? p.CODIGO_CASA ?? p.codigo ?? p.CODIGO
        ).toLowerCase();

        return (docClienteNorm && docPago === docClienteNorm) ||
               (codCasaNorm && codPago === codCasaNorm) ||
               (codCasaNorm && docPago === codCasaNorm);
    });

    const deudaTotalCliente = facturasCliente.reduce((acc, f) => acc + calcularSaldoFactura(f), 0);

    const estaSuspendido = String(cliente.servicio ?? cliente.SERVICIO ?? '').toUpperCase() === 'SUSPENDIDO';
    const estadoServicioTexto = estaSuspendido ? 'SUSPENDIDO' : 'ACTIVO';
    const estadoServicioColor = estaSuspendido
        ? 'background:#fee2e2; color:#991b1b; border:1px solid #fca5a5;'
        : 'background:#dcfce7; color:#166534; border:1px solid #86efac;';

    const fechaConsulta = new Date().toLocaleString('es-CO', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });

    const detalleConceptosHtml = facturasCliente.length > 0
        ? facturasCliente.map(f => {
            const estado = obtenerEstadoEspanol(f);
            const total = parseFloat(f.monto ?? f.MONTO ?? f.valor ?? f.total ?? 0) || 0;
            const abonado = estado === 'PAGADO' ? total : (parseFloat(f.abonado ?? f.ABONADO ?? 0) || 0);
            const saldo = calcularSaldoFactura(f);
            const mesLimpio = formatearMesTexto(f.mes ?? f.MES);
            const conceptoLimpio = textoLimpio(f.concepto ?? f.CONCEPTO) || 'MENSUALIDAD';

            let badgeStyle = 'background:#fee2e2; color:#991b1b;';
            if (estado === 'PAGADO') badgeStyle = 'background:#dcfce7; color:#166534;';
            else if (estado === 'ABONADO') badgeStyle = 'background:#fef3c7; color:#92400e;';

            return `
                <div style="padding:8px 0; border-bottom:1px solid #e2e8f0; font-size:0.84rem;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                        <div>
                            <strong style="color:#0f172a;">${conceptoLimpio}</strong>
                            ${mesLimpio ? `<span style="color:#64748b;"> — ${mesLimpio}</span>` : ''}
                        </div>
                        <span style="font-size:0.7rem; font-weight:700; padding:2px 8px; border-radius:999px; ${badgeStyle}">
                            ${estado}
                        </span>
                    </div>
                    <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; margin-top:4px; color:#475569; font-size:0.78rem;">
                        <span>Valor: <strong>${formatearPesosSeguro(total)}</strong></span>
                        <span style="color:#15803d;">Abonado: <strong>${formatearPesosSeguro(abonado)}</strong></span>
                        <span style="color:#b91c1c;">Saldo: <strong>${formatearPesosSeguro(saldo)}</strong></span>
                    </div>
                </div>
            `;
        }).join('')
        : '<p style="font-size:0.84rem; color:#64748b; margin:8px 0; text-align:center;">No hay cobros registrados para este suscriptor.</p>';

    contenedor.innerHTML = `
        <div id="tiquete-cliente-publico" style="
            background:#ffffff;
            border:1px solid #cbd5e1;
            border-radius:12px;
            padding:20px 18px;
            color:#0f172a;
            box-shadow:0 4px 14px rgba(15, 23, 42, 0.06);
        ">
            <div style="text-align:center; padding-bottom:12px; border-bottom:2px solid #0f172a;">
                <img src="./img/logo.png" alt="Logo Asociación" style="max-width:68px; max-height:68px; object-fit:contain; display:block; margin:0 auto 6px auto;">
                <div style="font-size:0.92rem; font-weight:800; text-transform:uppercase;">${empresaNombre}</div>
                <div style="font-size:0.78rem; color:#334155; font-weight:600; margin-top:2px;">NIT: ${empresaNit} · Tel: ${empresaTel}</div>
                <div style="font-size:0.76rem; color:#64748b; margin-top:2px;">Tiquete / Estado de Cuenta del Suscriptor</div>
            </div>

            <div style="margin-top:12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px; font-size:0.84rem;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                    <span style="color:#64748b; font-size:0.78rem;">Consultado: ${fechaConsulta}</span>
                    <span style="font-size:0.72rem; font-weight:700; padding:2px 8px; border-radius:999px; ${estadoServicioColor}">
                        ${estadoServicioTexto}
                    </span>
                </div>
                <div style="margin-bottom:3px;"><strong>Código Casa:</strong> ${codCasa}</div>
                <div style="margin-bottom:3px;"><strong>Suscriptor:</strong> ${nombreCliente}</div>
                <div style="margin-bottom:3px;"><strong>Dirección:</strong> ${direccionCliente}</div>
                <div><strong>Tarifa mensual:</strong> ${formatearPesosSeguro(tarifaCliente)}</div>
            </div>

            <div style="margin-top:14px;">
                <div style="font-size:0.82rem; font-weight:700; text-transform:uppercase; color:#334155; margin-bottom:4px;">
                    Detalle de Cobros
                </div>
                <div style="max-height:240px; overflow-y:auto;">
                    ${detalleConceptosHtml}
                </div>
            </div>

            <div style="
                margin-top:14px;
                background:${deudaTotalCliente > 0 ? '#fef2f2' : '#f0fdf4'};
                border:1.5px solid ${deudaTotalCliente > 0 ? '#fca5a5' : '#86efac'};
                color:${deudaTotalCliente > 0 ? '#991b1b' : '#166534'};
                border-radius:8px;
                padding:10px 12px;
                display:flex;
                justify-content:space-between;
                align-items:center;
            ">
                <span style="font-size:0.88rem; font-weight:800;">TOTAL A PAGAR:</span>
                <span style="font-size:1.1rem; font-weight:800;">${formatearPesosSeguro(deudaTotalCliente)}</span>
            </div>

            <div style="margin-top:12px; text-align:center; font-size:0.78rem; color:#64748b;">
                Las mensualidades se generan los 30 de cada mes (el día 1 inicia el conteo hasta el día 30).
            </div>
        </div>
    `;
}

async function consultarEstadoCuenta(event) {
    if (event) event.preventDefault();
    const input = document.getElementById('codigoOCedula');
    const valor = textoLimpio(input ? input.value : '');

    if (!valor) return;

    const ok = await asegurarDatosCargados();
    if (!ok) return;

    const cliente = buscarClienteExacto(valor);
    renderizarTiqueteCliente(cliente, valor);
}

function limpiarConsulta() {
    const input = document.getElementById('codigoOCedula');
    const contenedor = document.getElementById('contenedorModulos');
    const btnLimpiar = document.getElementById('btnLimpiarConsulta');

    if (input) {
        input.value = '';
        input.focus();
    }
    if (contenedor) contenedor.innerHTML = '';
    if (btnLimpiar) btnLimpiar.classList.add('hidden');
}
