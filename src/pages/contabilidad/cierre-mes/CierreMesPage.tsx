import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Alert, Button, Card, DatePicker, Form, InputNumber, List, Modal, Popconfirm, Space, Table, Tabs, Typography, message } from 'antd'
import { CalendarOutlined, DeleteOutlined, EditOutlined, LockOutlined, PlusOutlined, PrinterOutlined, ReloadOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import dayjs, { type Dayjs } from 'dayjs'
import { bloquear } from '../../../api/bloqueo-contable'
import {
  cierreMesApi, librosApi, type CierreDelMes, type ClavePaso, type DatosRango, type LibroAutorizado, type PasoDeCierre, type RangoAutorizado, type TipoLibro,
} from '../../../api/cierreMes'
import { EstadoCargando, EstadoError, EstadoPunto, PageHeader, confirmarAccion, mensajeDeError } from '../../../components/ui'
import { colors } from '../../../styles/theme'
import { mesLargo, mesAnterior, textoAlertaFolios, tonoAlertaFolios } from './cierre'

const { Text } = Typography

/** Adónde ir a resolver cada paso. */
const DESTINO: Partial<Record<ClavePaso, { ruta: string; texto: string }>> = {
  compras:  { ruta: '/compras/dte-sat', texto: 'Ir a la bandeja de compras' },
  ventas:   { ruta: '/ventas/dte-sat', texto: 'Ir a la bandeja de ventas' },
  partidas: { ruta: '/contabilidad/diarios-manuales', texto: 'Ver partidas' },
  bancos:   { ruta: '/bancos', texto: 'Ir a bancos' },
}

const RUTA_LIBRO: Record<TipoLibro, string> = {
  'libro-compras': '/reportes/libro-compras',
  'libro-ventas': '/reportes/libro-ventas',
}

/**
 * Contabilidad › Cierre de mes: qué falta para cerrar el mes de la empresa
 * activa, el botón para cerrarlo (el bloqueo de siempre) y, ya cerrado, los
 * libros de compras y ventas con su folio. En la otra pestaña, los folios que
 * autorizó la SAT para cada libro y cuántos quedan.
 */
export default function CierreMesPage() {
  return (
    <div>
      <PageHeader
        icon={<CalendarOutlined />}
        title="Cierre de mes"
        subtitle="Revisa lo que falta, cierra el mes e imprime los libros con su folio."
        ruta={[{ titulo: 'Contabilidad' }, { titulo: 'Cierre de mes' }]}
      />
      <Tabs
        items={[
          { key: 'cierre', label: 'Cierre del mes', children: <PestanaCierre /> },
          { key: 'libros', label: 'Libros autorizados', children: <PestanaLibros /> },
        ]}
      />
    </div>
  )
}

// ── Cierre del mes ────────────────────────────────────────────────────────────

function PestanaCierre() {
  const navigate = useNavigate()
  const [mes, setMes] = useState(() => mesAnterior(dayjs().format('YYYY-MM')))
  const [cierre, setCierre] = useState<CierreDelMes | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [cerrando, setCerrando] = useState(false)

  // Una respuesta que llega tarde de otro mes no pisa la del mes en pantalla.
  const mesVisible = useRef(mes)
  useEffect(() => { mesVisible.current = mes }, [mes])

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const c = await cierreMesApi.ver(mes)
      if (mesVisible.current === mes) setCierre(c)
    } catch (e) {
      if (mesVisible.current === mes) setError(mensajeDeError(e, 'No se pudo revisar el cierre del mes'))
    } finally {
      if (mesVisible.current === mes) setCargando(false)
    }
  }, [mes])

  useEffect(() => { void cargar() }, [cargar])

  const cerrarMes = async () => {
    if (!cierre) return
    const ok = await confirmarAccion({
      titulo: `¿Cerrar ${mesLargo(cierre.mes)}?`,
      contenido: 'Nadie podrá registrar ni cambiar documentos con fecha de ese mes en ningún módulo. Si hace falta, se desbloquea en Bloqueo de transacciones.',
      textoAceptar: 'Cerrar el mes',
    })
    if (!ok) return
    setCerrando(true)
    try {
      await bloquear({ modulo: 'TODOS', periodoInicio: cierre.inicio, periodoFin: cierre.fin, motivo: `Cierre de ${mesLargo(cierre.mes)}` })
      message.success(`${mesLargo(cierre.mes)} quedó cerrado`)
      await cargar()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo cerrar el mes'))
    } finally {
      setCerrando(false)
    }
  }

  const antes = cierre?.pasos.filter(p => p.antesDeCerrar) ?? []
  const libros = cierre?.libros ?? []

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Space wrap>
        <DatePicker
          picker="month"
          allowClear={false}
          value={dayjs(`${mes}-01`)}
          onChange={(d: Dayjs | null) => d && setMes(d.format('YYYY-MM'))}
          format="MM/YYYY"
          aria-label="Mes a cerrar"
        />
        <Button icon={<ReloadOutlined />} onClick={() => void cargar()} loading={cargando && !!cierre}>Revisar otra vez</Button>
      </Space>

      {error && <EstadoError mensaje={error} onReintentar={() => void cargar()} />}
      {cargando && !cierre && !error && <EstadoCargando tarjeta />}

      {cierre && (
        <>
          <Card size="small" title={`Antes de cerrar ${mesLargo(cierre.mes)}`}>
            <List
              dataSource={antes}
              renderItem={p => <FilaPaso paso={p} onIr={ruta => navigate(ruta)} />}
            />
            <div style={{ marginTop: 12, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              {cierre.cerrado
                ? <EstadoPunto tono="bien">{mesLargo(cierre.mes)} ya está cerrado</EstadoPunto>
                : (
                  <>
                    <Button type="primary" icon={<LockOutlined />} disabled={!cierre.listoParaCerrar} loading={cerrando} onClick={() => void cerrarMes()}>
                      Cerrar el mes
                    </Button>
                    {!cierre.listoParaCerrar && <Text type="secondary">Se puede cerrar cuando todo lo de arriba esté listo.</Text>}
                  </>
                )}
            </div>
          </Card>

          <Card size="small" title="Libros del mes">
            {!cierre.cerrado && (
              <Alert type="info" showIcon style={{ marginBottom: 12 }} message="Imprime los libros después de cerrar el mes, para que no cambien." />
            )}
            <List
              dataSource={libros}
              renderItem={l => (
                <List.Item
                  actions={[
                    <Button key="ir" size="small" icon={<PrinterOutlined />} onClick={() => navigate(`${RUTA_LIBRO[l.tipo]}?mes=${cierre.mes}`)}>
                      {l.folioDesde === null ? 'Imprimir' : 'Ver o reimprimir'}
                    </Button>,
                  ]}
                >
                  <div>
                    <div style={{ fontWeight: 500 }}>{l.nombre}</div>
                    {l.folioDesde === null
                      ? <Text type="secondary">Sin imprimir</Text>
                      : <EstadoPunto tono="bien">Impreso en los folios {l.folioDesde} al {l.folioHasta}{l.generadoEn ? ` el ${dayjs(l.generadoEn).format('DD/MM/YYYY')}` : ''}</EstadoPunto>}
                  </div>
                </List.Item>
              )}
            />
          </Card>
        </>
      )}
    </div>
  )
}

function FilaPaso({ paso, onIr }: { paso: PasoDeCierre; onIr: (ruta: string) => void }) {
  const destino = DESTINO[paso.clave]
  return (
    <List.Item
      actions={!paso.listo && destino ? [<Button key="ir" size="small" onClick={() => onIr(destino.ruta)}>{destino.texto}</Button>] : undefined}
    >
      <div>
        <EstadoPunto tono={paso.listo ? 'bien' : paso.noLeido ? 'neutro' : 'atencion'}>{paso.titulo}</EstadoPunto>
        {!paso.listo && (
          <div><Text type="secondary" style={{ fontSize: 12 }}>{paso.falta.join(' · ')}</Text></div>
        )}
      </div>
    </List.Item>
  )
}

// ── Libros autorizados ────────────────────────────────────────────────────────

function PestanaLibros() {
  const [libros, setLibros] = useState<LibroAutorizado[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editando, setEditando] = useState<{ tipo: TipoLibro; nombre: string; rango: RangoAutorizado | null } | null>(null)

  const cargar = useCallback(async () => {
    setError(null)
    try {
      setLibros((await librosApi.listar()).libros)
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudieron leer los libros autorizados'))
    }
  }, [])

  useEffect(() => { void cargar() }, [cargar])

  const quitar = async (id: number) => {
    try {
      await librosApi.quitar(id)
      message.success('Rango quitado')
      await cargar()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo quitar el rango'))
    }
  }

  if (error) return <EstadoError mensaje={error} onReintentar={() => void cargar()} />
  if (!libros) return <EstadoCargando tarjeta />

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Text type="secondary">
        Registra los folios que habilitó la SAT para cada libro. Lucía avisa en el tablero de clientes cuando alcanzan para menos de 3 meses.
      </Text>
      {libros.map(l => (
        <Card
          key={l.tipo}
          size="small"
          title={l.nombre}
          extra={<Button size="small" icon={<PlusOutlined />} onClick={() => setEditando({ tipo: l.tipo, nombre: l.nombre, rango: null })}>Agregar rango</Button>}
        >
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 12 }}>
            <Dato titulo="Último folio usado" valor={l.ultimoFolio || 'Ninguno'} />
            <Dato titulo="Siguiente folio" valor={l.siguienteFolio} />
            <Dato titulo="Folios que quedan" valor={l.restantes ?? 'Sin rango registrado'} />
            {l.promedioPorMes !== null && <Dato titulo="Folios por mes" valor={`${l.promedioPorMes} en promedio`} />}
          </div>
          {textoAlertaFolios(l) && (
            <div style={{ marginBottom: 12 }}>
              <EstadoPunto tono={tonoAlertaFolios(l)}>{textoAlertaFolios(l)}</EstadoPunto>
            </div>
          )}
          <Table<RangoAutorizado>
            size="small"
            rowKey="id"
            pagination={false}
            dataSource={l.rangos}
            locale={{ emptyText: 'Todavía no hay folios autorizados registrados para este libro' }}
            columns={[
              { title: 'Del folio', dataIndex: 'folioDesde', width: 110 },
              { title: 'Al folio', dataIndex: 'folioHasta', width: 110 },
              { title: 'Habilitado', dataIndex: 'fechaHabilitacion', render: (f: string | null) => (f ? dayjs(f).format('DD/MM/YYYY') : <Text type="secondary">Sin fecha</Text>) },
              {
                title: '', key: 'acciones', width: 100,
                render: (_: unknown, r: RangoAutorizado) => (
                  <Space size={4}>
                    <Button size="small" type="text" icon={<EditOutlined />} aria-label="Corregir rango" onClick={() => setEditando({ tipo: l.tipo, nombre: l.nombre, rango: r })} />
                    <Popconfirm title="¿Quitar este rango?" okText="Quitar" cancelText="Cancelar" onConfirm={() => void quitar(r.id)}>
                      <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label="Quitar rango" />
                    </Popconfirm>
                  </Space>
                ),
              },
            ]}
          />
        </Card>
      ))}
      <ModalRango datos={editando} onCerrar={() => setEditando(null)} onGuardado={async () => { setEditando(null); await cargar() }} />
    </div>
  )
}

function Dato({ titulo, valor }: { titulo: string; valor: ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: colors.muted }}>{titulo}</div>
      <div style={{ fontWeight: 500 }}>{valor}</div>
    </div>
  )
}

function ModalRango({ datos, onCerrar, onGuardado }: {
  datos: { tipo: TipoLibro; nombre: string; rango: RangoAutorizado | null } | null
  onCerrar: () => void
  onGuardado: () => Promise<void>
}) {
  const [form] = Form.useForm<{ folioDesde: number; folioHasta: number; fechaHabilitacion: Dayjs | null }>()
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!datos) return
    form.setFieldsValue({
      folioDesde: datos.rango?.folioDesde,
      folioHasta: datos.rango?.folioHasta,
      fechaHabilitacion: datos.rango?.fechaHabilitacion ? dayjs(datos.rango.fechaHabilitacion) : null,
    })
  }, [datos, form])

  const guardar = async () => {
    if (!datos) return
    const v = await form.validateFields()
    const cuerpo: DatosRango = {
      folioDesde: v.folioDesde,
      folioHasta: v.folioHasta,
      fechaHabilitacion: v.fechaHabilitacion ? v.fechaHabilitacion.format('YYYY-MM-DD') : null,
    }
    setGuardando(true)
    try {
      if (datos.rango) await librosApi.editar(datos.rango.id, cuerpo)
      else await librosApi.agregar(datos.tipo, cuerpo)
      message.success('Folios guardados')
      await onGuardado()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudieron guardar los folios'))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal
      open={!!datos}
      title={datos ? `${datos.rango ? 'Corregir' : 'Agregar'} folios autorizados · ${datos.nombre}` : ''}
      okText="Guardar"
      cancelText="Cancelar"
      confirmLoading={guardando}
      onOk={() => void guardar()}
      onCancel={onCerrar}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" size="small" preserve={false}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Form.Item name="folioDesde" label="Del folio" rules={[{ required: true, message: 'Escribe el primer folio' }]}>
            <InputNumber min={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item
            name="folioHasta"
            label="Al folio"
            dependencies={['folioDesde']}
            rules={[
              { required: true, message: 'Escribe el último folio' },
              ({ getFieldValue }) => ({
                validator: (_, v) => (v === undefined || v === null || v >= (getFieldValue('folioDesde') ?? 1)
                  ? Promise.resolve()
                  : Promise.reject(new Error('No puede ser menor que el primero'))),
              }),
            ]}
          >
            <InputNumber min={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
        </div>
        <Form.Item name="fechaHabilitacion" label="Fecha de habilitación (opcional)">
          <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
        </Form.Item>
      </Form>
    </Modal>
  )
}
