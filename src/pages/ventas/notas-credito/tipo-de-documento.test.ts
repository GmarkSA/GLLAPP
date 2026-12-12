import { describe, it, expect } from 'vitest'
import {
  tipoPropuesto, puedeEmitirNCRE, tipoFinal, LIMITE_DIAS_NCRE,
} from './tipo-de-documento'

/**
 * Poder emitir una NOTA DE ABONO desde el módulo de Notas de Crédito.
 *
 * El formulario decidía el tipo con la regla de los 60 días y no dejaba
 * cambiarlo. Dentro del plazo siempre salía NCRE, aunque lo que hacía falta
 * fuera una Nota de Abono — que SAT admite y el libro espera con su tipo
 * NABN.
 *
 * La regla del plazo no cambia: sigue siendo lo que se propone. Lo que se
 * agrega es poder elegir.
 */
describe('el tipo de documento de una nota', () => {
  describe('lo que el sistema propone', () => {
    it('dentro del plazo propone NCRE', () => {
      expect(tipoPropuesto(10)).toBe('NCRE')
      expect(tipoPropuesto(LIMITE_DIAS_NCRE)).toBe('NCRE')
    })

    it('pasado el plazo propone NABN', () => {
      expect(tipoPropuesto(LIMITE_DIAS_NCRE + 1)).toBe('NABN')
      expect(tipoPropuesto(400)).toBe('NABN')
    })

    it('sin factura elegida, NCRE', () => {
      expect(tipoPropuesto(null)).toBe('NCRE')
      expect(tipoPropuesto(undefined)).toBe('NCRE')
    })
  })

  describe('lo que el usuario puede elegir', () => {
    it('dentro del plazo puede elegir NCRE', () => {
      expect(puedeEmitirNCRE(10)).toBe(true)
      expect(puedeEmitirNCRE(LIMITE_DIAS_NCRE)).toBe(true)
    })

    /** Fuera del plazo SAT la rechaza al certificar: mejor no ofrecerla. */
    it('pasado el plazo no puede elegir NCRE', () => {
      expect(puedeEmitirNCRE(LIMITE_DIAS_NCRE + 1)).toBe(false)
    })
  })

  describe('el tipo con el que se graba', () => {
    /** LO QUE SE PEDÍA: una Nota de Abono dentro del plazo. */
    it('dentro del plazo, si elige NABN se graba NABN', () => {
      expect(tipoFinal(10, 'NABN')).toBe('NABN')
    })

    it('si no elige nada, manda la regla', () => {
      expect(tipoFinal(10, null)).toBe('NCRE')
      expect(tipoFinal(200, null)).toBe('NABN')
    })

    it('elegir NCRE dentro del plazo se respeta', () => {
      expect(tipoFinal(10, 'NCRE')).toBe('NCRE')
    })

    /**
     * Y una NCRE elegida a mano no sobrevive a cambiar de factura: si la
     * nueva está fuera de plazo, vuelve a NABN.
     */
    it('una NCRE elegida a mano no pasa el plazo', () => {
      expect(tipoFinal(200, 'NCRE')).toBe('NABN')
    })
  })
})
