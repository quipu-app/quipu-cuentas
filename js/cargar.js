// ===== Quipu Cuentas: tecla Cargar =====

let tipoCarga = 'gasto';        // 'gasto' o 'ingreso'
let categoriaElegida = null;    // id de la categoría tocada
let modoCategorias = '';        // '' = elegir, 'borrar' = borrar, 'editar' = cambiar el nombre
let categoriaABorrar = null;    // id de la categoría que espera confirmación
let categoriaARenombrar = null; // id de la categoría a la que se le cambia el nombre

// Colores para elegir al crear una categoría
const COLORES_CATEGORIA = [
  '#E8743B', '#EFC13F', '#B84B4B', '#6AAAD0', '#71A65A',
  '#9C9EA6', '#8C5843', '#9B6BC9', '#D4537E', '#1D9E75',
  '#E03131', // rojo
  '#2B59C3', // azul
  '#F4B6C9', // rosa pastel
  '#1E1E1E', // negro
  '#FFD60A', // amarillo vivo
  '#B5E3A1', // verde clarito
  '#1F5130', // verde oscuro
  '#BFE6F7'  // celeste clarito
];

// Fecha de hoy en formato AAAA-MM-DD (hora de Argentina, no UTC)
function hoyTexto() {
  const d = new Date();
  return d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

// Convierte lo que escribe el usuario ("4.500,50") en número (4500.5)
function leerMonto(texto) {
  const limpio = texto.trim().replace(/\$/g, '').replace(/\./g, '').replace(',', '.');
  const numero = Number(limpio);
  return isNaN(numero) ? 0 : numero;
}

// Evita que un nombre escrito por el usuario rompa la pantalla
function escapar(texto) {
  return String(texto)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Total gastado en una fecha (en centavos)
function gastadoEnFecha(fecha) {
  return listar('movimientos')
    .filter(m => m.tipo === 'gasto' && m.fecha === fecha)
    .reduce((total, m) => total + m.monto, 0);
}

// Dibuja el formulario. "conservar" mantiene lo ya escrito y el modo editar.
function mostrarCargar(conservar = {}) {
  const pantalla = document.getElementById('pantalla');
  categoriaElegida = conservar.categoriaId || null;
  modoCategorias = conservar.modo || '';
  categoriaABorrar = null;
  categoriaARenombrar = null;
  const categorias = listar('categorias').filter(c => c.tipo === tipoCarga);
  const cuentas = listar('cuentas');

  const bloqueCuotas = tipoCarga === 'gasto'
    ? `<label>Cuotas
         <input id="c-cuotas" type="number" min="0" max="60" value="0" inputmode="numeric"
                style="width: 70px; text-align: center">
       </label>`
    : '';

  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="fila-tipo">
        <button class="btn-tipo ${tipoCarga === 'gasto' ? 'activo' : ''}" data-tipo="gasto">Gasto</button>
        <button class="btn-tipo ${tipoCarga === 'ingreso' ? 'activo' : ''}" data-tipo="ingreso">Ingreso</button>
      </div>

      <input id="c-monto" class="monto" inputmode="decimal" placeholder="$ 0" autocomplete="off"
             value="${escapar(conservar.monto || '')}">

      <div class="chips">
        ${categorias.map(c => `
          <button class="chip ${c.id === categoriaElegida ? 'elegida' : ''} ${modoCategorias === 'borrar' ? 'borrable' : ''}"
                  data-id="${c.id}" data-nombre="${escapar(c.nombre)}"
                  style="background:${c.color}">${modoCategorias === 'borrar' ? '✕ ' : modoCategorias === 'editar' ? '✎ ' : ''}${escapar(c.nombre)}</button>`).join('')}
      </div>
      <div class="fila-botones botones-categorias">
        ${modoCategorias ? '' : '<button class="chip chip-nueva" id="c-nueva">+ Nueva</button>'}
        ${modoCategorias !== 'borrar' ? `<button class="chip chip-nueva" id="c-editar">${modoCategorias === 'editar' ? 'Listo' : 'Editar'}</button>` : ''}
        ${modoCategorias !== 'editar' ? `<button class="chip chip-nueva" id="c-borrar">${modoCategorias === 'borrar' ? 'Listo' : 'Borrar'}</button>` : ''}
      </div>
      ${modoCategorias === 'editar' ? '<div class="dato-meta">Tocá la categoría a la que le querés cambiar el nombre.</div>' : ''}
      ${modoCategorias === 'borrar' ? '<div class="dato-meta">Tocá la categoría que querés borrar.</div>' : ''}

      <div class="confirmar" id="confirmar" hidden>
        <span id="conf-texto"></span>
        <div class="fila-botones">
          <button class="btn-chico" id="conf-no">Cancelar</button>
          <button class="btn-chico btn-peligro" id="conf-si">Borrar</button>
        </div>
      </div>

      <div class="nueva-cat" id="renombrar-cat" hidden>
        <input id="rc-nombre" placeholder="Nuevo nombre" maxlength="20" autocomplete="off">
        <div class="fila-botones">
          <button class="btn-chico" id="rc-cancelar">Cancelar</button>
          <button class="btn-chico" id="rc-guardar">Guardar</button>
        </div>
      </div>

      <div class="nueva-cat" id="nueva-cat" hidden>
        <input id="nc-nombre" placeholder="Nombre de la categoría" maxlength="20" autocomplete="off">
        <div class="colores">
          ${COLORES_CATEGORIA.map((col, i) => `
            <button class="color ${i === 0 ? 'elegido' : ''}" data-color="${col}" style="background:${col}"></button>`).join('')}
        </div>
        <button class="btn-chico" id="nc-crear">Crear</button>
      </div>

      <label>Cuenta
        <select id="c-cuenta">
          ${cuentas.map(c => `<option value="${c.id}">${escapar(c.nombre)}</option>`).join('')}
        </select>
      </label>

      <label>Fecha <input id="c-fecha" type="date" value="${hoyTexto()}"></label>

      ${bloqueCuotas}

      <input id="c-nota" placeholder="Nota (opcional)" autocomplete="off">

      <div id="c-error" class="error"></div>
      <button id="c-guardar" class="btn-guardar">Guardar</button>
    </div>`;

  const montoActual = () => document.getElementById('c-monto').value;

  // Cambiar entre gasto e ingreso (conserva el monto escrito)
  pantalla.querySelectorAll('.btn-tipo').forEach(boton => {
    boton.addEventListener('click', () => {
      tipoCarga = boton.dataset.tipo;
      mostrarCargar({ monto: montoActual() });
    });
  });

    // Tocar una categoría: la elige, la borra o le cambia el nombre, según el modo
  pantalla.querySelectorAll('.chip[data-id]').forEach(chip => {
    chip.addEventListener('click', () => {
      if (modoCategorias === 'borrar') {
        categoriaABorrar = chip.dataset.id;
        document.getElementById('conf-texto').textContent = '¿Borrar ' + chip.dataset.nombre + '?';
        document.getElementById('confirmar').hidden = false;
        return;
      }
      if (modoCategorias === 'editar') {
        categoriaARenombrar = chip.dataset.id;
        const campo = document.getElementById('rc-nombre');
        campo.value = chip.dataset.nombre;
        document.getElementById('renombrar-cat').hidden = false;
        document.getElementById('c-error').textContent = '';
        campo.focus();
        campo.select();
        return;
      }
      pantalla.querySelectorAll('.chip').forEach(c => c.classList.remove('elegida'));
      chip.classList.add('elegida');
      categoriaElegida = chip.dataset.id;
    });
  });

  // Entrar / salir de los modos Editar y Borrar
  const botonEditar = document.getElementById('c-editar');
  if (botonEditar) {
    botonEditar.addEventListener('click', () => {
      mostrarCargar({ monto: montoActual(), modo: modoCategorias === 'editar' ? '' : 'editar' });
    });
  }
  const botonBorrar = document.getElementById('c-borrar');
  if (botonBorrar) {
    botonBorrar.addEventListener('click', () => {
      mostrarCargar({ monto: montoActual(), modo: modoCategorias === 'borrar' ? '' : 'borrar' });
    });
  }

  // Confirmación de borrado
  document.getElementById('conf-no').addEventListener('click', () => {
    categoriaABorrar = null;
    document.getElementById('confirmar').hidden = true;
  });
  document.getElementById('conf-si').addEventListener('click', () => {
    borrar('categorias', categoriaABorrar);
    mostrarCargar({ monto: montoActual(), modo: 'borrar' });
    avisoGuardado('CATEGORIA BORRADA');
  });

  // Cambiar el nombre (el color queda igual)
  document.getElementById('rc-cancelar').addEventListener('click', () => {
    categoriaARenombrar = null;
    document.getElementById('renombrar-cat').hidden = true;
  });
  document.getElementById('rc-guardar').addEventListener('click', () => {
    const nombre = document.getElementById('rc-nombre').value.trim();
    const error = document.getElementById('c-error');
    if (!nombre) { error.textContent = 'El nombre no puede quedar vacío'; return; }
    const repetida = listar('categorias').some(c =>
      c.id !== categoriaARenombrar && c.tipo === tipoCarga && c.nombre.toLowerCase() === nombre.toLowerCase());
    if (repetida) { error.textContent = 'Ya hay una categoría con ese nombre'; return; }

    actualizar('categorias', categoriaARenombrar, { nombre });
    mostrarCargar({ monto: montoActual(), modo: 'editar' });
    avisoGuardado('NOMBRE CAMBIADO');
  });

  // Categoría nueva (solo fuera del modo editar)
  const botonNueva = document.getElementById('c-nueva');
  if (botonNueva) {
    botonNueva.addEventListener('click', () => {
      const caja = document.getElementById('nueva-cat');
      caja.hidden = !caja.hidden;
      if (!caja.hidden) document.getElementById('nc-nombre').focus();
    });
  }

  pantalla.querySelectorAll('.color').forEach(boton => {
    boton.addEventListener('click', () => {
      pantalla.querySelectorAll('.color').forEach(b => b.classList.remove('elegido'));
      boton.classList.add('elegido');
    });
  });

  document.getElementById('nc-crear').addEventListener('click', crearCategoriaRapida);
  document.getElementById('c-guardar').addEventListener('click', guardarCarga);
  if (!conservar.monto && !modoCategorias) document.getElementById('c-monto').focus();
}

// Crea la categoría, la deja elegida y conserva el monto escrito
function crearCategoriaRapida() {
  const nombre = document.getElementById('nc-nombre').value.trim();
  const error = document.getElementById('c-error');
  if (!nombre) { error.textContent = 'Poné un nombre para la categoría'; return; }

  const repetida = listar('categorias').some(c =>
    c.tipo === tipoCarga && c.nombre.toLowerCase() === nombre.toLowerCase());
  if (repetida) { error.textContent = 'Esa categoría ya existe'; return; }

  const color = document.querySelector('.color.elegido').dataset.color;
  const nueva = crear('categorias', { nombre, color, tipo: tipoCarga });

  mostrarCargar({ monto: document.getElementById('c-monto').value, categoriaId: nueva.id });
  avisoGuardado('CATEGORIA CREADA');
}

function guardarCarga() {
  const error = document.getElementById('c-error');
  if (modoCategorias) { error.textContent = 'Tocá "Listo" para terminar con las categorías'; return; }

  const pesos = leerMonto(document.getElementById('c-monto').value);
  if (pesos <= 0) { error.textContent = 'Poné un monto'; return; }
  if (!categoriaElegida) { error.textContent = 'Elegí una categoría'; return; }

  const fecha = document.getElementById('c-fecha').value || hoyTexto();
  const datos = {
    pesos,
    fecha,
    categoria_id: categoriaElegida,
    cuenta_id: document.getElementById('c-cuenta').value,
    nota: document.getElementById('c-nota').value.trim()
  };

  const campoCuotas = document.getElementById('c-cuotas');
  const cuotas = campoCuotas ? Math.floor(Number(campoCuotas.value)) || 0 : 0;

  if (cuotas > 1) {
    cargarEnCuotas({ ...datos, cuotas });
  } else {
    cargarMovimiento({ tipo: tipoCarga, ...datos });
  }

  // Cierra el formulario y muestra el Tablero en el mes del gasto
  mesTablero = fecha.slice(0, 7);
  filtroCategoria = null;
  movimientoAbierto = null;
  ultimaFuncion = 'tablero';
  mostrarTablero();
  avisoGuardado('HOY ' + formatearMonto(gastadoEnFecha(hoyTexto())));
}
