// ===== Quipu Cuentas: tecla Tablero =====

let mesTablero = null;          // mes que se está viendo, 'AAAA-MM'
let filtroCategoria = null;     // id de categoría para filtrar la lista
let movimientoAbierto = null;   // id del movimiento con el detalle abierto
let editandoMovimiento = false; // true = el movimiento abierto muestra el formulario de edición

const NOMBRES_MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// ---------- Ayudas de fechas ----------

function mesActual() {
  return hoyTexto().slice(0, 7);
}

// Suma o resta meses: moverMes('2026-12', 1) → '2027-01'
function moverMes(mes, cantidad) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a, m - 1 + cantidad, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function nombreMes(mes, corto = false) {
  const [a, m] = mes.split('-').map(Number);
  return corto ? NOMBRES_MES[m - 1].slice(0, 3) : NOMBRES_MES[m - 1] + ' ' + a;
}

function fechaCorta(fecha) {
  const [, m, d] = fecha.split('-');
  return d + '/' + m;
}

// ---------- Ayudas de datos ----------

// Busca también entre las borradas, para que los gastos viejos conserven su nombre
function categoriaPorId(id) {
  return estado.categorias.find(c => c.id === id) || { nombre: 'Sin categoría', color: '#9C9EA6' };
}

function cuentaPorId(id) {
  return estado.cuentas.find(c => c.id === id) || { nombre: 'Cuenta borrada' };
}

function movimientosDelMes(mes) {
  return listar('movimientos').filter(m => m.fecha.slice(0, 7) === mes);
}

function totalesDelMes(mes) {
  let ingresos = 0, gastos = 0;
  movimientosDelMes(mes).forEach(m => {
    if (m.tipo === 'ingreso') ingresos += m.monto;
    if (m.tipo === 'gasto') gastos += m.monto;
  });
  return { ingresos, gastos };
}

function totalEnCuentas() {
  return listar('cuentas').reduce((suma, c) => suma + saldoDeCuenta(c.id), 0);
}

// ---------- Dibujos ----------

// Torta: cada porción es un arco de un círculo de circunferencia 100
function dibujarTorta(porCategoria, totalGastos) {
  let acumulado = 0;
  const porciones = porCategoria.map(p => {
    const porcentaje = p.monto / totalGastos * 100;
    const apagada = filtroCategoria && filtroCategoria !== p.id ? 'apagada' : '';
    const arco = `<circle class="porcion ${apagada}" data-id="${p.id}"
        cx="21" cy="21" r="15.915" fill="none" stroke="${p.color}" stroke-width="6"
        stroke-dasharray="${porcentaje} ${100 - porcentaje}"
        stroke-dashoffset="${25 - acumulado}"></circle>`;
    acumulado += porcentaje;
    return arco;
  }).join('');

  return `<svg viewBox="0 0 42 42" class="torta">
      <circle cx="21" cy="21" r="15.915" fill="none" stroke="rgba(20,33,61,0.1)" stroke-width="6"></circle>
      ${porciones}
    </svg>`;
}

// Barras: gastos de todos los meses, desde el primer movimiento.
// Se ven 6 a la vez y se desliza para los costados.
function dibujarBarras() {
  const fechas = listar('movimientos').map(m => m.fecha.slice(0, 7)).sort();
  let desde = moverMes(mesTablero, -5);
  if (fechas.length && fechas[0] < desde) desde = fechas[0];
  const hasta = mesTablero > mesActual() ? mesTablero : mesActual();

  const meses = [];
  for (let mes = desde; mes <= hasta; mes = moverMes(mes, 1)) meses.push(mes);
  const valores = meses.map(mes => totalesDelMes(mes).gastos);
  const maximo = Math.max(...valores, 1);
  const ancho = Math.max(100, meses.length / 6 * 100);

  return `<div class="barras-scroll" id="tb-barras">
      <div class="barras" style="display:flex;width:${ancho}%">
      ${meses.map((mes, i) => `
        <button class="col-barra ${mes === mesTablero ? 'actual' : ''}" data-mes="${mes}" style="flex:1 1 0;min-width:0">
          <span class="zona"><span class="barra" style="height:${Math.round(valores[i] / maximo * 100)}%"></span></span>
          <span class="etiqueta">${nombreMes(mes, true)}${mes.endsWith('-01') ? ' ' + mes.slice(2, 4) : ''}</span>
        </button>`).join('')}
      </div>
    </div>`;
}

// Estilos de las barras deslizables (se agregan una sola vez)
function estilosTablero() {
  if (document.getElementById('estilos-tablero')) return;
  const estilo = document.createElement('style');
  estilo.id = 'estilos-tablero';
  estilo.textContent = `
    .barras-scroll { position: relative; overflow-x: auto; overflow-y: hidden; scrollbar-width: thin; scrollbar-color: rgba(127,127,127,.5) transparent; -webkit-overflow-scrolling: touch; }
    .barras-scroll::-webkit-scrollbar { height: 4px; }
    .barras-scroll::-webkit-scrollbar-thumb { background: rgba(127,127,127,.5); border-radius: 4px; }
    .subtitulo small { font-weight: 400; opacity: .6; }
  `;
  document.head.appendChild(estilo);
}

// Detalle del movimiento tocado, con opción de editar y borrar
function dibujarDetalle(m) {
  const esTransferencia = m.tipo === 'transferencia';
  const titulo = esTransferencia ? 'Transferencia' : categoriaPorId(m.categoria_id).nombre;
  const cuentaTexto = esTransferencia
    ? cuentaPorId(m.cuenta_id).nombre + ' → ' + cuentaPorId(m.cuenta_destino_id).nombre
    : cuentaPorId(m.cuenta_id).nombre;

  return `<div class="nueva-cat">
      <b>${escapar(titulo)} · ${formatearMonto(m.monto)}</b>
      <span>${fechaCorta(m.fecha)} · ${escapar(cuentaTexto)}</span>
      ${m.cuota ? `<span>Cuota ${m.cuota.numero} de ${m.cuota.total}</span>` : ''}
      ${m.nota ? `<span>${escapar(m.nota)}</span>` : ''}
      <div class="fila-botones">
        <button class="btn-chico" id="det-cerrar">Cerrar</button>
        <button class="btn-chico" id="det-editar">Editar</button>
        ${m.grupo_cuotas ? '<button class="btn-chico btn-peligro" id="det-borrar-todas">Borrar todas las cuotas</button>' : ''}
        <button class="btn-chico btn-peligro" id="det-borrar">${m.grupo_cuotas ? 'Borrar esta cuota' : 'Borrar'}</button>
      </div>
    </div>`;
}

// Opciones de categorías de un tipo; incluye la actual aunque esté borrada
function opcionesCategorias(tipo, elegidaId) {
  const lista = listar('categorias').filter(c => c.tipo === tipo);
  const actual = estado.categorias.find(c => c.id === elegidaId);
  if (actual && actual.tipo === tipo && !lista.some(c => c.id === actual.id)) lista.push(actual);
  return lista.map(c =>
    `<option value="${c.id}" ${c.id === elegidaId ? 'selected' : ''}>${escapar(c.nombre)}</option>`).join('');
}

function opcionesCuentas(elegidaId) {
  return listar('cuentas').map(c =>
    `<option value="${c.id}" ${c.id === elegidaId ? 'selected' : ''}>${escapar(c.nombre)}</option>`).join('');
}

// Formulario para editar el movimiento abierto
function dibujarEdicion(m) {
  const esTransferencia = m.tipo === 'transferencia';
  const montoTexto = String(aPesos(m.monto)).replace('.', ',');

  return `<div class="nueva-cat">
      <b>Editar ${esTransferencia ? 'transferencia' : 'movimiento'}</b>
      ${esTransferencia ? '' : `
      <div class="fila-tipo">
        <button class="btn-tipo ${m.tipo === 'gasto' ? 'activo' : ''}" data-tipo="gasto">Gasto</button>
        <button class="btn-tipo ${m.tipo === 'ingreso' ? 'activo' : ''}" data-tipo="ingreso">Ingreso</button>
      </div>`}
      <label>Monto <input id="ed-monto" inputmode="decimal" value="${montoTexto}" autocomplete="off" style="width:50%;text-align:right"></label>
      ${esTransferencia ? `
      <label>Desde <select id="ed-cuenta">${opcionesCuentas(m.cuenta_id)}</select></label>
      <label>Hacia <select id="ed-destino">${opcionesCuentas(m.cuenta_destino_id)}</select></label>` : `
      <label>Categoría <select id="ed-categoria">${opcionesCategorias(m.tipo, m.categoria_id)}</select></label>
      <label>Cuenta <select id="ed-cuenta">${opcionesCuentas(m.cuenta_id)}</select></label>`}
      <label>Fecha <input id="ed-fecha" type="date" value="${m.fecha}"></label>
      <input id="ed-nota" placeholder="Nota (opcional)" value="${escapar(m.nota || '')}" autocomplete="off">
      <div id="ed-error" class="error"></div>
      <div class="fila-botones">
        <button class="btn-chico" id="ed-cancelar">Cancelar</button>
        <button class="btn-chico" id="ed-guardar">Guardar</button>
      </div>
    </div>`;
}
// ---------- Pantalla ----------

function mostrarTablero() {
  if (!mesTablero) mesTablero = mesActual();
  estilosTablero();
  const pantalla = document.getElementById('pantalla');

  const movimientos = movimientosDelMes(mesTablero);
  const { ingresos, gastos } = totalesDelMes(mesTablero);
  const resto = ingresos - gastos;
  const esMesActual = mesTablero === mesActual();
  const pendiente = mesPendienteDeCierre();

  // Gastos agrupados por categoría, de mayor a menor
  const porId = {};
  movimientos.filter(m => m.tipo === 'gasto').forEach(m => {
    porId[m.categoria_id] = (porId[m.categoria_id] || 0) + m.monto;
  });
  const porCategoria = Object.entries(porId).map(([id, monto]) => {
    const c = categoriaPorId(id);
    return { id, monto, nombre: c.nombre, color: c.color };
  }).sort((a, b) => b.monto - a.monto);

  // Si la categoría filtrada ya no tiene gastos este mes, se quita el filtro
  if (filtroCategoria && !porId[filtroCategoria]) filtroCategoria = null;

  // Lista de movimientos (más nuevos arriba), filtrada si corresponde
  const lista = movimientos
    .filter(m => !filtroCategoria || m.categoria_id === filtroCategoria)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado.localeCompare(a.creado));

  const abierto = movimientoAbierto ? buscar('movimientos', movimientoAbierto) : null;
  if (!abierto) editandoMovimiento = false;

  pantalla.innerHTML = `
    <div class="form-cargar">
      ${pendiente ? `<button class="aviso-cierre" id="tb-cierre">Cerrar ${nombreMes(pendiente)} →</button>` : ''}

      <div class="selector-mes">
        <button class="flecha" id="tb-anterior">◀</button>
        <span>${nombreMes(mesTablero)}</span>
        <button class="flecha" id="tb-siguiente">▶</button>
      </div>

      <div class="resumen">
        <div class="caja-dato"><small>Ingresos</small><b class="positivo">${formatearMonto(ingresos)}</b></div>
        <div class="caja-dato"><small>Gastos</small><b class="negativo">${formatearMonto(gastos)}</b></div>
      </div>
      <div class="fila-total">
        <span>${esMesActual ? 'Te queda' : 'Te quedó'}</span>
        <span class="${resto < 0 ? 'negativo' : 'positivo'}">${formatearMonto(resto)}</span>
      </div>
      ${esMesActual ? `
      <div class="fila-meta">
        <span>Disponible en tus cuentas</span>
        <span>${formatearMonto(totalEnCuentas())}</span>
      </div>` : ''}

      ${gastos > 0 ? `
        <div class="subtitulo">Gastos por categoría</div>
        <div class="torta-fila">
          ${dibujarTorta(porCategoria, gastos)}
          <div class="leyenda">
            ${porCategoria.map(p => `
              <button class="item-leyenda ${filtroCategoria && filtroCategoria !== p.id ? 'apagada' : ''}" data-id="${p.id}">
                <span class="punto" style="background:${p.color}"></span>
                <span class="nombre-leyenda">${escapar(p.nombre)}</span>
                <span class="pct">${Math.round(p.monto / gastos * 100)}%</span>
              </button>`).join('')}
          </div>
        </div>` : ''}

      <div class="subtitulo">Gastos por mes <small>· deslizá ↔</small></div>
      ${dibujarBarras()}

      <div class="subtitulo">Movimientos${filtroCategoria ? ' · ' + escapar(categoriaPorId(filtroCategoria).nombre) : ''}</div>
      <div class="lista-movs">
        ${lista.length === 0 ? '<div class="vacio">No hay movimientos este mes</div>' : ''}
        ${lista.map(m => {
          const esTransferencia = m.tipo === 'transferencia';
          const titulo = esTransferencia ? 'Transferencia' : categoriaPorId(m.categoria_id).nombre;
          const detalle = [fechaCorta(m.fecha), cuentaPorId(m.cuenta_id).nombre,
            m.cuota ? `cuota ${m.cuota.numero}/${m.cuota.total}` : '', m.nota].filter(Boolean).join(' · ');
          const signo = m.tipo === 'ingreso' ? '+' : m.tipo === 'gasto' ? '-' : '';
          const clase = m.tipo === 'ingreso' ? 'positivo' : m.tipo === 'gasto' ? 'negativo' : '';
          return `
          <button class="fila-mov" data-id="${m.id}">
            <span class="info"><b>${escapar(titulo)}</b><small>${escapar(detalle)}</small></span>
            <span class="importe ${clase}">${signo}${formatearMonto(m.monto)}</span>
          </button>
          ${abierto && abierto.id === m.id ? `<div id="mov-abierto">${editandoMovimiento ? dibujarEdicion(m) : dibujarDetalle(m)}</div>` : ''}`;
        }).join('')}
      </div>
    </div>`;

  // ----- Barras: mostrar centrado el mes elegido -----
  const cajaBarras = document.getElementById('tb-barras');
  const barraElegida = cajaBarras.querySelector('.col-barra.actual');
  if (barraElegida) {
    cajaBarras.scrollLeft = barraElegida.offsetLeft - cajaBarras.clientWidth / 2 + barraElegida.offsetWidth / 2;
  }

  // ----- Cierre de mes pendiente -----
  if (pendiente) {
    document.getElementById('tb-cierre').addEventListener('click', abrirCierre);
  }

  // ----- Cambiar de mes -----
  document.getElementById('tb-anterior').addEventListener('click', () => cambiarMes(moverMes(mesTablero, -1)));
  document.getElementById('tb-siguiente').addEventListener('click', () => cambiarMes(moverMes(mesTablero, 1)));
  pantalla.querySelectorAll('.col-barra').forEach(col => {
    col.addEventListener('click', () => cambiarMes(col.dataset.mes));
  });

  // ----- Filtrar por categoría (torta o leyenda) -----
  pantalla.querySelectorAll('.porcion, .item-leyenda').forEach(el => {
    el.addEventListener('click', () => {
      filtroCategoria = filtroCategoria === el.dataset.id ? null : el.dataset.id;
      movimientoAbierto = null;
      mostrarTablero();
    });
  });

  // ----- Abrir detalle de un movimiento -----
  pantalla.querySelectorAll('.fila-mov').forEach(fila => {
    fila.addEventListener('click', () => {
      movimientoAbierto = movimientoAbierto === fila.dataset.id ? null : fila.dataset.id;
      editandoMovimiento = false;
      mostrarTablero();
    });
  });

  if (!abierto) return;

  // El detalle aparece justo debajo del movimiento tocado: se asegura de que se vea
  const cajaAbierta = document.getElementById('mov-abierto');
  if (cajaAbierta) cajaAbierta.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

  if (editandoMovimiento) {
    conectarEdicion(abierto);
    return;
  }

  // ----- Detalle: cerrar, editar, borrar -----
  document.getElementById('det-cerrar').addEventListener('click', () => {
    movimientoAbierto = null;
    mostrarTablero();
  });
  document.getElementById('det-editar').addEventListener('click', () => {
    editandoMovimiento = true;
    mostrarTablero();
  });
  confirmarYBorrar('det-borrar', () => borrar('movimientos', abierto.id));
  if (abierto.grupo_cuotas) {
    confirmarYBorrar('det-borrar-todas', () => {
      estado.movimientos
        .filter(m => m.grupo_cuotas === abierto.grupo_cuotas && !m.borrado)
        .forEach(m => borrar('movimientos', m.id));
    });
  }
}

// Conecta los botones del formulario de edición
function conectarEdicion(m) {
  const error = document.getElementById('ed-error');
  let tipo = m.tipo;

  // Cambiar entre gasto e ingreso: cambian las categorías que se ofrecen
  document.querySelectorAll('.nueva-cat .btn-tipo').forEach(boton => {
    boton.addEventListener('click', () => {
      tipo = boton.dataset.tipo;
      document.querySelectorAll('.nueva-cat .btn-tipo').forEach(b => b.classList.toggle('activo', b === boton));
      document.getElementById('ed-categoria').innerHTML = opcionesCategorias(tipo, m.categoria_id);
    });
  });

  document.getElementById('ed-cancelar').addEventListener('click', () => {
    editandoMovimiento = false;
    mostrarTablero();
  });

  document.getElementById('ed-guardar').addEventListener('click', () => {
    const pesos = leerMonto(document.getElementById('ed-monto').value);
    const fecha = document.getElementById('ed-fecha').value;
    if (pesos <= 0) { error.textContent = 'Poné un monto'; return; }
    if (!fecha) { error.textContent = 'Poné una fecha'; return; }

    const cambios = {
      monto: aCentavos(pesos),
      fecha,
      cuenta_id: document.getElementById('ed-cuenta').value,
      nota: document.getElementById('ed-nota').value.trim()
    };

    if (m.tipo === 'transferencia') {
      cambios.cuenta_destino_id = document.getElementById('ed-destino').value;
      if (cambios.cuenta_id === cambios.cuenta_destino_id) { error.textContent = 'Elegí dos cuentas distintas'; return; }
    } else {
      const categoria = document.getElementById('ed-categoria').value;
      if (!categoria) { error.textContent = 'No hay categorías de ese tipo: creá una en Ajustes'; return; }
      cambios.tipo = tipo;
      cambios.categoria_id = categoria;
    }

    actualizar('movimientos', m.id, cambios);
    editandoMovimiento = false;
    movimientoAbierto = null;
    mesTablero = fecha.slice(0, 7);
    mostrarTablero();
    avisoGuardado('GUARDADO');
  });
}

function cambiarMes(mes) {
  mesTablero = mes;
  filtroCategoria = null;
  movimientoAbierto = null;
  editandoMovimiento = false;
  mostrarTablero();
  pantallita.textContent = nombreMes(mes, true).toUpperCase() + ' ' + mes.slice(0, 4);
}

// Botón de borrar que pide un segundo toque para confirmar
function confirmarYBorrar(idBoton, accionBorrar) {
  const boton = document.getElementById(idBoton);
  boton.addEventListener('click', () => {
    if (!boton.dataset.confirmado) {
      boton.dataset.confirmado = 'si';
      boton.textContent = '¿Seguro? Tocá de nuevo';
      return;
    }
    accionBorrar();
    movimientoAbierto = null;
    mostrarTablero();
    avisoGuardado('BORRADO');
  });
}
// ===== fin de tablero.js =====