// ===== Quipu Cuentas: cuentas compartidas =====
// Una cuenta compartida (ej. "Casa" o "Viaje a Bariloche") tiene sus propios integrantes
// y sus propias categorías. Vive dentro de la tecla Cuentas, debajo de las cuentas personales.

let compartidaAbierta = null;      // id de la cuenta compartida que se está viendo
let categoriaCompEditando = null;  // id de la categoría compartida abierta para editar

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
    integrantes: [{ id: idDeMiPerfil(), nombre: perfil.nombre, foto: perfil.foto || null }],
    categorias: CATEGORIAS_COMPARTIDA_INICIALES.map(([n, color]) => ({ id: nuevoId(), nombre: n, color }))
  });
}

// Guarda la lista de integrantes o de categorías de una compartida
function guardarEnCompartida(id, cambios) {
  actualizar('compartidas', id, cambios);
}

// ---------- Dibujitos ----------

// Circulito con la foto, o con la inicial sobre un color si no hay foto
function avatarIntegrante(integrante, posicion, tamano = 34) {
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
          <span>${escapar(c.nombre)}</span>
          <span class="avatares">${c.integrantes.slice(0, 4).map((i, n) => avatarIntegrante(i, n, 24)).join('')}</span>
        </button>`).join('')}
    </div>
    <div class="nueva-cat" id="co-form" hidden>
      <input id="co-nombre" placeholder="Nombre (ej. Casa, Viaje a Bariloche)" maxlength="24" autocomplete="off">
      <button class="btn-chico" id="co-crear">Crear</button>
    </div>
    <div class="fila-botones" style="justify-content:flex-start">
      <button class="btn-chico" id="co-nueva">+ Compartida</button>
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
}

// ---------- Pantalla de una cuenta compartida ----------

function mostrarCompartida(id) {
  const comp = buscar('compartidas', id);
  if (!comp) { mostrarCuentas(); return; }
  const recienAbierta = compartidaAbierta !== id;   // si venís de Cuentas, arranca desde arriba
  compartidaAbierta = id;
  categoriaCompEditando = null;

  const pantalla = document.getElementById('pantalla');
  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="titulo-pantalla">
        <span>${escapar(comp.nombre)}</span>
        <button class="btn-chico" id="co-volver">← Cuentas</button>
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
      <div class="dato-meta">Pronto vas a poder sumar gente con un código. Mientras, agregá a mano a quien no tenga la app.</div>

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

  const error = document.getElementById('co-error');
  // Abre una caja y cierra las demás, para que no se amontonen
  const cajas = ['co-form-integrante', 'co-caja-integrante', 'co-form-categoria', 'co-form-editar-categoria', 'co-form-renombrar'];
  function abrirCaja(idCaja) {
    cajas.forEach(otra => {
      const caja = document.getElementById(otra);
      caja.hidden = otra === idCaja ? !caja.hidden : true;
    });
    error.textContent = '';
  }

  document.getElementById('co-volver').addEventListener('click', () => mostrarCuentas());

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
      integrantes: [...comp.integrantes, { id: nuevoId(), nombre, foto: null, a_mano: true }]
    });
    mostrarCompartida(id);
    avisoGuardado('INTEGRANTE SUMADO');
  });

  let integranteElegido = null;
  pantalla.querySelectorAll('.integrante').forEach(boton => {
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
    guardarEnCompartida(id, { integrantes: comp.integrantes.filter(i => i.id !== integranteElegido) });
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
