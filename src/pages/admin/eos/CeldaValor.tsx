import { useRef, useState } from 'react'
import { InputNumber } from 'antd'
import type { Medible } from '../../../api/opsEos'
import { colors } from '../../../styles/theme'
import { cumpleMeta, etiquetaSemana, formatoValor } from './scorecard'

/**
 * Una celda del Scorecard: muestra el valor en verde o rojo según la meta y,
 * con un clic, deja escribirlo. Enter o salir de la celda guarda; Esc cancela.
 */
export function CeldaValor({ medible, semana, actual, onGuardar }: {
  medible: Medible
  semana: string
  actual: boolean
  onGuardar: (valor: number | null) => void
}) {
  const valor = medible.valores?.[semana]
  const [editando, setEditando] = useState(false)
  const [borrador, setBorrador] = useState<number | null>(valor ?? null)
  const cancelado = useRef(false)
  const cumple = cumpleMeta(valor, medible.regla, medible.meta)

  if (editando) {
    const terminar = () => {
      setEditando(false)
      if (cancelado.current) { cancelado.current = false; return }
      const nuevo = borrador === undefined ? null : borrador
      if ((nuevo ?? null) !== (valor ?? null)) onGuardar(nuevo)
    }
    return (
      <InputNumber
        autoFocus
        size="small"
        value={borrador}
        onChange={v => setBorrador(v === null ? null : Number(v))}
        onBlur={terminar}
        onPressEnter={terminar}
        onKeyDown={e => { if (e.key === 'Escape') { cancelado.current = true; (e.target as HTMLInputElement).blur() } }}
        style={{ width: '100%' }}
        aria-label={`Valor de ${medible.titulo}, semana del ${etiquetaSemana(semana)}`}
      />
    )
  }

  return (
    <button
      type="button"
      onClick={() => { setBorrador(valor ?? null); setEditando(true) }}
      aria-label={`${medible.titulo}, semana del ${etiquetaSemana(semana)}: ${valor ?? 'sin valor'}`}
      style={{
        width: '100%', minHeight: 30, border: actual && cumple === null ? `1px dashed ${colors.borderStrong}` : '1px solid transparent',
        borderRadius: 6, cursor: 'pointer', textAlign: 'right', padding: '4px 6px', fontVariantNumeric: 'tabular-nums',
        background: cumple === null ? 'transparent' : cumple ? colors.successSoft : colors.dangerSoft,
        color: cumple === false ? colors.danger : colors.ink, fontWeight: cumple === false ? 600 : 400,
      }}
    >
      {formatoValor(valor, medible.unidad) || (actual ? <span style={{ color: colors.muted2 }}>Anotar</span> : '')}
    </button>
  )
}

