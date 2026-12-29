import { useState, type ReactNode } from 'react'
import { DatePicker, Popover, Select, Tooltip } from 'antd'
import dayjs from 'dayjs'
import type { EstadoRock, EstadoRockSemana, PersonaEos } from '../../../api/opsEos'
import { colors } from '../../../styles/theme'
import { EtiquetaPrioridad, OPCIONES_PRIORIDAD, Responsables, SelectorResponsables, fechaCorta } from './comunes'

/**
 * Celdas que se editan en la misma tabla, sin abrir el panel: fecha,
 * responsables y prioridad. Se ven como texto; con un clic se cambian.
 */

/** Botón sin borde que envuelve lo que se ve en la celda. */
function Toque({ etiqueta, onClick, children, pararClic = true }: {
  etiqueta: string
  onClick: () => void
  children: ReactNode
  /** No pasar el clic a la fila; un Popover sí necesita recibirlo. */
  pararClic?: boolean
}) {
  return (
    <button
      type="button"
      onClick={e => { if (pararClic) e.stopPropagation(); onClick() }}
      aria-label={etiqueta}
      title={etiqueta}
      style={{
        all: 'unset', cursor: 'pointer', borderRadius: 6, padding: '2px 4px', margin: '-2px -4px',
        display: 'inline-flex', alignItems: 'center', minHeight: 22,
      }}
      onMouseEnter={e => { e.currentTarget.style.background = colors.neutralSoft }}
      onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
    >
      {children}
    </button>
  )
}

export function CeldaFecha({ valor, obligatoria, vencida, onGuardar }: {
  valor: string | null
  /** Los issues y to-dos siempre llevan fecha: no se puede borrar. */
  obligatoria?: boolean
  vencida?: boolean
  onGuardar: (fecha: string | null) => void
}) {
  const [editando, setEditando] = useState(false)
  if (!editando) {
    return (
      <Toque etiqueta="Cambiar la fecha" onClick={() => setEditando(true)}>
        <span style={{ color: vencida ? colors.danger : undefined }}>{fechaCorta(valor)}</span>
      </Toque>
    )
  }
  return (
    <DatePicker
      size="small"
      autoFocus
      open
      format="DD/MM/YYYY"
      allowClear={!obligatoria}
      value={valor ? dayjs(valor) : null}
      onChange={d => {
        setEditando(false)
        const nueva = d ? d.format('YYYY-MM-DD') : null
        if (nueva !== valor && (nueva || !obligatoria)) onGuardar(nueva)
      }}
      onOpenChange={o => { if (!o) setEditando(false) }}
      style={{ width: 130 }}
    />
  )
}

export function CeldaResponsables({ ids, personas, soloSuperAdmin, onGuardar }: {
  ids: string[]
  personas: PersonaEos[]
  soloSuperAdmin?: boolean
  onGuardar: (ids: string[]) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [borrador, setBorrador] = useState<string[]>(ids)
  const cerrar = () => {
    setAbierto(false)
    const igual = borrador.length === ids.length && borrador.every(x => ids.includes(x))
    if (!igual) onGuardar(borrador)
  }
  return (
    <Popover
      trigger="click"
      open={abierto}
      onOpenChange={o => { if (o) { setBorrador(ids); setAbierto(true) } else cerrar() }}
      placement="bottomLeft"
      content={(
        <div style={{ width: 260 }} onClick={e => e.stopPropagation()}>
          <SelectorResponsables personas={personas} value={borrador} onChange={setBorrador} soloSuperAdmin={soloSuperAdmin} autoFocus />
        </div>
      )}
    >
      <span>
        <Toque etiqueta="Cambiar responsables" onClick={() => undefined} pararClic={false}>
          <Responsables ids={ids} personas={personas} />
        </Toque>
      </span>
    </Popover>
  )
}

export function CeldaPrioridad({ valor, onGuardar }: { valor: number; onGuardar: (p: 1 | 2 | 3) => void }) {
  const [editando, setEditando] = useState(false)
  if (!editando) {
    return (
      <Toque etiqueta="Cambiar la prioridad" onClick={() => setEditando(true)}>
        <EtiquetaPrioridad valor={valor} />
      </Toque>
    )
  }
  return (
    <Select
      size="small"
      autoFocus
      defaultOpen
      value={valor}
      options={OPCIONES_PRIORIDAD}
      onChange={v => { setEditando(false); if (v !== valor) onGuardar(v as 1 | 2 | 3) }}
      onBlur={() => setEditando(false)}
      style={{ width: 96 }}
      aria-label="Prioridad"
    />
  )
}

// ── Empresa ──────────────────────────────────────────────────────────────────

export type VistaEmpresa = 'todo' | 'empresa' | 'equipo'

export const filtraEmpresa = (vista: VistaEmpresa, empresa?: boolean) =>
  vista === 'todo' || (vista === 'empresa' ? !!empresa : !empresa)

export function FiltroEmpresa({ value, onChange }: { value: VistaEmpresa; onChange: (v: VistaEmpresa) => void }) {
  return (
    <Select<VistaEmpresa>
      value={value}
      onChange={onChange}
      style={{ width: 170 }}
      aria-label="Empresa o equipo"
      options={[
        { value: 'todo', label: 'Empresa y equipo' },
        { value: 'empresa', label: 'Solo de empresa' },
        { value: 'equipo', label: 'Solo del equipo' },
      ]}
    />
  )
}

// ── Historial semanal de un rock ─────────────────────────────────────────────

const COLOR_ESTADO: Record<EstadoRock, string> = {
  en_camino: colors.success,
  fuera_de_camino: colors.danger,
  hecha: colors.success,
  descartada: colors.muted2,
}
const TEXTO_ESTADO: Record<EstadoRock, string> = {
  en_camino: 'En camino', fuera_de_camino: 'Fuera de camino', hecha: 'Hecha', descartada: 'Descartada',
}

/** Los últimos `n` lunes, del más viejo al de esta semana. */
export function ultimasSemanas(hoy: string, n = 13): string[] {
  const d = dayjs(hoy)
  const lunes = d.subtract((d.day() + 6) % 7, 'day')
  return Array.from({ length: n }, (_, i) => lunes.subtract(7 * (n - 1 - i), 'day').format('YYYY-MM-DD'))
}

/**
 * Estado de cada semana: el anotado esa semana o, si no hubo cambio, el de la
 * anterior. Antes del primer registro no hay dato.
 */
export function estadoPorSemana(registros: EstadoRockSemana[], semanas: string[]): Array<EstadoRock | null> {
  const orden = [...registros].sort((a, b) => a.semana.localeCompare(b.semana))
  return semanas.map(s => {
    let actual: EstadoRock | null = null
    for (const r of orden) { if (r.semana <= s) actual = r.estado; else break }
    return actual
  })
}

export function HistorialRock({ registros, hoy }: { registros: EstadoRockSemana[]; hoy: string }) {
  const semanas = ultimasSemanas(hoy)
  const estados = estadoPorSemana(registros, semanas)
  if (estados.every(e => e === null)) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 12, color: colors.muted }}>Últimas semanas</span>
      <div style={{ display: 'flex', gap: 3 }} role="list" aria-label="Estado por semana">
        {semanas.map((s, i) => {
          const e = estados[i]
          const texto = `Semana del ${dayjs(s).format('DD/MM')}: ${e ? TEXTO_ESTADO[e] : 'sin dato'}`
          return (
            <Tooltip key={s} title={texto}>
              <span
                role="listitem"
                aria-label={texto}
                style={{
                  width: 10, height: 10, borderRadius: 3, display: 'inline-block',
                  background: e ? COLOR_ESTADO[e] : 'transparent',
                  border: `1px solid ${e ? COLOR_ESTADO[e] : colors.border}`,
                  opacity: e === 'descartada' ? 0.5 : 1,
                }}
              />
            </Tooltip>
          )
        })}
      </div>
    </div>
  )
}
