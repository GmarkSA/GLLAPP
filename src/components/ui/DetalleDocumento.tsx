import type { ReactNode } from 'react'
import { Card } from 'antd'
import { colors } from '../../styles/theme'

export interface DatoDocumento {
  etiqueta: ReactNode
  valor: ReactNode
}

/** Datos de un documento en dos columnas: etiqueta gris arriba, valor negro abajo. */
export function DatosDocumento({ titulo, datos, columnas = 2 }: { titulo?: ReactNode; datos: DatoDocumento[]; columnas?: 2 | 3 | 4 }) {
  return (
    <Card size="small" style={{ marginBottom: 16 }} title={titulo} styles={{ body: { padding: 20 } }}>
      <dl style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${columnas >= 3 ? 180 : 240}px, 1fr))`, gap: '12px 24px', margin: 0 }}>
        {datos.map((d, i) => (
          <div key={i}>
            <dt style={{ color: colors.muted, fontSize: 12, marginBottom: 2 }}>{d.etiqueta}</dt>
            <dd style={{ color: colors.ink, margin: 0, wordBreak: 'break-word' }}>{d.valor ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

export interface FilaTotal {
  etiqueta: ReactNode
  valor: ReactNode
}

/** Totales de un documento: a la derecha, en un bloque gris claro, el total en negrita. */
export function BloqueTotales({ filas, total }: { filas: FilaTotal[]; total: FilaTotal }) {
  const fila = (f: FilaTotal, fuerte: boolean, i?: number) => (
    <div key={i ?? 'total'} style={{ display: 'flex', justifyContent: 'space-between', gap: 24, padding: '4px 0', fontWeight: fuerte ? 700 : 400, fontSize: fuerte ? 16 : 14, borderTop: fuerte ? `1px solid ${colors.borderStrong}` : undefined, marginTop: fuerte ? 6 : 0, paddingTop: fuerte ? 10 : 4 }}>
      <span style={{ color: fuerte ? colors.ink : colors.muted }}>{f.etiqueta}</span>
      <span style={{ color: colors.ink, fontVariantNumeric: 'tabular-nums' }}>{f.valor}</span>
    </div>
  )
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
      <div style={{ background: colors.neutralSoft, borderRadius: 12, padding: '12px 20px', minWidth: 280 }}>
        {filas.map((f, i) => fila(f, false, i))}
        {fila(total, true)}
      </div>
    </div>
  )
}
