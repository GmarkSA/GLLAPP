import { companiesApi } from './companies'

export interface LibroColumn {
  key:       string   // identificador interno estable (ej: 'bienes')
  label:     string   // etiqueta visible en el reporte (ej: 'Compra de Bienes')
  sortOrder: number
  isActive:  boolean
  /**
   * En qué renglón del formulario 2237 cae esta columna.
   *
   * El libro es una tabla: una columna más y listo. El 2237 no — tiene
   * renglones fijos, así que una columna nueva necesita que alguien diga en
   * cuál va. Antes eso vivía en una lista escrita en el código y una columna
   * creada por el usuario no aparecía en el formulario.
   *
   * Sin asignar, la columna cae donde su nombre coincida con los de serie.
   */
  casillaIva?: string
}

/**
 * Los renglones del 2237 donde puede caer una columna de COMPRAS.
 *
 * Las claves son las que el formulario ya usa para leer el desglose: lo que
 * se asigna aquí es exactamente lo que el renglón va a mostrar.
 */
export const CASILLAS_COMPRAS: Array<{ value: string; label: string; grupo: string }> = [
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'medicamentos',           label: 'Compras de medicamentos genéricos, alternativos y antirretrovirales (exento)' },
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'pequenoContribuyente',   label: 'Compras y servicios de pequeños contribuyentes (sin crédito IVA)' },
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'vehiculosAntiguos',      label: 'Compras de vehículos terrestres — modelo de 2 años o más (exento)' },
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'vehiculosNuevos',        label: 'Compras de vehículos terrestres — modelo del año en curso, siguiente o anterior' },
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'exento',                 label: 'Compras que no generan derecho a crédito (Art. 7/8 — incluye IDP y Turismo)' },
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'combustibles',           label: 'Compras de combustibles' },
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'bienes',                 label: 'Otras compras y adquisición de bienes' },
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'servicios',              label: 'Servicios adquiridos' },
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'fyduca',                 label: 'Adquisiciones con FYDUCA (Factura Única Centroamericana)' },
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'importacion',            label: 'Importaciones de Centroamérica y del resto del mundo' },
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'activosFijos',           label: 'Compras de activos fijos vinculados al proceso productivo' },
  { grupo: '5. Crédito fiscal por operaciones locales', value: 'activosFijosImportados', label: 'Importaciones de activos fijos vinculados al proceso productivo' },

  { grupo: '6. Crédito fiscal por operaciones de exportación', value: 'pequenoContribuyenteExportacion', label: 'Compras y servicios adquiridos de pequeño contribuyente' },
  { grupo: '6. Crédito fiscal por operaciones de exportación', value: 'combustiblesExportacion',         label: 'Compras de combustibles' },
  { grupo: '6. Crédito fiscal por operaciones de exportación', value: 'bienesExportacion',               label: 'Otras compras' },
  { grupo: '6. Crédito fiscal por operaciones de exportación', value: 'serviciosExportacion',            label: 'Servicios adquiridos' },
  { grupo: '6. Crédito fiscal por operaciones de exportación', value: 'importacionCAExportacion',        label: 'Importaciones de Centro América' },
  { grupo: '6. Crédito fiscal por operaciones de exportación', value: 'fyducaExportacion',               label: 'Adquisiciones con FYDUCA' },
  { grupo: '6. Crédito fiscal por operaciones de exportación', value: 'importacionRestoExportacion',     label: 'Importaciones del resto del mundo' },
  { grupo: '6. Crédito fiscal por operaciones de exportación', value: 'activosFijosExportacion',         label: 'Compras de activos fijos vinculados al proceso productivo' },
  { grupo: '6. Crédito fiscal por operaciones de exportación', value: 'activosFijosImpExportacion',      label: 'Importaciones de activos fijos vinculados al proceso productivo' },
  { grupo: '6. Crédito fiscal por operaciones de exportación', value: 'facturasEspecialesExportacion',   label: 'Crédito de facturas especiales de exportadores' },
  { grupo: '6. Crédito fiscal por operaciones de exportación', value: 'retencionesExportacion',          label: '(-) Retenciones practicadas por exportadores (incl. Decreto 29-89)' },
]

/** Y los de VENTAS. */
export const CASILLAS_VENTAS: Array<{ value: string; label: string; grupo: string }> = [
  { grupo: '3. Débito fiscal por operaciones locales', value: 'exento',            label: 'Ventas exentas y servicios exentos' },
  { grupo: '3. Débito fiscal por operaciones locales', value: 'vehiculosAntiguos', label: 'Ventas de vehículos terrestres — modelo de 2 años o más (exento)' },
  { grupo: '3. Débito fiscal por operaciones locales', value: 'vehiculosNuevos',   label: 'Ventas de vehículos terrestres — modelo del año en curso, siguiente o anterior' },
  { grupo: '3. Débito fiscal por operaciones locales', value: 'bienes',            label: 'Ventas gravadas (bienes)' },
  { grupo: '3. Débito fiscal por operaciones locales', value: 'servicios',         label: 'Servicios gravados' },

  { grupo: '4. Operaciones de exportación y transferencia', value: 'exportacion',              label: 'Exportaciones (total que calcula el sistema)' },
  { grupo: '4. Operaciones de exportación y transferencia', value: 'exportacionCA',            label: 'Exportaciones a Centro América' },
  { grupo: '4. Operaciones de exportación y transferencia', value: 'exportacionResto',         label: 'Exportaciones al resto del mundo' },
  { grupo: '4. Operaciones de exportación y transferencia', value: 'transferenciasFyduca',     label: 'Transferencias con FYDUCA' },
  { grupo: '4. Operaciones de exportación y transferencia', value: 'medicamentosExp',          label: 'Ventas de medicamentos genéricos, alternativos y antirretrovirales' },
  { grupo: '4. Operaciones de exportación y transferencia', value: 'vehiculosAntiguosExp',     label: 'Ventas de vehículos terrestres — modelo de 2 años o más' },
  { grupo: '4. Operaciones de exportación y transferencia', value: 'vehiculosNuevosExp',       label: 'Ventas de vehículos terrestres — modelo del año en curso, siguiente o anterior' },
  { grupo: '4. Operaciones de exportación y transferencia', value: 'creditoRegimenEspecial',   label: 'Crédito fiscal recibido del Régimen Especial de Devolución (Débito)' },
  { grupo: '4. Operaciones de exportación y transferencia', value: 'debitoFacturasEspeciales', label: 'Débito de facturas especiales emitidas por exportadores (Débito)' },
]

export interface LibroSATConfig {
  compras: LibroColumn[]
  ventas:  LibroColumn[]
}

export const DEFAULT_COMPRAS: LibroColumn[] = [
  { key: 'bienes',               label: 'Compra Bienes',        sortOrder: 1, isActive: true },
  { key: 'servicios',            label: 'Compra Servicios',     sortOrder: 2, isActive: true },
  { key: 'combustibles',         label: 'Combustibles',         sortOrder: 3, isActive: true },
  { key: 'importacion',          label: 'Importación',          sortOrder: 4, isActive: true },
  { key: 'pequenoContribuyente', label: 'Peq. Contribuyente',   sortOrder: 5, isActive: true },
  { key: 'exento',               label: 'Exento',               sortOrder: 6, isActive: true },
  { key: 'activosFijos',         label: 'Activos Fijos',        sortOrder: 7, isActive: true },
]

export const DEFAULT_VENTAS: LibroColumn[] = [
  { key: 'bienes',      label: 'Venta Bienes',    sortOrder: 1, isActive: true },
  { key: 'servicios',   label: 'Venta Servicios', sortOrder: 2, isActive: true },
  { key: 'exportacion', label: 'Exportación',     sortOrder: 3, isActive: true },
  { key: 'exento',      label: 'Exento',          sortOrder: 4, isActive: true },
]

export const DEFAULT_CONFIG: LibroSATConfig = {
  compras: DEFAULT_COMPRAS,
  ventas:  DEFAULT_VENTAS,
}

/**
 * Completa lo guardado con las columnas de serie que todavía no tenga.
 *
 * Lo que la empresa guardó manda: su orden, su nombre y las que haya desactivado
 * se respetan tal cual. Solo se añaden al final las columnas de serie que no
 * estuvieran. Sin esto, una empresa que guardó su configuración antes de que
 * existiera una columna se quedaba sin ella para siempre, y los impuestos que
 * apuntan ahí no aparecían en el libro.
 */
const completarConLasDeSerie = (guardadas: LibroColumn[] | undefined, deSerie: LibroColumn[]): LibroColumn[] => {
  if (!guardadas?.length) return [...deSerie]
  const presentes = new Set(guardadas.map(c => c.key))
  const faltantes = deSerie
    .filter(c => !presentes.has(c.key))
    .map((c, i) => ({ ...c, sortOrder: Math.max(...guardadas.map(g => g.sortOrder), 0) + i + 1 }))
  return [...guardadas, ...faltantes]
}

export async function getLibroSATConfig(): Promise<LibroSATConfig> {
  try {
    const companyId = sessionStorage.getItem('activeCompanyId')
    if (!companyId) return { compras: [...DEFAULT_COMPRAS], ventas: [...DEFAULT_VENTAS] }
    const settings = await companiesApi.getSettings(companyId)
    const stored = settings?.settingsJson?.libroSATConfig as LibroSATConfig | undefined
    if (!stored) return { compras: [...DEFAULT_COMPRAS], ventas: [...DEFAULT_VENTAS] }
    return {
      compras: completarConLasDeSerie(stored.compras, DEFAULT_COMPRAS),
      ventas:  completarConLasDeSerie(stored.ventas,  DEFAULT_VENTAS),
    }
  } catch {
    return { compras: [...DEFAULT_COMPRAS], ventas: [...DEFAULT_VENTAS] }
  }
}

export async function saveLibroSATConfig(config: LibroSATConfig): Promise<void> {
  const companyId = sessionStorage.getItem('activeCompanyId')
  if (!companyId) return
  const current = await companiesApi.getSettings(companyId).catch(() => null)
  const existingJson = current?.settingsJson ?? {}
  await companiesApi.updateSettings(companyId, { settingsJson: { ...existingJson, libroSATConfig: config } } as any)
}
