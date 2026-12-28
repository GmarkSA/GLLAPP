import { useCallback, useEffect, useState } from 'react'
import { Button, Modal, Typography, message } from 'antd'
import { SwapOutlined } from '@ant-design/icons'
import {
  getTrasladosDetectados, confirmarTraslado, type TrasladoDetectado,
} from '../../api/bancos'
import type { BankTransaction } from '../../api/bancos'
import { colors } from '../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../components/ui'

const { Text } = Typography

const NAVY = colors.ink
const numeros = { fontVariantNumeric: 'tabular-nums' } as const

const fmt = (n: number) =>
  Number(n ?? 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const conMoneda = (n: number, moneda?: string) => {
  const m = String(moneda ?? 'GTQ').toUpperCase()
  return `${m === 'GTQ' ? 'Q' : m} ${fmt(n)}`
}

/**
 * «Esto es un traslado», dicho donde el usuario lo descubre.
 *
 * Un traslado se encuentra categorizando: aparece una línea «BBWEB Traslado de
 * fondo» y hay que decidir qué hacer con ella. Hubo una pantalla aparte para
 * verlos todos juntos y se quitó: nadie va a salirse de la cuenta que está
 * conciliando para buscarla, y quien no encuentra la opción categoriza la
 * línea a mano contra la cuenta del otro banco — que es justo lo que termina
 * contabilizando el traslado dos veces.
 *
 * Así que este es el único lugar donde se opera un traslado, y vive arriba de
 * todo en el panel de categorizar: si el movimiento que se está viendo tiene
 * contraparte en otra cuenta, se resuelve de un botón y no hay que elegir
 * ninguna cuenta contable. Desde cualquiera de los dos lados se registra el
 * mismo par.
 *
 * Si no la tiene, no se muestra nada: el panel sigue como siempre, y el
 * movimiento se categoriza como cualquier otro. Eso incluye los que comparten
 * referencia pero son ambiguos —tres líneas con el mismo número, por ejemplo—:
 * Lucía no los adivina y no estorba.
 */
export default function TrasladoEnCategorizacion({ transaction, onRegistrado }: {
  transaction: BankTransaction | null
  onRegistrado: () => void
}) {
  const [par, setPar] = useState<TrasladoDetectado | null>(null)
  const [guardando, setGuardando] = useState(false)

  const buscar = useCallback(async () => {
    setPar(null)
    if (!transaction?.id) return
    try {
      const r = await getTrasladosDetectados()
      const hallado = (r?.traslados ?? []).find(
        t => t.salida.id === transaction.id || t.entrada.id === transaction.id,
      )
      setPar(hallado ?? null)
    } catch {
      // Que no se pueda consultar no puede romper la categorización: el panel
      // sigue sirviendo para todo lo demás.
      setPar(null)
    }
  }, [transaction?.id])

  useEffect(() => { buscar() }, [buscar])

  if (!par) return null

  const esLaSalida = par.salida.id === transaction?.id
  const otraCuenta = esLaSalida ? par.cuentaDestino : par.cuentaOrigen
  const otroLado   = esLaSalida ? par.entrada : par.salida

  const registrar = () => {
    Modal.confirm({
      title: 'Registrar como traslado entre cuentas',
      width: 560,
      content: (
        <div style={{ fontSize: 13 }}>
          <p style={{ marginTop: 8 }}>
            Se enlazan <strong>las dos líneas que ya están importadas</strong> —esta y la de{' '}
            {otraCuenta.nombre}— y las dos quedan conciliadas con{' '}
            <strong>una sola póliza</strong>:
          </p>
          <div style={{ background: colors.neutralSoft, padding: 10, borderRadius: 6, ...numeros }}>
            <div>Debe &nbsp;<strong>{par.cuentaDestino.nombre}</strong> &nbsp; Q {fmt(par.montoEnQuetzales)}</div>
            <div>Haber <strong>{par.cuentaOrigen.nombre}</strong> &nbsp; Q {fmt(par.montoEnQuetzales)}</div>
          </div>
          {par.tipoDeCambio !== 1 && (
            <p style={{ marginTop: 10, marginBottom: 0 }}>
              Al tipo de cambio <strong>{par.tipoDeCambio.toFixed(6)}</strong>, que sale de esta
              misma operación —{conMoneda(par.entrada.amount, par.entrada.currency)} ÷{' '}
              {conMoneda(par.salida.amount, par.salida.currency)}— y no de Banguat. Por eso la
              póliza cuadra exacta y no se registra diferencial cambiario.
            </p>
          )}
        </div>
      ),
      okText: 'Registrar traslado',
      cancelText: 'Cancelar',
      onOk: async () => {
        setGuardando(true)
        try {
          await confirmarTraslado({ salidaId: par.salida.id, entradaId: par.entrada.id })
          message.success('Traslado registrado — las dos líneas quedaron conciliadas')
          onRegistrado()
        } catch (e: any) {
          message.error(mensajeDeError(e, 'No se pudo registrar el traslado'))
        } finally { setGuardando(false) }
      },
    })
  }

  return (
    <div
      data-traslado-detectado
      style={{
        border: `1px solid ${colors.action}`, borderRadius: 8, padding: 12,
        background: colors.neutralSoft, marginBottom: 14,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <SwapOutlined style={{ color: colors.action }} />
        <Text strong style={{ fontSize: 13 }}>
          Esto es un traslado {esLaSalida ? 'hacia' : 'desde'} {otraCuenta.nombre}
        </Text>
        <Etiqueta style={{ ...numeros, fontSize: 11, marginLeft: 'auto' }}>Ref. {par.referencia}</Etiqueta>
      </div>

      <div style={{ fontSize: 12, marginBottom: 8, lineHeight: 1.6 }}>
        <div>
          La otra cuenta tiene la contraparte de esta operación:{' '}
          <Text strong style={numeros}>
            {otroLado.type === 'credit' ? '+' : '−'} {conMoneda(otroLado.amount, otroLado.currency)}
          </Text>
          {par.diasDeDiferencia > 0 && (
            <Text type="secondary"> (acreditada {par.diasDeDiferencia} día(s) después)</Text>
          )}
        </div>
        {par.tipoDeCambio !== 1 && (
          <div>
            Tipo de cambio de la operación:{' '}
            <Text strong style={numeros}>{par.tipoDeCambio.toFixed(6)}</Text>
            <Text type="secondary"> — sale de los dos montos, no de Banguat</Text>
          </div>
        )}
      </div>

      <Button
        type="primary" block icon={<SwapOutlined />} loading={guardando} onClick={registrar}
      >
        Registrar como traslado
      </Button>

      <Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: 6 }}>
        No hace falta elegir cuenta contable: la póliza es banco contra banco, y la línea de la
        otra cuenta queda conciliada sola.
      </Text>
    </div>
  )
}
