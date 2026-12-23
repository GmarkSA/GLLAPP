import { describe, it, expect } from 'vitest'

/**
 * La revaluación ya no muestra el «TC Histórico».
 *
 * Ese número salía de dividir el valor en libros entre el saldo en divisa, y
 * cuando la cuenta tuvo operaciones a tasas distintas no es ningún tipo de
 * cambio. En la cuenta de banco en dólares de LUUM salía en 13.764146 —de
 * dividir Q 2,271.91 entre USD 165.06— y hacía dudar de un ajuste que estaba
 * bien: el saldo en divisa es el del estado de cuenta y la revaluación lo
 * lleva al tipo de cambio de cierre, que es exactamente lo que debe hacer.
 *
 * Un traslado entre cuentas de distinta moneda no registra diferencial: los
 * dólares salen, los quetzales entran, y la diferencia la absorbe la
 * revaluación al cierre. Así que esas tasas mezcladas son normales y el
 * cociente que producen no significa nada.
 *
 * Lo que NO se podía perder era el aviso de la columna: cuando el valor en
 * libros nunca se convirtió —pólizas a 1 × 1— la ganancia de esa fila es la
 * diferencia contra un saldo mal anotado. Eso sigue, pegado al valor en
 * libros, que es donde está el problema.
 */

/** El fuente de la pantalla, leído como texto —igual que en los reportes—. */
const FUENTE = (Object.values(
  import.meta.glob('./AjusteMonedaListPage.tsx', { query: '?raw', import: 'default', eager: true }),
)[0] ?? '') as string

describe('la tabla de la revaluación', () => {
  it('ya no tiene la columna del tipo de cambio en libros', () => {
    expect(FUENTE).not.toContain("title: 'TC Histórico'")
  })

  it('conserva las columnas que sí se usan', () => {
    for (const columna of [
      'Monto USD', 'Valor Libro GTQ', 'TC Cierre',
      'Valor Revaluado GTQ', 'Gan. / Pérd. GTQ',
    ]) {
      expect(FUENTE, `se perdió la columna ${columna}`).toContain(`title: '${columna}'`)
    }
  })

  /**
   * El aviso detecta un error real —un saldo que nunca se convirtió— y el
   * backend se niega a publicar ese ajuste. Si se fuera con la columna, el
   * usuario lo descubriría al guardar.
   */
  describe('el aviso de las pólizas sin convertir', () => {
    it('sigue estando', () => {
      expect(FUENTE).toContain('r.sinConvertir')
      expect(FUENTE).toContain('nunca se convirtió a quetzales')
    })

    it('ahora va junto al valor en libros', () => {
      const desde = FUENTE.indexOf("title: 'Valor Libro GTQ'")
      const hasta = FUENTE.indexOf("title: 'TC Cierre'")
      expect(desde).toBeGreaterThan(0)
      expect(hasta).toBeGreaterThan(desde)
      expect(FUENTE.slice(desde, hasta)).toContain('r.sinConvertir')
    })

    it('y se sigue distinguiendo a simple vista', () => {
      const desde = FUENTE.indexOf("title: 'Valor Libro GTQ'")
      const hasta = FUENTE.indexOf("title: 'TC Cierre'")
      const bloque = FUENTE.slice(desde, hasta)
      expect(bloque).toMatch(/colors\.danger|#e5484d/)
      expect(bloque).toContain('⚠')
    })
  })

  it('el tipo de cambio de cierre se sigue mostrando: ese sí es uno', () => {
    expect(FUENTE).toContain("title: 'TC Cierre'")
    expect(FUENTE).toContain('fmtTC(')
  })
})
