/**
 * Tarjeta del dashboard con su control arriba a la izquierda: tamaño (chico,
 * medio, grande), expandir, mover y ocultar. También se arrastra desde ese botón.
 */
import { Dropdown, type MenuProps } from 'antd'
import { C } from './colores'
import type { Tamano } from './preferencias'
import { colors } from '../../../styles/theme'

const PUNTOS = (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
    {[3, 7, 11].flatMap(y => [4, 10].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" />))}
  </svg>
)

interface Props {
  id: string
  titulo: string
  sub?: string
  tamano: Tamano
  onTamano: (t: Tamano) => void
  onExpandir?: () => void
  onMover: (dir: -1 | 1) => void
  onOcultar: () => void
  onArrastre: (id: string, sobre: string | null, despues: boolean) => void
  arrastrando: string | null
  setArrastrando: (id: string | null) => void
  className?: string
  style?: React.CSSProperties
  children: React.ReactNode
}

export default function TarjetaPanel(p: Props) {
  const items: MenuProps['items'] = [
    {
      key: 'tam', type: 'group', label: 'Tamaño',
      children: ([['S', 'Chico'], ['M', 'Medio'], ['L', 'Grande']] as Array<[Tamano, string]>).map(([k, t]) => ({
        key: `tam-${k}`, label: p.tamano === k ? `${t} (actual)` : t,
      })),
    },
    { type: 'divider' },
    ...(p.onExpandir ? [{ key: 'expandir', label: 'Expandir' }] : []),
    { key: 'antes', label: 'Mover antes' },
    { key: 'despues', label: 'Mover después' },
    { type: 'divider' },
    { key: 'ocultar', label: 'Ocultar' },
  ]
  const onClick: MenuProps['onClick'] = ({ key }) => {
    if (key.startsWith('tam-')) p.onTamano(key.slice(4) as Tamano)
    else if (key === 'expandir') p.onExpandir?.()
    else if (key === 'antes') p.onMover(-1)
    else if (key === 'despues') p.onMover(1)
    else if (key === 'ocultar') p.onOcultar()
  }

  return (
    <article
      className={p.className}
      data-tamano={p.tamano}
      draggable={p.arrastrando === p.id}
      onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', p.id) } catch { /* algunos navegadores no lo permiten */ } }}
      onDragEnd={() => p.setArrastrando(null)}
      onDragOver={e => {
        if (!p.arrastrando || p.arrastrando === p.id) return
        e.preventDefault()
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
        p.onArrastre(p.arrastrando, p.id, (e.clientX - r.left) / r.width > 0.5)
      }}
      onDrop={e => e.preventDefault()}
      style={{
        background: colors.surface, border: `1px solid ${C.line}`, borderRadius: 12, padding: '14px 16px 12px',
        display: 'flex', flexDirection: 'column', minWidth: 0,
        opacity: p.arrastrando === p.id ? 0.45 : 1, ...p.style,
      }}
    >
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Dropdown menu={{ items, onClick }} trigger={['click']}>
          <button
            type="button"
            aria-label={`Opciones de ${p.titulo}`}
            title="Mover, tamaño, expandir u ocultar"
            onPointerDown={() => p.setArrastrando(p.id)}
            onPointerUp={() => { if (p.arrastrando === p.id) setTimeout(() => p.setArrastrando(null), 0) }}
            style={{ width: 30, height: 30, border: 0, background: 'none', borderRadius: 8, display: 'grid', placeItems: 'center', color: C.muted, cursor: 'grab', marginLeft: -6, flex: 'none' }}
          >{PUNTOS}</button>
        </Dropdown>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 500, flex: 1, color: C.ink }}>{p.titulo}</h3>
        {p.sub && <small style={{ color: C.muted, fontSize: 13, textAlign: 'right' }}>{p.sub}</small>}
      </header>
      {p.children}
    </article>
  )
}
