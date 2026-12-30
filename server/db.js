// Base de datos PostgreSQL — AMERICAN EVENTS POS
// Todos los montos se guardan en CENTAVOS (enteros) para evitar errores de punto flotante.
// En Render, DATABASE_URL la pone el blueprint; en desarrollo usa el Postgres local.
const { Pool } = require('pg');

const URL = process.env.DATABASE_URL || 'postgres://pos:pos@localhost:5432/american_events';
const esLocal = /localhost|127\.0\.0\.1/.test(URL);

const pool = new Pool({
  connectionString: URL,
  ssl: esLocal ? false : { rejectUnauthorized: false },
  max: 10,
});

// q() → todas las filas, uno() → la primera, tx() → transacción
async function q(sql, params = []) {
  const r = await pool.query(sql, params);
  return r.rows;
}
async function uno(sql, params = []) {
  const r = await pool.query(sql, params);
  return r.rows[0];
}
async function tx(fn) {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const resultado = await fn(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (e) {
    await cliente.query('ROLLBACK');
    throw e;
  } finally {
    cliente.release();
  }
}

async function init() {
  await pool.query(`
CREATE TABLE IF NOT EXISTS config (
  clave TEXT PRIMARY KEY,
  valor TEXT
);
CREATE TABLE IF NOT EXISTS mesas (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  zona TEXT DEFAULT 'Área principal',
  x REAL DEFAULT 10,
  y REAL DEFAULT 10,
  forma TEXT DEFAULT 'circulo',
  capacidad INTEGER DEFAULT 4,
  deshabilitada INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS productos (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL,
  categoria TEXT DEFAULT 'Otros',
  precio INTEGER NOT NULL,
  stock_inicial INTEGER DEFAULT 0,
  stock INTEGER DEFAULT 0,
  activo INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS cuentas (
  id SERIAL PRIMARY KEY,
  mesa_id INTEGER REFERENCES mesas(id),
  nombre TEXT,
  responsable TEXT DEFAULT '',
  personas INTEGER DEFAULT 0,
  abierta_en TEXT NOT NULL,
  cerrada_en TEXT,
  estado TEXT NOT NULL DEFAULT 'abierta',
  pago_solicitado INTEGER DEFAULT 0,
  cierre_forzado INTEGER DEFAULT 0,
  motivo_cierre TEXT
);
CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  cuenta_id INTEGER NOT NULL REFERENCES cuentas(id),
  producto_id INTEGER REFERENCES productos(id),
  nombre TEXT NOT NULL,
  cantidad INTEGER NOT NULL,
  precio_unit INTEGER NOT NULL,
  total INTEGER NOT NULL,
  nota TEXT,
  usuario TEXT DEFAULT '',
  creado_en TEXT NOT NULL,
  anulado INTEGER DEFAULT 0,
  motivo_anulacion TEXT
);
CREATE TABLE IF NOT EXISTS pagos (
  id SERIAL PRIMARY KEY,
  cuenta_id INTEGER REFERENCES cuentas(id),
  metodo TEXT NOT NULL,
  monto INTEGER NOT NULL,
  recibido INTEGER,
  cambio INTEGER,
  banco TEXT,
  referencia TEXT,
  estado_transf TEXT,
  grupo TEXT,
  idem TEXT UNIQUE,
  usuario TEXT DEFAULT '',
  creado_en TEXT NOT NULL,
  anulado INTEGER DEFAULT 0,
  motivo_anulacion TEXT
);
CREATE TABLE IF NOT EXISTS caja (
  id SERIAL PRIMARY KEY,
  abierta_en TEXT NOT NULL,
  responsable TEXT DEFAULT '',
  efectivo_inicial INTEGER NOT NULL DEFAULT 0,
  cerrada_en TEXT,
  efectivo_contado INTEGER,
  notas TEXT
);
CREATE TABLE IF NOT EXISTS movimientos_caja (
  id SERIAL PRIMARY KEY,
  caja_id INTEGER REFERENCES caja(id),
  tipo TEXT NOT NULL,
  monto INTEGER NOT NULL,
  motivo TEXT DEFAULT '',
  usuario TEXT DEFAULT '',
  creado_en TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS auditoria (
  id SERIAL PRIMARY KEY,
  usuario TEXT DEFAULT '',
  accion TEXT NOT NULL,
  detalle TEXT DEFAULT '',
  creado_en TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_items_cuenta ON items(cuenta_id);
CREATE INDEX IF NOT EXISTS idx_pagos_cuenta ON pagos(cuenta_id);
CREATE INDEX IF NOT EXISTS idx_cuentas_mesa ON cuentas(mesa_id, estado);
  `);
  await pool.query(`INSERT INTO config (clave, valor) VALUES
    ('evento_nombre', 'American Events · 24/7 Security Arzeno'),
    ('organizador', ''),
    ('moneda', 'RD$'),
    ('ancho_recibo', '80')
    ON CONFLICT (clave) DO NOTHING`);
  // migración: si quedó el nombre viejo por defecto, pasa a los dos organizadores 50/50
  await pool.query(`UPDATE config SET valor = 'American Events · 24/7 Security Arzeno'
    WHERE clave = 'evento_nombre' AND valor = 'American Events'`);
}

module.exports = { pool, q, uno, tx, init };
