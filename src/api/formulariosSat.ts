import api from './axios'

const unwrap = (r: any) => r.data?.data ?? r.data

/**
 * Calendario tributario y seguimiento de formularios de los clientes de GLL.
 *
 * Vive en /admin/ops/formularios y exige «Ops System» (admin.operaciones),
 * igual que el EOS. Las reglas de cada formulario las revisa el equipo: nacen
 * sin confirmar.
 */

export type Periodicidad = 'mensual' | 'trimestral' | 'anual'
export type TipoRegla = 'fin_mes_siguiente' | 'dias_habiles' | 'dia_mes_siguiente' | 'fecha_anual'
export type EstadoFormulario =
  | 'pendiente' | 'borrador' | 'en_revision' | 'enviado_cliente' | 'pagado' | 'revisado' | 'confirmado' | 'no_aplica'
export type Alerta = 'cerrado' | 'vencido' | 'por_vencer' | 'a_tiempo'

export interface FormularioSat {
  id:           string
  codigo:       string
  nombre:       string
  periodicidad: Periodicidad
  reglaTipo:    TipoRegla
  reglaValor:   number | null
  reglaMes:     number | null
  confirmada:   boolean
  activo:       boolean
  declaracion:  'iva' | 'isr' | 'iso' | null
  notas:        string | null
  orden:        number
}

export interface EmpresaCliente {
  companyId: string
  nombre:    string
  nit:       string | null
  regimen:   string | null
  /** Códigos sugeridos según el régimen (solo para marcar casillas). */
  sugeridos: string[]
}

export interface ClienteConEmpresas {
  tenantId: string
  cliente:  string
  empresas: EmpresaCliente[]
}

export interface Obligacion {
  id:               string
  tenantId:         string
  companyId:        string
  clienteNombre:    string | null
  empresaNombre:    string | null
  formularioId:     string
  responsableId:    string | null
  activa:           boolean
  codigo:           string
  formularioNombre: string
  periodicidad:     Periodicidad
}

export interface FilaCalendario {
  formularioId:    string
  codigo:          string
  nombre:          string
  periodo:         string
  etiqueta:        string
  calculada:       string
  fecha:           string
  corregida:       boolean
  confirmada:      boolean
  confirmadoPor:   string | null
  confirmadoAt:    string | null
  nota:            string | null
  reglaConfirmada: boolean
}

export interface CalendarioMes {
  mes:        string
  filas:      FilaCalendario[]
  confirmados: number
  total:      number
  feriados:   Array<{ fecha: string; nombre: string; medioDia: boolean; soloCapital: boolean }>
}

export interface EntradaHistorial {
  en:   string
  por:  string | null
  de:   EstadoFormulario
  a:    EstadoFormulario
  nota: string | null
}

export interface Presentacion {
  id:                 string
  periodo:            string
  etiquetaPeriodo:    string
  vence:              string
  estado:             EstadoFormulario
  nombreEstado:       string
  monto:              number | null
  numeroFormulario:   string | null
  numeroAcceso:       string | null
  fechaPresentacion:  string | null
  responsableId:      string | null
  historial:          EntradaHistorial[]
  todoId:             string | null
  obligacionId:       string
  tenantId:           string
  companyId:          string
  clienteNombre:      string | null
  empresaNombre:      string | null
  formularioId:       string
  codigo:             string
  formularioNombre:   string
  declaracion:        'iva' | 'isr' | 'iso' | null
  declaracionEstado:  string | null
  declaracionId:      string | null
  alerta:             Alerta
  /** Días hábiles hasta el vencimiento; negativo si ya venció. */
  diasHabiles:        number
  siguientePaso:      string
}

export interface SeguimientoMes {
  mes:  string
  hoy:  string
  resumen: {
    total:          number
    porEstado:      Record<EstadoFormulario, number>
    vencidas:       number
    porVencer:      number
    sinResponsable: number
  }
  presentaciones: Presentacion[]
}

export interface CambioPresentacion {
  estado?:            EstadoFormulario
  monto?:             number | null
  numeroFormulario?:  string | null
  numeroAcceso?:      string | null
  fechaPresentacion?: string | null
  responsableId?:     string | null
  nota?:              string
}

export const ESTADOS_FORMULARIO: Array<{ valor: EstadoFormulario; texto: string }> = [
  { valor: 'pendiente',       texto: 'Pendiente' },
  { valor: 'borrador',        texto: 'Borrador' },
  { valor: 'en_revision',     texto: 'En revisión' },
  { valor: 'enviado_cliente', texto: 'Enviado al cliente' },
  { valor: 'pagado',          texto: 'Pagado' },
  { valor: 'revisado',        texto: 'Revisado' },
  { valor: 'confirmado',      texto: 'Confirmado' },
  { valor: 'no_aplica',       texto: 'No aplica' },
]

const base = '/admin/ops/formularios'

export const formulariosSatApi = {
  catalogo: {
    listar: () => api.get(`${base}/catalogo`).then(unwrap) as Promise<FormularioSat[]>,
    crear:  (datos: Partial<FormularioSat>) => api.post(`${base}/catalogo`, datos).then(unwrap) as Promise<FormularioSat>,
    editar: (id: string, datos: Partial<FormularioSat>) => api.patch(`${base}/catalogo/${id}`, datos).then(unwrap) as Promise<FormularioSat>,
  },
  empresas: () => api.get(`${base}/empresas`).then(unwrap) as Promise<ClienteConEmpresas[]>,
  obligaciones: {
    listar:  () => api.get(`${base}/obligaciones`).then(unwrap) as Promise<Obligacion[]>,
    guardar: (datos: { tenantId: string; companyId: string; formularioIds: string[]; responsableId: string | null }) =>
      api.put(`${base}/obligaciones`, datos).then(unwrap) as Promise<Obligacion[]>,
    editar:  (id: string, datos: { responsableId?: string | null; activa?: boolean }) =>
      api.patch(`${base}/obligaciones/${id}`, datos).then(unwrap) as Promise<Obligacion>,
  },
  calendario: {
    ver:          (mes: string) => api.get(`${base}/calendario`, { params: { mes } }).then(unwrap) as Promise<CalendarioMes>,
    confirmar:    (datos: { formularioId: string; periodo: string; fecha?: string; nota?: string }) =>
      api.post(`${base}/calendario/confirmar`, datos).then(unwrap) as Promise<CalendarioMes>,
    confirmarMes: (mes: string) => api.post(`${base}/calendario/confirmar-mes`, { mes }).then(unwrap) as Promise<CalendarioMes>,
  },
  presentaciones: {
    listar: (filtros: { mes: string; responsableId?: string; tenantId?: string; estado?: string }) =>
      api.get(`${base}/presentaciones`, { params: filtros }).then(unwrap) as Promise<SeguimientoMes>,
    cambiar: (id: string, datos: CambioPresentacion) => api.patch(`${base}/presentaciones/${id}`, datos).then(unwrap),
  },
  config: {
    ver:     () => api.get(`${base}/config`).then(unwrap) as Promise<{ responsableCalendarioId: string | null }>,
    cambiar: (responsableCalendarioId: string | null) =>
      api.patch(`${base}/config`, { responsableCalendarioId }).then(unwrap) as Promise<{ responsableCalendarioId: string | null }>,
  },
}

/** Texto de la regla para la pantalla: «10 días hábiles después del cierre». */
export function textoRegla(f: Pick<FormularioSat, 'reglaTipo' | 'reglaValor' | 'reglaMes'>): string {
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
  switch (f.reglaTipo) {
    case 'fin_mes_siguiente': return 'Último día del mes siguiente al cierre'
    case 'dias_habiles':      return `${f.reglaValor ?? '?'} días hábiles después del cierre`
    case 'dia_mes_siguiente': return `Día ${f.reglaValor ?? '?'} del mes siguiente al cierre`
    case 'fecha_anual':       return `${f.reglaValor ?? '?'} de ${MESES[(f.reglaMes ?? 1) - 1]} del año siguiente`
    default:                  return f.reglaTipo
  }
}
