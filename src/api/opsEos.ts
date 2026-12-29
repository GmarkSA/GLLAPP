import api from './axios'

const unwrap = (r: any) => r.data?.data ?? r.data

/**
 * Ops System (EOS) interno de GLL: Rocks, Issues y To-Dos.
 *
 * Todo vive en /admin/ops y exige «Ops System» (admin.operaciones). Cada
 * elemento tiene una lista de responsables (ids de usuario del equipo GLL):
 * lo normal es una persona, pero algo puede ser de dos, como «César y Luis».
 */

export type EstadoRock  = 'en_camino' | 'fuera_de_camino' | 'hecha' | 'descartada'
export type EstadoIssue = 'abierto' | 'resuelto' | 'descartado'
export type EstadoTodo  = 'abierto' | 'hecho'
export type PlazoIssue  = 'corto' | 'largo'

interface Base {
  id:           string
  titulo:       string
  descripcion:  string | null
  responsables: string[]
  posicion:     number
  origenRef:    string | null
  creadoPor:    string | null
  createdAt:    string
  updatedAt:    string
}

export interface Rock extends Base {
  trimestre:    string
  fechaLimite:  string | null
  estado:       EstadoRock
  completadoAt: string | null
  /** De empresa: solo lo ven los super admins. */
  empresa?:     boolean
}

export type Prioridad = 1 | 2 | 3

/** Cliente de un issue o to-do: de Lucía (con id) o escrito a mano (solo nombre). */
interface ConCliente {
  clienteTenantId: string | null
  clienteNombre:   string | null
}

export interface Issue extends Base, ConCliente {
  plazo:      PlazoIssue
  prioridad:  Prioridad
  /** Siempre tiene fecha de vencimiento. */
  fechaLimite: string
  estado:     EstadoIssue
  solucion:   string | null
  resueltoAt: string | null
  /** De empresa: solo lo ven los super admins. */
  empresa?:   boolean
}

export interface Todo extends Base, ConCliente {
  prioridad:   Prioridad
  /** Siempre tiene fecha de vencimiento. */
  fechaLimite: string
  estado:      EstadoTodo
  hechoAt:     string | null
  rockId:      string | null
  issueId:     string | null
}

export interface PersonaEos {
  id:        string
  email:     string
  firstName: string | null
  lastName:  string | null
  enEquipo:  boolean
  esSuperAdmin?: boolean
}

export interface ResumenEos {
  trimestre:           string
  hoy:                 string
  rocksTotal:          number
  rocksEnCamino:       number
  rocksFueraDeCamino:  number
  rocksHechas:         number
  rocksTrimestre:      number
  issuesAbiertos:      number
  issuesPrioridadAlta: number
  todosAbiertos:       number
  todosVencidos:       number
  issuesVencidos:      number
  /** Todo lo guardado, abierto o cerrado. */
  elementos:           number
}

export interface FilaPlan {
  tipo:         string
  titulo:       string
  responsables: string[]
  fechaLimite?: string | null
}

export interface ConteoEos { rocks: number; issues: number; todos: number }
export interface ResultadoImportacion { simulado: boolean; nuevos: ConteoEos; yaEstaban: ConteoEos }

export interface ClientesEos {
  lucia: Array<{ id: string; nombre: string }>
  /** Nombres escritos a mano que ya se usan. */
  otros: string[]
}

export type TipoEvento = 'vacaciones' | 'permiso' | 'feriado' | 'evento'

export interface EventoCalendario {
  id:        string
  tipo:      TipoEvento
  titulo:    string | null
  notas:     string | null
  personaId: string | null
  desde:     string
  hasta:     string
}

export interface FeriadoGt {
  fecha:         string
  nombre:        string
  medioDia:      boolean
  soloCapital:   boolean
  trasladadoDe?: string
}

export interface CalendarioEos {
  desde:    string
  hasta:    string
  eventos:  EventoCalendario[]
  feriados: FeriadoGt[]
}

export interface Puesto {
  id:                string
  nombre:            string
  responsabilidades: string[]
  personas:          string[]
  padreId:           string | null
  posicion:          number
}

export interface EstadoRecordatorios {
  activo:            boolean
  hora:              string
  correoConfigurado: boolean
  destinatarios:     Array<{ id: string; email: string; nombre: string }>
}

/** Visión (V/TO) de GLL: las seis secciones de la hoja de visión y tracción. */
export interface VisionGll {
  valores:   Array<{ nombre: string; descripcion: string }>
  enfoque:   { proposito: string; nicho: string }
  meta10:    { fecha: string | null; texto: string }
  marketing: { mercado: string; diferenciadores: string[]; proceso: string; garantia: string }
  tresAnios: { fecha: string | null; ingresos: string; ganancia: string; medibles: string[]; comoSeVe: string[] }
  unAnio:    { fecha: string | null; ingresos: string; ganancia: string; medibles: string[]; metas: string[] }
}

export interface RespuestaVision {
  vision:         VisionGll
  vacia:          boolean
  actualizadoAt:  string | null
  actualizadoPor: string | null
}

/** Contenido para llenar el editor; vive en el backend y solo se guarda al presionar Guardar. */
export interface PlantillaVision { clave: string; titulo: string; vision: VisionGll }


// ── Scorecard, hitos y reunión semanal ──────────────────────────────────────

export type UnidadMedible = 'numero' | 'porcentaje' | 'quetzales'
export type ReglaMedible  = 'mayor_igual' | 'menor_igual' | 'igual'

export interface Medible {
  id:          string
  titulo:      string
  descripcion: string | null
  responsable: string | null
  unidad:      UnidadMedible
  regla:       ReglaMedible
  meta:        number
  posicion:    number
  activo:      boolean
  /** Valor de cada semana, por su lunes (AAAA-MM-DD). */
  valores?:    Record<string, number>
}

export interface Scorecard {
  semanaActual: string
  /** De la más vieja a la actual. */
  semanas:      string[]
  medibles:     Medible[]
}

export interface Hito {
  id:          string
  rockId:      string
  titulo:      string
  fechaLimite: string | null
  hecho:       boolean
  hechoAt:     string | null
  posicion:    number
}

export interface SeccionAgenda { clave: string; titulo: string; minutos: number; activa: boolean }
export interface NotaReunion { id?: string; personaId: string | null; texto: string }
export type ListaNotas = 'buenasNoticias' | 'avisos'

export interface ResumenReunion {
  minutos:         number
  promedio:        number | null
  issuesResueltos: Array<{ id: string; titulo: string; solucion: string | null }>
  todosCreados:    Array<{ id: string; titulo: string; responsables: string[]; fechaLimite: string }>
  buenasNoticias:  number
}

export interface Reunion {
  id:              string
  fecha:           string
  estado:          'en_curso' | 'terminada'
  inicioAt:        string
  finAt:           string | null
  agenda:          SeccionAgenda[]
  seccionActual:   number
  seccionInicioAt: string
  buenasNoticias:  NotaReunion[]
  avisos:          NotaReunion[]
  calificaciones:  Record<string, number>
  notas:           string | null
  resumen:         ResumenReunion | null
}

export interface EstadoRockSemana { rockId: string; semana: string; estado: EstadoRock }

export interface Tendencias {
  hoy:        string
  semanas:    string[]
  rocks:      Array<{ trimestre: string; total: number; hechas: number; enCamino: number; fueraDeCamino: number }>
  issues:     Array<{ semana: string; creados: number; resueltos: number }>
  todos:      Array<{ semana: string; total: number; hechos: number; aTiempo: number }>
  scorecard:  Array<{ semana: string; medidos: number; enMeta: number }>
  reuniones:  Array<{ id: string; fecha: string; promedio: number | null; minutos: number | null }>
}

type Seccion = 'rocks' | 'issues' | 'todos'

const crud = <T,>(seccion: Seccion) => ({
  listar:   (filtros: Record<string, string | undefined> = {}) =>
    api.get(`/admin/ops/${seccion}`, { params: filtros }).then(unwrap) as Promise<T[]>,
  crear:    (datos: Partial<T>) => api.post(`/admin/ops/${seccion}`, datos).then(unwrap) as Promise<T>,
  editar:   (id: string, datos: Partial<T>) => api.patch(`/admin/ops/${seccion}/${id}`, datos).then(unwrap) as Promise<T>,
  eliminar: (id: string) => api.delete(`/admin/ops/${seccion}/${id}`).then(unwrap) as Promise<{ id: string }>,
})

export const opsEosApi = {
  resumen:  () => api.get('/admin/ops/resumen').then(unwrap) as Promise<ResumenEos>,
  personas: () => api.get('/admin/ops/personas').then(unwrap) as Promise<PersonaEos[]>,
  estadosRocks: () => api.get('/admin/ops/estados-rocks').then(unwrap) as Promise<EstadoRockSemana[]>,
  tendencias: () => api.get('/admin/ops/tendencias').then(unwrap) as Promise<Tendencias>,
  importar: (origen: string, filas: FilaPlan[], simular: boolean) =>
    api.post('/admin/ops/importar', { origen, filas, simular }).then(unwrap) as Promise<ResultadoImportacion>,
  clientes: () => api.get('/admin/ops/clientes').then(unwrap) as Promise<ClientesEos>,
  calendario: {
    listar:   (desde: string, hasta: string) =>
      api.get('/admin/ops/calendario', { params: { desde, hasta } }).then(unwrap) as Promise<CalendarioEos>,
    crear:    (datos: Partial<EventoCalendario>) => api.post('/admin/ops/calendario', datos).then(unwrap) as Promise<EventoCalendario>,
    editar:   (id: string, datos: Partial<EventoCalendario>) =>
      api.patch(`/admin/ops/calendario/${id}`, datos).then(unwrap) as Promise<EventoCalendario>,
    eliminar: (id: string) => api.delete(`/admin/ops/calendario/${id}`).then(unwrap) as Promise<{ id: string }>,
  },
  organigrama: {
    listar:   () => api.get('/admin/ops/organigrama').then(unwrap) as Promise<Puesto[]>,
    crear:    (datos: Partial<Puesto>) => api.post('/admin/ops/organigrama', datos).then(unwrap) as Promise<Puesto>,
    editar:   (id: string, datos: Partial<Puesto>) => api.patch(`/admin/ops/organigrama/${id}`, datos).then(unwrap) as Promise<Puesto>,
    eliminar: (id: string) => api.delete(`/admin/ops/organigrama/${id}`).then(unwrap) as Promise<{ id: string }>,
  },
  recordatorios: {
    estado:  () => api.get('/admin/ops/recordatorios').then(unwrap) as Promise<EstadoRecordatorios>,
    cambiar: (activo: boolean) => api.patch('/admin/ops/recordatorios', { activo }).then(unwrap) as Promise<EstadoRecordatorios>,
    prueba:  () => api.post('/admin/ops/recordatorios/prueba').then(unwrap) as Promise<{ enviado: boolean; tenia: boolean; email: string | null }>,
  },
  vision: {
    ver:        () => api.get('/admin/ops/vision').then(unwrap) as Promise<RespuestaVision>,
    guardar:    (vision: VisionGll) => api.put('/admin/ops/vision', vision).then(unwrap) as Promise<RespuestaVision>,
    plantillas: () => api.get('/admin/ops/vision/plantillas').then(unwrap) as Promise<PlantillaVision[]>,
  },
  scorecard: (semanas?: number, inactivos?: boolean) =>
    api.get('/admin/ops/scorecard', { params: { semanas, inactivos: inactivos ? '1' : undefined } }).then(unwrap) as Promise<Scorecard>,
  medibles: {
    crear:    (datos: Partial<Medible>) => api.post('/admin/ops/medibles', datos).then(unwrap) as Promise<Medible>,
    editar:   (id: string, datos: Partial<Medible>) => api.patch(`/admin/ops/medibles/${id}`, datos).then(unwrap) as Promise<Medible>,
    eliminar: (id: string) => api.delete(`/admin/ops/medibles/${id}`).then(unwrap) as Promise<{ id: string }>,
    valor:    (id: string, semana: string, valor: number | null) =>
      api.put(`/admin/ops/medibles/${id}/valores/${semana}`, { valor }).then(unwrap) as Promise<{ semana: string; valor: number | null }>,
  },
  hitos: {
    listar:   (rockId?: string) => api.get('/admin/ops/hitos', { params: { rockId } }).then(unwrap) as Promise<Hito[]>,
    crear:    (datos: Partial<Hito>) => api.post('/admin/ops/hitos', datos).then(unwrap) as Promise<Hito>,
    editar:   (id: string, datos: Partial<Hito>) => api.patch(`/admin/ops/hitos/${id}`, datos).then(unwrap) as Promise<Hito>,
    eliminar: (id: string) => api.delete(`/admin/ops/hitos/${id}`).then(unwrap) as Promise<{ id: string }>,
  },
  agenda: {
    ver:     () => api.get('/admin/ops/agenda').then(unwrap) as Promise<SeccionAgenda[]>,
    guardar: (agenda: SeccionAgenda[]) => api.put('/admin/ops/agenda', agenda).then(unwrap) as Promise<SeccionAgenda[]>,
  },
  reuniones: {
    listar:   () => api.get('/admin/ops/reuniones').then(unwrap) as Promise<Reunion[]>,
    ver:      (id: string) => api.get(`/admin/ops/reuniones/${id}`).then(unwrap) as Promise<Reunion>,
    empezar:  () => api.post('/admin/ops/reuniones').then(unwrap) as Promise<Reunion>,
    /** Calificaciones, notas agregadas y quitadas se combinan en el servidor: cada quien manda solo lo suyo. */
    editar:   (id: string, datos: Partial<Pick<Reunion, 'seccionActual' | 'calificaciones' | 'notas'>> & {
      agregarNota?: { lista: ListaNotas; nota: NotaReunion }
      quitarNota?: { lista: ListaNotas; id: string }
    }) =>
      api.patch(`/admin/ops/reuniones/${id}`, datos).then(unwrap) as Promise<Reunion>,
    terminar: (id: string) => api.post(`/admin/ops/reuniones/${id}/terminar`).then(unwrap) as Promise<Reunion>,
    cancelar: (id: string) => api.delete(`/admin/ops/reuniones/${id}`).then(unwrap) as Promise<{ id: string }>,
  },
  rocks:  crud<Rock>('rocks'),
  issues: crud<Issue>('issues'),
  todos:  crud<Todo>('todos'),
}
