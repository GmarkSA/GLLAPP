import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AutoComplete, Avatar, Select, Tooltip, Typography } from 'antd'
import dayjs from 'dayjs'
import { opsEosApi, type ClientesEos, type PersonaEos } from '../../../api/opsEos'
import { nombrePersona } from './planImport'
import { PageHeader, EstadoPunto, EtiquetaNeutra } from '../../../components/ui'
import { useAuthStore } from '../../../store/authStore'
import { nivelAdmin } from '../../../auth/accesoAdmin'
import { colors, type Tono } from '../../../styles/theme'

const { Text } = Typography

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
        return (
          <Tooltip key={id} title={nombre}>
            <Avatar size="small" aria-label={nombre} style={{ background: colors.neutralSoft, color: colors.ink, fontSize: 11, fontWeight: 600, border: `1px solid ${colors.surface}` }}>
              {p ? iniciales(p) : '?'}
            </Avatar>
          </Tooltip>
        )
      })}
    </Avatar.Group>
  )
}

/** Selector de responsables: una o varias personas del equipo GLL. */
export function SelectorResponsables({ personas, value, onChange, placeholder, soloSuperAdmin, autoFocus, abierto, onBlur }: {
  personas: PersonaEos[]
  value?: string[]
  onChange?: (v: string[]) => void
  placeholder?: string
  /** Lo de empresa solo lo tienen a cargo los super admins. */
  soloSuperAdmin?: boolean
  autoFocus?: boolean
  abierto?: boolean
  onBlur?: () => void
}) {
  const opciones = personas
    .filter(p => (soloSuperAdmin ? p.esSuperAdmin : p.enEquipo) || value?.includes(p.id))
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
      autoFocus={autoFocus}
      defaultOpen={abierto}
      onBlur={onBlur}
    />
  )
}

/** ¿Quien entra ve lo de empresa? Solo los super admins (César y Luis). */
export function useVeEmpresa() {
  return useAuthStore(s => nivelAdmin(s.user) === 'full')
}

/** Marca de lo que es de empresa, junto al título. */
export function EtiquetaEmpresa() {
  return (
    <Tooltip title="De empresa: solo lo ven los super admins">
      <span><EtiquetaNeutra>Empresa</EtiquetaNeutra></span>
    </Tooltip>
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

/** Encabezado de cada página del EOS: el encabezado común de Lucía. */
export function EncabezadoEos({ icono, titulo, ayuda, acciones }: {
  icono: ReactNode
  titulo: string
  ayuda: string
  acciones?: ReactNode
}) {
  return <PageHeader icon={icono} title={titulo} subtitle={ayuda} actions={acciones} />
}

// ── Prioridad y cliente (issues y to-dos) ────────────────────────────────────

export const PRIORIDADES: Record<number, { texto: string; tono: Tono }> = {
  1: { texto: 'Alta', tono: 'alerta' },
  2: { texto: 'Media', tono: 'atencion' },
  3: { texto: 'Baja', tono: 'neutro' },
}

export const OPCIONES_PRIORIDAD = [{ value: 1, label: 'Alta' }, { value: 2, label: 'Media' }, { value: 3, label: 'Baja' }]

export function EtiquetaPrioridad({ valor }: { valor: number }) {
  const p = PRIORIDADES[valor] ?? PRIORIDADES[2]
  return <EstadoPunto tono={p.tono}>{p.texto}</EstadoPunto>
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

// ── Tarjeta para teléfono ────────────────────────────────────────────────────

/**
 * Cómo se ve una fila del EOS en el teléfono: una tarjeta con el título
 * arriba, los datos en una línea y el menú de acciones a la derecha, en vez
 * de una tabla que hay que correr de lado.
 */
export function TarjetaEos({ izquierda, titulo, tachado, detalle, pie, acciones }: {
  izquierda?: ReactNode
  titulo: ReactNode
  tachado?: boolean
  detalle?: ReactNode
  pie?: ReactNode
  acciones?: ReactNode
}) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: colors.surface, border: `1px solid ${colors.border}`, borderRadius: 10, padding: 12 }}>
      {izquierda && <div style={{ paddingTop: 2 }}>{izquierda}</div>}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, color: tachado ? colors.muted2 : colors.ink, textDecoration: tachado ? 'line-through' : undefined, overflowWrap: 'anywhere' }}>
          {titulo}
        </div>
        {detalle && <div style={{ color: colors.muted, fontSize: 13, marginTop: 2, overflowWrap: 'anywhere' }}>{detalle}</div>}
        {pie && <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 13 }}>{pie}</div>}
      </div>
      {acciones}
    </div>
  )
}

/** Nombre de una persona por id, para los chips de filtro. */
export const nombreDe = (personas: PersonaEos[], id?: string) => {
  const p = personas.find(x => x.id === id)
  return p ? nombrePersona(p) : 'Otra persona'
}

/** Busca en el título y el detalle, sin importar tildes ni mayúsculas. */
export const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
export const coincide = (texto: string, item: { titulo: string; descripcion?: string | null }) =>
  !texto.trim() || sinTildes(`${item.titulo} ${item.descripcion ?? ''}`).includes(sinTildes(texto.trim()))

/** ¿Es de este cliente? `SIN_CLIENTE` pide los de GLL; sin filtro, todos. */
export const deCliente = (i: { clienteNombre: string | null }, cliente?: string) =>
  !cliente
  || (cliente === SIN_CLIENTE ? !i.clienteNombre : (i.clienteNombre ?? '').trim().toLowerCase() === cliente.trim().toLowerCase())
