import type { ReactNode } from 'react'
import { Button, Drawer } from 'antd'
import { useMenuColapsable } from '../../../hooks/useMediaQuery'

/**
 * Panel lateral de los formularios del EOS: se abre a la derecha sin tapar la
 * lista, y Guardar y Cancelar quedan fijos abajo aunque el formulario sea
 * largo. Es la única forma de editar en el EOS, para no mezclar dos estilos.
 */
export function PanelEos({ abierto, titulo, onCerrar, onGuardar, guardando, textoGuardar = 'Guardar', children }: {
  abierto: boolean
  titulo: ReactNode
  onCerrar: () => void
  onGuardar: () => void
  guardando?: boolean
  textoGuardar?: ReactNode
  children: ReactNode
}) {
  const esMovil = useMenuColapsable()
  return (
    <Drawer
      open={abierto}
      title={titulo}
      placement="right"
      size={esMovil ? '100%' : 480}
      onClose={onCerrar}
      destroyOnHidden
      footer={(
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button onClick={onCerrar} disabled={guardando}>Cancelar</Button>
          <Button type="primary" onClick={onGuardar} loading={guardando}>{textoGuardar}</Button>
        </div>
      )}
    >
      {children}
    </Drawer>
  )
}
