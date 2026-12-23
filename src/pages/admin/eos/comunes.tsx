import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AutoComplete, Avatar, Select, Tag, Tooltip, Typography } from 'antd'
import dayjs from 'dayjs'
import { opsEosApi, type ClientesEos, type PersonaEos } from '../../../api/opsEos'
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

// ── Prioridad y cliente (issues y to-dos) ────────────────────────────────────

export const PRIORIDADES: Record<number, { texto: string; color: string }> = {
  1: { texto: 'Alta', color: 'red' },
  2: { texto: 'Media', color: 'gold' },
  3: { texto: 'Baja', color: 'default' },
}

export const OPCIONES_PRIORIDAD = [{ value: 1, label: 'Alta' }, { value: 2, label: 'Media' }, { value: 3, label: 'Baja' }]

export function EtiquetaPrioridad({ valor }: { valor: number }) {
  const p = PRIORIDADES[valor] ?? PRIORIDADES[2]
  return <Tag color={p.color}>{p.texto}</Tag>
}

/** Los clientes de Lucía y los nombres escritos a mano que ya se usan. */
export function useClientes() {
  const [clientes, setClientes] = useState<ClientesEos>({ lucia: [], otros: [] })
  const cargar = useCallback(async () => {
    try { setClientes(await opsEosApi.clientes()) } catch { setClientes({ lucia: [], otros: [] }) }
  }, [])
  useEffect(() => { void cargar() }, [cargar])
  return { clientes, recargar: cargar }
}

/**
 * Lo que se manda al guardar: si el nombre es el de un cliente de Lucía, va su
 * id (y el nombre sale de su ficha); si no, el nombre tal como se escribió.
 */
export function clienteParaGuardar(nombre: string | null | undefined, clientes: ClientesEos) {
  const t = (nombre ?? '').trim()
  if (!t) return { clienteTenantId: null, clienteNombre: null }
  const deLucia = clientes.lucia.find(c => c.nombre.trim().toLowerCase() === t.toLowerCase())
  return deLucia ? { clienteTenantId: deLucia.id, clienteNombre: null } : { clienteTenantId: null, clienteNombre: t }
}

/** Campo de cliente: elegir uno de Lucía o escribir otro. Vacío = interno de GLL. */
export function CampoCliente({ clientes, value, onChange }: {
  clientes: ClientesEos
  value?: string | null
  onChange?: (v: string) => void
}) {
  const opciones = [
    { label: 'Clientes de Lucía', options: clientes.lucia.map(c => ({ value: c.nombre, label: c.nombre })) },
    ...(clientes.otros.length ? [{ label: 'Otros', options: clientes.otros.map(n => ({ value: n, label: n })) }] : []),
  ]
  return (
    <AutoComplete
      value={value ?? ''}
      onChange={v => onChange?.(v)}
      options={opciones}
      allowClear
      placeholder="Elige un cliente o escribe otro (vacío si es de GLL)"
      filterOption={(input, opt) => String((opt as { value?: string } | undefined)?.value ?? '').toLowerCase().includes(input.toLowerCase())}
      maxLength={200}
      style={{ width: '100%' }}
    />
  )
}

/** Filtro por cliente para las listas: todos, sin cliente, o uno en particular. */
export const SIN_CLIENTE = '__sin_cliente__'
export function FiltroCliente({ clientes, enUso, value, onChange }: {
  clientes: ClientesEos
  /** Nombres que aparecen en la lista actual, para ofrecer primero esos. */
  enUso: string[]
  value?: string
  onChange: (v: string | undefined) => void
}) {
  const nombres = [...new Set([...enUso, ...clientes.lucia.map(c => c.nombre), ...clientes.otros])]
    .sort((a, b) => a.localeCompare(b, 'es'))
  return (
    <Select
      allowClear
      showSearch
      value={value}
      onChange={v => onChange(v || undefined)}
      placeholder="Todos los clientes"
      optionFilterProp="label"
      options={[{ value: SIN_CLIENTE, label: 'Sin cliente (GLL)' }, ...nombres.map(n => ({ value: n, label: n }))]}
      style={{ width: 220 }}
    />
  )
}
