/**
 * Componentes del estándar de diseño de Lucía (estilo «neutra»).
 * Toda pantalla nueva o migrada se arma con estas piezas; los colores salen
 * de styles/theme.ts y no se escriben a mano.
 */
export { PageHeader, type PasoRuta } from './PageHeader'
export { EstadoPunto, EtiquetaNeutra } from './EstadoPunto'
export { TarjetaResumen, FilaResumen } from './TarjetaResumen'
export { BarraFiltros, type FiltroActivo } from './BarraFiltros'
export { TablaDatos, alinearMonto } from './TablaDatos'
export { EstadoVacio, EstadoCargando, EstadoError } from './Estados'
export { SeccionFormulario, PieFormulario } from './FormularioPagina'
export { DatosDocumento, BloqueTotales, type DatoDocumento, type FilaTotal } from './DetalleDocumento'
export { confirmarAccion } from './ConfirmarAccion'
export { mensajeDeError } from './mensajeDeError'
