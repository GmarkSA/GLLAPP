import { useState, useCallback, useEffect, useRef, memo } from 'react'
import {
  Table, Button, Input, InputNumber, Select, Tooltip, Tag, Typography, message,
} from 'antd'
import {
  PlusOutlined, DeleteOutlined, SearchOutlined, WarningOutlined, SwapOutlined,
} from '@ant-design/icons'
import { getProducts, getProduct, type Product } from '../../api/inventario'
import { getAccounts, type Account } from '../../api/catalogo'
import { getUnidadesActivas, type UnidadMedida } from '../../api/unidades-medida'
import type { Tax } from '../../api/impuestos'
import { montosDeLinea } from './montosDeLinea'
import { colors } from '../../styles/theme'
import { EstadoPunto, EtiquetaNeutra } from '../ui'

export interface LineItem {
  _key:          string
  productId?:    string
  description:   string
  unit?:         string
  quantity:      number
  unitPrice:     number
  discountPercent: number
  discountAmount?: number  // descuento en Q exacto (prioridad sobre el %) — facturas de compra
  taxPercent:    number
  taxId?:        string
  taxName?:      string    // nombre para agrupar en el desglose de totales
  taxInclusive?: boolean   // true = precio ya incluye el impuesto
  accountId?:    string
  projectId?:    string
  idpType?:      string    // tipo de combustible para IDP (super/regular/diesel…) — solo facturas de compra de combustible
  // stock info (UI only)
  stockOnHand?:    number
  isInventoriable?: boolean
  // computed
  lineNet:       number
  lineTax:       number
  lineTotal:     number
}

let _keySeq = 0
export const newLineItem = (overrides?: Partial<LineItem>): LineItem => {
  const item: LineItem = {
    _key:            String(++_keySeq),
    description:     '',
    quantity:        1,
    unitPrice:       0,
    discountPercent: 0,
    taxPercent:      0,      // sin impuesto hasta que se asigne uno de la lista de la empresa (antes: 12% fijo)
    taxInclusive:    true,   // Guatemala: por defecto IVA incluido
    lineNet:         0,
    lineTax:         0,
    lineTotal:       0,
    ...overrides,
  }
  // _key SIEMPRE único: si el override lo dejó vacío (ítem cargado sin id — las líneas de
  // factura de compra se guardan como jsonb sin id), generar uno. Sin esto, todas las
  // líneas comparten _key undefined y update() por _key modifica TODAS a la vez.
  if (!item._key) item._key = String(++_keySeq)
  return recalc(item)
}

/**
 * El precio SAT ("P. Unitario con IVA") = base + IVA, sin IDP. El IDP se
 * calcula en el form padre y se SUMA al total; aquí solo IVA.
 *
 * La fórmula está en `montosDeLinea`, aparte, porque las pantallas que solo
 * muestran —el detalle de una cotización, su impresión— también la necesitan:
 * las cotizaciones guardadas antes no traen el monto de cada línea.
 */
export function recalc(item: LineItem): LineItem {
  return { ...item, ...montosDeLinea(item) }
}

export interface TaxBreakdownItem {
  key:    string
  name:   string
  rate:   number
  amount: number
}

export function calcTotals(items: LineItem[]) {
  const subtotal  = Math.round(items.reduce((s, i) => s + i.lineNet,   0) * 100) / 100
  const taxAmount = Math.round(items.reduce((s, i) => s + i.lineTax,   0) * 100) / 100
  const total     = Math.round(items.reduce((s, i) => s + i.lineTotal, 0) * 100) / 100
  const hasInclusive = items.some(i => (i.taxInclusive ?? true) && i.taxPercent > 0)

  // Agrupar impuesto por tipo
  const taxMap = new Map<string, TaxBreakdownItem>()
  for (const item of items) {
    if (item.lineTax === 0 && item.taxPercent === 0) continue
    const key  = item.taxId ?? `flat:${item.taxPercent}`
    const name = item.taxName ?? `IVA ${item.taxPercent}%`
    if (!taxMap.has(key)) taxMap.set(key, { key, name, rate: item.taxPercent, amount: 0 })
    taxMap.get(key)!.amount += item.lineTax
  }
  const taxBreakdown: TaxBreakdownItem[] = Array.from(taxMap.values()).map(t => ({
    ...t,
    amount: Math.round(t.amount * 100) / 100,
  }))

  return { subtotal, taxAmount, total, hasInclusive, taxBreakdown }
}

type ProdOption = { value: string; label: string; product: Product }

interface Props {
  items:    LineItem[]
  taxes:    Tax[]
  onChange: (items: LineItem[]) => void
  readOnly?: boolean
  /** En modo readOnly, permite editar la cuenta contable por línea (para facturas ya emitidas) */
  accountEditable?: boolean
  docType?: 'invoice' | 'estimate' | 'bill' | 'po'
  /** ID del impuesto por defecto configurado en el proveedor (solo po/bill) */
  vendorDefaultTaxId?: string
  /** Moneda del documento — determina el símbolo en columnas de precio */
  currency?: string
}

/** Input de celda con estado local + debounce — evita pérdida de foco Y mantiene padre sincronizado */
const CellInput = memo(({ value, onCommit, placeholder, style }: {
  value: string; onCommit: (v: string) => void
  placeholder?: string; style?: React.CSSProperties
}) => {
  const [local, setLocal]   = useState(value)
  const committed           = useRef(value)
  const debounceRef         = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  /**
   * El temporizador del debounce se apaga al desmontar la celda.
   *
   * Quedaba corriendo: borrar una línea mientras alguien escribía en ella
   * dejaba un temporizador que después guardaba estado en una celda que ya
   * no existe. En el navegador es un desperdicio silencioso; en las pruebas
   * el trabajo que React agendaba llegaba cuando el entorno ya estaba
   * desmontado —«ReferenceError: window is not defined»—.
   */
  useEffect(() => () => clearTimeout(debounceRef.current), [])

  useEffect(() => {
    if (value !== committed.current) { setLocal(value); committed.current = value }
  }, [value])

  const commitNow = (v: string) => {
    clearTimeout(debounceRef.current)
    if (v !== committed.current) { committed.current = v; onCommit(v) }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value
    setLocal(v)
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      if (v !== committed.current) { committed.current = v; onCommit(v) }
    }, 500)
  }

  return (
    <Input size="small" value={local}
      onChange={handleChange}
      onBlur={() => commitNow(local)}
      onPressEnter={() => commitNow(local)}
      onKeyDown={(e) => e.stopPropagation()}
      placeholder={placeholder} style={style} />
  )
})

/** TextArea de celda con estado local + debounce — descripción multi-línea siempre sincronizada */
const CellTextArea = memo(({ value, onCommit, placeholder, style }: {
  value: string; onCommit: (v: string) => void
  placeholder?: string; style?: React.CSSProperties
}) => {
  const [local, setLocal]   = useState(value)
  const committed           = useRef(value)
  const debounceRef         = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  /** Igual que en la celda de texto: el temporizador no sobrevive al desmontaje. */
  useEffect(() => () => clearTimeout(debounceRef.current), [])

  useEffect(() => {
    if (value !== committed.current) { setLocal(value); committed.current = value }
  }, [value])

  const commitNow = (v: string) => {
    clearTimeout(debounceRef.current)
    if (v !== committed.current) { committed.current = v; onCommit(v) }
  }

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const v = e.target.value
    setLocal(v)
    clearTimeout(debounceRef.current)
    // Sincroniza con el padre cada 500ms mientras escribe — evita pérdida al cambiar unidad/cantidad
    debounceRef.current = setTimeout(() => {
      if (v !== committed.current) { committed.current = v; onCommit(v) }
    }, 500)
  }

  return (
    <Input.TextArea
      size="small" value={local} autoSize={{ minRows: 1, maxRows: 4 }}
      onChange={handleChange}
      onBlur={() => commitNow(local)}
      onKeyDown={(e) => e.stopPropagation()}
      placeholder={placeholder}
      style={{ fontSize: 13, resize: 'none', ...style }}
    />
  )
})

/** InputNumber de celda con estado local — evita pérdida de foco al teclear */
const CellInputNumber = memo(({ value, onCommit, min, max, step, prefix, suffix, style, inputStyle, formatter, parser, precision }: {
  value: number; onCommit: (v: number) => void
  min?: number; max?: number; step?: number; precision?: number
  prefix?: string; suffix?: string; style?: React.CSSProperties; inputStyle?: React.CSSProperties
  formatter?: (v: number | string | undefined) => string
  parser?: (v: string | undefined) => number | string
}) => {
  const [local, setLocal] = useState<number | null>(value)
  const committed = useRef(value)
  useEffect(() => {
    if (value !== committed.current) { setLocal(value); committed.current = value }
  }, [value])
  const commit = (v: number | null) => {
    const val = v ?? committed.current
    if (val !== committed.current) { committed.current = val; onCommit(val) }
  }
  return (
    <InputNumber
      size="small" controls={false} style={{ width: '100%', ...style }}
      styles={inputStyle ? { input: inputStyle } : undefined}
      min={min} max={max} step={step} precision={precision}
      prefix={prefix} suffix={suffix}
      formatter={formatter as any}
      parser={parser as any}
      value={local}
      onChange={v => setLocal(v)}
      onBlur={() => commit(local)}
      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') commit(local) }}
    />
  )
})

/** Resuelve el impuesto transaccional preferido según contexto de compra/venta.
 *  Excluye retenciones (isWithholding) — esas van en el dato maestro del proveedor/cliente.
 *  Prioridad: taxId explícito → específico default → both default → específico con tasa → both con tasa */
function resolvePreferredTax(taxes: Tax[], forPurchase: boolean, preferTaxId?: string): Tax | undefined {
  const transactional = taxes.filter(t => t.isActive && !t.isWithholding)
  if (preferTaxId) {
    const direct = transactional.find(t => t.id === preferTaxId)
    if (direct) return direct
  }
  const specific = transactional.filter(t => t.applicability === (forPurchase ? 'purchases' : 'sales'))
  const common   = transactional.filter(t => t.applicability === 'both')
  return (
    specific.find(t => t.isDefault && Number(t.rate) > 0) ??
    common.find(t => t.isDefault && Number(t.rate) > 0) ??
    specific.find(t => t.isDefault) ??
    common.find(t => t.isDefault) ??
    specific.find(t => Number(t.rate) > 0) ??
    common.find(t => Number(t.rate) > 0) ??
    specific[0] ?? common[0]
  )
}

// Definido fuera del componente para que sea una referencia estable.
// Si se define inline en el JSX, React lo trata como un nuevo tipo en cada render
// y desmonta/remonta las filas, causando pérdida de foco en los inputs.
const TABLE_COMPONENTS = {
  header: {
    cell: (props: any) => (
      <th
        {...props}
        style={{
          ...props.style,
          background:    colors.neutralSoft,
          color:         colors.inkSoft,
          fontWeight:    700,
          fontSize:      11,
          textTransform: 'uppercase' as const,
          letterSpacing: '0.05em',
          padding:       '10px 12px',
          borderBottom:  `2px solid ${colors.borderStrong}`,
          whiteSpace:    'nowrap' as const,
        }}
      />
    ),
  },
  body: {
    row: (props: any) => (
      <tr {...props} style={{ ...props.style, verticalAlign: 'top' }} />
    ),
  },
}

export default function LineItemsEditor({ items, taxes, onChange, readOnly, accountEditable, docType = 'invoice', vendorDefaultTaxId, currency = 'GTQ' }: Props) {
  /** El signo de la moneda del documento: «Q», «$» para dólares, o el código. */
  const simboloDeLaMoneda = currency === 'USD' ? '$' : currency === 'GTQ' ? 'Q' : currency
  const [prodOptions, setProdOptions]     = useState<ProdOption[]>([])
  const defaultTaxAppliedRef = useRef<string | null>(null) // (docType:vendor) ya recibió el impuesto por defecto — no volver a pisar elecciones por línea
  const [searching,   setSearching]       = useState(false)
  const [initialized, setInitialized]     = useState(false)
  const [allAccounts,  setAllAccounts]  = useState<Account[]>([])
  const [accountMap,   setAccountMap]   = useState<Record<string, Account>>({})
  const [unitOptions,  setUnitOptions]  = useState<{ value: string; label: string }[]>([])

  // Carga unidades de medida activas desde configuración (falla silenciosa con fallback)
  useEffect(() => {
    getUnidadesActivas()
      .then((list: UnidadMedida[]) => {
        if (list?.length) setUnitOptions(list.map(u => ({ value: u.code, label: u.name })))
      })
      .catch(() => {
        // Fallback silencioso — el usuario sigue viendo las unidades básicas
        setUnitOptions([
          { value: 'UND',     label: 'Unidad'           },
          { value: 'SER',     label: 'Servicio'         },
          { value: 'HRS',     label: 'Horas'            },
          { value: 'KG',      label: 'Kilogramo'        },
          { value: 'LT',      label: 'Litro'            },
          { value: 'MT',      label: 'Metro'            },
          { value: 'GAL',     label: 'Galón'            },
          { value: 'EXP',     label: 'Exportación'      },
          { value: 'EXE',     label: 'Exento'           },
          { value: 'super',    label: 'Super (gasolina)'            },
          { value: 'regular',  label: 'Regular (gasolina)'           },
          { value: 'aviacion', label: 'Aviación (gasolina)'          },
          { value: 'diesel',   label: 'Diésel / Gas oil'             },
          { value: 'propano',  label: 'Gas propano (vehicular)'      },
          { value: 'bunker',   label: 'Fuel oil / Bunker C'          },
          { value: 'kerosina', label: 'Kerosina (DPK)'               },
          { value: 'other',    label: 'Otros derivados'              },
        ])
      })
  }, [])

  // Carga TODAS las cuentas activas (no solo ingresos — el usuario puede asignar cualquier cuenta)
  useEffect(() => {
    getAccounts()
      .then((res: any) => {
        const list: Account[] = Array.isArray(res) ? res : (res?.data ?? [])
        // Mostrar todas las cuentas de detalle (no encabezados), activas
        const detail = list.filter(a => !a.isHeader && a.isActive)
        setAllAccounts(detail)
        // Mapa completo para mostrar nombres en líneas existentes
        const map: Record<string, Account> = {}
        list.forEach(a => { map[a.id] = a })
        setAccountMap(map)
      })
      .catch(() => {})
  }, [])

  // Al montar, si hay ítems con productId pre-cargados (edición de documento existente),
  // cargamos esos productos para que el Select muestre el nombre en lugar del UUID.
  useEffect(() => {
    const idsToLoad = items
      .map(i => i.productId)
      .filter((id): id is string => !!id)

    if (idsToLoad.length === 0) return

    Promise.all(idsToLoad.map(id => getProduct(id).catch(() => null)))
      .then(products => {
        const valid = products.filter(Boolean) as Product[]
        if (valid.length === 0) return
        setProdOptions(prev => {
          const existingIds = new Set(prev.map(o => o.value))
          const newOpts: ProdOption[] = valid
            .filter(p => !existingIds.has(p.id!))
            .map(p => ({
              value:   p.id!,
              label:   `${p.sku ? `[${p.sku}] ` : ''}${p.name}`,
              product: p,
            }))
          return [...prev, ...newOpts]
        })
      })
  // Solo al montar (items iniciales) — eslint-disable-next-line
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Carga inicial de productos al abrir el dropdown (top 30)
  const loadInitial = useCallback(async () => {
    if (initialized) return
    setSearching(true)
    try {
      const res: any = await getProducts({ limit: 30 })
      const list: Product[] = Array.isArray(res) ? res : (res?.data ?? [])
      setProdOptions(prev => {
        const existingIds = new Set(prev.map(o => o.value))
        const newOpts = list
          .filter(p => !existingIds.has(p.id!))
          .map(p => ({
            value:   p.id!,
            label:   `${p.sku ? `[${p.sku}] ` : ''}${p.name}`,
            product: p,
          }))
        return [...prev, ...newOpts]
      })
      setInitialized(true)
    } finally { setSearching(false) }
  }, [initialized])

  const searchProducts = useCallback(async (q: string) => {
    setSearching(true)
    try {
      const params: any = { limit: 30 }
      if (q && q.trim().length >= 1) params.search = q.trim()
      const res: any = await getProducts(params)
      const list: Product[] = Array.isArray(res) ? res : (res?.data ?? [])
      setProdOptions(prev => {
        // Conservar siempre los artículos que ya están seleccionados en alguna línea
        const selectedIds = new Set(items.map(i => i.productId).filter(Boolean))
        const keepOpts    = prev.filter(o => selectedIds.has(o.value))
        const newIds      = new Set(keepOpts.map(o => o.value))
        const newOpts     = list
          .filter(p => !newIds.has(p.id!))
          .map(p => ({
            value:   p.id!,
            label:   `${p.sku ? `[${p.sku}] ` : ''}${p.name}`,
            product: p,
          }))
        return [...keepOpts, ...newOpts]
      })
    } finally { setSearching(false) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])

  // Aplica el impuesto preferido a las líneas sin artículo seleccionado.
  // Prioridad: proveedor → específico de compra/venta → ambos → primer activo.
  // Se re-ejecuta cuando cargan los taxes O cuando cambia el proveedor / docType.
  useEffect(() => {
    if (!taxes.length) return
    const isDoc = docType === 'po' || docType === 'bill'
    const preferredTax = resolvePreferredTax(taxes, isDoc, vendorDefaultTaxId)
    if (!preferredTax) return

    // El impuesto por defecto se aplica UNA sola vez por combinación (docType, proveedor/cliente):
    // rellena únicamente las líneas que aún NO tienen impuesto. Nunca vuelve a pisar una elección
    // por línea del usuario (p. ej. una línea exenta y otra afecta en la misma factura) — antes en
    // compras el efecto reimponía el impuesto del proveedor a TODAS las líneas en cada render.
    const applyKey = `${docType}:${vendorDefaultTaxId ?? ''}`
    if (defaultTaxAppliedRef.current === applyKey) return

    // Solo se rellenan líneas realmente EN BLANCO (sin impuesto y sin contenido). Una línea
    // cargada de una factura existente/DTE (con descripción o monto) nunca se toca — así una
    // línea exenta importada no se convierte en 12% al abrir la edición.
    const enBlanco = (i: LineItem) => !i.productId && !i.taxId && !(i.description ?? '').trim() && !(Number(i.unitPrice) > 0)
    const aplica = enBlanco
    const needsUpdate = items.some(aplica)
    defaultTaxAppliedRef.current = applyKey
    if (!needsUpdate) return

    onChange(items.map(item => {
      if (!aplica(item)) return item
      return recalc({
        ...item,
        taxId:        preferredTax.id,
        taxName:      preferredTax.name,
        taxPercent:   Number(preferredTax.rate),
        taxInclusive: preferredTax.isInclusive ?? true,
      })
    }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taxes, vendorDefaultTaxId, docType])

  const isPurchaseDoc = docType === 'po' || docType === 'bill'
  const taxOptions = taxes
    .filter(t => {
      if (!t.isActive || t.isWithholding) return false  // retenciones (ISR) van en dato maestro, no en líneas
      if (isPurchaseDoc) return t.applicability === 'purchases' || t.applicability === 'both'
      return t.applicability === 'sales' || t.applicability === 'both'
    })
    .map(t => ({
      value:       t.id,
      label:       t.subtype === 'exempt' ? `Exento — ${t.name}` : `${Number(t.rate)}% — ${t.name}`,
      rate:        t.rate,
      isInclusive: t.isInclusive,
      name:        t.name,
    }))
  // ¿La lista de configuración ya trae un impuesto real de 0% (p. ej. RG-C04 exento, RG-C06
  // pequeño contribuyente)? Entonces el "Exento (0%)" sintético sobra: duplicaba la opción y
  // al elegirlo asignaba "el primer 0% que encontrara" sin que el usuario escogiera cuál.
  const hayCeroReal = taxOptions.some(o => Number(o.rate) === 0)

  // Modo del descuento por línea en facturas de compra: % (default) o valor Q exacto
  const [discQMode, setDiscQMode] = useState<Record<string, boolean>>({})

  const update = (key: string, patch: Partial<LineItem>) =>
    onChange(items.map(item => item._key === key ? recalc({ ...item, ...patch }) : item))

  const addRow = () => {
    const preferredTax = resolvePreferredTax(taxes, isPurchaseDoc, vendorDefaultTaxId)   // ventas y compras por igual
    onChange([...items, newLineItem(preferredTax ? {
      taxId:        preferredTax.id,
      taxName:      preferredTax.name,
      taxPercent:   Number(preferredTax.rate),
      taxInclusive: preferredTax.isInclusive ?? true,
    } : {})])
  }
  const removeRow = (key: string) => onChange(items.filter(i => i._key !== key))

  const selectProduct = (key: string, productId: string) => {
    const opt = prodOptions.find(o => o.value === productId)
    if (!opt) return
    const p = opt.product
    // ── Tax resolution ─────────────────────────────────────────────────────
    let resolvedTax: Tax | undefined

    if (isPurchaseDoc) {
      // 1. Impuesto configurado en el proveedor
      if (vendorDefaultTaxId) resolvedTax = taxes.find(t => t.id === vendorDefaultTaxId && t.isActive)
      // 2. Impuesto configurado en el artículo (compras)
      if (!resolvedTax && p.purchaseTaxId) resolvedTax = taxes.find(t => t.id === p.purchaseTaxId && t.isActive)
      // 3. Fallback: impuesto de compra por defecto según contexto
      if (!resolvedTax) resolvedTax = resolvePreferredTax(taxes, true)
      // Avisar si ni el proveedor ni el artículo tenían impuesto de compra definido
      if (!vendorDefaultTaxId && !p.purchaseTaxId) {
        message.warning(
          `"${p.name}" no tiene impuesto de compra configurado — se aplicó el impuesto por defecto. ` +
          `Configúralo en el artículo o en el proveedor para evitar este aviso.`,
          6,
        )
      }
    } else {
      // Ventas: impuesto del artículo → global por defecto
      if (p.salesTaxId) resolvedTax = taxes.find(t => t.id === p.salesTaxId && t.isActive)
      if (!resolvedTax) resolvedTax = resolvePreferredTax(taxes, false)
    }

    update(key, {
      productId,
      description:     p.description || p.name,
      unit:            p.unit,
      unitPrice:       Number(isPurchaseDoc ? (p.purchasePrice ?? p.salesPrice ?? 0) : (p.salesPrice ?? 0)),
      taxPercent:      resolvedTax ? Number(resolvedTax.rate) : 12,
      taxId:           resolvedTax?.id,
      taxName:         resolvedTax?.name,
      taxInclusive:    resolvedTax?.isInclusive ?? true,
      accountId:       isPurchaseDoc ? (p.purchaseAccountId ?? undefined) : (p.salesAccountId ?? undefined),
      stockOnHand:     Number(p.stockOnHand ?? 0),
      isInventoriable: p.isInventoriable ?? false,
    })
  }

  const columns = [
    /* ── # ──────────────────────────────────────────────────────────── */
    /* ══ COLUMNA #  ═══════════════════════════════════════════════════ */
    {
      title: '#', width: 36,
      render: (_: any, __: any, idx: number) => (
        <span style={{ fontSize: 12, color: colors.muted2 }}>{idx + 1}</span>
      ),
    },

    /* ══ COLUMNA: ARTÍCULO (SKU / referencia interna) ══════════════════
       Estrecha — muestra código del producto o buscador compacto.        */
    {
      title: 'Artículo', width: 160,
      render: (_: any, row: LineItem) => {
        const selectedOpt = prodOptions.find(o => o.value === row.productId)
        const stock       = row.isInventoriable ? Number(row.stockOnHand ?? 0) : null
        const stockOk     = stock !== null && stock >= Number(row.quantity)

        if (readOnly) {
          return (
            <div>
              {row.productId && selectedOpt ? (
                <Tag style={{ fontVariantNumeric: 'tabular-nums', fontSize: 10, margin: 0 }}>
                  {selectedOpt.product.sku ?? selectedOpt.product.name}
                </Tag>
              ) : <span style={{ color: colors.muted2, fontSize: 11 }}>—</span>}
              {stock !== null && (
                <div style={{ marginTop: 4 }}>
                  <span style={{ fontSize: 11 }}>
                    <EstadoPunto tono={stock === 0 ? 'alerta' : stockOk ? 'bien' : 'atencion'}>Exist: {stock.toFixed(0)}</EstadoPunto>
                  </span>
                </div>
              )}
            </div>
          )
        }

        /* Edición: si ya hay producto → tag con ×; si no → buscador compacto */
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {row.productId && selectedOpt ? (
              <>
                <Tag
                  closable
                  onClose={() => update(row._key, { productId: undefined, stockOnHand: undefined, isInventoriable: false })}
                  style={{
                    margin: 0, fontVariantNumeric: 'tabular-nums', fontSize: 11,
                    background: colors.neutralSoft, borderColor: 'transparent', color: colors.ink,
                    lineHeight: '20px',
                  }}
                >
                  {selectedOpt.product.sku ?? selectedOpt.product.name}
                </Tag>
                {stock !== null && (
                  <Tooltip title={stockOk ? `Disponible: ${stock}` : `Insuficiente: ${stock} disponibles`}>
                    <Tag
                      color={stock === 0 ? colors.danger : stockOk ? colors.success : colors.accent}
                      style={{ fontSize: 10, margin: 0, cursor: 'default' }}
                    >
                      {!stockOk && <WarningOutlined style={{ marginRight: 2 }} />}
                      Exist: {stock.toFixed(0)}
                    </Tag>
                  </Tooltip>
                )}
              </>
            ) : (
              <Select
                showSearch size="small" style={{ width: '100%' }}
                placeholder={<span style={{ fontSize: 11, color: colors.muted2 }}><SearchOutlined /> SKU…</span>}
                filterOption={false} loading={searching}
                onSearch={searchProducts}
                onDropdownVisibleChange={open => { if (open) loadInitial() }}
                onSelect={(v: string | undefined) => v && selectProduct(row._key, v)}
                options={prodOptions.map(o => ({
                  value: o.value,
                  label: (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>
                        {o.product.sku && <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 11, color: colors.muted, marginRight: 4 }}>[{o.product.sku}]</span>}
                        {o.product.name}
                      </span>
                      {o.product.isInventoriable && (
                        <span style={{ fontSize: 10, color: Number(o.product.stockOnHand) > 0 ? colors.success : colors.danger, marginLeft: 8 }}>
                          {Number(o.product.stockOnHand ?? 0).toFixed(0)}
                        </span>
                      )}
                    </div>
                  ),
                }))}
                value={undefined}
                notFoundContent={searching ? 'Buscando…' : 'Sin resultados'}
                popupMatchSelectWidth={false} listHeight={280}
              />
            )}
          </div>
        )
      },
    },

    /* ══ COLUMNA: DESCRIPCIÓN (concepto principal — lo que ve el cliente) ══
       Ancha y prominente — texto que aparece en la factura impresa.         */
    {
      title: 'Descripción',
      render: (_: any, row: LineItem) => {
        const acc = accountMap[row.accountId ?? '']

        if (readOnly) {
          return (
            <div>
              <Typography.Text style={{ fontSize: 13, color: colors.ink, whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                {row.description}
              </Typography.Text>
              {accountEditable ? (
                <div style={{ marginTop: 4 }}>
                  <Select
                    size="small" placeholder="Cuenta contable…"
                    showSearch optionFilterProp="label"
                    style={{ width: '100%' }}
                    value={row.accountId || undefined}
                    allowClear onClear={() => update(row._key, { accountId: undefined })}
                    onChange={(v: string) => update(row._key, { accountId: v })}
                    popupMatchSelectWidth={false}
                    notFoundContent={allAccounts.length === 0 ? 'Cargando…' : 'Sin resultados'}
                    options={allAccounts.map(a => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
                  />
                </div>
              ) : acc && (
                <div style={{ marginTop: 4 }}>
                  <Tag style={{ fontSize: 10, margin: 0, background: colors.successSoft, borderColor: colors.successSoft, color: colors.success }}>
                    {acc.code}
                  </Tag>
                </div>
              )}
            </div>
          )
        }

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {/* Descripción multi-línea — el texto principal de la factura */}
            <CellTextArea
              value={row.description}
              onCommit={v => update(row._key, { description: v })}
              placeholder="Descripción del artículo o servicio que aparecerá en la factura…"
              style={{ fontSize: 13, color: colors.ink, fontWeight: 500 }}
            />
            {/* Cuenta contable — pequeña, debajo */}
            {row.productId && acc ? (
              <Tooltip title={acc.name}>
                <Tag style={{ fontSize: 10, margin: 0, width: 'fit-content', background: colors.successSoft, borderColor: colors.successSoft, color: colors.success }}>
                  ▪ {acc.code} — {acc.name.length > 22 ? acc.name.slice(0, 22) + '…' : acc.name}
                </Tag>
              </Tooltip>
            ) : !row.productId ? (
              <Select
                size="small" placeholder="Cuenta contable…"
                showSearch optionFilterProp="label"
                style={{ width: '100%' }}
                value={row.accountId || undefined}
                allowClear onClear={() => update(row._key, { accountId: undefined })}
                onChange={(v: string) => update(row._key, { accountId: v })}
                listHeight={320}
                popupMatchSelectWidth={false}
                notFoundContent={allAccounts.length === 0 ? 'Cargando cuentas…' : 'Sin resultados'}
                options={(() => {
                  // Agrupar cuentas: Ingresos primero, luego Costos, Gastos, otros
                  const isIncome = (a: Account) =>
                    a.code.startsWith('4') ||
                    a.type?.toLowerCase().includes('ingreso') ||
                    a.type?.toLowerCase().includes('income') ||
                    a.type?.toLowerCase().includes('revenue') ||
                    a.balanceType?.toLowerCase().includes('acreedor')
                  const income  = allAccounts.filter(isIncome)
                  const others  = allAccounts.filter(a => !isIncome(a))
                  const toOpt   = (a: Account) => ({ value: a.id, label: `${a.code} — ${a.name}` })
                  return [
                    ...(income.length  ? [{ label: '— Ingresos —',        options: income.map(toOpt)  }] : []),
                    ...(others.length  ? [{ label: '— Otras cuentas —',   options: others.map(toOpt)  }] : []),
                  ]
                })()}
              />
            ) : null}
          </div>
        )
      },
    },

    /* ══ Unidad ═══════════════════════════════════════════════════════ */
    {
      title: 'Unidad', dataIndex: 'unit', width: 125,
      render: (_: any, row: LineItem) => readOnly
        ? <span style={{ fontSize: 12 }}>{row.unit || '—'}</span>
        : (
          <Select
            size="small" style={{ width: '100%' }}
            value={row.unit || undefined}
            onChange={(v: string) => update(row._key, { unit: v })}
            placeholder="Tipo…"
            allowClear
            options={unitOptions}
          />
        ),
    },

    /* ══ Cantidad ══════════════════════════════════════════════════════ */
    {
      title: 'Qty', dataIndex: 'quantity', width: 80, align: 'right' as const,
      render: (_: any, row: LineItem) => readOnly
        ? <span style={{ fontSize: 13 }}>{Number(row.quantity).toLocaleString('es-GT', { minimumFractionDigits: 2 })}</span>
        : <CellInputNumber
            value={row.quantity}
            onCommit={v => update(row._key, { quantity: v })}
            min={0.001} step={1} precision={2}
            inputStyle={{ textAlign: 'right' }}
          />,
    },

    /* ══ Tarifa ════════════════════════════════════════════════════════ */
    {
      title: 'Tarifa', dataIndex: 'unitPrice', width: 145, align: 'right' as const,
      render: (_: any, row: LineItem) => readOnly
        ? <span style={{ fontSize: 13 }}>{Number(row.unitPrice).toLocaleString('es-GT', { minimumFractionDigits: 2 })}</span>
        : <CellInputNumber
            value={row.unitPrice}
            onCommit={v => update(row._key, { unitPrice: v })}
            min={0} step={0.01} precision={2}
            prefix={simboloDeLaMoneda}
            inputStyle={{ textAlign: 'right' }}
            formatter={v => {
              if (v === undefined || v === '') return ''
              const parts = `${v}`.split('.')
              parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',')
              return parts.join('.')
            }}
            parser={v => parseFloat((v ?? '').replace(/,/g, '')) || 0}
          />,
    },

    /* ══ Desc. (% o valor Q — el valor exacto evita descuadres de centavos) ══ */
    {
      title: 'Desc.', dataIndex: 'discountPercent',
      width: 132, align: 'center' as const,
      render: (_: any, row: LineItem) => {
        const qMode = discQMode[row._key] ?? ((row.discountAmount ?? 0) > 0)
        if (readOnly) {
          if ((row.discountAmount ?? 0) > 0)
            return <EtiquetaNeutra>{simboloDeLaMoneda} {Number(row.discountAmount).toFixed(2)}</EtiquetaNeutra>
          return row.discountPercent > 0
            ? <EtiquetaNeutra>{row.discountPercent}%</EtiquetaNeutra>
            : <span style={{ color: colors.muted2 }}>—</span>
        }
        return (
          <div style={{ display: 'flex', gap: 2, alignItems: 'center' }}>
            <CellInputNumber
              value={qMode ? (row.discountAmount ?? 0) : row.discountPercent}
              onCommit={v => update(row._key, qMode
                ? { discountAmount: v, discountPercent: 0 }
                : { discountPercent: v, discountAmount: 0 })}
              min={0} max={qMode ? 9999999 : 100} step={qMode ? 0.01 : 1} precision={2}
            />
            <Select
              size="small" value={qMode ? 'Q' : '%'} style={{ width: 48 }}
              onChange={m => {
                setDiscQMode(p => ({ ...p, [row._key]: m === 'Q' }))
                update(row._key, { discountAmount: 0, discountPercent: 0 })
              }}
              options={[{ value: '%', label: '%' }, { value: 'Q', label: 'Q' }]}
            />
          </div>
        )
      },
    },

    /* ══ Impuesto ══════════════════════════════════════════════════════ */
    {
      title: 'Impuesto', dataIndex: 'taxPercent', width: 210,
      render: (_: any, row: LineItem) => {
        if (readOnly) {
          return (
            <span style={{ fontSize: 12 }}>
              {row.taxName ?? `IVA ${row.taxPercent}%`}{' '}
              <EtiquetaNeutra>{row.taxPercent}%</EtiquetaNeutra>
            </span>
          )
        }
        return (
          <Select size="small" style={{ width: '100%' }}
            // Sin impuestos configurados en la empresa: no se muestra ni se asume nada (se cargan en Configuración › Impuestos, paso 6 de la guía)
            value={row.taxId || (taxOptions.length ? `flat:${row.taxPercent}` : undefined)}
            placeholder={taxOptions.length ? 'Impuesto' : 'Sin impuestos configurados'}
            options={taxOptions.length ? [
              // Sintético solo como respaldo: si la lista no tiene un 0% real, o para seguir
              // mostrando líneas viejas guardadas con 0% sin impuesto asignado (sin taxId).
              ...(!hayCeroReal || (!row.taxId && Number(row.taxPercent) === 0)
                ? [{ value: 'flat:0', label: 'Exento (0%)' }] : []),
              ...taxOptions,
            ] : []}
            onChange={(v: string) => {
              if (v.startsWith('flat:')) {
                const pct = Number(v.split(':')[1])
                const matched = taxOptions.find(o => Number(o.rate) === pct)
                update(row._key, { taxPercent: pct, taxId: matched?.value, taxName: matched?.name, taxInclusive: matched?.isInclusive ?? false })
              } else {
                const t = taxOptions.find(o => o.value === v)
                if (t) update(row._key, { taxId: v, taxPercent: Number(t.rate), taxName: t.name, taxInclusive: t.isInclusive ?? false })
              }
            }}
          />
        )
      },
    },

    /* ══ Importe (Amount) ══════════════════════════════════════════════ */
    {
      title: 'Amount', dataIndex: 'lineTotal', width: 150, align: 'right' as const,
      render: (_: any, row: LineItem) => (
        <div style={{ textAlign: 'right', lineHeight: 1.6 }}>
          <div style={{ fontWeight: 700, color: colors.action, fontSize: 15 }}>
            {Number(row.lineTotal).toLocaleString('es-GT', { minimumFractionDigits: 2 })}
          </div>
          {row.lineTax > 0 && (
            <div style={{ fontSize: 12, color: colors.action, fontWeight: 500 }}>
              IVA: {Number(row.lineTax).toLocaleString('es-GT', { minimumFractionDigits: 2 })}
            </div>
          )}
        </div>
      ),
    },

    /* ══ Eliminar ══════════════════════════════════════════════════════ */
    ...(readOnly ? [] : [{
      title: '', width: 36,
      render: (_: any, row: LineItem) => (
        <Tooltip title="Eliminar línea">
          <Button size="small" type="text" danger icon={<DeleteOutlined />}
            onClick={() => removeRow(row._key)} />
        </Tooltip>
      ),
    }]),
  ]

  const totals = calcTotals(items)

  return (
    <div style={{ border: `1px solid ${colors.border}`, borderRadius: 8, overflow: 'hidden' }}>
      <Table
        dataSource={items}
        rowKey="_key"
        columns={columns}
        pagination={false}
        size="small"
        style={{ marginBottom: 0 }}
        scroll={{ x: 900 }}
        components={TABLE_COMPONENTS}
      />

      {/* ── Agregar fila ───────────────────────────────────────────────── */}
      {!readOnly && (
        <div style={{
          borderTop: `1px dashed ${colors.borderStrong}`,
          padding: '10px 16px',
          background: colors.neutralSoft,
        }}>
          <Button
            type="link"
            icon={<PlusOutlined />}
            onClick={addRow}
            style={{ color: colors.action, fontWeight: 500, padding: 0 }}
          >
            + Agregar nueva fila
          </Button>
        </div>
      )}

      {/* ── Barra de totales ───────────────────────────────────────────── */}
      <div style={{
        display:        'flex',
        justifyContent: 'flex-end',
        alignItems:     'stretch',
        borderTop:      `2px solid ${colors.borderStrong}`,
        background:     colors.neutralSoft,
      }}>
        {/* Subtotal */}
        <div style={{
          padding:      '10px 20px',
          borderRight:  `1px solid ${colors.borderStrong}`,
          textAlign:    'right',
          minWidth:     160,
        }}>
          <div style={{ fontSize: 11, color: colors.muted, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 2 }}>
            Subtotal (base)
          </div>
          <div style={{ fontSize: 15, fontWeight: 600, color: colors.muted }}>
            {simboloDeLaMoneda} {totals.subtotal.toLocaleString('es-GT', { minimumFractionDigits: 2 })}
          </div>
        </div>

        {/* IVA total */}
        <div style={{
          padding:      '10px 20px',
          borderRight:  `1px solid ${colors.borderStrong}`,
          textAlign:    'right',
          minWidth:     160,
          background:   colors.actionSoft,
        }}>
          <div style={{ fontSize: 11, color: colors.actionText, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 2, fontWeight: 600 }}>
            IVA (impuesto)
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, color: colors.actionText }}>
            {simboloDeLaMoneda} {totals.taxAmount.toLocaleString('es-GT', { minimumFractionDigits: 2 })}
          </div>
        </div>

        {/* Total */}
        <div style={{
          padding:      '10px 24px',
          textAlign:    'right',
          minWidth:     180,
          background:   colors.actionText,
        }}>
          <div style={{ fontSize: 11, color: colors.actionSoft, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 2 }}>
            Total Factura
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, color: colors.surface }}>
            {simboloDeLaMoneda} {totals.total.toLocaleString('es-GT', { minimumFractionDigits: 2 })}
          </div>
        </div>
      </div>
    </div>
  )
}
