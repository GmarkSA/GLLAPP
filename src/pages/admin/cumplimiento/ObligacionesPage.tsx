import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Checkbox, Tooltip, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { SettingOutlined } from '@ant-design/icons'
import {
  formulariosSatApi, type ClienteConEmpresas, type FormularioSat, type Obligacion,
} from '../../../api/formulariosSat'
import { BarraFiltros, TablaLista, mensajeDeError } from '../../../components/ui'
import { EncabezadoEos, TarjetaEos, sinTildes, usePersonas } from '../eos/comunes'
import { SelectorPersona } from './comunes'

const { Text } = Typography

interface FilaEmpresa {
  clave:     string
  tenantId:  string
  companyId: string
  cliente:   string
  empresa:   string
  nit:       string | null
  regimen:   string | null
  sugeridos: string[]
}

interface Borrador { formularioIds: string[]; responsableId: string | null }

/**
 * Admin › Asignar formularios: qué formularios presenta cada empresa de cada
 * cliente y quién de GLL es responsable. El régimen fiscal de la empresa en
 * Lucía sugiere cuáles marcar; quien asigna decide.
 */
export default function ObligacionesPage() {
  const { personas } = usePersonas()
  const [clientes, setClientes] = useState<ClienteConEmpresas[]>([])
  const [catalogo, setCatalogo] = useState<FormularioSat[]>([])
  const [obligaciones, setObligaciones] = useState<Obligacion[]>([])
  const [borradores, setBorradores] = useState<Record<string, Borrador>>({})
  const [guardando, setGuardando] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busqueda, setBusqueda] = useState('')

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const [c, f, o] = await Promise.all([
        formulariosSatApi.empresas(), formulariosSatApi.catalogo.listar(), formulariosSatApi.obligaciones.listar(),
      ])
      setClientes(c); setCatalogo(f); setObligaciones(o); setBorradores({})
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudieron cargar los clientes y sus formularios'))
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  const activos = useMemo(() => catalogo.filter(f => f.activo), [catalogo])
  const filas = useMemo<FilaEmpresa[]>(() => clientes.flatMap(c => c.empresas.map(e => ({
    clave: e.companyId, tenantId: c.tenantId, companyId: e.companyId, cliente: c.cliente, empresa: e.nombre,
    nit: e.nit, regimen: e.regimen, sugeridos: e.sugeridos,
  }))), [clientes])
  const visibles = useMemo(() => {
    const t = sinTildes(busqueda.trim())
    return t ? filas.filter(f => sinTildes(`${f.cliente} ${f.empresa} ${f.nit ?? ''}`).includes(t)) : filas
  }, [filas, busqueda])

  /** Lo guardado de una empresa: formularios activos y su responsable. */
  const guardado = (companyId: string): Borrador => {
    const suyas = obligaciones.filter(o => o.companyId === companyId && o.activa)
    return { formularioIds: suyas.map(o => o.formularioId), responsableId: suyas[0]?.responsableId ?? null }
  }
  const actual = (companyId: string) => borradores[companyId] ?? guardado(companyId)
  const cambiado = (companyId: string) => {
    const b = borradores[companyId]
    if (!b) return false
    const g = guardado(companyId)
    return b.responsableId !== g.responsableId
      || b.formularioIds.length !== g.formularioIds.length
      || b.formularioIds.some(id => !g.formularioIds.includes(id))
  }
  const editar = (companyId: string, cambio: Partial<Borrador>) =>
    setBorradores(prev => ({ ...prev, [companyId]: { ...actual(companyId), ...cambio } }))

  const usarSugeridos = (f: FilaEmpresa) => editar(f.companyId, {
    formularioIds: activos.filter(x => f.sugeridos.includes(x.codigo)).map(x => x.id),
  })

  const guardar = async (f: FilaEmpresa) => {
    const b = actual(f.companyId)
    setGuardando(f.companyId)
    try {
      const nuevas = await formulariosSatApi.obligaciones.guardar({
        tenantId: f.tenantId, companyId: f.companyId, formularioIds: b.formularioIds, responsableId: b.responsableId,
      })
      setObligaciones(prev => [...prev.filter(o => o.companyId !== f.companyId), ...nuevas])
      setBorradores(prev => { const copia = { ...prev }; delete copia[f.companyId]; return copia })
      message.success(`Formularios de ${f.empresa} guardados`)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudieron guardar los formularios'))
    } finally {
      setGuardando(null)
    }
  }

  const casillas = (f: FilaEmpresa) => (
    <Checkbox.Group
      value={actual(f.companyId).formularioIds}
      onChange={v => editar(f.companyId, { formularioIds: v as string[] })}
      options={activos.map(x => ({
        value: x.id,
        label: <Tooltip title={x.nombre}><span>{x.codigo}{f.sugeridos.includes(x.codigo) ? ' *' : ''}</span></Tooltip>,
      }))}
    />
  )

  const empresa = (f: FilaEmpresa) => (
    <div>
      <div style={{ fontWeight: 600 }}>{f.empresa}</div>
      <Text type="secondary" style={{ fontSize: 12 }}>
        {f.cliente !== f.empresa ? `${f.cliente} · ` : ''}{f.regimen ?? 'Sin régimen en Lucía'}
      </Text>
    </div>
  )

  const acciones = (f: FilaEmpresa) => (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {f.sugeridos.length > 0 && <Button size="small" onClick={() => usarSugeridos(f)}>Usar sugeridos</Button>}
      <Button size="small" type="primary" disabled={!cambiado(f.companyId)} loading={guardando === f.companyId} onClick={() => void guardar(f)}>
        Guardar
      </Button>
    </div>
  )

  const columnas: ColumnsType<FilaEmpresa> = [
    { title: 'Empresa', key: 'empresa', width: 260, render: (_, f) => empresa(f) },
    { title: 'Formularios que presenta', key: 'formularios', render: (_, f) => casillas(f) },
    {
      title: 'Responsable', key: 'responsable', width: 200,
      render: (_, f) => (
        <SelectorPersona personas={personas} value={actual(f.companyId).responsableId} ancho={180}
          onChange={v => editar(f.companyId, { responsableId: v })} />
      ),
    },
    { title: '', key: 'acciones', width: 190, render: (_, f) => acciones(f) },
  ]

  const tarjeta = (f: FilaEmpresa) => (
    <TarjetaEos
      titulo={f.empresa}
      detalle={`${f.cliente !== f.empresa ? `${f.cliente} · ` : ''}${f.regimen ?? 'Sin régimen en Lucía'}`}
      pie={(
        <div style={{ display: 'grid', gap: 8, width: '100%' }}>
          {casillas(f)}
          <SelectorPersona personas={personas} value={actual(f.companyId).responsableId} ancho={220}
            onChange={v => editar(f.companyId, { responsableId: v })} />
          {acciones(f)}
        </div>
      )}
    />
  )

  return (
    <div>
      <EncabezadoEos
        icono={<SettingOutlined />}
        titulo="Asignar formularios"
        ayuda="Qué formularios presenta cada empresa y quién de GLL es responsable. El asterisco marca los sugeridos según el régimen fiscal en Lucía."
      />

      <BarraFiltros busqueda={{ valor: busqueda, onCambio: setBusqueda, placeholder: 'Buscar cliente, empresa o NIT' }} />

      {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaLista<FilaEmpresa>
        vacio={{ titulo: busqueda ? 'No hay empresas con esa búsqueda' : 'No hay clientes con empresas activas' }}
        rowKey="clave"
        loading={cargando && !filas.length}
        dataSource={visibles}
        columns={columnas}
        renderMobileCard={tarjeta}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 1000 }}
      />
    </div>
  )
}
