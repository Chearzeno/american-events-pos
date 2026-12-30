import { useEffect, useState } from 'react'
import { api, RD, horaLocal } from '../api'
import { FileText, FileDown, RefreshCw } from 'lucide-react'

const INFORMES = [
  { id: 'consumo_por_mesa', nombre: 'Consumo por mesa' },
  { id: 'detalle_mesa_producto', nombre: 'Detalle mesa y producto' },
  { id: 'pagos', nombre: 'Pagos' },
  { id: 'anulaciones', nombre: 'Anulaciones' },
  { id: 'por_usuario', nombre: 'Por responsable' },
  { id: 'por_hora', nombre: 'Por hora' },
  { id: 'por_categoria', nombre: 'Por categoría' },
]

export default function Informes() {
  const [datos, setDatos] = useState(null)
  const [sel, setSel] = useState('consumo_por_mesa')

  const cargar = async () => { try { setDatos(await api('/informes')) } catch {} }
  useEffect(() => { cargar() }, [])

  if (!datos) return <p style={{ color: 'var(--texto2)' }}>Cargando…</p>

  const { columnas, filas } = construirTabla(sel, datos)

  const descargarCSV = () => {
    const todas = [columnas.map(c => c.titulo), ...filas.map(f => columnas.map(c => limpiarCSV(f[c.campo])))]
    const csv = '\ufeff' + todas.map(r => r.join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `informe-${sel.replace(/_/g, '-')}.csv`
    a.click()
  }

  return (
    <div>
      <div className="fila" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="titulo" style={{ marginBottom: 0 }}>Informes</div>
        <div className="fila">
          <a className="btn" href="/api/reporte.pdf" target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
            <FileText size={16} /> Informe completo PDF</a>
          <button className="btn gris" onClick={descargarCSV}><FileDown size={16} /> CSV</button>
          <button className="btn gris" onClick={cargar} title="Actualizar"><RefreshCw size={16} /></button>
        </div>
      </div>

      <div className="pos-cats" style={{ marginBottom: 12 }}>
        {INFORMES.map(i => (
          <button key={i.id} className={sel === i.id ? 'activo' : ''} onClick={() => setSel(i.id)}>{i.nombre}</button>
        ))}
      </div>

      <div className="tarjeta scroll-x" style={{ padding: 0 }}>
        <table>
          <thead><tr>{columnas.map(c => <th key={c.campo} className={c.num ? 'num' : ''}>{c.titulo}</th>)}</tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan={columnas.length} style={{ color: 'var(--texto2)' }}>Sin datos todavía.</td></tr>}
            {filas.map((f, i) => (
              <tr key={i}>{columnas.map(c => <td key={c.campo} className={c.num ? 'num' : ''}>{f[c.campo]}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function limpiarCSV(v) {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

function construirTabla(sel, d) {
  switch (sel) {
    case 'consumo_por_mesa': return {
      columnas: [
        { campo: 'mesa', titulo: 'Mesa' }, { campo: 'cuentas', titulo: 'Cuentas', num: true },
        { campo: 'productos', titulo: 'Productos', num: true }, { campo: 'consumido', titulo: 'Consumido', num: true },
        { campo: 'pagado', titulo: 'Pagado', num: true }, { campo: 'pendiente', titulo: 'Pendiente', num: true },
      ],
      filas: d.consumo_por_mesa.map(m => ({ ...m, consumido: RD(m.consumido), pagado: RD(m.pagado), pendiente: RD(m.pendiente) })),
    }
    case 'detalle_mesa_producto': return {
      columnas: [
        { campo: 'mesa', titulo: 'Mesa' }, { campo: 'producto', titulo: 'Producto' },
        { campo: 'cantidad', titulo: 'Cantidad', num: true }, { campo: 'total', titulo: 'Total', num: true },
      ],
      filas: d.detalle_mesa_producto.map(r => ({ ...r, total: RD(r.total) })),
    }
    case 'pagos': return {
      columnas: [
        { campo: 'hora', titulo: 'Hora' }, { campo: 'mesa', titulo: 'Mesa' }, { campo: 'detalle', titulo: 'Método' },
        { campo: 'estado', titulo: 'Estado' }, { campo: 'usuario', titulo: 'Registró' }, { campo: 'monto', titulo: 'Monto', num: true },
      ],
      filas: d.pagos.map(p => ({
        hora: horaLocal(p.creado_en), mesa: p.mesa || '—',
        detalle: p.metodo === 'efectivo' ? 'Efectivo' : `Transf. ${p.banco || ''} ${p.referencia || ''}`.trim(),
        estado: p.anulado ? 'ANULADO' : (p.estado_transf ? p.estado_transf.toUpperCase() : 'OK'),
        usuario: p.usuario || '—', monto: RD(p.monto),
      })),
    }
    case 'anulaciones': return {
      columnas: [
        { campo: 'hora', titulo: 'Hora' }, { campo: 'mesa', titulo: 'Mesa' }, { campo: 'producto', titulo: 'Producto' },
        { campo: 'motivo', titulo: 'Motivo' }, { campo: 'usuario', titulo: 'Anuló' }, { campo: 'total', titulo: 'Valor', num: true },
      ],
      filas: d.anulaciones.map(a => ({
        hora: horaLocal(a.creado_en), mesa: a.mesa, producto: `${a.cantidad}x ${a.producto}`,
        motivo: a.motivo || '', usuario: a.usuario || '—', total: RD(a.total),
      })),
    }
    case 'por_usuario': return {
      columnas: [
        { campo: 'usuario', titulo: 'Responsable' }, { campo: 'productos', titulo: 'Productos', num: true },
        { campo: 'total', titulo: 'Total vendido', num: true },
      ],
      filas: d.por_usuario.map(u => ({ ...u, total: RD(u.total) })),
    }
    case 'por_hora': return {
      columnas: [
        { campo: 'hora', titulo: 'Hora' }, { campo: 'productos', titulo: 'Productos', num: true },
        { campo: 'total', titulo: 'Total', num: true },
      ],
      filas: d.por_hora.map(h => {
        const local = new Date(); local.setUTCHours(parseInt(h.hora), 0, 0, 0)
        return { hora: local.toLocaleTimeString('es-DO', { hour: 'numeric', hour12: true }), productos: h.productos, total: RD(h.total) }
      }),
    }
    case 'por_categoria': return {
      columnas: [
        { campo: 'categoria', titulo: 'Categoría' }, { campo: 'cantidad', titulo: 'Cantidad', num: true },
        { campo: 'total', titulo: 'Total', num: true },
      ],
      filas: d.por_categoria.map(c => ({ ...c, total: RD(c.total) })),
    }
    default: return { columnas: [], filas: [] }
  }
}
