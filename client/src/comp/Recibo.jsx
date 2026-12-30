import { useEffect } from 'react'
import { RD, horaLocal } from '../api'

// tipo: 'precuenta' | 'recibo' | 'copia'
// cuenta: detalle de la cuenta; pagoReciente: pagos del último cobro (opcional)
export default function Recibo({ tipo, cuenta, config, pagoReciente, alTerminar }) {
  useEffect(() => {
    document.documentElement.style.setProperty('--ancho-recibo', (config.ancho_recibo === '58' ? '48mm' : '72mm'))
    const t = setTimeout(() => { window.print(); alTerminar && alTerminar() }, 150)
    return () => clearTimeout(t)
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
      </div>
    </div>
  )
}
