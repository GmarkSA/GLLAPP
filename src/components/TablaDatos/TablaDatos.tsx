/**
 * TablaDatos — tabla compartida para tableros y reportes.
 *
 * - Ordena al tocar el título (otra vez invierte el orden).
 * - Cada columna cambia de ancho arrastrando su borde; doble clic en el borde la
 *   ajusta a su contenido. «Ajustar todas las columnas» hace lo mismo con todas.
 * - «Columnas» muestra u oculta columnas.
 * Las preferencias las guarda quien la usa (por usuario), vía `onPrefs`.
 */
import { useMemo, useRef } from 'react'
import { Button, Checkbox, Dropdown, Empty } from 'antd'
import { colors } from '../../styles/theme'

export interface ColumnaDatos<T> {
  key: string
  titulo: string
  ancho: number
  alinear?: 'left' | 'right'
  /** Texto de la celda: se usa para mostrar, ajustar el ancho y ordenar texto. */
  texto: (fila: T) => string
  /** Valor para ordenar, si no es el texto (números, fechas). */
  valor?: (fila: T) => number | string | null
  /** Muestra un punto rojo antes del texto cuando la celda pide atención. */
  alerta?: (fila: T) => boolean
  /** No se puede ocultar (por ejemplo, el nombre). */
  fija?: boolean
}

export interface PrefsTablaDatos { visibles: string[] | null; anchos: Record<string, number>; orden: [string, 1 | -1] }

interface Props<T> {
  columnas: ColumnaDatos<T>[]
  filas: T[]
  claveFila: (fila: T) => string
  prefs: PrefsTablaDatos
  onPrefs: (p: PrefsTablaDatos) => void
  vacio?: string
}

const ROJO = colors.danger
const ANCHO_MIN = 70

let lienzo: CanvasRenderingContext2D | null = null
function medir(texto: string, peso: 400 | 500): number {
  if (!lienzo) lienzo = document.createElement('canvas').getContext('2d')
  if (!lienzo) return texto.length * 8
  lienzo.font = `${peso} 14px Inter, -apple-system, sans-serif`
  return lienzo.measureText(texto).width
}

export default function TablaDatos<T>({ columnas, filas, claveFila, prefs, onPrefs, vacio }: Props<T>) {
  const visibles = columnas.filter(c => c.fija || !prefs.visibles || prefs.visibles.includes(c.key))
  const [kOrden, dir] = prefs.orden
  const arrastre = useRef<{ key: string; x0: number; w0: number } | null>(null)

  const ordenadas = useMemo(() => {
    const col = columnas.find(c => c.key === kOrden)
    if (!col) return filas
    const v = (f: T) => (col.valor ? col.valor(f) : col.texto(f))
    return [...filas].sort((a, b) => {
      const A = v(a), B = v(b)
      if (A == null && B == null) return 0
      if (A == null) return 1
      if (B == null) return -1
      return (typeof A === 'number' && typeof B === 'number' ? A - B : String(A).localeCompare(String(B), 'es')) * dir
    })
  }, [filas, columnas, kOrden, dir])

  const ancho = (c: ColumnaDatos<T>) => prefs.anchos[c.key] ?? c.ancho

  const ajustar = (cols: ColumnaDatos<T>[]) => {
    const anchos = { ...prefs.anchos }
    for (const c of cols) {
      let w = medir(c.titulo, 500) + 40
      for (const f of filas) w = Math.max(w, medir(c.texto(f), 400) + 30 + (c.alerta?.(f) ? 16 : 0))
      anchos[c.key] = Math.ceil(w)
    }
    onPrefs({ ...prefs, anchos })
  }

  const ordenarPor = (key: string, numerica: boolean) =>
    onPrefs({ ...prefs, orden: [key, kOrden === key ? (dir === 1 ? -1 : 1) : (numerica ? -1 : 1)] })

  const empezarArrastre = (e: React.PointerEvent, c: ColumnaDatos<T>) => {
    e.preventDefault()
    e.stopPropagation()
    arrastre.current = { key: c.key, x0: e.clientX, w0: ancho(c) }
    const mover = (ev: PointerEvent) => {
      const a = arrastre.current
      if (!a) return
      const w = Math.max(ANCHO_MIN, Math.round(a.w0 + ev.clientX - a.x0))
      const col = document.querySelector<HTMLTableColElement>(`col[data-col="${CSS.escape(a.key)}"]`)
      if (col) col.style.width = `${w}px`
    }
    const soltar = (ev: PointerEvent) => {
      const a = arrastre.current
      arrastre.current = null
      window.removeEventListener('pointermove', mover)
      window.removeEventListener('pointerup', soltar)
      if (a) onPrefs({ ...prefs, anchos: { ...prefs.anchos, [a.key]: Math.max(ANCHO_MIN, Math.round(a.w0 + ev.clientX - a.x0)) } })
    }
    window.addEventListener('pointermove', mover)
    window.addEventListener('pointerup', soltar)
  }

  const menuColumnas = (
    <div style={{ background: colors.surface, borderRadius: 12, boxShadow: '0 10px 30px rgba(0,0,0,.12)', padding: 8, minWidth: 220 }}>
      <div style={{ fontSize: 13, color: colors.muted, padding: '4px 8px' }}>Mostrar columnas</div>
      {columnas.map(c => (
        <div key={c.key} style={{ padding: '6px 8px' }}>
          <Checkbox
            checked={visibles.includes(c)}
            disabled={c.fija}
            onChange={e => {
              const actuales = new Set(visibles.map(x => x.key))
              if (e.target.checked) actuales.add(c.key); else actuales.delete(c.key)
              onPrefs({ ...prefs, visibles: columnas.map(x => x.key).filter(k => actuales.has(k)) })
            }}
          >{c.titulo}</Checkbox>
        </div>
      ))}
    </div>
  )

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <Button onClick={() => ajustar(visibles)}>Ajustar todas las columnas</Button>
        <Dropdown trigger={['click']} popupRender={() => menuColumnas}>
          <Button>Columnas</Button>
        </Dropdown>
        <span style={{ fontSize: 13, color: colors.muted }}>
          Toca un título para ordenar. Arrastra el borde para cambiar el ancho; doble clic en el borde lo ajusta.
        </span>
      </div>
      {ordenadas.length === 0 ? (
        <Empty description={vacio ?? 'Sin datos'} style={{ padding: 24 }} />
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 14, width: 'max-content', minWidth: '100%' }}>
            <colgroup>
              {visibles.map(c => <col key={c.key} data-col={c.key} style={{ width: ancho(c) }} />)}
            </colgroup>
            <thead>
              <tr>
                {visibles.map(c => {
                  const numerica = !!c.valor || c.alinear === 'right'
                  const activa = c.key === kOrden
                  return (
                    <th
                      key={c.key}
                      tabIndex={0}
                      aria-sort={activa ? (dir === 1 ? 'ascending' : 'descending') : 'none'}
                      onClick={() => ordenarPor(c.key, numerica)}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ordenarPor(c.key, numerica) } }}
                      style={{
                        position: 'relative', textAlign: c.alinear ?? 'left', fontWeight: 500, color: colors.muted,
                        padding: '10px 12px', borderBottom: `1px solid ${colors.border}`, whiteSpace: 'nowrap',
                        overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer', userSelect: 'none', background: colors.surface,
                      }}
                    >
                      {c.titulo}
                      {activa && <span style={{ color: colors.ink, fontSize: 12, marginLeft: 4 }}>{dir === 1 ? '▲' : '▼'}</span>}
                      <span
                        role="separator"
                        aria-label={`Ancho de ${c.titulo}`}
                        title="Arrastra para cambiar el ancho; doble clic para ajustar"
                        onPointerDown={e => empezarArrastre(e, c)}
                        onClick={e => e.stopPropagation()}
                        onDoubleClick={e => { e.stopPropagation(); ajustar([c]) }}
                        style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 9, cursor: 'col-resize', touchAction: 'none' }}
                      >
                        <span style={{ position: 'absolute', right: 4, top: '25%', bottom: '25%', borderRight: `1px solid ${colors.border}` }} />
                      </span>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {ordenadas.map(f => (
                <tr key={claveFila(f)}>
                  {visibles.map(c => (
                    <td
                      key={c.key}
                      style={{
                        textAlign: c.alinear ?? 'left', padding: '11px 12px', borderBottom: `1px solid ${colors.border}`,
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: colors.ink,
                        fontVariantNumeric: c.alinear === 'right' ? 'tabular-nums' : undefined,
                      }}
                    >
                      {c.alerta?.(f) && (
                        <span title="Pide atención" style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: ROJO, marginRight: 8, verticalAlign: 1 }} />
                      )}
                      {c.texto(f)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
