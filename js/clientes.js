let listaClientesDir = [];
let listaPagosDir = [];
let modoEdicionCliente = false;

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

function calcularSaldoFactura(pago) {
    const total = parseFloat(pago.monto) || 0;
    const abonado = parseFloat(pago.abonado) || 0;
    const raw = String(pago.estado || pago.ESTADO || '').trim().toUpperCase();
    if (raw === 'PAGADO' || raw === 'CANCELADO' || (total > 0 && abonado >= total)) return 0;
    return Math.max(0, total - abonado);
}

function calcularDeudaTotalCliente(documento) {
    const docLimpio = textoSeguro(documento);
    return listaPagosDir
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

function obtenerFechaLimitePago(pago) {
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
    const limiteISO = obtenerFechaLimitePago(pago);
    return hoyISO > limiteISO;
}

function obtenerDiasPendientesCliente(documento) {
    const docLimpio = textoSeguro(documento);
    let diasTotales = 0;

    listaPagosDir.forEach(item => {
        if (textoSeguro(item.documento) !== docLimpio || calcularSaldoFactura(item) <= 0) return;
        const concepto = textoSeguro(item.concepto);
        if (!esCobroProporcionalDias(concepto)) return;

        const match = concepto.match(/(\d+)\s*d[ií]as/i);
        diasTotales += match ? Number(match[1]) : 1;
    });

    return diasTotales;
}

function contarMesesMensualidadCliente(documento) {
    const docLimpio = textoSeguro(documento);
    const periodosVencidos = new Set();

    listaPagosDir.forEach(item => {
        if (textoSeguro(item.documento) !== docLimpio) return;
        if (!esConceptoMensualidad(item.concepto)) return;
        if (!estaFacturaVencida(item)) return;

        const clavePeriodo = normalizarClavePeriodo(item.mes) || textoSeguro(item.id_factura);
        periodosVencidos.add(clavePeriodo);
    });

    return periodosVencidos.size;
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

function aplicarBloqueoInterfazClientes() {
    const seccion = document.getElementById('seccionClientes') || document.body;
    if (typeof mostrarBannerEstadoJornada === 'function') {
        mostrarBannerEstadoJornada(seccion);
    }
    const bloqueado = typeof estaBloqueadoPorCierreEmpleado === 'function' && estaBloqueadoPorCierreEmpleado();
    const btnGuardar = document.getElementById('btnGuardarCliente');
    if (btnGuardar) {
        btnGuardar.disabled = bloqueado;
        if (bloqueado) {
            btnGuardar.style.opacity = '0.5';
            btnGuardar.style.cursor = 'not-allowed';
            btnGuardar.title = 'Jornada cerrada por hoy. Disponible mañana.';
        }
    }
}

async function cargarDatosClientes() {
    if (!exigirSesion()) return;
    aplicarBloqueoInterfazClientes();
    try {
        const [resCli, resPag] = await Promise.all([
            fetch(`${API_URL}?sheet=clientes`),
            fetch(`${API_URL}?sheet=pagos`)
        ]);
        const dataCli = await resCli.json();
        const dataPag = await resPag.json();
        listaClientesDir = Array.isArray(dataCli) ? dataCli : [];
        listaPagosDir = Array.isArray(dataPag) ? dataPag : [];
        renderizarTablaClientes();
    } catch (error) {
        console.error(error);
        alert('Error al cargar clientes.');
    }
}

function renderizarTablaClientes() {
    const tbody = document.getElementById('tablaAdminClientes');
    const filtro = (document.getElementById('buscarClienteInput')?.value || '').toLowerCase().trim();
    const puedeBorrar = typeof esRolDueno === 'function' ? esRolDueno() : true;
    const bloqueadoHoy = typeof estaBloqueadoPorCierreEmpleado === 'function' && estaBloqueadoPorCierreEmpleado();

    const clientesFiltrados = listaClientesDir.filter(c => {
        if (!filtro) return true;
        return (
            textoSeguro(c.codigo_usuario).toLowerCase().includes(filtro) ||
            textoSeguro(c.nombre).toLowerCase().includes(filtro) ||
            textoSeguro(c.direccion).toLowerCase().includes(filtro) ||
            textoSeguro(c.documento).toLowerCase().includes(filtro)
        );
    });

    if (clientesFiltrados.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#64748b;">No se encontraron clientes con ese criterio.</td></tr>';
        return;
    }

    tbody.innerHTML = clientesFiltrados.map(c => {
        const doc = textoSeguro(c.documento);
        const deudaTotal = calcularDeudaTotalCliente(doc);
        const servicio = textoSeguro(c.servicio) || 'ACTIVO';
        const fechaInstRaw = c.fecha_instalacion || c['fecha de instalación'] || '';
        const telMostrar = textoSeguro(c.telefono).replace(/\|/g, '') || '-';
        const mesesMora = contarMesesMensualidadCliente(doc);
        const diasPendientes = obtenerDiasPendientesCliente(doc);
        const alertaCorte = mesesMora >= 2 && servicio.toUpperCase() !== 'SUSPENDIDO';

        const detallesPendientes = [];
        if (mesesMora > 0) {
            detallesPendientes.push(`${mesesMora} ${mesesMora === 1 ? 'mes vencido' : 'meses vencidos'}`);
        }
        if (diasPendientes > 0) {
            detallesPendientes.push(`${diasPendientes} ${diasPendientes === 1 ? 'día proporcional' : 'días proporcionales'}`);
        }

        let estadoMoraHtml = '';
        if (alertaCorte) {
            estadoMoraHtml = `<br><span class="badge badge-suspendido" style="margin-top:4px; display:inline-block;">✂️ DESCONECTAR (${mesesMora} meses)</span>`;
        } else if (detallesPendientes.length > 0) {
            estadoMoraHtml = `<br><span style="font-size:0.72rem; color:#b45309;">${detallesPendientes.join(' · ')}</span>`;
        }

        const botonBorrarHtml = puedeBorrar
            ? `<button class="btn-danger" onclick="eliminarCliente('${doc}')">Borrar</button>`
            : '';

        return `
        <tr>
            <td><strong>${textoSeguro(c.codigo_usuario) || '-'}</strong></td>
            <td>
                <strong>${textoSeguro(c.nombre)}</strong><br>
                <span style="font-size:0.75rem; color:#64748b;">Tel: ${telMostrar}</span><br>
                <span style="font-size:0.74rem; color:${deudaTotal > 0 ? '#dc2626' : '#16a34a'}; font-weight:600;">Deuda: ${formatoPesos(deudaTotal)}</span>
                ${estadoMoraHtml}
            </td>
            <td>${textoSeguro(c.direccion) || '-'}</td>
            <td>${doc}</td>
            <td>${formatearFechaCorta(fechaInstRaw)}</td>
            <td>${formatoPesos(c.tarifa)}</td>
            <td><span class="badge ${servicio.toUpperCase() === 'SUSPENDIDO' ? 'badge-suspendido' : 'badge-pagado'}">${servicio}</span></td>
            <td>${textoSeguro(c.proximo_mes) || '-'}</td>
            <td class="acciones-btns">
                ${!bloqueadoHoy ? `<button class="btn-secondary" onclick="alternarServicioCliente('${doc}', '${servicio}')">${servicio.toUpperCase() === 'SUSPENDIDO' ? 'Activar' : 'Suspender'}</button>` : ''}
                ${!bloqueadoHoy ? `<button class="btn-warning" onclick="cargarClienteParaEditar('${doc}')">Editar</button>` : ''}
                ${botonBorrarHtml}
            </td>
        </tr>
        `;
    }).join('');
}

function obtenerNombreMesDesdeFecha(fechaStr) {
    const match = textoSeguro(fechaStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    const fechaObj = match
        ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
        : new Date();
    const nombre = fechaObj.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
    return nombre.charAt(0).toUpperCase() + nombre.slice(1);
}

function calcularMensualidadProporcionalDia30(fechaInstalacionStr, tarifaMensualBase) {
    const base = tarifaMensualBase || (typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.tarifaBaseMensual : 23000);
    const limpia = textoSeguro(fechaInstalacionStr);
    const match = limpia.match(/^(\d{4})-(\d{2})-(\d{2})/);

    if (!match) return { dias: 30, monto: base, descripcion: 'MENSUALIDAD' };

    const diaIngreso = Number(match[3]);
    if (diaIngreso === 1) {
        return {
            dias: 30,
            monto: base,
            descripcion: 'MENSUALIDAD'
        };
    }
    if (diaIngreso > 1 && diaIngreso < 30) {
        const diasHasta30 = 30 - diaIngreso;
        const montoProporcional = Math.round((base / 30) * diasHasta30);
        return {
            dias: diasHasta30,
            monto: montoProporcional,
            descripcion: `MENSUALIDAD (${diasHasta30} días hasta el 30)`
        };
    }

    return {
        dias: 1,
        monto: Math.round(base / 30),
        descripcion: 'MENSUALIDAD (1 día)'
    };
}

async function sincronizarClientesYPagosSilencioso() {
    try {
        const [resCli, resPag] = await Promise.all([
            fetch(`${API_URL}?sheet=clientes`),
            fetch(`${API_URL}?sheet=pagos`)
        ]);
        const dataCli = await resCli.json();
        const dataPag = await resPag.json();
        if (Array.isArray(dataCli)) listaClientesDir = dataCli;
        if (Array.isArray(dataPag)) listaPagosDir = dataPag;
        renderizarTablaClientes();
    } catch (error) {
        console.warn('Sincronización en segundo plano pendiente:', error);
    }
}

async function guardarCliente() {
    if (typeof estaBloqueadoPorCierreEmpleado === 'function' && estaBloqueadoPorCierreEmpleado()) {
        return alert('🔒 El cierre diario ya se realizó. No puedes inscribir o modificar clientes hasta mañana.');
    }

    const tarifaBase = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.tarifaBaseMensual : 23000;
    const tarifaNumerica = limpiarPesos(document.getElementById('cliTarifa').value) || tarifaBase;
    const fechaInst = document.getElementById('cliFechaInst').value || obtenerFechaLocalISO(new Date());
    const datos = {
        codigo_usuario: document.getElementById('cliCodigo').value.trim(),
        documento: document.getElementById('cliDoc').value.trim(),
        nombre: document.getElementById('cliNombre').value.trim(),
        direccion: document.getElementById('cliDireccion').value.trim(),
        telefono: document.getElementById('cliTelefono').value.trim(),
        fecha_instalacion: fechaInst,
        'fecha de instalación': fechaInst,
        tarifa: tarifaNumerica,
        servicio: document.getElementById('cliServicio').value,
        proximo_mes: document.getElementById('cliNota').value.trim()
    };

    if (!datos.codigo_usuario || !datos.documento || !datos.nombre) {
        return alert('Código de casa, documento y nombre son obligatorios.');
    }

    const clientesAnteriores = listaClientesDir.slice();
    const pagosAnteriores = listaPagosDir.slice();

    try {
        if (modoEdicionCliente) {
            const docOriginal = textoSeguro(document.getElementById('docOriginal').value);
            const idxCli = listaClientesDir.findIndex(c => textoSeguro(c.documento) === docOriginal);
            if (idxCli !== -1) {
                listaClientesDir[idxCli] = Object.assign({}, listaClientesDir[idxCli], datos);
                renderizarTablaClientes();
            }

            limpiarFormularioCliente();
            alert('Cliente actualizado.');

            await enviarApi('clientes', {
                _method: 'PATCH',
                where: { documento: docOriginal },
                updates: datos
            });
            sincronizarClientesYPagosSilencioso();
        } else {
            const mesFacturado = obtenerNombreMesDesdeFecha(fechaInst);
            const hoy = new Date();
            const fechaLimite12Dias = obtenerFechaLocalISO(
                new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 12)
            );
            const mensualidadProp = calcularMensualidadProporcionalDia30(fechaInst, tarifaNumerica);
            const facturasIniciales = [];

            if (mensualidadProp.monto > 0) {
                facturasIniciales.push({
                    id_factura: `${datos.documento}-MENS-${Date.now()}`,
                    codigo_usuario: datos.codigo_usuario,
                    documento: datos.documento,
                    nombre: datos.nombre,
                    mes: mesFacturado,
                    concepto: mensualidadProp.descripcion,
                    monto: mensualidadProp.monto,
                    abonado: 0,
                    saldo: mensualidadProp.monto,
                    estado: 'PENDIENTE',
                    fecha_limite_pago: fechaLimite12Dias
                });
            }

            if (document.getElementById('chkCobrarMatricula')?.checked) {
                const valorMatricula = 25000;
                facturasIniciales.push({
                    id_factura: `${datos.documento}-MAT-${Date.now() + 1}`,
                    codigo_usuario: datos.codigo_usuario,
                    documento: datos.documento,
                    nombre: datos.nombre,
                    mes: mesFacturado,
                    concepto: 'MATRICULA',
                    monto: valorMatricula,
                    abonado: 0,
                    saldo: valorMatricula,
                    estado: 'PENDIENTE',
                    fecha_limite_pago: ''
                });
            }

            // Actualización inmediata en memoria y tabla
            listaClientesDir = [datos, ...listaClientesDir];
            if (facturasIniciales.length > 0) {
                listaPagosDir = [...facturasIniciales, ...listaPagosDir];
            }
            renderizarTablaClientes();
            limpiarFormularioCliente();

            alert('Cliente registrado correctamente y mensualidad inicial generada.');

            await enviarApi('clientes', { data: [datos] });
            if (facturasIniciales.length > 0) {
                await enviarApi('pagos', { data: facturasIniciales });
            }
            sincronizarClientesYPagosSilencioso();
        }
    } catch (error) {
        console.error(error);
        listaClientesDir = clientesAnteriores;
        listaPagosDir = pagosAnteriores;
        renderizarTablaClientes();
        alert('Error al guardar el cliente: ' + error.message);
    }
}

function cargarClienteParaEditar(documento) {
    if (typeof estaBloqueadoPorCierreEmpleado === 'function' && estaBloqueadoPorCierreEmpleado()) {
        return alert('🔒 El cierre diario ya se realizó. No puedes editar clientes hasta mañana.');
    }

    const doc = textoSeguro(documento);
    const c = listaClientesDir.find(item => textoSeguro(item.documento) === doc);
    if (!c) return;

    modoEdicionCliente = true;
    document.getElementById('tituloFormCliente').innerText = '✏️ Editando Cliente: ' + textoSeguro(c.nombre);
    document.getElementById('docOriginal').value = doc;
    document.getElementById('cliCodigo').value = textoSeguro(c.codigo_usuario);
    document.getElementById('cliDoc').value = doc;
    document.getElementById('cliNombre').value = textoSeguro(c.nombre);
    document.getElementById('cliDireccion').value = textoSeguro(c.direccion);
    document.getElementById('cliTelefono').value = textoSeguro(c.telefono).replace(/\|/g, '');
    const fechaFormateada = formatearFechaCorta(c.fecha_instalacion || c['fecha de instalación'] || '');
    document.getElementById('cliFechaInst').value = fechaFormateada !== '-' ? fechaFormateada : '';
    const tarifaBase = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.tarifaBaseMensual : 23000;
    document.getElementById('cliTarifa').value = (limpiarPesos(c.tarifa) || tarifaBase).toLocaleString("es-CO");
    document.getElementById('cliServicio').value = textoSeguro(c.servicio) || 'ACTIVO';
    document.getElementById('cliNota').value = textoSeguro(c.proximo_mes);

    document.getElementById('btnGuardarCliente').innerText = '💾 Guardar Cambios';
    document.getElementById('btnCancelarEdicion').classList.remove('hidden');
    document.getElementById('boxCobroMatricula').classList.add('hidden');
    document.getElementById('seccionClientes').scrollIntoView({ behavior: 'smooth' });
}

function limpiarFormularioCliente() {
    modoEdicionCliente = false;
    const tarifaBase = typeof EMPRESA_CONFIG !== 'undefined' ? EMPRESA_CONFIG.tarifaBaseMensual : 23000;
    document.getElementById('tituloFormCliente').innerText = '👥 Directorio de Clientes (Por Código de Casa)';
    document.getElementById('docOriginal').value = '';
    document.getElementById('cliCodigo').value = '';
    document.getElementById('cliDoc').value = '';
    document.getElementById('cliNombre').value = '';
    document.getElementById('cliDireccion').value = '';
    document.getElementById('cliTelefono').value = '';
    document.getElementById('cliFechaInst').value = '';
    document.getElementById('cliTarifa').value = tarifaBase.toLocaleString("es-CO");
    document.getElementById('cliServicio').value = 'ACTIVO';
    document.getElementById('cliNota').value = '';
    document.getElementById('chkCobrarMatricula').checked = true;

    document.getElementById('btnGuardarCliente').innerText = 'Agregar Cliente Nuevo';
    document.getElementById('btnCancelarEdicion').classList.add('hidden');
    document.getElementById('boxCobroMatricula').classList.remove('hidden');
}

async function alternarServicioCliente(documento, servicioActual) {
    if (typeof estaBloqueadoPorCierreEmpleado === 'function' && estaBloqueadoPorCierreEmpleado()) {
        return alert('🔒 El cierre diario ya se realizó. No puedes cambiar el estado de servicio hasta mañana.');
    }

    const nuevoServicio = textoSeguro(servicioActual).toUpperCase() === 'SUSPENDIDO' ? 'ACTIVO' : 'SUSPENDIDO';
    try {
        await enviarApi('clientes', {
            _method: 'PATCH',
            where: { documento: textoSeguro(documento) },
            updates: { servicio: nuevoServicio }
        });
        cargarDatosClientes();
    } catch (error) {
        console.error(error);
        alert('Error al cambiar el estado del servicio: ' + error.message);
    }
}

async function eliminarCliente(documento) {
    if (typeof esRolDueno === 'function' && !esRolDueno()) {
        return alert('Solo el dueño (Administrador) puede eliminar clientes.');
    }

    const doc = textoSeguro(documento);
    if (!confirm(`¿Seguro que deseas eliminar al cliente con documento ${doc}?`)) return;

    try {
        await enviarApi('clientes', {
            _method: 'DELETE',
            where: { documento: doc }
        });
        alert('Cliente eliminado.');
        cargarDatosClientes();
    } catch (error) {
        console.error(error);
        alert('Error al eliminar cliente: ' + error.message);
    }
}

cargarDatosClientes();