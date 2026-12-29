import { useState, useEffect, useCallback, createContext, useContext, type CSSProperties } from 'react'
import {
  Card, Select, Button, Space, Typography, Table,
  InputNumber, Tooltip, message, Spin, Badge, Divider,
} from 'antd'
import {
  CalculatorOutlined, FileProtectOutlined, CheckCircleOutlined,
  EditOutlined, SaveOutlined, CloseOutlined, FileDoneOutlined,
  ArrowLeftOutlined, FilePdfOutlined,
} from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import dayjs, { type Dayjs } from 'dayjs'
import { useCompanyStore } from '../../store/companyStore'
import {
  type DeclaracionIva,
  getDeclaracionesIva, generarBorradorIva,
  generarPolizaBorradorIva, marcarIvaPresentada, actualizarDeclaracionIva,
  sincronizarEstadoIva,
} from '../../api/reportes'
import ResponsiveTable from '../../components/responsive/ResponsiveTable'
import { colors } from '../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../components/ui'

const { Title, Text } = Typography
const { Option } = Select

const BD    = `1px solid ${colors.borderStrong}`
const CELL: CSSProperties = { padding: '3px 8px', borderBottom: BD, fontSize: 12, verticalAlign: 'middle' }
const NUM:  CSSProperties = { ...CELL, textAlign: 'right', width: 112, borderLeft: BD, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }
const SEC:  CSSProperties = { padding: '4px 8px', background: colors.ink, color: colors.surface, fontWeight: 700, fontSize: 11, letterSpacing: 0.3, borderBottom: BD }
const CHD:  CSSProperties = { ...NUM, background: colors.ink, color: colors.surface, fontWeight: 700, textAlign: 'center', borderBottom: BD }
const SUB:  CSSProperties = { ...CELL, background: colors.neutralSoft, fontWeight: 700 }
const SNUM: CSSProperties = { ...NUM,  background: colors.neutralSoft, fontWeight: 700 }
const ECELL:CSSProperties = { ...CELL, background: colors.accentSoft }
const ENUM: CSSProperties = { ...NUM,  background: colors.accentSoft }
const PCELL:CSSProperties = { ...CELL, background: colors.dangerSoft, fontWeight: 700, color: colors.danger }
const PNUM: CSSProperties = { ...NUM,  background: colors.dangerSoft, fontWeight: 700, color: colors.danger }
const CCELL:CSSProperties = { ...CELL, fontSize: 10.5, color: colors.muted }
const CODE: CSSProperties = { fontSize: 9, color: colors.muted2, fontFamily: 'monospace', marginLeft: 5, letterSpacing: 0.5 }

const STATUS_TAG: Record<string, { color: string; label: string }> = {
  borrador:        { color: 'default', label: 'Borrador' },
  poliza_generada: { color: 'blue',    label: 'Póliza Borrador' },
  presentada:      { color: 'green',   label: 'Presentada' },
}

const MESES = [
  { value: 1,  label: 'Enero' },      { value: 2,  label: 'Febrero' },
  { value: 3,  label: 'Marzo' },      { value: 4,  label: 'Abril' },
  { value: 5,  label: 'Mayo' },       { value: 6,  label: 'Junio' },
  { value: 7,  label: 'Julio' },      { value: 8,  label: 'Agosto' },
  { value: 9,  label: 'Septiembre' }, { value: 10, label: 'Octubre' },
  { value: 11, label: 'Noviembre' },  { value: 12, label: 'Diciembre' },
]

const r2  = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const addBusinessDays = (date: Dayjs, n: number): Dayjs => {
  let count = 0; let d = date
  while (count < n) { d = d.add(1, 'day'); if (d.day() !== 0 && d.day() !== 6) count++ }
  return d
}
// Julio tiene plazo reducido de 20 días hábiles; el resto 30 (SAT Guatemala)
const businessDaysForMonth = (mes: number) => (mes === 7 ? 20 : 30)

// ─── Filas del formulario ─────────────────────────────────────────────────────
// Viven fuera de la página a propósito. Definidas dentro, React las tomaba por
// componentes distintos en cada render y volvía a montar cada casilla: al escribir
// un importe se perdía el foco tras la primera tecla. El modo edición viaja por
// contexto para no repetirlo en las cuarenta filas.
export const ModoEdicion = createContext(false)

const MARCA_EDICION = <span style={{ fontSize: 10, color: colors.accent, marginLeft: 6 }}>▼</span>

/** Importe con dos decimales: casilla de captura en edición, texto en lectura. */
export function NI({ val, onChange }: { val: number; onChange: (v: number) => void }) {
  const editing = useContext(ModoEdicion)
  return editing ? (
    <InputNumber size="small" value={val} onChange={nv => onChange(nv ?? 0)}
      min={0} precision={2} controls={false}
      style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} />
  ) : (
    <span>{val !== 0 ? fmt(val) : ''}</span>
  )
}

/** Cantidad de operaciones: entero, sin decimales. */
function NIcount({ val, onChange }: { val: number; onChange: (v: number) => void }) {
  const editing = useContext(ModoEdicion)
  return editing ? (
    <InputNumber size="small" value={val} onChange={nv => onChange(nv ?? 0)}
      min={0} precision={0} controls={false}
      style={{ width: '100%', fontFamily: 'monospace', fontSize: 12, textAlign: 'center' }} />
  ) : (
    <span>{val !== 0 ? val : ''}</span>
  )
}

/** Fila fija sin código de impuesto vinculado (siempre 0 para este régimen). */
function ZRow({ label }: { label: string }) {
  return <tr><td style={CCELL}>{label}</td><td style={NUM}></td><td style={NUM}></td></tr>
}

/** Fila de conteo (sección 9.1) con emitidas y recibidas. */
function CRow({ label, em, onEm, re, onRe }: {
  label: string; em: number; onEm: (v: number) => void; re: number; onRe: (v: number) => void
}) {
  const editing = useContext(ModoEdicion)
  return (
    <tr>
      <td style={editing ? ECELL : CELL}>{label}{editing ? MARCA_EDICION : null}</td>
      <td style={{ ...(editing ? ENUM : NUM), textAlign: 'center' }}><NIcount val={em} onChange={onEm} /></td>
      <td style={{ ...(editing ? ENUM : NUM), textAlign: 'center' }}><NIcount val={re} onChange={onRe} /></td>
    </tr>
  )
}

/** Fila editable: BASE + IVA opcional; taxCode es informativo. */
export function ERow({ label, taxCode, baseVal, onBase, ivaVal, onIva }: {
  label: string; taxCode?: string
  baseVal: number; onBase: (v: number) => void
  ivaVal?: number; onIva?: (v: number) => void
}) {
  const editing = useContext(ModoEdicion)
  return (
    <tr>
      <td style={editing ? ECELL : CELL}>
        {label}{editing ? MARCA_EDICION : null}
        {taxCode && <span style={CODE}>{taxCode}</span>}
      </td>
      <td style={editing ? ENUM : NUM}><NI val={baseVal} onChange={onBase} /></td>
      <td style={editing ? ENUM : NUM}>
        {ivaVal !== undefined && onIva !== undefined
          ? <NI val={ivaVal} onChange={onIva} />
          : null}
      </td>
    </tr>
  )
}

// ─── Tipos de desglose ────────────────────────────────────────────────────────
interface CatBI { base: number; iva: number }
interface CatB  { base: number }

interface EditVentas {
  exento:           CatB
  vehiculosAntiguos: CatB    // Exento — vehículos 2+ años
  vehiculosNuevos:  CatBI    // Gravado — vehículos año en curso/siguiente/anterior
  bienes:           CatBI    // RG-V01
  servicios:        CatBI    // RG-V02
  exportacion:      CatBI    // RG-V03 — el total que Lucía calcula de los libros
  // ── Cuadro 4: el desglose que pide la SAT ────────────────────────────────
  // Lucía sabe cuánto se exportó, no a qué destino: el reparto entre
  // Centroamérica y el resto del mundo lo pone el contador. Lo calculado nace
  // en «resto del mundo», que es donde cae la mayoría, y se mueve a mano.
  exportacionCA:        CatB   // Exportaciones a Centro América
  exportacionResto:     CatB   // Exportaciones al resto del mundo
  transferenciasFyduca: CatB   // Transferencias con FYDUCA
  medicamentosExp:      CatB   // Ventas de medicamentos genéricos
  vehiculosAntiguosExp: CatB
  vehiculosNuevosExp:   CatB
  creditoRegimenEspecial:   CatB  // Débito — crédito recibido del régimen
  debitoFacturasEspeciales: CatB  // Débito — facturas especiales de exportadores
}

interface EditCompras {
  medicamentos:           CatB    // Exento
  pequenoContribuyente:   CatB    // RG-C06 — sin crédito IVA
  vehiculosAntiguos:      CatB    // Exento — vehículos 2+ años
  vehiculosNuevos:        CatBI   // Gravado — vehículos año en curso
  exento:                 CatB    // RG-C04 — sin crédito (incluye IDP y Turismo)
  combustibles:           CatBI   // RG-C08
  bienes:                 CatBI   // RG-C01
  servicios:              CatBI   // RG-C02
  fyduca:                 CatBI   // FYDUCA — Factura Única CA
  importacion:            CatBI   // RG-C03
  activosFijos:           CatBI   // RG-C05 — locales
  activosFijosImportados: CatBI   // Activos fijos importados
  // ── Cuadro 6: compras con crédito de EXPORTACIÓN ──────────────────────────
  // Espeja al cuadro 5: el 2237 repite los mismos renglones para las compras
  // que dan crédito por exportación, más los tres propios del exportador.
  pequenoContribuyenteExportacion: CatB    // RG-C11 — sin crédito IVA
  combustiblesExportacion:         CatBI
  bienesExportacion:               CatBI   // RG-C10 — «otras compras»
  serviciosExportacion:            CatBI   // RG-C09
  importacionCAExportacion:        CatBI   // Importaciones de Centroamérica
  fyducaExportacion:               CatBI   // Adquisiciones con FYDUCA
  importacionRestoExportacion:     CatBI   // Importaciones del resto del mundo
  activosFijosExportacion:         CatBI
  activosFijosImpExportacion:      CatBI
  facturasEspecialesExportacion:   CatBI   // Crédito de facturas especiales
  retencionesExportacion:          CatB    // (-) Retenciones practicadas
  retencionIva:           number  // Constancias recibidas de clientes
}

interface EditValues { ventas: EditVentas; compras: EditCompras }

interface CountPair { emitidas: number; recibidas: number }
interface EditCounts {
  facturas:     CountPair
  fyduca:       CountPair
  exencion:     CountPair
  insumos:      CountPair
  retencionIva: CountPair
  especiales:   CountPair
  notasCredito: CountPair
  notasDebito:  CountPair
}

const EMPTY_COUNTS: EditCounts = {
  facturas:     { emitidas: 0, recibidas: 0 },
  fyduca:       { emitidas: 0, recibidas: 0 },
  exencion:     { emitidas: 0, recibidas: 0 },
  insumos:      { emitidas: 0, recibidas: 0 },
  retencionIva: { emitidas: 0, recibidas: 0 },
  especiales:   { emitidas: 0, recibidas: 0 },
  notasCredito: { emitidas: 0, recibidas: 0 },
  notasDebito:  { emitidas: 0, recibidas: 0 },
}

const EMPTY_V: EditVentas = {
  exento:            { base: 0 },
  vehiculosAntiguos: { base: 0 },
  vehiculosNuevos:   { base: 0, iva: 0 },
  bienes:            { base: 0, iva: 0 },
  servicios:         { base: 0, iva: 0 },
  exportacion:       { base: 0, iva: 0 },
  exportacionCA:        { base: 0 },
  exportacionResto:     { base: 0 },
  transferenciasFyduca: { base: 0 },
  medicamentosExp:      { base: 0 },
  vehiculosAntiguosExp: { base: 0 },
  vehiculosNuevosExp:   { base: 0 },
  creditoRegimenEspecial:   { base: 0 },
  debitoFacturasEspeciales: { base: 0 },
}
const EMPTY_C: EditCompras = {
  medicamentos:           { base: 0 },
  pequenoContribuyente:   { base: 0 },
  vehiculosAntiguos:      { base: 0 },
  vehiculosNuevos:        { base: 0, iva: 0 },
  exento:                 { base: 0 },
  combustibles:           { base: 0, iva: 0 },
  bienes:                 { base: 0, iva: 0 },
  servicios:              { base: 0, iva: 0 },
  fyduca:                 { base: 0, iva: 0 },
  importacion:            { base: 0, iva: 0 },
  activosFijos:           { base: 0, iva: 0 },
  activosFijosImportados: { base: 0, iva: 0 },
  pequenoContribuyenteExportacion: { base: 0 },
  combustiblesExportacion:         { base: 0, iva: 0 },
  bienesExportacion:               { base: 0, iva: 0 },
  serviciosExportacion:            { base: 0, iva: 0 },
  importacionCAExportacion:        { base: 0, iva: 0 },
  fyducaExportacion:               { base: 0, iva: 0 },
  importacionRestoExportacion:     { base: 0, iva: 0 },
  activosFijosExportacion:         { base: 0, iva: 0 },
  activosFijosImpExportacion:      { base: 0, iva: 0 },
  facturasEspecialesExportacion:   { base: 0, iva: 0 },
  retencionesExportacion:          { base: 0 },
  retencionIva:           0,
}

const snapshotToEdit = (d: DeclaracionIva): EditValues => {
  const vd = d.snapshot?.ventasDesglose
  const cd = d.snapshot?.comprasDesglose
  if (vd && cd) {
    return {
      ventas: {
        exento:            { base: Number(vd.exento?.base             ?? 0) },
        vehiculosAntiguos: { base: Number(vd.vehiculosAntiguos?.base  ?? 0) },
        vehiculosNuevos:   { base: Number(vd.vehiculosNuevos?.base    ?? 0), iva: Number(vd.vehiculosNuevos?.iva ?? 0) },
        bienes:            { base: Number(vd.bienes?.base             ?? 0), iva: Number(vd.bienes?.iva         ?? 0) },
        servicios:         { base: Number(vd.servicios?.base          ?? 0), iva: Number(vd.servicios?.iva      ?? 0) },
        exportacion:       { base: Number(vd.exportacion?.base        ?? 0), iva: Number(vd.exportacion?.iva    ?? 0) },
        /**
         * El cuadro 4 pide el destino, y Lucía sabe cuánto se exportó pero no
         * a dónde. Lo calculado nace en «resto del mundo», que es donde cae la
         * mayoría, y el contador lo mueve a Centroamérica o a FYDUCA si toca.
         */
        exportacionCA:        { base: Number(vd.exportacionCA?.base ?? 0) },
        exportacionResto:     { base: Number(vd.exportacionResto?.base ?? vd.exportacion?.base ?? 0) },
        transferenciasFyduca: { base: Number(vd.transferenciasFyduca?.base ?? 0) },
        medicamentosExp:      { base: Number(vd.medicamentosExp?.base ?? 0) },
        vehiculosAntiguosExp: { base: Number(vd.vehiculosAntiguosExp?.base ?? 0) },
        vehiculosNuevosExp:   { base: Number(vd.vehiculosNuevosExp?.base ?? 0) },
        creditoRegimenEspecial:   { base: Number(vd.creditoRegimenEspecial?.base ?? 0) },
        debitoFacturasEspeciales: { base: Number(vd.debitoFacturasEspeciales?.base ?? 0) },
      },
      compras: {
        medicamentos:           { base: Number(cd.medicamentos?.base           ?? 0) },
        pequenoContribuyente:   { base: Number(cd.pequenoContribuyente?.base   ?? 0) },
        vehiculosAntiguos:      { base: Number(cd.vehiculosAntiguos?.base      ?? 0) },
        vehiculosNuevos:        { base: Number(cd.vehiculosNuevos?.base        ?? 0), iva: Number(cd.vehiculosNuevos?.iva        ?? 0) },
        exento:                 { base: Number(cd.exento?.base                 ?? 0) },
        combustibles:           { base: Number(cd.combustibles?.base           ?? 0), iva: Number(cd.combustibles?.iva           ?? 0) },
        bienes:                 { base: Number(cd.bienes?.base                 ?? 0), iva: Number(cd.bienes?.iva                 ?? 0) },
        servicios:              { base: Number(cd.servicios?.base              ?? 0), iva: Number(cd.servicios?.iva              ?? 0) },
        fyduca:                 { base: Number(cd.fyduca?.base                 ?? 0), iva: Number(cd.fyduca?.iva                 ?? 0) },
        importacion:            { base: Number(cd.importacion?.base            ?? 0), iva: Number(cd.importacion?.iva            ?? 0) },
        activosFijos:           { base: Number(cd.activosFijos?.base           ?? 0), iva: Number(cd.activosFijos?.iva           ?? 0) },
        activosFijosImportados: { base: Number(cd.activosFijosImportados?.base ?? 0), iva: Number(cd.activosFijosImportados?.iva ?? 0) },
        pequenoContribuyenteExportacion: { base: Number(cd.pequenoContribuyenteExportacion?.base ?? 0) },
        combustiblesExportacion:         { base: Number(cd.combustiblesExportacion?.base ?? 0),         iva: Number(cd.combustiblesExportacion?.iva ?? 0) },
        bienesExportacion:               { base: Number(cd.bienesExportacion?.base ?? 0),               iva: Number(cd.bienesExportacion?.iva ?? 0) },
        serviciosExportacion:            { base: Number(cd.serviciosExportacion?.base ?? 0),            iva: Number(cd.serviciosExportacion?.iva ?? 0) },
        importacionCAExportacion:        { base: Number(cd.importacionCAExportacion?.base ?? 0),        iva: Number(cd.importacionCAExportacion?.iva ?? 0) },
        fyducaExportacion:               { base: Number(cd.fyducaExportacion?.base ?? 0),               iva: Number(cd.fyducaExportacion?.iva ?? 0) },
        importacionRestoExportacion:     { base: Number(cd.importacionRestoExportacion?.base ?? 0),     iva: Number(cd.importacionRestoExportacion?.iva ?? 0) },
        activosFijosExportacion:         { base: Number(cd.activosFijosExportacion?.base ?? 0),         iva: Number(cd.activosFijosExportacion?.iva ?? 0) },
        activosFijosImpExportacion:      { base: Number(cd.activosFijosImpExportacion?.base ?? 0),      iva: Number(cd.activosFijosImpExportacion?.iva ?? 0) },
        facturasEspecialesExportacion:   { base: Number(cd.facturasEspecialesExportacion?.base ?? 0),   iva: Number(cd.facturasEspecialesExportacion?.iva ?? 0) },
        retencionesExportacion:          { base: Number(cd.retencionesExportacion?.base ?? 0) },
        retencionIva:           Number(cd.retencionIva ?? d.retencionIva ?? 0),
      },
    }
  }
  // Fallback para snapshots sin desglose guardado
  return {
    ventas:  { ...EMPTY_V, servicios: { base: Number(d.baseVentas), iva: Number(d.ivaDebitoFiscal) } },
    compras: { ...EMPTY_C, bienes: { base: Number(d.baseCompras), iva: Number(d.ivaCreditoFiscal) }, retencionIva: Number(d.retencionIva) },
  }
}

const snapshotToCounts = (d: DeclaracionIva): EditCounts => {
  const saved = (d.snapshot?.comprasDesglose as any)?.counts9_1 as EditCounts | undefined
  if (saved) return saved
  return {
    ...EMPTY_COUNTS,
    facturas: {
      emitidas:  d.snapshot?.ventas?.count  ?? 0,
      recibidas: d.snapshot?.compras?.count ?? 0,
    },
    notasCredito: {
      emitidas:  (d.snapshot?.notasCredito as any)?.emitidas_count  ?? 0,
      recibidas: (d.snapshot?.notasCredito as any)?.recibidas_count ?? 0,
    },
  }
}

// ─── Componente principal ─────────────────────────────────────────────────────
export default function Declaracion2237() {
  const now = dayjs()
  const navigate = useNavigate()
  const activeCompany = useCompanyStore(s => s.activeCompany)

  const [mes,  setMes]  = useState<number>(now.month() + 1)
  const [anio, setAnio] = useState<number>(now.year())
  const [decl,  setDecl]  = useState<DeclaracionIva | null>(null)
  const [lista, setLista] = useState<DeclaracionIva[]>([])
  const [loading,     setLoading]     = useState(false)
  const [calcLoading, setCalcLoading] = useState(false)
  const [saveLoading, setSaveLoading] = useState(false)
  const [editing, setEditing] = useState(false)
  /**
   * «¿Realiza operaciones de exportación y/o transferencia?» — habilita los
   * cuadros 4 y 6. Arranca con lo que dicen los libros del período.
   */
  const [exporta, setExporta] = useState(false)
  /**
   * Los tres remanentes del formulario. Cada uno sale del saldo de SU cuenta
   * al cierre del mes anterior, que el servidor ya calcula:
   *   local 125001 · exportación 125002 · retenciones de IVA 125005
   * Se pueden corregir a mano, como cualquier cifra del 2237.
   */
  /**
   * Marcar o desmarcar la casilla de exportación se guarda solo.
   *
   * Es la pregunta que abre los cuadros 4 y 6, no una cifra: obligar a entrar
   * en «Editar valores» para contestarla dejaba al usuario sin forma de ver
   * el cuadro 6 de una compra que ya había reclasificado.
   */
  const cambiarExporta = async (valor: boolean) => {
    setExporta(valor)
    if (!decl) return
    try {
      await actualizarDeclaracionIva(decl.id, { realizaExportaciones: valor })
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo guardar la casilla de exportación'))
    }
  }

  const [remanenteExp, setRemanenteExp] = useState(0)
  const [remanenteRet, setRemanenteRet] = useState(0)
  /** Lo que la SAT devolvió a la cuenta bancaria: resta del remanente. */
  const [acreditamientoRet, setAcreditamientoRet] = useState(0)
  const [ev, setEv] = useState<EditValues>({ ventas: EMPTY_V, compras: EMPTY_C })
  const [ec, setEc] = useState<EditCounts>(EMPTY_COUNTS)
  const [remanente, setRemanente] = useState(0)

  const syncEdit = useCallback((d: DeclaracionIva) => {
    setEv(snapshotToEdit(d))
    setEc(snapshotToCounts(d))
    setRemanente(r2(Number(d.remanentePeriodoAnterior ?? d.snapshot?.remanentePeriodoAnterior ?? 0)))
    /**
     * El check de exportación: lo que el servidor propuso según los libros, y
     * si el snapshot no lo trae —declaraciones de antes de este cambio— se
     * deduce de si hubo exportaciones en el período.
     */
    const rem = d.snapshot?.remanentes
    setRemanenteExp(r2(Number(rem?.exportacion ?? 0)))
    setRemanenteRet(r2(Number(rem?.retenciones ?? 0)))
    setAcreditamientoRet(r2(Number(d.snapshot?.acreditamientoRetenciones ?? 0)))
    const propuesto = d.snapshot?.realizaExportaciones;
    setExporta(typeof propuesto === 'boolean'
      ? propuesto
      : Number(d.snapshot?.ventasDesglose?.exportacion?.base ?? 0) > 0)
  }, [])

  const updateDecl = (result: DeclaracionIva) => {
    setDecl(result); syncEdit(result)
    setLista(prev => {
      const idx = prev.findIndex(x => x.id === result.id)
      return idx >= 0 ? prev.map((x, i) => i === idx ? result : x) : [result, ...prev]
    })
  }

  const catchMsg = (e: unknown, fallback: string) => {
    const err = e as any
    const msg = err?.response?.data?.error?.message ?? err?.response?.data?.message ?? err?.message ?? fallback
    message.error(typeof msg === 'string' ? msg : JSON.stringify(msg))
  }

  useEffect(() => {
    getDeclaracionesIva()
      .then(d => {
        setLista(d)
        const found = d.find(x => x.mes === mes && x.anio === anio)
        if (found) { setDecl(found); syncEdit(found) }
      })
      .catch(() => {})
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Si la póliza ya fue publicada en Diarios Manuales, sincroniza el estado automáticamente
  useEffect(() => {
    if (!decl || decl.status !== 'poliza_generada' || !decl.polizaId) return
    sincronizarEstadoIva(decl.id).then(updated => {
      if (updated.status !== decl.status) updateDecl(updated)
    }).catch(() => {})
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decl?.id, decl?.status])

  const handleCalcular = async () => {
    setCalcLoading(true)
    try {
      const result = await generarBorradorIva(mes, anio)
      updateDecl(result); setEditing(false)
      message.success('Borrador calculado correctamente')
    } catch (e) { catchMsg(e, 'Error al calcular') }
    finally { setCalcLoading(false) }
  }

  const handleEditar   = () => { if (decl) { syncEdit(decl); setEditing(true) } }
  const handleCancelar = () => { if (decl) syncEdit(decl); setEditing(false) }

  const handleGuardar = async () => {
    if (!decl) return
    setSaveLoading(true)
    try {
      const v = ev.ventas; const c = ev.compras
      const ivaDebitoFiscal  = r2(v.vehiculosNuevos.iva + v.bienes.iva + v.servicios.iva + v.exportacion.iva)
      const ivaCreditoFiscal = r2(c.vehiculosNuevos.iva + c.combustibles.iva + c.bienes.iva + c.servicios.iva + c.fyduca.iva + c.importacion.iva + c.activosFijos.iva + c.activosFijosImportados.iva)
      const baseVentas  = r2(v.exento.base + v.vehiculosAntiguos.base + v.vehiculosNuevos.base + v.bienes.base + v.servicios.base + v.exportacion.base)
      const baseCompras = r2(c.medicamentos.base + c.pequenoContribuyente.base + c.vehiculosAntiguos.base + c.vehiculosNuevos.base + c.exento.base + c.combustibles.base + c.bienes.base + c.servicios.base + c.fyduca.base + c.importacion.base + c.activosFijos.base + c.activosFijosImportados.base)
      const result = await actualizarDeclaracionIva(decl.id, {
        ivaDebitoFiscal, ivaCreditoFiscal, baseVentas, baseCompras,
        retencionIva: c.retencionIva,
        remanentePeriodoAnterior: remanente,
        // Los otros dos remanentes y el acreditamiento, que también se corrigen.
        remanenteExportacion:      remanenteExp,
        remanenteRetenciones:      remanenteRet,
        acreditamientoRetenciones: acreditamientoRet,
        realizaExportaciones:      exporta,
        ventasDesglose:  v as unknown as Record<string, unknown>,
        comprasDesglose: { ...c, counts9_1: ec } as unknown as Record<string, unknown>,
      })
      updateDecl(result); setEditing(false)
      message.success(result.polizaId ? 'Valores actualizados y póliza regenerada' : 'Valores actualizados')
    } catch (e) { catchMsg(e, 'Error al guardar') }
    finally { setSaveLoading(false) }
  }

  const handlePoliza = async () => {
    if (!decl) return; setLoading(true)
    try {
      const result = await generarPolizaBorradorIva(decl.id)
      updateDecl(result)
      /**
       * Hay meses que no necesitan póliza: sin ventas no hay débito que
       * compensar, y sin compras no hay crédito. El servidor lo dice y aquí
       * se explica, en vez del error que salía antes.
       */
      if (result.snapshot?.polizaNoRequerida) {
        message.info(result.snapshot.polizaNoRequeridaMotivo
          ?? 'Este período no necesita póliza de regularización.')
      } else {
        message.success('Póliza borrador generada — revísela en Contabilidad')
      }
    } catch (e) { catchMsg(e, 'Error al generar póliza') }
    finally { setLoading(false) }
  }

  const handlePresentada = async () => {
    if (!decl) return; setLoading(true)
    try {
      const result = await marcarIvaPresentada(decl.id)
      updateDecl(result); message.success('Declaración marcada como presentada')
    } catch (e) { catchMsg(e, 'Error') }
    finally { setLoading(false) }
  }

  const handleSelectHistorial = (record: DeclaracionIva) => {
    setMes(record.mes); setAnio(record.anio)
    setDecl(record); syncEdit(record); setEditing(false)
  }

  // ─── Totales en vivo ──────────────────────────────────────────────────────
  const v = ev.ventas; const c = ev.compras
  const liveDebito  = r2(v.vehiculosNuevos.iva + v.bienes.iva + v.servicios.iva + v.exportacion.iva)
  const liveBaseV   = r2(v.exento.base + v.vehiculosAntiguos.base + v.vehiculosNuevos.base + v.bienes.base + v.servicios.base + v.exportacion.base)
  const liveCredito = r2(c.vehiculosNuevos.iva + c.combustibles.iva + c.bienes.iva + c.servicios.iva + c.fyduca.iva + c.importacion.iva + c.activosFijos.iva + c.activosFijosImportados.iva)
  const liveBaseC   = r2(c.medicamentos.base + c.pequenoContribuyente.base + c.vehiculosAntiguos.base + c.vehiculosNuevos.base + c.exento.base + c.combustibles.base + c.bienes.base + c.servicios.base + c.fyduca.base + c.importacion.base + c.activosFijos.base + c.activosFijosImportados.base)
  const liveRet     = c.retencionIva
  // Secciones 4 y 6: la exportación se reporta aparte de las operaciones locales.
  // Es exenta (art. 7 num. 2 LIVA), así que la sección 3 queda solo con lo local.
  // El crédito del mes atribuible a la exportación —el que se puede pedir en
  // devolución (art. 23)— sale del factor exportaciones ÷ total de ventas y NO se
  // resta del crédito local: el impuesto a pagar se determina igual que siempre.
  const liveBaseVLocal  = r2(liveBaseV - v.exportacion.base)
  const liveDebitoLocal = r2(liveDebito - v.exportacion.iva)
  const factorExp       = liveBaseV > 0 ? Math.round((v.exportacion.base / liveBaseV) * 10000) / 10000 : 0
  /** Las compras del cuadro 6: las que dan crédito por operaciones de exportación. */
  /** Cuadro 4: la sumatoria de operaciones de exportación y su débito. */
  const baseExp4 = r2(
    v.exportacionCA.base + v.exportacionResto.base + v.transferenciasFyduca.base
    + v.medicamentosExp.base + v.vehiculosAntiguosExp.base + v.vehiculosNuevosExp.base)
  const debitoExp4 = r2(v.creditoRegimenEspecial.base + v.debitoFacturasEspeciales.base)

  /** Cuadro 6: las compras que dan crédito por exportación. */
  const baseCompraExp = r2(
    c.pequenoContribuyenteExportacion.base + c.combustiblesExportacion.base
    + c.bienesExportacion.base + c.serviciosExportacion.base
    + c.importacionCAExportacion.base + c.fyducaExportacion.base
    + c.importacionRestoExportacion.base + c.activosFijosExportacion.base
    + c.activosFijosImpExportacion.base + c.facturasEspecialesExportacion.base
    - c.retencionesExportacion.base)
  const creditoCompraExp = r2(
    c.combustiblesExportacion.iva + c.bienesExportacion.iva + c.serviciosExportacion.iva
    + c.importacionCAExportacion.iva + c.fyducaExportacion.iva
    + c.importacionRestoExportacion.iva + c.activosFijosExportacion.iva
    + c.activosFijosImpExportacion.iva + c.facturasEspecialesExportacion.iva
    + remanenteExp - c.retencionesExportacion.base)

  /**
   * Cuadro 7, bloque de exportación. El crédito de exportación NO rebaja el
   * impuesto de las operaciones locales: se pide en devolución o se acumula
   * (art. 23). Por eso va en sus propios renglones.
   */
  const impuestoExp     = r2(Math.max(0, debitoExp4 - creditoCompraExp))
  const creditoExpNeto  = r2(Math.max(0, creditoCompraExp - debitoExp4))

  /** Y el bloque de retenciones del cuadro 7. */
  const remanenteRetNeto   = r2(Math.max(0, remanenteRet - acreditamientoRet))
  const saldoRetSiguiente  = r2(Math.max(0, remanenteRetNeto - liveRet))
  const creditoExp      = r2(liveCredito * factorExp)
  const liveNeto    = liveDebito - liveCredito - remanente
  const livePagar   = Math.max(0, liveNeto) - liveRet

  const snapshot    = decl?.snapshot ?? {}
  /** Un mes sin débito —o sin crédito— no lleva póliza de regularización. */
  const polizaNoRequerida = snapshot.polizaNoRequerida === true && decl?.status !== 'presentada'
  const mesNombre   = MESES.find(m => m.value === mes)?.label ?? ''
  const anioOptions = Array.from({ length: 5 }, (_, i) => now.year() - i)
  const fechaVenc   = addBusinessDays(
    dayjs(`${anio}-${String(mes).padStart(2, '0')}-01`).endOf('month'),
    businessDaysForMonth(mes),
  ).format('DD/MM/YYYY')

  const editMark = editing ? MARCA_EDICION : null

  const setCount = (key: keyof EditCounts, field: 'emitidas' | 'recibidas', val: number) =>
    setEc(p => ({ ...p, [key]: { ...p[key], [field]: val } }))

  const setV = (cat: keyof EditVentas, field: 'base' | 'iva', val: number) =>
    setEv(p => ({ ...p, ventas: { ...p.ventas, [cat]: { ...(p.ventas[cat] as object), [field]: val } } }))
  const setC = (cat: keyof Omit<EditCompras, 'retencionIva'>, field: 'base' | 'iva', val: number) =>
    setEv(p => ({ ...p, compras: { ...p.compras, [cat]: { ...(p.compras[cat] as object), [field]: val } } }))

  return (
    <ModoEdicion.Provider value={editing}>
    <div style={{ padding: 24 }}>
      {/*
        * El encabezado de pantalla no va al papel: el formulario ya trae su
        * propio título, el NIT, la empresa y el período. Repetirlo arriba
        * haría que la hoja impresa no se parezca al 2237.
        */}
      <div className="no-imprimir">
        <Button icon={<ArrowLeftOutlined />} size="small" onClick={() => navigate('/reportes')}
          style={{ marginBottom: 8 }}>
          Reportes
        </Button>
        <Title level={4} style={{ marginBottom: 0 }}>Declaración IVA — SAT Formulario 2237</Title>
        <Text type="secondary">Impuesto al Valor Agregado · Régimen General · Declaración jurada mensual</Text>
        <Divider style={{ margin: '12px 0' }} />
      </div>

      {/* Selector de período */}
      <Card size="small" style={{ marginBottom: 16 }} className="no-imprimir">
        <Space wrap>
          <Text strong>Período:</Text>
          <Select value={mes} onChange={nv => { setMes(nv); setEditing(false) }} style={{ width: 140 }}>
            {MESES.map(m => <Option key={m.value} value={m.value}>{m.label}</Option>)}
          </Select>
          <Select value={anio} onChange={nv => { setAnio(nv); setEditing(false) }} style={{ width: 90 }}>
            {anioOptions.map(y => <Option key={y} value={y}>{y}</Option>)}
          </Select>
          <Button type="primary" icon={<CalculatorOutlined />} loading={calcLoading}
            onClick={handleCalcular}>
            Calcular del sistema
          </Button>
          {decl && (
            <Tooltip title="Abre el diálogo de impresión: elegí «Guardar como PDF» para descargarlo">
              <Button icon={<FilePdfOutlined />} onClick={() => window.print()}
                style={{ color: colors.danger, borderColor: colors.danger }}>
                Descargar PDF
              </Button>
            </Tooltip>
          )}
          {decl && (
            <Etiqueta color={STATUS_TAG[decl.status]?.color} style={{ fontSize: 13, padding: '2px 10px' }}>
              {STATUS_TAG[decl.status]?.label}
            </Etiqueta>
          )}
        </Space>
      </Card>

      {decl ? (
        <Spin spinning={loading || saveLoading}>

          {/* ═══ FORMULARIO SAT-2237 ══════════════════════════════════════════ */}
          <div id="formulario-2237" style={{ border: BD, background: colors.surface, marginBottom: 16 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <colgroup>
                <col /><col style={{ width: 112 }} /><col style={{ width: 112 }} />
              </colgroup>
              <tbody>

                {/* Encabezado */}
                <tr>
                  <td colSpan={3} style={{ padding: '10px 16px', background: colors.neutralSoft, borderBottom: BD }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontSize: 16, fontWeight: 800, color: colors.ink }}>IVA GENERAL</div>
                        <div style={{ fontSize: 11, color: colors.inkSoft }}>
                          Impuesto al Valor Agregado · Régimen General<br />
                          Declaración jurada y pago mensual
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 20, fontWeight: 900, color: colors.ink }}>SAT-2237</div>
                        <Etiqueta color={STATUS_TAG[decl.status]?.color}>{STATUS_TAG[decl.status]?.label}</Etiqueta>
                      </div>
                    </div>
                  </td>
                </tr>

                {/* 1. NIT */}
                <tr><td colSpan={3} style={SEC}>1. NIT DEL CONTRIBUYENTE</td></tr>
                <tr>
                  <td colSpan={3} style={{ ...CELL, textAlign: 'center', padding: '8px' }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{activeCompany?.taxId ?? '—'}</div>
                    <div style={{ fontWeight: 700, textTransform: 'uppercase' }}>{activeCompany?.legalName ?? ''}</div>
                  </td>
                </tr>

                {/* 2. Período */}
                <tr><td colSpan={3} style={SEC}>2. PERÍODO DE IMPOSICIÓN</td></tr>
                <tr>
                  <td colSpan={3} style={{ ...CELL, textAlign: 'center', padding: '6px 8px' }}>
                    MES:&nbsp;<strong>{mesNombre.toUpperCase()}</strong>
                    &nbsp;&nbsp;&nbsp;AÑO:&nbsp;<strong>{anio}</strong>
                  </td>
                </tr>

                {/*
                  La casilla del 2237 que habilita los cuadros 4 y 6.

                  El formulario de la SAT la pregunta antes de nada, y quien no
                  exporta no debe ver esos dos cuadros: le salían siempre, en
                  ceros, ocupando media hoja de una declaración que no los
                  lleva.

                  Se propone por lo que dicen los libros —si el período tuvo
                  exportaciones— y se puede marcar a mano: el registro de
                  exportador no se pierde por un mes sin operaciones.
                */}
                <tr>
                  <td colSpan={3} style={{ ...CELL, padding: '6px 8px' }}>
                    {/*
                      Siempre clicable, no solo al corregir cifras.

                      Estaba detrás de «Editar valores» y era un callejón sin
                      salida: con una compra ya reclasificada a exportación,
                      el cuadro 6 no aparecía y no había forma de habilitarlo
                      sin entrar a editar importes que no se querían tocar.

                      No es una cifra: es la pregunta que el formulario hace
                      antes de nada. Se guarda sola.
                    */}
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={exporta}
                        onChange={e => cambiarExporta(e.target.checked)}
                        style={{ width: 14, height: 14, cursor: 'pointer' }}
                      />
                      <strong>¿Realiza operaciones de exportación y/o transferencia?</strong>
                      <span style={{ fontSize: 11, color: colors.inkSoft }}>{exporta ? 'Sí' : 'No'}</span>
                    </label>
                    <div style={{ fontSize: 10, color: colors.muted, marginTop: 3, marginLeft: 22 }}>
                      {exporta
                        ? 'Se habilitan los cuadros 4 y 6, que contienen las casillas para operaciones de exportación y/o transferencia.'
                        : 'Los cuadros 4 y 6 no se presentan.'}
                    </div>
                  </td>
                </tr>

                {/* 3. DÉBITO FISCAL */}
                <tr>
                  <td style={SEC}>3. DÉBITO FISCAL POR OPERACIONES LOCALES</td>
                  <td style={CHD}>BASE</td>
                  <td style={CHD}>DÉBITOS</td>
                </tr>
                <ERow label="Ventas exentas y servicios exentos" taxCode="RG-V05"
                  baseVal={v.exento.base} onBase={val => setV('exento', 'base', val)} />
                <ZRow label="Ventas de medicamentos genéricos, alternativos y antirretrovirales" />
                <ZRow label="Ventas no afectas realizadas a contribuyentes calificados (Decreto 29-89)" />
                <ERow label="Ventas de vehículos terrestres — modelo de 2 años o más anteriores al año en curso (exento)"
                  baseVal={v.vehiculosAntiguos.base} onBase={val => setV('vehiculosAntiguos', 'base', val)} />
                <ERow label="Ventas de vehículos terrestres — modelo del año en curso, siguiente o anterior"
                  baseVal={v.vehiculosNuevos.base} onBase={val => setV('vehiculosNuevos', 'base', val)}
                  ivaVal={v.vehiculosNuevos.iva}   onIva={val  => setV('vehiculosNuevos', 'iva',  val)} />
                <ERow label="Ventas gravadas (bienes)" taxCode="RG-V01"
                  baseVal={v.bienes.base}    onBase={val => setV('bienes', 'base', val)}
                  ivaVal={v.bienes.iva}       onIva={val  => setV('bienes', 'iva',  val)} />
                <ERow label="Servicios gravados" taxCode="RG-V02"
                  baseVal={v.servicios.base}  onBase={val => setV('servicios', 'base', val)}
                  ivaVal={v.servicios.iva}    onIva={val  => setV('servicios', 'iva',  val)} />
                <tr>
                  <td style={SUB}>Sumatoria BASE y DÉBITOS</td>
                  <td style={SNUM}>{fmt(liveBaseVLocal)}</td>
                  <td style={SNUM}>{fmt(liveDebitoLocal)}</td>
                </tr>

                {/* 4. DÉBITO FISCAL POR OPERACIONES DE EXPORTACIÓN */}
                {exporta && <>
                <tr>
                  <td style={SEC}>4. DÉBITO FISCAL POR OPERACIONES DE EXPORTACIÓN</td>
                  <td style={CHD}>BASE</td>
                  <td style={CHD}>DÉBITOS</td>
                </tr>
                {/*
                  El total que el sistema SÍ calcula de los libros.
                  Faltaba este renglón: la categoría `exportacion` se usaba
                  para el débito, la base y el factor de proporcionalidad,
                  pero no se dibujaba en ninguna parte. Las exportaciones de
                  LUUM caían ahí —Q140,487.31— y el cuadro 4 salía en ceros:
                  el monto estaba calculado y no había dónde verlo.
                  Se reparte a mano entre los renglones de abajo, o se asigna
                  el impuesto de la línea para que caiga directo en el suyo.
                */}
                <ERow label="Exportaciones (total que calcula el sistema)"
                  baseVal={v.exportacion.base} onBase={val => setV('exportacion', 'base', val)}
                  ivaVal={v.exportacion.iva}   onIva={val  => setV('exportacion', 'iva',  val)} />
                <ERow label="Exportaciones a Centro América"
                  baseVal={v.exportacionCA.base} onBase={val => setV('exportacionCA', 'base', val)} />
                <ERow label="Exportaciones al resto del mundo" taxCode="RG-V03"
                  baseVal={v.exportacionResto.base} onBase={val => setV('exportacionResto', 'base', val)} />
                <ERow label="Transferencias con FYDUCA"
                  baseVal={v.transferenciasFyduca.base} onBase={val => setV('transferenciasFyduca', 'base', val)} />
                <ERow label="Ventas de medicamentos genéricos, alternativos y antirretrovirales"
                  baseVal={v.medicamentosExp.base} onBase={val => setV('medicamentosExp', 'base', val)} />
                <ERow label="Ventas de vehículos terrestres del modelo de dos años o más anteriores al del año en curso"
                  baseVal={v.vehiculosAntiguosExp.base} onBase={val => setV('vehiculosAntiguosExp', 'base', val)} />
                <ERow label="Ventas de vehículos terrestres del modelo del año en curso, del año siguiente o anterior"
                  baseVal={v.vehiculosNuevosExp.base} onBase={val => setV('vehiculosNuevosExp', 'base', val)} />
                <tr>
                  <td style={SUB}>Sumatoria de la columna Operaciones de Exportación y Transferencia</td>
                  <td style={SNUM}>{fmt(baseExp4)}</td>
                  <td style={SNUM}></td>
                </tr>
                <ERow label="Total crédito fiscal recibido Régimen Especial u Optativo de Devolución de Crédito Fiscal a los Exportadores y Transferentes (Débito)"
                  baseVal={v.creditoRegimenEspecial.base} onBase={val => setV('creditoRegimenEspecial', 'base', val)} />
                <ERow label="Débito facturas especiales emitidas por exportadores registrados en Régimen Especial u Optativo de Devolución de Crédito Fiscal a los Exportadores o por exportadores agropecuarios, artesanales y productos reciclados (Débito)"
                  baseVal={v.debitoFacturasEspeciales.base} onBase={val => setV('debitoFacturasEspeciales', 'base', val)} />
                <tr>
                  <td style={SUB}>Total determinación del débito Fiscal</td>
                  <td style={SNUM}></td>
                  <td style={SNUM}>{fmt(debitoExp4)}</td>
                </tr>
                </>}

                {/* 5. CRÉDITO FISCAL */}
                <tr>
                  <td style={SEC}>5. CRÉDITO FISCAL POR OPERACIONES LOCALES</td>
                  <td style={CHD}>BASE</td>
                  <td style={CHD}>CRÉDITOS</td>
                </tr>
                <ERow label="Compras de medicamentos genéricos, alternativos y antirretrovirales (exento)"
                  baseVal={c.medicamentos.base} onBase={val => setC('medicamentos', 'base', val)} />
                <ERow label="Compras y servicios de pequeños contribuyentes (sin crédito IVA)" taxCode="RG-C06"
                  baseVal={c.pequenoContribuyente.base} onBase={val => setC('pequenoContribuyente', 'base', val)} />
                <ERow label="Compras de vehículos terrestres — modelo de 2 años o más anteriores al año en curso (exento)"
                  baseVal={c.vehiculosAntiguos.base} onBase={val => setC('vehiculosAntiguos', 'base', val)} />
                <ERow label="Compras de vehículos terrestres — modelo del año en curso, siguiente o anterior"
                  baseVal={c.vehiculosNuevos.base} onBase={val => setC('vehiculosNuevos', 'base', val)}
                  ivaVal={c.vehiculosNuevos.iva}   onIva={val  => setC('vehiculosNuevos', 'iva',  val)} />
                <ERow label="Compras que no generan derecho a compensación del crédito fiscal (Art. 7/8 — incluye IDP y Turismo)" taxCode="RG-C04"
                  baseVal={c.exento.base} onBase={val => setC('exento', 'base', val)} />
                <ERow label="Compras de combustibles" taxCode="RG-C08"
                  baseVal={c.combustibles.base} onBase={val => setC('combustibles', 'base', val)}
                  ivaVal={c.combustibles.iva}   onIva={val  => setC('combustibles', 'iva',  val)} />
                <ERow label="Otras compras y adquisición de bienes" taxCode="RG-C01"
                  baseVal={c.bienes.base} onBase={val => setC('bienes', 'base', val)}
                  ivaVal={c.bienes.iva}   onIva={val  => setC('bienes', 'iva',  val)} />
                <ERow label="Servicios adquiridos" taxCode="RG-C02"
                  baseVal={c.servicios.base} onBase={val => setC('servicios', 'base', val)}
                  ivaVal={c.servicios.iva}   onIva={val  => setC('servicios', 'iva',  val)} />
                <ERow label="Adquisiciones con FYDUCA (Factura Única Centroamericana)"
                  baseVal={c.fyduca.base} onBase={val => setC('fyduca', 'base', val)}
                  ivaVal={c.fyduca.iva}   onIva={val  => setC('fyduca', 'iva',  val)} />
                <ERow label="Importaciones de Centroamérica y del resto del mundo" taxCode="RG-C03"
                  baseVal={c.importacion.base} onBase={val => setC('importacion', 'base', val)}
                  ivaVal={c.importacion.iva}   onIva={val  => setC('importacion', 'iva',  val)} />
                <ERow label="Compras de activos fijos directamente vinculados con el proceso productivo" taxCode="RG-C05"
                  baseVal={c.activosFijos.base} onBase={val => setC('activosFijos', 'base', val)}
                  ivaVal={c.activosFijos.iva}   onIva={val  => setC('activosFijos', 'iva',  val)} />
                <ERow label="Importaciones de activos fijos directamente vinculados con el proceso productivo"
                  baseVal={c.activosFijosImportados.base} onBase={val => setC('activosFijosImportados', 'base', val)}
                  ivaVal={c.activosFijosImportados.iva}   onIva={val  => setC('activosFijosImportados', 'iva',  val)} />
                <ZRow label="IVA conforme constancias de exención recibidas" />
                <tr>
                  <td style={editing ? ECELL : CELL}>
                    Remanente de crédito fiscal del período anterior{editMark}
                  </td>
                  <td style={NUM}></td>
                  <td style={editing ? ENUM : NUM}>
                    <NI val={remanente} onChange={setRemanente} />
                  </td>
                </tr>
                <tr>
                  <td style={SUB}>Sumatoria BASE y CRÉDITOS</td>
                  <td style={SNUM}>{fmt(liveBaseC)}</td>
                  <td style={SNUM}>{fmt(liveCredito + remanente)}</td>
                </tr>

                {/* 6. CRÉDITO FISCAL POR OPERACIONES DE EXPORTACIÓN */}
                {exporta && <>
                <tr>
                  <td style={SEC}>6. CRÉDITO FISCAL POR OPERACIONES DE EXPORTACIÓN</td>
                  <td style={CHD}>BASE</td>
                  <td style={CHD}>CRÉDITOS</td>
                </tr>
                {/*
                  Las compras que dan crédito por exportación, cada una con su
                  código. Antes el cuadro 6 solo traía el factor de
                  proporcionalidad: estas compras existían en el Libro y en la
                  declaración caían en las casillas LOCALES, porque el
                  formulario no tenía dónde ponerlas.
                */}
                <ERow label="Compras y servicios adquiridos de pequeño contribuyente" taxCode="RG-C11"
                  baseVal={c.pequenoContribuyenteExportacion.base}
                  onBase={val => setC('pequenoContribuyenteExportacion', 'base', val)} />
                <ERow label="Compras de combustibles"
                  baseVal={c.combustiblesExportacion.base} onBase={val => setC('combustiblesExportacion', 'base', val)}
                  ivaVal={c.combustiblesExportacion.iva}   onIva={val  => setC('combustiblesExportacion', 'iva',  val)} />
                <ERow label="Otras compras" taxCode="RG-C10"
                  baseVal={c.bienesExportacion.base} onBase={val => setC('bienesExportacion', 'base', val)}
                  ivaVal={c.bienesExportacion.iva}   onIva={val  => setC('bienesExportacion', 'iva',  val)} />
                <ERow label="Servicios adquiridos" taxCode="RG-C09"
                  baseVal={c.serviciosExportacion.base} onBase={val => setC('serviciosExportacion', 'base', val)}
                  ivaVal={c.serviciosExportacion.iva}   onIva={val  => setC('serviciosExportacion', 'iva',  val)} />
                <ERow label="Importaciones de Centro América"
                  baseVal={c.importacionCAExportacion.base} onBase={val => setC('importacionCAExportacion', 'base', val)}
                  ivaVal={c.importacionCAExportacion.iva}   onIva={val  => setC('importacionCAExportacion', 'iva',  val)} />
                <ERow label="Adquisiciones con FYDUCA"
                  baseVal={c.fyducaExportacion.base} onBase={val => setC('fyducaExportacion', 'base', val)}
                  ivaVal={c.fyducaExportacion.iva}   onIva={val  => setC('fyducaExportacion', 'iva',  val)} />
                <ERow label="Importaciones del resto del mundo"
                  baseVal={c.importacionRestoExportacion.base} onBase={val => setC('importacionRestoExportacion', 'base', val)}
                  ivaVal={c.importacionRestoExportacion.iva}   onIva={val  => setC('importacionRestoExportacion', 'iva',  val)} />
                <ERow label="Compras de activos fijos directamente vinculados con el proceso productivo"
                  baseVal={c.activosFijosExportacion.base} onBase={val => setC('activosFijosExportacion', 'base', val)}
                  ivaVal={c.activosFijosExportacion.iva}   onIva={val  => setC('activosFijosExportacion', 'iva',  val)} />
                <ERow label="Importaciones de activos fijos directamente vinculados con el proceso productivo"
                  baseVal={c.activosFijosImpExportacion.base} onBase={val => setC('activosFijosImpExportacion', 'base', val)}
                  ivaVal={c.activosFijosImpExportacion.iva}   onIva={val  => setC('activosFijosImpExportacion', 'iva',  val)} />
                {/* El remanente sale del saldo de la cuenta 125002 al cierre del mes anterior. */}
                <tr>
                  <td style={editing ? ECELL : CELL}>
                    Remanente de crédito fiscal del período anterior por exportaciones{editMark}
                  </td>
                  <td style={NUM}></td>
                  <td style={editing ? ENUM : NUM}>
                    <NI val={remanenteExp} onChange={setRemanenteExp} />
                  </td>
                </tr>
                <ERow label="Crédito facturas especiales emitidas por exportadores registrados en Régimen Especial u Optativo de Devolución de Crédito Fiscal a los Exportadores o por exportadores agropecuarios, artesanales y productos reciclados"
                  baseVal={c.facturasEspecialesExportacion.base} onBase={val => setC('facturasEspecialesExportacion', 'base', val)}
                  ivaVal={c.facturasEspecialesExportacion.iva}   onIva={val  => setC('facturasEspecialesExportacion', 'iva',  val)} />
                <ERow label="(-) Retenciones practicadas por exportadores incluyendo los del Decreto No. 29-89"
                  baseVal={c.retencionesExportacion.base} onBase={val => setC('retencionesExportacion', 'base', val)} />
                <tr>
                  <td style={SUB}>Sumatoria de las columnas BASE y CRÉDITOS</td>
                  <td style={SNUM}>{fmt(baseCompraExp)}</td>
                  <td style={SNUM}>{fmt(creditoCompraExp)}</td>
                </tr>
                <tr>
                  <td style={SEC}>&nbsp;</td>
                  <td style={CHD}>FACTOR</td>
                  <td style={CHD}>CRÉDITOS</td>
                </tr>
                <tr>
                  <td style={CELL}>
                    Factor de proporcionalidad — base de exportación ÷ base total de ventas
                    <span style={{ fontSize: 10, color: colors.muted, marginLeft: 6 }}>
                      ({fmt(v.exportacion.base)} ÷ {fmt(liveBaseV)})
                    </span>
                  </td>
                  <td style={{ ...NUM, textAlign: 'center' }}>{(factorExp * 100).toFixed(2)}%</td>
                  <td style={NUM}></td>
                </tr>
                <tr>
                  <td style={CELL}>
                    Crédito fiscal del período atribuible a las exportaciones — sujeto a
                    devolución (Art. 23)
                  </td>
                  <td style={NUM}></td>
                  <td style={NUM}>{fmt(creditoExp)}</td>
                </tr>
                <tr>
                  <td style={CCELL} colSpan={3}>
                    No rebaja el impuesto determinado de las operaciones locales: se solicita
                    en devolución o se acumula, según el régimen de devolución del exportador.
                  </td>
                </tr>
                </>}

                {/* 7. DETERMINACIÓN */}
                <tr><td colSpan={3} style={SEC}>7. DETERMINACIÓN DEL CRÉDITO FISCAL O IMPUESTO A PAGAR</td></tr>
                <tr>
                  <td colSpan={2} style={CELL}>
                    Crédito fiscal para el período siguiente por <strong>operaciones locales</strong> (Créditos &gt; Débitos)
                  </td>
                  <td style={NUM}>{liveNeto < 0 ? fmt(Math.abs(liveNeto)) : ''}</td>
                </tr>
                {exporta && (
                  <tr>
                    <td colSpan={2} style={CELL}>
                      Crédito fiscal por <strong>operaciones de exportación y/o transferencia</strong> (Créditos &gt; Débitos)
                    </td>
                    <td style={NUM}>{fmt(creditoExpNeto)}</td>
                  </tr>
                )}
                <tr>
                  <td colSpan={2} style={{ ...CELL, fontWeight: 700 }}>
                    IMPUESTO TOTAL DETERMINADO (Débitos &gt; Créditos) <strong>Operaciones locales</strong>
                  </td>
                  <td style={{ ...NUM, fontWeight: 700 }}>{liveNeto > 0 ? fmt(liveNeto) : fmt(0)}</td>
                </tr>
                {exporta && <>
                  <tr>
                    <td colSpan={2} style={{ ...CELL, fontWeight: 700 }}>
                      IMPUESTO TOTAL DETERMINADO (Débitos &gt; Créditos) <strong>Operaciones de exportación y/o transferencia</strong>
                    </td>
                    <td style={{ ...NUM, fontWeight: 700 }}>{fmt(impuestoExp)}</td>
                  </tr>
                  <tr>
                    <td colSpan={2} style={CELL}>
                      Crédito fiscal para el período siguiente por <strong>operaciones de exportación y/o transferencia</strong>
                    </td>
                    <td style={NUM}>{fmt(creditoExpNeto)}</td>
                  </tr>
                </>}
                <tr>
                  <td colSpan={2} style={{ ...CELL, fontWeight: 700 }}>SALDO DEL IMPUESTO</td>
                  <td style={{ ...NUM, fontWeight: 700 }}>{fmt(Math.max(0, liveNeto))}</td>
                </tr>
                {/* El remanente sale del saldo de la cuenta 125005 al cierre del mes anterior. */}
                <tr>
                  <td colSpan={2} style={editing ? ECELL : CELL}>
                    Remanente de retenciones del IVA del período anterior{editMark}
                  </td>
                  <td style={editing ? ENUM : NUM}>
                    <NI val={remanenteRet} onChange={setRemanenteRet} />
                  </td>
                </tr>
                <tr>
                  <td colSpan={2} style={editing ? ECELL : CELL}>
                    (-) Acreditamiento en cuenta bancaria del remanente de retención de IVA{editMark}
                  </td>
                  <td style={editing ? ENUM : NUM}>
                    <NI val={acreditamientoRet} onChange={setAcreditamientoRet} />
                  </td>
                </tr>
                <tr>
                  <td colSpan={2} style={CELL}>(=) Remanente de retenciones del IVA recibidas en el período</td>
                  <td style={NUM}>{fmt(remanenteRetNeto)}</td>
                </tr>
                <tr>
                  <td colSpan={2} style={editing ? ECELL : CELL}>
                    (-) Constancias de retenciones del IVA recibidas en el período — constancias recibidas de clientes{editMark}
                  </td>
                  <td style={editing ? ENUM : NUM}>
                    <NI val={liveRet}
                      onChange={val => setEv(p => ({ ...p, compras: { ...p.compras, retencionIva: val } }))} />
                  </td>
                </tr>
                <tr>
                  <td colSpan={2} style={CELL}>
                    Saldo de retenciones para el período siguiente
                    <span style={{ fontSize: 10, color: colors.muted, marginLeft: 6 }}>
                      (si hay crédito se acumulan; si hay débito se aplican para rebajar el débito)
                    </span>
                  </td>
                  <td style={NUM}>{fmt(saldoRetSiguiente)}</td>
                </tr>
                <tr>
                  <td colSpan={2} style={PCELL}>IMPUESTO A PAGAR</td>
                  <td style={PNUM}>{fmt(Math.max(0, livePagar))}</td>
                </tr>

                {/* 8. INDICADORES */}
                <tr><td colSpan={3} style={SEC}>8. INDICADORES COMERCIALES</td></tr>
                <tr>
                  <td colSpan={2} style={CELL}>Indicadores comerciales (base débitos − base créditos)</td>
                  <td style={NUM}>{fmt(liveBaseV - liveBaseC)}</td>
                </tr>
                <tr>
                  <td colSpan={2} style={CELL}>Razón ventas y compras (base débitos ÷ base créditos)</td>
                  <td style={NUM}>{liveBaseC > 0 ? (liveBaseV / liveBaseC).toFixed(2) : '0.00'}</td>
                </tr>

                {/* 9.1 CANTIDAD DE OPERACIONES */}
                <tr>
                  <td style={SEC}>9.1 CANTIDAD DE OPERACIONES REALIZADAS</td>
                  <td style={CHD}>EMITIDAS</td>
                  <td style={CHD}>RECIBIDAS</td>
                </tr>
                <CRow label="Facturas (incluir las anuladas)"
                  em={ec.facturas.emitidas}     onEm={v => setCount('facturas', 'emitidas', v)}
                  re={ec.facturas.recibidas}    onRe={v => setCount('facturas', 'recibidas', v)} />
                <CRow label="Factura y Declaración Única Centroamericana FYDUCA"
                  em={ec.fyduca.emitidas}       onEm={v => setCount('fyduca', 'emitidas', v)}
                  re={ec.fyduca.recibidas}      onRe={v => setCount('fyduca', 'recibidas', v)} />
                <CRow label="Constancias de exención"
                  em={ec.exencion.emitidas}     onEm={v => setCount('exencion', 'emitidas', v)}
                  re={ec.exencion.recibidas}    onRe={v => setCount('exencion', 'recibidas', v)} />
                <CRow label="Constancias de adquisición de insumos de producción local"
                  em={ec.insumos.emitidas}      onEm={v => setCount('insumos', 'emitidas', v)}
                  re={ec.insumos.recibidas}     onRe={v => setCount('insumos', 'recibidas', v)} />
                <CRow label="Constancias de retención de IVA"
                  em={ec.retencionIva.emitidas} onEm={v => setCount('retencionIva', 'emitidas', v)}
                  re={ec.retencionIva.recibidas} onRe={v => setCount('retencionIva', 'recibidas', v)} />
                <CRow label="Facturas especiales"
                  em={ec.especiales.emitidas}   onEm={v => setCount('especiales', 'emitidas', v)}
                  re={ec.especiales.recibidas}  onRe={v => setCount('especiales', 'recibidas', v)} />
                <CRow label="Notas de crédito"
                  em={ec.notasCredito.emitidas} onEm={v => setCount('notasCredito', 'emitidas', v)}
                  re={ec.notasCredito.recibidas} onRe={v => setCount('notasCredito', 'recibidas', v)} />
                <CRow label="Notas de débito"
                  em={ec.notasDebito.emitidas}  onEm={v => setCount('notasDebito', 'emitidas', v)}
                  re={ec.notasDebito.recibidas} onRe={v => setCount('notasDebito', 'recibidas', v)} />

                {/* 9.2 MONTO DE OPERACIONES */}
                <tr>
                  <td style={SEC}>9.2 MONTO DE OPERACIONES REALIZADAS</td>
                  <td style={CHD}>EMITIDAS</td>
                  <td style={CHD}>RECIBIDAS</td>
                </tr>
                <tr>
                  <td style={CELL}>
                    Valor de las notas de crédito del período
                    <span style={CODE}>RG-V07 (emitidas) · RG-C07 (recibidas)</span>
                  </td>
                  <td style={NUM}>{snapshot?.notasCredito?.emitidas ? fmt(Number(snapshot.notasCredito.emitidas)) : ''}</td>
                  <td style={NUM}>{snapshot?.notasCredito?.recibidas ? fmt(Number(snapshot.notasCredito.recibidas)) : ''}</td>
                </tr>
                <tr>
                  <td style={CELL}>Valor de las notas de débito del período</td>
                  <td style={NUM}></td>
                  <td style={NUM}></td>
                </tr>

                {/* 11. ACCESORIOS */}
                <tr><td colSpan={3} style={SEC}>11. ACCESORIOS</td></tr>
                <tr>
                  <td colSpan={2} style={CELL}>
                    <span style={{ fontWeight: 600 }}>Fecha máxima de pago sin accesorios</span>
                    <br /><span style={{ fontSize: 11, color: colors.inkSoft }}>Según calendario tributario SAT</span>
                  </td>
                  <td style={{ ...NUM, fontWeight: 600 }}>{fechaVenc}</td>
                </tr>
                <tr>
                  <td colSpan={2} style={CELL}>(+) Multa formal (por presentación extemporánea)</td>
                  <td style={NUM}>0.00</td>
                </tr>
                <tr>
                  <td colSpan={2} style={CELL}>(+) Mora</td>
                  <td style={NUM}>0.00</td>
                </tr>
                <tr>
                  <td colSpan={2} style={PCELL}>TOTAL A PAGAR</td>
                  <td style={PNUM}>{fmt(Math.max(0, livePagar))}</td>
                </tr>

              </tbody>
            </table>
          </div>

          {/* ═══ Botones de acción ══════════════════════════════════════════════ */}
          <Space wrap style={{ marginBottom: 24 }} className="no-imprimir">
            {!editing ? (
              <>
                {decl.status !== 'presentada' && (
                  <Button icon={<EditOutlined />} onClick={handleEditar}>Editar valores</Button>
                )}
                {decl.status !== 'presentada' && (
                  <Button type="primary" icon={<FileDoneOutlined />} onClick={handlePoliza}>
                    {decl.status === 'poliza_generada' ? 'Regenerar Póliza Borrador' : 'Generar Póliza Borrador'}
                  </Button>
                )}
                {/*
                  Y cuando la póliza no hace falta, el mes también se puede
                  cerrar. Sin esto se quedaba en Borrador para siempre: no se
                  podía generar la póliza —no hay nada que compensar— ni
                  presentar sin ella.
                */}
                {(decl.status === 'poliza_generada' || polizaNoRequerida) && (
                  <Button icon={<CheckCircleOutlined />} onClick={handlePresentada}
                    style={{ borderColor: colors.success, color: colors.success }}>
                    {polizaNoRequerida ? 'Cerrar mes sin póliza' : 'Marcar como Presentada'}
                  </Button>
                )}
                {polizaNoRequerida && (
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {decl.snapshot?.polizaNoRequeridaMotivo}
                  </Text>
                )}
                <Tooltip title="Recalcular desde facturas y compras registradas en el sistema">
                  <Button icon={<CalculatorOutlined />} onClick={handleCalcular} loading={calcLoading}>
                    Recalcular del sistema
                  </Button>
                </Tooltip>
                {decl.polizaId && (
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Póliza: <code>{decl.polizaId.slice(0, 8)}…</code>
                  </Text>
                )}
              </>
            ) : (
              <>
                <Button type="primary" icon={<SaveOutlined />} loading={saveLoading} onClick={handleGuardar}>
                  Guardar ajustes{decl.polizaId ? ' y regenerar póliza' : ''}
                </Button>
                <Button icon={<CloseOutlined />} onClick={handleCancelar}>Cancelar</Button>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Modo edición — modifique los valores resaltados en amarillo (▼)
                </Text>
              </>
            )}
          </Space>

        </Spin>
      ) : (
        <Card style={{ textAlign: 'center', padding: 40 }}>
          <FileProtectOutlined style={{ fontSize: 48, color: colors.borderStrong }} />
          <div style={{ marginTop: 12, color: colors.muted }}>
            Seleccione el período y presione <strong>Calcular del sistema</strong> para generar el borrador.
          </div>
        </Card>
      )}

      {/* ═══ Historial de declaraciones ════════════════════════════════════════ */}
      {lista.length > 0 && (
        <Card size="small" title="Historial de Declaraciones" style={{ marginTop: 8 }}>
          <ResponsiveTable
            size="small" rowKey="id" pagination={false} dataSource={lista}
            onRow={record => ({ onClick: () => handleSelectHistorial(record), style: { cursor: 'pointer' } })}
            columns={[
              { title: 'Período', key: 'periodo', width: 130,
                render: (_, r) => `${MESES.find(m => m.value === r.mes)?.label} ${r.anio}` },
              { title: 'Estado', dataIndex: 'status', width: 140,
                render: val => <Etiqueta color={STATUS_TAG[val]?.color}>{STATUS_TAG[val]?.label}</Etiqueta> },
              { title: 'Débito Fiscal', dataIndex: 'ivaDebitoFiscal', align: 'right',
                render: val => fmt(Number(val)) },
              { title: 'Crédito Fiscal', dataIndex: 'ivaCreditoFiscal', align: 'right',
                render: val => fmt(Number(val)) },
              { title: 'IVA Neto', dataIndex: 'ivaNeto', align: 'right',
                render: val => {
                  const n = Number(val)
                  return <Text strong style={{ color: n < 0 ? colors.success : colors.danger }}>{fmt(Math.abs(n))}</Text>
                } },
              { title: 'Póliza', dataIndex: 'polizaId', width: 70, align: 'center',
                render: val => val ? <Badge status="success" text="Sí" /> : <Badge status="default" text="No" /> },
              { title: 'Actualizado', dataIndex: 'updatedAt', width: 110,
                render: val => dayjs(val).format('DD/MM/YYYY') },
            ]}
          />
        </Card>
      )}
    </div>
    </ModoEdicion.Provider>
  )
}
