# AMERICAN EVENTS POS
Sistema de cantina para eventos: mesas, consumo, cobros y caja.
Corre en la nube (Render + PostgreSQL) desde este repositorio de GitHub.
Se entra por una URL desde cualquier celular, tablet o computadora, con una clave de acceso.

## Cómo ponerlo en línea (una sola vez, ~10 minutos)
1. Sube este proyecto a un repositorio de GitHub (comandos abajo).
2. Crea una cuenta gratis en https://render.com e inicia sesión con GitHub.
3. En Render: **New → Blueprint** → elige el repositorio → **Apply**.
   Render lee el archivo `render.yaml` y crea solo el servidor y la base de datos.
4. Cuando pida **CLAVE**, escribe la clave con la que van a entrar al sistema
   (ejemplo: `fiesta2027`). Compártela solo con quien maneje la cantina.
5. Al terminar, Render te da la URL (algo como `https://american-events-pos.onrender.com`).
   Esa es la dirección que abre tu primo en el celular.

Notas del plan gratis de Render:
- Si nadie usa el sistema por 15 minutos, se "duerme" y la primera visita tarda ~1 minuto
  en despertarlo. **Abran la página unos 10 minutos antes de empezar la fiesta.**
- La base de datos gratis dura **30 días**. Después de la fiesta, descarga el
  **Respaldo de datos** y el **Informe PDF** desde Resumen y guárdalos.
- El sistema necesita internet en el local. Si el internet de la fiesta es inestable,
  usen los datos del celular como respaldo.

## Antes de la fiesta
1. Entra con la clave.
2. **Productos** → crea los productos con precio y cantidad (o pega la lista con "Importar lista").
3. **Mesas** → "Agregar mesas" (se numeran solas) y con "Acomodar plano" arrástralas como el salón.
4. **Ajustes** → nombre del evento, y en **Precios y existencias** ajusta lo que haga falta.
5. Si hicieron pruebas: **Ajustes → Borrar datos de prueba**.

## Durante la fiesta
- **Caja → Abrir caja** con el efectivo inicial.
- Mesa pide algo: tócala en el mapa → **Abrir cuenta** → **Agregar consumo**.
- Cobrar: toca la mesa → **Cobrar** (efectivo, transferencia o mixto; acepta abonos).
  Las transferencias quedan "por verificar" hasta confirmarlas en **Caja**.
- Venta en barra sin mesa: pestaña **Vender** → "Venta directa". Si queda sin cobrar,
  aparece en **Mesas → "Ventas directas con cuenta abierta"**.
- En celular o tablet la app se adapta sola (menú abajo, botones grandes) y en **Mesas**
  puedes cambiar entre **Plano** y **Lista** — la lista es lo más cómodo en el celular.
- Pestaña **Informes**: consumo por mesa, detalle mesa y producto, pagos, anulaciones,
  por responsable, por hora y por categoría — cada uno se baja en CSV, y el
  **Informe completo PDF** los incluye todos.
- **Factura PDF** y **Recibo PDF** en el panel de cada mesa: se abren en el navegador
  y se pueden mandar por WhatsApp. También hay impresión térmica (58/80 mm) con los
  botones Pre-cuenta y Copia.

## Al final
1. Cobra lo pendiente y **cierra las mesas**.
2. **Caja → Cerrar caja**: cuenta el efectivo físico y el sistema dice si cuadró.
3. **Resumen** → descarga **Informe PDF**, **Ventas en CSV** y **Respaldo de datos**.

## Checklist del día de la fiesta
- [ ] URL abierta y probada desde los celulares que se van a usar
- [ ] Clave de acceso compartida solo con el personal
- [ ] Productos cargados con precios y cantidades reales
- [ ] Mesas creadas y acomodadas como el salón
- [ ] Datos de prueba borrados (Ajustes)
- [ ] Página abierta 10 minutos antes (para despertar el servidor)
- [ ] Al cerrar: mesas cobradas, caja cerrada, Informe PDF y respaldo descargados

## Para desarrolladores
- `server/` Node.js + Express + PostgreSQL (`DATABASE_URL`; clave con la variable `CLAVE`).
- `client/` React + Vite; `npm run build` deja el frontend en `server/public/`.
- Pruebas: con el servidor corriendo, `node server/pruebas.js` (23 escenarios).
