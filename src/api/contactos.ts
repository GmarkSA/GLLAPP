import api from './axios'

export type TaxTreatment =
  | 'taxable' | 'exempt' | 'contribuyente_especial' | 'gobierno' | 'exportador'

export type PaymentTerms =
  | 'immediate' | 'net_15' | 'net_30' | 'net_60' | 'net_90' | 'custom'

export interface Address {
  attention?: string
  address?:   string
  street2?:   string
  city?:      string
  state?:     string
  zip?:       string
  country?:   string
  phone?:     string
}

export interface ContactPerson {
  salutation?:   string
  firstName:     string
  lastName?:     string
  email?:        string
  phone?:        string
  mobile?:       string
  designation?:  string
  department?:   string
  isPrimary:     boolean
  portalEnabled?: boolean
}

export interface Customer {
  id?:              string
  customerNumber?:  string
  type?:            'individual' | 'company' | 'employee'
  name:             string
  legalName?:       string
  salutation?:      string
  firstName?:       string
  lastName?:        string
  taxId?:           string
  email?:           string
  phone?:           string
  mobile?:          string
  website?:         string
  currency?:        string
  paymentTerms?:    PaymentTerms
  creditLimit?:     number
  balance?:         number
  status?:          'active' | 'inactive' | 'blacklisted'
  // Impuestos
  taxTreatment?:    TaxTreatment
  taxCode?:         string
  tdsEnabled?:      boolean
  tdsTaxCode?:      string
  ivaRetentionCode?: string
  // Cuentas contables
  receivableAccountId?: string
  incomeAccountId?:     string
  // Dirección
  billingAddress?:  Address
  shippingAddress?: Address
  // Contactos
  contacts?:        ContactPerson[]
  // Extras
  /** El total en QUETZALES que quedó en los libros, ya convertido. */
  openingBalance?:     number
  openingBalanceDate?: string
  /**
   * Los documentos pendientes con que el contacto arranca en Lucía.
   *
   * Una lista y no una cifra: cada factura vieja se registró al tipo de cambio
   * de SU día, y promediarlas daría un número que no coincide con ninguna.
   */
  openingBalanceLines?: Array<{
    referencia?: string
    fecha?:      string
    monto?:      number
    tipoCambio?: number
  }>
  /** La póliza de apertura que generó este saldo. La asigna el servidor. */
  openingJournalEntryId?: string | null
  portalEnabled?:      boolean
  notes?:           string
  tags?:            string[]
  customFields?:    Record<string, any>
}

export interface Vendor extends Omit<Customer, 'customerNumber' | 'receivableAccountId' | 'incomeAccountId' | 'shippingAddress' | 'creditLimit'> {
  vendorNumber?:         string
  payableAccountId?:     string
  expenseAccountId?:     string
  defaultPurchaseTaxId?: string
  // Memoria de registro DTE SAT — último tipo de factura / tipo de combustible con
  // que se contabilizó un DTE de este proveedor (DteSatService.postDte la actualiza sola)
  defaultInvoiceType?:   string
  defaultIdpType?:       string
  bankAccount?: {
    bankName?: string
    accountNumber?: string
    accountType?: string
    currency?: string
  }
}

const unwrap = (r: any) => r.data?.data ?? r.data

// ── Clientes ───────────────────────────────────────────────────────────────
export const getCustomers    = (params?: any) => api.get('/ventas/clientes', { params }).then(unwrap)
export const getCustomer     = (id: string)   => api.get(`/ventas/clientes/${id}`).then(unwrap)
export const createCustomer  = (dto: Customer) => api.post('/ventas/clientes', dto).then(unwrap)
export const updateCustomer  = (id: string, dto: Partial<Customer>) => api.patch(`/ventas/clientes/${id}`, dto).then(unwrap)
export const deleteCustomer  = (id: string)   => api.delete(`/ventas/clientes/${id}`)

// ── Proveedores ────────────────────────────────────────────────────────────
export const getVendors      = (params?: any) => api.get('/compras/proveedores', { params }).then(unwrap)
export const getVendor       = (id: string)   => api.get(`/compras/proveedores/${id}`).then(unwrap)
export const createVendor    = (dto: Vendor)  => api.post('/compras/proveedores', dto).then(unwrap)
export const updateVendor    = (id: string, dto: Partial<Vendor>) => api.patch(`/compras/proveedores/${id}`, dto).then(unwrap)
export const deleteVendor    = (id: string)   => api.delete(`/compras/proveedores/${id}`)

// ── Actualización en lote ──────────────────────────────────────────────────
/**
 * Lo que se pide cambiar, en términos neutros para los dos lados.
 *
 * Solo se mandan las llaves que de verdad se van a cambiar: el servidor deja
 * como estaba todo lo que no venga. Así cambiar la cuenta de gasto a treinta
 * proveedores no les toca el IVA.
 */
export interface CambiosEnLote {
  /** Cliente: cuenta por cobrar. Proveedor: cuenta por pagar. */
  cuentaId?: string
  /** Cliente: cuenta de ingresos. Proveedor: cuenta de gastos. */
  contrapartidaId?: string
  /** Solo proveedores. */
  impuestoId?: string
  /** Solo clientes. */
  tratamientoFiscal?: string
}

export interface ResultadoDelLote {
  actualizados: number
  errores: string[]
}

export const actualizarClientesEnLote = (ids: string[], cambios: CambiosEnLote): Promise<ResultadoDelLote> =>
  api.patch('/ventas/clientes/lote', { ids, cambios }).then(unwrap)

export const actualizarProveedoresEnLote = (ids: string[], cambios: CambiosEnLote): Promise<ResultadoDelLote> =>
  api.patch('/compras/proveedores/lote', { ids, cambios }).then(unwrap)

/**
 * Los saldos iniciales capturados contacto por contacto en su ficha.
 *
 * Cargas Iniciales los muestra junto a los de la carga masiva: el estado
 * financiero de apertura es la suma de los dos caminos, y verlos por separado
 * haría creer que falta la mitad.
 */
export interface SaldoDeAperturaContacto {
  contactoId:     string
  nombre:         string
  numero?:        string
  moneda:         string
  lineas:         Array<{ referencia?: string; fecha?: string; monto?: number; tipoCambio?: number }>
  enQuetzales:    number
  journalEntryId: string | null
}

export const getSaldosAperturaClientes = () =>
  api.get('/ventas/clientes/saldos-apertura').then(unwrap) as Promise<SaldoDeAperturaContacto[]>

export const getSaldosAperturaProveedores = () =>
  api.get('/compras/proveedores/saldos-apertura').then(unwrap) as Promise<SaldoDeAperturaContacto[]>

// ── Cuentas bancarias del proveedor (guateACH) ────────────────────────────
export interface VendorBankAccount {
  id?:                 string
  vendorId?:           string
  bankName?:           string
  bankShortName?:      string
  bankCodeGTQ?:        string
  bankCodeUSD?:        string
  accountType?:        string
  accountNumber?:      string
  currency?:           string
  isAchEnabled?:       boolean
  isDefault?:          boolean
  maxAmount?:          number
  maxPerTransaction?:  number
  notificationEmail?:  string
  alias?:              string
  notes?:              string
  isActive?:           boolean
}

export const getVendorBankAccounts   = (vendorId: string) =>
  api.get(`/compras/proveedores/${vendorId}/bank-accounts`).then(r => r.data?.data ?? r.data ?? [])

export const createVendorBankAccount = (vendorId: string, dto: VendorBankAccount) =>
  api.post(`/compras/proveedores/${vendorId}/bank-accounts`, dto).then(r => r.data?.data ?? r.data)

export const updateVendorBankAccount = (vendorId: string, id: string, dto: Partial<VendorBankAccount>) =>
  api.put(`/compras/proveedores/${vendorId}/bank-accounts/${id}`, dto).then(r => r.data?.data ?? r.data)

export const deleteVendorBankAccount = (vendorId: string, id: string) =>
  api.delete(`/compras/proveedores/${vendorId}/bank-accounts/${id}`)

/**
 * Una fila de la plantilla de carga masiva.
 *
 * Lleva los campos de toda la pantalla de creación, no solo los cuatro del
 * CSV viejo: un contacto que entra sin tratamiento fiscal, sin cuenta por
 * cobrar y sin términos de pago hay que abrirlo uno por uno después.
 *
 * Todo es opcional menos el nombre, y una columna AUSENTE no es lo mismo que
 * una vacía: el backend solo toca los campos que la fila trae, para no borrar
 * lo que el contacto ya tenía guardado.
 */
export interface BatchImportRow {
  nombre: string
  tipo?: string
  razon_social?: string
  nit?: string
  nombres?: string
  apellidos?: string
  email?: string
  telefono?: string
  celular?: string
  sitio_web?: string
  moneda?: string
  terminos_pago?: string
  limite_credito?: number
  estado?: string
  tratamiento_fiscal?: string
  impuesto_iva?: string
  retencion_iva?: string
  retiene_isr?: boolean
  impuesto_isr?: string
  /** Cliente: cuenta por cobrar. Proveedor: cuenta por pagar. */
  cuenta_contacto?: string
  /** Cliente: cuenta de ingresos. Proveedor: cuenta de gastos. */
  cuenta_contrapartida?: string
  direccion?: string
  ciudad?: string
  departamento?: string
  codigo_postal?: string
  pais?: string
  saldo_inicial?: number
  fecha_saldo_inicial?: string
  portal_habilitado?: boolean
  notas?: string
}

export interface BatchImportResult {
  created: number
  updated: number
  errors: string[]
}

/**
 * La fecha de migración viaja con la carga: los saldos iniciales que vengan
 * sin fecha propia usan esa, que es el corte que el contador ya definió.
 */
export const batchImportClientes = (rows: BatchImportRow[], fechaMigracion?: string, documentos?: unknown[]) =>
  api.post('/ventas/clientes/batch', { rows, fechaMigracion, documentos }).then(r => r.data?.data ?? r.data) as Promise<BatchImportResult>

export const batchImportProveedores = (rows: BatchImportRow[], fechaMigracion?: string, documentos?: unknown[]) =>
  api.post('/compras/proveedores/batch', { rows, fechaMigracion, documentos }).then(r => r.data?.data ?? r.data) as Promise<BatchImportResult>
