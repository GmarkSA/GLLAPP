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
export type AreaPendiente = 'libros' | 'bancos' | 'ventas' | 'compras' | 'formularios'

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

export const tableroClientesApi = {
  ver: (mes: string) =>
    api.get('/admin/ops/tablero-clientes', { params: { mes } }).then(unwrap) as Promise<TableroClientes>,
}

/** Nombre de un libro según su clave de folio («libro-diario» → «Libro diario»). */
export function nombreLibro(tipo: string): string {
  const t = tipo.replace(/[-_]+/g, ' ').trim()
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : tipo
}
