import { useEffect, useRef, useState } from 'react'
import { api, RD, horaLocal } from '../api'
import { Modal, Error } from '../comp/ui.jsx'
import ModalPago from '../comp/ModalPago.jsx'
import Recibo from '../comp/Recibo.jsx'
import { Plus, Move, Printer, XCircle, ArrowRightLeft, HandCoins, DoorClosed, ShoppingCart, BellRing, FileText } from 'lucide-react'

export default function Mapa({ config, irAVender }) {
  const [mesas, setMesas] = useState([])
  const [directas, setDirectas] = useState([])  // ventas directas con cuenta abierta
  const [editando, setEditando] = useState(false)
  const [sel, setSel] = useState(null)          // mesa seleccionada
  const [modalCrear, setModalCrear] = useState(false)
  // Plano (mapa) o Lista (tarjetas, ideal en celular)
  const [modo, setModo] = useState(() =>
    localStorage.getItem('vista_mesas') || (window.innerWidth < 760 ? 'lista' : 'plano'))
  const cambiarModo = m => { setModo(m); localStorage.setItem('vista_mesas', m) }
  const marco = useRef(null)
  const arrastre = useRef(null)

  const cargar = async () => {
    try {
      const [ms, cuentas] = await Promise.all([api('/mesas'), api('/cuentas?estado=abierta')])
      setMesas(ms)
      setDirectas(cuentas.filter(c => !c.mesa_id))
    } catch {}
  }
  useEffect(() => { cargar(); const t = setInterval(cargar, 5000); return () => clearInterval(t) }, [])

  // --- arrastrar mesas en modo edición ---
  const alBajar = (e, mesa) => {
    if (!editando) return
    const rect = marco.current.getBoundingClientRect()
    arrastre.current = { id: mesa.id, rect }
    e.target.setPointerCapture?.(e.pointerId)
  }
  const alMover = (e) => {
    const a = arrastre.current
    if (!a) return
    const x = Math.min(Math.max(((e.clientX - a.rect.left) / a.rect.width) * 100 - 5, 0), 90)
    const y = Math.min(Math.max(((e.clientY - a.rect.top) / a.rect.height) * 100 - 6, 0), 88)
    setMesas(ms => ms.map(m => m.id === a.id ? { ...m, x, y } : m))
  }
  const alSoltar = async () => {
    if (!arrastre.current) return
    arrastre.current = null
    await api('/mesas-posiciones', 'PUT', { posiciones: mesas.map(m => ({ id: m.id, x: m.x, y: m.y })) })
  }

  const abrirMesa = (m) => { if (!editando) setSel(m) }

  return (
    <div onPointerMove={alMover} onPointerUp={alSoltar}>
      <div className="fila" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <div className="titulo" style={{ marginBottom: 0 }}>Mesas del evento</div>
        <div className="fila">
          <div className="vista-toggle">
            <button className={modo === 'plano' ? 'activo' : ''} onClick={() => cambiarModo('plano')}>Plano</button>
            <button className={modo === 'lista' ? 'activo' : ''} onClick={() => cambiarModo('lista')}>Lista</button>
          </div>
          <button className="btn gris" onClick={() => setModalCrear(true)}><Plus size={17} /> Agregar mesas</button>
          {modo === 'plano' && (
            <button className={`btn ${editando ? 'ambar' : 'gris'}`} onClick={() => setEditando(!editando)}>
              <Move size={17} /> {editando ? 'Terminar de acomodar' : 'Acomodar plano'}
            </button>
          )}
        </div>
      </div>
      <div className="leyenda">
        <span><span className="punto" style={{ background: 'var(--verde)' }} />Libre</span>
        <span><span className="punto" style={{ background: 'var(--azul)' }} />Ocupada</span>
        <span><span className="punto" style={{ background: 'var(--ambar)' }} />Por cobrar</span>
        <span><span className="punto" style={{ background: 'var(--texto2)' }} />Deshabilitada</span>
        {editando && <b style={{ color: 'var(--ambar)' }}>Arrastra las mesas para acomodar el plano; se guarda solo.</b>}
      </div>
      {directas.length > 0 && (
        <div className="tarjeta" style={{ marginBottom: 12 }}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>Ventas directas con cuenta abierta</div>
          <div className="fila">
            {directas.map(c => (
              <button key={c.id} className="btn gris"
                onClick={() => setSel({ id: null, nombre: `Venta directa #${c.id}`, cuenta_id: c.id, estado: c.saldo > 0 ? 'por_cobrar' : 'ocupada', etiqueta: c.saldo > 0 ? 'POR COBRAR' : 'ABIERTA', zona: 'Barra' })}>
                #{c.id} — {c.saldo > 0 ? `debe ${RD(c.saldo)}` : 'al día'}
              </button>
            ))}
          </div>
        </div>
      )}

      {modo === 'lista' && (
        <div className="lista-mesas">
          {mesas.length === 0 && (
            <p style={{ color: 'var(--texto2)' }}>No hay mesas todavía. Pulsa <b>Agregar mesas</b>.</p>
          )}
          {mesas.map(m => (
            <button key={m.id} className={`mesa-card ${m.estado}`} onClick={() => abrirMesa(m)}>
              <div className="fila" style={{ justifyContent: 'space-between' }}>
                <span className="nom">{m.nombre}</span>
                <span className={`pill ${m.estado === 'disponible' ? 'p-verde' : m.estado === 'ocupada' ? 'p-azul' : m.estado === 'por_cobrar' ? 'p-ambar' : 'p-gris'}`}>{m.etiqueta}</span>
              </div>
              <div className="dato">{m.zona}{m.responsable ? ` · ${m.responsable}` : ''}</div>
              {m.cuenta_id && (
                <div className="monto" style={{ color: m.saldo > 0 ? 'var(--ambar)' : 'var(--esmeralda)' }}>
                  {m.saldo > 0 ? `Debe ${RD(m.saldo)}` : 'Al día'}
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {modo === 'plano' && <div className="mapa-marco" ref={marco}>
        {mesas.length === 0 && (
          <div style={{ padding: 40, color: 'var(--texto2)', textAlign: 'center' }}>
            No hay mesas todavía. Pulsa <b>Agregar mesas</b> para crearlas
            (o usa Ajustes para la configuración inicial completa).
          </div>
        )}
        {mesas.map(m => (
          <div key={m.id}
            className={`mesa ${m.forma === 'circulo' ? 'circulo' : ''} ${m.estado}`}
            style={{ left: m.x + '%', top: m.y + '%', cursor: editando ? 'grab' : 'pointer', touchAction: editando ? 'none' : 'manipulation' }}
            onPointerDown={e => alBajar(e, m)}
            onClick={() => abrirMesa(m)}>
            <div className="nom">{m.nombre}</div>
            <div className="dato">{m.etiqueta}</div>
            {m.cuenta_id && <>
              <div className="monto" style={{ color: m.saldo > 0 ? 'var(--ambar)' : 'var(--esmeralda)' }}>
                {m.saldo > 0 ? `Debe ${RD(m.saldo)}` : 'Al día'}
              </div>
              {m.responsable && <div className="dato">{m.responsable}</div>}
            </>}
          </div>
        ))}
      </div>}

      {modalCrear && <ModalCrearMesas cerrar={() => { setModalCrear(false); cargar() }} />}
      {sel && <PanelMesa mesa={sel} config={config} mesas={mesas}
        cerrar={() => { setSel(null); cargar() }} irAVender={irAVender} />}
    </div>
  )
}

function ModalCrearMesas({ cerrar }) {
  const [cantidad, setCantidad] = useState(10)
  const [prefijo, setPrefijo] = useState('Mesa')
  const [zona, setZona] = useState('Área principal')
  const [error, setError] = useState('')
  const crear = async () => {
    try { await api('/mesas', 'POST', { cantidad: parseInt(cantidad), prefijo, zona }); cerrar() }
    catch (e) { setError(e.message) }
  }
  return (
    <Modal titulo="Agregar mesas" cerrar={cerrar}>
      <div className="campo"><label>¿Cuántas mesas?</label>
        <input type="number" min="1" max="200" value={cantidad} onChange={e => setCantidad(e.target.value)} /></div>
      <div className="campo"><label>Nombre (se numeran solas: Mesa 01, Mesa 02…)</label>
        <input value={prefijo} onChange={e => setPrefijo(e.target.value)} /></div>
      <div className="campo"><label>Zona</label>
        <select value={zona} onChange={e => setZona(e.target.value)}>
          {['Área principal', 'VIP', 'Terraza', 'Área exterior', 'Bar', 'Otra'].map(z => <option key={z}>{z}</option>)}
        </select></div>
      <Error msg={error} />
      <button className="btn grande" style={{ width: '100%' }} onClick={crear}>Crear mesas</button>
    </Modal>
  )
}

// ---------- Panel lateral de una mesa ----------
function PanelMesa({ mesa, config, mesas, cerrar, irAVender }) {
  const [cuenta, setCuenta] = useState(null)
  const [error, setError] = useState('')
  const [responsable, setResponsable] = useState('')
  const [personas, setPersonas] = useState('')
  const [modalPago, setModalPago] = useState(false)
  const [modalMover, setModalMover] = useState(false)
  const [impresion, setImpresion] = useState(null) // {tipo, cuenta, pagos}

  const cargar = async () => {
    if (!mesa.cuenta_id) return
    try { setCuenta(await api(`/cuentas/${mesa.cuenta_id}`)) } catch (e) { setError(e.message) }
  }
  useEffect(() => { cargar() }, [])

  const abrirCuenta = async () => {
    setError('')
    try {
      const det = await api('/cuentas', 'POST', { mesa_id: mesa.id, responsable, personas })
      mesa.cuenta_id = det.id
      setCuenta(det)
    } catch (e) { setError(e.message) }
  }

  const anularItem = async (item) => {
    const motivo = prompt(`¿Motivo para anular ${item.cantidad}x ${item.nombre}?`)
    if (!motivo) return
    try { setCuenta(await api(`/items/${item.id}/anular`, 'POST', { motivo })) }
    catch (e) { setError(e.message) }
  }

  const solicitarCobro = async () => {
    try { await api(`/cuentas/${cuenta.id}/solicitar-cobro`, 'POST', {}); cerrar() }
    catch (e) { setError(e.message) }
  }

  const cerrarMesa = async () => {
    setError('')
    try {
      if (cuenta.saldo > 0) {
        const motivo = prompt(`La mesa debe ${RD(cuenta.saldo)}. Para cerrarla así, escribe el motivo (o cancela y cobra primero):`)
        if (!motivo) return
        await api(`/cuentas/${cuenta.id}/cerrar`, 'POST', { forzar: true, motivo })
      } else {
        if (!confirm('¿Cerrar la cuenta de esta mesa?')) return
        await api(`/cuentas/${cuenta.id}/cerrar`, 'POST', {})
      }
      cerrar()
    } catch (e) { setError(e.message) }
  }

  const imprimir = (tipo, pagos) => setImpresion({ tipo, cuenta, pagos })

  return (
    <>
      <div className="panel-fondo" onClick={cerrar} />
      <div className="panel-lateral">
        <div className="cab">
          <h2>{mesa.nombre}</h2>
          <span className={`pill ${mesa.estado === 'disponible' ? 'p-verde' : mesa.estado === 'ocupada' ? 'p-azul' : mesa.estado === 'por_cobrar' ? 'p-ambar' : 'p-gris'}`}>{mesa.etiqueta}</span>
          <span className="sub" style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--texto2)' }}>{mesa.zona}</span>
        </div>
        <div className="medio">
          <Error msg={error} />

          {!mesa.cuenta_id && !cuenta && <>
            <p style={{ color: 'var(--texto2)', marginBottom: 14 }}>La mesa está libre. Abre una cuenta para empezar a registrar consumo.</p>
            <div className="campo"><label>¿Quién la atiende? (opcional)</label>
              <input value={responsable} onChange={e => setResponsable(e.target.value)} /></div>
            <div className="campo"><label>Cantidad de personas (opcional)</label>
              <input type="number" min="0" value={personas} onChange={e => setPersonas(e.target.value)} /></div>
            <button className="btn verde grande" style={{ width: '100%' }} onClick={abrirCuenta}>Abrir cuenta</button>
          </>}

          {cuenta && <>
            <div style={{ fontSize: 13, color: 'var(--texto2)', marginBottom: 10 }}>
              Cuenta #{cuenta.id} · abierta {horaLocal(cuenta.abierta_en)}
              {cuenta.responsable && <> · atiende <b style={{ color: 'var(--texto)' }}>{cuenta.responsable}</b></>}
              {cuenta.personas > 0 && <> · {cuenta.personas} persona(s)</>}
            </div>

            <div style={{ fontWeight: 700, marginBottom: 4 }}>Consumo</div>
            {cuenta.items.length === 0 && <p style={{ color: 'var(--texto2)' }}>Sin productos todavía.</p>}
            {cuenta.items.map(i => (
              <div key={i.id} className={`linea-item ${i.anulado ? 'anulado' : ''}`}>
                <span className="nombre">{i.cantidad}x {i.nombre}
                  <span style={{ color: 'var(--texto2)', fontSize: 12 }}> · {horaLocal(i.creado_en)}</span>
                  {i.anulado ? <span style={{ color: 'var(--rojo)', fontSize: 12 }}> (anulado)</span> : ''}
                </span>
                <b>{RD(i.total)}</b>
                {!i.anulado && <button className="btn gris chico" title="Anular" onClick={() => anularItem(i)}><XCircle size={15} /></button>}
              </div>
            ))}

            {cuenta.pagos.length > 0 && <>
              <div style={{ fontWeight: 700, margin: '14px 0 4px' }}>Pagos y abonos</div>
              {cuenta.pagos.map(p => (
                <div key={p.id} className={`linea-item ${p.anulado ? 'anulado' : ''}`}>
                  <span className="nombre">
                    {p.metodo === 'efectivo' ? 'Efectivo' : `Transferencia ${p.banco || ''}`}
                    <span style={{ color: 'var(--texto2)', fontSize: 12 }}> · {horaLocal(p.creado_en)}</span>
                    {p.estado_transf === 'pendiente' && <span className="pill p-ambar" style={{ marginLeft: 6 }}>POR VERIFICAR</span>}
                    {p.estado_transf === 'rechazada' && <span className="pill p-rojo" style={{ marginLeft: 6 }}>RECHAZADA</span>}
                  </span>
                  <b>{RD(p.monto)}</b>
                </div>
              ))}
            </>}

            <div className="totales">
              <div className="fila-t"><span>Total consumido</span><b>{RD(cuenta.consumido)}</b></div>
              <div className="fila-t"><span>Pagado</span><b>{RD(cuenta.pagado)}</b></div>
              <div className="fila-t grande"><span>Pendiente</span>
                <b style={{ color: cuenta.saldo > 0 ? 'var(--ambar)' : 'var(--esmeralda)' }}>{RD(cuenta.saldo)}</b></div>
            </div>
          </>}
        </div>

        {cuenta && (
          <div className="pie">
            {mesa.id && <button className="btn" onClick={() => { irAVender({ ...mesa, cuenta_id: cuenta.id }); }}>
              <ShoppingCart size={16} /> Agregar consumo</button>}
            <button className="btn verde" disabled={cuenta.saldo <= 0} onClick={() => setModalPago(true)}>
              <HandCoins size={16} /> Cobrar</button>
            <button className="btn gris" onClick={() => imprimir('precuenta')}>
              <Printer size={16} /> Pre-cuenta</button>
            <button className="btn gris" onClick={() => imprimir('copia')}>
              <Printer size={16} /> Copia</button>
            <a className="btn gris" style={{ textDecoration: 'none' }} target="_blank" rel="noreferrer"
              href={`/api/cuentas/${cuenta.id}/pdf?tipo=factura`}><FileText size={16} /> Factura PDF</a>
            <a className="btn gris" style={{ textDecoration: 'none' }} target="_blank" rel="noreferrer"
              href={`/api/cuentas/${cuenta.id}/pdf?tipo=recibo`}><FileText size={16} /> Recibo PDF</a>
            <button className="btn gris" onClick={() => setModalMover(true)}>
              <ArrowRightLeft size={16} /> Mover productos</button>
            {!cuenta.pago_solicitado && cuenta.saldo > 0 &&
              <button className="btn ambar" onClick={solicitarCobro}><BellRing size={16} /> Marcar "por cobrar"</button>}
            <button className="btn rojo" onClick={cerrarMesa}><DoorClosed size={16} /> Cerrar mesa</button>
          </div>
        )}
      </div>

      {modalPago && cuenta && (
        <ModalPago cuenta={cuenta} cerrar={() => setModalPago(false)}
          alPagar={(det, pagos) => {
            setCuenta(det); setModalPago(false)
            if (confirm('Pago registrado. ¿Imprimir recibo?')) imprimir('recibo', pagos)
          }} />
      )}
      {modalMover && cuenta && (
        <ModalMover cuenta={cuenta} mesas={mesas.filter(m => m.id !== mesa.id && !m.deshabilitada)}
          cerrar={() => { setModalMover(false); cargar() }} />
      )}
      {impresion && (
        <Recibo tipo={impresion.tipo} cuenta={impresion.cuenta} config={config}
          pagoReciente={impresion.pagos} alTerminar={() => setImpresion(null)} />
      )}
    </>
  )
}

function ModalMover({ cuenta, mesas, cerrar }) {
  const [marcados, setMarcados] = useState([])
  const [destino, setDestino] = useState('')
  const [error, setError] = useState('')
  const items = cuenta.items.filter(i => !i.anulado)
  const alternar = id => setMarcados(m => m.includes(id) ? m.filter(x => x !== id) : [...m, id])
  const mover = async () => {
    setError('')
    try {
      if (!destino) throw new Error('Elige la mesa de destino.')
      if (!marcados.length) throw new Error('Marca los productos a mover.')
      await api(`/cuentas/${cuenta.id}/transferir`, 'POST', { destino_mesa_id: parseInt(destino), item_ids: marcados })
      cerrar()
    } catch (e) { setError(e.message) }
  }
  return (
    <Modal titulo="Mover productos a otra mesa" cerrar={cerrar}>
      {items.map(i => (
        <label key={i.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 0', color: 'var(--texto)', fontSize: 14 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={marcados.includes(i.id)} onChange={() => alternar(i.id)} />
          {i.cantidad}x {i.nombre} — {RD(i.total)}
        </label>
      ))}
      <div className="campo" style={{ marginTop: 10 }}><label>Mesa de destino</label>
        <select value={destino} onChange={e => setDestino(e.target.value)}>
          <option value="">— elegir —</option>
          {mesas.map(m => <option key={m.id} value={m.id}>{m.nombre} ({m.etiqueta})</option>)}
        </select></div>
      <Error msg={error} />
      <button className="btn grande" style={{ width: '100%' }} onClick={mover}>Mover productos</button>
    </Modal>
  )
}
