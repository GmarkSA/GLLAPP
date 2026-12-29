import { DatePicker, Select } from 'antd'
import dayjs from 'dayjs'
import { EstadoPunto } from '../../../components/ui'
import type { Tono } from '../../../styles/theme'
import type { Alerta, EstadoFormulario } from '../../../api/formulariosSat'
import { ESTADOS_FORMULARIO } from '../../../api/formulariosSat'
import type { PersonaEos } from '../../../api/opsEos'
import { nombrePersona } from '../eos/planImport'

/** Mes AAAA-MM de hoy. */
export const mesDeHoy = () => dayjs().format('YYYY-MM')

/** «enero 2027» */
export const nombreMes = (mes: string) => {
  const t = dayjs(`${mes}-01`).format('MMMM YYYY')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Selector de mes con flechas implícitas del calendario de Ant Design. */
export function SelectorMes({ value, onChange }: { value: string; onChange: (mes: string) => void }) {
  return (
    <DatePicker
      picker="month"
      value={dayjs(`${value}-01`)}
      onChange={v => v && onChange(v.format('YYYY-MM'))}
      format="MMMM YYYY"
      allowClear={false}
      aria-label="Mes"
      style={{ width: 170 }}
    />
  )
}

export const TONO_ALERTA: Record<Alerta, Tono> = {
  cerrado:    'bien',
  vencido:    'alerta',
  por_vencer: 'atencion',
  a_tiempo:   'neutro',
}

/** «Vence en 3 días hábiles», «Venció hace 2 días hábiles», «Vence hoy». */
export function textoPlazo(alerta: Alerta, diasHabiles: number): string {
  if (alerta === 'cerrado') return 'Listo'
  if (diasHabiles === 0) return 'Vence hoy'
  if (diasHabiles > 0) return `En ${diasHabiles} día${diasHabiles === 1 ? '' : 's'} hábil${diasHabiles === 1 ? '' : 'es'}`
  const n = Math.abs(diasHabiles)
  return `Venció hace ${n} día${n === 1 ? '' : 's'} hábil${n === 1 ? '' : 'es'}`
}

export function Plazo({ alerta, diasHabiles }: { alerta: Alerta; diasHabiles: number }) {
  return <EstadoPunto tono={TONO_ALERTA[alerta]}>{textoPlazo(alerta, diasHabiles)}</EstadoPunto>
}

export const TONO_ESTADO: Record<EstadoFormulario, Tono> = {
  pendiente:       'neutro',
  borrador:        'neutro',
  en_revision:     'atencion',
  enviado_cliente: 'atencion',
  pagado:          'atencion',
  revisado:        'atencion',
  confirmado:      'bien',
  no_aplica:       'neutro',
}

export const textoEstado = (e: EstadoFormulario) => ESTADOS_FORMULARIO.find(x => x.valor === e)?.texto ?? e

/** Una persona del equipo GLL (o ninguna). */
export function SelectorPersona({ personas, value, onChange, placeholder, ancho = 200 }: {
  personas: PersonaEos[]
  value?: string | null
  onChange: (v: string | null) => void
  placeholder?: string
  ancho?: number
}) {
  return (
    <Select
      allowClear
      showSearch
      value={value ?? undefined}
      onChange={v => onChange(v ?? null)}
      placeholder={placeholder ?? 'Sin responsable'}
      optionFilterProp="label"
      options={personas.filter(p => p.enEquipo || p.id === value).map(p => ({ value: p.id, label: nombrePersona(p) }))}
      style={{ width: ancho }}
    />
  )
}
