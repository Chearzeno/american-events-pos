// Generación de PDF (funciona sin internet): facturas, recibos e informe del evento
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');
const LOGO_AE = path.join(__dirname, 'logos', 'ae.png');
const LOGO_SEC = path.join(__dirname, 'logos', 'security.png');
const hayAE = fs.existsSync(LOGO_AE);
const haySEC = fs.existsSync(LOGO_SEC);

const RD = c => 'RD$' + ((c || 0) / 100).toLocaleString('es-DO', { minimumFractionDigits: 2 });
const fechaHora = () => new Date().toLocaleString('es-DO', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
  timeZone: 'America/Santo_Domingo',
});
const hora = iso => new Date(iso).toLocaleTimeString('es-DO', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'America/Santo_Domingo' });

// ---------- Factura / recibo / pre-cuenta (formato tirilla 80 mm) ----------
function reciboPDF(res, cuenta, config, tipo) {
  const items = cuenta.items.filter(i => !i.anulado);
  const pagos = cuenta.pagos.filter(p => !p.anulado && p.estado_transf !== 'rechazada');
  const alto = 300 + items.length * 14 + pagos.length * 14;
  const doc = new PDFDocument({ size: [227, Math.max(alto, 320)], margins: { top: 14, bottom: 14, left: 12, right: 12 } });
  const titulo = tipo === 'precuenta' ? 'PRE-CUENTA'
    : tipo === 'factura' ? 'FACTURA DE CONSUMO' : 'RECIBO DE PAGO';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition',
    `inline; filename="${tipo}-${(cuenta.mesa_nombre || 'cuenta').replace(/\s+/g, '-')}-${cuenta.id}.pdf"`);
  doc.pipe(res);
  const W = 227 - 24;

  doc.font('Helvetica-Bold').fontSize(13).text((config.evento_nombre || 'AMERICAN EVENTS').toUpperCase(), { align: 'center' });
  if (config.organizador) doc.font('Helvetica').fontSize(8).text(config.organizador, { align: 'center' });
  doc.font('Helvetica').fontSize(8).text(fechaHora(), { align: 'center' });
  doc.moveDown(0.4);
  linea(doc, W);
  doc.font('Helvetica-Bold').fontSize(10).text(titulo, { align: 'center' });
  if (tipo === 'factura') doc.font('Helvetica').fontSize(6.5).text('Sin valor fiscal', { align: 'center' });
  doc.moveDown(0.3);
  doc.font('Helvetica').fontSize(8.5);
  doc.text(`${cuenta.mesa_nombre}   ·   Cuenta No. ${String(cuenta.id).padStart(4, '0')}`);
  if (cuenta.responsable) doc.text(`Atendió: ${cuenta.responsable}`);
  linea(doc, W);

  doc.font('Helvetica-Bold').fontSize(8.5);
  filaDos(doc, W, 'DESCRIPCIÓN', 'VALOR');
  doc.font('Helvetica').fontSize(8.5);
  for (const i of items) filaDos(doc, W, `${i.cantidad} x ${i.nombre}`, RD(i.total));
  linea(doc, W);
  doc.font('Helvetica-Bold').fontSize(9.5);
  filaDos(doc, W, 'TOTAL CONSUMIDO', RD(cuenta.consumido));
  doc.font('Helvetica').fontSize(8.5);
  filaDos(doc, W, 'Pagado', RD(cuenta.pagado));
  doc.font('Helvetica-Bold').fontSize(9.5);
  filaDos(doc, W, 'PENDIENTE', RD(cuenta.saldo));

  if (tipo !== 'precuenta' && pagos.length) {
    linea(doc, W);
    doc.font('Helvetica-Bold').fontSize(8.5).text('PAGOS');
    doc.font('Helvetica').fontSize(8.5);
    for (const p of pagos) {
      const d = p.metodo === 'efectivo' ? 'Efectivo'
        : `Transf. ${p.banco || ''}${p.referencia ? ' ' + p.referencia : ''}${p.estado_transf === 'pendiente' ? ' (por verificar)' : ''}`;
      filaDos(doc, W, `${hora(p.creado_en)}  ${d}`, RD(p.monto));
      if (p.cambio > 0) filaDos(doc, W, '   Devuelta', RD(p.cambio));
    }
  }
  linea(doc, W);
  doc.font('Helvetica').fontSize(8).text('¡Gracias por su visita!', { align: 'center' });
  if (haySEC) { doc.image(LOGO_SEC, (227 - 24) / 2, doc.y + 4, { width: 24 }); doc.y += 36; }
  doc.fontSize(6.5).fillColor('#444444')
    .text('Anfitriones: American Events · 24/7 Security Arzeno', { align: 'center' });
  doc.end();
}

function linea(doc, W) {
  doc.moveDown(0.2);
  const y = doc.y;
  doc.save().moveTo(12, y).lineTo(12 + W, y).dash(2, { space: 2 }).lineWidth(0.7)
    .strokeColor('#000').stroke().restore();
  doc.moveDown(0.3);
}
function filaDos(doc, W, izq, der) {
  const y = doc.y;
  doc.text(izq, 12, y, { width: W - 62 });
  const yFin = doc.y;
  doc.text(der, 12 + W - 60, y, { width: 60, align: 'right' });
  doc.y = Math.max(doc.y, yFin); doc.x = 12;
}

// ---------- Informe ejecutivo del evento (carta) ----------
function reportePDF(res, r, config) {
  const doc = new PDFDocument({ size: 'LETTER', margins: { top: 50, bottom: 50, left: 55, right: 55 } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename="informe-del-evento.pdf"');
  doc.pipe(res);
  const W = 612 - 110;
  const azul = '#1d4ed8', gris = '#555555';

  if (haySEC) doc.image(LOGO_SEC, 612 - 55 - 40, 44, { height: 48 });
  doc.font('Helvetica-Bold').fontSize(20).fillColor('#111')
    .text((config.evento_nombre || 'AMERICAN EVENTS').toUpperCase(), 55, 50);
  doc.font('Helvetica').fontSize(10).fillColor(gris)
    .text(`Informe del evento · ${fechaHora()}${config.organizador ? ' · ' + config.organizador : ''}`, 55, doc.y + 2);
  doc.font('Helvetica').fontSize(9).fillColor(gris)
    .text('Anfitriones: American Events · 24/7 Security Arzeno', 55, doc.y + 4);
  doc.x = 55; doc.y = 118;
  doc.moveDown(0.4);

  // Indicadores principales (anulaciones puede llegar como lista o como resumen {n,t})
  const anul = Array.isArray(r.anulaciones)
    ? { n: r.anulaciones.length, t: r.anulaciones.reduce((s, a) => s + a.total, 0) }
    : (r.anulaciones || { n: 0, t: 0 });
  const kpis = [
    ['Total vendido', RD(r.total_vendido)],
    ['Total cobrado (confirmado)', RD(r.total_cobrado)],
    ['Efectivo', RD(r.efectivo)],
    ['Transferencias verificadas', RD(r.transferencias)],
    ['Transferencias por verificar', RD(r.transf_pendientes)],
    ['Pendiente de cobro', RD(r.cuentas_pendientes.reduce((s, c) => s + c.saldo, 0))],
    ['Mesas atendidas', String(r.mesas_atendidas)],
    ['Anulaciones', `${anul.n} (${RD(anul.t)})`],
  ];
  const colW = W / 2;
  let y0 = doc.y;
  kpis.forEach(([k, v], i) => {
    const x = 55 + (i % 2) * colW, y = y0 + Math.floor(i / 2) * 22;
    doc.font('Helvetica').fontSize(10).fillColor(gris).text(k, x, y, { width: colW - 120 });
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#111').text(v, x + colW - 130, y, { width: 120, align: 'right' });
  });
  doc.x = 55; doc.y = y0 + Math.ceil(kpis.length / 2) * 22 + 10;

  seccion(doc, 'Ventas por producto', azul);
  tabla(doc, W, ['Producto', 'Cant.', 'Total'], [W - 150, 60, 90],
    r.ventas_por_producto.map(p => [p.nombre, String(p.cantidad), RD(p.total)]));

  if (r.cuentas_pendientes.length) {
    seccion(doc, 'Cuentas abiertas con saldo pendiente', azul);
    tabla(doc, W, ['Mesa', 'Saldo'], [W - 110, 110],
      r.cuentas_pendientes.map(c => [c.mesa, RD(c.saldo)]));
  }

  seccion(doc, 'Cierres de caja', azul);
  if (!r.cajas.length) doc.font('Helvetica').fontSize(10).fillColor(gris).text('Sin cierres de caja registrados.');
  else tabla(doc, W, ['Responsable', 'Inicial', 'Contado', 'Estado'], [W - 280, 90, 90, 100],
    r.cajas.map(c => [c.responsable || '—', RD(c.efectivo_inicial),
      c.efectivo_contado != null ? RD(c.efectivo_contado) : '—',
      c.cerrada_en ? 'Cerrada' : 'Abierta']));

  if (r.consumo_por_mesa && r.consumo_por_mesa.length) {
    seccion(doc, 'Consumo por mesa', azul);
    tabla(doc, W, ['Mesa', 'Cuentas', 'Consumido', 'Pagado', 'Pendiente'], [W - 300, 60, 80, 80, 80],
      r.consumo_por_mesa.map(m => [m.mesa, String(m.cuentas), RD(m.consumido), RD(m.pagado), RD(m.pendiente)]));
  }

  if (r.pagos && r.pagos.length) {
    seccion(doc, 'Pagos recibidos', azul);
    tabla(doc, W, ['Hora', 'Mesa', 'Método', 'Estado', 'Monto'], [70, W - 310, 90, 70, 80],
      r.pagos.filter(p => !p.anulado).map(p => [hora(p.creado_en), p.mesa || '—',
        p.metodo === 'efectivo' ? 'Efectivo' : `Transf. ${p.banco || ''}`.trim(),
        p.estado_transf ? p.estado_transf : 'ok', RD(p.monto)]));
  }

  if (r.anulaciones && r.anulaciones.length) {
    seccion(doc, 'Anulaciones', azul);
    tabla(doc, W, ['Hora', 'Mesa', 'Producto', 'Motivo', 'Valor'], [60, 90, W - 370, 140, 80],
      r.anulaciones.map(a => [hora(a.creado_en), a.mesa, `${a.cantidad}x ${a.producto}`, a.motivo || '', RD(a.total)]));
  }

  if (r.por_usuario && r.por_usuario.length > 1) {
    seccion(doc, 'Ventas por responsable', azul);
    tabla(doc, W, ['Responsable', 'Productos', 'Total'], [W - 170, 80, 90],
      r.por_usuario.map(u => [u.usuario, String(u.productos), RD(u.total)]));
  }

  seccion(doc, 'Inventario', azul);
  tabla(doc, W, ['Producto', 'Inicial', 'Vendido', 'Quedan'], [W - 210, 70, 70, 70],
    r.inventario.map(p => [p.nombre, String(p.stock_inicial), String(p.vendido), String(p.stock)]));

  doc.end();
}

function seccion(doc, texto, color) {
  if (doc.y > 660) doc.addPage();
  doc.moveDown(0.8);
  doc.font('Helvetica-Bold').fontSize(12).fillColor(color).text(texto);
  doc.moveDown(0.3);
}
function tabla(doc, W, cab, anchos, filas) {
  const x0 = 55;
  const filaT = (vals, bold) => {
    if (doc.y > 700) doc.addPage();
    const y = doc.y; let x = x0;
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5).fillColor(bold ? '#111' : '#222');
    vals.forEach((v, i) => {
      doc.text(v, x, y, { width: anchos[i] - 8, align: i === 0 ? 'left' : 'right' });
      x += anchos[i];
    });
    doc.x = x0; doc.y = y + 16;
  };
  filaT(cab, true);
  doc.save().moveTo(x0, doc.y - 4).lineTo(x0 + W, doc.y - 4).lineWidth(0.5).strokeColor('#999').stroke().restore();
  filas.forEach(f => filaT(f));
}

module.exports = { reciboPDF, reportePDF };
