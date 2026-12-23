import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Avatar, Select, Tooltip, Typography } from 'antd'
import dayjs from 'dayjs'
import { opsEosApi, type PersonaEos } from '../../../api/opsEos'
import { nombrePersona } from './planImport'

const { Title, Text } = Typography

/** Tinte suave y estable por persona: cada quien conserva su color. */
const TINTES = ['#dbeafe', '#dcfce7', '#fef9c3', '#fce7f3', '#ede9fe', '#ffedd5', '#ccfbf1', '#e0e7ff']
const TEXTOS = ['#1e40af', '#166534', '#854d0e', '#9d174d', '#5b21b6', '#9a3412', '#115e59', '#3730a3']

function indiceColor(texto: string): number {
  let h = 0
  for (const c of texto) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h % TINTES.length
}

export const iniciales = (p: PersonaEos) =>
  nombrePersona(p).split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]?.toUpperCase()).join('') || '?'

/** El equipo GLL que puede ser responsable. */
export function usePersonas() {
  const [personas, setPersonas] = useState<PersonaEos[]>([])
  const [cargando, setCargando] = useState(true)
  const cargar = useCallback(async () => {
    setCargando(true)
    try { setPersonas(await opsEosApi.personas()) } catch { setPersonas([]) } finally { setCargando(false) }
  }, [])
  useEffect(() => { void cargar() }, [cargar])
  return { personas, cargando, recargar: cargar }
}

/** Avatares de los responsables, con el nombre al pasar el mouse. */
export function Responsables({ ids, personas }: { ids: string[]; personas: PersonaEos[] }) {
  if (!ids?.length) return <Text type="secondary">Sin responsable</Text>
  return (
    <Avatar.Group max={{ count: 3 }} size="small">
      {ids.map(id => {
        const p = personas.find(x => x.id === id)
        const nombre = p ? nombrePersona(p) : 'Persona no encontrada'
        const i = indiceColor(p?.email ?? id)
        return (
          <Tooltip key={id} title={nombre}>
            <Avatar size="small" style={{ background: TINTES[i], color: TEXTOS[i], fontSize: 11, fontWeight: 600 }}>
              {p ? iniciales(p) : '?'}
            </Avatar>
          </Tooltip>
        )
      })}
    </Avatar.Group>
  )
}

/** Selector de responsables: una o varias personas del equipo GLL. */
export function SelectorResponsables({ personas, value, onChange, placeholder }: {
  personas: PersonaEos[]
  value?: string[]
  onChange?: (v: string[]) => void
  placeholder?: string
}) {
  const opciones = personas
    .filter(p => p.enEquipo || value?.includes(p.id))
    .map(p => ({ value: p.id, label: nombrePersona(p) }))
  return (
    <Select
      mode="multiple"
      allowClear
      value={value}
      onChange={onChange}
      options={opciones}
      placeholder={placeholder ?? 'Elige una o varias personas'}
      optionFilterProp="label"
      style={{ width: '100%' }}
    />
  )
}

/** Filtro por persona para las listas. */
export function FiltroPersona({ personas, value, onChange }: {
  personas: PersonaEos[]
  value?: string
  onChange: (v: string | undefined) => void
}) {
  return (
    <Select
      allowClear
      value={value}
      onChange={v => onChange(v || undefined)}
      placeholder="Todas las personas"
      options={personas.filter(p => p.enEquipo).map(p => ({ value: p.id, label: nombrePersona(p) }))}
      style={{ width: 200 }}
    />
  )
}

export const fechaCorta = (f: string | null | undefined) => (f ? dayjs(f).format('DD/MM/YYYY') : '—')

/** Encabezado de cada página del EOS: ícono, título, ayuda y acciones. */
export function EncabezadoEos({ icono, titulo, ayuda, acciones }: {
  icono: ReactNode
  titulo: string
  ayuda: string
  acciones?: ReactNode
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 260 }}>
        <span style={{ fontSize: 22, color: '#1B3A6B' }}>{icono}</span>
        <div>
          <Title level={4} style={{ margin: 0 }}>{titulo}</Title>
          <Text type="secondary">{ayuda}</Text>
        </div>
      </div>
      {acciones && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{acciones}</div>}
    </div>
  )
}
