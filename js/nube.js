// ===== Quipu Cuentas: la nube de las cuentas compartidas =====
// Usa la misma base de Firebase que las notas compartidas de Quipu Asistente, en su propia
// carpeta "cuentas". Cada compartida es un documento con su código; adentro tiene dos listas:
//   integrantes/  → una ficha por persona (nombre y foto)
//   registros/    → cada gasto y cada aporte al pozo
// Así, si dos personas cargan algo al mismo tiempo, se guardan las dos cosas.

const NUBE = (() => {
  const CONFIG = { apiKey: 'AIzaSyANcjafD4CsUufOB3zJgZRYrMjZLMRsnS8', projectId: 'quipu-a14a5' };
  const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';   // sin 0/O ni 1/I/L: fáciles de dictar
  const CLAVE_SESION = 'quipu-cuentas.nube';
  const BASE = `https://firestore.googleapis.com/v1/projects/${CONFIG.projectId}/databases/(default)/documents/cuentas`;

  class NubeError extends Error {}

  // Hace un pedido y devuelve { estado, cuerpo }. Si la red se cuelga, corta a los 15 segundos.
  async function pedir(metodo, url, { datos = null, token = null, formulario = false } = {}) {
    const opciones = { method: metodo, headers: {} };
    if (datos !== null) {
      if (formulario) {
        opciones.headers['Content-Type'] = 'application/x-www-form-urlencoded';
        opciones.body = new URLSearchParams(datos).toString();
      } else {
        opciones.headers['Content-Type'] = 'application/json';
        opciones.body = JSON.stringify(datos);
      }
    }
    if (token) opciones.headers['Authorization'] = 'Bearer ' + token;
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), 15000);
    opciones.signal = corte.signal;
    let respuesta;
    try {
      respuesta = await fetch(url, opciones);
    } catch (e) {
      throw new NubeError('Sin conexión a internet');
    } finally {
      clearTimeout(reloj);
    }
    let cuerpo = {};
    try { cuerpo = await respuesta.json(); } catch (e) {}
    return { estado: respuesta.status, cuerpo };
  }

  // Identidad anónima de este celu: la renueva si venció o pide una nueva (sin usuario ni contraseña)
  let pidiendoSesion = null;
  function sesion() {
    if (!pidiendoSesion) pidiendoSesion = obtenerSesion().finally(() => { pidiendoSesion = null; });
    return pidiendoSesion;
  }

  async function obtenerSesion() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(CLAVE_SESION)); } catch (e) {}
    const ahoraSeg = Date.now() / 1000;
    if (s && s.expira > ahoraSeg + 60) return s;
    if (s) {
      const { estado, cuerpo } = await pedir('POST',
        `https://securetoken.googleapis.com/v1/token?key=${CONFIG.apiKey}`,
        { datos: { grant_type: 'refresh_token', refresh_token: s.refresco }, formulario: true });
      s = estado === 200 ? { token: cuerpo.id_token, refresco: cuerpo.refresh_token, uid: cuerpo.user_id,
                             expira: ahoraSeg + Number(cuerpo.expires_in) } : null;
    }
    if (!s) {
      const { estado, cuerpo } = await pedir('POST',
        `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${CONFIG.apiKey}`,
        { datos: { returnSecureToken: true } });
      if (estado !== 200) throw new NubeError('No pude conectarme con la nube');
      s = { token: cuerpo.idToken, refresco: cuerpo.refreshToken, uid: cuerpo.localId,
            expira: ahoraSeg + Number(cuerpo.expiresIn) };
    }
    localStorage.setItem(CLAVE_SESION, JSON.stringify(s));
    return s;
  }

  // Cada documento guarda su contenido como texto JSON en el campo "datos"
  const aCampos = (obj) => ({ fields: { datos: { stringValue: JSON.stringify(obj) } } });
  function deCampos(doc) {
    try { return JSON.parse(doc.fields.datos.stringValue); } catch (e) { return null; }
  }

  function revisar(estado) {
    if (estado === 403) throw new NubeError('La nube no dejó guardar (revisá las reglas de Firebase)');
    if (estado !== 200) throw new NubeError('La nube respondió ' + estado);
  }

  // Un documento (o null si no existe). ruta: "K7M4QX2P" o "K7M4QX2P/registros/<id>"
  async function bajar(ruta) {
    const s = await sesion();
    const { estado, cuerpo } = await pedir('GET', `${BASE}/${ruta}`, { token: s.token });
    if (estado === 404) return null;
    revisar(estado);
    return deCampos(cuerpo);
  }

  async function subir(ruta, obj) {
    const s = await sesion();
    const { estado } = await pedir('PATCH', `${BASE}/${ruta}`, { datos: aCampos(obj), token: s.token });
    revisar(estado);
  }

  // Todos los documentos de una lista (integrantes o registros), de a 300
  async function bajarLista(ruta) {
    const s = await sesion();
    const todos = [];
    let pagina = '';
    do {
      const url = `${BASE}/${ruta}?pageSize=300` + (pagina ? '&pageToken=' + encodeURIComponent(pagina) : '');
      const { estado, cuerpo } = await pedir('GET', url, { token: s.token });
      if (estado === 404) break;
      revisar(estado);
      (cuerpo.documents || []).forEach(doc => {
        const obj = deCampos(doc);
        if (obj) todos.push(obj);
      });
      pagina = cuerpo.nextPageToken || '';
    } while (pagina);
    return todos;
  }

  // "k7m4-qx2p " → "K7M4QX2P"
  function normalizar(texto) {
    return String(texto || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  // "K7M4QX2P" → "K7M4-QX2P" (para mostrarlo y dictarlo)
  function lindo(codigo) {
    return codigo.slice(0, 4) + '-' + codigo.slice(4);
  }

  // Inventa un código de 8 que no esté usado
  async function codigoLibre() {
    for (let i = 0; i < 5; i++) {
      const azar = crypto.getRandomValues(new Uint32Array(8));
      const codigo = Array.from(azar, (n) => ALFABETO[n % ALFABETO.length]).join('');
      if ((await bajar(codigo)) === null) return codigo;
    }
    throw new NubeError('No pude generar un código, probá de nuevo');
  }

  const mensaje = (error) => (error instanceof NubeError ? error.message : 'Algo salió mal con la nube');

  return { bajar, subir, bajarLista, normalizar, lindo, codigoLibre, mensaje, NubeError };
})();

// ---------- Sincronizar una compartida ----------
// Regla simple para todo: si el mismo dato cambió en dos celus, gana el cambio más nuevo.

// La información general: nombre, categorías y pozo
const infoDeCompartida = (comp) => ({
  id: comp.id,
  nombre: comp.nombre,
  categorias: comp.categorias,
  pozo: comp.pozo || null,
  info_modificado: comp.info_modificado || comp.creado
});

// Mi ficha de integrante, con mi nombre y mi foto de ahora
// ("unido" es cuándo entré: con eso todos los celus ordenan igual a los integrantes y les dan los mismos colores)
function miFicha(comp) {
  const perfil = estado.ajustes.perfil || {};
  const actual = comp.integrantes.find(i => i.id === idDeMiPerfil());
  return {
    id: idDeMiPerfil(),
    unido: (actual && actual.unido) || ahora(),
    nombre: perfil.nombre || 'Sin nombre',
    foto: perfil.foto || null,
    modificado: perfil.modificado || ahora(),
    borrado: false
  };
}

// Los gastos y aportes de una compartida, como "registros" (cada uno sabe de qué tipo es)
function registrosLocales(id) {
  return [
    ...estado.gastos_compartidos.filter(g => g.compartida_id === id).map(g => ({ ...g, tipo: 'gasto' })),
    ...estado.aportes_pozo.filter(a => a.compartida_id === id).map(a => ({ ...a, tipo: 'aporte' }))
  ];
}

// Guarda un registro que vino de la nube, sin tocarle la fecha de modificación
function guardarRegistroDeNube(registro) {
  const lista = registro.tipo === 'aporte' ? estado.aportes_pozo : estado.gastos_compartidos;
  const { tipo, ...datos } = registro;
  const posicion = lista.findIndex(r => r.id === registro.id);
  if (posicion >= 0) lista[posicion] = datos;
  else lista.push(datos);
}

const sincronizando = new Set();   // compartidas que se están sincronizando ahora

// Trae lo nuevo de la nube y sube lo nuevo de este celu.
// Devuelve { cambios, nuevos }: si cambió algo acá, y los registros nuevos que cargaron otros.
async function sincronizarCompartida(id) {
  const comp = buscar('compartidas', id);
  if (!comp || !comp.codigo || sincronizando.has(id)) return { cambios: false, nuevos: [] };
  sincronizando.add(id);
  try {
    const codigo = comp.codigo;
    let cambios = false;

    // 1) Información general
    const infoNube = await NUBE.bajar(codigo);
    const infoLocal = infoDeCompartida(comp);
    if (infoNube && infoNube.info_modificado > infoLocal.info_modificado) {
      comp.nombre = infoNube.nombre;
      comp.categorias = infoNube.categorias;
      comp.pozo = infoNube.pozo;
      comp.info_modificado = infoNube.info_modificado;
      cambios = true;
    } else if (!infoNube || infoLocal.info_modificado > infoNube.info_modificado) {
      await NUBE.subir(codigo, infoLocal);
    }

    // 2) Integrantes: mi ficha siempre al día, y las de los demás
    const fichasNube = await NUBE.bajarLista(codigo + '/integrantes');
    const yo = miFicha(comp);
    const locales = new Map();
    comp.integrantes.forEach(i => locales.set(i.id, { ...i, borrado: false }));
    (comp.quitados || []).forEach(q => locales.set(q.id, { id: q.id, nombre: q.nombre, foto: null, modificado: q.modificado, borrado: true }));
    locales.set(yo.id, yo);

    const finales = new Map(locales);
    for (const ficha of fichasNube) {
      const local = locales.get(ficha.id);
      if (!local || (ficha.modificado || '') > (local.modificado || '')) {
        if (ficha.id !== yo.id) finales.set(ficha.id, ficha);
      }
    }
    for (const local of locales.values()) {
      const nube = fichasNube.find(f => f.id === local.id);
      if (!nube || (local.modificado || '') > (nube.modificado || '')) {
        await NUBE.subir(codigo + '/integrantes/' + local.id, local);
      }
    }
    const activos = [...finales.values()].filter(f => !f.borrado)
      .map(({ borrado, ...resto }) => resto);
    const quitados = [...finales.values()].filter(f => f.borrado)
      .map(f => ({ id: f.id, nombre: f.nombre, modificado: f.modificado }));
    // Por orden de llegada, igual en todos los celus (así cada uno tiene siempre el mismo color)
    activos.sort((a, b) => (a.unido || a.modificado || '').localeCompare(b.unido || b.modificado || ''));
    if (JSON.stringify(activos) !== JSON.stringify(comp.integrantes)) cambios = true;
    comp.integrantes = activos;
    comp.quitados = quitados;

    // 3) Gastos y aportes
    const registrosNube = await NUBE.bajarLista(codigo + '/registros');
    const delCelu = new Map(registrosLocales(id).map(r => [r.id, r]));
    const nuevos = [];
    for (const registro of registrosNube) {
      const local = delCelu.get(registro.id);
      if (!local || registro.modificado > local.modificado) {
        if (!local && !registro.borrado && registro.cargado_por !== yo.id) nuevos.push(registro);
        guardarRegistroDeNube(registro);
        cambios = true;
      }
    }
    for (const local of delCelu.values()) {
      const nube = registrosNube.find(r => r.id === local.id);
      if (!nube || local.modificado > nube.modificado) {
        await NUBE.subir(codigo + '/registros/' + local.id, local);
      }
    }

    comp.sincronizado = ahora();
    guardarDatos();
    return { cambios, nuevos };
  } finally {
    sincronizando.delete(id);
  }
}

// Comparte una compartida: inventa el código y sube todo
async function compartirEnNube(id) {
  const comp = buscar('compartidas', id);
  const codigo = await NUBE.codigoLibre();
  comp.codigo = codigo;
  if (!comp.info_modificado) comp.info_modificado = ahora();
  guardarDatos();
  await sincronizarCompartida(id);
  return codigo;
}

// Se suma a una compartida de otra persona con su código. Devuelve el id de la compartida.
async function unirseConCodigo(texto) {
  const codigo = NUBE.normalizar(texto);
  if (codigo.length !== 8) throw new NUBE.NubeError('El código tiene 8 letras y números');
  const yaEsta = listar('compartidas').find(c => c.codigo === codigo);
  if (yaEsta) return yaEsta.id;

  const info = await NUBE.bajar(codigo);
  if (!info) throw new NUBE.NubeError('No hay ninguna compartida con ese código');

  // Si la tenía y la había borrado, la recupera; si no, la crea con el mismo id que la original
  const vieja = estado.compartidas.find(c => c.id === info.id);
  if (vieja) estado.compartidas.splice(estado.compartidas.indexOf(vieja), 1);
  const fecha = ahora();
  estado.compartidas.push({
    id: info.id, creado: fecha, modificado: fecha, borrado: false,
    nombre: info.nombre, categorias: info.categorias, pozo: info.pozo,
    info_modificado: info.info_modificado,
    integrantes: [], quitados: [], codigo
  });
  guardarDatos();
  await sincronizarCompartida(info.id);
  return info.id;
}

// ---------- Sincronización automática ----------
// Mientras una compartida está abierta, se fija cada 20 segundos si hay novedades.
let relojNube = null;
let esperaNube = null;

// Pide una sincronización en un ratito (si se hacen varios cambios seguidos, sincroniza una sola vez)
function programarSincronizacion(id) {
  verNovedades(id);   // si la estás mirando, sus novedades ya están vistas
  clearTimeout(esperaNube);
  esperaNube = setTimeout(() => sincronizarYMostrar(id), 800);
  clearInterval(relojNube);
  relojNube = setInterval(() => {
    if (compartidaAbierta === id) sincronizarYMostrar(id);
    else clearInterval(relojNube);
  }, 20000);
}

async function sincronizarYMostrar(id) {
  const estadoNube = document.getElementById('co-estado-nube');
  try {
    const { cambios, nuevos } = await sincronizarCompartida(id);
    if (nuevos.length > 0 && typeof avisarNovedades === 'function') avisarNovedades(id, nuevos);
    // Si cambió algo y no estás escribiendo en un formulario, se redibuja la pantalla
    const escribiendo = [...document.querySelectorAll('#pantalla .nueva-cat')].some(caja => !caja.hidden);
    if (cambios && compartidaAbierta === id && !escribiendo) mostrarCompartida(id, { desdeNube: true });
    else if (document.getElementById('co-estado-nube')) document.getElementById('co-estado-nube').textContent = 'Sincronizado recién';
  } catch (e) {
    if (estadoNube && document.body.contains(estadoNube)) estadoNube.textContent = NUBE.mensaje(e);
  }
}

// ---------- Avisos de novedades ----------
// Cuando otro carga algo en una compartida, la pantallita lo cuenta, la lente destella
// y la luz amarilla parpadea hasta que lo mirás. En Cuentas, la compartida muestra cuántas novedades tiene.

// La pantallita escribe en mayúsculas y sin tildes
const sinTildes = (texto) => String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

// "LU CARGO $8.000", "LU PUSO $50.000 AL POZO" o "3 NOVEDADES EN CASA"
function textoNovedad(comp, nuevos) {
  if (nuevos.length > 1) return nuevos.length + ' NOVEDADES EN ' + sinTildes(comp.nombre);
  const registro = nuevos[0];
  const quien = comp.integrantes.find(i => i.id === registro.cargado_por);
  const nombre = sinTildes(quien ? quien.nombre : 'Alguien');
  return registro.tipo === 'aporte'
    ? nombre + ' PUSO ' + formatearMonto(registro.monto) + ' AL POZO'
    : nombre + ' CARGO ' + formatearMonto(registro.monto);
}

function avisarNovedades(id, nuevos) {
  const comp = buscar('compartidas', id);
  if (!comp) return;
  const texto = textoNovedad(comp, nuevos);
  destelloLente();

  // Si justo la estás mirando: aviso cortito y listo
  if (compartidaAbierta === id) {
    pantallita.textContent = texto;
    luz('amarilla', true);
    setTimeout(() => luz('amarilla', false), 3000);
    return;
  }

  // Si no: queda anotado hasta que la abras
  comp.sin_ver = (comp.sin_ver || 0) + nuevos.length;
  guardarDatos();
  pantallita.textContent = texto;
  pantallita.classList.add('novedad');
  pantallita.dataset.compartida = id;
  luces.amarilla.classList.add('parpadeo');

  // Si estás en Cuentas (y no escribiendo), se redibuja para mostrar el globito de novedades
  const escribiendo = [...document.querySelectorAll('#pantalla .nueva-cat')].some(caja => !caja.hidden);
  if (document.querySelector('.fila-compartida') && !escribiendo) mostrarCuentas();
}

// Al abrir una compartida, sus novedades quedan vistas
function verNovedades(id) {
  const comp = buscar('compartidas', id);
  if (comp && comp.sin_ver) {
    comp.sin_ver = 0;
    guardarDatos();
  }
  if (pantallita.dataset.compartida === id) {
    pantallita.classList.remove('novedad');
    delete pantallita.dataset.compartida;
    luces.amarilla.classList.remove('parpadeo');
  }
}

// Se fija si hay novedades en las compartidas que no estás mirando
async function revisarCompartidas() {
  const conCodigo = listar('compartidas').filter(c => c.codigo && c.id !== compartidaAbierta);
  for (const comp of conCodigo) {
    try {
      const { nuevos } = await sincronizarCompartida(comp.id);
      if (nuevos.length > 0) avisarNovedades(comp.id, nuevos);
    } catch (e) {
      // Sin internet o la nube no respondió: se vuelve a probar en un rato
    }
  }
}

// Al abrir la app (después del saludo), cada minuto mientras está abierta, y al volver a ella
window.addEventListener('load', () => {
  setTimeout(revisarCompartidas, 4000);
  setInterval(revisarCompartidas, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) revisarCompartidas(); });

  // Tocar la pantallita con una novedad abre esa compartida
  pantallita.addEventListener('click', (evento) => {
    if (!pantallita.classList.contains('novedad')) return;
    evento.stopImmediatePropagation();   // que no abra el cierre de mes a la vez
    const id = pantallita.dataset.compartida;
    lente.classList.remove('dormida');
    pantalla.classList.remove('apagada');
    pantalla.scrollTop = 0;
    ultimaFuncion = 'cuentas';
    mostrarCompartida(id);
  }, true);
});
