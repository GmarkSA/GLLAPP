import { useEffect, useRef, useState } from 'react'
import { getExchangeRateForDate, tipoDeCambioOficial } from '../api/monedas'

export interface TasaDelDia {
  /** La tasa que se va a mandar: la cargada, o la que el usuario escribió. */
  tasa: number
  setTasa: (n: number) => void
  meta: { effectiveDate: string; source: string } | null
  cargando: boolean
  /**
   * true solo cuando hay una tasa usable para ESTA moneda y ESTA fecha.
   * Es lo que deben revisar los formularios antes de guardar.
   */
  cargada: boolean
}

/**
 * La tasa de Banguat del día de un cobro o un pago.
 *
 * Las dos pantallas de pagos tenían su propia copia de esto, y las dos
 * dejaban la tasa vieja puesta al cambiar la fecha: si la consulta del nuevo
 * día fallaba, el pago se guardaba con la tasa de otro día. Aquí, al cambiar
 * la fecha o la moneda, la tasa se borra primero; y una respuesta que llega
 * tarde, de una fecha que ya no es la elegida, se ignora.
 *
 * `fecha` va como YYYY-MM-DD. Sin `activa` (pago en quetzales) la tasa es 1.
 */
export function useTasaDelDia(moneda: string, fecha: string, activa: boolean): TasaDelDia {
  const [tasa, setTasaInterna] = useState(1)
  const [meta, setMeta] = useState<TasaDelDia['meta']>(null)
  const [cargando, setCargando] = useState(false)
  const [cargada, setCargada] = useState(!activa)
  const turno = useRef(0)

  useEffect(() => {
    const mio = ++turno.current
    setMeta(null)
    if (!activa) {
      setTasaInterna(1); setCargada(true); setCargando(false)
      return
    }
    setTasaInterna(0); setCargada(false); setCargando(true)
    getExchangeRateForDate(moneda, fecha)
      .then(r => {
        if (turno.current !== mio) return
        const t = tipoDeCambioOficial(r, 0)
        setTasaInterna(t)
        setCargada(t > 0)
        setMeta({ effectiveDate: r.effectiveDate, source: r.source })
      })
      .catch(() => { /* sin tasa: cargada se queda en false y el formulario lo dice */ })
      .finally(() => { if (turno.current === mio) setCargando(false) })
  }, [moneda, fecha, activa])

  /** Escribirla a mano cuenta como tasa cargada si es usable. */
  const setTasa = (n: number) => {
    turno.current++
    setCargando(false)
    setTasaInterna(n)
    setCargada(n > 0)
  }

  return { tasa, setTasa, meta, cargando, cargada }
}
