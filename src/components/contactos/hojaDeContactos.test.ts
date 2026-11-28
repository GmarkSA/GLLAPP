import { describe, it, expect } from 'vitest'
import { hojasDeContactos, type CatalogoDeExportacion } from './hojaDeContactos'

/**
 * El Excel de datos maestros.
 *
 * Lo que vigila esto es que salga TODO lo que Lucía guarda del contacto —no
 * solo las columnas que la plantilla de carga sabe leer— y que salga legible:
 * los ids traducidos a código y nombre, las claves internas traducidas a
 * palabras, y los montos como números para que se puedan sumar en Excel.
 */

const CATALOGO: CatalogoDeExportacion = {
  cuentas: [
    { id: 'acc-cxp', code: '211001', name: 'Proveedores locales' },
    { id: 'acc-gas', code: '512001', name: 'Compras de mercadería' },
    { id: 'acc-cxc', code: '112001', name: 'Clientes locales' },
    { id: 'acc-ing', code: '411001', name: 'Ventas de servicios' },
  ],
  impuestos: [
    { id: 'tax-iva', code: 'IVA12', name: 'IVA 12% compras' },
    { id: 'tax-isr', code: 'ISR7',  name: 'Retención ISR 7%' },
  ],
}

const PROVEEDOR = {
  id: 'v-1',
  vendorNumber: 'PRO-00014',
  type: 'company',
  name: 'TECNOLOGÍA CORPORATIVA HERRERA',
  legalName: 'TECNOLOGIA CORPORATIVA HERRERA, SOCIEDAD ANONIMA',
  taxId: '3213640238',
  email: 'cobros@tch.com.gt',
  phone: '2222-3333',
  mobile: '5555-4444',
  website: 'tch.com.gt',
  currency: 'GTQ',
  paymentTerms: 'net_30',
  status: 'active',
  taxTreatment: 'contribuyente_especial',
  taxCode: 'tax-iva',
  tdsEnabled: true,
  tdsTaxCode: 'ISR7',            // por código, no por id: los dos se admiten
  ivaRetentionCode: 'RET-IVA-15',
  payableAccountId: 'acc-cxp',
  expenseAccountId: 'acc-gas',
  billingAddress: {
    address: '12 calle 1-25 zona 10', city: 'Guatemala',
    state: 'Guatemala', zip: '01010', country: 'Guatemala',
  },
  bankAccount: {
    bankName: 'Banco Industrial', accountNumber: '123-456789-0',
    accountType: 'monetaria', currency: 'GTQ',
  },
  balance: 21361.6,
  openingBalance: 18000,
  openingBalanceDate: '2025-12-31',
  notes: 'Proveedor de equipo de cómputo',
  tags: ['tecnología', 'local'],
  portalEnabled: false,
  createdAt: '2026-01-15T09:30:00.000Z',
  updatedAt: '2026-11-20T16:45:00.000Z',
  contacts: [
    { firstName: 'Ana',  lastName: 'Herrera', email: 'ana@tch.com.gt',  designation: 'Gerente', isPrimary: true },
    { firstName: 'Luis', lastName: 'Mejía',   phone: '2222-3334',       department: 'Cobros',   isPrimary: false },
  ],
}

/** La fila del contacto, por el nombre de su columna. */
const celda = (hoja: { filas: unknown[][] }, titulo: string, fila = 1) => {
  const i = (hoja.filas[0] as string[]).indexOf(titulo)
  expect(i, `no existe la columna «${titulo}»`).toBeGreaterThanOrEqual(0)
  return hoja.filas[fila][i]
}

describe('el Excel de datos maestros', () => {
  describe('proveedores', () => {
    const [maestro, personas] = hojasDeContactos('proveedores', [PROVEEDOR], CATALOGO)

    it('trae lo que la plantilla de carga no trae', () => {
      // Éstas son exactamente las columnas por las que no servía bajar la
      // plantilla para llevarse la cartera a Excel.
      expect(celda(maestro, 'N° Proveedor')).toBe('PRO-00014')
      expect(celda(maestro, 'Saldo por pagar (Q)')).toBe(21361.6)
      expect(celda(maestro, 'Banco')).toBe('Banco Industrial')
      expect(celda(maestro, 'Cuenta bancaria')).toBe('123-456789-0')
      expect(celda(maestro, 'Creado')).toBe('15/01/2026')
      expect(celda(maestro, 'Última modificación')).toBe('20/11/2026')
    })

    it('las cuentas salen con su código y su nombre, no con el id', () => {
      expect(celda(maestro, 'Cuenta por pagar')).toBe('211001 — Proveedores locales')
      expect(celda(maestro, 'Cuenta de gastos')).toBe('512001 — Compras de mercadería')
      const todo = JSON.stringify(maestro.filas)
      expect(todo, 'se escapó un id de cuenta').not.toContain('acc-')
    })

    it('los impuestos también, vengan por id o por código', () => {
      expect(celda(maestro, 'Impuesto de compras')).toBe('IVA12 — IVA 12% compras')
      expect(celda(maestro, 'Impuesto ISR')).toBe('ISR7 — Retención ISR 7%')
    })

    it('las claves internas salen en palabras', () => {
      expect(celda(maestro, 'Tipo')).toBe('Empresa')
      expect(celda(maestro, 'Estado')).toBe('Activo')
      expect(celda(maestro, 'Tratamiento fiscal')).toBe('Contribuyente especial')
      expect(celda(maestro, 'Tipo de cuenta')).toBe('Monetaria')
      expect(celda(maestro, '¿Retiene ISR?')).toBe('Sí')
      expect(celda(maestro, 'Portal habilitado')).toBe('No')
      expect(String(celda(maestro, 'Términos de pago'))).not.toBe('net_30')
    })

    /** Si el monto sale como texto, el que recibe el Excel no lo puede sumar. */
    it('los montos son números, no texto formateado', () => {
      expect(typeof celda(maestro, 'Saldo por pagar (Q)')).toBe('number')
      expect(typeof celda(maestro, 'Saldo inicial (Q)')).toBe('number')
    })

    /**
     * El código postal se guarda en `zip`. La plantilla de carga lo lee de
     * `zipCode` y por eso lo baja siempre vacío; aquí no.
     */
    it('la dirección sale completa, código postal incluido', () => {
      expect(celda(maestro, 'Dirección')).toBe('12 calle 1-25 zona 10')
      expect(celda(maestro, 'Ciudad')).toBe('Guatemala')
      expect(celda(maestro, 'Código postal')).toBe('01010')
    })

    it('la fecha del saldo inicial no retrocede un día', () => {
      // La regla de fechas del proyecto: dayjs, nunca `new Date('YYYY-MM-DD')`,
      // que en Guatemala daría 30/12/2025.
      expect(celda(maestro, 'Fecha del saldo inicial')).toBe('31/12/2025')
    })

    it('las personas de contacto van en su propia hoja, una por fila', () => {
      expect(personas?.nombre).toBe('Personas de contacto')
      expect(personas!.filas).toHaveLength(3)   // encabezado + dos personas
      expect(celda(personas!, 'N°')).toBe('PRO-00014')
      expect(celda(personas!, 'Nombres')).toBe('Ana')
      expect(celda(personas!, 'Puesto')).toBe('Gerente')
      expect(celda(personas!, 'Principal')).toBe('Sí')
      expect(celda(personas!, 'Departamento', 2)).toBe('Cobros')
      expect(celda(personas!, 'Principal', 2)).toBe('No')
    })

    it('cada columna lleva su ancho', () => {
      expect(maestro.anchos).toHaveLength((maestro.filas[0] as string[]).length)
    })
  })

  describe('clientes', () => {
    const CLIENTE = {
      customerNumber: 'CLI-00008',
      name: 'GUATEMALA COUNTRY CLUB',
      type: 'company',
      currency: 'USD',
      receivableAccountId: '112001',   // por código
      incomeAccountId: 'acc-ing',      // por id
      creditLimit: 50000,
      balance: 7609.42,
      status: 'active',
      taxTreatment: 'taxable',
      contacts: [],
    }

    const [maestro, segunda] = hojasDeContactos('clientes', [CLIENTE], CATALOGO)

    it('la hoja habla de clientes, no de proveedores', () => {
      expect(maestro.nombre).toBe('Clientes')
      const encabezados = maestro.filas[0] as string[]
      expect(encabezados).toContain('N° Cliente')
      expect(encabezados).toContain('Cuenta por cobrar')
      expect(encabezados).toContain('Saldo por cobrar (Q)')
      expect(encabezados).toContain('Límite de crédito')
      // Lo del proveedor no se cuela: el cliente no tiene cuenta bancaria aquí.
      expect(encabezados).not.toContain('Banco')
      expect(encabezados).not.toContain('Cuenta por pagar')
    })

    it('resuelve la cuenta venga por código o por id', () => {
      expect(celda(maestro, 'Cuenta por cobrar')).toBe('112001 — Clientes locales')
      expect(celda(maestro, 'Cuenta de ingresos')).toBe('411001 — Ventas de servicios')
    })

    it('sin personas de contacto no se agrega una hoja vacía', () => {
      expect(segunda).toBeUndefined()
    })
  })

  it('sin contactos sale solo el encabezado: el Excel no queda roto', () => {
    const [maestro] = hojasDeContactos('proveedores', [], CATALOGO)
    expect(maestro.filas).toHaveLength(1)
    expect((maestro.filas[0] as string[])[0]).toBe('N° Proveedor')
  })

  it('un contacto a medio llenar no rompe nada ni inventa datos', () => {
    const [maestro] = hojasDeContactos('proveedores', [{ name: 'SOLO EL NOMBRE' }], CATALOGO)
    expect(celda(maestro, 'Nombre')).toBe('SOLO EL NOMBRE')
    expect(celda(maestro, 'NIT')).toBe('')
    expect(celda(maestro, 'Cuenta por pagar')).toBe('')
    expect(celda(maestro, 'Saldo por pagar (Q)')).toBe('')
    expect(celda(maestro, 'Creado')).toBe('')
  })

  /** Un id que no está en el catálogo se escribe tal cual, no se pierde. */
  it('una cuenta que no está en el catálogo no desaparece', () => {
    const [maestro] = hojasDeContactos('proveedores',
      [{ name: 'X', payableAccountId: '299999' }], CATALOGO)
    expect(celda(maestro, 'Cuenta por pagar')).toBe('299999')
  })
})
