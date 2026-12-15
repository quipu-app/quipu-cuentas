// ===== Quipu Cuentas: cuentas compartidas =====
// Una cuenta compartida (ej. "Casa" o "Viaje a Bariloche") tiene sus propios integrantes
// y sus propias categorías. Vive dentro de la tecla Cuentas, debajo de las cuentas personales.

let compartidaAbierta = null;      // id de la cuenta compartida que se está viendo
let categoriaCompEditando = null;  // id de la categoría compartida abierta para editar
let mesCompartida = null;          // mes que se está viendo en la compartida, 'AAAA-MM'

// Categorías con las que arranca toda cuenta compartida (después se editan)
const CATEGORIAS_COMPARTIDA_INICIALES = [
  ['Súper', '#E8743B'],
  ['Servicios', '#6AAAD0'],
  ['Salidas', '#9B6BC9'],
  ['Otros', '#9C9EA6']
];

// Colores para las iniciales de quienes no tienen foto (se reparten en orden)
const COLORES_INTEGRANTES = ['#E8743B', '#1D9E75', '#9B6BC9', '#D4537E', '#2B59C3', '#8C5843'];

// ---------- Datos ----------

// Tu perfil necesita un id fijo: es lo que te identifica en cada cuenta compartida
function idDeMiPerfil() {
  const perfil = estado.ajustes.perfil || {};
  if (!perfil.id) {
    estado.ajustes.perfil = { ...perfil, id: nuevoId() };
    guardarDatos();
  }
  return estado.ajustes.perfil.id;
}

// ¿Este integrante soy yo?
function esYo(integrante) {
  const perfil = estado.ajustes.perfil || {};
  return !!perfil.id && integrante.id === perfil.id;
}

// Nombre y foto a mostrar: los tuyos salen siempre de tu perfil actual
function datosIntegrante(integrante) {
  if (esYo(integrante)) {
    const perfil = estado.ajustes.perfil;
    return { nombre: perfil.nombre, foto: perfil.foto || null };
  }
  return { nombre: integrante.nombre, foto: integrante.foto || null };
}

function crearCompartida(nombre) {
  const perfil = estado.ajustes.perfil;
  return crear('compartidas', {
    nombre,
    integrantes: [{ id: idDeMiPerfil(), nombre: perfil.nombre, foto: perfil.foto || null, unido: ahora() }],
    categorias: CATEGORIAS_COMPARTIDA_INICIALES.map(([n, color]) => ({ id: nuevoId(), nombre: n, color }))
  });
}

// (si cambia el nombre, las categorías o el pozo, se anota cuándo, para saber qué es lo más nuevo al compartir)
function guardarEnCompartida(id, cambios) {
  if ('nombre' in cambios || 'categorias' in cambios || 'pozo' in cambios) cambios = { ...cambios, info_modificado: ahora() };
  actualizar('compartidas', id, cambios);
}

// ---------- Gastos de una compartida ----------

// Reparte un total (en centavos) en partes iguales; los centavos que sobran van a los primeros
function partesIguales(total, cantidad) {
  const base = Math.floor(total / cantidad);
  let resto = total - base * cantidad;
  return Array.from({ length: cantidad }, () => base + (resto-- > 0 ? 1 : 0));
}

// Gastos de una compartida, del más nuevo al más viejo
function gastosDeCompartida(id) {
  return listar('gastos_compartidos')
    .filter(g => g.compartida_id === id)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado.localeCompare(a.creado));
}

// Busca un integrante; si ya no está en la compartida, usa el nombre que quedó guardado en el gasto
function integranteDelPago(comp, pago) {
  if (pago.integrante_id === 'pozo') return { id: 'pozo', nombre: 'Pozo', foto: null };
  return comp.integrantes.find(i => i.id === pago.integrante_id)
    || { id: pago.integrante_id, nombre: pago.nombre || 'Ex integrante', foto: null };
}

// Cómo se pagó, en palabras: "Pagó Lu", "A medias entre 2", "Eric $10.000 · Lu $5.000"
function descripcionPago(comp, gasto) {
  const nombre = (pago) => {
    const integrante = integranteDelPago(comp, pago);
    return esYo(integrante) ? 'vos' : datosIntegrante(integrante).nombre;
  };
  if (gasto.forma === 'pozo') return 'Del pozo';
  if (gasto.forma === 'uno') return 'Pagó ' + nombre(gasto.pagos[0]);
  if (gasto.forma === 'medias') return 'A medias entre ' + gasto.pagos.length;
  return gasto.pagos.map(p => nombre(p) + ' ' + formatearMonto(p.monto)).join(' · ');
}

// ---------- El pozo de una compartida ----------
// Un pozo es plata que juntan entre todos (por ejemplo, para un viaje), con una meta opcional.
// Los aportes suman al pozo y los gastos "del pozo" se pagan con esa plata.

const COLOR_POZO = '#EFC13F';

function aportesDeCompartida(id) {
  return listar('aportes_pozo')
    .filter(a => a.compartida_id === id)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado.localeCompare(a.creado));
}

// Cuánto se juntó, cuánto se gastó del pozo y cuánto queda (todo en centavos, desde que se armó)
function estadoDelPozo(comp) {
  const aportes = aportesDeCompartida(comp.id);
  const juntado = aportes.reduce((suma, a) => suma + a.monto, 0);
  const gastado = gastosDeCompartida(comp.id)
    .filter(g => g.forma === 'pozo')
    .reduce((suma, g) => suma + g.monto, 0);
  const porPersona = new Map();
  aportes.forEach(a => porPersona.set(a.integrante_id, (porPersona.get(a.integrante_id) || 0) + a.monto));
  return { aportes, juntado, gastado, queda: juntado - gastado, porPersona };
}

// ---------- Tablero de una compartida ----------

// Color fijo de cada integrante (el mismo de su circulito), para los gráficos
function colorIntegrante(comp, integranteId) {
  if (integranteId === 'pozo') return COLOR_POZO;
  const posicion = comp.integrantes.findIndex(i => i.id === integranteId);
  return posicion < 0 ? '#9C9EA6' : COLORES_INTEGRANTES[posicion % COLORES_INTEGRANTES.length];
}

// Suma lo que puso cada uno y lo gastado en cada categoría (con lo que puso cada uno adentro)
function resumenDelMes(comp, gastosMes, aportesMes = []) {
  const porPersona = new Map();     // id del integrante -> centavos
  const porCategoria = new Map();   // id de categoría -> { nombre, color, total, personas }
  const nombresViejos = new Map();  // para quienes ya salieron de la compartida

  gastosMes.forEach(g => {
    const cat = comp.categorias.find(c => c.id === g.categoria_id)
      || { id: g.categoria_id, nombre: g.categoria_nombre, color: '#9C9EA6' };
    if (!porCategoria.has(cat.id)) {
      porCategoria.set(cat.id, { nombre: cat.nombre, color: cat.color, total: 0, personas: new Map() });
    }
    const categoria = porCategoria.get(cat.id);
    categoria.total += g.monto;
    g.pagos.forEach(p => {
      categoria.personas.set(p.integrante_id, (categoria.personas.get(p.integrante_id) || 0) + p.monto);
      if (p.integrante_id === 'pozo') return;   // lo pagó el pozo, no una persona
      porPersona.set(p.integrante_id, (porPersona.get(p.integrante_id) || 0) + p.monto);
      if (p.nombre) nombresViejos.set(p.integrante_id, p.nombre);
    });
  });

  // Lo que cada uno puso en el pozo este mes también es plata que puso
  aportesMes.forEach(a => {
    porPersona.set(a.integrante_id, (porPersona.get(a.integrante_id) || 0) + a.monto);
    if (a.nombre) nombresViejos.set(a.integrante_id, a.nombre);
  });

  // Todos los integrantes (aunque no hayan puesto nada) y quienes salieron pero pagaron algo
  const personas = comp.integrantes.map(i => ({ integrante: i, monto: porPersona.get(i.id) || 0 }));
  porPersona.forEach((monto, idPersona) => {
    if (!comp.integrantes.some(i => i.id === idPersona)) {
      personas.push({ integrante: { id: idPersona, nombre: nombresViejos.get(idPersona) || 'Ex integrante', foto: null }, monto });
    }
  });

  const categorias = [...porCategoria.values()].sort((a, b) => b.total - a.total);
  const total = categorias.reduce((suma, c) => suma + c.total, 0);
  return { personas, categorias, total };
}

// Una frase corta con cómo vienen: "Van parejos", "Lu puso $3.000 más este mes"
function fraseParejos(personas) {
  const conPlata = [...personas].sort((a, b) => b.monto - a.monto);
  if (conPlata.length < 2) return '';
  const nombre = (p) => esYo(p.integrante) ? 'Vos' : datosIntegrante(p.integrante).nombre;
  if (conPlata.length === 2) {
    const diferencia = conPlata[0].monto - conPlata[1].monto;
    if (diferencia === 0) return 'Van parejos este mes';
    return esYo(conPlata[0].integrante)
      ? 'Pusiste ' + formatearMonto(diferencia) + ' más este mes'
      : nombre(conPlata[0]) + ' puso ' + formatearMonto(diferencia) + ' más este mes';
  }
  if (conPlata[0].monto === conPlata[conPlata.length - 1].monto) return 'Van parejos este mes';
  return 'Quien más puso este mes: ' + nombre(conPlata[0]);
}

// ---------- Dibujitos ----------

// Circulito con la foto, o con la inicial sobre un color si no hay foto
function avatarIntegrante(integrante, posicion, tamano = 34) {
  if (integrante.id === 'pozo') {
    return `<span class="avatar" style="width:${tamano}px;height:${tamano}px;font-size:${Math.round(tamano * 0.4)}px;background:${COLOR_POZO};color:#14213d">$</span>`;
  }
  const { nombre, foto } = datosIntegrante(integrante);
  const estilo = `width:${tamano}px;height:${tamano}px;font-size:${Math.round(tamano * 0.45)}px`;
  if (foto) return `<span class="avatar" style="${estilo}"><img src="${foto}" alt=""></span>`;
  const color = COLORES_INTEGRANTES[posicion % COLORES_INTEGRANTES.length];
  const inicial = (nombre || '?').trim().charAt(0).toUpperCase();
  return `<span class="avatar" style="${estilo};background:${color}">${escapar(inicial)}</span>`;
}

// ---------- En la pantalla de Cuentas ----------

// Bloque que va debajo del total de las cuentas personales
function bloqueCompartidas() {
  compartidaAbierta = null;   // estás en Cuentas: ninguna compartida abierta
  const compartidas = listar('compartidas');
  return `
    <div class="subtitulo">Compartidas</div>
    <div class="dato-meta">Para gastos en común: la casa, un viaje, un regalo entre varios.</div>
    <div class="lista-cuentas">
      ${compartidas.map(c => `
        <button class="fila-cuenta fila-compartida" data-compartida="${c.id}">
          <span>${escapar(c.nombre)}${c.sin_ver ? ` <span class="globito">${c.sin_ver} nueva${c.sin_ver > 1 ? 's' : ''}</span>` : ''}</span>
          <span class="avatares">${c.integrantes.slice(0, 4).map((i, n) => avatarIntegrante(i, n, 24)).join('')}</span>
        </button>`).join('')}
    </div>
    <div class="nueva-cat" id="co-form" hidden>
      <input id="co-nombre" placeholder="Nombre (ej. Casa, Viaje a Bariloche)" maxlength="24" autocomplete="off">
      <button class="btn-chico" id="co-crear">Crear</button>
    </div>
    <div class="nueva-cat" id="co-form-unirse" hidden>
      <input id="co-codigo-unirse" placeholder="Código (ej. K7M4-QX2P)" maxlength="12" autocomplete="off" autocapitalize="characters">
      <button class="btn-chico" id="co-unirse">Unirme</button>
    </div>
    <div class="fila-botones" style="justify-content:flex-start">
      <button class="btn-chico" id="co-nueva">+ Compartida</button>
      <button class="btn-chico" id="co-abrir-unirse">Unirme con código</button>
    </div>`;
}

// Le da vida al bloque de compartidas (se llama al final de mostrarCuentas)
function enlazarCompartidas(error) {
  document.getElementById('co-nueva').addEventListener('click', () => {
    // Sin perfil no se sabe quién sos: primero hay que crearlo
    const perfil = estado.ajustes.perfil || {};
    if (!perfil.nombre) {
      editandoPerfil = true;
      mostrarAjustes();
      document.getElementById('aj-error').textContent = 'Primero creá tu perfil: con tu nombre y tu foto se firman los gastos compartidos';
      return;
    }
    const form = document.getElementById('co-form');
    form.hidden = !form.hidden;
    if (!form.hidden) document.getElementById('co-nombre').focus();
  });

  document.getElementById('co-crear').addEventListener('click', () => {
    const nombre = document.getElementById('co-nombre').value.trim();
    if (!nombre) { error.textContent = 'Poné un nombre para la cuenta compartida'; return; }
    const repetida = listar('compartidas').some(c => c.nombre.toLowerCase() === nombre.toLowerCase());
    if (repetida) { error.textContent = 'Ya hay una compartida con ese nombre'; return; }

    const nueva = crearCompartida(nombre);
    mostrarCompartida(nueva.id);
    avisoGuardado('COMPARTIDA CREADA');
  });

  document.querySelectorAll('.fila-compartida').forEach(fila => {
    fila.addEventListener('click', () => mostrarCompartida(fila.dataset.compartida));
  });
  
  // Sumarse a la compartida de otra persona con su código
  document.getElementById('co-abrir-unirse').addEventListener('click', () => {
    const perfil = estado.ajustes.perfil || {};
    if (!perfil.nombre) {
      editandoPerfil = true;
      mostrarAjustes();
      document.getElementById('aj-error').textContent = 'Primero creá tu perfil: así los demás ven quién sos';
      return;
    }
    const form = document.getElementById('co-form-unirse');
    form.hidden = !form.hidden;
    if (!form.hidden) document.getElementById('co-codigo-unirse').focus();
  });

  document.getElementById('co-unirse').addEventListener('click', async () => {
    const boton = document.getElementById('co-unirse');
    boton.disabled = true;
    boton.textContent = 'Buscando...';
    try {
      const id = await unirseConCodigo(document.getElementById('co-codigo-unirse').value);
      mostrarCompartida(id);
      avisoGuardado('TE SUMASTE');
    } catch (e) {
      error.textContent = NUBE.mensaje(e);
      boton.disabled = false;
      boton.textContent = 'Unirme';
    }
  });
}

// ---------- Pantalla de una cuenta compartida ----------

function mostrarCompartida(id, opciones = {}) {
  const comp = buscar('compartidas', id);
  if (!comp) { mostrarCuentas(); return; }
  const recienAbierta = compartidaAbierta !== id;   // si venís de Cuentas, arranca desde arriba
  compartidaAbierta = id;
  categoriaCompEditando = null;
  if (recienAbierta || !mesCompartida) mesCompartida = mesActual();
  const gastos = gastosDeCompartida(id).filter(g => g.fecha.startsWith(mesCompartida));
  const pozo = comp.pozo ? estadoDelPozo(comp) : null;
  const aportesMes = pozo ? pozo.aportes.filter(a => a.fecha.startsWith(mesCompartida)) : [];
  const resumen = resumenDelMes(comp, gastos, aportesMes);
  const mayorPersona = Math.max(1, ...resumen.personas.map(p => p.monto));
  const mayorCategoria = Math.max(1, ...resumen.categorias.map(c => c.total));
  const frase = fraseParejos(resumen.personas);
  const yo = comp.integrantes.find(esYo) || comp.integrantes[0];

  const pantalla = document.getElementById('pantalla');
  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="titulo-pantalla">
        <span>${escapar(comp.nombre)}</span>
        <button class="btn-chico" id="co-volver">← Cuentas</button>
      </div>

      <div class="selector-mes">
        <button class="flecha" id="co-mes-anterior">◀</button>
        <span>${nombreMes(mesCompartida)}</span>
        <button class="flecha" id="co-mes-siguiente">▶</button>
      </div>

      ${resumen.total > 0 || aportesMes.length > 0 ? `
      <div class="fila-total">
        <span>Gastaron en total</span>
        <span>${formatearMonto(resumen.total)}</span>
      </div>

      <div class="subtitulo">Lo que puso cada uno</div>
      <div class="lista-puso">
        ${resumen.personas.map((p, n) => `
          <div class="fila-puso">
            ${avatarIntegrante(p.integrante, Math.max(0, comp.integrantes.indexOf(p.integrante)), 28)}
            <span class="nombre-puso">${esYo(p.integrante) ? 'Vos' : escapar(datosIntegrante(p.integrante).nombre)}</span>
            <span class="barra-puso"><span style="width:${Math.round(p.monto / mayorPersona * 100)}%; background:${colorIntegrante(comp, p.integrante.id)}"></span></span>
            <b>${formatearMonto(p.monto)}</b>
          </div>`).join('')}
      </div>
      ${frase ? `<div class="frase-parejos">${escapar(frase)}</div>` : ''}

      <div class="subtitulo">Por categoría</div>
      <div class="lista-cat-comp">
        ${resumen.categorias.map(c => `
          <div class="cat-comp">
            <div class="cabeza-cat">
              <span><span class="punto" style="display:inline-block;background:${c.color}"></span> ${escapar(c.nombre)}</span>
              <span>${formatearMonto(c.total)}</span>
            </div>
            <div class="barra-apilada" style="width:${Math.max(8, Math.round(c.total / mayorCategoria * 100))}%">
              ${[...c.personas.entries()].filter(([, monto]) => monto > 0).map(([idPersona, monto]) =>
                `<span style="width:${monto / c.total * 100}%; background:${colorIntegrante(comp, idPersona)}"></span>`).join('')}
            </div>
          </div>`).join('')}
      </div>
      <div class="leyenda-personas">
        ${resumen.personas.filter(p => p.monto > 0).map(p => `
          <span><i style="background:${colorIntegrante(comp, p.integrante.id)}"></i>${esYo(p.integrante) ? 'Vos' : escapar(datosIntegrante(p.integrante).nombre)}</span>`).join('')}
        ${gastos.some(g => g.forma === 'pozo') ? `<span><i style="background:${COLOR_POZO}"></i>Pozo</span>` : ''}
      </div>` : ''}

      <div class="subtitulo">Pozo</div>
      ${pozo ? `
      <div class="tarjeta-meta ${comp.pozo.meta && pozo.juntado >= comp.pozo.meta ? 'cumplida' : ''}">
        <span class="fila-meta"><span>${escapar(comp.pozo.nombre || 'Pozo')}</span><span>${comp.pozo.meta ? Math.min(100, Math.round(pozo.juntado / comp.pozo.meta * 100)) + '%' : ''}</span></span>
        ${comp.pozo.meta ? `<span class="barra-meta"><span style="width:${Math.min(100, Math.round(pozo.juntado / comp.pozo.meta * 100))}%; background:${COLOR_POZO}"></span></span>` : ''}
        <span class="dato-meta">Juntaron ${formatearMonto(pozo.juntado)}${comp.pozo.meta ? ' de ' + formatearMonto(comp.pozo.meta) : ''}${pozo.gastado > 0 ? ' · gastaron ' + formatearMonto(pozo.gastado) : ''}</span>
        <span class="fila-meta"><span>Queda en el pozo</span><span class="${pozo.queda < 0 ? 'negativo' : ''}">${formatearMonto(pozo.queda)}</span></span>
        <div class="aportes-personas">
          ${comp.integrantes.map((i, n) => `
            <span class="aporte-persona">${avatarIntegrante(i, n, 24)}<b>${formatearMonto(pozo.porPersona.get(i.id) || 0)}</b></span>`).join('')}
        </div>
      </div>
      <div class="fila-botones" style="justify-content:flex-start">
        <button class="btn-chico" id="co-nuevo-aporte">+ Aporte</button>
        <button class="btn-chico" id="co-editar-pozo">Editar pozo</button>
      </div>` : `
      <div class="dato-meta">¿Juntan plata para algo, como un viaje? Armá un pozo con una meta y cada uno va poniendo.</div>
      <div class="fila-botones" style="justify-content:flex-start">
        <button class="btn-chico" id="co-editar-pozo">+ Armar pozo</button>
      </div>`}
      <div class="nueva-cat" id="co-form-pozo" hidden>
        <input id="co-nombre-pozo" placeholder="¿Para qué es? (ej. Viaje a Bariloche)" maxlength="30" autocomplete="off" value="${escapar(comp.pozo ? comp.pozo.nombre || '' : '')}">
        <input id="co-meta-pozo" inputmode="decimal" placeholder="Meta en $ (opcional)" autocomplete="off" value="${comp.pozo && comp.pozo.meta ? aPesos(comp.pozo.meta).toLocaleString('es-AR') : ''}">
        <div class="fila-botones">
          ${comp.pozo ? '<button class="btn-chico btn-peligro" id="co-borrar-pozo">Borrar pozo</button>' : ''}
          <button class="btn-chico" id="co-guardar-pozo">${comp.pozo ? 'Guardar' : 'Armar pozo'}</button>
        </div>
      </div>
      <div class="nueva-cat" id="co-form-aporte" hidden>
        <input id="co-monto-aporte" class="monto" inputmode="decimal" placeholder="$ 0" autocomplete="off">
        <b>¿Quién lo puso?</b>
        <div class="lista-integrantes">
          ${comp.integrantes.map((i, n) => `
            <button class="integrante pagador ${i.id === yo.id ? 'elegido' : ''}" data-aportante="${i.id}">
              ${avatarIntegrante(i, n, 36)}
              <span>${esYo(i) ? 'Vos' : escapar(datosIntegrante(i).nombre)}</span>
            </button>`).join('')}
        </div>
        <label>Fecha <input id="co-fecha-aporte" type="date" value="${hoyTexto()}"></label>
        <button class="btn-chico" id="co-guardar-aporte">Guardar aporte</button>
      </div>
      ${aportesMes.length > 0 ? `
      <div class="lista-movs">
        ${aportesMes.map(a => {
          const integrante = comp.integrantes.find(i => i.id === a.integrante_id) || { id: a.integrante_id, nombre: a.nombre || 'Ex integrante', foto: null };
          return `
          <button class="fila-mov" data-aporte="${a.id}">
            <span class="avatares">${avatarIntegrante(integrante, Math.max(0, comp.integrantes.indexOf(integrante)), 22)}</span>
            <span class="info"><b>Aporte al pozo</b><small>${fechaCorta(a.fecha)} · ${esYo(integrante) ? 'vos' : escapar(datosIntegrante(integrante).nombre)}</small></span>
            <span class="importe positivo">+${formatearMonto(a.monto)}</span>
          </button>`;
        }).join('')}
      </div>` : ''}
      <div class="nueva-cat" id="co-caja-aporte" hidden>
        <b id="co-aporte-elegido"></b>
        <div class="fila-botones">
          <button class="btn-chico" id="co-cerrar-aporte">Cerrar</button>
          <button class="btn-chico btn-peligro" id="co-borrar-aporte">Borrar aporte</button>
        </div>
      </div>

      <div class="subtitulo">Gastos</div>
      <div class="fila-botones" style="justify-content:flex-start">
        <button class="btn-chico" id="co-nuevo-gasto">+ Gasto</button>
      </div>
      <div class="nueva-cat" id="co-form-gasto" hidden>
        <input id="co-monto" class="monto" inputmode="decimal" placeholder="$ 0" autocomplete="off">
        <select id="co-categoria-gasto">
          ${comp.categorias.map(c => `<option value="${c.id}">${escapar(c.nombre)}</option>`).join('')}
        </select>
        <label>Fecha <input id="co-fecha-gasto" type="date" value="${hoyTexto()}"></label>
        <input id="co-nota-gasto" placeholder="Nota (opcional)" maxlength="40" autocomplete="off">
        <b>¿Cómo se pagó?</b>
        <div class="fila-tipo">
          <button class="btn-tipo" data-forma="uno">Uno solo</button>
          <button class="btn-tipo activo" data-forma="medias">A medias</button>
          <button class="btn-tipo" data-forma="mano">A mano</button>
          ${pozo ? '<button class="btn-tipo" data-forma="pozo">Del pozo</button>' : ''}
        </div>
        <div class="lista-integrantes" id="co-pago-uno" hidden>
          ${comp.integrantes.map((i, n) => `
            <button class="integrante pagador ${i.id === yo.id ? 'elegido' : ''}" data-pagador="${i.id}">
              ${avatarIntegrante(i, n, 36)}
              <span>${esYo(i) ? 'Vos' : escapar(datosIntegrante(i).nombre)}</span>
            </button>`).join('')}
        </div>
        <div class="dato-meta" id="co-pago-medias"></div>
        <div class="lista-partes" id="co-pago-mano" hidden>
          ${comp.integrantes.map((i, n) => `
            <label class="fila-parte">
              ${avatarIntegrante(i, n, 28)}
              <span class="nombre-parte">${esYo(i) ? 'Vos' : escapar(datosIntegrante(i).nombre)}</span>
              <input data-parte="${i.id}" inputmode="decimal" placeholder="$ 0" autocomplete="off">
            </label>`).join('')}
        </div>
        <div class="dato-meta" id="co-resto-mano"></div>
        <div class="dato-meta" id="co-pago-pozo" hidden></div>
        <button class="btn-chico" id="co-guardar-gasto">Guardar gasto</button>
      </div>
      <div class="lista-movs">
        ${gastos.length === 0 ? '<div class="vacio">No hay gastos en este mes</div>' : ''}
        ${gastos.slice(0, 40).map(g => `
          <button class="fila-mov" data-gasto="${g.id}">
            <span class="avatares">${g.pagos.map(p => {
              const integrante = integranteDelPago(comp, p);
              return avatarIntegrante(integrante, Math.max(0, comp.integrantes.indexOf(integrante)), 22);
            }).join('')}</span>
            <span class="info">
              <b>${escapar((comp.categorias.find(c => c.id === g.categoria_id) || { nombre: g.categoria_nombre }).nombre)}</b>
              <small>${fechaCorta(g.fecha)} · ${escapar(descripcionPago(comp, g))}${g.nota ? ' · ' + escapar(g.nota) : ''}</small>
            </span>
            <span class="importe">${formatearMonto(g.monto)}</span>
          </button>`).join('')}
      </div>
      <div class="nueva-cat" id="co-caja-gasto" hidden>
        <b id="co-gasto-elegido"></b>
        <span class="dato-meta" id="co-gasto-detalle"></span>
        <div class="fila-botones">
          <button class="btn-chico" id="co-cerrar-gasto">Cerrar</button>
          <button class="btn-chico btn-peligro" id="co-borrar-gasto">Borrar gasto</button>
        </div>
      </div>

      <div class="subtitulo">Integrantes</div>
      <div class="lista-integrantes">
        ${comp.integrantes.map((i, n) => `
          <button class="integrante" data-integrante="${i.id}">
            ${avatarIntegrante(i, n, 40)}
            <span>${esYo(i) ? 'Vos' : escapar(datosIntegrante(i).nombre)}</span>
          </button>`).join('')}
      </div>
      <div class="nueva-cat" id="co-form-integrante" hidden>
        <input id="co-nombre-integrante" placeholder="Nombre de quien no tiene la app" maxlength="20" autocomplete="off">
        <button class="btn-chico" id="co-agregar-integrante">Agregar</button>
      </div>
      <div class="nueva-cat" id="co-caja-integrante" hidden>
        <b id="co-integrante-elegido"></b>
        <div class="fila-botones">
          <button class="btn-chico" id="co-cerrar-integrante">Cancelar</button>
          <button class="btn-chico btn-peligro" id="co-quitar-integrante">Quitar</button>
        </div>
      </div>
      <div class="fila-botones" style="justify-content:flex-start">
        <button class="btn-chico" id="co-nuevo-integrante">+ A mano</button>
      </div>
            <div class="dato-meta">"+ A mano" es para quien no tiene la app: lo que pagó lo cargás vos.</div>

      <div class="subtitulo">Compartir</div>
      ${comp.codigo ? `
      <div class="tarjeta-codigo">
        <span class="dato-meta">Código de esta compartida</span>
        <b class="codigo-grande">${NUBE.lindo(comp.codigo)}</b>
        <span class="dato-meta" id="co-estado-nube">${comp.sincronizado ? 'Sincronizado a las ' + new Date(comp.sincronizado).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : 'Sincronizando...'}</span>
      </div>
      <div class="fila-botones" style="justify-content:flex-start">
        <button class="btn-chico" id="co-copiar-codigo">Pasar código</button>
        <button class="btn-chico" id="co-sincronizar">Sincronizar ahora</button>
      </div>
      <div class="dato-meta">Quien quieras sumar pone este código en Cuentas → "Unirme con código", y desde su celu ve y carga lo mismo que vos.</div>` : `
      <div class="dato-meta">Generá un código y pasáselo a los demás: con él se suman desde su celu, sin usuario ni contraseña.</div>
      <div class="fila-botones" style="justify-content:flex-start">
        <button class="btn-chico" id="co-generar-codigo">Generar código</button>
      </div>`}

      <div class="subtitulo">Categorías</div>
      <div class="lista-cuentas">
        ${comp.categorias.map(c => `
          <button class="fila-cuenta" data-categoria="${c.id}">
            <span><span class="punto" style="display:inline-block;background:${c.color}"></span> ${escapar(c.nombre)}</span>
            <span>✎</span>
          </button>`).join('')}
      </div>
      <div class="nueva-cat" id="co-form-categoria" hidden>
        <input id="co-nombre-categoria" placeholder="Nombre (ej. Gas, Alquiler)" maxlength="20" autocomplete="off">
        <div class="colores" id="co-colores-nueva">${botonesColores(COLORES_CATEGORIA[0])}</div>
        <button class="btn-chico" id="co-crear-categoria">Crear</button>
      </div>
      <div class="nueva-cat" id="co-form-editar-categoria" hidden>
        <input id="co-renombre-categoria" maxlength="20" autocomplete="off">
        <div class="colores" id="co-colores-editar"></div>
        <div class="fila-botones">
          <button class="btn-chico btn-peligro" id="co-borrar-categoria">Borrar</button>
          <button class="btn-chico" id="co-guardar-categoria">Guardar</button>
        </div>
      </div>
      <div class="fila-botones" style="justify-content:flex-start">
        <button class="btn-chico" id="co-nueva-categoria">+ Categoría</button>
      </div>

      <div class="subtitulo">Esta compartida</div>
      <div class="nueva-cat" id="co-form-renombrar" hidden>
        <input id="co-renombre" maxlength="24" autocomplete="off" value="${escapar(comp.nombre)}">
        <button class="btn-chico" id="co-guardar-nombre">Guardar</button>
      </div>
      <div class="fila-botones" style="justify-content:flex-start">
        <button class="btn-chico" id="co-renombrar">Cambiar nombre</button>
        <button class="btn-chico btn-peligro" id="co-borrar">Borrar compartida</button>
      </div>

      <div id="co-error" class="error"></div>
    </div>`;

  if (recienAbierta) pantalla.scrollTop = 0;
  
  // Compartida con código: se sincroniza con la nube (salvo que este dibujo venga justo de sincronizar)
  if (comp.codigo && !opciones.desdeNube) programarSincronizacion(id);

  const error = document.getElementById('co-error');
  // Abre una caja y cierra las demás, para que no se amontonen
  const cajas = ['co-form-pozo', 'co-form-aporte', 'co-caja-aporte', 'co-form-gasto', 'co-caja-gasto', 'co-form-integrante', 'co-caja-integrante', 'co-form-categoria', 'co-form-editar-categoria', 'co-form-renombrar'];
  function abrirCaja(idCaja) {
    cajas.forEach(otra => {
      const caja = document.getElementById(otra);
      caja.hidden = otra === idCaja ? !caja.hidden : true;
    });
    error.textContent = '';
  }

  document.getElementById('co-volver').addEventListener('click', () => mostrarCuentas());
  // ----- Compartir con código -----
  const botonGenerar = document.getElementById('co-generar-codigo');
  if (botonGenerar) {
    botonGenerar.addEventListener('click', async () => {
      botonGenerar.disabled = true;
      botonGenerar.textContent = 'Generando...';
      try {
        await compartirEnNube(id);
        mostrarCompartida(id, { desdeNube: true });
        avisoGuardado('CODIGO LISTO');
      } catch (e) {
        error.textContent = NUBE.mensaje(e);
        botonGenerar.disabled = false;
        botonGenerar.textContent = 'Generar código';
      }
    });
  }

  const botonCopiar = document.getElementById('co-copiar-codigo');
  if (botonCopiar) {
    botonCopiar.addEventListener('click', async () => {
      const texto = 'Sumate a "' + comp.nombre + '" en Quipu Cuentas con el código ' + NUBE.lindo(comp.codigo);
      try {
        if (navigator.share) await navigator.share({ text: texto });
        else { await navigator.clipboard.writeText(NUBE.lindo(comp.codigo)); avisoGuardado('CODIGO COPIADO'); }
      } catch (e) { /* si se cierra la ventana de compartir, no pasa nada */ }
    });
    document.getElementById('co-sincronizar').addEventListener('click', () => {
      document.getElementById('co-estado-nube').textContent = 'Sincronizando...';
      sincronizarYMostrar(id);
    });
  }
  // ----- Cambiar de mes -----
  document.getElementById('co-mes-anterior').addEventListener('click', () => {
    mesCompartida = moverMes(mesCompartida, -1);
    mostrarCompartida(id);
  });
  document.getElementById('co-mes-siguiente').addEventListener('click', () => {
    mesCompartida = moverMes(mesCompartida, 1);
    mostrarCompartida(id);
  });

  // ----- Pozo -----
  document.getElementById('co-editar-pozo').addEventListener('click', () => {
    abrirCaja('co-form-pozo');
    document.getElementById('co-nombre-pozo').focus();
  });

  document.getElementById('co-guardar-pozo').addEventListener('click', () => {
    const nombre = document.getElementById('co-nombre-pozo').value.trim();
    const textoMeta = document.getElementById('co-meta-pozo').value.trim();
    const meta = textoMeta ? aCentavos(leerMonto(textoMeta)) : 0;
    if (textoMeta && meta <= 0) { error.textContent = 'La meta tiene que ser un monto mayor a cero'; return; }
    const habiaPozo = !!comp.pozo;
    guardarEnCompartida(id, { pozo: { nombre: nombre || 'Pozo', meta, creado: comp.pozo ? comp.pozo.creado : ahora() } });
    mostrarCompartida(id);
    avisoGuardado(habiaPozo ? 'POZO GUARDADO' : 'POZO ARMADO');
  });

  const botonBorrarPozo = document.getElementById('co-borrar-pozo');
  if (botonBorrarPozo) {
    conConfirmacion(botonBorrarPozo, '¿Seguro? Tocá de nuevo', () => {
      // Se borran también sus aportes; los gastos que se pagaron del pozo quedan registrados
      pozo.aportes.forEach(a => borrar('aportes_pozo', a.id));
      guardarEnCompartida(id, { pozo: null });
      mostrarCompartida(id);
      avisoGuardado('POZO BORRADO');
    });
  }

  let aportante = yo.id;
  let aporteElegido = null;
  const botonAporte = document.getElementById('co-nuevo-aporte');
  if (botonAporte) {
    botonAporte.addEventListener('click', () => {
      abrirCaja('co-form-aporte');
      document.getElementById('co-monto-aporte').focus();
    });
    pantalla.querySelectorAll('[data-aportante]').forEach(boton => {
      boton.addEventListener('click', () => {
        aportante = boton.dataset.aportante;
        pantalla.querySelectorAll('[data-aportante]').forEach(b => b.classList.toggle('elegido', b.dataset.aportante === aportante));
      });
    });
    document.getElementById('co-guardar-aporte').addEventListener('click', () => {
      const monto = aCentavos(leerMonto(document.getElementById('co-monto-aporte').value));
      if (monto <= 0) { error.textContent = 'Poné cuánto puso'; return; }
      const fecha = document.getElementById('co-fecha-aporte').value || hoyTexto();
      const quien = comp.integrantes.find(i => i.id === aportante);
      crear('aportes_pozo', {
        compartida_id: id,
        integrante_id: aportante,
        nombre: datosIntegrante(quien).nombre,
        monto,
        fecha,
        cargado_por: idDeMiPerfil()
      });
      mesCompartida = fecha.slice(0, 7);
      mostrarCompartida(id);
      const nuevo = estadoDelPozo(buscar('compartidas', id));
      avisoGuardado(comp.pozo.meta && nuevo.juntado >= comp.pozo.meta ? 'META CUMPLIDA' : 'APORTE GUARDADO');
    });
  }

  pantalla.querySelectorAll('[data-aporte]').forEach(fila => {
    fila.addEventListener('click', () => {
      const aporte = pozo.aportes.find(a => a.id === fila.dataset.aporte);
      aporteElegido = aporte.id;
      document.getElementById('co-aporte-elegido').textContent = 'Aporte de ' + formatearMonto(aporte.monto) + ' del ' + fechaCorta(aporte.fecha);
      const borrarAporte = document.getElementById('co-borrar-aporte');
      borrarAporte.textContent = 'Borrar aporte';
      delete borrarAporte.dataset.confirmado;
      if (document.getElementById('co-caja-aporte').hidden) abrirCaja('co-caja-aporte');
    });
  });
  document.getElementById('co-cerrar-aporte').addEventListener('click', () => abrirCaja(null));
  conConfirmacion(document.getElementById('co-borrar-aporte'), '¿Seguro? Tocá de nuevo', () => {
    borrar('aportes_pozo', aporteElegido);
    mostrarCompartida(id);
    avisoGuardado('APORTE BORRADO');
  });

  // ----- Gastos -----
  let formaPago = 'medias';     // 'uno', 'medias' o 'mano'
  let pagadorUno = yo.id;       // quién pagó, cuando lo pagó uno solo
  let gastoElegido = null;

  const montoGasto = () => aCentavos(leerMonto(document.getElementById('co-monto').value));
  const partesMano = () => [...pantalla.querySelectorAll('[data-parte]')]
    .map(campo => ({ integrante_id: campo.dataset.parte, monto: aCentavos(leerMonto(campo.value || '0')) }));

  // Muestra la parte del formulario que corresponde a la forma de pago elegida, con sus cuentas
  function actualizarReparto() {
    ['uno', 'medias', 'mano', 'pozo'].forEach(f => { document.getElementById('co-pago-' + f).hidden = f !== formaPago; });
    pantalla.querySelectorAll('[data-forma]').forEach(b => b.classList.toggle('activo', b.dataset.forma === formaPago));
    pantalla.querySelectorAll('[data-pagador]').forEach(b => b.classList.toggle('elegido', b.dataset.pagador === pagadorUno));

    const total = montoGasto();
    const cantidad = comp.integrantes.length;
    const textoMedias = document.getElementById('co-pago-medias');
    const textoResto = document.getElementById('co-resto-mano');
    textoMedias.textContent = '';
    textoResto.textContent = '';

    if (formaPago === 'medias') {
      if (cantidad < 2) textoMedias.textContent = 'Sumá al menos otro integrante para dividir a medias';
      else if (total > 0) textoMedias.textContent = formatearMonto(partesIguales(total, cantidad)[cantidad - 1]) + ' cada uno, entre ' + cantidad;
      else textoMedias.textContent = 'Se divide en partes iguales entre los ' + cantidad;
    }
    if (formaPago === 'pozo') {
      const textoPozo = document.getElementById('co-pago-pozo');
      textoPozo.textContent = 'En el pozo quedan ' + formatearMonto(pozo.queda)
        + (total > pozo.queda ? ' · no alcanza: va a quedar en negativo' : '');
    }
    if (formaPago === 'mano' && total > 0) {
      const puesto = partesMano().reduce((suma, p) => suma + p.monto, 0);
      textoResto.textContent = puesto === total ? 'Cierra justo'
        : puesto < total ? 'Faltan ' + formatearMonto(total - puesto)
        : 'Se pasa por ' + formatearMonto(puesto - total);
    }
  }

  document.getElementById('co-nuevo-gasto').addEventListener('click', () => {
    abrirCaja('co-form-gasto');
    actualizarReparto();
    document.getElementById('co-monto').focus();
  });

  pantalla.querySelectorAll('[data-forma]').forEach(boton => {
    boton.addEventListener('click', () => { formaPago = boton.dataset.forma; actualizarReparto(); });
  });
  pantalla.querySelectorAll('[data-pagador]').forEach(boton => {
    boton.addEventListener('click', () => { pagadorUno = boton.dataset.pagador; actualizarReparto(); });
  });
  document.getElementById('co-monto').addEventListener('input', actualizarReparto);
  pantalla.querySelectorAll('[data-parte]').forEach(campo => campo.addEventListener('input', actualizarReparto));

  document.getElementById('co-guardar-gasto').addEventListener('click', () => {
    const total = montoGasto();
    if (total <= 0) { error.textContent = 'Poné el monto del gasto'; return; }

    let pagos;
    if (formaPago === 'pozo') {
      pagos = [{ integrante_id: 'pozo', monto: total }];
    } else if (formaPago === 'uno') {
      pagos = [{ integrante_id: pagadorUno, monto: total }];
    } else if (formaPago === 'medias') {
      if (comp.integrantes.length < 2) { error.textContent = 'Para dividir a medias tiene que haber al menos dos integrantes'; return; }
      const partes = partesIguales(total, comp.integrantes.length);
      pagos = comp.integrantes.map((i, n) => ({ integrante_id: i.id, monto: partes[n] }));
    } else {
      pagos = partesMano().filter(p => p.monto > 0);
      const puesto = pagos.reduce((suma, p) => suma + p.monto, 0);
      if (puesto !== total) { error.textContent = 'Lo que puso cada uno tiene que sumar ' + formatearMonto(total); return; }
    }
    // Cada pago guarda también el nombre, por si esa persona después sale de la compartida
    pagos = pagos.map(p => ({ ...p, nombre: datosIntegrante(integranteDelPago(comp, p)).nombre }));

    const categoria = comp.categorias.find(c => c.id === document.getElementById('co-categoria-gasto').value);
    const fecha = document.getElementById('co-fecha-gasto').value || hoyTexto();
    mesCompartida = fecha.slice(0, 7);   // después de guardar se ve el mes del gasto
    crear('gastos_compartidos', {
      compartida_id: id,
      monto: total,
      categoria_id: categoria.id,
      categoria_nombre: categoria.nombre,
      fecha,
      nota: document.getElementById('co-nota-gasto').value.trim(),
      forma: formaPago,
      pagos,
      cargado_por: idDeMiPerfil()
    });
    mostrarCompartida(id);
    avisoGuardado('GASTO GUARDADO');
  });

  // Tocar un gasto: ver el detalle y poder borrarlo
  pantalla.querySelectorAll('[data-gasto]').forEach(fila => {
    fila.addEventListener('click', () => {
      const gasto = gastos.find(g => g.id === fila.dataset.gasto);
      gastoElegido = gasto.id;
      const quien = comp.integrantes.find(i => i.id === gasto.cargado_por);
      document.getElementById('co-gasto-elegido').textContent =
        (comp.categorias.find(c => c.id === gasto.categoria_id) || { nombre: gasto.categoria_nombre }).nombre + ' · ' + formatearMonto(gasto.monto);
      document.getElementById('co-gasto-detalle').textContent =
        descripcionPago(comp, gasto) + ' · cargado por ' + (quien ? (esYo(quien) ? 'vos' : datosIntegrante(quien).nombre) : 'alguien') + ' el ' + fechaCorta(gasto.creado.slice(0, 10));
      const borrarGasto = document.getElementById('co-borrar-gasto');
      borrarGasto.textContent = 'Borrar gasto';
      delete borrarGasto.dataset.confirmado;
      if (document.getElementById('co-caja-gasto').hidden) abrirCaja('co-caja-gasto');
    });
  });

  document.getElementById('co-cerrar-gasto').addEventListener('click', () => abrirCaja(null));
  conConfirmacion(document.getElementById('co-borrar-gasto'), '¿Seguro? Tocá de nuevo', () => {
    borrar('gastos_compartidos', gastoElegido);
    mostrarCompartida(id);
    avisoGuardado('GASTO BORRADO');
  });

  // ----- Integrantes -----
  document.getElementById('co-nuevo-integrante').addEventListener('click', () => {
    abrirCaja('co-form-integrante');
    document.getElementById('co-nombre-integrante').focus();
  });

  document.getElementById('co-agregar-integrante').addEventListener('click', () => {
    const nombre = document.getElementById('co-nombre-integrante').value.trim();
    if (!nombre) { error.textContent = 'Poné el nombre'; return; }
    const repetido = comp.integrantes.some(i => datosIntegrante(i).nombre.toLowerCase() === nombre.toLowerCase());
    if (repetido) { error.textContent = 'Ya hay alguien con ese nombre'; return; }

    guardarEnCompartida(id, {
      integrantes: [...comp.integrantes, { id: nuevoId(), nombre, foto: null, a_mano: true, unido: ahora(), modificado: ahora() }]
    });
    mostrarCompartida(id);
    avisoGuardado('INTEGRANTE SUMADO');
  });

  let integranteElegido = null;
  pantalla.querySelectorAll('.integrante[data-integrante]').forEach(boton => {
    boton.addEventListener('click', () => {
      const integrante = comp.integrantes.find(i => i.id === boton.dataset.integrante);
      if (esYo(integrante)) {
        error.textContent = 'Ese sos vos: tu nombre y tu foto se cambian en Ajustes';
        return;
      }
      integranteElegido = integrante.id;
      document.getElementById('co-integrante-elegido').textContent = '¿Quitar a ' + integrante.nombre + ' de ' + comp.nombre + '?';
      abrirCaja('co-caja-integrante');
    });
  });

  document.getElementById('co-cerrar-integrante').addEventListener('click', () => abrirCaja(null));
  document.getElementById('co-quitar-integrante').addEventListener('click', () => {
        const quitado = comp.integrantes.find(i => i.id === integranteElegido);
    guardarEnCompartida(id, {
      integrantes: comp.integrantes.filter(i => i.id !== integranteElegido),
      quitados: [...(comp.quitados || []), { id: quitado.id, nombre: quitado.nombre, modificado: ahora() }]
    });
    mostrarCompartida(id);
    avisoGuardado('INTEGRANTE QUITADO');
  });

  // ----- Categorías -----
  const categoriaRepetidaComp = (nombre, idPropio = null) =>
    comp.categorias.some(c => c.id !== idPropio && c.nombre.toLowerCase() === nombre.toLowerCase());

  enlazarColores(document.getElementById('co-colores-nueva'));
  document.getElementById('co-nueva-categoria').addEventListener('click', () => {
    abrirCaja('co-form-categoria');
    document.getElementById('co-nombre-categoria').focus();
  });

  document.getElementById('co-crear-categoria').addEventListener('click', () => {
    const nombre = document.getElementById('co-nombre-categoria').value.trim();
    if (!nombre) { error.textContent = 'Poné un nombre para la categoría'; return; }
    if (categoriaRepetidaComp(nombre)) { error.textContent = 'Esa categoría ya existe'; return; }
    const color = document.querySelector('#co-colores-nueva .color.elegido').dataset.color;

    guardarEnCompartida(id, { categorias: [...comp.categorias, { id: nuevoId(), nombre, color }] });
    mostrarCompartida(id);
    avisoGuardado('CATEGORIA CREADA');
  });

  pantalla.querySelectorAll('[data-categoria]').forEach(fila => {
    fila.addEventListener('click', () => {
      const cat = comp.categorias.find(c => c.id === fila.dataset.categoria);
      categoriaCompEditando = cat.id;
      document.getElementById('co-renombre-categoria').value = cat.nombre;
      const colores = document.getElementById('co-colores-editar');
      colores.innerHTML = botonesColores(cat.color);
      enlazarColores(colores);
      if (document.getElementById('co-form-editar-categoria').hidden) abrirCaja('co-form-editar-categoria');
      document.getElementById('co-renombre-categoria').focus();
    });
  });

  document.getElementById('co-guardar-categoria').addEventListener('click', () => {
    const nombre = document.getElementById('co-renombre-categoria').value.trim();
    if (!nombre) { error.textContent = 'El nombre no puede quedar vacío'; return; }
    if (categoriaRepetidaComp(nombre, categoriaCompEditando)) { error.textContent = 'Ya hay una categoría con ese nombre'; return; }
    const elegido = document.querySelector('#co-colores-editar .color.elegido');

    guardarEnCompartida(id, {
      categorias: comp.categorias.map(c => c.id === categoriaCompEditando
        ? { ...c, nombre, color: elegido ? elegido.dataset.color : c.color }
        : c)
    });
    mostrarCompartida(id);
    avisoGuardado('GUARDADO');
  });

  conConfirmacion(document.getElementById('co-borrar-categoria'), '¿Seguro? Tocá de nuevo', () => {
    if (comp.categorias.length <= 1) { error.textContent = 'Tiene que quedar al menos una categoría'; return; }
    guardarEnCompartida(id, { categorias: comp.categorias.filter(c => c.id !== categoriaCompEditando) });
    mostrarCompartida(id);
    avisoGuardado('CATEGORIA BORRADA');
  });

  // ----- Nombre y borrar la compartida -----
  document.getElementById('co-renombrar').addEventListener('click', () => {
    abrirCaja('co-form-renombrar');
    document.getElementById('co-renombre').focus();
  });

  document.getElementById('co-guardar-nombre').addEventListener('click', () => {
    const nombre = document.getElementById('co-renombre').value.trim();
    if (!nombre) { error.textContent = 'El nombre no puede quedar vacío'; return; }
    const repetida = listar('compartidas').some(c => c.id !== id && c.nombre.toLowerCase() === nombre.toLowerCase());
    if (repetida) { error.textContent = 'Ya hay una compartida con ese nombre'; return; }
    guardarEnCompartida(id, { nombre });
    mostrarCompartida(id);
    avisoGuardado('GUARDADO');
  });

  conConfirmacion(document.getElementById('co-borrar'), '¿Seguro? Tocá de nuevo', () => {
    borrar('compartidas', id);
    compartidaAbierta = null;
    mostrarCuentas();
    avisoGuardado('COMPARTIDA BORRADA');
  });
}
