// AMERICAN EVENTS POS — servidor (PostgreSQL, listo para Render)
const express = require('express');
const path = require('path');
const { q, uno, tx, init } = require('./db');
const { reciboPDF, reportePDF } = require('./pdf');

const app = express();
app.use(express.json({ limit: '2mb' }));

const PORT = process.env.PORT || 3000;
const CLAVE = process.env.CLAVE || '';   // clave de acceso (vacía = sin clave, solo para desarrollo)
const ahora = () => new Date().toISOString();
const fmtRD = c => 'RD$' + ((c || 0) / 100).toLocaleString('es-DO', { minimumFractionDigits: 2 });

function err(res, code, msg) { return res.status(code).json({ error: msg }); }

// ---------- clave de acceso ----------
function leerCookie(req, nombre) {
  const c = req.headers.cookie || '';
  const m = c.match(new RegExp('(?:^|;\\s*)' + nombre + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

app.post('/api/entrar', (req, res) => {
  if (!CLAVE) return res.json({ ok: true });
  if ((req.body.clave || '') !== CLAVE) return err(res, 401, 'Clave incorrecta.');
  res.setHeader('Set-Cookie',
    `clave=${encodeURIComponent(CLAVE)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 14}`);
  res.json({ ok: true });
});

app.use('/api', (req, res, next) => {
  if (!CLAVE || req.path === '/entrar') return next();
  if (leerCookie(req, 'clave') === CLAVE) return next();
  return err(res, 401, 'Escribe la clave de acceso para entrar.');
});

// Captura de errores async sin repetir try/catch en cada ruta
const w = fn => (req, res) => fn(req, res).catch(e => {
  console.error(e);
  if (!res.headersSent) err(res, 500, 'Error del servidor: ' + e.message);
});

// ---------- utilidades ----------
async function auditar(usuario, accion, detalle) {
  await q('INSERT INTO auditoria (usuario, accion, detalle, creado_en) VALUES ($1,$2,$3,$4)',
    [usuario || '', accion, detalle || '', ahora()]);
}

async function cuentaDetalle(id, cliente) {
  const run = cliente ? (s, p) => cliente.query(s, p).then(r => r.rows) : q;
  const cuenta = (await run('SELECT * FROM cuentas WHERE id = $1', [id]))[0];
  if (!cuenta) return null;
  const items = await run('SELECT * FROM items WHERE cuenta_id = $1 ORDER BY id', [id]);
  const pagos = await run('SELECT * FROM pagos WHERE cuenta_id = $1 ORDER BY id', [id]);
  const consumido = items.filter(i => !i.anulado).reduce((s, i) => s + i.total, 0);
  // Transferencias rechazadas NO cuentan como pago; pendientes sí reducen el saldo de la mesa
  const pagado = pagos.filter(p => !p.anulado && p.estado_transf !== 'rechazada')
                      .reduce((s, p) => s + p.monto, 0);
  const mesa = cuenta.mesa_id
    ? (await run('SELECT nombre, zona FROM mesas WHERE id = $1', [cuenta.mesa_id]))[0] : null;
  return { ...cuenta, items, pagos, consumido, pagado, saldo: consumido - pagado,
           mesa_nombre: mesa ? mesa.nombre : (cuenta.nombre ? `${cuenta.nombre} #${cuenta.id}` : 'Venta directa'),
           zona: mesa ? mesa.zona : '' };
}

const cuentaAbiertaDeMesa = mesaId =>
  uno("SELECT id FROM cuentas WHERE mesa_id = $1 AND estado = 'abierta'", [mesaId]);

async function configObj() {
  const cfg = {};
  (await q('SELECT clave, valor FROM config')).forEach(r => cfg[r.clave] = r.valor);
  return cfg;
}

// ---------- configuración ----------
app.get('/api/config', w(async (req, res) => res.json(await configObj())));

app.put('/api/config', w(async (req, res) => {
  for (const [k, v] of Object.entries(req.body || {})) {
    if (k.startsWith('_')) continue;
    await q(`INSERT INTO config (clave, valor) VALUES ($1,$2)
             ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor`, [k, String(v)]);
  }
  await auditar(req.body._usuario, 'Configuración actualizada', '');
  res.json({ ok: true });
}));

// ---------- mesas ----------
app.get('/api/mesas', w(async (req, res) => {
  const mesas = await q('SELECT * FROM mesas ORDER BY nombre');
  const abiertas = await q("SELECT * FROM cuentas WHERE estado = 'abierta' AND mesa_id IS NOT NULL");
  const sumItems = await q("SELECT cuenta_id, COALESCE(SUM(total),0)::int t FROM items WHERE anulado = 0 GROUP BY cuenta_id");
  const sumPagos = await q("SELECT cuenta_id, COALESCE(SUM(monto),0)::int t FROM pagos WHERE anulado = 0 AND (estado_transf IS NULL OR estado_transf != 'rechazada') GROUP BY cuenta_id");
  const mi = Object.fromEntries(sumItems.map(r => [r.cuenta_id, r.t]));
  const mp = Object.fromEntries(sumPagos.map(r => [r.cuenta_id, r.t]));
  const porMesa = Object.fromEntries(abiertas.map(c => [c.mesa_id, c]));
  res.json(mesas.map(m => {
    const c = porMesa[m.id];
    let estado = 'disponible', etiqueta = 'LIBRE';
    if (m.deshabilitada) { estado = 'deshabilitada'; etiqueta = 'CERRADA'; }
    else if (c) {
      if (c.pago_solicitado) { estado = 'por_cobrar'; etiqueta = 'POR COBRAR'; }
      else { estado = 'ocupada'; etiqueta = 'OCUPADA'; }
    }
    const consumido = c ? (mi[c.id] || 0) : 0;
    const pagado = c ? (mp[c.id] || 0) : 0;
    return { ...m, estado, etiqueta, cuenta_id: c ? c.id : null,
             responsable: c ? c.responsable : '', personas: c ? c.personas : 0,
             abierta_en: c ? c.abierta_en : null,
             consumido, pagado, saldo: consumido - pagado };
  }));
}));

app.post('/api/mesas', w(async (req, res) => {
  // Crea una mesa o varias: { nombres: [...] } o { cantidad: 20, prefijo: "Mesa" }
  const { nombres, cantidad, prefijo, zona } = req.body;
  let lista = [];
  const existentes = (await uno('SELECT COUNT(*)::int n FROM mesas')).n;
  if (Array.isArray(nombres)) lista = nombres;
  else if (cantidad > 0)
    for (let i = 1; i <= cantidad; i++)
      lista.push(`${prefijo || 'Mesa'} ${String(existentes + i).padStart(2, '0')}`);
  if (!lista.length) return err(res, 400, 'Indica nombres o cantidad de mesas.');
  await tx(async cl => {
    for (let i = 0; i < lista.length; i++) {
      // Posicionar a continuación de las que ya existen, para que no queden apiladas
      const idx = existentes + i;
      const col = idx % 6, fila = Math.floor(idx / 6) % 5;
      await cl.query(`INSERT INTO mesas (nombre, zona, x, y) VALUES ($1,$2,$3,$4)
                      ON CONFLICT (nombre) DO NOTHING`,
        [String(lista[i]).trim(), zona || 'Área principal', 4 + col * 16, 6 + fila * 19]);
    }
  });
  await auditar(req.body._usuario, 'Mesas creadas', lista.join(', '));
  res.json({ ok: true, creadas: lista.length });
}));

app.put('/api/mesas/:id', w(async (req, res) => {
  const m = await uno('SELECT * FROM mesas WHERE id = $1', [req.params.id]);
  if (!m) return err(res, 404, 'Mesa no encontrada.');
  const b = req.body;
  await q(`UPDATE mesas SET nombre=$1, zona=$2, x=$3, y=$4, forma=$5, capacidad=$6, deshabilitada=$7 WHERE id=$8`,
    [b.nombre ?? m.nombre, b.zona ?? m.zona, b.x ?? m.x, b.y ?? m.y, b.forma ?? m.forma,
     b.capacidad ?? m.capacidad, b.deshabilitada ?? m.deshabilitada, m.id]);
  res.json({ ok: true });
}));

app.put('/api/mesas-posiciones', w(async (req, res) => {
  await tx(async cl => {
    for (const p of req.body.posiciones || [])
      await cl.query('UPDATE mesas SET x = $1, y = $2 WHERE id = $3', [p.x, p.y, p.id]);
  });
  res.json({ ok: true });
}));

app.delete('/api/mesas/:id', w(async (req, res) => {
  const usada = (await uno('SELECT COUNT(*)::int n FROM cuentas WHERE mesa_id = $1', [req.params.id])).n;
  if (usada) return err(res, 400, 'La mesa tiene historial; deshabilítala en vez de borrarla.');
  await q('DELETE FROM mesas WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- productos ----------
app.get('/api/productos', w(async (req, res) =>
  res.json(await q('SELECT * FROM productos ORDER BY categoria, nombre'))));

app.post('/api/productos', w(async (req, res) => {
  const lista = Array.isArray(req.body.lista) ? req.body.lista : [req.body];
  try {
    await tx(async cl => {
      for (const p of lista) {
        if (!p.nombre || !(p.precio >= 0)) throw new Error('Cada producto necesita nombre y precio.');
        const stock = parseInt(p.stock) || 0;
        await cl.query('INSERT INTO productos (nombre, categoria, precio, stock_inicial, stock) VALUES ($1,$2,$3,$4,$5)',
          [String(p.nombre).trim(), p.categoria || 'Otros', Math.round(p.precio), stock, stock]);
      }
    });
  } catch (e) { return err(res, 400, e.message); }
  await auditar(req.body._usuario, 'Productos creados', `${lista.length} producto(s)`);
  res.json({ ok: true, creados: lista.length });
}));

app.put('/api/productos/:id', w(async (req, res) => {
  const p = await uno('SELECT * FROM productos WHERE id = $1', [req.params.id]);
  if (!p) return err(res, 404, 'Producto no encontrado.');
  const b = req.body;
  if (b.precio !== undefined && Math.round(b.precio) !== p.precio)
    await auditar(b._usuario, 'Cambio de precio', `${p.nombre}: ${fmtRD(p.precio)} → ${fmtRD(Math.round(b.precio))}`);
  await q('UPDATE productos SET nombre=$1, categoria=$2, precio=$3, activo=$4 WHERE id=$5',
    [b.nombre ?? p.nombre, b.categoria ?? p.categoria,
     b.precio !== undefined ? Math.round(b.precio) : p.precio, b.activo ?? p.activo, p.id]);
  res.json({ ok: true });
}));

app.post('/api/productos/:id/ajustar-stock', w(async (req, res) => {
  const p = await uno('SELECT * FROM productos WHERE id = $1', [req.params.id]);
  if (!p) return err(res, 404, 'Producto no encontrado.');
  const delta = parseInt(req.body.delta);
  if (!delta) return err(res, 400, 'Indica la cantidad a ajustar (positiva o negativa).');
  await q('UPDATE productos SET stock = stock + $1, stock_inicial = stock_inicial + GREATEST($1, 0) WHERE id = $2',
    [delta, p.id]);
  await auditar(req.body._usuario, 'Ajuste de inventario',
    `${p.nombre}: ${delta > 0 ? '+' : ''}${delta}. Motivo: ${req.body.motivo || 'sin motivo'}`);
  res.json({ ok: true });
}));

// ---------- cuentas ----------
app.post('/api/cuentas', w(async (req, res) => {
  const { mesa_id, responsable, personas, nombre } = req.body;
  if (mesa_id) {
    const mesa = await uno('SELECT * FROM mesas WHERE id = $1', [mesa_id]);
    if (!mesa) return err(res, 404, 'Mesa no encontrada.');
    if (mesa.deshabilitada) return err(res, 400, 'La mesa está deshabilitada.');
    if (await cuentaAbiertaDeMesa(mesa_id)) return err(res, 400, 'La mesa ya tiene una cuenta abierta.');
  }
  const r = await uno(`INSERT INTO cuentas (mesa_id, nombre, responsable, personas, abierta_en)
                       VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [mesa_id || null, nombre || null, responsable || '', parseInt(personas) || 0, ahora()]);
  const det = await cuentaDetalle(r.id);
  await auditar(req.body._usuario, 'Cuenta abierta', det.mesa_nombre);
  res.json(det);
}));

app.get('/api/cuentas', w(async (req, res) => {
  const estado = req.query.estado === 'cerrada' ? 'cerrada' : 'abierta';
  const ids = req.query.estado
    ? await q('SELECT id FROM cuentas WHERE estado = $1 ORDER BY id DESC', [estado])
    : await q('SELECT id FROM cuentas ORDER BY id DESC');
  const lista = [];
  for (const r of ids) lista.push(await cuentaDetalle(r.id));
  res.json(lista);
}));

app.get('/api/cuentas/:id', w(async (req, res) => {
  const det = await cuentaDetalle(req.params.id);
  if (!det) return err(res, 404, 'Cuenta no encontrada.');
  res.json(det);
}));

app.post('/api/cuentas/:id/items', w(async (req, res) => {
  const cuenta = await uno('SELECT * FROM cuentas WHERE id = $1', [req.params.id]);
  if (!cuenta) return err(res, 404, 'Cuenta no encontrada.');
  if (cuenta.estado !== 'abierta') return err(res, 400, 'La cuenta ya está cerrada.');
  const lista = req.body.items || [];
  if (!lista.length) return err(res, 400, 'No hay productos en el pedido.');
  const permitirSinStock = !!req.body.permitir_sin_stock;
  const nombres = [];
  try {
    await tx(async cl => {
      for (const it of lista) {
        // FOR UPDATE: dos cajeros a la vez no pueden vender la misma última unidad
        const p = (await cl.query('SELECT * FROM productos WHERE id = $1 FOR UPDATE', [it.producto_id])).rows[0];
        if (!p || !p.activo) throw new Error('Producto no disponible.');
        const cant = parseInt(it.cantidad) || 1;
        if (cant < 1) throw new Error('Cantidad inválida.');
        if (p.stock < cant && !permitirSinStock)
          throw new Error(`Sin existencias suficientes de "${p.nombre}" (quedan ${p.stock}).`);
        await cl.query(`INSERT INTO items (cuenta_id, producto_id, nombre, cantidad, precio_unit, total, nota, usuario, creado_en)
                        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [cuenta.id, p.id, p.nombre, cant, p.precio, p.precio * cant, it.nota || null, req.body._usuario || '', ahora()]);
        await cl.query('UPDATE productos SET stock = stock - $1 WHERE id = $2', [cant, p.id]);
        nombres.push(`${cant}x ${p.nombre}`);
      }
    });
  } catch (e) { return err(res, 400, e.message); }
  const det = await cuentaDetalle(cuenta.id);
  await auditar(req.body._usuario, 'Pedido agregado', `${det.mesa_nombre}: ${nombres.join(', ')}`);
  res.json(det);
}));

app.post('/api/items/:id/anular', w(async (req, res) => {
  const item = await uno('SELECT * FROM items WHERE id = $1', [req.params.id]);
  if (!item) return err(res, 404, 'Producto no encontrado en la cuenta.');
  if (item.anulado) return err(res, 400, 'Ya estaba anulado.');
  if (!req.body.motivo) return err(res, 400, 'Indica el motivo de la anulación.');
  await tx(async cl => {
    await cl.query('UPDATE items SET anulado = 1, motivo_anulacion = $1 WHERE id = $2', [req.body.motivo, item.id]);
    if (item.producto_id)
      await cl.query('UPDATE productos SET stock = stock + $1 WHERE id = $2', [item.cantidad, item.producto_id]);
  });
  await auditar(req.body._usuario, 'Producto anulado',
    `${item.cantidad}x ${item.nombre} (cuenta #${item.cuenta_id}). Motivo: ${req.body.motivo}`);
  res.json(await cuentaDetalle(item.cuenta_id));
}));

app.post('/api/cuentas/:id/pagos', w(async (req, res) => {
  const cuenta = await uno('SELECT * FROM cuentas WHERE id = $1', [req.params.id]);
  if (!cuenta) return err(res, 404, 'Cuenta no encontrada.');
  if (cuenta.estado !== 'abierta') return err(res, 400, 'La cuenta ya está cerrada.');
  const pagos = req.body.pagos || [];
  if (!pagos.length) return err(res, 400, 'No hay pagos que registrar.');
  const idemBase = req.body.idem;
  if (!idemBase) return err(res, 400, 'Falta la clave del pago (idem).');
  // Protección contra doble cobro: la misma clave no se registra dos veces
  if (await uno('SELECT id FROM pagos WHERE idem = $1', [idemBase + '-0']))
    return res.status(409).json({ error: 'Este pago ya fue registrado (operación duplicada).', duplicado: true });

  const det0 = await cuentaDetalle(cuenta.id);
  const totalPago = pagos.reduce((s, p) => s + Math.round(p.monto || 0), 0);
  if (totalPago <= 0) return err(res, 400, 'El monto del pago debe ser mayor que cero.');
  if (totalPago > det0.saldo) return err(res, 400,
    `El pago (${fmtRD(totalPago)}) supera el saldo pendiente (${fmtRD(det0.saldo)}).`);

  const grupo = pagos.length > 1 ? `mixto-${Date.now()}` : null;
  try {
    await tx(async cl => {
      for (let i = 0; i < pagos.length; i++) {
        const p = pagos[i];
        const monto = Math.round(p.monto);
        if (monto <= 0) throw new Error('Cada componente del pago debe ser mayor que cero.');
        if (p.metodo === 'efectivo') {
          const recibido = p.recibido !== undefined ? Math.round(p.recibido) : monto;
          if (recibido < monto) throw new Error('El efectivo recibido es menor que el monto a cobrar.');
          await cl.query(`INSERT INTO pagos (cuenta_id, metodo, monto, recibido, cambio, grupo, idem, usuario, creado_en)
                          VALUES ($1,'efectivo',$2,$3,$4,$5,$6,$7,$8)`,
            [cuenta.id, monto, recibido, recibido - monto, grupo, `${idemBase}-${i}`, req.body._usuario || '', ahora()]);
        } else if (p.metodo === 'transferencia') {
          await cl.query(`INSERT INTO pagos (cuenta_id, metodo, monto, banco, referencia, estado_transf, grupo, idem, usuario, creado_en)
                          VALUES ($1,'transferencia',$2,$3,$4,$5,$6,$7,$8,$9)`,
            [cuenta.id, monto, p.banco || '', p.referencia || '', p.verificada ? 'verificada' : 'pendiente',
             grupo, `${idemBase}-${i}`, req.body._usuario || '', ahora()]);
        } else throw new Error('Método de pago no válido.');
      }
    });
  } catch (e) {
    if (e.code === '23505')
      return res.status(409).json({ error: 'Este pago ya fue registrado (operación duplicada).', duplicado: true });
    return err(res, 400, e.message);
  }
  const det = await cuentaDetalle(cuenta.id);
  await auditar(req.body._usuario, 'Pago registrado',
    `${det.mesa_nombre}: ${pagos.map(p => `${p.metodo} ${fmtRD(Math.round(p.monto))}`).join(' + ')}`);
  res.json(det);
}));

app.post('/api/pagos/:id/estado', w(async (req, res) => {
  const p = await uno('SELECT * FROM pagos WHERE id = $1', [req.params.id]);
  if (!p) return err(res, 404, 'Pago no encontrado.');
  if (p.metodo !== 'transferencia') return err(res, 400, 'Solo aplica a transferencias.');
  const estado = req.body.estado;
  if (!['pendiente', 'verificada', 'rechazada'].includes(estado)) return err(res, 400, 'Estado no válido.');
  await q('UPDATE pagos SET estado_transf = $1 WHERE id = $2', [estado, p.id]);
  await auditar(req.body._usuario, 'Transferencia ' + estado, `Pago #${p.id}, ref: ${p.referencia || 'N/D'}`);
  res.json({ ok: true });
}));

app.post('/api/pagos/:id/anular', w(async (req, res) => {
  const p = await uno('SELECT * FROM pagos WHERE id = $1', [req.params.id]);
  if (!p) return err(res, 404, 'Pago no encontrado.');
  if (p.anulado) return err(res, 400, 'Ya estaba anulado.');
  if (!req.body.motivo) return err(res, 400, 'Indica el motivo de la anulación.');
  await q('UPDATE pagos SET anulado = 1, motivo_anulacion = $1 WHERE id = $2', [req.body.motivo, p.id]);
  await auditar(req.body._usuario, 'Pago anulado', `Pago #${p.id} (${p.metodo} ${fmtRD(p.monto)}). Motivo: ${req.body.motivo}`);
  res.json({ ok: true });
}));

app.post('/api/cuentas/:id/solicitar-cobro', w(async (req, res) => {
  await q('UPDATE cuentas SET pago_solicitado = 1 WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

app.post('/api/cuentas/:id/transferir', w(async (req, res) => {
  // Mueve productos a la cuenta abierta de otra mesa (la abre si hace falta)
  const { destino_mesa_id, item_ids } = req.body;
  const origen = await cuentaDetalle(req.params.id);
  if (!origen) return err(res, 404, 'Cuenta no encontrada.');
  if (!Array.isArray(item_ids) || !item_ids.length) return err(res, 400, 'Elige los productos a mover.');
  const mesa = await uno('SELECT * FROM mesas WHERE id = $1', [destino_mesa_id]);
  if (!mesa) return err(res, 404, 'Mesa de destino no encontrada.');
  let destinoId;
  try {
    await tx(async cl => {
      const d = (await cl.query("SELECT id FROM cuentas WHERE mesa_id = $1 AND estado = 'abierta'", [destino_mesa_id])).rows[0];
      destinoId = d ? d.id
        : (await cl.query('INSERT INTO cuentas (mesa_id, abierta_en) VALUES ($1,$2) RETURNING id', [destino_mesa_id, ahora()])).rows[0].id;
      for (const iid of item_ids) {
        const r = await cl.query('UPDATE items SET cuenta_id = $1 WHERE id = $2 AND cuenta_id = $3 AND anulado = 0',
          [destinoId, iid, origen.id]);
        if (!r.rowCount) throw new Error('Uno de los productos no pertenece a esta cuenta o está anulado.');
      }
    });
  } catch (e) { return err(res, 400, e.message); }
  await auditar(req.body._usuario, 'Productos trasladados',
    `${item_ids.length} producto(s) de ${origen.mesa_nombre} a ${mesa.nombre}`);
  res.json({ ok: true, destino_cuenta_id: destinoId });
}));

app.post('/api/cuentas/:id/cerrar', w(async (req, res) => {
  const det = await cuentaDetalle(req.params.id);
  if (!det) return err(res, 404, 'Cuenta no encontrada.');
  if (det.estado !== 'abierta') return err(res, 400, 'La cuenta ya está cerrada.');
  if (det.saldo > 0 && !req.body.forzar)
    return err(res, 400, 'La cuenta tiene saldo pendiente. Cobra primero o autoriza el cierre con saldo.');
  if (det.saldo > 0 && req.body.forzar && !req.body.motivo)
    return err(res, 400, 'Para cerrar con saldo pendiente indica el motivo.');
  await q('UPDATE cuentas SET estado = $1, cerrada_en = $2, cierre_forzado = $3, motivo_cierre = $4 WHERE id = $5',
    ['cerrada', ahora(), det.saldo > 0 ? 1 : 0, req.body.motivo || null, det.id]);
  await auditar(req.body._usuario, 'Cuenta cerrada',
    `${det.mesa_nombre}${det.saldo > 0 ? ` CON SALDO PENDIENTE de ${fmtRD(det.saldo)}. Motivo: ${req.body.motivo}` : ''}`);
  res.json(await cuentaDetalle(det.id));
}));

// ---------- caja ----------
const cajaActual = () => uno('SELECT * FROM caja WHERE cerrada_en IS NULL ORDER BY id DESC LIMIT 1');

async function resumenCaja(caja) {
  const desde = caja ? caja.abierta_en : '0';
  const ef = (await uno(`SELECT COALESCE(SUM(monto),0)::int t FROM pagos WHERE anulado = 0 AND metodo = 'efectivo' AND creado_en >= $1`, [desde])).t;
  const tv = (await uno(`SELECT COALESCE(SUM(monto),0)::int t FROM pagos WHERE anulado = 0 AND metodo = 'transferencia' AND estado_transf = 'verificada' AND creado_en >= $1`, [desde])).t;
  const tp = (await uno(`SELECT COALESCE(SUM(monto),0)::int t FROM pagos WHERE anulado = 0 AND metodo = 'transferencia' AND estado_transf = 'pendiente' AND creado_en >= $1`, [desde])).t;
  const movs = caja ? await q('SELECT * FROM movimientos_caja WHERE caja_id = $1 ORDER BY id', [caja.id]) : [];
  const suma = t => movs.filter(m => m.tipo === t).reduce((s, m) => s + m.monto, 0);
  const gastos = suma('gasto'), retiros = suma('retiro'), entradas = suma('entrada');
  const inicial = caja ? caja.efectivo_inicial : 0;
  return {
    caja, movimientos: movs,
    efectivo_cobrado: ef, transf_verificadas: tv, transf_pendientes: tp,
    gastos, retiros, entradas,
    efectivo_esperado: inicial + ef + entradas - gastos - retiros,
    total_cobrado: ef + tv,
  };
}

app.get('/api/caja', w(async (req, res) => res.json(await resumenCaja(await cajaActual()))));

app.post('/api/caja/abrir', w(async (req, res) => {
  if (await cajaActual()) return err(res, 400, 'Ya hay una caja abierta.');
  const inicial = Math.round(req.body.efectivo_inicial || 0);
  await q('INSERT INTO caja (abierta_en, responsable, efectivo_inicial, notas) VALUES ($1,$2,$3,$4)',
    [ahora(), req.body.responsable || '', inicial, req.body.notas || '']);
  await auditar(req.body._usuario || req.body.responsable, 'Caja abierta', `Efectivo inicial: ${fmtRD(inicial)}`);
  res.json(await resumenCaja(await cajaActual()));
}));

app.post('/api/caja/movimiento', w(async (req, res) => {
  const caja = await cajaActual();
  if (!caja) return err(res, 400, 'Abre la caja primero.');
  const { tipo, monto, motivo } = req.body;
  if (!['gasto', 'retiro', 'entrada'].includes(tipo)) return err(res, 400, 'Tipo de movimiento no válido.');
  const m = Math.round(monto);
  if (!(m > 0)) return err(res, 400, 'El monto debe ser mayor que cero.');
  await q('INSERT INTO movimientos_caja (caja_id, tipo, monto, motivo, usuario, creado_en) VALUES ($1,$2,$3,$4,$5,$6)',
    [caja.id, tipo, m, motivo || '', req.body._usuario || '', ahora()]);
  await auditar(req.body._usuario, 'Movimiento de caja', `${tipo}: ${fmtRD(m)}. ${motivo || ''}`);
  res.json(await resumenCaja(await cajaActual()));
}));

app.post('/api/caja/cerrar', w(async (req, res) => {
  const caja = await cajaActual();
  if (!caja) return err(res, 400, 'No hay caja abierta.');
  const contado = Math.round(req.body.efectivo_contado);
  if (isNaN(contado)) return err(res, 400, 'Indica el efectivo contado.');
  const resumen = await resumenCaja(caja);
  await q('UPDATE caja SET cerrada_en = $1, efectivo_contado = $2, notas = $3 WHERE id = $4',
    [ahora(), contado, req.body.notas || caja.notas || '', caja.id]);
  const diferencia = contado - resumen.efectivo_esperado;
  await auditar(req.body._usuario, 'Caja cerrada',
    `Esperado: ${fmtRD(resumen.efectivo_esperado)}, contado: ${fmtRD(contado)}, diferencia: ${fmtRD(diferencia)}`);
  res.json({ ...resumen, caja: await uno('SELECT * FROM caja WHERE id = $1', [caja.id]), diferencia });
}));

// ---------- resumen / dashboard ----------
app.get('/api/resumen', w(async (req, res) => {
  const ventas = await uno(`SELECT COALESCE(SUM(total),0)::int t, COUNT(DISTINCT cuenta_id)::int c,
    COALESCE(SUM(cantidad),0)::int q FROM items WHERE anulado = 0`);
  const ef = (await uno("SELECT COALESCE(SUM(monto),0)::int t FROM pagos WHERE anulado = 0 AND metodo = 'efectivo'")).t;
  const tv = (await uno("SELECT COALESCE(SUM(monto),0)::int t FROM pagos WHERE anulado = 0 AND metodo = 'transferencia' AND estado_transf = 'verificada'")).t;
  const tp = (await uno("SELECT COALESCE(SUM(monto),0)::int t FROM pagos WHERE anulado = 0 AND metodo = 'transferencia' AND estado_transf = 'pendiente'")).t;
  const abiertas = (await uno("SELECT COUNT(*)::int n FROM cuentas WHERE estado = 'abierta'")).n;
  const mesasTot = (await uno('SELECT COUNT(*)::int n FROM mesas WHERE deshabilitada = 0')).n;
  const mesasOcu = (await uno("SELECT COUNT(DISTINCT mesa_id)::int n FROM cuentas WHERE estado = 'abierta' AND mesa_id IS NOT NULL")).n;
  const pendientes = await q(`
    SELECT c.id, COALESCE(SUM(CASE WHEN i.anulado = 0 THEN i.total ELSE 0 END),0)::int consumido
    FROM cuentas c LEFT JOIN items i ON i.cuenta_id = c.id WHERE c.estado = 'abierta' GROUP BY c.id`);
  const pagosAb = await q(`
    SELECT cuenta_id, COALESCE(SUM(monto),0)::int t FROM pagos
    WHERE anulado = 0 AND (estado_transf IS NULL OR estado_transf != 'rechazada') GROUP BY cuenta_id`);
  const mapaPagos = Object.fromEntries(pagosAb.map(r => [r.cuenta_id, r.t]));
  const pendiente = pendientes.reduce((s, c) => s + Math.max(c.consumido - (mapaPagos[c.id] || 0), 0), 0);
  const topProductos = await q(`SELECT nombre, SUM(cantidad)::int cantidad, SUM(total)::int total
    FROM items WHERE anulado = 0 GROUP BY nombre ORDER BY total DESC LIMIT 10`);
  const topMesas = await q(`
    SELECT COALESCE(m.nombre, c.nombre || ' #' || c.id, 'Venta directa') nombre, SUM(i.total)::int total
    FROM items i JOIN cuentas c ON c.id = i.cuenta_id LEFT JOIN mesas m ON m.id = c.mesa_id
    WHERE i.anulado = 0 GROUP BY c.id, m.nombre, c.nombre ORDER BY total DESC LIMIT 10`);
  const porHora = await q(`SELECT substr(creado_en, 12, 2) hora, SUM(total)::int total
    FROM items WHERE anulado = 0 GROUP BY hora ORDER BY hora`);
  const porCategoria = await q(`
    SELECT COALESCE(p.categoria,'Otros') categoria, SUM(i.total)::int total
    FROM items i LEFT JOIN productos p ON p.id = i.producto_id
    WHERE i.anulado = 0 GROUP BY categoria ORDER BY total DESC`);
  const agotandose = await q(`SELECT nombre, stock FROM productos
    WHERE activo = 1 AND stock_inicial > 0 AND stock <= GREATEST(3, stock_inicial / 10) ORDER BY stock`);
  res.json({
    total_vendido: ventas.t, productos_vendidos: ventas.q, ordenes: ventas.c,
    efectivo: ef, transf_verificadas: tv, transf_pendientes: tp,
    total_cobrado: ef + tv, saldo_pendiente: pendiente,
    cuentas_abiertas: abiertas, mesas_total: mesasTot, mesas_ocupadas: mesasOcu,
    top_productos: topProductos, top_mesas: topMesas, por_hora: porHora, por_categoria: porCategoria,
    agotandose,
  });
}));

// ---------- informes detallados ----------
async function datosInformes() {
  // Consumo por mesa (incluye cuentas cerradas)
  const porMesa = await q(`
    SELECT COALESCE(m.nombre, c.nombre || ' #' || c.id, 'Venta directa') mesa,
           COUNT(DISTINCT c.id)::int cuentas,
           COALESCE(SUM(CASE WHEN i.anulado = 0 THEN i.total END),0)::int consumido,
           COALESCE(SUM(CASE WHEN i.anulado = 0 THEN i.cantidad END),0)::int productos
    FROM cuentas c
    LEFT JOIN mesas m ON m.id = c.mesa_id
    LEFT JOIN items i ON i.cuenta_id = c.id
    GROUP BY COALESCE(m.nombre, c.nombre || ' #' || c.id, 'Venta directa')
    ORDER BY consumido DESC`);
  const pagosPorCuenta = await q(`
    SELECT c.id, COALESCE(m.nombre, c.nombre || ' #' || c.id, 'Venta directa') mesa,
           COALESCE(SUM(CASE WHEN p.anulado = 0 AND (p.estado_transf IS NULL OR p.estado_transf != 'rechazada') THEN p.monto END),0)::int pagado
    FROM cuentas c LEFT JOIN mesas m ON m.id = c.mesa_id LEFT JOIN pagos p ON p.cuenta_id = c.id
    GROUP BY c.id, m.nombre, c.nombre`);
  const pagadoPorMesa = {};
  for (const r of pagosPorCuenta) pagadoPorMesa[r.mesa] = (pagadoPorMesa[r.mesa] || 0) + r.pagado;
  const consumoPorMesa = porMesa.map(r => ({
    ...r, pagado: pagadoPorMesa[r.mesa] || 0, pendiente: r.consumido - (pagadoPorMesa[r.mesa] || 0),
  }));
  // Detalle mesa × producto
  const detalleMesaProducto = await q(`
    SELECT COALESCE(m.nombre, c.nombre || ' #' || c.id, 'Venta directa') mesa,
           i.nombre producto, SUM(i.cantidad)::int cantidad, SUM(i.total)::int total
    FROM items i JOIN cuentas c ON c.id = i.cuenta_id LEFT JOIN mesas m ON m.id = c.mesa_id
    WHERE i.anulado = 0
    GROUP BY 1, i.nombre ORDER BY 1, total DESC`);
  // Todos los pagos
  const pagos = await q(`
    SELECT p.id, p.creado_en, COALESCE(m.nombre, c.nombre || ' #' || c.id, 'Venta directa') mesa,
           p.metodo, p.monto, p.banco, p.referencia, p.estado_transf, p.usuario, p.anulado
    FROM pagos p LEFT JOIN cuentas c ON c.id = p.cuenta_id LEFT JOIN mesas m ON m.id = c.mesa_id
    ORDER BY p.id DESC`);
  // Anulaciones
  const anulaciones = await q(`
    SELECT i.creado_en, COALESCE(m.nombre, c.nombre || ' #' || c.id, 'Venta directa') mesa,
           i.nombre producto, i.cantidad, i.total, i.motivo_anulacion motivo, i.usuario
    FROM items i JOIN cuentas c ON c.id = i.cuenta_id LEFT JOIN mesas m ON m.id = c.mesa_id
    WHERE i.anulado = 1 ORDER BY i.id DESC`);
  // Ventas por responsable (quién registró el pedido)
  const porUsuario = await q(`
    SELECT COALESCE(NULLIF(usuario, ''), 'Sin nombre') usuario,
           SUM(cantidad)::int productos, SUM(total)::int total
    FROM items WHERE anulado = 0 GROUP BY 1 ORDER BY total DESC`);
  const porHora = await q(`SELECT substr(creado_en, 12, 2) hora, SUM(total)::int total, SUM(cantidad)::int productos
    FROM items WHERE anulado = 0 GROUP BY hora ORDER BY hora`);
  const porCategoria = await q(`
    SELECT COALESCE(p.categoria,'Otros') categoria, SUM(i.cantidad)::int cantidad, SUM(i.total)::int total
    FROM items i LEFT JOIN productos p ON p.id = i.producto_id
    WHERE i.anulado = 0 GROUP BY 1 ORDER BY total DESC`);
  return {
    consumo_por_mesa: consumoPorMesa,
    detalle_mesa_producto: detalleMesaProducto,
    pagos, anulaciones, por_usuario: porUsuario, por_hora: porHora, por_categoria: porCategoria,
  };
}

app.get('/api/informes', w(async (req, res) => res.json(await datosInformes())));

app.get('/api/actividad', w(async (req, res) =>
  res.json(await q('SELECT * FROM auditoria ORDER BY id DESC LIMIT 60'))));

// ---------- respaldo y reporte ----------
app.get('/api/respaldo', w(async (req, res) => {
  const tablas = ['config', 'mesas', 'productos', 'cuentas', 'items', 'pagos', 'caja', 'movimientos_caja', 'auditoria'];
  const datos = { generado_en: ahora(), sistema: 'American Events POS' };
  for (const t of tablas) datos[t] = await q(`SELECT * FROM ${t} ORDER BY 1`);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="respaldo-american-events.json"');
  res.send(JSON.stringify(datos, null, 1));
}));

async function datosReporte() {
  const r1 = (await uno('SELECT COALESCE(SUM(total),0)::int t FROM items WHERE anulado = 0')).t;
  const anulados = await uno('SELECT COALESCE(SUM(total),0)::int t, COUNT(*)::int n FROM items WHERE anulado = 1');
  const inv = await q('SELECT nombre, categoria, stock_inicial, stock, (stock_inicial - stock) vendido FROM productos ORDER BY categoria, nombre');
  const cajas = await q('SELECT * FROM caja ORDER BY id');
  const ventasPorProducto = await q('SELECT nombre, SUM(cantidad)::int cantidad, SUM(total)::int total FROM items WHERE anulado = 0 GROUP BY nombre ORDER BY total DESC');
  const mesasAtendidas = (await uno('SELECT COUNT(DISTINCT mesa_id)::int n FROM cuentas WHERE mesa_id IS NOT NULL')).n;
  const g = await uno(`SELECT
    (SELECT COALESCE(SUM(monto),0)::int FROM pagos WHERE anulado=0 AND metodo='efectivo') efectivo,
    (SELECT COALESCE(SUM(monto),0)::int FROM pagos WHERE anulado=0 AND metodo='transferencia' AND estado_transf='verificada') transferencias,
    (SELECT COALESCE(SUM(monto),0)::int FROM pagos WHERE anulado=0 AND metodo='transferencia' AND estado_transf='pendiente') transf_pendientes`);
  const abiertas = await q("SELECT id FROM cuentas WHERE estado = 'abierta'");
  const cuentasPend = [];
  for (const c of abiertas) {
    const d = await cuentaDetalle(c.id);
    if (d.saldo > 0) cuentasPend.push({ mesa: d.mesa_nombre, saldo: d.saldo });
  }
  return {
    total_vendido: r1, ...g,
    total_cobrado: g.efectivo + g.transferencias,
    anulaciones: anulados, mesas_atendidas: mesasAtendidas,
    cuentas_pendientes: cuentasPend,
    inventario: inv, ventas_por_producto: ventasPorProducto,
    cajas,
  };
}

app.get('/api/reporte', w(async (req, res) => res.json(await datosReporte())));

// Informe ejecutivo del evento en PDF
app.get('/api/reporte.pdf', w(async (req, res) => {
  const datos = { ...(await datosReporte()), ...(await datosInformes()) };
  reportePDF(res, datos, await configObj());
}));

// Factura, recibo o pre-cuenta de una cuenta en PDF
app.get('/api/cuentas/:id/pdf', w(async (req, res) => {
  const det = await cuentaDetalle(req.params.id);
  if (!det) return err(res, 404, 'Cuenta no encontrada.');
  const tipo = ['precuenta', 'recibo', 'factura'].includes(req.query.tipo) ? req.query.tipo : 'recibo';
  reciboPDF(res, det, await configObj(), tipo);
  await auditar(req.query.usuario, 'PDF generado', `${tipo} de ${det.mesa_nombre} (cuenta #${det.id})`);
}));

// ---------- borrar datos de prueba ----------
app.post('/api/reiniciar', w(async (req, res) => {
  if (req.body.confirmar !== 'BORRAR TODO') return err(res, 400, 'Confirmación incorrecta.');
  await tx(async cl => {
    for (const t of ['items', 'pagos', 'cuentas', 'movimientos_caja', 'caja', 'auditoria'])
      await cl.query(`DELETE FROM ${t}`);
    await cl.query('UPDATE productos SET stock = stock_inicial');
  });
  await auditar(req.body._usuario, 'Datos de operación reiniciados', 'Mesas y productos se conservaron');
  res.json({ ok: true });
}));

// ---------- frontend ----------
const PUBLIC = path.join(__dirname, 'public');
app.use(express.static(PUBLIC));
app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(PUBLIC, 'index.html')));

init().then(() => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log('==============================================');
    console.log('  AMERICAN EVENTS POS — listo');
    console.log(`  Puerto: ${PORT}`);
    console.log(`  Clave de acceso: ${CLAVE ? 'activada' : 'SIN CLAVE (solo para desarrollo)'}`);
    console.log('==============================================');
  });
}).catch(e => {
  console.error('No se pudo conectar a la base de datos:', e.message);
  process.exit(1);
});
