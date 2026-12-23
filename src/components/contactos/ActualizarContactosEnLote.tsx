import { useEffect, useState } from 'react'
import { Button, Modal, Select, Alert, Tooltip, Typography, message } from 'antd'
import { EditOutlined } from '@ant-design/icons'
import AccountSelect from '../AccountSelect'
import { getTaxes, type Tax } from '../../api/impuestos'
import {
  actualizarClientesEnLote, actualizarProveedoresEnLote,
  type CambiosEnLote,
} from '../../api/contactos'
import { colors } from '../../styles/theme'

const { Text } = Typography

/**
 * Cambiarle la misma cuenta a varios contactos de una vez.
 *
 * Después de una carga masiva siempre hay que corregir: la cuenta por pagar
 * que se eligió mal, la cuenta de gasto que faltaba, el IVA de compra. Eso
 * era abrir cuarenta fichas una por una, o volver a subir la plantilla —que
 * reescribe TODOS los campos de la fila, no solo esos tres.
 *
 * Lo que se deja en «No cambiar» no se manda, y el servidor deja esa columna
 * como estaba: así se le arregla la cuenta de gastos a treinta proveedores sin
 * tocarles el IVA.
 *
 * Escribe por el mismo camino que la ficha, de modo que un contacto con saldo
 * inicial regenere su póliza de apertura contra la cuenta nueva.
 */

export interface ActualizarContactosEnLoteProps {
  tipo: 'clientes' | 'proveedores'
  /** Los contactos marcados en la tabla. */
  ids: string[]
  /** Para recargar el listado y limpiar la selección cuando algo cambió. */
  onHecho: () => void
}

/** El tratamiento fiscal del cliente, con los mismos rótulos del listado. */
const TRATAMIENTOS = [
  { value: 'taxable',                label: 'Contribuyente regular' },
  { value: 'exempt',                 label: 'Exento' },
  { value: 'contribuyente_especial', label: 'Contribuyente especial' },
  { value: 'gobierno',               label: 'Gobierno' },
  { value: 'exportador',             label: 'Exportador' },
]

export default function ActualizarContactosEnLote({
  tipo, ids, onHecho,
}: ActualizarContactosEnLoteProps) {
  const esProveedor = tipo === 'proveedores'

  const [abierto, setAbierto]   = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [taxes, setTaxes]       = useState<Tax[]>([])
  const [errores, setErrores]   = useState<string[]>([])

  // Lo elegido. `undefined` = «No cambiar», y es lo que NO se manda.
  const [cuenta, setCuenta]               = useState<string>()
  const [contrapartida, setContrapartida] = useState<string>()
  const [impuesto, setImpuesto]           = useState<string>()
  const [tratamiento, setTratamiento]     = useState<string>()

  useEffect(() => {
    if (!abierto || !esProveedor || taxes.length) return
    getTaxes()
      .then((t: Tax[]) => setTaxes(Array.isArray(t) ? t : []))
      .catch(() => setTaxes([]))
  }, [abierto, esProveedor, taxes.length])

  const limpiar = () => {
    setCuenta(undefined); setContrapartida(undefined)
    setImpuesto(undefined); setTratamiento(undefined)
    setErrores([])
  }

  const cambios: CambiosEnLote = {
    ...(cuenta        ? { cuentaId: cuenta }                : {}),
    ...(contrapartida ? { contrapartidaId: contrapartida }  : {}),
    ...(esProveedor
      ? (impuesto    ? { impuestoId: impuesto }             : {})
      : (tratamiento ? { tratamientoFiscal: tratamiento }   : {})),
  }

  const nada = !Object.keys(cambios).length

  const aplicar = async () => {
    if (nada) {
      message.warning('Elige al menos un campo para cambiar.')
      return
    }
    setGuardando(true)
    setErrores([])
    try {
      const r = esProveedor
        ? await actualizarProveedoresEnLote(ids, cambios)
        : await actualizarClientesEnLote(ids, cambios)

      const cuantos = `${r.actualizados} ${
        r.actualizados === 1
          ? (esProveedor ? 'proveedor' : 'cliente')
          : tipo
      }`

      if (r.errores?.length) {
        /**
         * Un lote a medias se dice, no se celebra: el usuario tiene que saber
         * cuáles quedaron sin cambiar para volver sobre ellos.
         */
        setErrores(r.errores)
        message.warning(`${cuantos} actualizados; ${r.errores.length} con problema.`)
        onHecho()
        return
      }

      message.success(`${cuantos} actualizados.`)
      setAbierto(false)
      limpiar()
      onHecho()
    } catch (e: any) {
      // No se traga: el mensaje del servidor dice qué campo o cuenta rechazó.
      message.error(
        e?.response?.data?.message ?? 'No se pudo aplicar la actualización en lote.',
      )
    } finally {
      setGuardando(false)
    }
  }

  const campo = (titulo: string, ayuda: string, control: React.ReactNode) => (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{titulo}</div>
      {control}
      <div style={{ fontSize: 11, color: colors.muted, marginTop: 3 }}>{ayuda}</div>
    </div>
  )

  return (
    <>
      <Tooltip
        title={
          ids.length
            ? `Cambiar cuentas a ${ids.length} ${ids.length === 1 ? 'seleccionado' : 'seleccionados'}`
            : 'Marca los contactos en la tabla para actualizarlos en lote'
        }
      >
        <Button
          size="small"
          icon={<EditOutlined />}
          disabled={!ids.length}
          onClick={() => setAbierto(true)}
        >
          Actualizar en lote{ids.length ? ` (${ids.length})` : ''}
        </Button>
      </Tooltip>

      <Modal
        open={abierto}
        title={`Actualizar ${ids.length} ${esProveedor ? 'proveedor(es)' : 'cliente(s)'}`}
        onCancel={() => { setAbierto(false); limpiar() }}
        onOk={aplicar}
        okText="Aplicar"
        okButtonProps={{ loading: guardando, disabled: nada }}
        cancelText="Cancelar"
        destroyOnClose
        width={520}
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Lo que dejes en «No cambiar» se queda como está"
          description={
            <Text style={{ fontSize: 12 }}>
              Solo se escriben los campos que elijas aquí. Para QUITAR una cuenta,
              hazlo en la ficha del contacto: en lote no se puede vaciar.
            </Text>
          }
        />

        {campo(
          esProveedor ? 'Cuenta por pagar (CxP)' : 'Cuenta por cobrar (CxC)',
          esProveedor
            ? 'Donde quedan sus facturas pendientes de pago.'
            : 'Donde quedan sus facturas pendientes de cobro.',
          <AccountSelect
            value={cuenta}
            onChange={setCuenta}
            size="small"
            filter={esProveedor ? { isVendorAccount: true } : { isCustomerAccount: true }}
            placeholder="No cambiar"
          />,
        )}

        {campo(
          esProveedor ? 'Cuenta de gastos por defecto' : 'Cuenta de ingresos por defecto',
          esProveedor
            ? 'Se usa al registrar sus facturas de compra.'
            : 'Se usa al registrar sus facturas de venta.',
          <AccountSelect
            value={contrapartida}
            onChange={setContrapartida}
            size="small"
            filter={{ balanceType: esProveedor ? 'Gastos' : 'Ingresos' }}
            placeholder="No cambiar"
          />,
        )}

        {esProveedor
          ? campo(
              'Impuesto de compra por defecto (IVA)',
              'Se aplica solo al agregar artículos en una orden o factura de compra.',
              <Select
                value={impuesto}
                onChange={setImpuesto}
                size="small"
                style={{ width: '100%' }}
                placeholder="No cambiar"
                allowClear
                onClear={() => setImpuesto(undefined)}
                options={taxes
                  .filter(t => t.isActive && !t.isWithholding
                    && (t.applicability === 'purchases' || t.applicability === 'both'))
                  .map(t => ({
                    value: t.id,
                    label: t.subtype === 'exempt'
                      ? `Exento — ${t.name}`
                      : `${Number(t.rate)}% — ${t.name}`,
                  }))}
              />,
            )
          : campo(
              'Tratamiento fiscal',
              'De aquí sale el IVA de su factura. El cliente no guarda un impuesto por defecto.',
              <Select
                value={tratamiento}
                onChange={setTratamiento}
                size="small"
                style={{ width: '100%' }}
                placeholder="No cambiar"
                allowClear
                onClear={() => setTratamiento(undefined)}
                options={TRATAMIENTOS}
              />,
            )}

        {!!errores.length && (
          <Alert
            type="warning"
            showIcon
            style={{ marginTop: 12 }}
            message={`${errores.length} sin actualizar`}
            description={
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12 }}>
                {errores.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            }
          />
        )}
      </Modal>
    </>
  )
}
