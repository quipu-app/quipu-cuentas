// ===== Quipu Cuentas: cierre de mes =====

let pasoCierre = 1;            // 1 = confirmar saldos, 2 = qué hacer con lo que sobró
let eligioApartar = false;     // en el paso 2: true = mostrar los campos para apartar
let volverAlCierre = false;    // true = se fue a Metas a crear una meta desde el cierre
let metaPreElegida = null;     // meta recién creada, para dejarla elegida al volver

// Devuelve el mes anterior si hay que cerrarlo, o null si no hace falta
function mesPendienteDeCierre() {
  const anterior = moverMes(mesActual(), -1);
  const ultimo = estado.ajustes.ultimo_cierre || null;
  if (ultimo && ultimo >= anterior) return null;
  const hayDatos = listar('movimientos').some(m => m.fecha.slice(0, 7) <= anterior);
  return hayDatos ? anterior : null;
}

function ultimoDiaDelMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  const dia = new Date(a, m, 0).getDate();
  return mes + '-' + String(dia).padStart(2, '0');
}

function nombreMesSolo(mes) {
  return NOMBRES_MES[Number(mes.slice(5)) - 1];
}

// Igual que ajustarSaldo(), pero con la fecha del mes que se cierra
function registrarDiferencia(cuentaId, pesosReales, fecha) {
  const diferencia = aCentavos(pesosReales) - saldoDeCuenta(cuentaId);
  if (diferencia === 0) return 0;

  const tipo = diferencia < 0 ? 'gasto' : 'ingreso';
  crear('movimientos', {
    tipo,
    monto: Math.abs(diferencia),
    fecha,
    categoria_id: categoriaSinRegistrar(tipo).id,
    cuenta_id: cuentaId,
    nota: 'Ajuste de cierre',
    ajuste: true
  });
  return diferencia;
}

// Avisa en la pantallita y hace parpadear la luz amarilla si hay un mes sin cerrar
function avisarCierrePendiente() {
  const mes = mesPendienteDeCierre();
  pantallita.classList.toggle('pendiente', !!mes);
  luces.amarilla.classList.toggle('parpadeo', !!mes);
  if (mes) pantallita.textContent = 'CERRAR ' + nombreMesSolo(mes).toUpperCase();
}

function abrirCierre() {
  if (!mesPendienteDeCierre()) return;
  pantalla.classList.remove('apagada');
  lente.classList.remove('dormida');
  ultimaFuncion = null;
  pasoCierre = 1;
  eligioApartar = false;
  pantallita.textContent = 'CIERRE DE MES';
  mostrarCierre();
}

function mostrarCierre() {
  const mes = mesPendienteDeCierre();
  if (!mes) return;
  pantalla.scrollTop = 0;
  if (pasoCierre === 1) mostrarPasoSaldos(mes);
  else if (eligioApartar) mostrarApartar(mes);
  else mostrarPregunta(mes);
}

// Se llama desde Metas cuando se crea una meta viniendo del cierre
function volverDeMetasAlCierre(metaId) {
  volverAlCierre = false;
  metaPreElegida = metaId;
  ultimaFuncion = null;
  pasoCierre = 2;
  eligioApartar = true;
  mostrarCierre();
}

// ---------- Paso 1: resumen y saldos reales ----------

function mostrarPasoSaldos(mes) {
  const { ingresos, gastos } = totalesDelMes(mes);
  const quedo = ingresos - gastos;
  const cuentas = listar('cuentas');

  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="titulo-pantalla"><span>Cierre de ${nombreMesSolo(mes)}</span></div>
      <div class="dato-meta">
        Ingresaron ${formatearMonto(ingresos)} · Gastaste ${formatearMonto(gastos)} ·
        Te quedó <span class="${quedo < 0 ? 'negativo' : 'positivo'}">${formatearMonto(quedo)}</span>
      </div>

      <div class="subtitulo">Paso 1 de 2: revisá tus cuentas</div>
      <div class="dato-meta">Fijate si tenés lo mismo que dice Quipu. Si en alguna no, escribí cuánto tenés de verdad.</div>

      <div class="lista-metas">
        ${cuentas.map(c => `
          <div class="tarjeta-meta">
            <span class="fila-meta">
              <span>${escapar(c.nombre)}</span>
              <span class="dato-meta">Quipu dice ${formatearMonto(saldoDeCuenta(c.id))}</span>
            </span>
            <input class="cierre-real" data-id="${c.id}" inputmode="decimal"
                   placeholder="¿Cuánto tenés? (vacío = coincide)" autocomplete="off">
          </div>`).join('')}
      </div>

      <button class="btn-guardar" id="ci-confirmar">Siguiente →</button>
    </div>`;

  document.getElementById('ci-confirmar').addEventListener('click', () => {
    const fecha = ultimoDiaDelMes(mes);
    let totalDiferencia = 0;
    pantalla.querySelectorAll('.cierre-real').forEach(campo => {
      const texto = campo.value.trim();
      if (texto) totalDiferencia += registrarDiferencia(campo.dataset.id, leerMonto(texto), fecha);
    });

    pasoCierre = 2;
    eligioApartar = false;
    mostrarCierre();
    if (totalDiferencia !== 0) {
      avisoGuardado('AJUSTE ' + (totalDiferencia > 0 ? '+' : '') + formatearMonto(totalDiferencia));
    } else {
      pantallita.textContent = 'SALDOS OK';
    }
  });
}

// ---------- Paso 2a: la pregunta ----------

function mostrarPregunta(mes) {
  const { ingresos, gastos } = totalesDelMes(mes);
  const sobrante = ingresos - gastos;

  // Si no sobró nada, no hay nada que decidir
  if (sobrante <= 0) {
    pantalla.innerHTML = `
      <div class="form-cargar">
        <div class="subtitulo">Paso 2 de 2</div>
        <div class="titulo-pantalla"><span>Este mes no sobró</span></div>
        <div class="dato-meta">Gastaste ${formatearMonto(-sobrante)} más de lo que ingresó. El mes que viene puede salir mejor.</div>
        <button class="btn-guardar" id="ci-terminar">Cerrar ${nombreMesSolo(mes)}</button>
      </div>`;
    document.getElementById('ci-terminar').addEventListener('click', () => terminarCierre(mes));
    return;
  }

  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="subtitulo">Paso 2 de 2</div>
      <div class="titulo-pantalla"><span>Te quedaron ${formatearMonto(sobrante)}</span></div>
      <div class="dato-meta">¿Qué querés hacer con esta plata?</div>

      <button class="btn-guardar" id="ci-opcion-apartar">Apartarla para una meta</button>
      <button class="btn-guardar" id="ci-opcion-dejar" style="background:#6AAAD0">Dejarla en mis cuentas</button>
    </div>`;

  document.getElementById('ci-opcion-apartar').addEventListener('click', () => {
    const metas = listar('metas').filter(m => aportadoEnMeta(m.id) < m.objetivo);

    // Sin metas: va a Metas con el formulario abierto, y al crearla vuelve acá
    if (metas.length === 0) {
      volverAlCierre = true;
      ultimaFuncion = 'metas';
      pantallita.textContent = 'NUEVA META';
      mostrarMetas({ abrirNueva: true });
      return;
    }

    eligioApartar = true;
    mostrarCierre();
  });

  document.getElementById('ci-opcion-dejar').addEventListener('click', () => terminarCierre(mes));
}

// ---------- Paso 2b: apartar para una meta ----------

function mostrarApartar(mes) {
  const { ingresos, gastos } = totalesDelMes(mes);
  const sobrante = ingresos - gastos;
  const metas = listar('metas').filter(m => aportadoEnMeta(m.id) < m.objetivo);
  const cuentas = listar('cuentas');

  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="subtitulo">Paso 2 de 2</div>
      <div class="titulo-pantalla"><span>Apartar para una meta</span></div>
      <div class="dato-meta">Te quedaron ${formatearMonto(sobrante)}. Podés apartar todo o una parte.</div>

      <label>Meta
        <select id="ci-meta">
          ${metas.map(m => `<option value="${m.id}" ${m.id === metaPreElegida ? 'selected' : ''}>${escapar(m.nombre)}</option>`).join('')}
        </select>
      </label>
      <label>Sale de
        <select id="ci-cuenta">${cuentas.map(c => `<option value="${c.id}">${escapar(c.nombre)}</option>`).join('')}</select>
      </label>
      <input id="ci-monto" class="monto" inputmode="decimal" autocomplete="off"
             value="${String(aPesos(sobrante)).replace('.', ',')}">

      <div id="ci-error" class="error"></div>
      <div class="fila-botones">
        <button class="btn-chico" id="ci-volver">← Volver</button>
        <button class="btn-chico" id="ci-apartar">Apartar y cerrar</button>
      </div>
    </div>`;

  metaPreElegida = null;
  pantallita.textContent = 'CIERRE DE MES';

  document.getElementById('ci-volver').addEventListener('click', () => {
    eligioApartar = false;
    mostrarCierre();
  });

  document.getElementById('ci-apartar').addEventListener('click', () => {
    const pesos = leerMonto(document.getElementById('ci-monto').value);
    if (pesos <= 0) { document.getElementById('ci-error').textContent = 'Poné cuánto querés apartar'; return; }

    const metaId = document.getElementById('ci-meta').value;
    const meta = buscar('metas', metaId);
    const antes = aportadoEnMeta(metaId);
    crear('aportes', {
      meta_id: metaId,
      cuenta_id: document.getElementById('ci-cuenta').value,
      monto: aCentavos(pesos),
      fecha: ultimoDiaDelMes(mes)
    });
    const cumplida = antes < meta.objetivo && aportadoEnMeta(metaId) >= meta.objetivo;
    terminarCierre(mes, cumplida);
  });
}

// ---------- Fin ----------

function terminarCierre(mes, metaCumplida = false) {
  estado.ajustes.ultimo_cierre = mes;
  guardarDatos();

  pantallita.classList.remove('pendiente');
  luces.amarilla.classList.remove('parpadeo');

  mesTablero = mes;
  filtroCategoria = null;
  movimientoAbierto = null;
  ultimaFuncion = 'tablero';
  mostrarTablero();

  if (metaCumplida) festejarMeta();
  else avisoGuardado('MES CERRADO');
}