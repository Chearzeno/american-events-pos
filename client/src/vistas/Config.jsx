import { useEffect, useState } from 'react'
import { api, RD, aCentavos } from '../api'
import { Error } from '../comp/ui.jsx'
import { Save, RotateCcw, Check } from 'lucide-react'

export default function Config({ config, recargar }) {
  const [nombre, setNombre] = useState('')
  const [organizador, setOrganizador] = useState('')
  const [ancho, setAncho] = useState('80')
  const [usuario, setUsuario] = useState(localStorage.getItem('usuario') || '')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    setNombre(config.evento_nombre || '')
    setOrganizador(config.organizador || '')
    setAncho(config.ancho_recibo || '80')
  }, [config])

  const guardar = async () => {
    setError(''); setMsg('')
    try {
      localStorage.setItem('usuario', usuario)
      await api('/config', 'PUT', { evento_nombre: nombre, organizador, ancho_recibo: ancho })
      await recargar()
      setMsg('Guardado ✓')
    } catch (e) { setError(e.message) }
  }

  const reiniciar = async () => {
    const c = prompt('Esto borra TODAS las cuentas, pagos y caja (las mesas y productos se quedan, y el inventario vuelve al inicial). Es para limpiar las pruebas antes de la fiesta.\n\nEscribe: BORRAR TODO')
    if (c === null) return
    try {
      await api('/reiniciar', 'POST', { confirmar: c })
      setMsg('Datos de operación borrados. Listo para empezar de cero.')
    } catch (e) { setError(e.message) }
  }

  return (
    <div style={{ maxWidth: 560 }}>
      <div className="titulo">Ajustes del evento</div>
      <div className="tarjeta">
        <div className="campo"><label>Nombre del evento (sale en los recibos)</label>
          <input value={nombre} onChange={e => setNombre(e.target.value)} /></div>
        <div className="campo"><label>Organizador / establecimiento</label>
          <input value={organizador} onChange={e => setOrganizador(e.target.value)} /></div>
        <div className="campo"><label>Impresora para recibos y facturas</label>
          <select value={ancho} onChange={e => setAncho(e.target.value)}>
            <option value="80">Térmica 80 mm (la normal de punto de venta)</option>
            <option value="58">Térmica 58 mm (pequeña)</option>
            <option value="carta">Hoja normal (carta / A4)</option>
          </select></div>
        <div className="campo"><label>Tu nombre (queda registrado en cada operación)</label>
          <input value={usuario} onChange={e => setUsuario(e.target.value)} placeholder="Ej: Luis" /></div>
        {msg && <div className="aviso" style={{ background: 'rgba(16,185,129,.1)', borderColor: 'rgba(16,185,129,.4)', color: 'var(--esmeralda)' }}>{msg}</div>}
        <Error msg={error} />
        <button className="btn verde" onClick={guardar}><Save size={16} /> Guardar</button>
      </div>

      <EditorCatalogo />

      <div className="tarjeta" style={{ marginTop: 14, borderColor: 'rgba(231,76,60,.4)' }}>
        <div className="titulo" style={{ fontSize: 15 }}>Antes de la fiesta</div>
        <p style={{ color: 'var(--texto2)', fontSize: 14, marginBottom: 12 }}>
          Si hiciste pruebas, usa este botón para dejar el sistema en cero
          (conserva mesas, productos e inventario inicial).
        </p>
        <button className="btn rojo" onClick={reiniciar}><RotateCcw size={16} /> Borrar datos de prueba</button>
      </div>

      <GuiaRapida />
    </div>
  )
}

// Editor rápido de precios y existencias, directamente en Ajustes
function EditorCatalogo() {
  const [productos, setProductos] = useState([])
  const [cambios, setCambios] = useState({})   // id -> {precio, stock}
  const [guardado, setGuardado] = useState({}) // id -> true (check momentáneo)
  const [error, setError] = useState('')

  const cargar = async () => { try { setProductos(await api('/productos')) } catch (e) { setError(e.message) } }
  useEffect(() => { cargar() }, [])

  const valor = (p, campo) => {
    const c = cambios[p.id]
    if (c && c[campo] !== undefined) return c[campo]
    return campo === 'precio' ? (p.precio / 100).toFixed(2) : String(p.stock)
  }
  const editar = (id, campo, v) =>
    setCambios(cs => ({ ...cs, [id]: { ...cs[id], [campo]: v } }))

  const guardar = async (p) => {
    setError('')
    try {
      const c = cambios[p.id] || {}
      if (c.precio !== undefined && aCentavos(c.precio) !== p.precio)
        await api(`/productos/${p.id}`, 'PUT', { precio: aCentavos(c.precio) })
      if (c.stock !== undefined && parseInt(c.stock) !== p.stock) {
        const delta = parseInt(c.stock) - p.stock
        if (delta) await api(`/productos/${p.id}/ajustar-stock`, 'POST', { delta, motivo: 'Ajuste desde Ajustes' })
      }
      setCambios(cs => { const n = { ...cs }; delete n[p.id]; return n })
      setGuardado(g => ({ ...g, [p.id]: true }))
      setTimeout(() => setGuardado(g => ({ ...g, [p.id]: false })), 1500)
      cargar()
    } catch (e) { setError(e.message) }
  }

  if (!productos.length) return null
  return (
    <div className="tarjeta" style={{ marginTop: 14 }}>
      <div className="titulo" style={{ fontSize: 15 }}>Precios y existencias</div>
      <p style={{ color: 'var(--texto2)', fontSize: 13.5, marginBottom: 10 }}>
        Cambia el precio o la cantidad y pulsa ✓. (Para crear productos nuevos usa la pestaña Productos.)
      </p>
      <Error msg={error} />
      <table>
        <thead><tr><th>Producto</th><th style={{ width: 120 }}>Precio RD$</th><th style={{ width: 100 }}>Quedan</th><th style={{ width: 60 }}></th></tr></thead>
        <tbody>
          {productos.map(p => (
            <tr key={p.id} style={{ opacity: p.activo ? 1 : .4 }}>
              <td><b>{p.nombre}</b> <span style={{ color: 'var(--texto2)', fontSize: 12 }}>· {p.categoria}</span></td>
              <td><input type="number" step="0.01" min="0" value={valor(p, 'precio')}
                onChange={e => editar(p.id, 'precio', e.target.value)} /></td>
              <td><input type="number" min="0" value={valor(p, 'stock')}
                onChange={e => editar(p.id, 'stock', e.target.value)} /></td>
              <td>
                <button className={`btn chico ${guardado[p.id] ? 'verde' : cambios[p.id] ? 'ambar' : 'gris'}`}
                  disabled={!cambios[p.id] && !guardado[p.id]} onClick={() => guardar(p)} title="Guardar">
                  <Check size={15} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function GuiaRapida() {
  return (
      <div className="tarjeta" style={{ marginTop: 14 }}>
        <div className="titulo" style={{ fontSize: 15 }}>Cómo usar el sistema (guía rápida)</div>
        <ol style={{ paddingLeft: 20, color: 'var(--texto2)', fontSize: 14, lineHeight: 1.8 }}>
          <li>Crea los <b>productos</b> con precio y cantidad (pestaña Productos).</li>
          <li>Crea las <b>mesas</b> y acomódalas como están en el salón (pestaña Mesas).</li>
          <li>Al empezar la fiesta, <b>abre la caja</b> con el efectivo inicial (pestaña Caja).</li>
          <li>Cuando una mesa pida algo: tócala en el mapa → <b>Abrir cuenta</b> → <b>Agregar consumo</b>.</li>
          <li>Para cobrar: toca la mesa → <b>Cobrar</b> (efectivo, transferencia o mixto; puede ser abono).</li>
          <li>Al final: cobra lo pendiente, <b>cierra las mesas</b> y <b>cierra la caja</b> contando el efectivo.</li>
          <li>En <b>Resumen</b> ves las ventas y descargas el respaldo.</li>
        </ol>
      </div>
  )
}
