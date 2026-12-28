import { useEffect, useRef } from 'react'
import { Button, message } from 'antd'

const SEGUNDOS = 6
let siguiente = 0

/**
 * Un aviso con «Deshacer» unos segundos, en lugar de preguntar antes. Lo hecho
 * ya está hecho; si la persona se arrepiente, `alDeshacer` lo revierte.
 */
export function avisoConDeshacer(texto: string, alDeshacer: () => void | Promise<void>) {
  const key = `eos-deshacer-${++siguiente}`
  void message.open({
    key,
    type: 'success',
    duration: SEGUNDOS,
    content: (
      <span>
        {texto}
        <Button
          type="link"
          size="small"
          onClick={() => { message.destroy(key); void alDeshacer() }}
          style={{ paddingInline: 6 }}
        >
          Deshacer
        </Button>
      </span>
    ),
  })
}

/**
 * Borrar con «Deshacer»: la fila se quita de la vista al momento y el borrado
 * de verdad se manda cuando pasan unos segundos sin deshacer. Si la persona
 * sale de la pantalla antes, lo pendiente se manda en ese momento.
 */
export function useBorradoConDeshacer() {
  const pendientes = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; ejecutar: () => Promise<unknown> }>())

  useEffect(() => {
    const mapa = pendientes.current
    const vaciar = () => {
      mapa.forEach(p => { clearTimeout(p.timer); void p.ejecutar() })
      mapa.clear()
    }
    window.addEventListener('beforeunload', vaciar)
    return () => { window.removeEventListener('beforeunload', vaciar); vaciar() }
  }, [])

  return (opciones: {
    id: string
    texto: string
    /** Quita la fila de la vista. */
    ocultar: () => void
    /** La vuelve a mostrar si se deshace. */
    restaurar: () => void
    /** El borrado en el servidor. */
    ejecutar: () => Promise<unknown>
    /** Si el borrado falla, la fila vuelve. */
    alFallar: (e: unknown) => void
  }) => {
    const { id, texto, ocultar, restaurar, ejecutar, alFallar } = opciones
    ocultar()
    const correr = () => ejecutar().catch(e => { restaurar(); alFallar(e) })
    const timer = setTimeout(() => { pendientes.current.delete(id); void correr() }, SEGUNDOS * 1000)
    pendientes.current.set(id, { timer, ejecutar: correr })
    avisoConDeshacer(texto, () => {
      const p = pendientes.current.get(id)
      if (!p) return
      clearTimeout(p.timer)
      pendientes.current.delete(id)
      restaurar()
    })
  }
}
