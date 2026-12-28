import { useState, type DragEvent, type HTMLAttributes } from 'react'
import { HolderOutlined } from '@ant-design/icons'
import { colors } from '../../../styles/theme'

/**
 * Ordenar filas de una tabla arrastrándolas por su asa (los seis puntos a la
 * izquierda). Solo el asa arranca el arrastre, para que se pueda seguir
 * seleccionando texto en la fila. `onSoltar(id, destino)` recibe la fila
 * movida y la fila sobre la que se soltó.
 */
export function useArrastre(onSoltar: (id: string, destino: string) => void, habilitado = true) {
  const [agarrado, setAgarrado] = useState<string | null>(null)
  const [moviendo, setMoviendo] = useState<string | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)

  const terminar = () => { setAgarrado(null); setMoviendo(null); setSobre(null) }

  const asa = (id: string) => habilitado ? (
    <span
      role="button"
      aria-label="Arrastrar para ordenar"
      title="Arrastra para cambiar el orden"
      onMouseDown={() => setAgarrado(id)}
      onMouseUp={() => setAgarrado(null)}
      style={{ cursor: 'grab', color: colors.muted2, display: 'inline-flex', padding: 4 }}
    >
      <HolderOutlined />
    </span>
  ) : null

  const propsFila = (id: string): HTMLAttributes<HTMLElement> & { draggable?: boolean } => {
    if (!habilitado) return {}
    return {
      draggable: agarrado === id,
      onDragStart: (e: DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); setMoviendo(id) },
      onDragOver: (e: DragEvent) => { if (moviendo && moviendo !== id) { e.preventDefault(); setSobre(id) } },
      onDragLeave: () => setSobre(s => (s === id ? null : s)),
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        const quien = moviendo
        terminar()
        if (quien && quien !== id) onSoltar(quien, id)
      },
      onDragEnd: terminar,
      style: {
        ...(sobre === id ? { outline: `2px solid ${colors.action}`, outlineOffset: -2 } : {}),
        ...(moviendo === id ? { opacity: 0.5 } : {}),
      },
    }
  }

  return { asa, propsFila }
}
