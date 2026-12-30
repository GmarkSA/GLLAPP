import { useCallback, useState } from 'react'
import { message } from 'antd'
import { librosApi, type FoliosDelMes, type TipoLibro } from '../../api/cierreMes'
import { mensajeDeError } from '../../components/ui'

/** Lo que conviene saber de los folios del mes, en una línea. Null si no hay nada que decir. */
export function avisoDeFolios(r: FoliosDelMes): { tipo: 'info' | 'warning' | 'error'; texto: string } | null {
  if (r.conflicto) return { tipo: 'error', texto: r.conflicto }
  if (!r.alcanza) return { tipo: 'error', texto: `Los folios autorizados no alcanzan para este mes (necesita del ${r.folioDesde} al ${r.folioHasta}). Registra el nuevo rango en Contabilidad › Cierre de mes.` }
  if (r.yaGenerado) return { tipo: 'info', texto: `Este mes ya se imprimió en los folios ${r.folioDesde} al ${r.folioHasta}: se reimprime con los mismos.` }
  if (r.restantes !== null && r.restantes !== undefined) return { tipo: 'info', texto: `Quedan ${r.restantes} folios autorizados antes de imprimir este mes.` }
  return null
}

/**
 * Folios del Libro de Compras o de Ventas de un mes. Ver el libro solo consulta
 * qué folios le tocan; al imprimir se guardan, y reimprimir el mismo mes da los
 * mismos. Si la persona escribe otro folio a mano, se imprime con ese y no se
 * guarda.
 */
export function useFoliosDelLibro(tipo: TipoLibro) {
  const [folioInicio, setFolioInicio] = useState(1)
  const [sugerido, setSugerido] = useState<number | null>(null)
  const [aviso, setAviso] = useState<ReturnType<typeof avisoDeFolios>>(null)

  const consultar = useCallback(async (periodo: string, paginas: number) => {
    try {
      const r = await librosApi.folioDelMes(tipo, periodo, paginas)
      setFolioInicio(r.folioDesde)
      setSugerido(r.folioDesde)
      setAviso(avisoDeFolios(r))
    } catch {
      setSugerido(null)
      setAviso(null)
    }
  }, [tipo])

  /** Guarda los folios antes de imprimir. Null si no se debe imprimir. */
  const confirmarImpresion = useCallback(async (periodo: string, paginas: number): Promise<{ folioInicio: number; folioFin: number } | null> => {
    if (sugerido === null || folioInicio !== sugerido) {
      message.warning('Se imprime con el folio que escribiste a mano. Lucía no lo guarda.')
      return { folioInicio, folioFin: folioInicio + paginas - 1 }
    }
    try {
      const r = await librosApi.registrarImpresion(tipo, periodo, paginas)
      setFolioInicio(r.folioDesde)
      setSugerido(r.folioDesde)
      setAviso(avisoDeFolios({ ...r, yaGenerado: true }))
      return { folioInicio: r.folioDesde, folioFin: r.folioHasta }
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudieron guardar los folios del libro'))
      return null
    }
  }, [tipo, sugerido, folioInicio])

  return { folioInicio, setFolioInicio, aviso, consultar, confirmarImpresion }
}
