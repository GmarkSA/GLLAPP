import { useCallback, useState } from 'react'
import { useAuthStore } from '../../../store/authStore'

/**
 * Un filtro que se recuerda: cada persona encuentra sus filtros como los dejó
 * la última vez que abrió la pantalla. Se guarda en este navegador, por
 * persona, y no viaja al servidor.
 */
export function useFiltroGuardado<T>(clave: string, inicial: T): [T, (v: T) => void] {
  const usuario = useAuthStore(s => s.user?.id) ?? 'anonimo'
  const llave = `lucia.eos.${usuario}.${clave}`
  const [valor, setValor] = useState<T>(() => {
    try {
      const guardado = localStorage.getItem(llave)
      return guardado === null ? inicial : (JSON.parse(guardado) as T)
    } catch {
      return inicial
    }
  })
  const cambiar = useCallback((v: T) => {
    setValor(v)
    try {
      if (v === undefined || v === null) localStorage.removeItem(llave)
      else localStorage.setItem(llave, JSON.stringify(v))
    } catch { /* sin almacenamiento: el filtro solo dura mientras la pantalla está abierta */ }
  }, [llave])
  return [valor, cambiar]
}

/** Deja puesto un filtro de otra pantalla antes de abrirla (por ejemplo, «Mis to-dos» desde la portada). */
export function dejarFiltro(usuario: string | undefined, clave: string, valor: unknown) {
  try { localStorage.setItem(`lucia.eos.${usuario ?? 'anonimo'}.${clave}`, JSON.stringify(valor)) } catch { /* sin almacenamiento */ }
}
