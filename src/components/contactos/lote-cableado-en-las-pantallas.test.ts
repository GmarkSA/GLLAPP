import { describe, it, expect } from 'vitest'

/**
 * El lote está cableado en LAS DOS pantallas, y a la misma selección.
 *
 * El componente ya se prueba por su cuenta —`actualizar-en-lote.test.tsx`
 * renderiza el modal y comprueba qué sale a la red—. Lo que esa prueba no ve
 * es si la pantalla le pasa la selección correcta: con `rowSelection` colgado
 * de un estado y el botón leyendo otro, las casillas se marcan y el lote sale
 * vacío. Y es el tipo de olvido que pasa en una de las dos pantallas y no en
 * la otra.
 *
 * Se mira el código porque montar estos listados completos pide una docena de
 * respuestas de API que no prueban nada de esto.
 */

const ARCHIVOS = import.meta.glob(
  '../../pages/{compras/proveedores,ventas/clientes}/*Page.tsx',
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>

const fuente = (nombre: string): string =>
  ARCHIVOS[Object.keys(ARCHIVOS).find(k => k.endsWith(nombre))!]

const PANTALLAS = [
  { nombre: 'proveedores', archivo: 'ProveedoresPage.tsx', permiso: 'compras:proveedores:update', recarga: 'fetchVendors' },
  { nombre: 'clientes',    archivo: 'ClientesPage.tsx',    permiso: 'ventas:clientes:update',     recarga: 'fetchCustomers' },
]

describe.each(PANTALLAS)('el listado de $nombre', ({ archivo, permiso, recarga }) => {
  const FUENTE = fuente(archivo)

  it('existe y se pudo leer', () => {
    expect(FUENTE?.length ?? 0).toBeGreaterThan(1000)
  })

  it('tiene casillas de selección', () => {
    expect(FUENTE).toContain('rowSelection')
    expect(FUENTE).toContain('selectedRowKeys: marcados')
  })

  /** El cable que importa: la tabla y el botón leen el MISMO estado. */
  it('el botón recibe lo que la tabla marcó', () => {
    expect(FUENTE).toContain('ActualizarContactosEnLote')
    expect(FUENTE).toContain('ids={marcados}')
  })

  it('al terminar limpia la selección y recarga', () => {
    expect(FUENTE).toContain(`onHecho={() => { setMarcados([]); ${recarga}() }}`)
  })

  /**
   * Y escribe en la ficha, así que no lo ve quien solo puede consultar —a
   * diferencia de exportar, que es consulta.
   */
  it('pide permiso de actualizar, no solo de leer', () => {
    expect(FUENTE).toContain(`can('${permiso}')`)
  })

  /**
   * La selección sobrevive a cambiar de página: el listado pagina de 20 en 20
   * y sin esto marcar en dos páginas perdería la primera sin avisar.
   */
  it('la selección sobrevive al paginar', () => {
    expect(FUENTE).toContain('preserveSelectedRowKeys: true')
  })
})
