// ===== Quipu Cuentas: importar desde Excel =====
// Quipu lee TODAS las solapas, encuentra solo las columnas y te muestra
// un resumen. Vos solo confirmás. Si algo salió mal, lo corregís con preguntas simples.

// Lo que puede tener cada columna
const CAMPOS_IMPORTAR = {
  fecha: 'Fecha',
  monto: 'Monto (gastos e ingresos juntos)',
  gasto: 'Gasto',
  ingreso: 'Ingreso',
  categoria: 'Categoría',
  nota: 'Descripción',
  medio: 'Medio de pago',
  nada: 'No usar'
};

// Cómo reconoce Quipu cada columna por su título (el orden importa)
const PATRONES_IMPORTAR = [
  ['fecha', /fecha|^dia$/],
  ['medio', /medio|forma de pago|como pag|cuenta|tarjeta|metodo/],
  ['categoria', /categor|rubro|clasific|tipo de gasto/],
  ['nota', /descrip|concepto|detalle|nota|comentario|observ|^item/],
  ['ingreso', /ingreso|entrada|cobr|^haber$|credito/],
  ['gasto', /gasto|egreso|salida|^debe$/],
  ['monto', /monto|importe|valor|precio|^\$$|pesos/]
];

// Filas que son totales y no movimientos
const FILAS_DE_TOTAL = /^(total|totales|subtotal|me qued|saldo|resumen)/;

// Estado de la importación en curso
let imp = null;

// ---------- Ayudas ----------

// Saca acentos, pasa a minúsculas y limpia espacios
function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

function dosDigitos(n) { return String(n).padStart(2, '0'); }

function textoCelda(v) { return v === null || v === undefined ? '' : String(v).trim(); }

// Convierte lo que haya en la celda en una fecha 'AAAA-MM-DD' (o null)
function leerFecha(v) {
  if (v === null || v === undefined || v === '') return null;
  let a, m, d;

  if (v instanceof Date) {
    a = v.getFullYear(); m = v.getMonth() + 1; d = v.getDate();
  } else if (typeof v === 'number') {
    if (v < 1 || v > 100000) return null;           // número de serie de Excel
    const p = XLSX.SSF.parse_date_code(v);
    if (!p) return null;
    a = p.y; m = p.m; d = p.d;
  } else {
    const t = String(v).trim();
    let r = t.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);   // 05/03/2025 o 5-3-25
    if (r) { d = +r[1]; m = +r[2]; a = +r[3]; if (a < 100) a += 2000; }
    else {
      r = t.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/);       // 2025-03-05
      if (!r) return null;
      a = +r[1]; m = +r[2]; d = +r[3];
    }
  }
  if (m < 1 || m > 12 || d < 1 || d > 31 || a < 1990 || a > 2100) return null;
  return a + '-' + dosDigitos(m) + '-' + dosDigitos(d);
}

// Convierte "$ 1.234,50", "(500)", -1234.5, etc. en número (o null)
function leerNumero(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;

  let t = String(v).replace(/\$|ars|\s/gi, '');
  let negativo = false;
  if (/^\(.*\)$/.test(t)) { negativo = true; t = t.slice(1, -1); }
  if (t.startsWith('-')) { negativo = true; t = t.slice(1); }
  if (!/^[\d.,]+$/.test(t)) return null;

  const coma = t.lastIndexOf(','), punto = t.lastIndexOf('.');
  if (coma >= 0 && punto >= 0) {
    // El último separador es el decimal
    t = coma > punto ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (coma >= 0) {
    t = /,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (punto >= 0) {
    // "1.234" o "1.234.567" en Argentina es miles; "12.5" es decimal
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  }
  const n = parseFloat(t);
  if (isNaN(n)) return null;
  return negativo ? -n : n;
}

// Mira los títulos y adivina qué es cada columna: { indiceColumna: campo }
function adivinarColumnas(encabezados) {
  const mapa = {};
  const usados = new Set();
  encabezados.forEach((titulo, i) => { mapa[i] = 'nada'; });
  PATRONES_IMPORTAR.forEach(([campo, patron]) => {
    for (let i = 0; i < encabezados.length; i++) {
      if (usados.has(i) || mapa[i] !== 'nada') continue;
      const t = normalizar(encabezados[i]);
      if (t && patron.test(t)) { mapa[i] = campo; usados.add(i); break; }
    }
  });
  return mapa;
}

function columnaDe(mapa, campo) {
  const i = Object.keys(mapa).find(k => mapa[k] === campo);
  return i === undefined ? -1 : +i;
}

function mapaSirve(mapa) {
  const valores = Object.values(mapa);
  return valores.includes('fecha') &&
    (valores.includes('monto') || valores.includes('gasto') || valores.includes('ingreso'));
}

// ---------- Leer la planilla ----------

// Revisa cada solapa: dónde están los títulos y qué formato tiene
function analizarLibro(libro) {
  const hojas = [];
  const grupos = {};

  libro.SheetNames.forEach(nombre => {
    const filas = XLSX.utils.sheet_to_json(libro.Sheets[nombre], { header: 1, raw: true, defval: '' });
    let filaTitulos = -1, mapa = null;

    // Busca la fila de títulos en las primeras 15 filas
    for (let f = 0; f < Math.min(filas.length, 15); f++) {
      const prueba = adivinarColumnas(filas[f]);
      if (mapaSirve(prueba)) { filaTitulos = f; mapa = prueba; break; }
    }

    if (filaTitulos < 0) {
      hojas.push({ nombre, omitida: true, motivo: 'no tiene columnas de fecha y monto' });
      return;
    }

    const encabezados = filas[filaTitulos].map(textoCelda);
    const clave = encabezados.map(normalizar).join('|');
    if (!grupos[clave]) {
      grupos[clave] = { clave, encabezados, mapa, positivos: 'gasto', hojas: [], ejemplo: [] };
    }
    const grupo = grupos[clave];
    grupo.hojas.push(nombre);
    const datos = filas.slice(filaTitulos + 1);
    if (grupo.ejemplo.length === 0) {
      grupo.ejemplo = datos.find(fila => leerFecha(fila[columnaDe(mapa, 'fecha')])) || [];
    }
    hojas.push({ nombre, omitida: false, clave, datos });
  });

  // Con una sola columna de monto: si hay negativos, los negativos son gastos
  Object.values(grupos).forEach(grupo => {
    const col = columnaDe(grupo.mapa, 'monto');
    if (col < 0) return;
    const hayNegativos = hojas.some(h => h.clave === grupo.clave &&
      h.datos.some(fila => (leerNumero(fila[col]) || 0) < 0));
    grupo.positivos = hayNegativos ? 'ingreso' : 'gasto';
  });

  return { hojas, grupos };
}

// Convierte una fila en movimiento (o null si no es un movimiento)
function interpretarFila(fila, grupo) {
  const mapa = grupo.mapa;
  const valor = (campo) => { const c = columnaDe(mapa, campo); return c < 0 ? '' : fila[c]; };

  const fecha = leerFecha(valor('fecha'));
  if (!fecha) return null;

  const nota = textoCelda(valor('nota'));
  const categoria = textoCelda(valor('categoria'));
  if (FILAS_DE_TOTAL.test(normalizar(nota)) || FILAS_DE_TOTAL.test(normalizar(categoria))) return null;

  let tipo, monto;
  if (columnaDe(mapa, 'gasto') >= 0 || columnaDe(mapa, 'ingreso') >= 0) {
    const g = leerNumero(valor('gasto'));
    const i = leerNumero(valor('ingreso'));
    if (g) { tipo = 'gasto'; monto = Math.abs(g); }
    else if (i) { tipo = 'ingreso'; monto = Math.abs(i); }
    else return null;
  } else {
    const n = leerNumero(valor('monto'));
    if (!n) return null;
    const positivo = n > 0;
    tipo = (grupo.positivos === 'ingreso') === positivo ? 'ingreso' : 'gasto';
    monto = Math.abs(n);
  }

  const medio = textoCelda(valor('medio'));
  return {
    fecha, tipo,
    monto: Math.round(monto * 100),          // en centavos
    categoria,
    nota: [nota, medio].filter(Boolean).join(' · ')
  };
}

function claveMovimiento(m) {
  return m.fecha + '|' + m.tipo + '|' + m.monto + '|' + normalizar(m.nota);
}

// Categoría por defecto cuando la fila no tiene
function categoriaPorDefecto(tipo) { return tipo === 'gasto' ? 'Otros gastos' : 'Otros ingresos'; }

function buscarCategoriaPorNombre(nombre, tipo) {
  const n = normalizar(nombre);
  return listar('categorias').find(c => c.tipo === tipo && normalizar(c.nombre) === n);
}

// Arma todo lo que se va a importar, con las solapas elegidas
function armarPlan() {
  const existentes = new Set(listar('movimientos').map(m => claveMovimiento({
    fecha: m.fecha, tipo: m.tipo, monto: m.monto, nota: m.nota || ''
  })));

  const nuevos = [];
  let repetidos = 0;
  const porHoja = {};
  const categoriasNuevas = {};   // clave tipo|nombre → { nombre, tipo }

  imp.hojas.forEach(hoja => {
    if (hoja.omitida || !imp.elegidas.has(hoja.nombre)) return;
    const grupo = imp.grupos[hoja.clave];
    porHoja[hoja.nombre] = 0;

    hoja.datos.forEach(fila => {
      const m = interpretarFila(fila, grupo);
      if (!m) return;
      if (!m.categoria) m.categoria = categoriaPorDefecto(m.tipo);
      if (existentes.has(claveMovimiento(m))) { repetidos++; return; }

      if (!buscarCategoriaPorNombre(m.categoria, m.tipo)) {
        const clave = m.tipo + '|' + normalizar(m.categoria);
        if (!categoriasNuevas[clave]) categoriasNuevas[clave] = { nombre: m.categoria, tipo: m.tipo };
      }
      nuevos.push(m);
      porHoja[hoja.nombre]++;
    });
  });

  nuevos.sort((a, b) => a.fecha.localeCompare(b.fecha));
  return {
    nuevos, repetidos, porHoja,
    categoriasNuevas: Object.values(categoriasNuevas),
    gastos: nuevos.filter(m => m.tipo === 'gasto').length,
    ingresos: nuevos.filter(m => m.tipo === 'ingreso').length
  };
}

// ---------- Guardar y deshacer ----------

function registroImportado(datos, lote) {
  const momento = ahora();
  return { id: nuevoId(), creado: momento, modificado: momento, borrado: false, importacion: lote, ...datos };
}

function ejecutarImportacion(plan) {
  const lote = nuevoId();
  const idsCategoria = {};
  let color = listar('categorias').length;

  plan.categoriasNuevas.forEach(c => {
    const nueva = registroImportado({
      nombre: c.nombre, tipo: c.tipo,
      color: COLORES_CATEGORIA[color++ % COLORES_CATEGORIA.length]
    }, lote);
    estado.categorias.push(nueva);
    idsCategoria[c.tipo + '|' + normalizar(c.nombre)] = nueva.id;
  });

  plan.nuevos.forEach(m => {
    const categoriaId = idsCategoria[m.tipo + '|' + normalizar(m.categoria)] ||
      buscarCategoriaPorNombre(m.categoria, m.tipo).id;
    estado.movimientos.push(registroImportado({
      tipo: m.tipo, monto: m.monto, fecha: m.fecha, nota: m.nota,
      categoria_id: categoriaId, cuenta_id: imp.cuentaId
    }, lote));
  });

  estado.ajustes.ultima_importacion = {
    lote, fecha: ahora(), cantidad: plan.nuevos.length, archivo: imp.archivo
  };
  guardarDatos();

  // Abre el Tablero en el último mes importado
  mesTablero = plan.nuevos[plan.nuevos.length - 1].fecha.slice(0, 7);
  imp = null;
  ultimaFuncion = 'tablero';
  pantallita.textContent = 'TABLERO';
  mostrarTablero();
  avisoGuardado('IMPORTADOS ' + plan.nuevos.length);
}

// Borra todo lo que trajo la última importación. Devuelve cuántos movimientos borró.
function deshacerImportacion() {
  const ultima = estado.ajustes.ultima_importacion;
  if (!ultima) return 0;
  let cantidad = 0;
  const momento = ahora();
  ['movimientos', 'categorias'].forEach(coleccion => {
    estado[coleccion].forEach(r => {
      if (r.importacion === ultima.lote && !r.borrado) {
        r.borrado = true;
        r.modificado = momento;
        if (coleccion === 'movimientos') cantidad++;
      }
    });
  });
  delete estado.ajustes.ultima_importacion;
  guardarDatos();
  return cantidad;
}
// ---------- Pantallas ----------

function estilosImportar() {
  if (document.getElementById('estilos-importar')) return;
  const estilo = document.createElement('style');
  estilo.id = 'estilos-importar';
  estilo.textContent = `
    .imp-caja { border: 1px solid rgba(127,127,127,.35); border-radius: 10px; padding: 10px; display: flex; flex-direction: column; gap: 4px; }
    .imp-grande { font-size: 1.5em; font-weight: 800; }
    .imp-fila { display: flex; gap: 12px; flex-wrap: wrap; }
    .imp-gasto { color: #e0565b; font-weight: 700; }
    .imp-ingreso { color: #3fb56e; font-weight: 700; }
    .imp-ej { display: grid; grid-template-columns: 1fr auto; gap: 0 8px; padding: 6px 0; border-bottom: 1px solid rgba(127,127,127,.2); }
    .imp-ej small { opacity: .7; grid-column: 1 / -1; }
    .imp-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .imp-chip { border: 1px solid rgba(127,127,127,.4); border-radius: 12px; padding: 2px 10px; font-size: .9em; }
    .imp-hoja { display: flex; align-items: center; gap: 8px; padding: 4px 0; }
    .imp-hoja.omitida { opacity: .45; }
    .imp-col { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; align-items: center; padding: 4px 0; }
    .imp-col small { display: block; opacity: .6; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .imp-principal { font-size: 1.05em; font-weight: 800; padding: 10px; }
    details.imp-caja summary { cursor: pointer; font-weight: 700; }
  `;
  document.head.appendChild(estilo);
}

function abrirImportar() {
  imp = null;
  mostrarImportar();
}

function volverAAjustes() {
  imp = null;
  ultimaFuncion = 'ajustes';
  pantallita.textContent = 'AJUSTES';
  mostrarAjustes();
}

function mostrarImportar() {
  estilosImportar();
  if (!imp) mostrarElegirArchivo();
  else mostrarResumenImportacion();
}

function fechaImp(f) { const [a, m, d] = f.split('-'); return d + '/' + m + '/' + a.slice(2); }

function montoImp(centavos) {
  return '$ ' + (centavos / 100).toLocaleString('es-AR', { maximumFractionDigits: 2 });
}

// Paso 1: elegir el archivo
function mostrarElegirArchivo() {
  const pantalla = document.getElementById('pantalla');
  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="titulo-pantalla"><span>Importar desde Excel</span></div>
      <div class="dato-meta">Elegí tu planilla de gastos. Quipu revisa todas las solapas y busca solo las fechas, los montos y las categorías.</div>
      <button class="btn-chico imp-principal" id="imp-elegir">Elegir planilla</button>
      <input type="file" id="imp-archivo" accept=".xlsx,.xls,.ods,.csv" hidden>
      <div id="imp-error" class="error"></div>
      <button class="btn-chico" id="imp-volver" style="align-self:flex-start">← Volver a Ajustes</button>
    </div>`;

  const archivo = document.getElementById('imp-archivo');
  const error = document.getElementById('imp-error');
  document.getElementById('imp-elegir').addEventListener('click', () => archivo.click());
  document.getElementById('imp-volver').addEventListener('click', volverAAjustes);

  archivo.addEventListener('change', () => {
    const elegido = archivo.files[0];
    if (!elegido) return;
    error.textContent = 'Leyendo...';
    const lector = new FileReader();
    lector.onload = () => {
      try {
        const libro = XLSX.read(new Uint8Array(lector.result), { type: 'array' });
        const { hojas, grupos } = analizarLibro(libro);
        if (Object.keys(grupos).length === 0) {
          error.textContent = 'No encontré movimientos. La planilla necesita una columna de fecha y una de monto.';
          return;
        }
        imp = {
          archivo: elegido.name, hojas, grupos,
          elegidas: new Set(hojas.filter(h => !h.omitida).map(h => h.nombre)),
          cuentaId: listar('cuentas')[0].id,
          verSolapas: false
        };
        mostrarResumenImportacion();
      } catch (e) {
        console.error(e);
        error.textContent = 'No pude leer ese archivo. Probá guardarlo como .xlsx.';
      }
    };
    lector.readAsArrayBuffer(elegido);
  });
}

// Paso 2: resumen en palabras simples y un solo botón
function mostrarResumenImportacion() {
  const pantalla = document.getElementById('pantalla');
  const plan = armarPlan();
  const n = plan.nuevos.length;
  const cantidadHojas = Object.values(plan.porHoja).filter(c => c > 0).length;

  // Ejemplos: el primero, el primer ingreso, uno del medio y el último
  const ejemplos = [plan.nuevos[0], plan.nuevos.find(m => m.tipo === 'ingreso'),
    plan.nuevos[Math.floor(n / 2)], plan.nuevos[n - 1]]
    .filter((m, i, lista) => m && lista.indexOf(m) === i);

  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="titulo-pantalla"><span>Importar</span></div>
      <div class="dato-meta">${escapar(imp.archivo)}</div>

      ${n === 0 ? `
      <div class="imp-caja">
        <div class="imp-grande">Nada nuevo para importar</div>
        <div>${plan.repetidos > 0 ? 'Todos los movimientos ya estaban cargados.' : 'Revisá las solapas elegidas o tocá "Algo no está bien".'}</div>
      </div>` : `
      <div class="imp-caja">
        <div class="imp-grande">${n} movimientos</div>
        <div>de ${cantidadHojas} ${cantidadHojas === 1 ? 'solapa' : 'solapas'} · del ${fechaImp(plan.nuevos[0].fecha)} al ${fechaImp(plan.nuevos[n - 1].fecha)}</div>
        <div class="imp-fila">
          <span class="imp-gasto">${plan.gastos} gastos</span>
          <span class="imp-ingreso">${plan.ingresos} ingresos</span>
        </div>
        ${plan.repetidos > 0 ? `<div class="dato-meta">${plan.repetidos} ya estaban cargados: no se repiten.</div>` : ''}
      </div>

      <div class="subtitulo">Así van a quedar</div>
      <div>
        ${ejemplos.map(m => `
          <div class="imp-ej">
            <span>${escapar(m.nota || m.categoria)}</span>
            <span class="${m.tipo === 'gasto' ? 'imp-gasto' : 'imp-ingreso'}">${m.tipo === 'gasto' ? '-' : '+'}${montoImp(m.monto)}</span>
            <small>${fechaImp(m.fecha)} · ${escapar(m.categoria)}</small>
          </div>`).join('')}
      </div>

      ${plan.categoriasNuevas.length ? `
      <div class="subtitulo">Categorías nuevas</div>
      <div class="dato-meta">No existen en Quipu, así que se crean solas:</div>
      <div class="imp-chips">${plan.categoriasNuevas.map(c => `<span class="imp-chip">${escapar(c.nombre)}</span>`).join('')}</div>` : ''}

      <div class="subtitulo">¿En qué cuenta los cargo?</div>
      <select id="imp-cuenta">
        ${listar('cuentas').map(c => `<option value="${c.id}" ${c.id === imp.cuentaId ? 'selected' : ''}>${escapar(c.nombre)}</option>`).join('')}
      </select>`}

      <details class="imp-caja" id="imp-solapas" ${imp.verSolapas ? 'open' : ''}>
        <summary>Solapas (${imp.elegidas.size} de ${imp.hojas.length})</summary>
        ${imp.hojas.map(h => h.omitida ? `
          <div class="imp-hoja omitida"><input type="checkbox" disabled> ${escapar(h.nombre)} <small>· ${h.motivo}</small></div>` : `
          <label class="imp-hoja"><input type="checkbox" data-hoja="${escapar(h.nombre)}" ${imp.elegidas.has(h.nombre) ? 'checked' : ''}>
            ${escapar(h.nombre)} <small>· ${plan.porHoja[h.nombre] ?? 0} mov.</small></label>`).join('')}
      </details>

      ${n > 0 ? `<button class="btn-chico imp-principal" id="imp-ok">Importar ${n} movimientos</button>` : ''}
      <div class="fila-botones" style="justify-content:flex-start">
        <button class="btn-chico" id="imp-corregir">Algo no está bien</button>
        <button class="btn-chico" id="imp-otra">Otra planilla</button>
        <button class="btn-chico" id="imp-volver">Cancelar</button>
      </div>
    </div>`;

  const cuenta = document.getElementById('imp-cuenta');
  if (cuenta) cuenta.addEventListener('change', () => { imp.cuentaId = cuenta.value; });

  document.getElementById('imp-solapas').addEventListener('toggle', (e) => { imp.verSolapas = e.target.open; });
  pantalla.querySelectorAll('[data-hoja]').forEach(caja => {
    caja.addEventListener('change', () => {
      if (caja.checked) imp.elegidas.add(caja.dataset.hoja);
      else imp.elegidas.delete(caja.dataset.hoja);
      mostrarResumenImportacion();
    });
  });

  const ok = document.getElementById('imp-ok');
  if (ok) ok.addEventListener('click', () => ejecutarImportacion(plan));
  document.getElementById('imp-corregir').addEventListener('click', mostrarCorregir);
  document.getElementById('imp-otra').addEventListener('click', () => { imp = null; mostrarElegirArchivo(); });
  document.getElementById('imp-volver').addEventListener('click', volverAAjustes);
}

// Solo si algo salió mal: preguntas simples por cada columna
function mostrarCorregir() {
  const pantalla = document.getElementById('pantalla');
  const grupos = Object.values(imp.grupos);

  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="titulo-pantalla"><span>Corregir columnas</span></div>
      <div class="dato-meta">Decime qué tiene cada columna. Abajo de cada título ves un ejemplo de tu planilla.</div>

      ${grupos.map((g, gi) => `
      <div class="imp-caja">
        <div class="subtitulo">${grupos.length > 1 ? 'Solapas ' + escapar(g.hojas[0]) + (g.hojas.length > 1 ? ' a ' + escapar(g.hojas[g.hojas.length - 1]) : '') + ' (' + g.hojas.length + ')' : 'Tus columnas'}</div>
        ${g.encabezados.map((titulo, ci) => titulo ? `
          <label class="imp-col">
            <span>"${escapar(titulo)}"<small>${escapar(textoCelda(g.ejemplo[ci])) || '—'}</small></span>
            <select data-grupo="${gi}" data-col="${ci}">
              ${Object.entries(CAMPOS_IMPORTAR).map(([campo, nombre]) =>
                `<option value="${campo}" ${g.mapa[ci] === campo ? 'selected' : ''}>${nombre}</option>`).join('')}
            </select>
          </label>` : '').join('')}
        ${columnaDe(g.mapa, 'monto') >= 0 ? `
          <div class="dato-meta">Los montos en positivo son:</div>
          <div class="fila-tipo">
            <button class="btn-tipo ${g.positivos === 'gasto' ? 'activo' : ''}" data-grupo="${gi}" data-positivos="gasto">Gastos</button>
            <button class="btn-tipo ${g.positivos === 'ingreso' ? 'activo' : ''}" data-grupo="${gi}" data-positivos="ingreso">Ingresos</button>
          </div>` : ''}
      </div>`).join('')}

      <div id="imp-error" class="error"></div>
      <button class="btn-chico imp-principal" id="imp-listo">Listo, ver resumen</button>
    </div>`;

  // Elegir qué es una columna (cada cosa puede estar en una sola columna)
  pantalla.querySelectorAll('select[data-grupo]').forEach(sel => {
    sel.addEventListener('change', () => {
      const g = grupos[+sel.dataset.grupo];
      if (sel.value !== 'nada') {
        Object.keys(g.mapa).forEach(k => { if (g.mapa[k] === sel.value) g.mapa[k] = 'nada'; });
      }
      g.mapa[sel.dataset.col] = sel.value;
      mostrarCorregir();
    });
  });

  pantalla.querySelectorAll('[data-positivos]').forEach(boton => {
    boton.addEventListener('click', () => {
      grupos[+boton.dataset.grupo].positivos = boton.dataset.positivos;
      mostrarCorregir();
    });
  });

  document.getElementById('imp-listo').addEventListener('click', () => {
    const mal = grupos.find(g => !mapaSirve(g.mapa));
    if (mal) {
      document.getElementById('imp-error').textContent =
        'En "' + mal.hojas[0] + '" falta elegir la Fecha y al menos un Monto, Gasto o Ingreso.';
      return;
    }
    mostrarResumenImportacion();
  });
}
// ===== fin de importar.js =====