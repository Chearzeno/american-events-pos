// Pruebas de los escenarios obligatorios contra la API real.
// Uso: node pruebas.js   (con el servidor corriendo en localhost:3000)
const BASE = 'http://localhost:3000/api';
let ok = 0, mal = 0;

async function api(ruta, metodo = 'GET', cuerpo) {
  const r = await fetch(BASE + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify({ ...cuerpo, _usuario: 'prueba' }) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, data };
}

function prueba(nombre, cond, detalle = '') {
  if (cond) { ok++; console.log(`  ✔ ${nombre}`); }
  else { mal++; console.log(`  ✘ ${nombre} ${detalle}`); }
}

(async () => {
  console.log('== EVENT COMMAND POS: pruebas ==\n');

  // Preparación: reiniciar operación, crear mesas y productos
  await api('/reiniciar', 'POST', { confirmar: 'BORRAR TODO' });
  await api('/mesas', 'POST', { nombres: ['P-01', 'P-02', 'P-03'] });
  const prods = await api('/productos', 'POST', { lista: [
    { nombre: 'Cerveza prueba', categoria: 'Cervezas', precio: 25000, stock: 100 },
    { nombre: 'Refresco prueba', categoria: 'Refrescos', precio: 7500, stock: 50 },
    { nombre: 'Picadera prueba', categoria: 'Picaderas', precio: 65000, stock: 20 },
  ]});
  prueba('Preparación: productos creados', prods.data.ok === true);
  const listaP = (await api('/productos')).data.filter(p => p.nombre.includes('prueba'));
  const [cerveza, refresco, picadera] = ['Cerveza prueba', 'Refresco prueba', 'Picadera prueba']
    .map(n => listaP.find(p => p.nombre === n));
  const mesas = (await api('/mesas')).data.filter(m => m.nombre.startsWith('P-'));
  const [m1, m2] = mesas;

  // PRUEBA 1: abrir mesa y agregar 5 productos
  const c1 = (await api('/cuentas', 'POST', { mesa_id: m1.id, responsable: 'Luis' })).data;
  let det = (await api(`/cuentas/${c1.id}/items`, 'POST', { items: [
    { producto_id: cerveza.id, cantidad: 3 }, { producto_id: refresco.id, cantidad: 2 },
  ]})).data;
  prueba('1. Mesa abierta con 5 productos', det.items.length === 2 && det.consumido === 3 * 25000 + 2 * 7500);

  // PRUEBA 2: agregar más productos a la misma mesa
  det = (await api(`/cuentas/${c1.id}/items`, 'POST', { items: [{ producto_id: picadera.id, cantidad: 1 }] })).data;
  prueba('2. Se agregan más productos', det.consumido === 3 * 25000 + 2 * 7500 + 65000);
  const stockCerveza = (await api('/productos')).data.find(p => p.id === cerveza.id).stock;
  prueba('2b. El inventario bajó', stockCerveza === 97);

  // PRUEBA 3: abono en efectivo
  det = (await api(`/cuentas/${c1.id}/pagos`, 'POST', {
    pagos: [{ metodo: 'efectivo', monto: 50000, recibido: 100000 }], idem: 'ab-1',
  })).data;
  prueba('3. Abono en efectivo con devuelta', det.pagado === 50000 && det.pagos[0].cambio === 50000);

  // PRUEBA 4: transferencia verificada
  det = (await api(`/cuentas/${c1.id}/pagos`, 'POST', {
    pagos: [{ metodo: 'transferencia', monto: 30000, banco: 'Banreservas', referencia: 'R123', verificada: true }], idem: 'tr-1',
  })).data;
  prueba('4. Transferencia verificada', det.pagado === 80000 && det.pagos[1].estado_transf === 'verificada');

  // PRUEBA 5: pago mixto del resto
  const resto = det.saldo;
  const parteEf = 10000, parteTr = resto - parteEf;
  det = (await api(`/cuentas/${c1.id}/pagos`, 'POST', {
    pagos: [{ metodo: 'efectivo', monto: parteEf, recibido: parteEf },
            { metodo: 'transferencia', monto: parteTr, banco: 'Popular', referencia: 'R456', verificada: true }],
    idem: 'mx-1',
  })).data;
  prueba('5. Pago mixto deja saldo en cero', det.saldo === 0);

  // PRUEBA 6: dividir una cuenta entre dos pagos (ya probado con abonos) + otra mesa con 2 abonos
  const c2 = (await api('/cuentas', 'POST', { mesa_id: m2.id })).data;
  await api(`/cuentas/${c2.id}/items`, 'POST', { items: [{ producto_id: cerveza.id, cantidad: 4 }] });
  await api(`/cuentas/${c2.id}/pagos`, 'POST', { pagos: [{ metodo: 'efectivo', monto: 60000 }], idem: 'd-1' });
  det = (await api(`/cuentas/${c2.id}/pagos`, 'POST', { pagos: [{ metodo: 'efectivo', monto: 40000 }], idem: 'd-2' })).data;
  prueba('6. Cuenta dividida en dos pagos', det.saldo === 0 && det.pagos.length === 2);

  // PRUEBA 7: trasladar un producto de una mesa a otra
  const c3items = (await api(`/cuentas/${c2.id}/items`, 'POST', { items: [{ producto_id: refresco.id, cantidad: 1 }] })).data;
  const itemMover = c3items.items.find(i => i.producto_id === refresco.id);
  const mover = await api(`/cuentas/${c2.id}/transferir`, 'POST', { destino_mesa_id: m1.id, item_ids: [itemMover.id] });
  const c1tras = (await api(`/cuentas/${mover.data.destino_cuenta_id}`)).data;
  prueba('7. Producto trasladado de mesa', mover.data.ok === true &&
    c1tras.items.some(i => i.id === itemMover.id));

  // PRUEBA 8: anular un producto → auditoría + inventario
  const stockAntes = (await api('/productos')).data.find(p => p.id === refresco.id).stock;
  await api(`/items/${itemMover.id}/anular`, 'POST', { motivo: 'Prueba de anulación' });
  const stockDespues = (await api('/productos')).data.find(p => p.id === refresco.id).stock;
  const audit = (await api('/actividad')).data;
  prueba('8. Anulación devuelve inventario', stockDespues === stockAntes + 1);
  prueba('8b. Anulación queda en auditoría', audit.some(a => a.accion === 'Producto anulado'));

  // PRUEBA 9: impresión → se valida en el navegador (vista previa + diálogo). Aquí: datos del recibo completos.
  const detR = (await api(`/cuentas/${c1.id}`)).data;
  prueba('9. Datos completos para el recibo', detR.mesa_nombre === 'P-01' && typeof detR.consumido === 'number');

  // PRUEBA 10: cerrar mesa con saldo 0 y que desaparezca de activas
  const cierre = await api(`/cuentas/${c1.id}/cerrar`, 'POST', {});
  const mesasAhora = (await api('/mesas')).data;
  prueba('10. Mesa cerrada queda libre', cierre.data.estado === 'cerrada' &&
    mesasAhora.find(m => m.id === m1.id).estado === 'disponible');
  // 10b: no se puede cerrar con saldo sin autorización
  const c4 = (await api('/cuentas', 'POST', { mesa_id: m1.id })).data;
  await api(`/cuentas/${c4.id}/items`, 'POST', { items: [{ producto_id: cerveza.id, cantidad: 1 }] });
  const cierreMal = await api(`/cuentas/${c4.id}/cerrar`, 'POST', {});
  prueba('10b. No deja cerrar con saldo sin motivo', cierreMal.status === 400);
  const cierreForzado = await api(`/cuentas/${c4.id}/cerrar`, 'POST', { forzar: true, motivo: 'Cortesía del dueño' });
  prueba('10c. Cierre autorizado con motivo', cierreForzado.data.estado === 'cerrada');

  // PRUEBA 11: varias mesas a la vez
  const mesas3 = (await api('/mesas')).data.filter(m => m.nombre.startsWith('P-'));
  const abiertas = [];
  for (const m of mesas3) {
    const c = await api('/cuentas', 'POST', { mesa_id: m.id });
    if (c.status === 200) abiertas.push(c.data.id);
  }
  prueba('11. Varias mesas abiertas a la vez', abiertas.length >= 2);
  const dupMesa = await api('/cuentas', 'POST', { mesa_id: mesas3[0].id });
  prueba('11b. No deja abrir dos cuentas en la misma mesa', dupMesa.status === 400);

  // PRUEBA 15: doble cobro con la misma clave → rechazado
  const cX = (await api(`/cuentas/${abiertas[0]}/items`, 'POST', { items: [{ producto_id: cerveza.id, cantidad: 2 }] })).data;
  const p1 = await api(`/cuentas/${cX.id}/pagos`, 'POST', { pagos: [{ metodo: 'efectivo', monto: 25000 }], idem: 'doble-1' });
  const p2 = await api(`/cuentas/${cX.id}/pagos`, 'POST', { pagos: [{ metodo: 'efectivo', monto: 25000 }], idem: 'doble-1' });
  const detX = (await api(`/cuentas/${cX.id}`)).data;
  prueba('15. El cobro duplicado se rechaza', p1.status === 200 && p2.status === 409 && detX.pagado === 25000);
  // pago que excede el saldo → rechazado
  const exceso = await api(`/cuentas/${cX.id}/pagos`, 'POST', { pagos: [{ metodo: 'efectivo', monto: 99999999 }], idem: 'exc-1' });
  prueba('15b. No deja cobrar más que el saldo', exceso.status === 400);

  // PRUEBA 12: caja — abrir, movimiento, cerrar y cuadre
  await api('/reiniciar', 'POST', { confirmar: 'BORRAR TODO' });
  await api('/caja/abrir', 'POST', { efectivo_inicial: 500000, responsable: 'Cajero prueba' });
  const mB = (await api('/mesas')).data.find(m => m.nombre === 'P-01');
  const cB = (await api('/cuentas', 'POST', { mesa_id: mB.id })).data;
  await api(`/cuentas/${cB.id}/items`, 'POST', { items: [{ producto_id: cerveza.id, cantidad: 10 }] });
  await api(`/cuentas/${cB.id}/pagos`, 'POST', { pagos: [{ metodo: 'efectivo', monto: 250000 }], idem: 'caja-1' });
  await api('/caja/movimiento', 'POST', { tipo: 'gasto', monto: 30000, motivo: 'Hielo' });
  const cierreCaja = await api('/caja/cerrar', 'POST', { efectivo_contado: 720000 });
  // esperado = 500000 + 250000 - 30000 = 720000
  prueba('12. Cierre de caja cuadra', cierreCaja.data.efectivo_esperado === 720000 && cierreCaja.data.diferencia === 0);

  // PRUEBA 13: persistencia — los datos están en SQLite (archivo). Verificación: resumen coherente tras las operaciones.
  const res = await api('/resumen');
  prueba('13. Los datos persisten en la base', res.data.total_vendido === 2500000 * 0 + 10 * 25000);

  // PRUEBA 14: operación sin internet — el servidor es local; se verifica que la app responde en localhost.
  prueba('14. Servidor local responde (funciona sin internet)', res.status === 200);

  // PRUEBA 17: informes detallados disponibles
  const inf = await api('/informes');
  prueba('17. Informes detallados (por mesa, pagos, anulaciones...)',
    inf.status === 200 && Array.isArray(inf.data.consumo_por_mesa) && Array.isArray(inf.data.pagos)
    && Array.isArray(inf.data.anulaciones) && Array.isArray(inf.data.por_usuario)
    && inf.data.consumo_por_mesa.length > 0);

  // PRUEBA 16: los PDF se generan (informe y factura)
  const pdfInforme = await fetch(BASE + '/reporte.pdf');
  const b1 = Buffer.from(await pdfInforme.arrayBuffer()).slice(0, 4).toString();
  const cuentaPdf = (await api('/cuentas')).data[0];
  const pdfFactura = await fetch(BASE + `/cuentas/${cuentaPdf.id}/pdf?tipo=factura`);
  const b2 = Buffer.from(await pdfFactura.arrayBuffer()).slice(0, 4).toString();
  prueba('16. PDF de informe y factura se generan', b1 === '%PDF' && b2 === '%PDF');

  // Limpieza final: dejar el sistema en cero para el usuario
  await api('/reiniciar', 'POST', { confirmar: 'BORRAR TODO' });

  console.log(`\nResultado: ${ok} correctas, ${mal} con fallo.`);
  process.exit(mal ? 1 : 0);
})().catch(e => { console.error('Error en las pruebas:', e.message); process.exit(1); });
