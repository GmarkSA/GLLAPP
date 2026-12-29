import { useEffect, useState, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Typography, Button, Table, Space, Input, Select,
  Switch, Card, Row, Col, Statistic, Tooltip, message, Empty,
  Drawer, InputNumber, Divider, Badge, Dropdown, Checkbox, Modal, Popconfirm,
} from 'antd'
import {
  PlusOutlined, EditOutlined, EyeOutlined, SearchOutlined,
  InboxOutlined, WarningOutlined, FilterOutlined, PrinterOutlined,
  DownloadOutlined, SettingOutlined, HolderOutlined, UploadOutlined,
  DeleteOutlined, StopOutlined, CheckCircleOutlined, BarcodeOutlined,
} from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import EtiquetasModal from './EtiquetasModal'
import CargaMasivaModal from './CargaMasivaModal'
import { getApiError } from '../../api/axios'
import { exportarArticulos } from '../configuracion/plantillaInventario'
import { getAccounts } from '../../api/catalogo'
import { getTaxes } from '../../api/impuestos'
import { getGrupos, getAlmacenes } from '../../api/expedientes'
import {
  getProducts, puedeEliminarseArticulo, cambiarEstadoArticulo, eliminarArticulo,
  regenerarCodigosDeBarras,
  ITEM_TYPE_CONFIG, USAGE_TYPE_CONFIG,
  type Product,
} from '../../api/inventario'
import { totalDe } from '../../api/paginacion'
import ResponsiveTable from '../../components/responsive/ResponsiveTable'
import MobileCard from '../../components/responsive/MobileCard'
import { colors } from '../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../components/ui'

const { Title, Text } = Typography
const { Option } = Select

const fmtQ = (v: number) =>
  'Q ' + Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// ── Filtros avanzados ─────────────────────────────────────────────────────────
interface InvAdFilters {
  filterSku?: string
  filterStockMin?: number | null
  filterStockMax?: number | null
  filterCostMin?: number | null
  filterCostMax?: number | null
  filterPriceMin?: number | null
  filterPriceMax?: number | null
}

const INV_EMPTY: InvAdFilters = {}

/**
 * Las columnas que se ven al entrar. El resto está disponible en el selector:
 * el inventario tiene los campos de las tres pestañas del artículo y mostrarlos
 * todos de golpe vuelve la tabla ilegible.
 */
const COLUMNAS_POR_OMISION = [
  'SKU', 'Nombre', 'Tipo', 'Uso', 'Stock', 'Costo prom.', 'Precio venta',
]

function applyInvFilters(data: Product[], f: InvAdFilters): Product[] {
  return data.filter(r => {
    if (f.filterSku && !r.sku?.toLowerCase().includes(f.filterSku.toLowerCase())) return false
    if (f.filterStockMin != null && Number(r.stockOnHand ?? 0) < f.filterStockMin) return false
    if (f.filterStockMax != null && Number(r.stockOnHand ?? 0) > f.filterStockMax) return false
    if (f.filterCostMin != null && Number(r.averageCost ?? 0) < f.filterCostMin) return false
    if (f.filterCostMax != null && Number(r.averageCost ?? 0) > f.filterCostMax) return false
    if (f.filterPriceMin != null && Number(r.salesPrice ?? 0) < f.filterPriceMin) return false
    if (f.filterPriceMax != null && Number(r.salesPrice ?? 0) > f.filterPriceMax) return false
    return true
  })
}

export default function InventarioPage() {
  const navigate = useNavigate()

  const [products, setProducts]   = useState<Product[]>([])
  const [loading, setLoading]     = useState(false)
  const [total, setTotal]         = useState(0)
  const [page, setPage]           = useState(1)
  // 20 por página obligaba a 80 vueltas para recorrer 1,584 artículos. El
  // servidor admite hasta 500 de un tiro.
  const [limit, setLimit]         = useState(200)

  // Filters
  const [search, setSearch]       = useState('')
  const [itemType, setItemType]   = useState<string | undefined>()
  const [usageType, setUsageType] = useState<string | undefined>()
  const [lowStock, setLowStock]   = useState(false)

  // Filtros avanzados
  const [invFilters,    setInvFilters]    = useState<InvAdFilters>(INV_EMPTY)
  const [invDraft,      setInvDraft]      = useState<InvAdFilters>(INV_EMPTY)
  const [invFilterOpen, setInvFilterOpen] = useState(false)
  const [etiquetasOpen, setEtiquetasOpen] = useState(false)
  const [cargaOpen,     setCargaOpen]     = useState(false)
  const [verBloqueados, setVerBloqueados] = useState(false)

  /**
   * Eliminar solo si el artículo nunca tuvo movimiento. Si ya tiene historia,
   * borrarlo dejaría el kardex y las pólizas apuntando a algo que no existe —
   * por eso el servidor decide, y la pantalla ofrece bloquear en su lugar.
   */
  const intentarEliminar = async (r: Product) => {
    try {
      const { puede, motivo, advertencia } = await puedeEliminarseArticulo(r.id)
      if (puede && advertencia) {
        // Existencia que nunca llegó a la contabilidad: se puede borrar, pero
        // el usuario tiene que saber que esa existencia se va con el artículo.
        Modal.confirm({
          title: `Eliminar «${r.name}»`,
          content: (
            <>
              <p style={{ marginTop: 0 }}>{advertencia}</p>
              <p style={{ marginBottom: 0 }}>¿Eliminarlo de todas formas?</p>
            </>
          ),
          okText: 'Eliminar', okButtonProps: { danger: true },
          cancelText: 'Cancelar',
          onOk: async () => {
            await eliminarArticulo(r.id)
            message.success(`«${r.name}» eliminado`)
            load()
          },
        })
        return
      }
      if (!puede) {
        Modal.confirm({
          title: `No se puede eliminar «${r.name}»`,
          content: (
            <>
              <p style={{ marginTop: 0 }}>{motivo}</p>
              <p style={{ marginBottom: 0 }}>
                Bloquearlo lo saca del POS y de los listados sin perder su historia.
                ¿Quieres bloquearlo?
              </p>
            </>
          ),
          okText: 'Bloquear artículo',
          cancelText: 'Cancelar',
          onOk: () => bloquear(r, false),
        })
        return
      }
      await eliminarArticulo(r.id)
      message.success(`«${r.name}» eliminado`)
      load()
    } catch (e: unknown) {
      message.error(getApiError(e, 'No se pudo eliminar el artículo'))
    }
  }

  const bloquear = async (r: Product, activo: boolean) => {
    try {
      await cambiarEstadoArticulo(r.id, activo)
      message.success(activo ? `«${r.name}» activado` : `«${r.name}» bloqueado`)
      load()
    } catch (e: unknown) {
      message.error(getApiError(e, 'No se pudo cambiar el estado'))
    }
  }
  // Artículos marcados para etiquetar. Vacío = todos los del listado.
  const [etiquetasSeleccion, setEtiquetasSeleccion] = useState<string[]>([])

  // Qué columnas ve el usuario. Se recuerda por navegador: con 26 campos
  // posibles, volver a elegirlas en cada visita es un trabajo repetido.
  const [columnasVisibles, setColumnasVisibles] = useState<string[]>(() => {
    try {
      const guardado = localStorage.getItem('inventario.columnas')
      if (guardado) return JSON.parse(guardado) as string[]
    } catch { /* sin almacenamiento: se usan las de siempre */ }
    return COLUMNAS_POR_OMISION
  })

  useEffect(() => {
    try { localStorage.setItem('inventario.columnas', JSON.stringify(columnasVisibles)) }
    catch { /* no poder recordarlas no debe romper la pantalla */ }
  }, [columnasVisibles])

  // El artículo guarda sus cuentas por id; la tabla tiene que mostrar el código.
  const [cuentasPorId, setCuentasPorId] = useState<Map<string, string>>(new Map())
  const [cuentasCrudas, setCuentasCrudas] = useState<any[]>([])

  const [impuestosPorId, setImpuestosPorId] = useState<Map<string, string>>(new Map())
  const [gruposPorId,    setGruposPorId]    = useState<Map<string, string>>(new Map())
  const [almacenesPorId, setAlmacenesPorId] = useState<Map<string, string>>(new Map())

  useEffect(() => {
    const etiqueta = (c: any) => `${c.code ?? ''} — ${c.name ?? ''}`.replace(/^ — | — $/, '').trim()
    Promise.all([
      getAccounts().catch(() => []),
      getTaxes().catch(() => []),
      getGrupos().catch(() => []),
      getAlmacenes().catch(() => []),
    ]).then(([cuentas, impuestos, grupos, almacenes]) => {
      const lista = Array.isArray(cuentas) ? cuentas : []
      setCuentasCrudas(lista)
      setCuentasPorId(new Map(lista.filter((c: any) => c?.id && c?.code)
        .map((c: any) => [String(c.id), etiqueta(c)])))
      setImpuestosPorId(new Map((Array.isArray(impuestos) ? impuestos : [])
        .filter((t: any) => t?.id).map((t: any) => [String(t.id), etiqueta(t)])))
      setGruposPorId(new Map((Array.isArray(grupos) ? grupos : [])
        .filter((g: any) => g?.id).map((g: any) => [String(g.id), etiqueta(g)])))
      setAlmacenesPorId(new Map((Array.isArray(almacenes) ? almacenes : [])
        .filter((a: any) => a?.id).map((a: any) => [String(a.id), etiqueta(a)])))
    }).catch(() => { /* sin catálogo la tabla muestra «—», no se rompe */ })
  }, [])

  const cuenta = (id?: string) => (id ? cuentasPorId.get(id) ?? '—' : '—')

  /** Una columna de texto corto, de las que vienen ocultas por omisión. */
  const columnaTexto = (
    title: string, leer: (r: Product) => string, width = 140,
  ): ColumnsType<Product>[number] => ({
    title, width, ellipsis: true,
    render: (_: any, r: Product) => {
      const v = leer(r)
      return <Text style={{ fontSize: 11 }}>{v || '—'}</Text>
    },
  })

  /** Una columna numérica, alineada a la derecha. */
  const columnaNumero = (
    title: string, leer: (r: Product) => number | undefined,
    { moneda = false, width = 110 }: { moneda?: boolean; width?: number } = {},
  ): ColumnsType<Product>[number] => ({
    title, width, align: 'right',
    sorter: (a, b) => Number(leer(a) ?? 0) - Number(leer(b) ?? 0),
    render: (_: any, r: Product) => {
      const v = leer(r)
      return <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
        {v == null ? '—' : moneda ? fmtQ(v) : Number(v).toLocaleString('es-GT')}
      </Text>
    },
  })

  const descargarArticulos = async () => {
    try {
      const [todos, cuentas, impuestos, grupos, almacenes] = await Promise.all([
        getProducts({ limit: 500 }).then((r: any) => r?.data ?? r),
        cuentasCrudas.length > 0 ? Promise.resolve(cuentasCrudas) : getAccounts().catch(() => []),
        getTaxes().catch(() => []),
        getGrupos().catch(() => []),
        getAlmacenes().catch(() => []),
      ])
      // El `id` de cada uno es lo que permite resolver lo que el artículo
      // guarda por id: sin él, impuesto, grupo y almacén salen vacíos.
      const datos = exportarArticulos(Array.isArray(todos) ? todos : [], {
        cuentas: (Array.isArray(cuentas) ? cuentas : [])
          .filter((c: any) => c?.code)
          .map((c: any) => ({ id: String(c.id ?? ''), code: String(c.code), name: String(c.name ?? '') })),
        impuestos: (Array.isArray(impuestos) ? impuestos : [])
          .filter((t: any) => t?.code)
          .map((t: any) => ({ id: String(t.id ?? ''), code: String(t.code), name: String(t.name ?? ''), rate: Number(t.rate) || 0 })),
        grupos: (Array.isArray(grupos) ? grupos : [])
          .map((g: any) => ({ id: String(g.id ?? ''), code: String(g.code ?? ''), name: String(g.name ?? '') })),
        unidades:  ['UND', 'CAJA', 'BOLSA', 'PAQUETE', 'YARDA', 'RESMA', 'ROLLO', 'SET', 'KG', 'LT', 'MT'],
        almacenes: (Array.isArray(almacenes) ? almacenes : [])
          .map((a: any) => ({ id: String(a.id ?? ''), code: String(a.code ?? ''), name: String(a.name ?? '') })),
      })
      const url = URL.createObjectURL(new Blob([datos], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }))
      const a = document.createElement('a')
      a.href = url
      a.download = 'Articulos de inventario.xlsx'
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo generar el archivo de artículos'))
    }
  }

  const regenerarCodigos = () => {
    Modal.confirm({
      title: 'Regenerar códigos de barras',
      content: 'Reemplaza el código de barras de los artículos cuyo código hoy es igual a su SKU ' +
        '(la forma vieja, que no se puede escanear con un lector de código de barras si el SKU lleva ' +
        'Ñ, tildes o espacios) por un EAN-13 interno. Un artículo con código real de fabricante no se toca.',
      okText: 'Regenerar',
      onOk: async () => {
        try {
          const r = await regenerarCodigosDeBarras()
          message.success(`${r.actualizados} código(s) de barras regenerado(s)`)
          load()
        } catch (e: unknown) {
          message.error(getApiError(e, 'No se pudieron regenerar los códigos de barras'))
        }
      },
    })
  }

  const invActiveCount = useMemo(() =>
    Object.entries(invFilters).filter(([, v]) =>
      v != null && (Array.isArray(v) ? v.length > 0 : v !== '')
    ).length
  , [invFilters])

  const filteredProducts = useMemo(() => applyInvFilters(products, invFilters), [products, invFilters])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await getProducts({
        page,
        limit,
        search: search || undefined,
        incluirInactivos: verBloqueados || undefined,
        itemType,
        usageType,
        lowStock: lowStock || undefined,
      })
      setProducts(Array.isArray(res?.data) ? res.data : [])
      setTotal(totalDe(res))
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudieron cargar los artículos'))
    } finally {
      setLoading(false)
    }
  }, [page, limit, search, itemType, usageType, lowStock, verBloqueados])

  useEffect(() => { load() }, [load])

  // ── KPIs ────────────────────────────────────────────────────────────────────
  const activeProducts   = products.filter(p => p.isActive)
  const skuCount         = new Set(products.map(p => p.sku).filter(Boolean)).size
  const totalValue       = products.reduce((s, p) => s + (p.stockOnHand || 0) * (p.averageCost || 0), 0)
  const belowMinCount    = products.filter(p =>
    p.isInventoriable && p.minimumStock != null && p.stockOnHand < p.minimumStock
  ).length

  // ── Table columns ────────────────────────────────────────────────────────────
  const openInvFilters = () => { setInvDraft(invFilters); setInvFilterOpen(true) }
  const applyInvFiltersHandler = () => { setInvFilters(invDraft); setInvFilterOpen(false) }
  const clearInvFilters = () => { setInvDraft(INV_EMPTY); setInvFilters(INV_EMPTY) }

  const columns: ColumnsType<Product> = [
    {
      title: 'SKU',
      dataIndex: 'sku',
      // Con 120 px un SKU como AGUJA-CROCHET-NO2 se partía en dos renglones.
      // El ancho que gana sale del Nombre, que es la columna elástica.
      width: 260,
      sorter: (a, b) => (a.sku ?? '').localeCompare(b.sku ?? ''),
      render: (v: string) => (
        <Text
          copyable
          style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12, color: colors.action }}
        >
          {v || '—'}
        </Text>
      ),
    },
    {
      title: 'Nombre',
      dataIndex: 'name',
      ellipsis: true,
      sorter: (a, b) => (a.name ?? '').localeCompare(b.name ?? ''),
      render: (name: string, r: Product) => (
        <div>
          <div style={{ fontWeight: 500 }}>{name}</div>
          {r.description && (
            <Text type="secondary" style={{ fontSize: 11 }} ellipsis>
              {r.description}
            </Text>
          )}
        </div>
      ),
    },
    {
      title: 'Tipo',
      dataIndex: 'itemType',
      width: 100,
      sorter: (a, b) => (a.itemType ?? '').localeCompare(b.itemType ?? ''),
      render: (v: string) => {
        const cfg = ITEM_TYPE_CONFIG[v as keyof typeof ITEM_TYPE_CONFIG]
        return cfg ? (
          <Etiqueta color={cfg.color} style={{ fontSize: 11 }}>{cfg.label}</Etiqueta>
        ) : <Etiqueta>{v}</Etiqueta>
      },
    },
    {
      title: 'Uso',
      dataIndex: 'usageType',
      width: 120,
      sorter: (a, b) => (a.usageType ?? '').localeCompare(b.usageType ?? ''),
      render: (v: string) => {
        const cfg = USAGE_TYPE_CONFIG[v as keyof typeof USAGE_TYPE_CONFIG]
        return cfg ? (
          <Etiqueta color={cfg.color} style={{ fontSize: 11 }}>{cfg.label}</Etiqueta>
        ) : <Etiqueta>{v}</Etiqueta>
      },
    },
    {
      title: 'Stock',
      dataIndex: 'stockOnHand',
      width: 90,
      align: 'right',
      sorter: (a, b) => Number(a.stockOnHand ?? 0) - Number(b.stockOnHand ?? 0),
      render: (v: number, r: Product) => {
        if (!r.isInventoriable) {
          return <Text type="secondary" style={{ fontSize: 12 }}>N/A</Text>
        }
        const isBelowReorder = r.reorderPoint != null && v <= r.reorderPoint
        const isBelowMin     = r.minimumStock != null && v < r.minimumStock
        const color = isBelowMin ? colors.danger : isBelowReorder ? colors.accent : colors.success
        return (
          <Tooltip title={isBelowMin ? 'Bajo mínimo' : isBelowReorder ? 'Bajo punto de reorden' : 'Stock OK'}>
            <Text style={{ fontVariantNumeric: 'tabular-nums', color, fontWeight: 600 }}>
              {Number(v || 0).toLocaleString('es-GT')}
            </Text>
          </Tooltip>
        )
      },
    },
    {
      title: 'Costo prom.',
      dataIndex: 'averageCost',
      width: 110,
      align: 'right',
      sorter: (a, b) => Number(a.averageCost ?? 0) - Number(b.averageCost ?? 0),
      render: (v: number) => (
        <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>{fmtQ(v)}</Text>
      ),
    },
    {
      title: 'Precio venta',
      dataIndex: 'salesPrice',
      width: 110,
      align: 'right',
      sorter: (a, b) => Number(a.salesPrice ?? 0) - Number(b.salesPrice ?? 0),
      render: (v: number) => (
        <Text style={{ fontVariantNumeric: 'tabular-nums', fontSize: 12 }}>{fmtQ(v)}</Text>
      ),
    },
    {
      title: 'Unidad', dataIndex: 'unit', width: 90,
      sorter: (a, b) => (a.unit ?? '').localeCompare(b.unit ?? ''),
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v || '—'}</Text>,
    },
    {
      title: 'Categoría', dataIndex: 'category', width: 140, ellipsis: true,
      sorter: (a, b) => (a.category ?? '').localeCompare(b.category ?? ''),
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v || '—'}</Text>,
    },
    {
      title: 'Marca', dataIndex: 'brand', width: 120, ellipsis: true,
      sorter: (a, b) => (a.brand ?? '').localeCompare(b.brand ?? ''),
      render: (v: string) => <Text style={{ fontSize: 12 }}>{v || '—'}</Text>,
    },
    {
      title: 'Código de barras', dataIndex: 'barCodes', width: 150,
      render: (v: string[] | undefined, r: Product) => {
        const codigos = (v ?? []).map(c => String(c ?? '').trim()).filter(Boolean)
        if (codigos.length === 0) {
          return <Tooltip title="Sin código: no se puede escanear en el POS">
            <Etiqueta color="warning" style={{ fontSize: 11 }}>Sin código</Etiqueta>
          </Tooltip>
        }
        const propio = codigos[0].toUpperCase() !== String(r.sku ?? '').toUpperCase()
        return (
          <Tooltip title={propio ? 'Código del fabricante' : 'Código interno de Lucía'}>
            <Text style={{ fontSize: 11, fontVariantNumeric: 'tabular-nums' }}>
              {codigos[0]}{codigos.length > 1 && ` +${codigos.length - 1}`}
            </Text>
          </Tooltip>
        )
      },
    },
    {
      title: 'Precio compra', dataIndex: 'purchasePrice', width: 115, align: 'right',
      sorter: (a, b) => Number(a.purchasePrice ?? 0) - Number(b.purchasePrice ?? 0),
      render: (v: number) => <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{fmtQ(v)}</Text>,
    },
    {
      title: 'Cuenta de ingresos', width: 190, ellipsis: true,
      render: (_: any, r: Product) => {
        const texto = cuenta(r.salesAccountId)
        return texto === '—'
          ? <Tooltip title="Sin cuenta de ingresos: la factura no se podrá contabilizar">
              <Etiqueta color="error" style={{ fontSize: 11 }}>Sin cuenta</Etiqueta>
            </Tooltip>
          : <Text style={{ fontSize: 11 }}>{texto}</Text>
      },
    },
    {
      title: 'Cuenta de inventario', width: 190, ellipsis: true,
      render: (_: any, r: Product) => {
        if (!r.isInventoriable) return <Text type="secondary" style={{ fontSize: 11 }}>N/A</Text>
        const texto = cuenta(r.inventoryAccountId)
        // Sin ella la venta NO falla: omite la línea de costo en silencio y el
        // inventario nunca se descarga en la contabilidad.
        return texto === '—'
          ? <Tooltip title="Sin cuenta de inventario: al vender no se descarga el inventario en la contabilidad">
              <Etiqueta color="error" style={{ fontSize: 11 }}>Sin cuenta</Etiqueta>
            </Tooltip>
          : <Text style={{ fontSize: 11 }}>{texto}</Text>
      },
    },
    columnaTexto('Descripción',  r => r.description ?? '', 200),
    columnaTexto('Categoría inv.', r => r.itemCategory ?? ''),
    columnaTexto('Trazabilidad',  r => ({ none: 'Ninguno', lot: 'Lote', serial: 'Serie' } as any)[r.trackingType] ?? ''),
    columnaTexto('Grupo',         r => (r.groupId ? gruposPorId.get(r.groupId) ?? '' : ''), 170),
    {
      // Con más de un almacén hace falta ver dónde está cada artículo; con uno
      // solo la columna sobra y por eso viene oculta.
      title: 'Almacén', width: 180, ellipsis: true,
      render: (_: any, r: Product) => {
        if (!r.isInventoriable) return <Text type="secondary" style={{ fontSize: 11 }}>N/A</Text>
        const texto = r.warehouseId ? almacenesPorId.get(r.warehouseId) ?? '' : ''
        return texto
          ? <Text style={{ fontSize: 11 }}>{texto}</Text>
          : <Tooltip title="Sin almacén asignado: con más de una bodega no se sabe dónde está">
              <Etiqueta color="warning" style={{ fontSize: 11 }}>Sin almacén</Etiqueta>
            </Tooltip>
      },
    },
    columnaTexto('Impuesto ventas',  r => (r.salesTaxId ? impuestosPorId.get(r.salesTaxId) ?? '' : ''), 190),
    columnaTexto('Impuesto compras', r => (r.purchaseTaxId ? impuestosPorId.get(r.purchaseTaxId) ?? '' : ''), 190),
    columnaTexto('Cuenta de costo',   r => cuenta(r.costAccountId), 190),
    columnaTexto('Cuenta de compras', r => cuenta(r.purchaseAccountId), 190),
    columnaTexto('Cuenta de ajustes', r => cuenta(r.adjustmentAccountId), 190),
    columnaTexto('Moneda',  r => r.currency ?? ''),
    columnaTexto('Se produce', r => (r.isProduced ? 'Sí' : 'No'), 100),
    columnaNumero('Último costo', r => r.lastCost, { moneda: true }),
    columnaNumero('Stock mínimo', r => r.minimumStock),
    columnaNumero('Stock máximo', r => r.maximumStock),
    columnaNumero('Cant. de reorden', r => r.reorderQuantity, { width: 125 }),
    columnaNumero('Peso (lb)', r => r.weight),
    {
      title: 'Punto reorden', dataIndex: 'reorderPoint', width: 110, align: 'right',
      sorter: (a, b) => Number(a.reorderPoint ?? 0) - Number(b.reorderPoint ?? 0),
      render: (v: number) => <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
        {v == null ? '—' : Number(v).toLocaleString('es-GT')}</Text>,
    },
    {
      // Cantidad × COSTO PROMEDIO, que es el método de valoración configurado y
      // lo que respalda el saldo de la cuenta de inventario. Con el precio de
      // compra —un dato maestro, no el costo de lo que hay en bodega— esta
      // columna diría una cosa y el balance otra.
      title: 'Valor en existencia', width: 150, align: 'right',
      sorter: (a, b) => (Number(a.stockOnHand ?? 0) * Number(a.averageCost ?? 0))
                      - (Number(b.stockOnHand ?? 0) * Number(b.averageCost ?? 0)),
      render: (_: any, r: Product) => {
        const stock = Number(r.stockOnHand ?? 0)
        const costo = Number(r.averageCost ?? 0)
        // Existencia con costo en cero no es un cero legítimo: es inventario sin
        // costo, y así entra al balance valuado en nada.
        if (stock > 0 && costo <= 0) {
          return (
            <Tooltip title="Hay existencia pero sin costo promedio: el inventario entraría al balance valuado en cero. Cárgale el saldo inicial desde Configuración › Cargas Iniciales.">
              <Etiqueta color="warning" style={{ fontSize: 11 }}>Sin costo</Etiqueta>
            </Tooltip>
          )
        }
        return <Text style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
          {fmtQ(stock * costo)}</Text>
      },
    },
    {
      // Cuatro botones no caben en 100px: el de eliminar quedaba cortado contra
      // el borde. Fija a la derecha para que no la tape el desplazamiento.
      title: 'Acciones',
      width: 150,
      fixed: 'right' as const,
      align: 'center' as const,
      render: (_: any, r: Product) => (
        <Space size={4}>
          <Tooltip title="Ver detalle">
            <Button
              type="text"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => navigate(`/inventario/${r.id}`)}
            />
          </Tooltip>
          <Tooltip title="Editar">
            <Button
              type="text"
              size="small"
              icon={<EditOutlined />}
              onClick={() => navigate(`/inventario/${r.id}/editar`)}
            />
          </Tooltip>
          {r.isActive === false ? (
            <Tooltip title="Activar">
              <Button
                type="text" size="small"
                icon={<CheckCircleOutlined style={{ color: colors.success }} />}
                onClick={() => bloquear(r, true)}
              />
            </Tooltip>
          ) : (
            <Tooltip title="Bloquear — lo saca del POS sin perder su historia">
              <Popconfirm
                title={`¿Bloquear «${r.name}»?`}
                description="Deja de aparecer en el POS y en los listados. Su historia se conserva."
                okText="Bloquear" cancelText="No"
                onConfirm={() => bloquear(r, false)}
              >
                <Button type="text" size="small" icon={<StopOutlined style={{ color: colors.accent }} />} />
              </Popconfirm>
            </Tooltip>
          )}
          <Tooltip title="Eliminar — solo si nunca tuvo movimiento">
            <Button
              type="text" size="small" danger
              icon={<DeleteOutlined />}
              onClick={() => intentarEliminar(r)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ]

  // «Acciones» no se puede ocultar: sin ella la fila queda sin forma de abrirse.
  const columnasOpcionales = columns
    .map(c => String((c as any).title ?? ''))
    .filter(t => t && t !== 'Acciones')

  // En el selector van primero las activas, en su orden: así se arrastran para
  // reordenarlas y debajo quedan las que aún no se muestran.
  const ordenDelSelector = [
    ...columnasVisibles.filter(t => columnasOpcionales.includes(t)),
    ...columnasOpcionales.filter(t => !columnasVisibles.includes(t)),
  ]

  // El orden sale de la elección del usuario, no del orden del código: por eso
  // se recorre `columnasVisibles` y no `columns`. «Acciones» va siempre al final.
  const porTitulo = new Map(columns.map(c => [String((c as any).title ?? ''), c]))
  const columnasMostradas = [
    ...columnasVisibles.map(t => porTitulo.get(t)).filter(Boolean) as ColumnsType<Product>,
    ...columns.filter(c => String((c as any).title ?? '') === 'Acciones'),
  ]

  /** Mueve una columna al lugar de otra, al soltarla encima. */
  const moverColumna = (desde: string, hasta: string) => {
    if (desde === hasta) return
    setColumnasVisibles(v => {
      const orden = v.filter(t => t !== desde)
      const destino = orden.indexOf(hasta)
      orden.splice(destino < 0 ? orden.length : destino, 0, desde)
      return orden
    })
  }

  return (
    <div>
      {/* ── Header ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <Title level={4} style={{ margin: 0, color: colors.ink }}>
            <InboxOutlined style={{ marginRight: 8 }} />
            Inventario de Artículos
          </Title>
          <Text type="secondary">Gestiona tus productos, servicios y materiales</Text>
        </div>
        <Space>
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                {
                  key: '__ayuda',
                  disabled: true,
                  label: (
                    <Text type="secondary" style={{ fontSize: 11 }}>
                      Arrastra para cambiarlas de lugar
                    </Text>
                  ),
                },
                ...ordenDelSelector.map(t => ({
                  key: t,
                  label: (
                    <div
                      draggable
                      onDragStart={e => { e.dataTransfer.setData('text/plain', t) }}
                      onDragOver={e => e.preventDefault()}
                      onDrop={e => {
                        e.preventDefault()
                        moverColumna(e.dataTransfer.getData('text/plain'), t)
                      }}
                      style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'grab' }}
                    >
                      <HolderOutlined style={{ color: colors.muted2, fontSize: 11 }} />
                      <Checkbox
                        checked={columnasVisibles.includes(t)}
                        onChange={e => setColumnasVisibles(v =>
                          e.target.checked ? [...v, t] : v.filter(x => x !== t))}
                      >{t}</Checkbox>
                    </div>
                  ),
                })),
              ],
            }}
          >
            <Button icon={<SettingOutlined />}>Columnas</Button>
          </Dropdown>
          <Button icon={<DownloadOutlined />} onClick={descargarArticulos}>
            Descargar artículos
          </Button>
          <Button icon={<UploadOutlined />} onClick={() => setCargaOpen(true)}>
            Cargar inventario
          </Button>
          <Button icon={<PrinterOutlined />} onClick={() => setEtiquetasOpen(true)}>
            Imprimir etiquetas
          </Button>
          <Button icon={<BarcodeOutlined />} onClick={regenerarCodigos}>
            Regenerar códigos de barras
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => navigate('/inventario/nuevo')}
          >
            Nuevo artículo
          </Button>
        </Space>
      </div>

      <CargaMasivaModal
        open={cargaOpen}
        onClose={() => setCargaOpen(false)}
        onCargado={load}
      />

      <EtiquetasModal
        open={etiquetasOpen}
        seleccionados={etiquetasSeleccion}
        articulos={filteredProducts}
        onClose={() => setEtiquetasOpen(false)}
      />

      {/* ── KPI Strip ── */}
      <Row gutter={16} style={{ marginBottom: 20 }}>
        <Col xs={24} sm={12} md={6}>
          <Card size="small" style={{ borderRadius: 8 }}>
            <Statistic
              title="Artículos activos"
              value={activeProducts.length}
              valueStyle={{ color: colors.ink, fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card size="small" style={{ borderRadius: 8 }}>
            <Statistic
              title="Total SKUs"
              value={skuCount}
              valueStyle={{ color: colors.action, fontWeight: 700 }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card size="small" style={{ borderRadius: 8 }}>
            <Statistic
              title="Valor total inventario"
              value={totalValue}
              precision={2}
              prefix="Q"
              valueStyle={{ color: colors.success, fontWeight: 700, fontSize: 18 }}
              formatter={v => Number(v).toLocaleString('es-GT', { minimumFractionDigits: 2 })}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} md={6}>
          <Card size="small" style={{ borderRadius: 8, borderColor: belowMinCount > 0 ? colors.accent : undefined }}>
            <Statistic
              title="Artículos bajo mínimo"
              value={belowMinCount}
              prefix={belowMinCount > 0 ? <WarningOutlined style={{ color: colors.accent }} /> : undefined}
              valueStyle={{ color: belowMinCount > 0 ? colors.accent : colors.success, fontWeight: 700 }}
            />
          </Card>
        </Col>
      </Row>

      {/* ── Filter Bar ── */}
      <Card size="small" style={{ borderRadius: 8, marginBottom: 16 }}>
        <Row gutter={12} align="middle">
          <Col xs={24} sm={8} md={7}>
            <Input
              prefix={<SearchOutlined style={{ color: colors.muted2 }} />}
              placeholder="Buscar por nombre, SKU..."
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1) }}
              allowClear
            />
          </Col>
          <Col xs={12} sm={6} md={5}>
            <Select
              style={{ width: '100%' }}
              placeholder="Tipo de artículo"
              allowClear
              value={itemType}
              onChange={v => { setItemType(v); setPage(1) }}
            >
              <Option value="bien">Bien</Option>
              <Option value="servicio">Servicio</Option>
              <Option value="exento">Exento</Option>
              <Option value="importado">Importado</Option>
            </Select>
          </Col>
          <Col xs={12} sm={6} md={5}>
            <Select
              style={{ width: '100%' }}
              placeholder="Uso"
              allowClear
              value={usageType}
              onChange={v => { setUsageType(v); setPage(1) }}
            >
              <Option value="purchase">Solo compra</Option>
              <Option value="sale">Solo venta</Option>
              <Option value="both">Compra y venta</Option>
            </Select>
          </Col>
          <Col xs={24} sm={4} md={4}>
            <Space>
              <Switch
                size="small"
                checked={lowStock}
                onChange={v => { setLowStock(v); setPage(1) }}
              />
              <Text style={{ fontSize: 13 }}>Solo bajo mínimo</Text>
            </Space>
            <Space>
              <Switch
                size="small"
                checked={verBloqueados}
                onChange={v => { setVerBloqueados(v); setPage(1) }}
              />
              <Text style={{ fontSize: 13 }}>Ver bloqueados</Text>
            </Space>
          </Col>
          <Col>
            <Badge count={invActiveCount} size="small">
              <Button
                icon={<FilterOutlined />}
                onClick={openInvFilters}
                style={invActiveCount > 0 ? { borderColor: colors.action, color: colors.action } : undefined}
              >
                Filtros
              </Button>
            </Badge>
          </Col>
        </Row>
      </Card>

      {/* ── Table ── */}
      <Card style={{ borderRadius: 8 }} bodyStyle={{ padding: 0 }}>
        <ResponsiveTable
          columns={columnasMostradas}
          rowSelection={{
            selectedRowKeys: etiquetasSeleccion,
            onChange: keys => setEtiquetasSeleccion(keys as string[]),
            preserveSelectedRowKeys: true,
          }}
          dataSource={filteredProducts}
          loading={loading}
          rowKey="id"
          size="small"
          showSorterTooltip={false}
          scroll={{ x: 'max-content', y: 'calc(100vh - 312px)' }}
          mobileEmptyText="Sin artículos"
          renderMobileCard={(r: any) => (
            <MobileCard
              title={r.name}
              subtitle={<span style={{ fontVariantNumeric: 'tabular-nums' }}>{r.sku}</span>}
              amount={r.isInventoriable
                ? `${Number(r.stockOnHand ?? 0).toLocaleString('es-GT')} ${r.unit ?? ''}`.trim()
                : undefined}
              amountSub={r.salePrice != null
                ? `Q ${Number(r.salePrice).toLocaleString('es-GT', { minimumFractionDigits: 2 })}`
                : undefined}
              status={r.isActive === false
                ? <Etiqueta>Inactivo</Etiqueta>
                : (r.isInventoriable && r.minimumStock != null && Number(r.stockOnHand) < Number(r.minimumStock)
                    ? <Etiqueta color={colors.danger} style={{ margin: 0 }}>Bajo mínimo</Etiqueta>
                    : undefined)}
              chevron={false}
            />
          )}
          pagination={{
            current: page,
            pageSize: limit,
            total,
            showSizeChanger: true,
            pageSizeOptions: [50, 100, 200, 500],
            showTotal: (t, [desde, hasta]) => `${desde}-${hasta} de ${t} artículos`,
            onChange: (p, tamano) => {
              // Cambiar el tamaño de página desde la página 7 dejaba al usuario
              // en una página que ya no existe, con la tabla vacía.
              if (tamano !== limit) { setLimit(tamano); setPage(1) }
              else setPage(p)
            },
          }}
          locale={{
            emptyText: (
              <Empty
                image={<InboxOutlined style={{ fontSize: 48, color: colors.muted2 }} />}
                description={
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 500, color: colors.muted, marginBottom: 8 }}>
                      Sin artículos registrados
                    </div>
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => navigate('/inventario/nuevo')}
                    >
                      Crear primer artículo
                    </Button>
                  </div>
                }
              />
            ),
          }}
        />
      </Card>
      {/* Drawer filtros avanzados */}
      <Drawer
        title="Filtros avanzados"
        placement="right"
        width={340}
        open={invFilterOpen}
        onClose={() => setInvFilterOpen(false)}
        footer={
          <Space style={{ justifyContent: 'flex-end', width: '100%' }}>
            <Button onClick={clearInvFilters}>Limpiar todo</Button>
            <Button type="primary" onClick={applyInvFiltersHandler}>Aplicar</Button>
          </Space>
        }
      >
        <Text strong style={{ fontSize: 12, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1 }}>Identificación</Text>
        <div style={{ display: 'grid', gap: 10, marginTop: 8, marginBottom: 16 }}>
          <Input placeholder="SKU" size="small" value={invDraft.filterSku ?? ''} onChange={e => setInvDraft(d => ({ ...d, filterSku: e.target.value || undefined }))} allowClear />
        </div>
        <Divider style={{ margin: '0 0 16px' }} />
        <Text strong style={{ fontSize: 12, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1 }}>Stock</Text>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8, marginBottom: 16 }}>
          <InputNumber placeholder="Mín" size="small" style={{ width: '100%' }} value={invDraft.filterStockMin ?? null} onChange={v => setInvDraft(d => ({ ...d, filterStockMin: v ?? null }))} min={0} />
          <InputNumber placeholder="Máx" size="small" style={{ width: '100%' }} value={invDraft.filterStockMax ?? null} onChange={v => setInvDraft(d => ({ ...d, filterStockMax: v ?? null }))} min={0} />
        </div>
        <Divider style={{ margin: '0 0 16px' }} />
        <Text strong style={{ fontSize: 12, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1 }}>Costo promedio</Text>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8, marginBottom: 16 }}>
          <InputNumber placeholder="Mín" size="small" style={{ width: '100%' }} value={invDraft.filterCostMin ?? null} onChange={v => setInvDraft(d => ({ ...d, filterCostMin: v ?? null }))} min={0} prefix="Q" />
          <InputNumber placeholder="Máx" size="small" style={{ width: '100%' }} value={invDraft.filterCostMax ?? null} onChange={v => setInvDraft(d => ({ ...d, filterCostMax: v ?? null }))} min={0} prefix="Q" />
        </div>
        <Divider style={{ margin: '0 0 16px' }} />
        <Text strong style={{ fontSize: 12, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1 }}>Precio de venta</Text>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
          <InputNumber placeholder="Mín" size="small" style={{ width: '100%' }} value={invDraft.filterPriceMin ?? null} onChange={v => setInvDraft(d => ({ ...d, filterPriceMin: v ?? null }))} min={0} prefix="Q" />
          <InputNumber placeholder="Máx" size="small" style={{ width: '100%' }} value={invDraft.filterPriceMax ?? null} onChange={v => setInvDraft(d => ({ ...d, filterPriceMax: v ?? null }))} min={0} prefix="Q" />
        </div>
      </Drawer>
    </div>
  )
}
