import { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Dropdown, Form, Input, Modal, Radio, Segmented, Table, Tabs, Tag, Typography, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  CheckCircleOutlined, DeleteOutlined, EditOutlined, IssuesCloseOutlined, MoreOutlined, PlusOutlined,
  ReloadOutlined, StopOutlined, SwapOutlined, UndoOutlined,
} from '@ant-design/icons'
import { opsEosApi, type EstadoIssue, type Issue, type PlazoIssue } from '../../../api/opsEos'
import { getApiError } from '../../../api/axios'
import { EncabezadoEos, FiltroPersona, Responsables, SelectorResponsables, fechaCorta, usePersonas } from './comunes'

const { Text, Paragraph } = Typography

export const PRIORIDAD: Record<number, { texto: string; color: string }> = {
  1: { texto: 'Alta', color: 'red' },
  2: { texto: 'Media', color: 'gold' },
  3: { texto: 'Baja', color: 'default' },
}

interface Formulario {
  titulo: string
  descripcion?: string
  responsables: string[]
  plazo: PlazoIssue
  prioridad: 1 | 2 | 3
}

/**
 * Admin › EOS › Issues: lo que nos frena, escrito para resolverlo juntos con
 * IDS (identificar, discutir, solucionar). Corto plazo es la lista de la
 * reunión semanal; largo plazo, lo que se ve en la planeación trimestral.
 */
export default function IssuesPage() {
  const { personas } = usePersonas()
  const [issues, setIssues] = useState<Issue[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [plazo, setPlazo] = useState<PlazoIssue>('corto')
  const [estado, setEstado] = useState<EstadoIssue>('abierto')
  const [persona, setPersona] = useState<string | undefined>()
  const [editando, setEditando] = useState<Issue | 'nuevo' | null>(null)
  const [resolviendo, setResolviendo] = useState<Issue | null>(null)
  const [solucion, setSolucion] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [form] = Form.useForm<Formulario>()

  const cargar = useCallback(async () => {
    setCargando(true)
    setError(null)
    try {
      setIssues(await opsEosApi.issues.listar({ responsable: persona }))
    } catch (e) {
      setError(getApiError(e, 'No se pudieron cargar los issues'))
    } finally {
      setCargando(false)
    }
  }, [persona])

  useEffect(() => { void cargar() }, [cargar])

  const visibles = useMemo(() => issues.filter(i => i.plazo === plazo && i.estado === estado), [issues, plazo, estado])
  const abiertos = (p: PlazoIssue) => issues.filter(i => i.plazo === p && i.estado === 'abierto').length

  const abrir = (i: Issue | 'nuevo') => {
    setEditando(i)
    form.setFieldsValue(i === 'nuevo'
      ? { titulo: '', descripcion: '', responsables: [], plazo, prioridad: 2 }
      : { titulo: i.titulo, descripcion: i.descripcion ?? '', responsables: i.responsables, plazo: i.plazo, prioridad: i.prioridad })
  }

  const guardar = async () => {
    const v = await form.validateFields()
    setGuardando(true)
    try {
      const datos = { ...v, descripcion: v.descripcion ?? '', responsables: v.responsables ?? [] }
      if (editando === 'nuevo') await opsEosApi.issues.crear(datos)
      else if (editando) await opsEosApi.issues.editar(editando.id, datos)
      message.success('Issue guardado')
      setEditando(null)
      void cargar()
    } catch (e) {
      message.error(getApiError(e, 'No se pudo guardar el issue'))
    } finally {
      setGuardando(false)
    }
  }

  const cambiar = async (i: Issue, datos: Partial<Issue>, aviso?: string) => {
    try {
      const nuevo = await opsEosApi.issues.editar(i.id, datos)
      setIssues(prev => prev.map(x => (x.id === i.id ? nuevo : x)))
      if (aviso) message.success(aviso)
      return true
    } catch (e) {
      message.error(getApiError(e, 'No se pudo actualizar el issue'))
      return false
    }
  }

  const resolver = async () => {
    if (!resolviendo) return
    setGuardando(true)
    const ok = await cambiar(resolviendo, { estado: 'resuelto', solucion: solucion.trim() || null }, 'Issue resuelto. ¡Bien hecho!')
    setGuardando(false)
    if (ok) setResolviendo(null)
  }

  const eliminar = (i: Issue) => Modal.confirm({
    title: '¿Eliminar este issue?',
    content: 'Se borra para siempre. Si ya no aplica, puedes descartarlo.',
    okText: 'Eliminar', okButtonProps: { danger: true }, cancelText: 'Cancelar',
    onOk: async () => {
      try { await opsEosApi.issues.eliminar(i.id); void cargar() } catch (e) { message.error(getApiError(e, 'No se pudo eliminar')) }
    },
  })

  const columnas: ColumnsType<Issue> = [
    {
      title: 'Prioridad', key: 'prioridad', width: 90,
      render: (_, i) => <Tag color={PRIORIDAD[i.prioridad]?.color}>{PRIORIDAD[i.prioridad]?.texto}</Tag>,
    },
    {
      title: 'Issue', key: 'titulo',
      render: (_, i) => (
        <div>
          <div style={{ fontWeight: 600 }}>{i.titulo}</div>
          {i.descripcion && <Text type="secondary" style={{ fontSize: 12, whiteSpace: 'pre-line' }}>{i.descripcion}</Text>}
          {i.estado === 'resuelto' && i.solucion && (
            <div style={{ fontSize: 12, marginTop: 4 }}><Text type="success">Solución: </Text>{i.solucion}</div>
          )}
        </div>
      ),
    },
    { title: 'Responsables', key: 'resp', width: 130, render: (_, i) => <Responsables ids={i.responsables} personas={personas} /> },
    {
      title: estado === 'resuelto' ? 'Resuelto' : 'Creado', key: 'fecha', width: 110,
      render: (_, i) => fechaCorta(estado === 'resuelto' ? i.resueltoAt : i.createdAt),
    },
    {
      title: '', key: 'acciones', width: 150,
      render: (_, i) => (
        <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
          {i.estado === 'abierto' && (
            <Button size="small" icon={<CheckCircleOutlined />} onClick={() => { setResolviendo(i); setSolucion(i.solucion ?? '') }}>
              Resolver
            </Button>
          )}
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'editar', icon: <EditOutlined />, label: 'Editar' },
                { key: 'plazo', icon: <SwapOutlined />, label: i.plazo === 'corto' ? 'Pasar a largo plazo' : 'Pasar a corto plazo' },
                i.estado === 'abierto'
                  ? { key: 'descartar', icon: <StopOutlined />, label: 'Descartar' }
                  : { key: 'reabrir', icon: <UndoOutlined />, label: 'Reabrir' },
                { type: 'divider' },
                { key: 'eliminar', icon: <DeleteOutlined />, label: 'Eliminar', danger: true },
              ],
              onClick: ({ key }) => {
                if (key === 'editar') abrir(i)
                if (key === 'plazo') void cambiar(i, { plazo: i.plazo === 'corto' ? 'largo' : 'corto' })
                if (key === 'descartar') void cambiar(i, { estado: 'descartado' })
                if (key === 'reabrir') void cambiar(i, { estado: 'abierto' })
                if (key === 'eliminar') eliminar(i)
              },
            }}
          >
            <Button type="text" size="small" icon={<MoreOutlined />} aria-label="Acciones" />
          </Dropdown>
        </div>
      ),
    },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <EncabezadoEos
        icono={<IssuesCloseOutlined />}
        titulo="Issues"
        ayuda="Lo que nos frena, para resolverlo juntos: identificar, discutir y solucionar."
        acciones={<Button type="primary" icon={<PlusOutlined />} onClick={() => abrir('nuevo')}>Nuevo issue</Button>}
      />

      <Tabs
        activeKey={plazo}
        onChange={k => setPlazo(k as PlazoIssue)}
        items={[
          { key: 'corto', label: `Corto plazo (${abiertos('corto')})` },
          { key: 'largo', label: `Largo plazo (${abiertos('largo')})` },
        ]}
      />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: -8 }}>
        <Segmented
          value={estado}
          onChange={v => setEstado(v as EstadoIssue)}
          options={[{ value: 'abierto', label: 'Abiertos' }, { value: 'resuelto', label: 'Resueltos' }, { value: 'descartado', label: 'Descartados' }]}
        />
        <FiltroPersona personas={personas} value={persona} onChange={setPersona} />
        <Button icon={<ReloadOutlined />} onClick={() => void cargar()} loading={cargando}>Actualizar</Button>
      </div>

      {error && <Alert type="error" showIcon message={error} action={<Button size="small" onClick={() => void cargar()}>Reintentar</Button>} />}

      <Table<Issue>
        rowKey="id"
        size="small"
        loading={cargando}
        dataSource={visibles}
        columns={columnas}
        pagination={{ pageSize: 50, hideOnSinglePage: true }}
        scroll={{ x: 760 }}
        locale={{ emptyText: estado === 'abierto' ? 'Nada por resolver aquí.' : 'No hay issues en esta lista.' }}
      />

      <Modal
        open={editando !== null}
        title={editando === 'nuevo' ? 'Nuevo issue' : 'Editar issue'}
        okText="Guardar"
        cancelText="Cancelar"
        confirmLoading={guardando}
        onOk={() => void guardar()}
        onCancel={() => setEditando(null)}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false}>
          <Form.Item name="titulo" label="Issue" rules={[{ required: true, whitespace: true, message: 'Escribe el issue' }]}>
            <Input maxLength={300} placeholder="El tema en una línea" />
          </Form.Item>
          <Form.Item name="descripcion" label="Identificar">
            <Input.TextArea rows={3} maxLength={8000} placeholder={'¿Por qué es importante?\n¿Quién debe participar?'} />
          </Form.Item>
          <Form.Item name="responsables" label="Responsables">
            <SelectorResponsables personas={personas} />
          </Form.Item>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
            <Form.Item name="plazo" label="Plazo">
              <Radio.Group options={[{ value: 'corto', label: 'Corto' }, { value: 'largo', label: 'Largo' }]} optionType="button" />
            </Form.Item>
            <Form.Item name="prioridad" label="Prioridad">
              <Radio.Group options={[{ value: 1, label: 'Alta' }, { value: 2, label: 'Media' }, { value: 3, label: 'Baja' }]} optionType="button" />
            </Form.Item>
          </div>
        </Form>
      </Modal>

      <Modal
        open={resolviendo !== null}
        title="Resolver issue"
        okText="Marcar resuelto"
        cancelText="Cancelar"
        confirmLoading={guardando}
        onOk={() => void resolver()}
        onCancel={() => setResolviendo(null)}
        destroyOnHidden
      >
        <Paragraph strong>{resolviendo?.titulo}</Paragraph>
        <Input.TextArea
          rows={4}
          maxLength={8000}
          value={solucion}
          onChange={e => setSolucion(e.target.value)}
          placeholder="¿Qué decidimos? Si hace falta una acción, créala como To-Do."
        />
      </Modal>
    </div>
  )
}
