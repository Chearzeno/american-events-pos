import { useEffect, useState } from 'react'
import { api, RD, horaLocal } from '../api'
import { Download, FileDown, FileText } from 'lucide-react'

export default function Resumen({ config }) {
  const [r, setR] = useState(null)
  const [actividad, setActividad] = useState([])

  const cargar = async () => {
    try {
      const [res, act] = await Promise.all([api('/resumen'), api('/actividad')])
      setR(res); setActividad(act)
    } catch {}
  }
  useEffect(() => { cargar(); const t = setInterval(cargar, 6000); return () => clearInterval(t) }, [])

  if (!r) return <p style={{ color: 'var(--texto2)' }}>Cargando…</p>
  const maxProd = Math.max(...r.top_productos.map(p => p.total), 1)
  const maxMesa = Math.max(...r.top_mesas.map(m => m.total), 1)
  const maxHora = Math.max(...r.por_hora.map(h => h.total), 1)

  const descargarCSV = () => {
    const filas = [['Producto', 'Cantidad', 'Total RD$']]
    r.top_productos.forEach(p => filas.push([p.nombre, p.cantidad, (p.total / 100).toFixed(2)]))
    const csv = filas.map(f => f.join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }))
    a.download = 'ventas-evento.csv'; a.click()
  }

  return (
    <div>
      <div className="fila" style={{ justifyContent: 'space-between', marginBottom: 14 }}>
        <div className="titulo" style={{ marginBottom: 0 }}>Resumen del evento</div>
        <div className="fila">
          <a className="btn" href="/api/reporte.pdf" target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}><FileText size={16} /> Informe PDF</a>
          <button className="btn gris" onClick={descargarCSV}><FileDown size={16} /> Ventas en CSV</button>
          <a className="btn gris" href="/api/respaldo" style={{ textDecoration: 'none' }}><Download size={16} /> Respaldo de datos</a>
        </div>
      </div>

      {r.agotandose.length > 0 && (
        <div className="aviso">⚠ Por agotarse: {r.agotandose.map(p => `${p.nombre} (${p.stock})`).join(', ')}</div>
      )}

      <div className="kpis">
        <div className="kpi azul"><div className="l">Total vendido</div><div className="v">{RD(r.total_vendido)}</div></div>
        <div className="kpi verde"><div className="l">Total cobrado</div><div className="v">{RD(r.total_cobrado)}</div></div>
        <div className="kpi verde"><div className="l">Efectivo</div><div className="v">{RD(r.efectivo)}</div></div>
        <div className="kpi azul"><div className="l">Transferencias</div><div className="v">{RD(r.transf_verificadas)}</div></div>
        <div className="kpi ambar"><div className="l">Por verificar</div><div className="v">{RD(r.transf_pendientes)}</div></div>
        <div className="kpi ambar"><div className="l">Pendiente de cobro</div><div className="v">{RD(r.saldo_pendiente)}</div></div>
        <div className="kpi"><div className="l">Mesas ocupadas</div><div className="v">{r.mesas_ocupadas} / {r.mesas_total}</div></div>
        <div className="kpi"><div className="l">Productos vendidos</div><div className="v">{r.productos_vendidos}</div></div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14 }}>
        <div className="tarjeta">
          <div className="titulo">Lo más vendido</div>
          {r.top_productos.length === 0 && <p style={{ color: 'var(--texto2)' }}>Sin ventas todavía.</p>}
          {r.top_productos.map(p => (
            <div key={p.nombre} className="barra-h">
              <span className="etq">{p.nombre}</span>
              <div className="track"><div className="relleno" style={{ width: (p.total / maxProd * 100) + '%' }} /></div>
              <span className="val">{RD(p.total)}</span>
            </div>
          ))}
        </div>
        <div className="tarjeta">
          <div className="titulo">Mesas que más consumen</div>
          {r.top_mesas.length === 0 && <p style={{ color: 'var(--texto2)' }}>Sin consumo todavía.</p>}
          {r.top_mesas.map((m, i) => (
            <div key={i} className="barra-h">
              <span className="etq">{m.nombre}</span>
              <div className="track"><div className="relleno" style={{ width: (m.total / maxMesa * 100) + '%' }} /></div>
              <span className="val">{RD(m.total)}</span>
            </div>
          ))}
        </div>
        <div className="tarjeta">
          <div className="titulo">Ventas por hora</div>
          {r.por_hora.length === 0 && <p style={{ color: 'var(--texto2)' }}>Sin ventas todavía.</p>}
          {r.por_hora.map(h => {
            // la hora viene en UTC; la convertimos a hora local
            const local = new Date(); local.setUTCHours(parseInt(h.hora), 0, 0, 0)
            const etiqueta = local.toLocaleTimeString('es-DO', { hour: 'numeric', hour12: true })
            return (
              <div key={h.hora} className="barra-h">
                <span className="etq">{etiqueta}</span>
                <div className="track"><div className="relleno" style={{ width: (h.total / maxHora * 100) + '%' }} /></div>
                <span className="val">{RD(h.total)}</span>
              </div>
            )
          })}
        </div>
        <div className="tarjeta">
          <div className="titulo">Por categoría</div>
          {r.por_categoria.map(c => (
            <div key={c.categoria} className="barra-h">
              <span className="etq">{c.categoria}</span>
              <div className="track"><div className="relleno" style={{ width: (c.total / Math.max(...r.por_categoria.map(x => x.total), 1) * 100) + '%' }} /></div>
              <span className="val">{RD(c.total)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="tarjeta" style={{ marginTop: 14 }}>
        <div className="titulo">Actividad reciente</div>
        <div className="feed">
          {actividad.map(a => (
            <div key={a.id} className="ev">
              <span className="hora">{horaLocal(a.creado_en)}</span>
              <span><b>{a.accion}</b>{a.detalle ? ` — ${a.detalle}` : ''}{a.usuario ? ` (${a.usuario})` : ''}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
