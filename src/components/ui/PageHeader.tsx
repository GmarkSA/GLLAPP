import type { ReactNode } from 'react'
import { Breadcrumb, Typography } from 'antd'
import { Link } from 'react-router-dom'
import { colors } from '../../styles/theme'

const { Title, Text } = Typography

export interface PasoRuta {
  titulo: ReactNode
  /** Ruta a la que lleva; el último paso normalmente no lleva. */
  a?: string
}

interface PageHeaderProps {
  /** Ícono de línea de Ant Design. Va gris y sin fondo. */
  icon?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  /** Botones a la derecha: uno principal como máximo. */
  actions?: ReactNode
  /** Ruta arriba del título, para detalles y formularios (Ventas / Facturas / F-0012). */
  ruta?: PasoRuta[]
  /** Algo junto al título, como el estado de un documento. */
  extra?: ReactNode
}

/**
 * El encabezado de toda pantalla: ícono gris, título, subtítulo y acciones.
 * Uno por pantalla; el título es el único de 20 px.
 */
export function PageHeader({ icon, title, subtitle, actions, ruta, extra }: PageHeaderProps) {
  return (
    <header style={{ marginBottom: 20 }}>
      {ruta && ruta.length > 0 && (
        <Breadcrumb
          style={{ marginBottom: 6, fontSize: 13 }}
          items={ruta.map(p => ({ title: p.a ? <Link to={p.a}>{p.titulo}</Link> : p.titulo }))}
        />
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: '1 1 auto', minWidth: 0 }}>
          {icon && <span aria-hidden="true" style={{ fontSize: 20, color: colors.muted, display: 'inline-flex', flexShrink: 0 }}>{icon}</span>}
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <Title level={4} style={{ margin: 0, color: colors.ink, fontSize: 20, fontWeight: 600 }}>{title}</Title>
              {extra}
            </div>
            {subtitle && <Text style={{ color: colors.muted }}>{subtitle}</Text>}
          </div>
        </div>
        {actions && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, flexShrink: 0 }}>{actions}</div>}
      </div>
    </header>
  )
}

export default PageHeader
