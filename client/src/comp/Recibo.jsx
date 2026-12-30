import { useEffect } from 'react'
import { RD, horaLocal } from '../api'

// tipo: 'precuenta' | 'recibo' | 'copia'
// cuenta: detalle de la cuenta; pagoReciente: pagos del último cobro (opcional)
export default function Recibo({ tipo, cuenta, config, pagoReciente, alTerminar }) {
  useEffect(() => {
    // Ajusta la impresión al tipo de impresora elegido en Ajustes
    const tipo = config.ancho_recibo || '80'
    const ancho = tipo === '58' ? '48mm' : tipo === 'carta' ? '110mm' : '72mm'
    document.documentElement.style.setProperty('--ancho-recibo', ancho)
    const pagina = tipo === '58' ? '58mm auto' : tipo === '80' ? '80mm auto' : 'letter'
    const margen = tipo === 'carta' ? '15mm' : '2mm'
    const estilo = document.createElement('style')
    estilo.textContent = `@media print { @page { size: ${pagina}; margin: ${margen}; } }`
    document.head.appendChild(estilo)
    const t = setTimeout(() => { window.print(); alTerminar && alTerminar() }, 150)
    return () => { clearTimeout(t); estilo.remove() }
  }, [])

  const items = cuenta.items.filter(i => !i.anulado)
  const titulo = tipo === 'precuenta' ? 'PRE-CUENTA (NO ES RECIBO DE PAGO)'
    : tipo === 'copia' ? '*** COPIA / REIMPRESIÓN ***' : 'RECIBO DE PAGO'

  return (
    <div className="solo-imprimir">
      <div className="recibo">
        <div className="centro" style={{ fontWeight: 700, fontSize: 13 }}>{config.evento_nombre || 'EVENTO'}</div>
        {config.organizador && <div className="centro">{config.organizador}</div>}
        <div className="centro">{new Date().toLocaleDateString('es-DO')} · {horaLocal(new Date().toISOString())}</div>
        <div className="sep" />
        <div className="centro" style={{ fontWeight: 700 }}>{titulo}</div>
        <div>Mesa: {cuenta.mesa_nombre}   Cuenta #{cuenta.id}</div>
        {cuenta.responsable && <div>Atiende: {cuenta.responsable}</div>}
        <div className="sep" />
        <table>
          <tbody>
            {items.map(i => (
              <tr key={i.id}>
                <td>{i.cantidad}x {i.nombre}</td>
                <td style={{ textAlign: 'right' }}>{RD(i.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="sep" />
        <table>
          <tbody>
            <tr className="tot"><td>TOTAL CONSUMIDO</td><td style={{ textAlign: 'right' }}>{RD(cuenta.consumido)}</td></tr>
            <tr><td>PAGADO</td><td style={{ textAlign: 'right' }}>{RD(cuenta.pagado)}</td></tr>
            <tr className="tot"><td>PENDIENTE</td><td style={{ textAlign: 'right' }}>{RD(cuenta.saldo)}</td></tr>
          </tbody>
        </table>
        {pagoReciente && pagoReciente.length > 0 && <>
          <div className="sep" />
          <div style={{ fontWeight: 700 }}>Pago registrado:</div>
          <table><tbody>
            {pagoReciente.map((p, i) => (
              <tr key={i}>
                <td>{p.metodo === 'efectivo' ? 'Efectivo' : `Transf. ${p.banco || ''} ${p.referencia || ''}`}</td>
                <td style={{ textAlign: 'right' }}>{RD(p.monto)}</td>
              </tr>
            ))}
            {pagoReciente.some(p => p.cambio > 0) && (
              <tr><td>Devuelta</td><td style={{ textAlign: 'right' }}>
                {RD(pagoReciente.reduce((s, p) => s + (p.cambio || 0), 0))}</td></tr>
            )}
          </tbody></table>
        </>}
        <div className="sep" />
        <div className="centro">¡Gracias por su visita!</div>
        <div className="centro" style={{ marginTop: 4 }}><img src="/logos/security.png" alt="" style={{ width: '10mm' }} /></div>
        <div className="centro" style={{ fontSize: 9 }}>Anfitriones: American Events · 24/7 Security Arzeno</div>
      </div>
    </div>
  )
}
