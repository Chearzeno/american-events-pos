import { useEffect, useState } from 'react'
import { api, RD, aCentavos } from '../api'
import { Modal, Error } from '../comp/ui.jsx'
import { Plus, Pencil, PackagePlus, Upload } from 'lucide-react'

const CATEGORIAS = ['Cervezas', 'Ron', 'Whisky', 'Vino', 'Refrescos', 'Agua', 'Jugos', 'Comidas', 'Picaderas', 'Otros']

export default function Productos() {
  const [productos, setProductos] = useState([])
  const [modal, setModal] = useState(null) // {tipo:'nuevo'|'editar'|'stock'|'csv', producto?}
  const [error, setError] = useState('')

  const cargar = async () => { try { setProductos(await api('/productos')) } catch (e) { setError(e.message) } }
  useEffect(() => { cargar() }, [])

  return (
    <div>
      <div className="fila" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div className="titulo" style={{ marginBottom: 0 }}>Productos e inventario</div>
        <div className="fila">
          <button className="btn gris" onClick={() => setModal({ tipo: 'csv' })}><Upload size={16} /> Importar lista</button>
          <button className="btn verde" onClick={() => setModal({ tipo: 'nuevo' })}><Plus size={17} /> Nuevo producto</button>
        </div>
      </div>
      <Error msg={error} />
      {productos.length === 0 && <div className="aviso">Todavía no hay productos. Crea los primeros con <b>Nuevo producto</b> o pega tu lista con <b>Importar lista</b>.</div>}
      <div className="tarjeta scroll-x" style={{ padding: 0 }}>
        <table>
          <thead><tr><th>Producto</th><th>Categoría</th><th className="num">Precio</th><th className="num">Inicial</th><th className="num">Quedan</th><th className="num">Vendidos</th><th></th></tr></thead>
          <tbody>
            {productos.map(p => (
              <tr key={p.id} style={{ opacity: p.activo ? 1 : .4 }}>
                <td><b>{p.nombre}</b>{!p.activo && ' (desactivado)'}
                  {p.activo && p.stock_inicial > 0 && p.stock <= Math.max(3, p.stock_inicial / 10) &&
                    <span className="pill p-rojo" style={{ marginLeft: 8 }}>POR AGOTARSE</span>}
                </td>
                <td>{p.categoria}</td>
                <td className="num">{RD(p.precio)}</td>
                <td className="num">{p.stock_inicial}</td>
                <td className="num"><b style={{ color: p.stock <= 0 ? 'var(--rojo)' : 'inherit' }}>{p.stock}</b></td>
                <td className="num">{p.stock_inicial - p.stock}</td>
                <td>
                  <div className="fila" style={{ justifyContent: 'flex-end' }}>
                    <button className="btn gris chico" onClick={() => setModal({ tipo: 'stock', producto: p })}><PackagePlus size={14} /> Stock</button>
                    <button className="btn gris chico" onClick={() => setModal({ tipo: 'editar', producto: p })}><Pencil size={14} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal?.tipo === 'nuevo' && <ModalProducto cerrar={() => { setModal(null); cargar() }} />}
      {modal?.tipo === 'editar' && <ModalProducto producto={modal.producto} cerrar={() => { setModal(null); cargar() }} />}
      {modal?.tipo === 'stock' && <ModalStock producto={modal.producto} cerrar={() => { setModal(null); cargar() }} />}
      {modal?.tipo === 'csv' && <ModalCSV cerrar={() => { setModal(null); cargar() }} />}
    </div>
  )
}

function ModalProducto({ producto, cerrar }) {
  const p = producto
  const [nombre, setNombre] = useState(p?.nombre || '')
  const [categoria, setCategoria] = useState(p?.categoria || 'Cervezas')
  const [precio, setPrecio] = useState(p ? (p.precio / 100).toFixed(2) : '')
  const [stock, setStock] = useState('')
  const [activo, setActivo] = useState(p ? !!p.activo : true)
  const [error, setError] = useState('')
  const guardar = async () => {
    setError('')
    try {
      if (p) await api(`/productos/${p.id}`, 'PUT', { nombre, categoria, precio: aCentavos(precio), activo: activo ? 1 : 0 })
      else await api('/productos', 'POST', { nombre, categoria, precio: aCentavos(precio), stock: parseInt(stock) || 0 })
      cerrar()
    } catch (e) { setError(e.message) }
  }
  return (
    <Modal titulo={p ? 'Editar producto' : 'Nuevo producto'} cerrar={cerrar}>
      <div className="campo"><label>Nombre</label><input value={nombre} onChange={e => setNombre(e.target.value)} /></div>
      <div className="campo"><label>Categoría</label>
        <select value={categoria} onChange={e => setCategoria(e.target.value)}>
          {CATEGORIAS.map(c => <option key={c}>{c}</option>)}
        </select></div>
      <div className="campo"><label>Precio (RD$)</label>
        <input type="number" step="0.01" min="0" value={precio} onChange={e => setPrecio(e.target.value)} /></div>
      {!p && <div className="campo"><label>Existencias iniciales</label>
        <input type="number" min="0" value={stock} onChange={e => setStock(e.target.value)} /></div>}
      {p && <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--texto)', marginBottom: 12 }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={activo} onChange={e => setActivo(e.target.checked)} />
        Disponible para la venta
      </label>}
      <Error msg={error} />
      <button className="btn verde grande" style={{ width: '100%' }} onClick={guardar}>Guardar</button>
    </Modal>
  )
}

function ModalStock({ producto, cerrar }) {
  const [delta, setDelta] = useState('')
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')
  const guardar = async () => {
    try { await api(`/productos/${producto.id}/ajustar-stock`, 'POST', { delta: parseInt(delta), motivo }); cerrar() }
    catch (e) { setError(e.message) }
  }
  return (
    <Modal titulo={`Ajustar existencias — ${producto.nombre}`} cerrar={cerrar}>
      <p style={{ color: 'var(--texto2)', marginBottom: 12 }}>Quedan <b style={{ color: 'var(--texto)' }}>{producto.stock}</b>. Usa un número positivo si llegó mercancía, negativo si hay que descontar (rotura, pérdida).</p>
      <div className="campo"><label>Cantidad (+/−)</label>
        <input type="number" value={delta} onChange={e => setDelta(e.target.value)} /></div>
      <div className="campo"><label>Motivo</label>
        <input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Llegó pedido, botella rota..." /></div>
      <Error msg={error} />
      <button className="btn grande" style={{ width: '100%' }} onClick={guardar}>Ajustar</button>
    </Modal>
  )
}

function ModalCSV({ cerrar }) {
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const importar = async () => {
    setError('')
    try {
      const lista = texto.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
        const partes = l.split(/[,;\t]/).map(s => s.trim())
        if (partes.length < 2) throw new Error(`Línea no válida: "${l}". Usa: nombre, precio, cantidad, categoría`)
        return { nombre: partes[0], precio: aCentavos(partes[1]), stock: parseInt(partes[2]) || 0, categoria: partes[3] || 'Otros' }
      })
      if (!lista.length) throw new Error('Pega al menos una línea.')
      await api('/productos', 'POST', { lista })
      cerrar()
    } catch (e) { setError(e.message) }
  }
  return (
    <Modal titulo="Importar lista de productos" cerrar={cerrar}>
      <p style={{ color: 'var(--texto2)', fontSize: 13.5, marginBottom: 10 }}>
        Una línea por producto: <b>nombre, precio, cantidad, categoría</b>. Ejemplo:<br />
        <code>Presidente fría, 250, 200, Cervezas</code><br />
        <code>Brugal Extra Viejo, 1500, 24, Ron</code>
      </p>
      <textarea rows="8" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Presidente fría, 250, 200, Cervezas" />
      <Error msg={error} />
      <button className="btn verde grande" style={{ width: '100%', marginTop: 10 }} onClick={importar}>Importar</button>
    </Modal>
  )
}
