import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'

/**
 * El botón de exportar, puesto en las dos pantallas.
 *
 * Lo que vigila esto no es el contenido de la hoja —eso lo cubre
 * `hojaDeContactos.test.ts`— sino el cableado, que es donde estaba el riesgo:
 *
 *  1. Que el Excel traiga TODAS las páginas y no las veinte que se ven. El
 *     listado pagina de veinte en veinte; exportar la página sería exportar
 *     una muestra sin avisar.
 *  2. Que respete los filtros puestos, que en proveedores se aplican en el
 *     navegador y en clientes en el servidor. Son dos caminos distintos y cada
 *     pantalla trae su lista por el suyo.
 *  3. Que el botón lo vea quien solo consulta. La única descarga que existía
 *     —la plantilla de carga— está detrás del permiso de crear.
 */

const PROVEEDORES = [
  { id: 'v1', vendorNumber: 'PRO-00001', name: 'ALFA', taxId: '111', status: 'active',  balance: 100 },
  { id: 'v2', vendorNumber: 'PRO-00002', name: 'BETA', taxId: '222', status: 'inactive', balance: 200 },
]

const CLIENTES = [
  { id: 'c1', customerNumber: 'CLI-00001', name: 'UNO', taxId: '333', status: 'active', balance: 300 },
]

const getVendors   = vi.fn(async (_p?: any) => ({ data: PROVEEDORES, total: PROVEEDORES.length }))
const getCustomers = vi.fn(async (_p?: any) => ({ data: CLIENTES,    total: CLIENTES.length }))
const writeFile    = vi.fn()

vi.mock('../../api/contactos', async (original) => ({
  ...(await original<any>()),
  getVendors:    (p?: any) => getVendors(p),
  getCustomers:  (p?: any) => getCustomers(p),
  deleteVendor:  vi.fn(),
  deleteCustomer: vi.fn(),
}))

vi.mock('../../api/catalogo', async (original) => ({
  ...(await original<any>()),
  getAccounts: vi.fn(async () => [{ id: 'a1', code: '211001', name: 'Proveedores locales' }]),
}))

vi.mock('../../api/impuestos', async (original) => ({
  ...(await original<any>()),
  getTaxes: vi.fn(async () => [{ id: 't1', code: 'IVA12', name: 'IVA 12%' }]),
}))

/** Solo lectura: el usuario de esta prueba no puede crear ni editar. */
vi.mock('../../auth/can', () => ({
  useCan: () => (permiso: string) => permiso.endsWith(':read'),
}))

vi.mock('xlsx', async (original) => ({
  ...(await original<any>()),
  utils: (await original<any>()).utils,
  writeFile: (...args: any[]) => writeFile(...args),
}))

describe('exportar los datos maestros desde el listado', () => {
  let div: HTMLDivElement
  let root: Root

  beforeEach(() => {
    getVendors.mockClear(); getCustomers.mockClear(); writeFile.mockClear()
    div = document.createElement('div')
    document.body.appendChild(div)
    root = createRoot(div)
  })

  afterEach(() => {
    act(() => { root.unmount() })
    div.remove()
    document.body.querySelectorAll(':scope > div').forEach(e => e.remove())
  })

  const dibujar = async (ruta: string) => {
    const { default: Pagina } = await import(/* @vite-ignore */ ruta)
    await act(async () => { root.render(<MemoryRouter><Pagina /></MemoryRouter>) })
    await act(async () => { await new Promise(r => setTimeout(r, 120)) })
  }

  const botonExportar = () =>
    [...document.body.querySelectorAll<HTMLButtonElement>('button')]
      .find(b => (b.textContent ?? '').includes('Exportar'))

  /**
   * Abrir el panel de filtros avanzados y escribir en uno de sus campos.
   *
   * Se busca el campo por su `placeholder` porque es lo único estable entre las
   * dos pantallas: una rotula el NIT «NIT» y la otra «12345678...».
   */
  const filtrarPor = async (placeholder: string, valor: string) => {
    const filtros = [...document.body.querySelectorAll<HTMLButtonElement>('button')]
      .find(b => (b.textContent ?? '').includes('Filtros'))
    expect(filtros, 'no está el botón de filtros').toBeTruthy()
    await act(async () => { filtros!.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 150)) })

    const campo = [...document.body.querySelectorAll<HTMLInputElement>('input')]
      .find(i => i.placeholder === placeholder)
    expect(campo, `no se encontró el campo «${placeholder}»`).toBeTruthy()
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(campo, valor)
      campo!.dispatchEvent(new Event('input', { bubbles: true }))
    })

    const aplicar = [...document.body.querySelectorAll<HTMLButtonElement>('button')]
      .find(b => (b.textContent ?? '').trim().startsWith('Aplicar'))
    expect(aplicar, 'no está el botón de aplicar').toBeTruthy()
    await act(async () => { aplicar!.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 150)) })
  }

  const pulsarExportar = async () => {
    const boton = botonExportar()
    expect(boton, 'no está el botón de exportar').toBeTruthy()
    await act(async () => { boton!.click() })
    await act(async () => { await new Promise(r => setTimeout(r, 150)) })
  }

  for (const [nombre, ruta, traer, archivo] of [
    ['proveedores', './../../pages/compras/proveedores/ProveedoresPage', getVendors,   'Proveedores'],
    ['clientes',    './../../pages/ventas/clientes/ClientesPage',        getCustomers, 'Clientes'],
  ] as const) {
    describe(nombre, () => {
      it('el botón está a la vista aunque el usuario solo pueda consultar', async () => {
        await dibujar(ruta)
        expect(botonExportar()).toBeTruthy()
        // Y la plantilla de carga, que sí pide permiso de crear, no está.
        expect(document.body.textContent).not.toContain('Descargar plantilla')
      })

      it('pide todas las páginas, no las veinte que se ven', async () => {
        await dibujar(ruta)
        traer.mockClear()
        await pulsarExportar()

        expect(traer, 'no se volvió a pedir la lista completa').toHaveBeenCalled()
        const params = traer.mock.calls.at(-1)?.[0] ?? {}
        expect(params.limit, 'se exportó con el límite de la página').toBeGreaterThan(20)
        expect(params.page, 'se exportó una sola página').toBeUndefined()
      })

      it('escribe el Excel con el nombre del módulo y la fecha', async () => {
        await dibujar(ruta)
        await pulsarExportar()

        expect(writeFile).toHaveBeenCalledTimes(1)
        const [libro, nombreArchivo] = writeFile.mock.calls[0]
        expect(String(nombreArchivo)).toMatch(
          new RegExp(`^${archivo} \\d{2}-\\d{2}-\\d{4}\\.xlsx$`))
        expect(libro.SheetNames).toContain(archivo)
      })
    })
  }

  /**
   * En proveedores el filtro se aplica en el navegador, así que la hoja tiene
   * que salir filtrada igual que la tabla: sin esto, el Excel traería los dos
   * aunque la pantalla muestre uno.
   */
  it('proveedores: el filtro de la pantalla también filtra el Excel', async () => {
    await dibujar('./../../pages/compras/proveedores/ProveedoresPage')
    await filtrarPor('NIT', '222')
    await pulsarExportar()

    const [libro] = writeFile.mock.calls[0]
    const hoja = libro.Sheets['Proveedores']
    const texto = JSON.stringify(hoja)
    expect(texto, 'el Excel se llevó al proveedor que la pantalla filtró').not.toContain('ALFA')
    expect(texto).toContain('BETA')
  })

  /** En clientes el filtro viaja al servidor: se comprueba que lo haga. */
  it('clientes: el filtro se le pide al servidor', async () => {
    await dibujar('./../../pages/ventas/clientes/ClientesPage')
    await filtrarPor('12345678...', '333')
    getCustomers.mockClear()
    await pulsarExportar()

    const params = getCustomers.mock.calls.at(-1)?.[0] ?? {}
    expect(params.filterTaxId, 'el Excel ignoró el filtro de la pantalla').toBe('333')
    expect(params.limit).toBeGreaterThan(20)
  })

  it('sin resultados no se escribe ningún archivo', async () => {
    getVendors.mockImplementation(async () => ({ data: [], total: 0 }))
    await dibujar('./../../pages/compras/proveedores/ProveedoresPage')
    await pulsarExportar()
    expect(writeFile).not.toHaveBeenCalled()
    getVendors.mockImplementation(async () => ({ data: PROVEEDORES, total: PROVEEDORES.length }))
  })
})
