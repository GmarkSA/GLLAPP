import api from './axios'

const unwrap = (r: any) => r.data?.data ?? r.data

// ─── Tipos ────────────────────────────────────────────────────────────────────
export type PaymentMode =
  | 'cash' | 'bank_transfer' | 'check' | 'credit_card' | 'debit_card' | 'paypal' | 'other'

export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  cash:          'Efectivo',
  bank_transfer: 'Transferencia bancaria',
  check:         'Cheque',
  credit_card:   'Tarjeta de crédito',
  debit_card:    'Tarjeta de débito',
  paypal:        'PayPal',
  other:         'Otro',
}

export interface PagoRecibido {
  id:             string
  paymentNumber:  string
  customerId:     string
  customerName?:  string
  customerTaxId?: string
  invoiceId?:     string
  invoiceNumber?: string
  invoiceTotal?:  number
  invoiceStatus?: string
  invoiceType?:   string
  paymentDate:    string
  amount:         number
  currency:       string
  /**
   * La tasa con la que se registró el pago. El backend siempre la devuelve
   * —la columna tiene default 1—, solo faltaba declararla aquí, y sin ella
   * un cobro en dólares se mostraba y se sumaba como si fuera en quetzales.
   */
  exchangeRate?:  number
  mode?:          PaymentMode
  reference?:     string
  bankAccountId?: string
  notes?:         string
  journalEntryId?: string
  createdAt:      string
  // anticipo flags
  isAdvance?:        boolean
  advanceInvoiceId?: string
  advanceNumber?:    string
  // detail only
  invoice?:       any
  customer?:      any
  bankAccount?:   any
  journalEntry?:  any
}

export interface CreatePagoRecibidoDto {
  customerId:           string
  invoiceId?:           string
  isAdvance?:           boolean
  paymentDate:          string
  accountingDate?:      string
  amount:               number
  mode?:                PaymentMode
  reference?:           string
  bankAccountId?:       string
  bankTransactionId?:   string   // enlaza al movimiento importado, evita crear banco_transaction duplicado
  notes?:               string
  currency?:            string
  exchangeRate?:        number
  isrRetentionAmount?:  number
  /**
   * Comisión que retuvo el procesador de la tarjeta. El banco recibe `amount`,
   * la factura se abona por `amount + comisión` y la diferencia va al gasto.
   */
  commissionAmount?:    number
  commissionAccountId?: string
}

/** Lo que se aplica a una factura dentro de un cobro a varias facturas. */
export interface AplicacionDelCobro {
  invoiceId:           string
  /** El cliente de esta factura, cuando el depósito paga a varios. */
  customerId?:         string
  amount:              number
  /** La tasa de esta factura, cuando el depósito paga varias monedas. */
  exchangeRate?:       number
  isrRetentionAmount?: number
  commissionAmount?:   number
}

/**
 * Un depósito aplicado a varias facturas, en una sola operación: el servidor
 * reparte los quetzales del depósito entre ellas y guarda todo o nada.
 */
export type CreateLotePagosRecibidosDto =
  Omit<CreatePagoRecibidoDto, 'customerId' | 'invoiceId' | 'isAdvance' | 'amount' | 'isrRetentionAmount' | 'commissionAmount'> & {
    /** Vacío si el depósito paga facturas de varios clientes. */
    customerId?: string
    aplicaciones: AplicacionDelCobro[]
  }

// ─── API ──────────────────────────────────────────────────────────────────────
const BASE = '/ventas/pagos-recibidos'

export const getPagosRecibidos = (params?: {
  page?: number; limit?: number; search?: string
  customerId?: string; invoiceId?: string; fromDate?: string; toDate?: string; mode?: string
}) => api.get(BASE, { params }).then(unwrap) as Promise<{ data: PagoRecibido[]; total: number }>

export const getPagoRecibido = (id: string) =>
  api.get(`${BASE}/${id}`).then(unwrap) as Promise<PagoRecibido>

export const createPagoRecibido = (dto: CreatePagoRecibidoDto) =>
  api.post(BASE, dto).then(unwrap) as Promise<PagoRecibido>

export const createPagosRecibidosLote = (dto: CreateLotePagosRecibidosDto) =>
  api.post(`${BASE}/lote`, dto).then(unwrap) as Promise<PagoRecibido[]>

export const deletePagoRecibido = (id: string) =>
  api.delete(`${BASE}/${id}`)

export const reprocessPagoJournal = (id: string) =>
  api.patch(`${BASE}/${id}/reprocess-journal`).then(unwrap) as Promise<{ message: string; journalEntryId?: string; entryNumber?: string; bankAccount?: string; cxcAccount?: string }>
