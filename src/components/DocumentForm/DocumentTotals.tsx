/**
 * DocumentTotals — Panel de resumen de totales estilo Zoho Books.
 *
 * Muestra:
 *  • Subtotal  (con nota "Impuesto incluido" cuando aplica)
 *  • Descuento (si lo hay)
 *  • Desglose por tipo de impuesto
 *  • Total de impuestos
 *  • Total del documento
 *
 * Reutilizable en: Factura de venta, Cotización, Factura proveedor, Orden de compra.
 */
import { Divider, Tag, Typography, InputNumber, Form } from 'antd'
import type { TaxBreakdownItem } from './LineItemsEditor'
import { esLocal, fmtQ, fmtMoneda, enQuetzales } from '../../utils/moneda'
import { colors } from '../../styles/theme'

const { Text } = Typography

interface DocumentTotalsProps {
  /** Suma de lineNet (base sin impuesto) */
  subtotal:       number
  /** Suma de lineTax (impuesto total) */
  taxAmount:      number
  /** Suma de lineTotal (precio pagado por el cliente) */
  total:          number
  /** true cuando al menos un ítem tiene IVA incluido */
  hasInclusive:   boolean
  /** Detalle por tipo de impuesto */
  taxBreakdown:   TaxBreakdownItem[]
  /** % de descuento global del encabezado */
  discountPercent?: number
  /** true = todos los impuestos son 0 (factura exenta) */
  isExenta?:      boolean
  /** Moneda para mostrar en el Total */
  currency?:      string
  /**
   * Tipo de cambio del documento. Cuando la moneda no es local y viene una
   * tasa, debajo del total aparece el equivalente en quetzales: es la cifra
   * que va a quedar en el mayor, y verla ANTES de guardar evita descubrir el
   * descuadre después.
   */
  exchangeRate?:  number
  /** Permite editar el descuento directamente en el panel */
  onDiscountChange?: (v: number) => void
  /** Mostrar el campo de descuento editable */
  showDiscountInput?: boolean
}

const fmtNum = (n: number, currency = 'GTQ') => fmtMoneda(n, currency)

const Row = ({ label, value, sub, danger, bold, large, muted }: {
  label: React.ReactNode
  value: React.ReactNode
  sub?:  React.ReactNode
  danger?: boolean
  bold?:   boolean
  large?:  boolean
  muted?:  boolean
}) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '5px 0' }}>
    <div>
      <Text
        style={{
          fontSize:   large ? 15 : 13,
          fontWeight: bold  ? 600  : 400,
          color:      muted ? colors.muted : undefined,
        }}
      >
        {label}
      </Text>
      {sub && (
        <div>
          <Text type="secondary" style={{ fontSize: 11 }}>{sub}</Text>
        </div>
      )}
    </div>
    <Text
      style={{
        fontSize:   large ? 15 : 13,
        fontWeight: bold  ? 600  : 400,
        color:      danger ? colors.danger : (bold ? colors.action : undefined),
        textAlign:  'right',
        minWidth:   90,
      }}
    >
      {value}
    </Text>
  </div>
)

export default function DocumentTotals({
  subtotal,
  taxAmount,
  total,
  hasInclusive,
  taxBreakdown,
  discountPercent = 0,
  isExenta        = false,
  currency        = 'GTQ',
  exchangeRate,
  onDiscountChange,
  showDiscountInput = false,
}: DocumentTotalsProps) {
  // ── Cálculos ──────────────────────────────────────────────────────────────
  // "Subtotal visible" = lo que el cliente ve como precio base
  //   • Inclusivo: total de líneas (precio ingresado, ya lleva IVA dentro)
  //   • Exclusivo: base sin impuesto
  const displaySubtotal = hasInclusive ? total : subtotal

  const discountAmt  = Math.round(displaySubtotal * (discountPercent / 100) * 100) / 100
  const netAfterDisc = displaySubtotal - discountAmt

  // Para el total final:
  //   • Inclusivo: ya está dentro → netAfterDisc
  //   • Exclusivo: netAfterDisc + impuestos
  const taxScaled  = hasInclusive
    ? (total > 0 ? Math.round((taxAmount / total) * netAfterDisc * 100) / 100 : 0)
    : (discountPercent > 0 ? Math.round(taxAmount * (1 - discountPercent / 100) * 100) / 100 : taxAmount)

  const grandTotal = hasInclusive ? netAfterDisc : netAfterDisc + taxScaled
  const displayTax  = isExenta ? 0 : taxScaled

  return (
    <div style={{ fontSize: 13 }}>

      {/* ── Subtotal ─────────────────────────────────────────────────────── */}
      <Row
        label="Subtotal"
        value={fmtNum(displaySubtotal, currency)}
        sub={hasInclusive ? '(Impuesto incluido)' : undefined}
        muted
      />

      {/* ── Descuento ────────────────────────────────────────────────────── */}
      {showDiscountInput && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0' }}>
          <Text style={{ fontSize: 13, color: colors.muted }}>Descuento (%)</Text>
          <InputNumber
            size="small"
            style={{ width: 100 }}
            min={0}
            max={100}
            step={1}
            precision={2}
            suffix="%"
            value={discountPercent}
            onChange={v => onDiscountChange?.(v ?? 0)}
          />
        </div>
      )}
      {!showDiscountInput && discountAmt > 0 && (
        <Row
          label={`Descuento (${discountPercent}%)`}
          value={`− ${fmtNum(discountAmt, currency)}`}
          danger
          muted
        />
      )}

      <Divider style={{ margin: '8px 0' }} />

      {/* ── Desglose por tipo de impuesto ────────────────────────────────── */}
      {!isExenta && taxBreakdown.length > 0 && (
        <>
          {taxBreakdown.map(t => {
            const scaledAmt = hasInclusive
              ? (total > 0 ? Math.round((t.amount / total) * netAfterDisc * 100) / 100 : 0)
              : (discountPercent > 0 ? Math.round(t.amount * (1 - discountPercent / 100) * 100) / 100 : t.amount)
            return (
              <div
                key={t.key}
                style={{
                  display:        'flex',
                  justifyContent: 'space-between',
                  alignItems:     'center',
                  padding:        '4px 0',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: 13, color: colors.muted }}>
                    {t.name}
                  </Text>
                  <Tag
                    color={colors.action}
                    style={{ fontSize: 10, padding: '0 5px', lineHeight: '18px', margin: 0 }}
                  >
                    {t.rate}%
                  </Tag>
                </div>
                <Text style={{ fontSize: 13, color: colors.muted }}>
                  {fmtNum(scaledAmt, currency)}
                </Text>
              </div>
            )
          })}

          {/* Total de impuestos */}
          <div style={{
            display:         'flex',
            justifyContent:  'space-between',
            alignItems:      'center',
            background:      colors.actionSoft,
            borderRadius:    6,
            padding:         '6px 10px',
            margin:          '6px 0',
            border:          `1px solid ${colors.border}`,
          }}>
            <Text style={{ fontSize: 12, color: colors.muted, fontWeight: 500 }}>
              Importe total de impuestos
            </Text>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: 600, color: colors.action }}>
                {displayTax.toLocaleString('es-GT', { minimumFractionDigits: 2 })}
              </Text>
              <Tag style={{ margin: 0, fontSize: 11 }}>{currency}</Tag>
            </div>
          </div>

          <Divider style={{ margin: '8px 0' }} />
        </>
      )}

      {isExenta && (
        <>
          <Row label="Impuesto" value="Exento (0%)" muted />
          <Divider style={{ margin: '8px 0' }} />
        </>
      )}

      {/* ── Total ────────────────────────────────────────────────────────── */}
      <div style={{
        display:        'flex',
        justifyContent: 'space-between',
        alignItems:     'center',
        background:     colors.action,
        borderRadius:   8,
        padding:        '12px 14px',
        marginTop:      4,
      }}>
        <Text style={{ color: colors.surface, fontWeight: 600, fontSize: 14 }}>
          Total ({currency})
        </Text>
        <Text style={{ color: colors.surface, fontWeight: 700, fontSize: 20 }}>
          {grandTotal.toLocaleString('es-GT', { minimumFractionDigits: 2 })}
        </Text>
      </div>

      {!esLocal(currency) && Number(exchangeRate) > 0 && (
        <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <Text type="secondary">Tipo de cambio</Text>
            <Text type="secondary" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {Number(exchangeRate).toFixed(6)}
            </Text>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <Text type="secondary">Equivalente en quetzales</Text>
            <Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>
              {fmtQ(enQuetzales(grandTotal, { currency, exchangeRate }))}
            </Text>
          </div>
        </div>
      )}
    </div>
  )
}
