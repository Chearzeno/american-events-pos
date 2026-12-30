import { useMemo, useState } from 'react'
import { api, RD, aCentavos, nuevaClave } from '../api'
import { Modal, Error } from './ui.jsx'
import { Banknote, Landmark, Layers } from 'lucide-react'

// Cobro de una cuenta: efectivo, transferencia o mixto.
// alPagar(cuentaActualizada, pagosDelCobro)
export default function ModalPago({ cuenta, cerrar, alPagar }) {
  const [metodo, setMetodo] = useState('efectivo')
  const [monto, setMonto] = useState((cuenta.saldo / 100).toFixed(2))
  const [recibido, setRecibido] = useState('')
  const [banco, setBanco] = useState('')
  const [referencia, setReferencia] = useState('')
  const [verificada, setVerificada] = useState(false)
  const [mixEf, setMixEf] = useState('')
  const [mixTr, setMixTr] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  // La clave se genera UNA vez por apertura del modal: si se pulsa dos veces
  // "Cobrar", el servidor rechaza el duplicado.
  const idem = useMemo(nuevaClave, [])

  const montoC = aCentavos(monto)
  const recibidoC = aCentavos(recibido || monto)
  const cambio = metodo === 'efectivo' ? Math.max(recibidoC - montoC, 0) : 0

  const confirmar = async () => {
    setError(''); setOcupado(true)
    try {
      let pagos = []
      if (metodo === 'efectivo') {
        pagos = [{ metodo: 'efectivo', monto: montoC, recibido: recibidoC }]
      } else if (metodo === 'transferencia') {
        pagos = [{ metodo: 'transferencia', monto: montoC, banco, referencia, verificada }]
      } else {
        const ef = aCentavos(mixEf), tr = aCentavos(mixTr)
        pagos = []
        if (ef > 0) pagos.push({ metodo: 'efectivo', monto: ef, recibido: ef })
        if (tr > 0) pagos.push({ metodo: 'transferencia', monto: tr, banco, referencia, verificada })
        if (!pagos.length) throw new Error('Indica los montos del pago mixto.')
      }
      const det = await api(`/cuentas/${cuenta.id}/pagos`, 'POST', { pagos, idem })
      const nuevos = det.pagos.slice(-pagos.length)
      alPagar(det, nuevos)
    } catch (e) { setError(e.message); setOcupado(false) }
  }

  return (
    <Modal titulo={`Cobrar — ${cuenta.mesa_nombre}`} cerrar={cerrar}>
      <div className="totales" style={{ marginTop: 0, marginBottom: 14 }}>
        <div className="fila-t"><span>Consumido</span><b>{RD(cuenta.consumido)}</b></div>
        <div className="fila-t"><span>Pagado</span><b>{RD(cuenta.pagado)}</b></div>
        <div className="fila-t grande"><span>Pendiente</span><b style={{ color: 'var(--ambar)' }}>{RD(cuenta.saldo)}</b></div>
      </div>
      <div className="fila" style={{ marginBottom: 14 }}>
        <button className={`btn ${metodo === 'efectivo' ? 'verde' : 'gris'}`} onClick={() => setMetodo('efectivo')}><Banknote size={17} /> Efectivo</button>
        <button className={`btn ${metodo === 'transferencia' ? '' : 'gris'}`} onClick={() => setMetodo('transferencia')}><Landmark size={17} /> Transferencia</button>
        <button className={`btn ${metodo === 'mixto' ? 'ambar' : 'gris'}`} onClick={() => setMetodo('mixto')}><Layers size={17} /> Mixto</button>
      </div>

      {metodo !== 'mixto' && (
        <div className="campo">
          <label>Monto a cobrar (puede ser un abono parcial)</label>
          <input type="number" step="0.01" min="0" value={monto} onChange={e => setMonto(e.target.value)} />
        </div>
      )}

      {metodo === 'efectivo' && <>
        <div className="campo">
          <label>Efectivo recibido</label>
          <input type="number" step="0.01" min="0" placeholder={monto} value={recibido} onChange={e => setRecibido(e.target.value)} />
        </div>
        <div className="aviso" style={{ background: 'rgba(16,185,129,.1)', borderColor: 'rgba(16,185,129,.4)', color: 'var(--esmeralda)' }}>
          Devuelta: <b>{RD(cambio)}</b>
        </div>
      </>}

      {metodo === 'mixto' && <>
        <div className="campo"><label>Parte en efectivo</label>
          <input type="number" step="0.01" min="0" value={mixEf} onChange={e => setMixEf(e.target.value)} /></div>
        <div className="campo"><label>Parte por transferencia</label>
          <input type="number" step="0.01" min="0" value={mixTr} onChange={e => setMixTr(e.target.value)} /></div>
        <div className="aviso">Total del pago: <b>{RD(aCentavos(mixEf) + aCentavos(mixTr))}</b> de {RD(cuenta.saldo)} pendientes</div>
      </>}

      {(metodo === 'transferencia' || (metodo === 'mixto' && aCentavos(mixTr) > 0)) && <>
        <div className="campo"><label>Banco</label>
          <input value={banco} onChange={e => setBanco(e.target.value)} placeholder="Banreservas, Popular, BHD..." /></div>
        <div className="campo"><label>Referencia / número de confirmación</label>
          <input value={referencia} onChange={e => setReferencia(e.target.value)} /></div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, color: 'var(--texto)' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={verificada} onChange={e => setVerificada(e.target.checked)} />
          Ya verifiqué que la transferencia llegó
        </label>
        {!verificada && <div className="aviso">Quedará como "pendiente de verificación": no cuenta como dinero confirmado hasta que la verifiques en la pestaña Caja.</div>}
      </>}

      <Error msg={error} />
      <button className="btn verde grande" style={{ width: '100%' }} disabled={ocupado} onClick={confirmar}>
        {ocupado ? 'Registrando…' : 'Registrar pago'}
      </button>
    </Modal>
  )
}
