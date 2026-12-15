// ===== Quipu Cuentas: tecla Cuentas =====

let cuentaEditando = null;    // id de la cuenta que se está renombrando
let cuentaAjustando = null;   // id de la cuenta a la que se le ajusta el saldo

// ---------- Ajuste de saldo (también lo va a usar el cierre de mes) ----------

// Busca la categoría "Sin registrar" del tipo pedido; si no existe, la crea
function categoriaSinRegistrar(tipo) {
  const existente = listar('categorias').find(c => c.tipo === tipo && c.nombre === 'Sin registrar');
  return existente || crear('categorias', { nombre: 'Sin registrar', color: '#9C9EA6', tipo });
}

// Deja la cuenta con el saldo real, registrando la diferencia.
// Devuelve la diferencia en centavos (0 si ya estaba bien).
function ajustarSaldo(cuentaId, pesosReales) {
  const diferencia = aCentavos(pesosReales) - saldoDeCuenta(cuentaId);
  if (diferencia === 0) return 0;

  const tipo = diferencia < 0 ? 'gasto' : 'ingreso';
  crear('movimientos', {
    tipo,
    monto: Math.abs(diferencia),
    fecha: hoyTexto(),
    categoria_id: categoriaSinRegistrar(tipo).id,
    cuenta_id: cuentaId,
    nota: 'Ajuste de saldo',
    ajuste: true
  });
  return diferencia;
}

// ---------- Pantalla ----------

function mostrarCuentas(opciones = {}) {
  const pantalla = document.getElementById('pantalla');
  const editar = !!opciones.editar;
  cuentaEditando = null;
  cuentaAjustando = null;

  const cuentas = listar('cuentas');
  const total = cuentas.reduce((suma, c) => suma + saldoDeCuenta(c.id), 0);
  const opcionesCuentas = cuentas.map(c => `<option value="${c.id}">${escapar(c.nombre)}</option>`).join('');

  pantalla.innerHTML = `
    <div class="form-cargar">
      <div class="titulo-pantalla"><span>Cuentas</span></div>

      <div class="fila-botones">
        ${editar ? '' : '<button class="btn-chico" id="cu-nueva">+ Cuenta</button>'}
        ${editar ? '' : '<button class="btn-chico" id="cu-transferir">Transferir</button>'}
        <button class="btn-chico" id="cu-editar">${editar ? 'Listo' : 'Editar'}</button>
      </div>

      <div class="nueva-cat" id="cu-form" hidden>
        <input id="cu-nombre" placeholder="Nombre (ej. Banco, Tarjeta...)" maxlength="24" autocomplete="off">
        <input id="cu-saldo" inputmode="decimal" placeholder="Saldo actual (opcional)" autocomplete="off">
        <button class="btn-chico" id="cu-crear">Crear</button>
      </div>

      <div class="nueva-cat" id="cu-form-transferir" hidden>
        <label>Desde <select id="tr-desde">${opcionesCuentas}</select></label>
        <label>Hacia <select id="tr-hacia">${opcionesCuentas}</select></label>
        <input id="tr-monto" class="monto" inputmode="decimal" placeholder="$ 0" autocomplete="off">
        <label>Fecha <input id="tr-fecha" type="date" value="${hoyTexto()}"></label>
        <button class="btn-chico" id="tr-confirmar">Transferir</button>
      </div>

      <div class="nueva-cat" id="cu-caja-ajuste" hidden>
        <b id="aj-titulo"></b>
        <span id="aj-segun"></span>
        <input id="aj-real" inputmode="decimal" placeholder="¿Cuánto tenés de verdad?" autocomplete="off">
        <button class="btn-chico" id="aj-confirmar">Ajustar</button>
      </div>

      <div class="nueva-cat" id="cu-caja-editar" hidden>
        <input id="cu-renombre" maxlength="24" autocomplete="off">
        <div class="fila-botones">
          <button class="btn-chico btn-peligro" id="cu-borrar">Borrar</button>
          <button class="btn-chico" id="cu-guardar-nombre">Guardar</button>
        </div>
      </div>

      <div class="lista-cuentas">
        ${cuentas.map(c => {
          const saldo = saldoDeCuenta(c.id);
          return `
          <button class="fila-cuenta" data-id="${c.id}">
            <span>${editar ? '✎ ' : ''}${escapar(c.nombre)}</span>
            <span class="${saldo < 0 ? 'negativo' : ''}">${formatearMonto(saldo)}</span>
          </button>`;
        }).join('')}
      </div>

      <div class="fila-total">
        <span>Total</span>
        <span class="${total < 0 ? 'negativo' : ''}">${formatearMonto(total)}</span>
      </div>

      ${editar ? '' : '<div class="dato-meta">Tocá una cuenta para ajustar su saldo real.</div>'}
      ${editar || typeof bloqueCompartidas !== 'function' ? '' : bloqueCompartidas()}
      <div id="cu-error" class="error"></div>
    </div>`;

  const error = document.getElementById('cu-error');
  if (!editar && typeof enlazarCompartidas === 'function') enlazarCompartidas(error);

  // Abre una caja y cierra las otras, para que no se amontonen
  function abrirCaja(id) {
    ['cu-form', 'cu-form-transferir', 'cu-caja-ajuste'].forEach(otra => {
      const caja = document.getElementById(otra);
      caja.hidden = otra === id ? !caja.hidden : true;
    });
    error.textContent = '';
  }

  // ----- Cuenta nueva -----
  const botonNueva = document.getElementById('cu-nueva');
  if (botonNueva) {
    botonNueva.addEventListener('click', () => {
      abrirCaja('cu-form');
      document.getElementById('cu-nombre').focus();
    });
  }

  document.getElementById('cu-crear').addEventListener('click', () => {
    const nombre = document.getElementById('cu-nombre').value.trim();
    if (!nombre) { error.textContent = 'Poné un nombre para la cuenta'; return; }
    if (nombreDeCuentaRepetido(nombre)) { error.textContent = 'Esa cuenta ya existe'; return; }

    const saldo = leerMonto(document.getElementById('cu-saldo').value);
    crear('cuentas', { nombre, saldo_inicial: aCentavos(saldo) });
    mostrarCuentas();
    avisoGuardado('CUENTA CREADA');
  });

  // ----- Transferir -----
  const botonTransferir = document.getElementById('cu-transferir');
  if (botonTransferir) {
    botonTransferir.addEventListener('click', () => {
      if (cuentas.length < 2) { error.textContent = 'Necesitás al menos dos cuentas para transferir'; return; }
      abrirCaja('cu-form-transferir');
      document.getElementById('tr-hacia').selectedIndex = 1;
      document.getElementById('tr-monto').focus();
    });
  }

  document.getElementById('tr-confirmar').addEventListener('click', () => {
    const desde = document.getElementById('tr-desde').value;
    const hacia = document.getElementById('tr-hacia').value;
    const pesos = leerMonto(document.getElementById('tr-monto').value);

    if (desde === hacia) { error.textContent = 'Elegí dos cuentas distintas'; return; }
    if (pesos <= 0) { error.textContent = 'Poné un monto'; return; }

    transferir({
      pesos,
      fecha: document.getElementById('tr-fecha').value,
      cuenta_id: desde,
      cuenta_destino_id: hacia
    });
    mostrarCuentas();
    avisoGuardado('TRANSFERIDO');
  });

  // ----- Tocar una cuenta: ajustar saldo (o editar, en modo editar) -----
  pantalla.querySelectorAll('.fila-cuenta[data-id]').forEach(fila => {
    fila.addEventListener('click', () => {
      const cuenta = buscar('cuentas', fila.dataset.id);

      if (editar) {
        cuentaEditando = cuenta.id;
        document.getElementById('cu-renombre').value = cuenta.nombre;
        document.getElementById('cu-caja-editar').hidden = false;
        document.getElementById('cu-renombre').focus();
        return;
      }

      cuentaAjustando = cuenta.id;
      document.getElementById('aj-titulo').textContent = cuenta.nombre;
      document.getElementById('aj-segun').textContent = 'Según Quipu tenés ' + formatearMonto(saldoDeCuenta(cuenta.id));
      document.getElementById('aj-real').value = '';
      const caja = document.getElementById('cu-caja-ajuste');
      if (caja.hidden) abrirCaja('cu-caja-ajuste');
      document.getElementById('aj-real').focus();
    });
  });

  document.getElementById('aj-confirmar').addEventListener('click', () => {
    const texto = document.getElementById('aj-real').value.trim();
    if (!texto) { error.textContent = 'Poné cuánto tenés de verdad'; return; }

    const diferencia = ajustarSaldo(cuentaAjustando, leerMonto(texto));
    mostrarCuentas();
    if (diferencia === 0) {
      avisoGuardado('SALDO CORRECTO');
    } else {
      avisoGuardado('AJUSTE ' + (diferencia > 0 ? '+' : '') + formatearMonto(diferencia));
    }
  });

  // ----- Editar -----
  document.getElementById('cu-editar').addEventListener('click', () => {
    mostrarCuentas({ editar: !editar });
  });

  document.getElementById('cu-guardar-nombre').addEventListener('click', () => {
    const nombre = document.getElementById('cu-renombre').value.trim();
    if (!nombre) { error.textContent = 'El nombre no puede quedar vacío'; return; }
    if (nombreDeCuentaRepetido(nombre, cuentaEditando)) { error.textContent = 'Ya hay una cuenta con ese nombre'; return; }

    actualizar('cuentas', cuentaEditando, { nombre });
    mostrarCuentas({ editar: true });
    avisoGuardado('GUARDADO');
  });

  document.getElementById('cu-borrar').addEventListener('click', () => {
    if (listar('cuentas').length <= 1) { error.textContent = 'Tiene que quedar al menos una cuenta'; return; }
    borrar('cuentas', cuentaEditando);
    mostrarCuentas({ editar: true });
    avisoGuardado('CUENTA BORRADA');
  });
}

// ¿Ya hay otra cuenta con ese nombre? (sin importar mayúsculas)
function nombreDeCuentaRepetido(nombre, idPropio = null) {
  return listar('cuentas').some(c =>
    c.id !== idPropio && c.nombre.toLowerCase() === nombre.toLowerCase());
}
