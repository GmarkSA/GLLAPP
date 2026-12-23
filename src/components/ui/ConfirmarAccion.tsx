import type { ReactNode } from 'react'
import { Modal } from 'antd'

interface OpcionesConfirmar {
  /** Pregunta corta: «¿Eliminar la factura F-0012?» */
  titulo: ReactNode
  /** Qué pasa si acepta: «No se puede deshacer.» */
  contenido?: ReactNode
  /** Verbo del botón: «Eliminar», «Anular», «Emitir». */
  textoAceptar: string
  /** Rojo para acciones que borran o anulan. */
  peligro?: boolean
}

/**
 * La confirmación de toda acción que borra, anula o no se puede deshacer.
 * Devuelve true si la persona acepta.
 */
export function confirmarAccion({ titulo, contenido, textoAceptar, peligro = false }: OpcionesConfirmar): Promise<boolean> {
  return new Promise(resolve => {
    Modal.confirm({
      title: titulo,
      content: contenido,
      okText: textoAceptar,
      cancelText: 'Cancelar',
      okButtonProps: peligro ? { danger: true } : undefined,
      autoFocusButton: 'cancel',
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    })
  })
}
