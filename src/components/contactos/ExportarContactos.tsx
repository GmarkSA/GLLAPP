import { useState } from 'react'
import { Button, Tooltip, message } from 'antd'
import { DownloadOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import * as XLSX from 'xlsx'
import { getAccounts, type Account } from '../../api/catalogo'
import { getTaxes } from '../../api/impuestos'
import { hojasDeContactos } from './hojaDeContactos'

/**
 * Bajarse los datos maestros a Excel, desde el listado.
 *
 * No existía: el único Excel que salía de clientes y proveedores era la
 * plantilla de carga —otro formato, otro propósito, y detrás del permiso de
 * crear—. Quien solo consulta no tenía forma de llevarse su cartera.
 *
 * Baja TODAS las páginas, no la que está a la vista, y con los filtros que el
 * usuario tenga puestos: el Excel es lo que está mirando, completo. Cada
 * pantalla decide cómo traer su propia lista filtrada —clientes filtran en el
 * servidor, proveedores en el navegador— y aquí solo se recibe el resultado.
 */
export default function ExportarContactos({ tipo, traer }: {
  tipo: 'proveedores' | 'clientes'
  /** Trae la lista COMPLETA ya filtrada, de todas las páginas. */
  traer: () => Promise<Record<string, any>[]>
}) {
  const [bajando, setBajando] = useState(false)
  const titulo = tipo === 'proveedores' ? 'proveedores' : 'clientes'

  const exportar = async () => {
    setBajando(true)
    try {
      /**
       * Las cuentas y los impuestos de la empresa, para traducir los ids que
       * guarda la ficha a «211001 — Proveedores locales». Si no se pueden
       * traer, se exporta igual: mejor el Excel con el id que ningún Excel.
       */
      const [contactos, cuentas, impuestos] = await Promise.all([
        traer(),
        getAccounts({ activas: true }).catch(() => [] as Account[]),
        getTaxes().catch(() => [] as any[]),
      ])

      if (!contactos.length) {
        message.info(`No hay ${titulo} que exportar con los filtros puestos`)
        return
      }

      const hojas = hojasDeContactos(tipo, contactos, {
        cuentas:   (cuentas ?? []).map((c: any) => ({ id: c.id, code: c.code, name: c.name })),
        impuestos: (impuestos ?? []).map((i: any) => ({ id: i.id, code: i.code, name: i.name })),
      })

      const wb = XLSX.utils.book_new()
      for (const hoja of hojas) {
        const ws = XLSX.utils.aoa_to_sheet(hoja.filas)
        ws['!cols'] = hoja.anchos.map(wch => ({ wch }))
        XLSX.utils.book_append_sheet(wb, ws, hoja.nombre)
      }

      const nombre = tipo === 'proveedores' ? 'Proveedores' : 'Clientes'
      XLSX.writeFile(wb, `${nombre} ${dayjs().format('DD-MM-YYYY')}.xlsx`)
      message.success(`${contactos.length} ${titulo} exportados`)
    } catch {
      // eslint-disable-next-line no-restricted-syntax -- error del archivo en el navegador, no viene del servidor
      message.error('No se pudo generar el Excel')
    } finally { setBajando(false) }
  }

  return (
    <Tooltip title={`Baja a Excel todos los ${titulo} con los filtros puestos, con todos sus datos`}>
      <Button size="small" icon={<DownloadOutlined />} loading={bajando} onClick={exportar}>
        Exportar
      </Button>
    </Tooltip>
  )
}
