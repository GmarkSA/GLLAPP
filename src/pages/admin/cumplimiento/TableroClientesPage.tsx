import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Descriptions, List, Modal, Select, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { FileDoneOutlined, ReloadOutlined, TableOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import dayjs from 'dayjs'
import {
  nombreLibro, tableroClientesApi, type CierreDeEmpresa, type ConteoDocumentos, type FilaTablero, type Semaforo, type TableroClientes,
} from '../../../api/tableroClientes'
import { BarraFiltros, EstadoPunto, FilaResumen, TablaLista, TarjetaResumen, mensajeDeError, type FiltroActivo } from '../../../components/ui'
import { EncabezadoEos, TarjetaEos, fechaCorta, nombreDe, sinTildes, usePersonas } from '../eos/comunes'
import { useFiltroGuardado } from '../eos/useFiltroGuardado'
import { Plazo, SelectorMes, SelectorPersona, mesDeHoy } from './comunes'
import { ORDEN_SEMAFORO, TEXTO_SEMAFORO, TONO_SEMAFORO, hayPendienteEn, mesAnteriorA, mesCorto, textoDocumentos } from './tablero'

const { Text } = Typography

/**
 * Admin › Tablero de clientes: una fila por empresa de cada cliente con un
 * semáforo y lo que le falta en el mes: cierre de libros, partidas en borrador,
 * DTE y facturas sin contabilizar, conciliación bancaria y formularios SAT.
 * Solo lectura: cada pendiente se resuelve dentro de la empresa o en Formularios.
 */
export default function TableroClientesPage() {
  const navigate = useNavigate()
  const { personas } = usePersonas()
  const [mes, setMes] = useState(mesDeHoy)
  const [datos, setDatos] = useState<TableroClientes | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [persona, setPersona] = useFiltroGuardado<string | undefined>('tablero.persona', undefined)
  const [semaforo, setSemaforo] = useState<Semaforo | undefined>(undefined)
  const [busqueda, setBusqueda] = useState('')
  const [detalle, setDetalle] = useState<FilaTablero | null>(null)

  // Mes en pantalla: una respuesta que llega tarde de otro mes no lo pisa.
  const mesVisible = useRef(mes)
  useEffect(() => { mesVisible.current = mes }, [mes])

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const d = await tableroClientesApi.ver(mes)
      if (mesVisible.current === mes) setDatos(d)
    } catch (e) {
      if (mesVisible.current === mes) setError(mensajeDeError(e, 'No se pudo cargar el tablero de clientes'))
    } finally {
      if (mesVisible.current === mes) setCargando(false)
    }
  }, [mes])

  useEffect(() => { void cargar() }, [cargar])

  const texto = sinTildes(busqueda.trim())
  const visibles = useMemo(() => (datos?.empresas ?? [])
    .filter(f =>
      (!persona || f.responsableId === persona)
      && (!semaforo || f.semaforo === semaforo)
      && (!texto || sinTildes(`${f.empresa} ${f.cliente} ${f.nit ?? ''}`).includes(texto)))
    .sort((a, b) => ORDEN_SEMAFORO[a.semaforo] - ORDEN_SEMAFORO[b.semaforo] || a.cliente.localeCompare(b.cliente, 'es') || a.empresa.localeCompare(b.empresa, 'es')),
  [datos, persona, semaforo, texto])

  const empresa = (f: FilaTablero) => (
    <div>
      <div style={{ fontWeight: 600 }}>{f.empresa}</div>
      {f.cliente !== f.empresa && <Text type="secondary" style={{ fontSize: 12 }}>{f.cliente}</Text>}
    </div>
  )

  const estado = (f: FilaTablero) => (
    <div>
      <EstadoPunto tono={TONO_SEMAFORO[f.semaforo]}>{TEXTO_SEMAFORO[f.semaforo]}</EstadoPunto>
      {f.pendientes.length > 0 && (
        <div><Text type="secondary" style={{ fontSize: 12 }}>{f.pendientes[0].texto}</Text></div>
      )}
    </div>
  )

  const libros = (f: FilaTablero) => (
    <div>
      <div>{f.estado.ultimoMesCerrado ? `Cerrado: ${mesCorto(f.estado.ultimoMesCerrado)}` : 'Sin cierre'}</div>
      {f.estado.asientosBorrador > 0 && (
        <Text type="secondary" style={{ fontSize: 12 }}>
          {f.estado.asientosBorrador} partida{f.estado.asientosBorrador === 1 ? '' : 's'} en borrador
        </Text>
      )}
    </div>
  )

  const documentos = (d: ConteoDocumentos) => (
    hayPendienteEn(d)
      ? <EstadoPunto tono="atencion">{textoDocumentos(d)}</EstadoPunto>
      : <EstadoPunto tono="bien">Al día</EstadoPunto>
  )

  const bancos = (f: FilaTablero) => {
    const b = f.estado.bancos
    if (!b.cuentasActivas) return <Text type="secondary">Sin cuentas</Text>
    if (b.cuentasSinConciliar) return `${b.cuentasSinConciliar} sin conciliar`
    return `Hasta ${mesCorto(b.conciliadasHasta)}`
  }

  const formularios = (f: FilaTablero) => {
    const abiertos = f.formularios.filter(x => x.alerta !== 'cerrado')
    if (!f.formularios.length) return <Text type="secondary">Sin asignar</Text>
    const vencidos = abiertos.filter(x => x.alerta === 'vencido').length
    return (
      <div>
        <div>{abiertos.length ? `${abiertos.length} abierto${abiertos.length === 1 ? '' : 's'}` : 'Todos confirmados'}</div>
        {vencidos > 0 && <EstadoPunto tono="alerta">{vencidos} vencido{vencidos === 1 ? '' : 's'}</EstadoPunto>}
      </div>
    )
  }

  const columnas: ColumnsType<FilaTablero> = [
    { title: 'Empresa', key: 'empresa', render: (_, f) => empresa(f) },
    { title: 'Estado', key: 'estado', width: 240, render: (_, f) => estado(f) },
    { title: 'Libros', key: 'libros', width: 170, render: (_, f) => libros(f) },
    { title: 'Compras', key: 'compras', width: 170, render: (_, f) => documentos(f.estado.compras) },
    { title: 'Ventas', key: 'ventas', width: 170, render: (_, f) => documentos(f.estado.ventas) },
    { title: 'Bancos', key: 'bancos', width: 150, render: (_, f) => bancos(f) },
    { title: 'Formularios', key: 'formularios', width: 140, render: (_, f) => formularios(f) },
    { title: 'Responsable', key: 'responsable', width: 150, render: (_, f) => (f.responsableId ? nombreDe(personas, f.responsableId) : <Text type="secondary">Sin asignar</Text>) },
    { title: '', key: 'detalle', width: 90, render: (_, f) => <Button size="small" onClick={() => setDetalle(f)}>Detalle</Button> },
  ]

  const tarjeta = (f: FilaTablero) => (
    <TarjetaEos
      titulo={f.empresa}
      detalle={f.pendientes[0]?.texto ?? f.cliente}
      pie={<EstadoPunto tono={TONO_SEMAFORO[f.semaforo]}>{TEXTO_SEMAFORO[f.semaforo]}</EstadoPunto>}
      acciones={<Button size="small" onClick={() => setDetalle(f)}>Detalle</Button>}
    />
  )

  const activos: FiltroActivo[] = [
    ...(persona ? [{ clave: 'persona', etiqueta: `Responsable: ${nombreDe(personas, persona)}`, onQuitar: () => setPersona(undefined) }] : []),
    ...(semaforo ? [{ clave: 'semaforo', etiqueta: `Estado: ${TEXTO_SEMAFORO[semaforo]}`, onQuitar: () => setSemaforo(undefined) }] : []),
  ]
  const hayFiltros = activos.length > 0 || !!texto
  const r = datos?.resumen

  return (
    <div>
      <EncabezadoEos
        icono={<TableOutlined />}
        titulo="Tablero de clientes"
        ayuda="Cómo van los libros, bancos, facturas y formularios de cada empresa en el mes."
        acciones={(
          <>
            <Button icon={<FileDoneOutlined />} onClick={() => navigate('/admin/ops/formularios')}>Formularios</Button>
            <Button icon={<ReloadOutlined />} onClick={() => void cargar()} loading={cargando && !!datos}>Actualizar</Button>
          </>
        )}
      />

      {r && (
        <div style={{ marginBottom: 16 }}>
          <FilaResumen min={170}>
            <TarjetaResumen titulo="Atrasadas" valor={r.rojo} tono={r.rojo ? 'alerta' : undefined} onClick={() => setSemaforo('rojo')} />
            <TarjetaResumen titulo="Con algo pendiente" valor={r.amarillo} tono={r.amarillo ? 'atencion' : undefined} onClick={() => setSemaforo('amarillo')} />
            <TarjetaResumen titulo="Al día" valor={r.verde} tono={r.verde ? 'bien' : undefined} onClick={() => setSemaforo('verde')} />
            <TarjetaResumen titulo="Empresas" valor={r.empresas} onClick={() => setSemaforo(undefined)} />
          </FilaResumen>
        </div>
      )}

      <BarraFiltros
        busqueda={{ valor: busqueda, onCambio: setBusqueda, placeholder: 'Buscar empresa, cliente o NIT' }}
        activos={activos}
      >
        <SelectorMes value={mes} onChange={setMes} />
        <SelectorPersona personas={personas} value={persona} onChange={v => setPersona(v ?? undefined)} placeholder="Todas las personas" />
        <Select
          allowClear value={semaforo} onChange={v => setSemaforo(v || undefined)} placeholder="Todos los estados" style={{ width: 170 }}
          options={(['rojo', 'amarillo', 'verde'] as Semaforo[]).map(s => ({ value: s, label: TEXTO_SEMAFORO[s] }))}
        />
      </BarraFiltros>

      {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaLista<FilaTablero>
        vacio={hayFiltros
          ? { titulo: 'No hay empresas con estos filtros', accion: <Button onClick={() => { setPersona(undefined); setSemaforo(undefined); setBusqueda('') }}>Quitar filtros</Button> }
          : { titulo: 'No hay empresas activas' }}
        rowKey="companyId"
        loading={cargando && !datos}
        dataSource={visibles}
        columns={columnas}
        renderMobileCard={tarjeta}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 1300 }}
      />

      <DetalleEmpresa fila={detalle} mes={mes} personas={personas} onCerrar={() => setDetalle(null)} />
    </div>
  )
}

const NOMBRE_LECTURA: Record<string, string> = {
  cierres: 'cierres de mes', asientos: 'partidas', 'dte ventas': 'DTE de ventas', 'dte compras': 'DTE de compras',
  'facturas de venta': 'facturas de venta', 'facturas de compra': 'facturas de compra', bancos: 'bancos', folios: 'folios',
  'libros autorizados': 'libros autorizados',
}

/** Todo lo de una empresa: pendientes, cifras, folios y formularios. */
function DetalleEmpresa({ fila, mes, personas, onCerrar }: {
  fila: FilaTablero | null
  mes: string
  personas: ReturnType<typeof usePersonas>['personas']
  onCerrar: () => void
}) {
  const e = fila?.estado
  // Los folios se leen solo si alguna vez se exportó con folio: no es un error.
  const noLeido = (e?.noLeido ?? []).filter(x => x !== 'folios')
  return (
    <Modal
      open={!!fila}
      onCancel={onCerrar}
      footer={<Button onClick={onCerrar}>Cerrar</Button>}
      title={fila ? fila.empresa : ''}
      width={720}
      destroyOnHidden
    >
      {fila && e && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div>
            <EstadoPunto tono={TONO_SEMAFORO[fila.semaforo]}>{TEXTO_SEMAFORO[fila.semaforo]}</EstadoPunto>
            <Text type="secondary" style={{ marginLeft: 8 }}>
              {fila.cliente}{fila.nit ? ` · NIT ${fila.nit}` : ''} · {fila.responsableId ? nombreDe(personas, fila.responsableId) : 'Sin responsable'}
            </Text>
          </div>

          {fila.pendientes.length > 0 && (
            <List
              size="small"
              bordered
              header={<b>Qué falta</b>}
              dataSource={fila.pendientes}
              renderItem={p => (
                <List.Item>
                  <EstadoPunto tono={p.nivel === 'rojo' ? 'alerta' : 'atencion'}>{p.texto}</EstadoPunto>
                </List.Item>
              )}
            />
          )}

          {noLeido.length > 0 && (
            <Alert type="warning" showIcon message={`No se pudo leer: ${noLeido.map(x => NOMBRE_LECTURA[x] ?? x).join(', ')}.`} />
          )}

          <Descriptions size="small" column={1} bordered>
            <Descriptions.Item label="Último mes cerrado">{mesCorto(e.ultimoMesCerrado) ?? 'Sin cierre registrado'}</Descriptions.Item>
            <Descriptions.Item label="Partidas en borrador">{e.asientosBorrador}</Descriptions.Item>
            <Descriptions.Item label="Compras">
              {e.compras.dtePendientes} DTE sin contabilizar · {e.compras.dteConError} con error · {e.compras.facturasSinPartida} facturas sin partida · {e.compras.facturasBorrador} en borrador
            </Descriptions.Item>
            <Descriptions.Item label="Ventas">
              {e.ventas.dtePendientes} DTE sin contabilizar · {e.ventas.dteConError} con error · {e.ventas.facturasSinPartida} facturas sin partida · {e.ventas.facturasBorrador} en borrador
            </Descriptions.Item>
            <Descriptions.Item label="Bancos">
              {e.bancos.cuentasActivas
                ? `${e.bancos.cuentasActivas} cuenta${e.bancos.cuentasActivas === 1 ? '' : 's'} activa${e.bancos.cuentasActivas === 1 ? '' : 's'}; ${
                  e.bancos.cuentasSinConciliar ? `${e.bancos.cuentasSinConciliar} sin conciliar` : `conciliadas hasta ${mesCorto(e.bancos.conciliadasHasta)}`}`
                : 'Sin cuentas activas'}
            </Descriptions.Item>
            <Descriptions.Item label="Folios autorizados">
              {e.librosAutorizados?.length
                ? e.librosAutorizados.map(l => (
                  <div key={l.tipo}>
                    {l.alerta.nivel
                      ? <EstadoPunto tono={l.alerta.nivel === 'rojo' ? 'alerta' : 'atencion'}>{l.nombre}: quedan {l.restantes} de los autorizados hasta el {l.autorizadoHasta}</EstadoPunto>
                      : <>{l.nombre}: quedan {l.restantes} de los autorizados hasta el {l.autorizadoHasta}</>}
                    {l.promedioPorMes !== null && <Text type="secondary"> · {l.promedioPorMes} por mes</Text>}
                  </div>
                ))
                : <Text type="secondary">La empresa no ha registrado sus folios autorizados (Contabilidad › Cierre de mes)</Text>}
            </Descriptions.Item>
            <Descriptions.Item label="Folios">
              {e.folios.length
                ? e.folios.map(f => (
                  <div key={f.tipo}>
                    {nombreLibro(f.tipo)} {f.anio}: folio {f.ultimoFolio}
                    {f.ultimaGeneracion && <Text type="secondary"> · {dayjs(f.ultimaGeneracion).format('DD/MM/YYYY')}</Text>}
                  </div>
                ))
                : <Text type="secondary">Todavía no se ha exportado ningún libro con folio</Text>}
            </Descriptions.Item>
          </Descriptions>

          <CierreDeLaEmpresa fila={fila} mes={mesAnteriorA(mes)} />

          <List
            size="small"
            bordered
            header={<b>Formularios SAT</b>}
            locale={{ emptyText: 'Esta empresa no tiene formularios asignados' }}
            dataSource={fila.formularios}
            renderItem={f => (
              <List.Item>
                <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 8, flexWrap: 'wrap' }}>
                  <span><b>{f.codigo}</b> · {f.etiquetaPeriodo} · {f.nombreEstado}</span>
                  <span>
                    {fechaCorta(f.vence)}{' '}
                    <Plazo alerta={f.alerta} diasHabiles={f.diasHabiles} />
                  </span>
                </div>
              </List.Item>
            )}
          />
        </div>
      )}
    </Modal>
  )
}

/**
 * Lista de cierre del mes anterior de la empresa y el botón que convierte lo
 * que falta en to-dos del EOS para su responsable.
 */
function CierreDeLaEmpresa({ fila, mes }: { fila: FilaTablero; mes: string }) {
  const [cierre, setCierre] = useState<CierreDeEmpresa | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creando, setCreando] = useState(false)

  const cargar = useCallback(async () => {
    setError(null)
    try {
      setCierre(await tableroClientesApi.cierre(fila.tenantId, fila.companyId, mes))
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo revisar el cierre'))
    }
  }, [fila.tenantId, fila.companyId, mes])

  useEffect(() => { void cargar() }, [cargar])

  const crearTodos = async () => {
    setCreando(true)
    try {
      const r = await tableroClientesApi.crearTodosDeCierre(fila.tenantId, fila.companyId, mes)
      message.success(r.abiertos
        ? `${r.abiertos} to-do${r.abiertos === 1 ? '' : 's'} en el EOS para el ${fechaCorta(r.fechaLimite)}`
        : 'No falta nada: no se creó ningún to-do')
      await cargar()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudieron crear los to-dos'))
    } finally {
      setCreando(false)
    }
  }

  const pendientes = cierre?.pasos.filter(p => !p.listo && !(p.clave === 'libros' && !cierre.cerrado)) ?? []
  return (
    <List
      size="small"
      bordered
      header={(
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <b>Cierre de {mesCorto(mes)}</b>
          {cierre && pendientes.length > 0 && (
            <Button size="small" loading={creando} onClick={() => void crearTodos()}>Crear to-dos de lo que falta</Button>
          )}
        </div>
      )}
      loading={!cierre && !error}
      locale={{ emptyText: error ?? 'Sin datos' }}
      dataSource={cierre?.pasos.filter(p => !(p.clave === 'libros' && !cierre.cerrado)) ?? []}
      renderItem={p => (
        <List.Item>
          <div>
            <EstadoPunto tono={p.listo ? 'bien' : p.noLeido ? 'neutro' : 'atencion'}>{p.titulo}</EstadoPunto>
            {!p.listo && <div><Text type="secondary" style={{ fontSize: 12 }}>{p.falta.join(' · ')}</Text></div>}
          </div>
        </List.Item>
      )}
    />
  )
}

