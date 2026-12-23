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
}

export interface Issue extends Base {
  plazo:      PlazoIssue
  prioridad:  1 | 2 | 3
  estado:     EstadoIssue
  solucion:   string | null
  resueltoAt: string | null
}

export interface Todo extends Base {
  fechaLimite: string | null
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
  importar: (origen: string, filas: FilaPlan[], simular: boolean) =>
    api.post('/admin/ops/importar', { origen, filas, simular }).then(unwrap) as Promise<ResultadoImportacion>,
  rocks:  crud<Rock>('rocks'),
  issues: crud<Issue>('issues'),
  todos:  crud<Todo>('todos'),
}
