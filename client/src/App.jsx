import { useEffect, useState } from 'react'
import { LayoutGrid, ShoppingCart, Wallet, Package, BarChart3, FileText, Settings } from 'lucide-react'
import { api } from './api'
import Mapa from './vistas/Mapa.jsx'
import POS from './vistas/POS.jsx'
import Caja from './vistas/Caja.jsx'
import Productos from './vistas/Productos.jsx'
import Resumen from './vistas/Resumen.jsx'
import Informes from './vistas/Informes.jsx'
import Config from './vistas/Config.jsx'

const VISTAS = [
  { id: 'mesas', nombre: 'Mesas', icono: LayoutGrid },
  { id: 'pos', nombre: 'Vender', icono: ShoppingCart },
  { id: 'caja', nombre: 'Caja', icono: Wallet },
  { id: 'productos', nombre: 'Productos', icono: Package },
  { id: 'resumen', nombre: 'Resumen', icono: BarChart3 },
  { id: 'informes', nombre: 'Informes', icono: FileText },
  { id: 'config', nombre: 'Ajustes', icono: Settings },
]

export default function App() {
  const [vista, setVista] = useState(() => {
    const h = window.location.hash.replace('#', '')
    return VISTAS.some(v => v.id === h) ? h : 'mesas'
  })
  useEffect(() => { if (window.location.hash !== '#' + vista) window.location.hash = vista }, [vista])
  useEffect(() => {
    const alCambiar = () => {
      const h = window.location.hash.replace('#', '')
      if (VISTAS.some(v => v.id === h)) setVista(h)
    }
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])
  const [config, setConfig] = useState({})
  const [hora, setHora] = useState(new Date())
  const [conectado, setConectado] = useState(true)
  const [cajaAbierta, setCajaAbierta] = useState(false)
  const [necesitaClave, setNecesitaClave] = useState(false)
  // Mesa preseleccionada al pasar del mapa al POS
  const [mesaParaVender, setMesaParaVender] = useState(null)

  const cargarEstado = async () => {
    try {
      const [cfg, caja] = await Promise.all([api('/config'), api('/caja')])
      setConfig(cfg)
      setCajaAbierta(!!caja.caja)
      setConectado(true)
      setNecesitaClave(false)
    } catch (e) {
      if (e.status === 401) { setNecesitaClave(true); setConectado(true) }
      else setConectado(false)
    }
  }

  useEffect(() => {
    cargarEstado()
    const t1 = setInterval(() => setHora(new Date()), 1000)
    const t2 = setInterval(cargarEstado, 8000)
    return () => { clearInterval(t1); clearInterval(t2) }
  }, [])

  const irAVender = (mesa) => { setMesaParaVender(mesa); setVista('pos') }

  if (necesitaClave) return <PantallaClave listo={cargarEstado} />

  return (
    <div className="app">
      <div className="barra">
        <div>
          <h1>{config.evento_nombre || 'American Events'}</h1>
          <div className="sub">
            {new Date().toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            {config.organizador ? ` · ${config.organizador}` : ''}
          </div>
        </div>
        <div className="derecha">
          <span>
            <span className="punto" style={{ background: cajaAbierta ? 'var(--verde)' : 'var(--ambar)' }} />
            {cajaAbierta ? 'EN OPERACIÓN' : 'CAJA CERRADA'}
          </span>
          <span>
            <span className="punto" style={{ background: conectado ? 'var(--verde)' : 'var(--rojo)' }} />
            {conectado ? 'Conectado' : 'Sin conexión'}
          </span>
          <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 15, color: 'var(--texto)' }}>
            {hora.toLocaleTimeString('es-DO', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true })}
          </span>
          <img src="/logos/security.png" alt="24/7 Security Arzeno" style={{ height: 40 }} />
        </div>
      </div>
      <div className="cuerpo">
        <div className="nav">
          {VISTAS.map(v => {
            const Ic = v.icono
            return (
              <button key={v.id} className={vista === v.id ? 'activo' : ''} onClick={() => setVista(v.id)}>
                <Ic size={21} /> <span>{v.nombre}</span>
              </button>
            )
          })}
        </div>
        <div className="contenido">
          {vista === 'mesas' && <Mapa config={config} irAVender={irAVender} />}
          {vista === 'pos' && <POS config={config} mesaInicial={mesaParaVender} limpiarMesa={() => setMesaParaVender(null)} />}
          {vista === 'caja' && <Caja />}
          {vista === 'productos' && <Productos />}
          {vista === 'resumen' && <Resumen config={config} />}
          {vista === 'informes' && <Informes />}
          {vista === 'config' && <Config config={config} recargar={cargarEstado} />}
        </div>
      </div>
    </div>
  )
}

// Pantalla de clave de acceso (el sistema vive en internet; solo entra quien tenga la clave)
function PantallaClave({ listo }) {
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const entrar = async (e) => {
    e.preventDefault()
    setError('')
    try { await api('/entrar', 'POST', { clave }); await listo() }
    catch { setError('Clave incorrecta. Inténtalo de nuevo.') }
  }
  return (
    <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <form onSubmit={entrar} className="tarjeta" style={{ width: 380, textAlign: 'center' }}>
        <h1 style={{ fontSize: 24, marginBottom: 4 }}>AMERICAN EVENTS</h1>
        <p style={{ color: 'var(--texto2)', fontSize: 13.5, marginBottom: 18 }}>Escribe la clave de acceso del evento</p>
        <input type="password" autoFocus placeholder="Clave de acceso" value={clave}
          onChange={e => setClave(e.target.value)} style={{ textAlign: 'center', fontSize: 18, marginBottom: 12 }} />
        {error && <div className="error-msg">{error}</div>}
        <button className="btn verde grande" style={{ width: '100%' }} type="submit">Entrar</button>
        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--borde)' }}>
          <div style={{ fontSize: 11, color: 'var(--texto2)', letterSpacing: 2, marginBottom: 10 }}>ANFITRIONES</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <b style={{ fontSize: 14 }}>AMERICAN EVENTS</b>
            <span style={{ color: 'var(--texto2)' }}>·</span>
            <img src="/logos/security.png" alt="" style={{ height: 34 }} />
            <b style={{ fontSize: 14 }}>24/7 SECURITY ARZENO</b>
          </div>
        </div>
      </form>
    </div>
  )
}
