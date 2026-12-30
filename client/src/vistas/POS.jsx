import { useEffect, useMemo, useState } from 'react'
import { api, RD } from '../api'
import { Error } from '../comp/ui.jsx'
import ModalPago from '../comp/ModalPago.jsx'
import Recibo from '../comp/Recibo.jsx'
import { Search, Trash2 } from 'lucide-react'

export default function POS({ config, mesaInicial, limpiarMesa }) {
  const [productos, setProductos] = useState([])
  const [mesas, setMesas] = useState([])
  const [cat, setCat] = useState('Todas')
  const [buscar, setBuscar] = useState('')
  const [carrito, setCarrito] = useState([])     // {producto, cantidad}
  const [mesaSel, setMesaSel] = useState(mesaInicial ? String(mesaInicial.id) : 'directa')
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [cobro, setCobro] = useState(null)       // cuenta a cobrar (venta directa)
  const [impresion, setImpresion] = useState(null)

  const cargar = async () => {
    try {
      const [p, m] = await Promise.all([api('/productos'), api('/mesas')])
      setProductos(p.filter(x => x.activo)); setMesas(m.filter(x => !x.deshabilitada))
    } catch (e) { setError(e.message) }
  }
  useEffect(() => { cargar() }, [])
  useEffect(() => { if (mesaInicial) setMesaSel(String(mesaInicial.id)) }, [mesaInicial])

  const categorias = useMemo(() => ['Todas', ...new Set(productos.map(p => p.categoria))], [productos])
  const visibles = productos.filter(p =>
    (cat === 'Todas' || p.categoria === cat) &&
    (!buscar || p.nombre.toLowerCase().includes(buscar.toLowerCase())))

  const agregar = (p) => {
    setCarrito(c => {
      const ya = c.find(x => x.producto.id === p.id)
      if (ya) return c.map(x => x.producto.id === p.id ? { ...x, cantidad: x.cantidad + 1 } : x)
      return [...c, { producto: p, cantidad: 1 }]
    })
  }
  const cambiarCant = (id, d) => setCarrito(c =>
    c.map(x => x.producto.id === id ? { ...x, cantidad: Math.max(x.cantidad + d, 1) } : x))
  const quitar = (id) => setCarrito(c => c.filter(x => x.producto.id !== id))
  const total = carrito.reduce((s, x) => s + x.producto.precio * x.cantidad, 0)

  const confirmar = async () => {
    setError(''); setAviso(''); setOcupado(true)
    try {
      if (!carrito.length) throw new Error('El carrito está vacío.')
      let cuentaId
      if (mesaSel === 'directa') {
        const c = await api('/cuentas', 'POST', { nombre: 'Venta directa' })
        cuentaId = c.id
      } else {
        const mesa = mesas.find(m => String(m.id) === mesaSel)
        if (mesa.cuenta_id) cuentaId = mesa.cuenta_id
        else { const c = await api('/cuentas', 'POST', { mesa_id: mesa.id }); cuentaId = c.id }
      }
      const det = await api(`/cuentas/${cuentaId}/items`, 'POST', {
        items: carrito.map(x => ({ producto_id: x.producto.id, cantidad: x.cantidad })),
      })
      setCarrito([]); limpiarMesa && limpiarMesa(); cargar()
      if (mesaSel === 'directa') {
        setCobro(det)  // venta directa: cobrar de una vez
      } else {
        setAviso(`Pedido agregado a ${det.mesa_nombre}. Pendiente de la mesa: ${RD(det.saldo)}.`)
      }
    } catch (e) { setError(e.message) }
    setOcupado(false)
  }

  return (
    <div className="pos">
      <div>
        <div className="fila" style={{ marginBottom: 12 }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 200 }}>
            <Search size={16} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--texto2)' }} />
            <input placeholder="Buscar producto…" value={buscar} onChange={e => setBuscar(e.target.value)} style={{ paddingLeft: 34 }} />
          </div>
        </div>
        <div className="pos-cats">
          {categorias.map(c => (
            <button key={c} className={cat === c ? 'activo' : ''} onClick={() => setCat(c)}>{c}</button>
          ))}
        </div>
        {productos.length === 0 && <p style={{ color: 'var(--texto2)' }}>No hay productos. Créalos en la pestaña <b>Productos</b>.</p>}
        <div className="pos-grid">
          {visibles.map(p => (
            <button key={p.id} className={`prod ${p.stock <= 0 ? 'agotado' : ''}`} onClick={() => agregar(p)}>
              <div className="n">{p.nombre}</div>
              <div className="p">{RD(p.precio)}</div>
              <div className="s">{p.stock <= 0 ? 'AGOTADO' : `Quedan ${p.stock}`}</div>
            </button>
          ))}
        </div>
      </div>

      {carrito.length > 0 && (
        <button className="carrito-mini" onClick={() => document.querySelector('.carrito')?.scrollIntoView({ behavior: 'smooth' })}>
          <span>{carrito.reduce((s, x) => s + x.cantidad, 0)} producto(s)</span>
          <span>{RD(total)} — ver carrito ↓</span>
        </button>
      )}
      <div className="carrito">
        <div className="campo">
          <label>¿Para cuál mesa?</label>
          <select value={mesaSel} onChange={e => setMesaSel(e.target.value)}>
            <option value="directa">Venta directa (sin mesa)</option>
            {mesas.map(m => (
              <option key={m.id} value={m.id}>{m.nombre} {m.cuenta_id ? `(debe ${RD(m.saldo)})` : '(libre)'}</option>
            ))}
          </select>
        </div>
        <div className="lista">
          {carrito.length === 0 && <p style={{ color: 'var(--texto2)', fontSize: 14 }}>Toca los productos para agregarlos.</p>}
          {carrito.map(x => (
            <div key={x.producto.id} className="linea-item">
              <span className="nombre">{x.producto.nombre}<br />
                <span style={{ color: 'var(--texto2)', fontSize: 12 }}>{RD(x.producto.precio)} c/u</span></span>
              <div className="cant-ctl">
                <button onClick={() => cambiarCant(x.producto.id, -1)}>−</button>
                <b>{x.cantidad}</b>
                <button onClick={() => cambiarCant(x.producto.id, 1)}>+</button>
              </div>
              <b style={{ width: 80, textAlign: 'right' }}>{RD(x.producto.precio * x.cantidad)}</b>
              <button className="btn gris chico" onClick={() => quitar(x.producto.id)}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <div className="totales">
          <div className="fila-t grande"><span>Total</span><b>{RD(total)}</b></div>
        </div>
        {aviso && <div className="aviso" style={{ marginTop: 10 }}>{aviso}</div>}
        <Error msg={error} />
        <button className="btn verde grande" style={{ marginTop: 10 }} disabled={ocupado || !carrito.length} onClick={confirmar}>
          {mesaSel === 'directa' ? 'Confirmar y cobrar' : 'Agregar a la mesa'}
        </button>
      </div>

      {cobro && (
        <ModalPago cuenta={cobro} cerrar={() => {
          setCobro(null)
          setAviso(`La venta #${cobro.id} quedó abierta sin cobrar. La encuentras en Mesas → "Ventas directas con cuenta abierta".`)
        }} alPagar={async (det, pagos) => {
          setCobro(null)
          if (det.saldo <= 0) await api(`/cuentas/${det.id}/cerrar`, 'POST', {})
          if (confirm('Pago registrado. ¿Imprimir recibo?')) setImpresion({ tipo: 'recibo', cuenta: det, pagos })
        }} />
      )}
      {impresion && (
        <Recibo tipo={impresion.tipo} cuenta={impresion.cuenta} config={config}
          pagoReciente={impresion.pagos} alTerminar={() => setImpresion(null)} />
      )}
    </div>
  )
}
