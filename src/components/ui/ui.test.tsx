import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { PageHeader, EstadoPunto, EtiquetaNeutra, TarjetaResumen, TablaLista, EstadoError, mensajeDeError, tonoDeColor, Etiqueta } from '.'
import { colors, colorDeTono } from '../../styles/theme'

/**
 * Las piezas del estándar de diseño («neutra»): de ellas sale el aspecto de
 * cada pantalla, así que lo que aquí se prueba se ve en toda la app.
 */
describe('mensajeDeError', () => {
  const conCuerpo = (data: unknown) => ({ response: { data } })

  it('muestra el mensaje anidado del filtro de errores del backend', () => {
    expect(mensajeDeError(conCuerpo({ error: { message: 'El NIT ya existe' } }), 'No se pudo guardar')).toBe('El NIT ya existe')
  })

  it('muestra el mensaje plano y une las listas de validación', () => {
    expect(mensajeDeError(conCuerpo({ message: 'Sin permiso' }), 'x')).toBe('Sin permiso')
    expect(mensajeDeError(conCuerpo({ message: ['nombre es obligatorio', 'nit no es válido'] }), 'x'))
      .toBe('nombre es obligatorio · nit no es válido')
  })

  it('usa el respaldo cuando el servidor no dice nada útil', () => {
    expect(mensajeDeError(new Error('Network Error'), 'No se pudo guardar la factura')).toBe('No se pudo guardar la factura')
    expect(mensajeDeError(conCuerpo({ message: 'Bad Request' }), 'No se pudo guardar')).toBe('No se pudo guardar')
    expect(mensajeDeError(undefined, 'No se pudo cargar')).toBe('No se pudo cargar')
  })
})

describe('tonoDeColor (paso de <Tag color> al estilo neutra)', () => {
  it('verde, naranja y rojo pasan a punto; lo demás queda gris', () => {
    expect(tonoDeColor('success')).toBe('bien')
    expect(tonoDeColor(colors.success)).toBe('bien')
    expect(tonoDeColor('gold')).toBe('atencion')
    expect(tonoDeColor(colors.accent)).toBe('atencion')
    expect(tonoDeColor('volcano')).toBe('alerta')
    expect(tonoDeColor(colors.danger)).toBe('alerta')
    expect(tonoDeColor('blue')).toBeNull()
    expect(tonoDeColor(colors.action)).toBeNull()
    expect(tonoDeColor(undefined)).toBeNull()
  })
})

describe('componentes', () => {
  let cont: HTMLDivElement
  let root: Root
  beforeEach(() => { cont = document.createElement('div'); document.body.appendChild(cont); root = createRoot(cont) })
  afterEach(() => { act(() => root.unmount()); cont.remove() })
  const dibujar = (el: React.ReactNode) => act(() => root.render(<MemoryRouter>{el}</MemoryRouter>))

  it('el estado lleva su palabra en negro y el color solo en el punto', () => {
    dibujar(<EstadoPunto tono="alerta">Vencida</EstadoPunto>)
    const estado = cont.querySelector('[data-tono="alerta"]') as HTMLElement
    expect(estado.textContent).toBe('Vencida')
    expect(estado.style.color).toBe(hexARgb(colors.ink))
    const punto = estado.querySelector('[aria-hidden="true"]') as HTMLElement
    expect(punto.style.background).toBe(hexARgb(colorDeTono.alerta))
  })

  it('la etiqueta de tipo va gris claro, sin color propio', () => {
    dibujar(<EtiquetaNeutra>Super Admin</EtiquetaNeutra>)
    const el = cont.firstElementChild as HTMLElement
    expect(el.style.background).toBe(hexARgb(colors.neutralSoft))
  })

  it('el encabezado pone el ícono gris, la ruta y las acciones', () => {
    dibujar(
      <PageHeader
        icon={<span data-testid="icono">i</span>}
        title="Facturas"
        subtitle="Todas las facturas de venta"
        ruta={[{ titulo: 'Ventas', a: '/ventas' }, { titulo: 'Facturas' }]}
        actions={<button>Nueva factura</button>}
      />,
    )
    expect(cont.querySelector('h4')?.textContent).toBe('Facturas')
    expect(cont.textContent).toContain('Todas las facturas de venta')
    expect(cont.querySelector('a[href="/ventas"]')?.textContent).toBe('Ventas')
    const icono = cont.querySelector('[data-testid="icono"]')!.parentElement as HTMLElement
    expect(icono.style.color).toBe(hexARgb(colors.muted))
    expect(cont.querySelector('button')?.textContent).toBe('Nueva factura')
  })

  it('la tarjeta de resumen muestra la cifra y su detalle', () => {
    dibujar(<TarjetaResumen titulo="Pendientes" valor={12} detalle="3 vencidos" tono="atencion" />)
    expect(cont.textContent).toContain('Pendientes')
    expect(cont.textContent).toContain('12')
    expect(cont.textContent).toContain('3 vencidos')
  })

  it('la tabla sin filas dice qué falta', () => {
    dibujar(<TablaLista rowKey="id" dataSource={[]} columns={[{ title: 'Nombre', dataIndex: 'nombre' }]} vacio={{ titulo: 'Todavía no hay clientes' }} />)
    expect(cont.textContent).toContain('Todavía no hay clientes')
  })

  it('la etiqueta con estado conserva su ícono junto al punto', () => {
    dibujar(<Etiqueta color="processing" icon={<span data-testid="giro" />}>Procesando</Etiqueta>)
    expect(cont.querySelector('[data-tono="atencion"]')).not.toBeNull()
    expect(cont.querySelector('[data-testid="giro"]')).not.toBeNull()
    expect(cont.textContent).toContain('Procesando')
  })

  it('la etiqueta deja que un aviso largo se acomode en varias líneas', () => {
    dibujar(<Etiqueta color="default" style={{ whiteSpace: 'normal' }}>Las cuatro vistas suman el mismo total</Etiqueta>)
    const texto = [...cont.querySelectorAll('span')].find(s => s.style.whiteSpace === 'normal')!
    expect(texto.textContent).toBe('Las cuatro vistas suman el mismo total')
  })

  it('el error de carga ofrece reintentar', () => {
    let veces = 0
    dibujar(<EstadoError mensaje="No se pudieron cargar las facturas" onReintentar={() => { veces++ }} />)
    const boton = [...cont.querySelectorAll('button')].find(b => b.textContent?.includes('Reintentar'))!
    act(() => boton.click())
    expect(veces).toBe(1)
  })
})

function hexARgb(hex: string): string {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}
