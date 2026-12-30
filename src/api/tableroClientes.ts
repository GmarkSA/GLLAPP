import api from './axios'
import type { Alerta, EstadoFormulario } from './formulariosSat'

const unwrap = (r: any) => r.data?.data ?? r.data

/**
 * Tablero de clientes del área Admin: una fila por empresa de cada cliente con
 * cómo van sus libros, bancos, DTE, facturas, folios y formularios SAT del mes.
 * Vive en /admin/ops/tablero-clientes y exige «Ops System» (admin.operaciones).
 * Solo lectura.
 */

export type Semaforo = 'verde' | 'amarillo' | 'rojo'
export type AreaPendiente = 'libros' | 'bancos' | 'ventas' | 'compras' | 'formularios' | 'folios'

/** Un libro con folios autorizados por la SAT registrados en Lucía. */
export interface LibroAutorizadoTablero {
  tipo:            string
  nombre:          string
  autorizadoHasta: number
  ultimoFolio:     number
  restantes:       number
  promedioPorMes:  number | null
  alerta:          { nivel: 'rojo' | 'amarillo' | null; mesesQueAlcanzan: number | null }
}

export interface PendienteTablero {
  nivel: 'amarillo' | 'rojo'
  area:  AreaPendiente
  texto: string
}

export interface ConteoDocumentos {
  dtePendientes:      number
  dteConError:        number
  facturasSinPartida: number
  facturasBorrador:   number
}

export interface EstadoContable {
  companyId:        string
  ultimoMesCerrado: string | null
  asientosBorrador: number
  ventas:           ConteoDocumentos
  compras:          ConteoDocumentos
  bancos:           { cuentasActivas: number; conciliadasHasta: string | null; cuentasSinConciliar: number }
  folios:           Array<{ tipo: string; anio: string; ultimoFolio: number; ultimaGeneracion: string | null }>
  /** Puede faltar si el servidor aún no tiene la etapa 6. */
  librosAutorizados?: LibroAutorizadoTablero[]
  noLeido:          string[]
}

export interface FormularioDelTablero {
  id:              string
  codigo:          string
  periodo:         string
  etiquetaPeriodo: string
  vence:           string
  estado:          EstadoFormulario
  nombreEstado:    string
  alerta:          Alerta
  diasHabiles:     number
}

export interface FilaTablero {
  tenantId:      string
  cliente:       string
  companyId:     string
  empresa:       string
  nit:           string | null
  responsableId: string | null
  semaforo:      Semaforo
  pendientes:    PendienteTablero[]
  estado:        EstadoContable
  formularios:   FormularioDelTablero[]
}

export interface TableroClientes {
  mes:     string
  hoy:     string
  resumen: { empresas: number; rojo: number; amarillo: number; verde: number }
  empresas: FilaTablero[]
}

export interface PasoDeCierre {
  clave:         'compras' | 'ventas' | 'partidas' | 'bancos' | 'cierre' | 'libros'
  titulo:        string
  listo:         boolean
  antesDeCerrar: boolean
  falta:         string[]
  noLeido?:      boolean
}

export interface CierreDeEmpresa {
  mes:             string
  cerrado:         boolean
  listoParaCerrar: boolean
  pasos:           PasoDeCierre[]
  empresa:         string
  cliente:         string
}

export interface TodosDeCierre {
  mes:           string
  responsableId: string
  fechaLimite:   string
  abiertos:      number
  hechos:        number
}

export const tableroClientesApi = {
  ver: (mes: string) =>
    api.get('/admin/ops/tablero-clientes', { params: { mes } }).then(unwrap) as Promise<TableroClientes>,
  /** Lista de cierre de una empresa (mes AAAA-MM). Solo lectura. */
  cierre: (tenantId: string, companyId: string, mes: string) =>
    api.get('/admin/ops/tablero-clientes/cierre', { params: { tenantId, companyId, mes } }).then(unwrap) as Promise<CierreDeEmpresa>,
  /** To-dos del EOS con lo que falta para cerrar ese mes. */
  crearTodosDeCierre: (tenantId: string, companyId: string, mes: string) =>
    api.post('/admin/ops/tablero-clientes/cierre/todos', { tenantId, companyId, mes }).then(unwrap) as Promise<TodosDeCierre>,
}

/** Nombre de un libro según su clave de folio («libro-diario» → «Libro diario»). */
export function nombreLibro(tipo: string): string {
  const t = tipo.replace(/[-_]+/g, ' ').trim()
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : tipo
}
