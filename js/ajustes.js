// ===== Quipu Cuentas: tecla Ajustes =====

const VERSION_APP = '1.0.10';
let tipoAjustes = 'gasto';       // qué categorías se ven: 'gasto' o 'ingreso'
let categoriaEditando = null;    // id de la categoría abierta para editar

// Botones de colores; marca el elegido
function botonesColores(elegido) {
  return COLORES_CATEGORIA.map(col =>
    `<button class="color ${col === elegido ? 'elegido' : ''}" data-color="${col}" style="background:${col}"></button>`
  ).join('');
}

// Hace que en un grupo de colores solo uno quede elegido
function enlazarColores(contenedor) {
  contenedor.querySelectorAll('.color').forEach(boton => {
    boton.addEventListener('click', () => {
      contenedor.querySelectorAll('.color').forEach(b => b.classList.remove('elegido'));
      boton.classList.add('elegido');
    });
  });
}

// ¿Ya hay otra categoría con ese nombre, del mismo tipo?
function categoriaRepetida(nombre, tipo, idPropio = null) {
  return listar('categorias').some(c =>
    c.id !== idPropio && c.tipo === tipo && c.nombre.toLowerCase() === nombre.toLowerCase());
}

// Descarga un archivo generado por la app
function descargarArchivo(nombre, contenido, tipo) {
  const blob = new Blob([contenido], { type: tipo });
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(blob);
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
}

// Movimientos en CSV, con ; y coma decimal (como lo espera Excel en Argentina)
function movimientosEnCsv() {
  const celdaCsv = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const nombresTipo = { gasto: 'Gasto', ingreso: 'Ingreso', transferencia: 'Transferencia' };
  const filas = [['Fecha', 'Tipo', 'Categoría', 'Cuenta', 'Cuenta destino', 'Monto', 'Cuota', 'Nota']];

  listar('movimientos')
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .forEach(m => {
      const signo = m.tipo === 'gasto' ? -1 : 1;
      filas.push([
        m.fecha.split('-').reverse().join('/'),
        nombresTipo[m.tipo],
        m.tipo === 'transferencia' ? '' : categoriaPorId(m.categoria_id).nombre,
        cuentaPorId(m.cuenta_id).nombre,
        m.cuenta_destino_id ? cuentaPorId(m.cuenta_destino_id).nombre : '',
        (signo * m.monto / 100).toFixed(2).replace('.', ','),
        m.cuota ? m.cuota.numero + '/' + m.cuota.total : '',
        m.nota || ''
      ]);
    });

  return '\uFEFF' + filas.map(f => f.map(celdaCsv).join(';')).join('\r\n');
}

// Botón que pide un segundo toque antes de hacer algo delicado
function conConfirmacion(boton, textoConfirmar, accion) {
  boton.addEventListener('click', () => {
    if (!boton.dataset.confirmado) {
      boton.dataset.confirmado = 'si';
      boton.textContent = textoConfirmar;
      return;
    }
    accion();
  });
}

// ----- Perfil: nombre y foto -----
// Con este nombre y esta foto se van a firmar los cambios en Gastos comunes y Metas compartidas.

let editandoPerfil = false;     // true = se ven el campo del nombre y el botón Guardar
let fotoPendiente = undefined;  // foto nueva elegida pero todavía sin guardar (undefined = sin cambios)

// Muñequito que se muestra cuando todavía no hay foto
const SILUETA_PERFIL = `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="24" r="12" fill="#EAF4FB"/>
    <path d="M10 60c0-13 10-21 22-21s22 8 22 21z" fill="#EAF4FB"/>
  </svg>`;

// Lo que va adentro del círculo: la foto, o el muñequito si no hay
function contenidoFoto(foto) {
  return foto ? `<img src="${foto}" alt="">` : SILUETA_PERFIL;
}

// Abre una ventana para acomodar la foto dentro del círculo (mover con el dedo y acercar)
// y devuelve la parte elegida como imagen cuadrada de 256 x 256, nítida y liviana.
// Si se cancela, devuelve null.
function recortarFoto(archivo) {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); rechazar(new Error('Ese archivo no es una imagen')); };
    img.onload = () => {
      const VISOR = 220;                                       // tamaño del círculo en pantalla
      const escalaBase = VISOR / Math.min(img.width, img.height); // así la foto cubre todo el círculo
      let zoom = 1, x = 0, y = 0;                              // acercamiento y corrimiento elegidos

      const capa = document.createElement('div');
      capa.className = 'capa-recorte';
      capa.innerHTML = `
        <div class="caja-recorte">
          <div class="titulo-recorte">Acomodá tu foto</div>
          <div class="visor-recorte"><img src="${url}" alt="" draggable="false"></div>
          <input type="range" class="zoom-recorte" min="1" max="4" step="0.01" value="1">
          <div class="ayuda-recorte">Arrastrá para moverla · deslizá para acercar</div>
          <div class="fila-botones">
            <button class="btn-chico" data-accion="cancelar">Cancelar</button>
            <button class="btn-chico" data-accion="usar">Usar foto</button>
          </div>
        </div>`;
      document.body.appendChild(capa);

      const visor = capa.querySelector('.visor-recorte');
      const foto = visor.querySelector('img');
      const deslizador = capa.querySelector('.zoom-recorte');

      // Dibuja la foto con el zoom y el corrimiento actuales, sin dejar huecos en el círculo
      function dibujar() {
        const escala = escalaBase * zoom;
        const maxX = (img.width * escala - VISOR) / 2;
        const maxY = (img.height * escala - VISOR) / 2;
        x = Math.min(maxX, Math.max(-maxX, x));
        y = Math.min(maxY, Math.max(-maxY, y));
        foto.style.width = img.width * escala + 'px';
        foto.style.height = img.height * escala + 'px';
        foto.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;
      }
      dibujar();

      // Mover la foto con el dedo o el mouse
      let anterior = null;
      visor.addEventListener('pointerdown', (e) => {
        anterior = { x: e.clientX, y: e.clientY };
        visor.setPointerCapture(e.pointerId);
      });
      visor.addEventListener('pointermove', (e) => {
        if (!anterior) return;
        x += e.clientX - anterior.x;
        y += e.clientY - anterior.y;
        anterior = { x: e.clientX, y: e.clientY };
        dibujar();
      });
      visor.addEventListener('pointerup', () => { anterior = null; });
      visor.addEventListener('pointercancel', () => { anterior = null; });

      // Acercar o alejar con la barrita
      deslizador.addEventListener('input', () => {
        zoom = Number(deslizador.value);
        dibujar();
      });

      function cerrar(resultado) {
        capa.remove();
        URL.revokeObjectURL(url);
        resolver(resultado);
      }

      capa.querySelector('[data-accion="cancelar"]').addEventListener('click', () => cerrar(null));
      capa.querySelector('[data-accion="usar"]').addEventListener('click', () => {
        // Qué parte de la foto original se ve dentro del círculo
        const escala = escalaBase * zoom;
        const lado = VISOR / escala;
        const desdeX = img.width / 2 - x / escala - lado / 2;
        const desdeY = img.height / 2 - y / escala - lado / 2;

        const LADO_FINAL = 256;
        const lienzo = document.createElement('canvas');
        lienzo.width = LADO_FINAL;
        lienzo.height = LADO_FINAL;
        const ctx = lienzo.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';   // achica con buena calidad: no queda pixelada
        ctx.drawImage(img, desdeX, desdeY, lado, lado, 0, 0, LADO_FINAL, LADO_FINAL);
        cerrar(lienzo.toDataURL('image/jpeg', 0.85));
      });
    };
    img.src = url;
  });
}

// Guarda cambios en el perfil (nombre y/o foto) junto con la fecha del cambio
function guardarPerfil(cambios) {
  estado.ajustes.perfil = { ...(estado.ajustes.perfil || {}), ...cambios, modificado: ahora() };
  guardarDatos();
}

function mostrarAjustes() {
  const pantalla = document.getElementById('pantalla');
  categoriaEditando = null;
  const categorias = listar('categorias').filter(c => c.tipo === tipoAjustes);
  const ultima = estado.ajustes.ultima_importacion;
  const perfil = estado.ajustes.perfil || {};
  const editando = editandoPerfil || !perfil.nombre;   // sin nombre todavía: arranca para completar
  const fotoVista = fotoPendiente !== undefined ? fotoPendiente : perfil.foto;

  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="titulo-pantalla"><span>Ajustes</span></div>

        <div class="tarjeta-perfil">
        ${editando
          ? `<button class="foto-perfil" id="aj-foto" title="Elegir foto">${contenidoFoto(fotoVista)}<span class="insignia-foto">✎</span></button>`
          : `<div class="foto-perfil">${contenidoFoto(perfil.foto)}</div>`}
        <div class="datos-perfil">
          ${editando ? `
            <input id="aj-nombre-perfil" placeholder="Tu nombre" maxlength="20" autocomplete="off" value="${escapar(perfil.nombre || '')}">
            <small>${perfil.nombre ? 'Tocá la foto para cambiarla' : 'Creá tu perfil: tocá el círculo para poner tu foto'}</small>` : `
            <b class="nombre-perfil">${escapar(perfil.nombre)}</b>
            <small>Tu perfil · así te ven en lo compartido</small>`}
        </div>
        ${editando ? '' : '<button class="lapiz-perfil" id="aj-editar-perfil" title="Editar perfil">✎</button>'}
      </div>
      ${editando ? `
      <div class="fila-botones">
        ${perfil.nombre ? '<button class="btn-chico" id="aj-cancelar-perfil">Cancelar</button>' : ''}
        <button class="btn-chico" id="aj-guardar-perfil">Guardar</button>
      </div>
      <input type="file" id="aj-archivo-foto" accept="image/*" hidden>` : ''}

      <div class="subtitulo">Categorías</div>
      <div class="fila-tipo">
        <button class="btn-tipo ${tipoAjustes === 'gasto' ? 'activo' : ''}" data-tipo="gasto">De gasto</button>
        <button class="btn-tipo ${tipoAjustes === 'ingreso' ? 'activo' : ''}" data-tipo="ingreso">De ingreso</button>
      </div>
      <div class="fila-botones"><button class="btn-chico" id="aj-nueva">+ Categoría</button></div>

      <div class="nueva-cat" id="aj-form-nueva" hidden>
        <input id="aj-nombre-nueva" placeholder="Nombre de la categoría" maxlength="20" autocomplete="off">
        <div class="colores" id="aj-colores-nueva">${botonesColores(COLORES_CATEGORIA[0])}</div>
        <button class="btn-chico" id="aj-crear">Crear</button>
      </div>

      <div class="nueva-cat" id="aj-form-editar" hidden>
        <input id="aj-nombre-editar" maxlength="20" autocomplete="off">
        <div class="colores" id="aj-colores-editar"></div>
        <div class="fila-botones">
          <button class="btn-chico btn-peligro" id="aj-borrar">Borrar</button>
          <button class="btn-chico" id="aj-guardar">Guardar</button>
        </div>
      </div>

      <div class="lista-cuentas">
        ${categorias.length === 0 ? '<div class="vacio">No hay categorías de este tipo</div>' : ''}
        ${categorias.map(c => `
          <button class="fila-cuenta" data-id="${c.id}">
            <span><span class="punto" style="display:inline-block;background:${c.color}"></span> ${escapar(c.nombre)}</span>
            <span>✎</span>
          </button>`).join('')}
      </div>

      <div class="subtitulo">Cuentas</div>
      <button class="btn-chico" id="aj-ir-cuentas" style="align-self:flex-start">Administrar cuentas →</button>

      <div class="subtitulo">Tus datos</div>
      <button class="btn-chico" id="aj-importar" style="align-self:flex-start">Importar desde Excel</button>
      ${ultima ? `
      <div class="dato-meta">Última importación: ${ultima.cantidad} movimientos de ${escapar(ultima.archivo || 'una planilla')}, el ${fechaCorta(ultima.fecha)}.</div>
      <button class="btn-chico btn-peligro" id="aj-deshacer" style="align-self:flex-start">Deshacer importación</button>` : ''}
      <div class="fila-botones" style="justify-content:flex-start">
        <button class="btn-chico" id="aj-csv">Exportar a planilla</button>
        <button class="btn-chico" id="aj-respaldo">Copia de seguridad</button>
        <button class="btn-chico" id="aj-restaurar">Restaurar copia</button>
      </div>
      <input type="file" id="aj-archivo" accept=".json,application/json" hidden>
      <div class="dato-meta">La planilla se abre con QuipuCálculo o Excel. La copia de seguridad guarda todo para recuperarlo después.</div>
      <button class="btn-chico btn-peligro" id="aj-borrar-todo" style="align-self:flex-start">Borrar todos los datos</button>

      <div id="aj-error" class="error"></div>
      <div class="dato-meta">Quipu Cuentas · versión ${VERSION_APP}</div>
      <div class="credito">Desarrollado por <b>Quipu Estudio</b></div>
    </div>`;

  const error = document.getElementById('aj-error');
  const formNueva = document.getElementById('aj-form-nueva');
  const formEditar = document.getElementById('aj-form-editar');

   // ----- Tu perfil -----
  // Lapicito: pasa a modo edición
  const botonEditarPerfil = document.getElementById('aj-editar-perfil');
  if (botonEditarPerfil) {
    botonEditarPerfil.addEventListener('click', () => {
      editandoPerfil = true;
      fotoPendiente = undefined;
      mostrarAjustes();
    });
  }

  // Modo edición: elegir foto, guardar o cancelar
  const botonFoto = document.getElementById('aj-foto');
  if (botonFoto) {
    const archivoFoto = document.getElementById('aj-archivo-foto');
    botonFoto.addEventListener('click', () => archivoFoto.click());

    archivoFoto.addEventListener('change', async () => {
      const archivo = archivoFoto.files[0];
      archivoFoto.value = '';   // así se puede volver a elegir la misma foto
      if (!archivo) return;
      try {
        const foto = await recortarFoto(archivo);
        if (!foto) return;      // se canceló el recorte
        fotoPendiente = foto;   // se guarda recién al tocar Guardar
        botonFoto.innerHTML = contenidoFoto(foto) + '<span class="insignia-foto">✎</span>';
      } catch (e) {
        error.textContent = e.message;
      }
    });

    document.getElementById('aj-guardar-perfil').addEventListener('click', () => {
      const nombre = document.getElementById('aj-nombre-perfil').value.trim();
      if (!nombre) { error.textContent = 'Poné tu nombre'; return; }
      guardarPerfil(fotoPendiente !== undefined ? { nombre, foto: fotoPendiente } : { nombre });
      editandoPerfil = false;
      fotoPendiente = undefined;
      mostrarAjustes();
      avisoGuardado('PERFIL GUARDADO');
    });

    const botonCancelar = document.getElementById('aj-cancelar-perfil');
    if (botonCancelar) {
      botonCancelar.addEventListener('click', () => {
        editandoPerfil = false;
        fotoPendiente = undefined;
        mostrarAjustes();
      });
    }
  }

  // ----- Gasto / ingreso -----
  pantalla.querySelectorAll('.btn-tipo').forEach(boton => {
    boton.addEventListener('click', () => {
      tipoAjustes = boton.dataset.tipo;
      mostrarAjustes();
    });
  });
    // ----- Categoría nueva -----
  enlazarColores(document.getElementById('aj-colores-nueva'));
  document.getElementById('aj-nueva').addEventListener('click', () => {
    formEditar.hidden = true;
    formNueva.hidden = !formNueva.hidden;
    if (!formNueva.hidden) document.getElementById('aj-nombre-nueva').focus();
  });

  document.getElementById('aj-crear').addEventListener('click', () => {
    const nombre = document.getElementById('aj-nombre-nueva').value.trim();
    if (!nombre) { error.textContent = 'Poné un nombre para la categoría'; return; }
    if (categoriaRepetida(nombre, tipoAjustes)) { error.textContent = 'Esa categoría ya existe'; return; }

    const color = formNueva.querySelector('.color.elegido').dataset.color;
    crear('categorias', { nombre, color, tipo: tipoAjustes });
    mostrarAjustes();
    avisoGuardado('CATEGORIA CREADA');
  });

  // ----- Editar una categoría -----
  pantalla.querySelectorAll('.fila-cuenta[data-id]').forEach(fila => {
    fila.addEventListener('click', () => {
      const cat = buscar('categorias', fila.dataset.id);
      categoriaEditando = cat.id;
      formNueva.hidden = true;
      document.getElementById('aj-nombre-editar').value = cat.nombre;
      const colores = document.getElementById('aj-colores-editar');
      colores.innerHTML = botonesColores(cat.color);
      enlazarColores(colores);
      formEditar.hidden = false;
      error.textContent = '';
      document.getElementById('aj-nombre-editar').focus();
    });
  });

  document.getElementById('aj-guardar').addEventListener('click', () => {
    const nombre = document.getElementById('aj-nombre-editar').value.trim();
    if (!nombre) { error.textContent = 'El nombre no puede quedar vacío'; return; }
    if (categoriaRepetida(nombre, tipoAjustes, categoriaEditando)) { error.textContent = 'Ya hay una categoría con ese nombre'; return; }

    const elegido = formEditar.querySelector('.color.elegido');
    actualizar('categorias', categoriaEditando, {
      nombre,
      color: elegido ? elegido.dataset.color : buscar('categorias', categoriaEditando).color
    });
    mostrarAjustes();
    avisoGuardado('GUARDADO');
  });

  conConfirmacion(document.getElementById('aj-borrar'), '¿Seguro? Tocá de nuevo', () => {
    borrar('categorias', categoriaEditando);
    mostrarAjustes();
    avisoGuardado('CATEGORIA BORRADA');
  });

  // ----- Ir a Cuentas, en modo editar -----
  document.getElementById('aj-ir-cuentas').addEventListener('click', () => {
    ultimaFuncion = 'cuentas';
    pantallita.textContent = 'CUENTAS';
    mostrarCuentas({ editar: true });
  });

  // ----- Importar desde Excel -----
  document.getElementById('aj-importar').addEventListener('click', abrirImportar);

  const botonDeshacer = document.getElementById('aj-deshacer');
  if (botonDeshacer) {
    conConfirmacion(botonDeshacer, '¿Seguro? Tocá de nuevo', () => {
      const cantidad = deshacerImportacion();
      mostrarAjustes();
      avisoGuardado('BORRADOS ' + cantidad);
    });
  }

  // ----- Exportar y copias de seguridad -----
  document.getElementById('aj-csv').addEventListener('click', () => {
    if (listar('movimientos').length === 0) { error.textContent = 'Todavía no hay movimientos para exportar'; return; }
    descargarArchivo('quipu-cuentas-' + hoyTexto() + '.csv', movimientosEnCsv(), 'text/csv;charset=utf-8');
    avisoGuardado('PLANILLA LISTA');
  });

  document.getElementById('aj-respaldo').addEventListener('click', () => {
    descargarArchivo('quipu-cuentas-respaldo-' + hoyTexto() + '.json', JSON.stringify(estado), 'application/json');
    avisoGuardado('COPIA LISTA');
  });

  const archivo = document.getElementById('aj-archivo');
  conConfirmacion(document.getElementById('aj-restaurar'), 'Reemplaza todo. Tocá de nuevo', () => archivo.click());

  archivo.addEventListener('change', () => {
    const elegido = archivo.files[0];
    if (!elegido) return;
    const lector = new FileReader();
    lector.onload = () => {
      try {
        const datos = JSON.parse(lector.result);
        if (!Array.isArray(datos.categorias) || !Array.isArray(datos.movimientos) || !Array.isArray(datos.cuentas)) {
          throw new Error('formato');
        }
        estado = datos;
        if (!estado.ajustes) estado.ajustes = {};
        guardarDatos();
        mostrarAjustes();
        avisoGuardado('DATOS RESTAURADOS');
      } catch (e) {
        error.textContent = 'Ese archivo no es una copia de Quipu Cuentas';
      }
    };
    lector.readAsText(elegido);
  });

  // ----- Borrar todo -----
  conConfirmacion(document.getElementById('aj-borrar-todo'), '¿Seguro? Se borra todo. Tocá de nuevo', () => {
    estado = estadoVacio();
    guardarDatos();
    tipoAjustes = 'gasto';
    mostrarAjustes();
    avisoGuardado('DATOS BORRADOS');
  });
}
// ===== fin de ajustes.js =====
