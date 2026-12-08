// ===== Quipu Cuentas: tecla Presupuesto =====

let mesPresupuesto = null;       // mes que se está viendo, 'AAAA-MM'
let presupuestoAbierto = null;   // id del tope desplegado

function presupuestosDelMes(mes) {
  return listar('presupuestos').filter(p => p.mes === mes);
}

function gastadoEnCategoria(categoriaId, mes) {
  return movimientosDelMes(mes)
    .filter(m => m.tipo === 'gasto' && m.categoria_id === categoriaId)
    .reduce((total, m) => total + m.monto, 0);
}

// Verde hasta 80%, amarillo hasta 100%, rojo si se pasó
function colorSegunUso(porcentaje) {
  if (porcentaje >= 100) return '#B84B4B';
  if (porcentaje >= 80) return '#EFC13F';
  return '#71A65A';
}

// Prende la amarilla o la roja según cómo viene el mes actual
function actualizarLucesPresupuesto() {
  const mes = mesActual();
  let amarilla = false, roja = false;
  presupuestosDelMes(mes).forEach(p => {
    const porcentaje = gastadoEnCategoria(p.categoria_id, mes) / p.tope * 100;
    if (porcentaje >= 100) roja = true;
    else if (porcentaje >= 80) amarilla = true;
  });
  luz('amarilla', amarilla);
  luz('roja', roja);
}

function tarjetaPresupuesto(p, abierto) {
  const categoria = categoriaPorId(p.categoria_id);
  const gastado = gastadoEnCategoria(p.categoria_id, mesPresupuesto);
  const porcentaje = Math.round(gastado / p.tope * 100);
  const diferencia = p.tope - gastado;
  const texto = diferencia >= 0
    ? 'Quedan ' + formatearMonto(diferencia)
    : 'Te pasaste ' + formatearMonto(-diferencia);

  return `
    <div class="tarjeta-meta">
      <button class="cabecera-meta" data-id="${p.id}">
        <span class="fila-meta">
          <span><span class="punto" style="background:${categoria.color}; display:inline-block"></span> ${escapar(categoria.nombre)}</span>
          <span>${porcentaje}%</span>
        </span>
        <span class="barra-meta"><span style="width:${Math.min(100, porcentaje)}%; background:${colorSegunUso(porcentaje)}"></span></span>
        <span class="dato-meta">${formatearMonto(gastado)} de ${formatearMonto(p.tope)} · ${texto}</span>
      </button>

      ${abierto ? `
      <div class="acciones-meta">
        <label>Tope <input id="pr-ed-tope" inputmode="decimal" value="${aPesos(p.tope)}" autocomplete="off"></label>
        <div class="fila-botones">
          <button class="btn-chico btn-peligro" id="pr-borrar">Borrar</button>
          <button class="btn-chico" id="pr-guardar">Guardar cambios</button>
        </div>
      </div>` : ''}
    </div>`;
}

function mostrarPresupuesto() {
  if (!mesPresupuesto) mesPresupuesto = mesActual();
  const pantalla = document.getElementById('pantalla');

  const topes = presupuestosDelMes(mesPresupuesto)
    .sort((a, b) => categoriaPorId(a.categoria_id).nombre.localeCompare(categoriaPorId(b.categoria_id).nombre));
  if (presupuestoAbierto && !topes.some(p => p.id === presupuestoAbierto)) presupuestoAbierto = null;

  // Categorías de gasto que todavía no tienen tope este mes
  const conTope = topes.map(p => p.categoria_id);
  const disponibles = listar('categorias').filter(c => c.tipo === 'gasto' && !conTope.includes(c.id));

  const anteriores = presupuestosDelMes(moverMes(mesPresupuesto, -1));
  const puedeCopiar = topes.length === 0 && anteriores.length > 0;

  const totalTope = topes.reduce((t, p) => t + p.tope, 0);
  const totalGastado = topes.reduce((t, p) => t + gastadoEnCategoria(p.categoria_id, mesPresupuesto), 0);

  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="selector-mes">
        <button class="flecha" id="pr-anterior">◀</button>
        <span>${nombreMes(mesPresupuesto)}</span>
        <button class="flecha" id="pr-siguiente">▶</button>
      </div>

      <div class="fila-botones">
        ${puedeCopiar ? '<button class="btn-chico" id="pr-copiar">Copiar del mes anterior</button>' : ''}
        ${disponibles.length > 0 ? '<button class="btn-chico" id="pr-nuevo">+ Tope</button>' : ''}
      </div>

      <div class="nueva-cat" id="pr-form" hidden>
        <label>Categoría
          <select id="pr-categoria">
            ${disponibles.map(c => `<option value="${c.id}">${escapar(c.nombre)}</option>`).join('')}
          </select>
        </label>
        <input id="pr-tope" inputmode="decimal" placeholder="¿Cuánto querés gastar como máximo?" autocomplete="off">
        <button class="btn-chico" id="pr-crear">Crear</button>
      </div>

      ${topes.length === 0
        ? '<div class="vacio">No hay topes para este mes. Tocá "+ Tope" para poner el primero.</div>'
        : `<div class="fila-total">
             <span>Total</span>
             <span class="${totalGastado > totalTope ? 'negativo' : ''}">${formatearMonto(totalGastado)} / ${formatearMonto(totalTope)}</span>
           </div>`}

      <div class="lista-metas">
        ${topes.map(p => tarjetaPresupuesto(p, p.id === presupuestoAbierto)).join('')}
      </div>

      <div id="pr-error" class="error"></div>
    </div>`;

  const error = document.getElementById('pr-error');

  // ----- Cambiar de mes -----
  document.getElementById('pr-anterior').addEventListener('click', () => {
    mesPresupuesto = moverMes(mesPresupuesto, -1);
    presupuestoAbierto = null;
    mostrarPresupuesto();
  });
  document.getElementById('pr-siguiente').addEventListener('click', () => {
    mesPresupuesto = moverMes(mesPresupuesto, 1);
    presupuestoAbierto = null;
    mostrarPresupuesto();
  });

  // ----- Copiar los topes del mes anterior -----
  const botonCopiar = document.getElementById('pr-copiar');
  if (botonCopiar) {
    botonCopiar.addEventListener('click', () => {
      anteriores.forEach(p => crear('presupuestos', {
        categoria_id: p.categoria_id, mes: mesPresupuesto, tope: p.tope
      }));
      mostrarPresupuesto();
      avisoGuardado('TOPES COPIADOS');
    });
  }

  // ----- Tope nuevo -----
  const botonNuevo = document.getElementById('pr-nuevo');
  if (botonNuevo) {
    botonNuevo.addEventListener('click', () => {
      const caja = document.getElementById('pr-form');
      caja.hidden = !caja.hidden;
      if (!caja.hidden) document.getElementById('pr-tope').focus();
    });
  }

  const botonCrear = document.getElementById('pr-crear');
  if (botonCrear) {
    botonCrear.addEventListener('click', () => {
      const tope = leerMonto(document.getElementById('pr-tope').value);
      if (tope <= 0) { error.textContent = 'Poné un monto para el tope'; return; }

      crear('presupuestos', {
        categoria_id: document.getElementById('pr-categoria').value,
        mes: mesPresupuesto,
        tope: aCentavos(tope)
      });
      mostrarPresupuesto();
      avisoGuardado('TOPE CREADO');
    });
  }

  // ----- Abrir / cerrar un tope -----
  pantalla.querySelectorAll('.cabecera-meta').forEach(cabecera => {
    cabecera.addEventListener('click', () => {
      presupuestoAbierto = presupuestoAbierto === cabecera.dataset.id ? null : cabecera.dataset.id;
      mostrarPresupuesto();
    });
  });

  if (!presupuestoAbierto) return;

  // ----- Editar -----
  document.getElementById('pr-guardar').addEventListener('click', () => {
    const tope = leerMonto(document.getElementById('pr-ed-tope').value.replace('.', ','));
    if (tope <= 0) { error.textContent = 'El tope tiene que ser mayor a cero'; return; }

    actualizar('presupuestos', presupuestoAbierto, { tope: aCentavos(tope) });
    presupuestoAbierto = null;
    mostrarPresupuesto();
    avisoGuardado('GUARDADO');
  });

  // ----- Borrar (pide un segundo toque) -----
  const botonBorrar = document.getElementById('pr-borrar');
  botonBorrar.addEventListener('click', () => {
    if (!botonBorrar.dataset.confirmado) {
      botonBorrar.dataset.confirmado = 'si';
      botonBorrar.textContent = '¿Seguro? Tocá de nuevo';
      return;
    }
    borrar('presupuestos', presupuestoAbierto);
    presupuestoAbierto = null;
    mostrarPresupuesto();
    avisoGuardado('TOPE BORRADO');
  });
}