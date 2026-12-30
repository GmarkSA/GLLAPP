import api from './axios'

const unwrap = (r: any) => r.data?.data ?? r.data

/**
 * Cierre de mes de la empresa activa y libros autorizados por la SAT.
 * - GET /contabilidad/cierre-del-mes: qué falta para cerrar un mes.
 * - /reportes/libros/*: rangos de folios autorizados y folios de cada mes impreso.
 * Cerrar el mes es el bloqueo de siempre (api/bloqueo-contable).
 */

export type ClavePaso = 'compras' | 'ventas' | 'partidas' | 'bancos' | 'cierre' | 'libros'
export type TipoLibro = 'libro-compras' | 'libro-ventas'

export interface PasoDeCierre {
  clave:         ClavePaso
  titulo:        string
  listo:         boolean
  antesDeCerrar: boolean
  falta:         string[]
  noLeido?:      boolean
}

export interface LibroDelMes {
  tipo:       TipoLibro
  nombre:     string
  folioDesde: number | null
  folioHasta: number | null
  paginas:    number | null
  generadoEn: string | null
}

export interface CierreDelMes {
  mes:             string
  inicio:          string
  fin:             string
  cerrado:         boolean
  listoParaCerrar: boolean
  pasos:           PasoDeCierre[]
  libros:          LibroDelMes[]
}

export interface RangoAutorizado {
  id:                number
  folioDesde:        number
  folioHasta:        number
  fechaHabilitacion: string | null
}

export interface AlertaFolios {
  nivel:            'rojo' | 'amarillo' | null
  mesesQueAlcanzan: number | null
}

export interface MesImpreso {
  periodo:    string
  folioDesde: number
  folioHasta: number
  paginas:    number
  generadoEn: string | null
}

export interface LibroAutorizado {
  tipo:             TipoLibro
  nombre:           string
  rangos:           RangoAutorizado[]
  ultimoFolio:      number
  siguienteFolio:   number
  /** Null si la empresa no ha registrado rangos. */
  restantes:        number | null
  promedioPorMes:   number | null
  alerta:           AlertaFolios
  ultimoMesImpreso: string | null
  meses:            MesImpreso[]
}

export interface FoliosDelMes {
  folioDesde: number
  folioHasta: number
  yaGenerado: boolean
  alcanza:    boolean
  conflicto:  string | null
  restantes?: number | null
  nombre:     string
}

export interface DatosRango {
  folioDesde:         number
  folioHasta:         number
  fechaHabilitacion?: string | null
}

export const cierreMesApi = {
  ver: (mes: string) =>
    api.get('/contabilidad/cierre-del-mes', { params: { mes } }).then(unwrap) as Promise<CierreDelMes>,
}

export const librosApi = {
  listar: () =>
    api.get('/reportes/libros/autorizados').then(unwrap) as Promise<{ libros: LibroAutorizado[] }>,
  agregar: (tipo: TipoLibro, datos: DatosRango) =>
    api.post('/reportes/libros/autorizados', { tipo, ...datos }).then(unwrap) as Promise<RangoAutorizado>,
  editar: (id: number, datos: DatosRango) =>
    api.put(`/reportes/libros/autorizados/${id}`, datos).then(unwrap) as Promise<RangoAutorizado>,
  quitar: (id: number) =>
    api.delete(`/reportes/libros/autorizados/${id}`).then(unwrap) as Promise<{ ok: true }>,
  folioDelMes: (tipo: TipoLibro, periodo: string, paginas: number) =>
    api.get('/reportes/libros/folio', { params: { tipo, periodo, paginas } }).then(unwrap) as Promise<FoliosDelMes>,
  registrarImpresion: (tipo: TipoLibro, periodo: string, paginas: number) =>
    api.post('/reportes/libros/impresion', { tipo, periodo, paginas }).then(unwrap) as Promise<FoliosDelMes>,
}
