import type { ReactNode } from 'react'
import { Button, Input, Tag } from 'antd'
import { FilterOutlined, SearchOutlined } from '@ant-design/icons'
import { colors } from '../../styles/theme'

export interface FiltroActivo {
  clave: string
  etiqueta: ReactNode
  onQuitar: () => void
}

interface BarraFiltrosProps {
  /** Buscador a la izquierda. */
  busqueda?: { valor: string; onCambio: (v: string) => void; placeholder?: string }
  /** Filtros rápidos junto al buscador (Select, DatePicker…). */
  children?: ReactNode
  /** Abre el cajón de filtros avanzados. */
  onFiltros?: () => void
  /** Filtros aplicados, como etiquetas que se pueden quitar. */
  activos?: FiltroActivo[]
  /** Acciones a la derecha (exportar, columnas…). */
  acciones?: ReactNode
}

/** La barra sobre toda lista: buscar, filtrar y ver qué filtros están puestos. */
export function BarraFiltros({ busqueda, children, onFiltros, activos, acciones }: BarraFiltrosProps) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        {busqueda && (
          <Input
            allowClear
            prefix={<SearchOutlined style={{ color: colors.muted }} />}
            placeholder={busqueda.placeholder ?? 'Buscar'}
            value={busqueda.valor}
            onChange={e => busqueda.onCambio(e.target.value)}
            style={{ width: 280, maxWidth: '100%' }}
            aria-label={busqueda.placeholder ?? 'Buscar'}
          />
        )}
        {children}
        {onFiltros && (
          <Button icon={<FilterOutlined />} onClick={onFiltros}>
            Filtros{activos && activos.length > 0 ? ` (${activos.length})` : ''}
          </Button>
        )}
        {acciones && <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>{acciones}</div>}
      </div>
      {activos && activos.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {activos.map(f => (
            <Tag
              key={f.clave}
              closable
              onClose={e => { e.preventDefault(); f.onQuitar() }}
              style={{ background: colors.neutralSoft, color: colors.ink, border: 'none', margin: 0 }}
            >
              {f.etiqueta}
            </Tag>
          ))}
        </div>
      )}
    </div>
  )
}
