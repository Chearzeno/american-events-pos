import { useEffect, useState } from 'react'
import { api, RD, aCentavos, horaLocal } from '../api'
import { Modal, Error } from '../comp/ui.jsx'
import { Lock, Unlock, MinusCircle, PlusCircle, CheckCircle2, XCircle } from 'lucide-react'

export default function Caja() {
  const [caja, setCaja] = useState(null)
  const [transfs, setTransfs] = useState([])
  const [error, setError] = useState('')
  const [modal, setModal] = useState(null) // 'abrir' | 'movimiento' | 'cerrar'
  const [cierre, setCierre] = useState(null)

  const cargar = async () => {
    try {
      setCaja(await api('/caja'))
      const cuentas = await api('/cuentas')
      const t = []
      cuentas.forEach(c => c.pagos.forEach(p => {
        if (p.metodo === 'transferencia' && !p.anulado)
          t.push({ ...p, mesa: c.mesa_nombre })
      }))
      setTransfs(t.sort((a, b) => b.id - a.id))
    } catch (e) { setError(e.message) }
  }
  useEffect(() => { cargar(); const t = setInterval(cargar, 7000); return () => clearInterval(t) }, [])

  const marcarTransf = async (p, estado) => {
    try { await api(`/pagos/${p.id}/estado`, 'POST', { estado }); cargar() }
    catch (e) { setError(e.message) }
  }

  if (!caja) return <p style={{ color: 'var(--texto2)' }}>Cargando…</p>
  const abierta = !!caja.caja

  return (
    <div>
      <div className="fila" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div className="titulo" style={{ marginBottom: 0 }}>Caja y cuadre</div>
        <div className="fila">
          {!abierta && <button className="btn verde" onClick={() => setModal('abrir')}><Unlock size={17} /> Abrir caja</button>}
          {abierta && <>
            <button className="btn gris" onClick={() => setModal('movimiento')}><MinusCircle size={17} /> Gasto / retiro / entrada</button>
            <button className="btn rojo" onClick={() => setModal('cerrar')}><Lock size={17} /> Cerrar caja</button>
          </>}
        </div>
      </div>

      {!abierta && !cierre && <div className="aviso">La caja está cerrada. Ábrela con el efectivo inicial para empezar a operar.</div>}
      <Error msg={error} />

      <div className="kpis">
        <div className="kpi"><div className="l">Efectivo inicial</div><div className="v">{RD(caja.caja?.efectivo_inicial || 0)}</div></div>
        <div className="kpi verde"><div className="l">Efectivo cobrado</div><div className="v">{RD(caja.efectivo_cobrado)}</div></div>
        <div className="kpi azul"><div className="l">Transferencias verificadas</div><div className="v">{RD(caja.transf_verificadas)}</div></div>
        <div className="kpi ambar"><div className="l">Transf. por verificar</div><div className="v">{RD(caja.transf_pendientes)}</div></div>
        <div className="kpi"><div className="l">Gastos</div><div className="v">{RD(caja.gastos)}</div></div>
        <div className="kpi"><div className="l">Retiros</div><div className="v">{RD(caja.retiros)}</div></div>
        <div className="kpi verde"><div className="l">Efectivo que debe haber</div><div className="v">{RD(caja.efectivo_esperado)}</div></div>
        <div className="kpi azul"><div className="l">Total cobrado (confirmado)</div><div className="v">{RD(caja.total_cobrado)}</div></div>
      </div>

      {cierre && (
        <div className="tarjeta" style={{ marginBottom: 16, borderColor: Math.abs(cierre.diferencia) < 1 ? 'var(--verde)' : 'var(--rojo)' }}>
          <div className="titulo">Resultado del cierre</div>
          <div className="totales" style={{ marginTop: 0 }}>
            <div className="fila-t"><span>Efectivo esperado</span><b>{RD(cierre.efectivo_esperado)}</b></div>
            <div className="fila-t"><span>Efectivo contado</span><b>{RD(cierre.caja.efectivo_contado)}</b></div>
            <div className="fila-t grande"><span>Diferencia</span>
              <b style={{ color: cierre.diferencia === 0 ? 'var(--esmeralda)' : cierre.diferencia > 0 ? 'var(--azul)' : 'var(--rojo)' }}>
                {cierre.diferencia === 0 ? 'Cuadró exacto ✓' : (cierre.diferencia > 0 ? 'Sobran ' : 'Faltan ') + RD(Math.abs(cierre.diferencia))}
              </b></div>
          </div>
        </div>
      )}

      {transfs.length > 0 && (
        <div className="tarjeta scroll-x" style={{ marginBottom: 16 }}>
          <div className="titulo">Transferencias</div>
          <table>
            <thead><tr><th>Hora</th><th>Mesa</th><th>Banco / referencia</th><th className="num">Monto</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {transfs.map(p => (
                <tr key={p.id}>
                  <td>{horaLocal(p.creado_en)}</td>
                  <td>{p.mesa}</td>
                  <td>{p.banco} {p.referencia && `· ${p.referencia}`}</td>
                  <td className="num">{RD(p.monto)}</td>
                  <td><span className={`pill ${p.estado_transf === 'verificada' ? 'p-verde' : p.estado_transf === 'rechazada' ? 'p-rojo' : 'p-ambar'}`}>{(p.estado_transf || '').toUpperCase()}</span></td>
                  <td>
                    {p.estado_transf === 'pendiente' && <div className="fila">
                      <button className="btn verde chico" onClick={() => marcarTransf(p, 'verificada')}><CheckCircle2 size={14} /> Llegó</button>
                      <button className="btn rojo chico" onClick={() => marcarTransf(p, 'rechazada')}><XCircle size={14} /> No llegó</button>
                    </div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {caja.movimientos.length > 0 && (
        <div className="tarjeta scroll-x">
          <div className="titulo">Movimientos de caja</div>
          <table>
            <thead><tr><th>Hora</th><th>Tipo</th><th>Motivo</th><th className="num">Monto</th></tr></thead>
            <tbody>{caja.movimientos.map(m => (
              <tr key={m.id}><td>{horaLocal(m.creado_en)}</td><td style={{ textTransform: 'capitalize' }}>{m.tipo}</td><td>{m.motivo}</td><td className="num">{RD(m.monto)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {modal === 'abrir' && <ModalAbrir cerrar={() => { setModal(null); setCierre(null); cargar() }} />}
      {modal === 'movimiento' && <ModalMovimiento cerrar={() => { setModal(null); cargar() }} />}
      {modal === 'cerrar' && <ModalCerrar esperado={caja.efectivo_esperado}
        cerrar={() => { setModal(null); cargar() }} alCerrar={r => { setCierre(r); setModal(null); cargar() }} />}
    </div>
  )
}

function ModalAbrir({ cerrar }) {
  const [inicial, setInicial] = useState('')
  const [responsable, setResponsable] = useState(localStorage.getItem('usuario') || '')
  const [error, setError] = useState('')
  const abrir = async () => {
    try {
      localStorage.setItem('usuario', responsable)
      await api('/caja/abrir', 'POST', { efectivo_inicial: aCentavos(inicial || '0'), responsable })
      cerrar()
    } catch (e) { setError(e.message) }
  }
  return (
    <Modal titulo="Abrir caja" cerrar={cerrar}>
      <div className="campo"><label>¿Quién maneja la caja?</label>
        <input value={responsable} onChange={e => setResponsable(e.target.value)} /></div>
      <div className="campo"><label>Efectivo inicial en caja (RD$)</label>
        <input type="number" step="0.01" min="0" value={inicial} onChange={e => setInicial(e.target.value)} /></div>
      <Error msg={error} />
      <button className="btn verde grande" style={{ width: '100%' }} onClick={abrir}>Abrir caja</button>
    </Modal>
  )
}

function ModalMovimiento({ cerrar }) {
  const [tipo, setTipo] = useState('gasto')
  const [monto, setMonto] = useState('')
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const guardar = async () => {
    try { await api('/caja/movimiento', 'POST', { tipo, monto: aCentavos(monto), motivo }); cerrar() }
    catch (e) { setError(e.message) }
  }
  return (
    <Modal titulo="Movimiento de caja" cerrar={cerrar}>
      <div className="campo"><label>Tipo</label>
        <select value={tipo} onChange={e => setTipo(e.target.value)}>
          <option value="gasto">Gasto pagado desde la caja (hielo, propinas, etc.)</option>
          <option value="retiro">Retiro de efectivo (se guarda aparte)</option>
          <option value="entrada">Entrada de efectivo adicional</option>
        </select></div>
      <div className="campo"><label>Monto (RD$)</label>
        <input type="number" step="0.01" min="0" value={monto} onChange={e => setMonto(e.target.value)} /></div>
      <div className="campo"><label>Motivo</label>
        <input value={motivo} onChange={e => setMotivo(e.target.value)} /></div>
      <Error msg={error} />
      <button className="btn grande" style={{ width: '100%' }} onClick={guardar}>Registrar</button>
    </Modal>
  )
}

function ModalCerrar({ esperado, cerrar, alCerrar }) {
  const [contado, setContado] = useState('')
  const [notas, setNotas] = useState('')
  const [error, setError] = useState('')
  const confirmar = async () => {
    try {
      const r = await api('/caja/cerrar', 'POST', { efectivo_contado: aCentavos(contado), notas })
      alCerrar(r)
    } catch (e) { setError(e.message) }
  }
  return (
    <Modal titulo="Cerrar caja" cerrar={cerrar}>
      <div className="aviso">Según el sistema, en caja debe haber <b>{RD(esperado)}</b> en efectivo. Cuenta el dinero físico y escribe cuánto hay.</div>
      <div className="campo"><label>Efectivo contado (RD$)</label>
        <input type="number" step="0.01" min="0" value={contado} onChange={e => setContado(e.target.value)} /></div>
      <div className="campo"><label>Observaciones</label>
        <textarea rows="2" value={notas} onChange={e => setNotas(e.target.value)} /></div>
      <Error msg={error} />
      <button className="btn rojo grande" style={{ width: '100%' }} onClick={confirmar}>Confirmar cierre</button>
    </Modal>
  )
}
