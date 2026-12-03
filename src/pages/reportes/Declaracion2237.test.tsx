import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import dayjs from 'dayjs'

/**
 * El reporte de la declaración de IVA, dibujado entero.
 *
 * Es un facsímil del formulario 2237 del SAT: cada sección y cada renglón tienen
 * que aparecer donde el contador los espera, porque lo compara contra el
 * formulario oficial antes de presentar. Al sacar las filas fuera de la página
 * para arreglar la pérdida de foco se tocó cómo se arma ese dibujo, así que aquí
 * queda anotado lo que debe verse.
 */

// El período lo elige la pantalla con el mes de HOY: una declaración fija se
// quedaba huérfana al cambiar de mes (el 1 de octubre dejó de encontrar la de
// septiembre y no dibujaba el formulario).
const HOY = dayjs()

const DECLARACION = {
  id: 'decl-1', mes: HOY.month() + 1, anio: HOY.year(), status: 'borrador',
  baseVentas: 10000, ivaDebitoFiscal: 1200,
  baseCompras: 4000, ivaCreditoFiscal: 480,
  ivaNeto: 720, retencionIva: 0, polizaId: null,
  updatedAt: '2026-09-16T00:00:00.000Z',
  snapshot: {
    notasCredito: { emitidas: 0, recibidas: 0 },
    // Con exportación: la empresa vende 10,000 local y exporta 2,500 (secciones 4 y 6)
    ventasDesglose:  { bienes: { base: 10000, iva: 1200 }, exportacion: { base: 2500, iva: 0 } },
    comprasDesglose: { bienes: { base: 4000,  iva: 480 } },
  },
  ventasDesglose:  { bienes: { base: 10000, iva: 1200 } },
  comprasDesglose: { bienes: { base: 4000,  iva: 480 } },
}

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))

vi.mock('../../store/companyStore', () => ({
  useCompanyStore: (selector: (s: unknown) => unknown) =>
    selector({ activeCompany: { taxId: '4677003-9', legalName: 'GMARK, S.A.' } }),
}))

vi.mock('../../api/reportes', () => ({
  getDeclaracionesIva:     vi.fn(async () => [DECLARACION]),
  generarBorradorIva:      vi.fn(async () => DECLARACION),
  generarPolizaBorradorIva: vi.fn(async () => DECLARACION),
  marcarIvaPresentada:     vi.fn(async () => DECLARACION),
  actualizarDeclaracionIva: vi.fn(async () => DECLARACION),
  sincronizarEstadoIva:    vi.fn(async () => DECLARACION),
}))

const { default: Declaracion2237 } = await import('./Declaracion2237')

describe('Declaración 2237 en pantalla', () => {
  let contenedor: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    contenedor = document.createElement('div')
    document.body.appendChild(contenedor)
    root = createRoot(contenedor)
    await act(async () => { root.render(<Declaracion2237 />) })
  })

  afterEach(() => {
    act(() => root.unmount())
    contenedor.remove()
  })

  const texto = () => contenedor.textContent ?? ''
  // Solo las del formulario: fuera de la tabla están los selectores de mes y año
  /**
   * Las casillas de CIFRAS. La de «¿Realiza operaciones de exportación?» no
   * cuenta: no es un importe sino la pregunta que abre los cuadros 4 y 6, y
   * se contesta sin entrar a corregir valores — obligar a editar importes
   * para contestarla dejaba al usuario sin forma de ver el cuadro 6.
   */
  const casillas = () => contenedor.querySelectorAll('tbody input:not([type="checkbox"])')

  it('trae las secciones numeradas del formulario del SAT', () => {
    for (const seccion of [
      '1. NIT DEL CONTRIBUYENTE',
      '2. PERÍODO DE IMPOSICIÓN',
      '3. DÉBITO FISCAL POR OPERACIONES LOCALES',
      '4. DÉBITO FISCAL POR OPERACIONES DE EXPORTACIÓN',
      '5. CRÉDITO FISCAL POR OPERACIONES LOCALES',
      '6. CRÉDITO FISCAL POR OPERACIONES DE EXPORTACIÓN',
      '7. DETERMINACIÓN DEL CRÉDITO FISCAL O IMPUESTO A PAGAR',
      '8. INDICADORES COMERCIALES',
      '9.1 CANTIDAD DE OPERACIONES REALIZADAS',
      '9.2 MONTO DE OPERACIONES REALIZADAS',
      '11. ACCESORIOS',
    ]) {
      expect(texto()).toContain(seccion)
    }
  })

  it('identifica a la empresa y el período', () => {
    const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO',
      'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE']
    expect(texto()).toContain('4677003-9')
    expect(texto()).toContain('GMARK, S.A.')
    expect(texto()).toContain(MESES[HOY.month()])
    expect(texto()).toContain(String(HOY.year()))
  })

  it('dibuja los renglones de débito y de crédito', () => {
    expect(texto()).toContain('Ventas gravadas (bienes)')
    expect(texto()).toContain('Exportaciones')
    expect(texto()).toContain('Servicios adquiridos')
    expect(texto()).toContain('Compras de combustibles')
    expect(texto()).toContain('Importaciones de Centroamérica y del resto del mundo')
  })

  // Número exacto a propósito: si alguien pierde o duplica un renglón al tocar
  // el reporte, esto lo dice en vez de dejarlo pasar.
  // 68 desde que el formulario lleva la casilla «¿Realiza operaciones de
  // exportación y/o transferencia?», que es la que habilita los cuadros 4 y 6.
  // 94 desde que los cuadros 4, 6 y 7 están completos contra el formulario
  // oficial: el 4 con sus seis destinos y sus dos débitos, el 6 espejando al 5
  // más el remanente por exportaciones, y el 7 separando locales de
  // exportación y con el bloque entero de retenciones.
  it('cuenta los renglones que espera el formulario', () => {
    expect(contenedor.querySelectorAll('tbody tr').length).toBe(95)
  })

  /**
   * El total de exportación que el sistema calcula de los libros.
   *
   * La categoría `exportacion` se usaba para el débito, la base y el factor
   * de proporcionalidad, pero no se dibujaba en ninguna parte. Las
   * exportaciones de LUUM caían ahí —Q140,487.31— y el cuadro 4 salía en
   * ceros: el monto estaba calculado y no había dónde verlo.
   */
  it('el cuadro 4 muestra el total de exportación que calcula el sistema', () => {
    expect(texto()).toContain('Exportaciones (total que calcula el sistema)')
  })

  /**
   * Las compras que dan crédito por exportación, cada una con su código.
   *
   * Existían en el Libro de Compras pero en la declaración caían en las
   * casillas LOCALES: el formulario no tenía dónde ponerlas y el servicio
   * ignoraba cualquier columna que no estuviera en una lista escrita en el
   * código.
   */
  it('el cuadro 6 trae las tres casillas de compras de exportación', () => {
    for (const codigo of ['RG-C09', 'RG-C10', 'RG-C11']) {
      expect(texto()).toContain(codigo)
    }
    expect(texto()).toContain('Sumatoria de las columnas BASE y CRÉDITOS')
  })

  /**
   * La casilla del 2237 que habilita los cuadros 4 y 6.
   *
   * Quien no exporta no debe verlos: le salían siempre, en ceros, ocupando
   * media hoja de una declaración que no los lleva.
   */
  it('trae la casilla de exportación, marcada porque este período exportó', () => {
    expect(texto()).toContain('¿Realiza operaciones de exportación y/o transferencia?')
    expect(texto()).toContain('Se habilitan los cuadros 4 y 6')
  })

  it('muestra los totales calculados a partir del desglose', () => {
    expect(texto()).toContain('IMPUESTO A PAGAR')
    expect(texto()).toContain('TOTAL A PAGAR')
    expect(texto()).toContain('10,000.00')   // base de débitos
    expect(texto()).toContain('1,200.00')    // débito fiscal
  })

  // La exportación es exenta: reporta base sin débito, y el crédito del mes que le
  // corresponde sale por proporcionalidad (el que se pide en devolución, Art. 23).
  it('reporta la exportación aparte de lo local, con su factor y su crédito', () => {
    // El cuadro 4 pide el destino: Centroamérica, resto del mundo o FYDUCA.
    expect(texto()).toContain('Exportaciones a Centro América')
    expect(texto()).toContain('Exportaciones al resto del mundo')
    expect(texto()).toContain('20.00%')      // 2,500 ÷ 12,500
    expect(texto()).toContain('96.00')       // 480 de crédito × 20%
    expect(texto()).toContain('2,500.00')    // base de la sección 4
    expect(texto()).toContain('10,000.00')   // la sección 3 queda solo con lo local
  })

  it('en modo lectura no ofrece ninguna casilla de captura', () => {
    expect(casillas().length).toBe(0)
  })

  /** Pero la casilla de exportación sí se puede contestar siempre. */
  it('la casilla de exportación se puede marcar sin entrar a editar', () => {
    const check = contenedor.querySelector('tbody input[type="checkbox"]') as HTMLInputElement
    expect(check).not.toBeNull()
    expect(check.disabled).toBe(false)
  })

  /**
   * Descargar el borrador en PDF.
   *
   * El contador compara la hoja contra el formulario oficial antes de
   * presentar, y la archiva. Lo que se imprime tiene que ser el FORMULARIO: si
   * se cuela el encabezado de la pantalla, el selector de período o la botonera,
   * la hoja deja de parecerse al 2237.
   */
  describe('la descarga en PDF', () => {
    it('ofrece el botón', () => {
      expect(texto()).toContain('Descargar PDF')
    })

    it('abre el diálogo de impresión del navegador', () => {
      const imprimir = vi.fn()
      const original = window.print
      window.print = imprimir

      const boton = [...contenedor.querySelectorAll('button')]
        .find(b => (b.textContent ?? '').includes('Descargar PDF'))
      expect(boton).toBeDefined()

      act(() => { boton!.click() })
      expect(imprimir).toHaveBeenCalled()

      window.print = original
    })

    /** El área que va al papel, marcada para que el CSS de impresión la respete. */
    it('el formulario es el área que se imprime', () => {
      expect(contenedor.querySelector('#formulario-2237')).not.toBeNull()
    })

    /**
     * Lo que NO va al papel. El formulario ya trae su título, el NIT, la
     * empresa y el período: repetirlos arriba desfigura la hoja.
     */
    it('el encabezado de pantalla y el selector quedan fuera del papel', () => {
      const fuera = [...contenedor.querySelectorAll('.no-imprimir')]
      expect(fuera.length).toBeGreaterThanOrEqual(2)

      const textoFuera = fuera.map(e => e.textContent ?? '').join(' ')
      expect(textoFuera).toContain('Período')
      expect(textoFuera).toContain('Declaración IVA — SAT Formulario 2237')
    })

    it('el formulario mismo NO está marcado como excluido', () => {
      const form = contenedor.querySelector('#formulario-2237')
      expect(form?.closest('.no-imprimir')).toBeNull()
    })
  })

  describe('al entrar en modo edición', () => {
    beforeEach(() => {
      const boton = [...contenedor.querySelectorAll('button')]
        .find(b => b.textContent?.includes('Editar valores'))!
      act(() => { boton.click() })
    })

    it('abre las casillas de captura de los renglones editables', () => {
      expect(casillas().length).toBeGreaterThan(20)
    })

    it('avisa de qué renglones se pueden tocar', () => {
      expect(texto()).toContain('modifique los valores resaltados en amarillo')
      expect(texto()).toContain('▼')
    })

    it('las secciones siguen en su sitio', () => {
      expect(texto()).toContain('3. DÉBITO FISCAL POR OPERACIONES LOCALES')
      expect(texto()).toContain('Ventas gravadas (bienes)')
    })
  })

  /**
   * Los tres remanentes del formulario, cada uno en su casilla.
   *
   * El servidor los calcula del saldo de su cuenta al cierre del mes anterior
   * —125001 local, 125002 exportación, 125005 retenciones— y antes solo uno
   * llegaba a la pantalla: los otros dos no tenían dónde mostrarse.
   */
  it('tiene las tres casillas de remanente', () => {
    expect(texto()).toContain('Remanente de crédito fiscal del período anterior')
    expect(texto()).toContain('Remanente de crédito fiscal del período anterior por exportaciones')
    expect(texto()).toContain('Remanente de retenciones del IVA del período anterior')
  })

  /** El cuadro 4, completo contra el formulario oficial. */
  it('el cuadro 4 trae los seis destinos y los dos débitos', () => {
    for (const renglon of [
      'Exportaciones a Centro América',
      'Exportaciones al resto del mundo',
      'Transferencias con FYDUCA',
      'Sumatoria de la columna Operaciones de Exportación y Transferencia',
      'Total crédito fiscal recibido Régimen Especial',
      'Débito facturas especiales emitidas por exportadores',
      'Total determinación del débito Fiscal',
    ]) expect(texto()).toContain(renglon)
  })

  /** El cuadro 6 espeja al 5, que es lo que pide la SAT. */
  it('el cuadro 6 espeja los renglones del cuadro 5', () => {
    for (const renglon of [
      'Importaciones de Centro América',
      'Adquisiciones con FYDUCA',
      'Importaciones del resto del mundo',
      '(-) Retenciones practicadas por exportadores',
    ]) expect(texto()).toContain(renglon)
  })

  /** Y el cuadro 7 separa locales de exportación en cada determinación. */
  it('el cuadro 7 separa lo local de la exportación', () => {
    expect(texto()).toContain('IMPUESTO TOTAL DETERMINADO (Débitos > Créditos) Operaciones locales')
    expect(texto()).toContain('IMPUESTO TOTAL DETERMINADO (Débitos > Créditos) Operaciones de exportación')
    expect(texto()).toContain('(-) Acreditamiento en cuenta bancaria del remanente de retención de IVA')
  })
})

