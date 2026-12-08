// ===== Quipu Cuentas: tecla Metas =====

let metaAbierta = null;   // id de la meta desplegada

// Total aportado a una meta (los retiros se guardan como aportes negativos)
function aportadoEnMeta(metaId) {
  return listar('aportes')
    .filter(a => a.meta_id === metaId)
    .reduce((total, a) => total + a.monto, 0);
}

// Lo ahorrado en una meta que salió de alguna cuenta, agrupado por cuenta
function ahorradoPorCuenta(metaId) {
  const porCuenta = {};
  listar('aportes')
    .filter(a => a.meta_id === metaId && a.cuenta_id)
    .forEach(a => { porCuenta[a.cuenta_id] = (porCuenta[a.cuenta_id] || 0) + a.monto; });
  return porCuenta;
}

function totalAhorradoConCuenta(metaId) {
  return Object.values(ahorradoPorCuenta(metaId)).reduce((t, m) => t + m, 0);
}

// Meses que faltan desde hoy hasta una fecha (0 si es este mes)
function mesesHasta(fecha) {
  const [a1, m1] = hoyTexto().split('-').map(Number);
  const [a2, m2] = fecha.split('-').map(Number);
  return (a2 - a1) * 12 + (m2 - m1);
}

function textoPlazo(meta, falta) {
  if (!meta.fecha_limite) return '';
  const meses = mesesHasta(meta.fecha_limite);
  if (meses < 0) return 'Venció el ' + fechaCorta(meta.fecha_limite);
  if (meses === 0) return 'Vence este mes · faltan ' + formatearMonto(falta);
  const porMes = Math.ceil(falta / meses);
  return 'Faltan ' + meses + (meses === 1 ? ' mes' : ' meses') + ' · ' + formatearMonto(porMes) + ' por mes';
}

// Una tarjeta de meta; si está abierta, muestra también las acciones
function tarjetaMeta(meta, abierta) {
  const aportado = aportadoEnMeta(meta.id);
  const porcentaje = Math.min(100, Math.round(aportado / meta.objetivo * 100));
  const cumplida = aportado >= meta.objetivo;
  const falta = Math.max(0, meta.objetivo - aportado);
  const opcionesCuentas = listar('cuentas')
    .map(c => `<option value="${c.id}">${escapar(c.nombre)}</option>`).join('');

  return `
    <div class="tarjeta-meta ${cumplida ? 'cumplida' : ''}">
      <button class="cabecera-meta" data-id="${meta.id}">
        <span class="fila-meta"><span>${escapar(meta.nombre)}</span><span>${porcentaje}%</span></span>
        <span class="barra-meta"><span style="width:${porcentaje}%; background:${meta.color}"></span></span>
        <span class="dato-meta">${formatearMonto(aportado)} de ${formatearMonto(meta.objetivo)}</span>
        <span class="dato-meta">${cumplida ? '¡Cumplida!' : textoPlazo(meta, falta)}</span>
      </button>

      ${abierta ? `
      <div class="acciones-meta">
        <label>Cuenta <select id="me-cuenta">${opcionesCuentas}</select></label>
        <div class="fila-aporte">
          <input id="me-monto" inputmode="decimal" placeholder="$ 0" autocomplete="off">
          <button class="btn-chico" id="me-retirar">Retirar</button>
          <button class="btn-chico" id="me-aportar">Aportar</button>
        </div>
        <div class="dato-meta">Aportar saca la plata de esa cuenta; retirar la devuelve.</div>

        <div class="subtitulo">Editar meta</div>
        <input id="me-ed-nombre" maxlength="24" value="${escapar(meta.nombre)}" autocomplete="off">
        <label>Objetivo <input id="me-ed-objetivo" inputmode="decimal" value="${String(aPesos(meta.objetivo)).replace('.', ',')}" autocomplete="off"></label>
        <label>Para cuándo <input id="me-ed-fecha" type="date" value="${meta.fecha_limite || ''}"></label>
        <div class="fila-botones">
          <button class="btn-chico btn-peligro" id="me-borrar">Cancelar meta</button>
          <button class="btn-chico" id="me-guardar">Guardar cambios</button>
        </div>

        <div class="nueva-cat" id="me-caja-cancelar" hidden>
          <b>Tenías ${formatearMonto(totalAhorradoConCuenta(meta.id))} ahorrados</b>
          <label>¿A qué cuenta va esta plata?
            <select id="me-destino">${opcionesCuentas}</select>
          </label>
          <div class="fila-botones">
            <button class="btn-chico" id="me-no-cancelar">No, volver</button>
            <button class="btn-chico btn-peligro" id="me-si-cancelar">Cancelar meta</button>
          </div>
        </div>
      </div>` : ''}
    </div>`;
}

// Cancela la meta y manda lo ahorrado a la cuenta elegida
function cancelarMeta(meta, cuentaDestinoId) {
  const porCuenta = ahorradoPorCuenta(meta.id);

  // Al borrar los aportes, cada cuenta recupera lo que había puesto
  listar('aportes').filter(a => a.meta_id === meta.id).forEach(a => borrar('aportes', a.id));

  // Lo que vino de otra cuenta se pasa a la elegida, con una transferencia
  Object.entries(porCuenta).forEach(([cuentaOrigen, monto]) => {
    if (cuentaOrigen !== cuentaDestinoId && monto > 0) {
      crear('movimientos', {
        tipo: 'transferencia',
        monto,
        fecha: hoyTexto(),
        cuenta_id: cuentaOrigen,
        cuenta_destino_id: cuentaDestinoId,
        nota: 'Meta ' + meta.nombre + ' cancelada'
      });
    }
  });

  borrar('metas', meta.id);
}

// opciones.abrirNueva = true → abre directamente el formulario de meta nueva
function mostrarMetas(opciones = {}) {
  const pantalla = document.getElementById('pantalla');
  const metas = listar('metas');
  if (metaAbierta && !buscar('metas', metaAbierta)) metaAbierta = null;

  // Si se entra a Metas de forma normal, se olvida la vuelta al cierre
  if (!opciones.abrirNueva) volverAlCierre = false;

  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="titulo-pantalla">
        <span>Metas</span>
        <button class="btn-chico" id="me-nueva">+ Meta</button>
      </div>

      ${volverAlCierre ? '<div class="dato-meta">Creá la meta y volvés al cierre del mes.</div>' : ''}

      <div class="nueva-cat" id="me-form" ${opciones.abrirNueva ? '' : 'hidden'}>
        <input id="me-nombre" placeholder="¿Para qué ahorrás?" maxlength="24" autocomplete="off">
        <input id="me-objetivo" inputmode="decimal" placeholder="¿Cuánto necesitás?" autocomplete="off">
        <label>Para cuándo <input id="me-fecha" type="date"></label>
        <div class="colores">
          ${COLORES_CATEGORIA.map((col, i) => `
            <button class="color ${i === 0 ? 'elegido' : ''}" data-color="${col}" style="background:${col}"></button>`).join('')}
        </div>
        <button class="btn-chico" id="me-crear">Crear</button>
      </div>

      ${metas.length === 0 && !opciones.abrirNueva
        ? '<div class="vacio">Todavía no tenés metas. Tocá "+ Meta" para crear la primera.</div>' : ''}
      <div class="lista-metas">
        ${metas.map(m => tarjetaMeta(m, m.id === metaAbierta)).join('')}
      </div>

      <div id="me-error" class="error"></div>
    </div>`;

  const error = document.getElementById('me-error');
  if (opciones.abrirNueva) document.getElementById('me-nombre').focus();

  // ----- Meta nueva -----
  document.getElementById('me-nueva').addEventListener('click', () => {
    const caja = document.getElementById('me-form');
    caja.hidden = !caja.hidden;
    if (!caja.hidden) document.getElementById('me-nombre').focus();
  });

  pantalla.querySelectorAll('.color').forEach(boton => {
    boton.addEventListener('click', () => {
      pantalla.querySelectorAll('.color').forEach(b => b.classList.remove('elegido'));
      boton.classList.add('elegido');
    });
  });

  document.getElementById('me-crear').addEventListener('click', () => {
    const nombre = document.getElementById('me-nombre').value.trim();
    const objetivo = leerMonto(document.getElementById('me-objetivo').value);
    if (!nombre) { error.textContent = 'Poné un nombre para la meta'; return; }
    if (objetivo <= 0) { error.textContent = 'Poné cuánto necesitás'; return; }

    const nueva = crear('metas', {
      nombre,
      objetivo: aCentavos(objetivo),
      fecha_limite: document.getElementById('me-fecha').value || null,
      color: document.querySelector('#me-form .color.elegido').dataset.color
    });

    // Si venías del cierre de mes, volvés ahí con la meta nueva elegida
    if (volverAlCierre) {
      volverDeMetasAlCierre(nueva.id);
      avisoGuardado('META CREADA');
      return;
    }

    mostrarMetas();
    avisoGuardado('META CREADA');
  });

  // ----- Abrir / cerrar una meta -----
  pantalla.querySelectorAll('.cabecera-meta').forEach(cabecera => {
    cabecera.addEventListener('click', () => {
      metaAbierta = metaAbierta === cabecera.dataset.id ? null : cabecera.dataset.id;
      mostrarMetas();
    });
  });

  if (!metaAbierta) return;
  const meta = buscar('metas', metaAbierta);

  // ----- Aportar (sale de la cuenta elegida) -----
  document.getElementById('me-aportar').addEventListener('click', () => {
    const pesos = leerMonto(document.getElementById('me-monto').value);
    if (pesos <= 0) { error.textContent = 'Poné cuánto querés aportar'; return; }

    const antes = aportadoEnMeta(meta.id);
    crear('aportes', {
      meta_id: meta.id,
      cuenta_id: document.getElementById('me-cuenta').value,
      monto: aCentavos(pesos),
      fecha: hoyTexto()
    });
    const despues = aportadoEnMeta(meta.id);

    mostrarMetas();
    if (antes < meta.objetivo && despues >= meta.objetivo) {
      festejarMeta();
    } else {
      avisoGuardado('APORTE GUARDADO');
    }
  });

  // ----- Retirar (vuelve a la cuenta elegida) -----
  document.getElementById('me-retirar').addEventListener('click', () => {
    const pesos = leerMonto(document.getElementById('me-monto').value);
    if (pesos <= 0) { error.textContent = 'Poné cuánto querés retirar'; return; }
    if (aCentavos(pesos) > aportadoEnMeta(meta.id)) { error.textContent = 'No podés retirar más de lo que aportaste'; return; }

    crear('aportes', {
      meta_id: meta.id,
      cuenta_id: document.getElementById('me-cuenta').value,
      monto: -aCentavos(pesos),
      fecha: hoyTexto()
    });
    mostrarMetas();
    avisoGuardado('RETIRO GUARDADO');
  });

  // ----- Editar -----
  document.getElementById('me-guardar').addEventListener('click', () => {
    const nombre = document.getElementById('me-ed-nombre').value.trim();
    const objetivo = leerMonto(document.getElementById('me-ed-objetivo').value);
    if (!nombre) { error.textContent = 'El nombre no puede quedar vacío'; return; }
    if (objetivo <= 0) { error.textContent = 'El objetivo tiene que ser mayor a cero'; return; }

    actualizar('metas', meta.id, {
      nombre,
      objetivo: aCentavos(objetivo),
      fecha_limite: document.getElementById('me-ed-fecha').value || null
    });
    metaAbierta = null;
    mostrarMetas();
    avisoGuardado('GUARDADO');
  });

  // ----- Cancelar meta -----
  const botonBorrar = document.getElementById('me-borrar');
  const cajaCancelar = document.getElementById('me-caja-cancelar');
  const tienePlata = totalAhorradoConCuenta(meta.id) > 0;

  botonBorrar.addEventListener('click', () => {
    // Con plata ahorrada: pregunta a qué cuenta va
    if (tienePlata) {
      cajaCancelar.hidden = false;
      return;
    }
    // Sin plata: doble toque, como siempre
    if (!botonBorrar.dataset.confirmado) {
      botonBorrar.dataset.confirmado = 'si';
      botonBorrar.textContent = '¿Seguro? Tocá de nuevo';
      return;
    }
    cancelarMeta(meta, null);
    metaAbierta = null;
    mostrarMetas();
    avisoGuardado('META CANCELADA');
  });

  document.getElementById('me-no-cancelar').addEventListener('click', () => {
    cajaCancelar.hidden = true;
  });

  document.getElementById('me-si-cancelar').addEventListener('click', () => {
    const destino = document.getElementById('me-destino').value;
    const nombreDestino = buscar('cuentas', destino).nombre;
    const monto = totalAhorradoConCuenta(meta.id);

    cancelarMeta(meta, destino);
    metaAbierta = null;
    mostrarMetas();
    avisoGuardado(formatearMonto(monto) + ' A ' + nombreDestino.toUpperCase());
  });
}

// Festejo: luz verde, la lente destella varias veces y la pantallita avisa
function festejarMeta() {
  luz('verde', true);
  pantallita.textContent = 'META CUMPLIDA!';
  let destellos = 0;
  const intervalo = setInterval(() => {
    destelloLente();
    destellos++;
    if (destellos >= 6) clearInterval(intervalo);
  }, 380);
  setTimeout(() => luz('verde', false), 4000);
}