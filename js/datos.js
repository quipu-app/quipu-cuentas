// ===== Quipu Cuentas: datos =====
// Todo lo que la app guarda vive en un solo objeto: "estado".

const CLAVE_GUARDADO = 'quipu-cuentas';
const VERSION_FORMATO = 1;

// ---------- Utilidades ----------

function nuevoId() {
  return crypto.randomUUID();
}

function ahora() {
  return new Date().toISOString();
}

// Los montos se guardan en centavos (enteros) para evitar errores de redondeo.
// $4.500,50 se guarda como 450050.
function aCentavos(pesos) {
  return Math.round(Number(pesos) * 100);
}

function aPesos(centavos) {
  return centavos / 100;
}

function formatearMonto(centavos) {
  const signo = centavos < 0 ? '-' : '';
  return signo + '$' + Math.abs(aPesos(centavos)).toLocaleString('es-AR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
}

// ---------- Estado inicial ----------

function categoriasIniciales() {
  const base = [
    ['Hogar', '#6AAAD0', 'gasto'],
    ['Comida', '#E8743B', 'gasto'],
    ['Transporte', '#EFC13F', 'gasto'],
    ['Salidas', '#B84B4B', 'gasto'],
    ['Salud', '#71A65A', 'gasto'],
    ['Servicios', '#9C9EA6', 'gasto'],
    ['Otros gastos', '#8C5843', 'gasto'],
    ['Sueldo', '#71A65A', 'ingreso'],
    ['Otros ingresos', '#6AAAD0', 'ingreso']
  ];
  return base.map(([nombre, color, tipo]) => registroNuevo({ nombre, color, tipo }));
}

function cuentasIniciales() {
  return [registroNuevo({ nombre: 'Efectivo', saldo_inicial: 0 })];
}

function estadoVacio() {
  return {
    version_formato: VERSION_FORMATO,
    categorias: categoriasIniciales(),
    cuentas: cuentasIniciales(),
    movimientos: [],
    fijos: [],
    metas: [],
    aportes: [],
    presupuestos: [],
    compartidas: [],
    gastos_compartidos: [],
    aportes_pozo: [],
    ajustes: { sonido: true, volumen: 70, ultimo_cierre: null }
  };
}

// Campos que lleva TODO registro (necesarios para sincronizar con Drive).
function registroNuevo(campos) {
  const fecha = ahora();
  return { id: nuevoId(), creado: fecha, modificado: fecha, borrado: false, ...campos };
}

// ---------- Guardar y cargar ----------

let estado = null;

function cargarDatos() {
  try {
    const texto = localStorage.getItem(CLAVE_GUARDADO);
    estado = texto ? JSON.parse(texto) : estadoVacio();
  } catch (e) {
    console.error('No se pudieron leer los datos', e);
    estado = estadoVacio();
  }
  if (!estado.ajustes) estado.ajustes = {};
  if (!estado.compartidas) estado.compartidas = [];   // datos de antes de las compartidas
  if (!estado.gastos_compartidos) estado.gastos_compartidos = [];
  if (!estado.aportes_pozo) estado.aportes_pozo = [];
  return estado;
}

function guardarDatos() {
  localStorage.setItem(CLAVE_GUARDADO, JSON.stringify(estado));
}

// ---------- Operaciones generales ----------
// "coleccion" es el nombre de la lista: 'movimientos', 'metas', etc.

function crear(coleccion, campos) {
  const registro = registroNuevo(campos);
  estado[coleccion].push(registro);
  guardarDatos();
  return registro;
}

function actualizar(coleccion, id, cambios) {
  const registro = estado[coleccion].find(r => r.id === id);
  if (!registro) return null;
  Object.assign(registro, cambios, { modificado: ahora() });
  guardarDatos();
  return registro;
}

// Borrado suave: no se elimina, se marca. Así la sincronización se entera.
function borrar(coleccion, id) {
  return actualizar(coleccion, id, { borrado: true });
}

function listar(coleccion) {
  return estado[coleccion].filter(r => !r.borrado);
}

function buscar(coleccion, id) {
  return estado[coleccion].find(r => r.id === id && !r.borrado) || null;
}

// ---------- Operaciones específicas ----------

// Gasto o ingreso común.
function cargarMovimiento({ tipo, pesos, fecha, categoria_id, cuenta_id, nota = '' }) {
  return crear('movimientos', {
    tipo,                       // 'gasto' | 'ingreso'
    monto: aCentavos(pesos),
    fecha,                      // 'AAAA-MM-DD'
    categoria_id,
    cuenta_id,
    nota
  });
}

// Compra en cuotas: genera un movimiento por mes, unidos por grupo_cuotas.
function cargarEnCuotas({ pesos, cuotas, fecha, categoria_id, cuenta_id, nota = '' }) {
  const grupo = nuevoId();
  const montoCuota = Math.round(aCentavos(pesos) / cuotas);
  const [a, m, d] = fecha.split('-').map(Number);
  const creados = [];
  for (let i = 0; i < cuotas; i++) {
    const f = new Date(a, m - 1 + i, d);
    const fechaCuota = f.getFullYear() + '-' +
      String(f.getMonth() + 1).padStart(2, '0') + '-' +
      String(f.getDate()).padStart(2, '0');
    creados.push(crear('movimientos', {
      tipo: 'gasto',
      monto: montoCuota,
      fecha: fechaCuota,
      categoria_id,
      cuenta_id,
      nota,
      grupo_cuotas: grupo,
      cuota: { numero: i + 1, total: cuotas }
    }));
  }
  return creados;
}

// Pasar plata de una cuenta a otra (ej. banco → efectivo).
function transferir({ pesos, fecha, cuenta_id, cuenta_destino_id, nota = '' }) {
  return crear('movimientos', {
    tipo: 'transferencia',
    monto: aCentavos(pesos),
    fecha,
    cuenta_id,
    cuenta_destino_id,
    nota
  });
}

// Saldo actual de una cuenta: saldo inicial + ingresos - gastos ± transferencias
// - lo apartado para metas desde esa cuenta.
function saldoDeCuenta(cuenta_id) {
  const cuenta = buscar('cuentas', cuenta_id);
  if (!cuenta) return 0;

  const saldo = listar('movimientos').reduce((total, mov) => {
    if (mov.tipo === 'ingreso' && mov.cuenta_id === cuenta_id) return total + mov.monto;
    if (mov.tipo === 'gasto' && mov.cuenta_id === cuenta_id) return total - mov.monto;
    if (mov.tipo === 'transferencia') {
      if (mov.cuenta_id === cuenta_id) return total - mov.monto;
      if (mov.cuenta_destino_id === cuenta_id) return total + mov.monto;
    }
    return total;
  }, cuenta.saldo_inicial);

  const apartado = listar('aportes')
    .filter(a => a.cuenta_id === cuenta_id)
    .reduce((total, a) => total + a.monto, 0);

  return saldo - apartado;
}
