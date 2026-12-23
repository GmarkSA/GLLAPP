import type { ReactNode } from 'react'
import ResponsiveTable, { type ResponsiveTableProps } from '../responsive/ResponsiveTable'
import { EstadoVacio } from './Estados'

export interface TablaDatosProps<T> extends ResponsiveTableProps<T> {
  /** Lo que se muestra cuando no hay filas. */
  vacio?: { titulo: ReactNode; descripcion?: ReactNode; accion?: ReactNode }
}

/**
 * La tabla de toda lista: la tabla responsiva con el estilo fijo del estándar
 * (encabezado gris claro, 25 filas por página, vacío con su frase y tarjeta en
 * teléfono si se le da `renderMobileCard`).
 *
 * Los montos van con `align: 'right'` en su columna; el número de documento,
 * como enlace; el estado, con <EstadoPunto>.
 */
export function TablaDatos<T extends object = Record<string, unknown>>({ vacio, pagination, locale, size, ...props }: TablaDatosProps<T>) {
  const paginacion = pagination === false
    ? false
    : { pageSize: 25, showSizeChanger: true, pageSizeOptions: [25, 50, 100], showTotal: (t: number) => `${t} en total`, ...(pagination ?? {}) }
  return (
    <ResponsiveTable<T>
      size={size ?? 'middle'}
      pagination={paginacion}
      locale={{ emptyText: <EstadoVacio titulo={vacio?.titulo ?? 'No hay registros'} descripcion={vacio?.descripcion} accion={vacio?.accion} />, ...(locale ?? {}) }}
      mobileEmptyText={vacio?.titulo}
      {...props}
    />
  )
}

/** Columna de monto: alineada a la derecha y con números tabulares. */
export const alinearMonto = { align: 'right' as const, className: 'gll-monto' }
