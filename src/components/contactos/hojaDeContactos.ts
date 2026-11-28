import dayjs from 'dayjs'
import { getPaymentTermLabel } from '../PaymentTermsSelect'

/**
 * Los datos maestros de clientes y proveedores, escritos para Excel.
 *
 * Lo que había era la «plantilla de carga»: baja los contactos en el formato
 * que el importador lee de vuelta, para corregir en masa. Sirve para eso y no
 * para lo otro —llevarse la cartera a Excel—, porque solo trae las columnas
 * que la carga sabe leer: no el número de proveedor, ni el saldo, ni la cuenta
 * bancaria, ni cuándo se creó la ficha. Y además está detrás del permiso de
 * CREAR, así que quien solo consulta no la ve.
 *
 * Esto es la otra mitad: todo lo que Lucía guarda de cada contacto, con los
 * encabezados en español y los ids ya traducidos a código y nombre. No se
 * vuelve a subir —para eso está la plantilla— así que aquí los montos van como
 * números, no como texto: se suman en Excel.
 */

export interface CatalogoDeExportacion {
  cuentas:   Array<{ id?: string; code: string; name: string }>
  impuestos: Array<{ id?: string; code: string; name: string }>
}

type Contacto = Record<string, any>

/** Una hoja lista para `XLSX.utils.aoa_to_sheet`, con el ancho de sus columnas. */
export interface HojaParaExcel {
  nombre:  string
  filas:   unknown[][]
  anchos:  number[]
}

const TIPO: Record<string, string> = {
  individual: 'Persona individual',
  company:    'Empresa',
  employee:   'Empleado',
}

const ESTADO: Record<string, string> = {
  active:      'Activo',
  inactive:    'Inactivo',
  blacklisted: 'En lista negra',
}

const TRATAMIENTO: Record<string, string> = {
  taxable:                'Contribuyente',
  exempt:                 'Exento',
  contribuyente_especial: 'Contribuyente especial',
  gobierno:               'Gobierno',
  exportador:             'Exportador',
}

const TIPO_DE_CUENTA: Record<string, string> = {
  monetaria: 'Monetaria',
  ahorro:    'Ahorro',
}

/** Una etiqueta conocida, o el valor crudo si el dato trae algo que no está en la lista. */
const etiqueta = (mapa: Record<string, string>, valor: unknown): string => {
  const v = String(valor ?? '').trim()
  return v ? (mapa[v] ?? v) : ''
}

/**
 * La cuenta o el impuesto, con su código Y su nombre.
 *
 * La ficha guarda unas veces el id y otras el código —la plantilla de carga ya
 * admite ambos—, así que se buscan los dos. Y aquí va «211001 — Proveedores
 * locales» y no solo el código: esta hoja se lee, no se vuelve a cargar, y un
 * código suelto no le dice nada al que recibe el Excel.
 */
const conNombre = (
  lista: Array<{ id?: string; code: string; name: string }>,
  valor: unknown,
): string => {
  const v = String(valor ?? '').trim()
  if (!v) return ''
  const hallada = lista.find(x => x.id === v) ?? lista.find(x => x.code === v)
  return hallada ? `${hallada.code} — ${hallada.name}` : v
}

/**
 * Una fecha, siempre con dayjs.
 *
 * Nunca `new Date('YYYY-MM-DD')`: el navegador lo lee como medianoche UTC y en
 * Guatemala retrocede un día. Es la regla de fechas del proyecto.
 */
const fecha = (valor: unknown): string => {
  const v = String(valor ?? '').trim()
  if (!v) return ''
  const d = dayjs(v.length > 10 ? v : v.slice(0, 10))
  return d.isValid() ? d.format('DD/MM/YYYY') : ''
}

/** Un monto: número de verdad, para que Excel lo pueda sumar. Vacío si es cero. */
const monto = (valor: unknown): number | string => {
  const n = Number(valor ?? 0)
  return Number.isFinite(n) && n !== 0 ? n : ''
}

const siNo = (valor: unknown) => (valor ? 'Sí' : 'No')

/** Las columnas del dato maestro: encabezado, de dónde sale, y qué tan ancha va. */
interface Columna {
  titulo: string
  ancho:  number
  valor:  (c: Contacto, cat: CatalogoDeExportacion) => unknown
}

function columnasDe(tipo: 'proveedores' | 'clientes'): Columna[] {
  const esProveedor = tipo === 'proveedores'

  const identificacion: Columna[] = [
    { titulo: esProveedor ? 'N° Proveedor' : 'N° Cliente', ancho: 14,
      valor: c => (esProveedor ? c.vendorNumber : c.customerNumber) ?? '' },
    { titulo: 'Nombre',           ancho: 34, valor: c => c.name ?? '' },
    { titulo: 'Tipo',             ancho: 18, valor: c => etiqueta(TIPO, c.type) },
    { titulo: 'Razón social SAT', ancho: 34, valor: c => c.legalName ?? '' },
    { titulo: 'NIT',              ancho: 14, valor: c => c.taxId ?? '' },
    { titulo: 'Nombres',          ancho: 16, valor: c => c.firstName ?? '' },
    { titulo: 'Apellidos',        ancho: 16, valor: c => c.lastName ?? '' },
  ]

  const contacto: Columna[] = [
    { titulo: 'Email',      ancho: 28, valor: c => c.email ?? '' },
    { titulo: 'Teléfono',   ancho: 14, valor: c => c.phone ?? '' },
    { titulo: 'Celular',    ancho: 14, valor: c => c.mobile ?? '' },
    { titulo: 'Sitio web',  ancho: 22, valor: c => c.website ?? '' },
  ]

  const comercial: Columna[] = [
    { titulo: 'Moneda',           ancho: 10, valor: c => String(c.currency ?? '').toUpperCase() },
    { titulo: 'Términos de pago', ancho: 18, valor: c => getPaymentTermLabel(String(c.paymentTerms ?? '')) },
    ...(esProveedor ? [] : [
      { titulo: 'Límite de crédito', ancho: 16, valor: (c: Contacto) => monto(c.creditLimit) } as Columna,
    ]),
    { titulo: 'Estado', ancho: 14, valor: c => etiqueta(ESTADO, c.status) },
  ]

  const impuestos: Columna[] = [
    { titulo: 'Tratamiento fiscal', ancho: 24, valor: c => etiqueta(TRATAMIENTO, c.taxTreatment) },
    { titulo: esProveedor ? 'Impuesto de compras' : 'Impuesto de ventas', ancho: 26,
      valor: (c, cat) => conNombre(cat.impuestos, c.taxCode) },
    { titulo: '¿Retiene ISR?',    ancho: 14, valor: c => siNo(c.tdsEnabled) },
    { titulo: 'Impuesto ISR',     ancho: 24, valor: (c, cat) => conNombre(cat.impuestos, c.tdsTaxCode) },
    { titulo: 'Retención de IVA', ancho: 18, valor: c => c.ivaRetentionCode ?? '' },
  ]

  const cuentas: Columna[] = [
    { titulo: esProveedor ? 'Cuenta por pagar' : 'Cuenta por cobrar', ancho: 34,
      valor: (c, cat) => conNombre(cat.cuentas, esProveedor ? c.payableAccountId : c.receivableAccountId) },
    { titulo: esProveedor ? 'Cuenta de gastos' : 'Cuenta de ingresos', ancho: 34,
      valor: (c, cat) => conNombre(cat.cuentas, esProveedor ? c.expenseAccountId : c.incomeAccountId) },
  ]

  /**
   * La dirección de facturación. El campo del código postal es `zip`, que es
   * como lo guarda la ficha; la plantilla de carga lee `zipCode` y por eso baja
   * siempre vacío —queda anotado, se corrige aparte—.
   */
  const direccion: Columna[] = [
    { titulo: 'Dirección',     ancho: 40, valor: c => c.billingAddress?.address ?? '' },
    { titulo: 'Ciudad',        ancho: 18, valor: c => c.billingAddress?.city ?? '' },
    { titulo: 'Departamento',  ancho: 18, valor: c => c.billingAddress?.state ?? '' },
    { titulo: 'Código postal', ancho: 14, valor: c => c.billingAddress?.zip ?? '' },
    { titulo: 'País',          ancho: 16, valor: c => c.billingAddress?.country ?? '' },
  ]

  const banco: Columna[] = esProveedor ? [
    { titulo: 'Banco',                 ancho: 22, valor: c => c.bankAccount?.bankName ?? '' },
    { titulo: 'Cuenta bancaria',       ancho: 22, valor: c => c.bankAccount?.accountNumber ?? '' },
    { titulo: 'Tipo de cuenta',        ancho: 16, valor: c => etiqueta(TIPO_DE_CUENTA, c.bankAccount?.accountType) },
    { titulo: 'Moneda de la cuenta',   ancho: 18, valor: c => String(c.bankAccount?.currency ?? '').toUpperCase() },
  ] : []

  /**
   * El saldo actual viene YA convertido a quetzales desde el servidor —suma
   * `balance × exchangeRate` de cada documento—, igual que la columna del
   * listado. Por eso la columna lo dice: «(Q)».
   */
  const saldos: Columna[] = [
    { titulo: esProveedor ? 'Saldo por pagar (Q)' : 'Saldo por cobrar (Q)', ancho: 18,
      valor: c => monto(c.balance) },
    { titulo: 'Saldo inicial (Q)',       ancho: 18, valor: c => monto(c.openingBalance) },
    { titulo: 'Fecha del saldo inicial', ancho: 18, valor: c => fecha(c.openingBalanceDate) },
  ]

  const extras: Columna[] = [
    { titulo: 'Notas',             ancho: 40, valor: c => c.notes ?? '' },
    { titulo: 'Etiquetas',         ancho: 24, valor: c => (Array.isArray(c.tags) ? c.tags.join(', ') : '') },
    { titulo: 'Portal habilitado', ancho: 16, valor: c => siNo(c.portalEnabled) },
    { titulo: 'Creado',            ancho: 14, valor: c => fecha(c.createdAt) },
    { titulo: 'Última modificación', ancho: 18, valor: c => fecha(c.updatedAt) },
  ]

  return [
    ...identificacion, ...contacto, ...comercial, ...impuestos,
    ...cuentas, ...direccion, ...banco, ...saldos, ...extras,
  ]
}

/**
 * Las personas de contacto, en su propia hoja.
 *
 * Un proveedor puede tener cinco, y aplastarlas en la fila del proveedor
 * obligaría a inventar «contacto_1_email, contacto_2_email…». Una fila por
 * persona, con el contacto al que pertenece al principio.
 */
const COLUMNAS_PERSONAS = [
  { titulo: 'N°',           ancho: 14 },
  { titulo: 'Contacto',     ancho: 34 },
  { titulo: 'Nombres',      ancho: 18 },
  { titulo: 'Apellidos',    ancho: 18 },
  { titulo: 'Puesto',       ancho: 22 },
  { titulo: 'Departamento', ancho: 20 },
  { titulo: 'Email',        ancho: 28 },
  { titulo: 'Teléfono',     ancho: 14 },
  { titulo: 'Celular',      ancho: 14 },
  { titulo: 'Principal',    ancho: 12 },
]

export function hojasDeContactos(
  tipo: 'proveedores' | 'clientes',
  contactos: Contacto[],
  catalogo: CatalogoDeExportacion,
): HojaParaExcel[] {
  const columnas = columnasDe(tipo)
  const lista = contactos ?? []

  const maestro: HojaParaExcel = {
    nombre: tipo === 'proveedores' ? 'Proveedores' : 'Clientes',
    anchos: columnas.map(c => c.ancho),
    filas: [
      columnas.map(c => c.titulo),
      ...lista.map(c => columnas.map(col => col.valor(c, catalogo) ?? '')),
    ],
  }

  const personas = lista.flatMap(c =>
    (Array.isArray(c.contacts) ? c.contacts : []).map((p: Contacto) => [
      (tipo === 'proveedores' ? c.vendorNumber : c.customerNumber) ?? '',
      c.name ?? '',
      p.firstName ?? '',
      p.lastName ?? '',
      p.designation ?? '',
      p.department ?? '',
      p.email ?? '',
      p.phone ?? '',
      p.mobile ?? '',
      siNo(p.isPrimary),
    ]),
  )

  // Sin personas de contacto no se agrega la hoja: una hoja vacía solo hace
  // dudar de si falta algo.
  if (!personas.length) return [maestro]

  return [maestro, {
    nombre: 'Personas de contacto',
    anchos: COLUMNAS_PERSONAS.map(c => c.ancho),
    filas: [COLUMNAS_PERSONAS.map(c => c.titulo), ...personas],
  }]
}
