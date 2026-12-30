import { X } from 'lucide-react'

export function Modal({ titulo, cerrar, children }) {
  return (
    <div className="modal-fondo" onClick={e => e.target === e.currentTarget && cerrar()}>
      <div className="modal">
        <div className="fila" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <h3 style={{ marginBottom: 0 }}>{titulo}</h3>
          <button className="btn gris chico" onClick={cerrar}><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Error({ msg }) {
  if (!msg) return null
  return <div className="error-msg">{msg}</div>
}
