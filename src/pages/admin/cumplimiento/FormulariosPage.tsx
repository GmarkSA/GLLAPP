import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, DatePicker, Form, Input, InputNumber, Modal, Select, Timeline, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { FileDoneOutlined, SettingOutlined, UserOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import dayjs from 'dayjs'
import {
  ESTADOS_FORMULARIO, formulariosSatApi, type CambioPresentacion, type EstadoFormulario, type Presentacion, type SeguimientoMes,
} from '../../../api/formulariosSat'
import { useAuthStore } from '../../../store/authStore'
import {
  BarraFiltros, EstadoPunto, EtiquetaNeutra, FilaResumen, TablaLista, TarjetaResumen, mensajeDeError, type FiltroActivo,
} from '../../../components/ui'
import { EncabezadoEos, TarjetaEos, fechaCorta, nombreDe, usePersonas } from '../eos/comunes'
import { useFiltroGuardado } from '../eos/useFiltroGuardado'
import { Plazo, SelectorMes, SelectorPersona, TONO_ESTADO, mesDeHoy, nombreMes, textoEstado } from './comunes'

const { Text } = Typography

const ESTADO_DECLARACION: Record<string, string> = {
  borrador: 'Declaración en borrador',
  poliza_generada: 'Declaración con póliza',
  presentada: 'Declaración presentada',
}

/**
 * Admin › Formularios: el seguimiento de los formularios de los clientes en el
 * mes, con su vencimiento, el estado (borrador → … → confirmado), quién es
 * responsable y, al confirmar, el número de formulario y el número de acceso.
 * Lo atrasado de meses anteriores sigue apareciendo hasta que se cierra.
 */
export default function FormulariosPage() {
  const yo = useAuthStore(s => s.user?.id)
  const navigate = useNavigate()
  const { personas } = usePersonas()
  const [mes, setMes] = useState(mesDeHoy)
  const [datos, setDatos] = useState<SeguimientoMes | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [persona, setPersona] = useFiltroGuardado<string | undefined>('formularios.persona', undefined)
  const [cliente, setCliente] = useState<string | undefined>(undefined)
  const [estado, setEstado] = useState<EstadoFormulario | undefined>(undefined)
  const [soloAtencion, setSoloAtencion] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [detalle, setDetalle] = useState<Presentacion | null>(null)

  // Mes en pantalla: una respuesta que llega tarde de otro mes no lo pisa.
  const mesVisible = useRef(mes)
  useEffect(() => { mesVisible.current = mes }, [mes])

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      const d = await formulariosSatApi.presentaciones.listar({ mes })
      if (mesVisible.current === mes) setDatos(d)
    } catch (e) {
      if (mesVisible.current === mes) setError(mensajeDeError(e, 'No se pudo cargar el seguimiento de formularios'))
    } finally {
      if (mesVisible.current === mes) setCargando(false)
    }
  }, [mes])

  useEffect(() => { void cargar() }, [cargar])

  const lista = useMemo(() => datos?.presentaciones ?? [], [datos])
  const clientes = useMemo(() => [...new Map(lista.map(p => [p.tenantId, p.clienteNombre ?? 'Cliente'])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], 'es')), [lista])
  const texto = busqueda.trim().toLowerCase()
  const visibles = useMemo(() => lista.filter(p =>
    (!persona || p.responsableId === persona)
    && (!cliente || p.tenantId === cliente)
    && (!estado || p.estado === estado)
    && (!soloAtencion || p.alerta === 'vencido' || p.alerta === 'por_vencer')
    && (!texto || `${p.codigo} ${p.formularioNombre} ${p.clienteNombre ?? ''} ${p.empresaNombre ?? ''}`.toLowerCase().includes(texto)),
  ), [lista, persona, cliente, estado, soloAtencion, texto])

  const cambiar = async (p: Presentacion, cambio: CambioPresentacion) => {
    try {
      await formulariosSatApi.presentaciones.cambiar(p.id, cambio)
      await cargar()
      return true
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo guardar el cambio'))
      return false
    }
  }

  const cambiarEstado = (p: Presentacion, nuevo: EstadoFormulario) => {
    // Confirmar pide los números: se abre el detalle con el estado ya elegido.
    if (nuevo === 'confirmado' && (!p.numeroFormulario || !p.numeroAcceso)) {
      setDetalle({ ...p, estado: 'confirmado' })
      return
    }
    void cambiar(p, { estado: nuevo })
  }

  const selectorEstado = (p: Presentacion) => (
    <Select
      size="small"
      value={p.estado}
      onChange={v => cambiarEstado(p, v)}
      options={ESTADOS_FORMULARIO.map(e => ({ value: e.valor, label: <EstadoPunto tono={TONO_ESTADO[e.valor]}>{e.texto}</EstadoPunto> }))}
      style={{ width: 180 }}
      aria-label={`Estado de ${p.codigo}`}
    />
  )

  const empresa = (p: Presentacion) => (
    <div>
      <div style={{ fontWeight: 600 }}>{p.empresaNombre ?? p.clienteNombre}</div>
      {p.empresaNombre && p.clienteNombre && p.empresaNombre !== p.clienteNombre && (
        <Text type="secondary" style={{ fontSize: 12 }}>{p.clienteNombre}</Text>
      )}
    </div>
  )

  const formulario = (p: Presentacion) => (
    <div>
      <div><span style={{ fontWeight: 600 }}>{p.codigo}</span> · {p.etiquetaPeriodo}</div>
      <Text type="secondary" style={{ fontSize: 12 }}>{p.formularioNombre}</Text>
      {p.declaracionEstado && (
        <div style={{ marginTop: 4 }}><EtiquetaNeutra>{ESTADO_DECLARACION[p.declaracionEstado] ?? p.declaracionEstado}</EtiquetaNeutra></div>
      )}
    </div>
  )

  const vence = (p: Presentacion) => (
    <div>
      <div>{fechaCorta(p.vence)}</div>
      <div style={{ fontSize: 12 }}><Plazo alerta={p.alerta} diasHabiles={p.diasHabiles} /></div>
    </div>
  )

  const responsable = (p: Presentacion) => (
    <SelectorPersona personas={personas} value={p.responsableId} ancho={170} onChange={v => void cambiar(p, { responsableId: v })} />
  )

  const columnas: ColumnsType<Presentacion> = [
    { title: 'Empresa', key: 'empresa', render: (_, p) => empresa(p) },
    { title: 'Formulario', key: 'formulario', render: (_, p) => formulario(p) },
    { title: 'Vence', key: 'vence', width: 170, render: (_, p) => vence(p) },
    { title: 'Estado', key: 'estado', width: 200, render: (_, p) => selectorEstado(p) },
    { title: 'Responsable', key: 'responsable', width: 190, render: (_, p) => responsable(p) },
    { title: '', key: 'detalle', width: 90, render: (_, p) => <Button size="small" onClick={() => setDetalle(p)}>Detalle</Button> },
  ]

  const tarjeta = (p: Presentacion) => (
    <TarjetaEos
      titulo={`${p.codigo} · ${p.etiquetaPeriodo}`}
      detalle={p.empresaNombre ?? p.clienteNombre}
      pie={(
        <>
          <Plazo alerta={p.alerta} diasHabiles={p.diasHabiles} />
          <EstadoPunto tono={TONO_ESTADO[p.estado]}>{textoEstado(p.estado)}</EstadoPunto>
        </>
      )}
      acciones={<Button size="small" onClick={() => setDetalle(p)}>Detalle</Button>}
    />
  )

  const activos: FiltroActivo[] = [
    ...(persona ? [{ clave: 'persona', etiqueta: persona === yo ? 'Mis formularios' : `Responsable: ${nombreDe(personas, persona)}`, onQuitar: () => setPersona(undefined) }] : []),
    ...(cliente ? [{ clave: 'cliente', etiqueta: `Cliente: ${clientes.find(c => c[0] === cliente)?.[1] ?? ''}`, onQuitar: () => setCliente(undefined) }] : []),
    ...(estado ? [{ clave: 'estado', etiqueta: `Estado: ${textoEstado(estado)}`, onQuitar: () => setEstado(undefined) }] : []),
    ...(soloAtencion ? [{ clave: 'atencion', etiqueta: 'Vencidos y por vencer', onQuitar: () => setSoloAtencion(false) }] : []),
  ]
  const quitarFiltros = () => { setPersona(undefined); setCliente(undefined); setEstado(undefined); setSoloAtencion(false); setBusqueda('') }
  const hayFiltros = activos.length > 0 || !!texto
  const r = datos?.resumen

  const vacio = hayFiltros
    ? { titulo: 'No hay formularios con estos filtros', accion: <Button onClick={quitarFiltros}>Quitar filtros</Button> }
    : {
      titulo: `No hay formularios que venzan en ${nombreMes(mes).toLowerCase()}`,
      descripcion: 'Asigna a cada empresa los formularios que presenta y aparecerán aquí con su vencimiento.',
      accion: <Button icon={<SettingOutlined />} onClick={() => navigate('/admin/ops/obligaciones')}>Asignar formularios</Button>,
    }

  return (
    <div>
      <EncabezadoEos
        icono={<FileDoneOutlined />}
        titulo="Formularios"
        ayuda="Formularios de los clientes que vencen en el mes: estado, responsable y número de formulario y de acceso al confirmar."
        acciones={<Button icon={<SettingOutlined />} onClick={() => navigate('/admin/ops/obligaciones')}>Asignar formularios</Button>}
      />

      {r && (
        <div style={{ marginBottom: 16 }}>
          <FilaResumen min={170}>
            <TarjetaResumen titulo="Vencidos" valor={r.vencidas} tono={r.vencidas ? 'alerta' : undefined} onClick={() => setSoloAtencion(true)} />
            <TarjetaResumen titulo="Por vencer" valor={r.porVencer} detalle="5 días hábiles o menos" tono={r.porVencer ? 'atencion' : undefined} onClick={() => setSoloAtencion(true)} />
            <TarjetaResumen titulo="Confirmados" valor={`${r.porEstado.confirmado ?? 0} de ${r.total}`} />
            <TarjetaResumen titulo="Sin responsable" valor={r.sinResponsable} tono={r.sinResponsable ? 'atencion' : undefined} />
          </FilaResumen>
        </div>
      )}

      <BarraFiltros
        busqueda={{ valor: busqueda, onCambio: setBusqueda, placeholder: 'Buscar formulario o empresa' }}
        activos={activos}
      >
        <SelectorMes value={mes} onChange={setMes} />
        {yo && (
          <Button icon={<UserOutlined />} type={persona === yo ? 'primary' : 'default'} onClick={() => setPersona(persona === yo ? undefined : yo)}>
            Mis formularios
          </Button>
        )}
        <SelectorPersona personas={personas} value={persona} onChange={v => setPersona(v ?? undefined)} placeholder="Todas las personas" />
        <Select
          allowClear showSearch value={cliente} onChange={v => setCliente(v || undefined)} placeholder="Todos los clientes"
          optionFilterProp="label" options={clientes.map(([id, nombre]) => ({ value: id, label: nombre }))} style={{ width: 200 }}
        />
        <Select
          allowClear value={estado} onChange={v => setEstado(v || undefined)} placeholder="Todos los estados"
          options={ESTADOS_FORMULARIO.map(e => ({ value: e.valor, label: e.texto }))} style={{ width: 170 }}
        />
      </BarraFiltros>

      {error && <Alert type="error" showIcon style={{ marginBottom: 16 }} message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <TablaLista<Presentacion>
        vacio={vacio}
        rowKey="id"
        loading={cargando && !datos}
        dataSource={visibles}
        columns={columnas}
        renderMobileCard={tarjeta}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 1000 }}
      />

      <DetalleFormulario
        presentacion={detalle}
        personas={personas}
        onCerrar={() => setDetalle(null)}
        onGuardar={async (p, cambio) => { if (await cambiar(p, cambio)) setDetalle(null) }}
      />
    </div>
  )
}

/** Detalle de un formulario: estado, monto, números de formulario y acceso, nota e historial. */
function DetalleFormulario({ presentacion, personas, onCerrar, onGuardar }: {
  presentacion: Presentacion | null
  personas: ReturnType<typeof usePersonas>['personas']
  onCerrar: () => void
  onGuardar: (p: Presentacion, cambio: CambioPresentacion) => Promise<void>
}) {
  const [form] = Form.useForm()
  const [guardando, setGuardando] = useState(false)
  const estadoElegido: EstadoFormulario | undefined = Form.useWatch('estado', form)

  useEffect(() => {
    if (!presentacion) return
    form.setFieldsValue({
      estado: presentacion.estado,
      monto: presentacion.monto,
      numeroFormulario: presentacion.numeroFormulario,
      numeroAcceso: presentacion.numeroAcceso,
      fechaPresentacion: presentacion.fechaPresentacion ? dayjs(presentacion.fechaPresentacion) : null,
      responsableId: presentacion.responsableId,
      nota: '',
    })
  }, [presentacion, form])

  const guardar = async () => {
    if (!presentacion) return
    const v = await form.validateFields()
    const cambio: CambioPresentacion = {
      estado: v.estado,
      monto: v.monto ?? null,
      numeroFormulario: v.numeroFormulario?.trim() || null,
      numeroAcceso: v.numeroAcceso?.trim() || null,
      fechaPresentacion: v.fechaPresentacion ? v.fechaPresentacion.format('YYYY-MM-DD') : null,
      ...((v.responsableId ?? null) !== presentacion.responsableId ? { responsableId: v.responsableId ?? null } : {}),
      ...(v.nota?.trim() ? { nota: v.nota.trim() } : {}),
    }
    setGuardando(true)
    try { await onGuardar(presentacion, cambio) } finally { setGuardando(false) }
  }

  const confirmando = estadoElegido === 'confirmado'
  const historial = [...(presentacion?.historial ?? [])].reverse()

  return (
    <Modal
      open={!!presentacion}
      title={presentacion ? `${presentacion.codigo} · ${presentacion.etiquetaPeriodo} · ${presentacion.empresaNombre ?? presentacion.clienteNombre}` : ''}
      onCancel={onCerrar}
      onOk={() => void guardar()}
      okText="Guardar"
      cancelText="Cancelar"
      confirmLoading={guardando}
      destroyOnHidden
      width={560}
    >
      {presentacion && (
        <>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
            <span>Vence el {fechaCorta(presentacion.vence)}</span>
            <Plazo alerta={presentacion.alerta} diasHabiles={presentacion.diasHabiles} />
            {presentacion.siguientePaso && <Text type="secondary">Siguiente paso: {presentacion.siguientePaso.toLowerCase()}</Text>}
          </div>
          <Form form={form} layout="vertical" size="small" requiredMark={false}>
            <Form.Item name="estado" label="Estado">
              <Select options={ESTADOS_FORMULARIO.map(e => ({ value: e.valor, label: e.texto }))} />
            </Form.Item>
            <Form.Item name="responsableId" label="Responsable">
              <SelectorPersona personas={personas} onChange={() => undefined} ancho={240} />
            </Form.Item>
            <Form.Item name="monto" label="Monto a pagar (Q)" extra="Déjalo vacío si el formulario no lleva pago.">
              <InputNumber min={0} step={0.01} precision={2} style={{ width: '100%' }} />
            </Form.Item>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Form.Item
                name="numeroFormulario" label="Número de formulario" style={{ flex: 1, minWidth: 200 }}
                rules={confirmando ? [{ required: true, message: 'Hace falta para confirmar' }] : []}
              >
                <Input maxLength={60} />
              </Form.Item>
              <Form.Item
                name="numeroAcceso" label="Número de acceso" style={{ flex: 1, minWidth: 200 }}
                rules={confirmando ? [{ required: true, message: 'Hace falta para confirmar' }] : []}
              >
                <Input maxLength={60} />
              </Form.Item>
            </div>
            <Form.Item name="fechaPresentacion" label="Fecha de presentación">
              <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="nota" label="Nota para el historial">
              <Input.TextArea rows={2} maxLength={1000} placeholder="Por ejemplo: enviado al cliente por correo" />
            </Form.Item>
          </Form>
          {presentacion.responsableId === null && (
            <Alert type="info" showIcon style={{ marginBottom: 12 }} message="Este formulario no tiene responsable: sin responsable no se crea el to-do de aviso." />
          )}
          {historial.length > 0 && (
            <>
              <div style={{ fontWeight: 600, margin: '8px 0' }}>Historial</div>
              <Timeline
                items={historial.map(h => ({
                  children: (
                    <div style={{ fontSize: 13 }}>
                      <div>{h.de === h.a ? textoEstado(h.a) : `${textoEstado(h.de)} → ${textoEstado(h.a)}`}</div>
                      {h.nota && <div>{h.nota}</div>}
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {dayjs(h.en).format('DD/MM/YYYY HH:mm')}{h.por ? ` · ${nombreDe(personas, h.por)}` : ''}
                      </Text>
                    </div>
                  ),
                }))}
              />
            </>
          )}
        </>
      )}
    </Modal>
  )
}
