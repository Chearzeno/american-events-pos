// Llamadas a la API + utilidades de dinero
export async function api(ruta, metodo = 'GET', cuerpo) {
  const opts = { method: metodo, headers: { 'Content-Type': 'application/json' } };
  if (cuerpo) opts.body = JSON.stringify({ ...cuerpo, _usuario: localStorage.getItem('usuario') || '' });
  const r = await fetch('/api' + ruta, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(data.error || 'Error de conexión con el servidor.');
    e.status = r.status;
    throw e;
  }
  return data;
}

// centavos -> "RD$1,234.50"
export function RD(centavos) {
  const n = (centavos || 0) / 100;
  return 'RD$' + n.toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// "1,234.50" -> centavos (entero)
export function aCentavos(texto) {
  const n = parseFloat(String(texto).replace(/[^0-9.\-]/g, ''));
  if (isNaN(n)) return 0;
  return Math.round(n * 100);
}

export function horaLocal(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('es-DO', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export function nuevaClave() {
  return 'pago-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
}
