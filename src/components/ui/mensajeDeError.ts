/**
 * El mensaje que el usuario debe ver cuando algo falla.
 *
 * Primero el que manda el servidor (el filtro del backend lo pone en
 * `data.error.message`; otras respuestas, en `data.message`, como texto o lista). Si no manda ninguno, el
 * respaldo que da la pantalla, que dice qué falló: «No se pudo guardar la
 * factura», nunca «Error al guardar» solo.
 */
export function mensajeDeError(err: unknown, respaldo: string): string {
  const e = err as {
    response?: { data?: { message?: unknown; error?: unknown } }
  } | null | undefined
  const data = e?.response?.data

  const comoTexto = (v: unknown): string | null => {
    if (typeof v === 'string' && v.trim()) return v.trim()
    if (Array.isArray(v)) {
      const partes = v.filter((x): x is string => typeof x === 'string' && x.trim() !== '')
      return partes.length ? partes.join(' · ') : null
    }
    return null
  }

  // El HttpExceptionFilter del backend lo anida en data.error.message;
  // otras respuestas lo traen en data.message.
  const delServidor =
    comoTexto((data?.error as { message?: unknown } | undefined)?.message) ??
    comoTexto(data?.message) ??
    (typeof data?.error === 'string' ? comoTexto(data.error) : null)

  // Los textos genéricos de HTTP («Bad Request», «Internal Server Error») no
  // le dicen nada al usuario: en su lugar va el respaldo.
  if (delServidor && !/^(bad request|internal server error|not found|forbidden|unauthorized)$/i.test(delServidor)) {
    return delServidor
  }
  return respaldo
}
