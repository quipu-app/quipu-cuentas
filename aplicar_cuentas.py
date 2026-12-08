"""Página de Quipu: suma la sección Quipu Cuentas y cambia el Instagram a @quipu_estudio.
Se puede correr más de una vez sin duplicar nada."""
from pathlib import Path

# ---- ENLACES ----
APK_CUENTAS = "https://github.com/quipu-app/quipu-cuentas/releases/latest/download/Quipu-Cuentas.apk"
INSTAGRAM_VIEJO = "quipu_app"
INSTAGRAM_NUEVO = "quipu_estudio"
# -----------------

if not Path("img/quipu-cuentas.jpg").exists():
    raise SystemExit("Falta la imagen img/quipu-cuentas.jpg")

MARCA = 'id="quipu-cuentas"'

CSS = """
  /* Quipu Cuentas */
  #quipu-cuentas { display: flex; flex-wrap: wrap; gap: 56px; align-items: center; padding: 0 24px 100px; scroll-margin-top: 90px; }
  #quipu-cuentas .foto { flex: 1 1 380px; max-width: 480px; min-width: 0; margin: 0 auto; border-radius: 24px; }
  #quipu-cuentas .info { flex: 999 1 460px; display: flex; flex-direction: column; gap: 22px; }
  #quipu-cuentas .destacada { border: 3px solid var(--oro); }
  #quipu-cuentas .proximamente { opacity: .55; pointer-events: none; }
  @media (max-width: 700px) { #quipu-cuentas { padding: 0 18px 56px; gap: 32px; } }
</style>"""

SECCION = f"""  <section id="quipu-cuentas" class="ancho">
    <div class="info">
      <span class="retro">QUIPU CUENTAS</span>
      <h2>Tu plata, clara y siempre a mano.</h2>
      <p>Anotá tus gastos e ingresos, mirá en qué se te va la plata y armá presupuestos y metas de ahorro. Todo en la consola de Quipu: las luces te avisan cuando te acercás al tope del mes y la lente se ilumina cada vez que guardás.</p>
      <div class="funciones">
        <div class="destacada"><b>Importá tu Excel</b><span>¿Llevabas tus gastos en una planilla? Quipu Cuentas lee todas las solapas, reconoce las columnas solo y trae años de movimientos en segundos.</span></div>
        <div><b>Tableros</b><span>Gastos por categoría en una torta y barras mes a mes para ver cómo venís.</span></div>
        <div><b>Presupuestos y metas</b><span>Topes por categoría con semáforo, metas de ahorro y cierre de mes guiado.</span></div>
        <div><b>Se actualiza sola</b><span>Las mejoras llegan solas: no hace falta descargar ni reinstalar nada. Y funciona sin internet.</span></div>
      </div>
      <p><b>Próximamente, la versión para la compu:</b> vas a ver tus datos todavía mejor, en pantalla grande, y se van a sincronizar entre el celu y la compu.</p>
      <div class="descarga">
        <a class="boton" href="{APK_CUENTAS}">Descargar para Android</a>
        <a class="boton boton-claro proximamente" aria-disabled="true">Para la compu: muy pronto</a>
        <small>Gratis · Celulares y tabletas Android</small>
      </div>
      <details class="instalar">
        <summary>¿Cómo instalo Quipu Cuentas en Android?</summary>
        <ol>
          <li>Desde el celu o la tableta, tocá <b>Descargar para Android</b> y abrí el archivo cuando termine.</li>
          <li>Si Android avisa que no puede instalar apps de esa fuente, tocá <b>Configuración</b>, activá <b>Permitir de esta fuente</b> y volvé atrás.</li>
          <li>Tocá <b>Instalar</b>. Si aparece Play Protect con “App no reconocida”, tocá <b>Más detalles</b> y después <b>Instalar de todas formas</b>.</li>
          <li>Listo: de ahora en más, Quipu Cuentas se actualiza sola.</li>
        </ol>
      </details>
    </div>
    <img class="foto" src="img/quipu-cuentas.jpg" alt="Quipu Cuentas en el celular: importar desde Excel y tablero del mes">
  </section>

"""

FAMILIA_OFFICE = '<div class="lista"><span class="retro">DISPONIBLE</span><b>Quipu Office</b><span>Para Windows y Android: textos, planillas y presentaciones, con Google Drive.</span></div>'
FAMILIA_CUENTAS = '\n      <div class="lista"><span class="retro">DISPONIBLE</span><b>Quipu Cuentas</b><span>Para Android: gastos, tableros, presupuestos y metas. Importa tus planillas de Excel. Pronto en la compu.</span></div>'

NAV_OFFICE = '<a href="#quipu-office">Office</a>'
NAV_CUENTAS = '\n      <a href="#quipu-cuentas">Cuentas</a>'


def cambiar(archivo, cambios):
    ruta = Path(archivo)
    texto = ruta.read_text(encoding="utf-8")
    original = texto
    for viejo, nuevo, ya in cambios:
        if ya and ya in texto:
            continue
        if viejo not in texto:
            raise SystemExit(f"No encontré en {archivo}: {viejo[:60]}...")
        texto = texto.replace(viejo, nuevo, 1)
    if texto != original:
        ruta.write_text(texto, encoding="utf-8")
        print(f"{archivo}: actualizado")
    else:
        print(f"{archivo}: ya estaba al día")


# ----- index.html -----
pagina = Path("index.html").read_text(encoding="utf-8")
cambios = [
    ("</style>", CSS, "/* Quipu Cuentas */"),
    ('  <section id="personajes"', SECCION + '  <section id="personajes"', MARCA),
    (NAV_OFFICE, NAV_OFFICE + NAV_CUENTAS, 'href="#quipu-cuentas"'),
    (FAMILIA_OFFICE, FAMILIA_OFFICE + FAMILIA_CUENTAS, "<b>Quipu Cuentas</b>"),
    ("    <!-- CAMBIÁ TU_USUARIO POR TU USUARIO DE INSTAGRAM (en el enlace y en el texto) -->\n", "", None),
]
if "<!-- CAMBIÁ TU_USUARIO" not in pagina:
    cambios.pop()
cambiar("index.html", cambios)

# ----- Instagram nuevo en todas las páginas -----
for archivo in ["index.html", "privacidad.html", "descargables.html"]:
    ruta = Path(archivo)
    if not ruta.exists():
        continue
    texto = ruta.read_text(encoding="utf-8")
    nuevo = texto.replace(f"instagram.com/{INSTAGRAM_VIEJO}", f"instagram.com/{INSTAGRAM_NUEVO}") \
                 .replace(f"@{INSTAGRAM_VIEJO}", f"@{INSTAGRAM_NUEVO}")
    if nuevo != texto:
        ruta.write_text(nuevo, encoding="utf-8")
        print(f"{archivo}: Instagram cambiado a @{INSTAGRAM_NUEVO}")

print("Listo. Revisá la página y subí los cambios.")