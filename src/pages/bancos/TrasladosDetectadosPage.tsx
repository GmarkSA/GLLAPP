import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Alert, Button, Card, Empty, Modal, Space, Table, Tag, Tooltip, Typography, message,
} from 'antd'
import {
  ArrowLeftOutlined, ArrowRightOutlined, ReloadOutlined, SwapOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  getTrasladosDetectados, confirmarTraslado,
  type TrasladoDetectado, type TrasladoDudoso,
} from '../../api/bancos'
import { useCan } from '../../auth/can'

const { Title, Text } = Typography

const NAVY = '#1B3A6B'
const TURQUESA = '#1faec2'

/** Cifras de ancho fijo: en una columna de montos es lo que deja compararlos. */
const numeros = { fontVariantNumeric: 'tabular-nums' } as const

const fmt = (n: number) =>
  Number(n ?? 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const conMoneda = (n: number, moneda?: string) => {
  const m = String(moneda ?? 'GTQ').toUpperCase()
  return `${m === 'GTQ' ? 'Q' : m} ${fmt(n)}`
}

/** Fechas con dayjs: `new Date('YYYY-MM-DD')` en Guatemala retrocede un día. */
const fecha = (v?: string) => (v ? dayjs(String(v).slice(0, 10)).format('DD/MM/YYYY') : '—')

/**
 * Los traslados entre cuentas propias, reconocidos en los estados de cuenta.
 *
 * El problema que resuelve: un traslado es UNA operación que el banco escribe
 * DOS veces, una en cada estado de cuenta. Al subir los dos, Lucía recibía las
 * dos líneas sin saber que eran la misma, y quien conciliaba las dos cuentas
 * terminaba contabilizando el traslado dos veces.
 *
 * Esta pantalla muestra los pares que el servidor reconoció por el número de
 * referencia del banco. No confirma nada sola: propone, y una persona aprueba.
 * Al confirmar, las dos líneas quedan conciliadas y colgando del mismo
 * traslado, con una sola póliza — y el duplicado deja de ser posible.
 *
 * El tipo de cambio va a la vista porque es lo que hay que aprobar: sale de la
 * propia operación —los quetzales que entraron entre los dólares que
 * salieron—, no de Banguat. Por eso la póliza cuadra exacta y no hay
 * diferencial: un traslado entre cuentas propias no gana ni pierde nada.
 */
export default function TrasladosDetectadosPage() {
  const navigate = useNavigate()
  const can = useCan()
  const [traslados, setTraslados] = useState<TrasladoDetectado[]>([])
  const [dudosos,   setDudosos]   = useState<TrasladoDudoso[]>([])
  const [cargando,  setCargando]  = useState(true)
  const [aplicando, setAplicando] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    setCargando(true)
    try {
      const r = await getTrasladosDetectados()
      setTraslados(r?.traslados ?? [])
      setDudosos(r?.dudosos ?? [])
    } catch {
      message.error('No se pudieron leer los traslados')
      setTraslados([]); setDudosos([])
    } finally { setCargando(false) }
  }, [])

  useEffect(() => { cargar() }, [cargar])

  const confirmar = (t: TrasladoDetectado) => {
    Modal.confirm({
      title: 'Confirmar este traslado',
      width: 560,
      content: (
        <div style={{ fontSize: 13 }}>
          <p style={{ marginTop: 8 }}>
            Se van a enlazar las <strong>dos líneas que ya están importadas</strong> —no se
            crean movimientos nuevos— y se emite <strong>una sola póliza</strong>:
          </p>
          <div style={{ background: '#f6f8fa', padding: 10, borderRadius: 6, ...numeros }}>
            <div>Debe &nbsp;<strong>{t.cuentaDestino.nombre}</strong> &nbsp; Q {fmt(t.montoEnQuetzales)}</div>
            <div>Haber <strong>{t.cuentaOrigen.nombre}</strong> &nbsp; Q {fmt(t.montoEnQuetzales)}</div>
          </div>
          {t.tipoDeCambio !== 1 && (
            <p style={{ marginTop: 10, marginBottom: 0 }}>
              Al tipo de cambio <strong>{t.tipoDeCambio.toFixed(6)}</strong>, que sale de esta
              misma operación: {conMoneda(t.salida.amount, t.salida.currency)} ÷{' '}
              {conMoneda(t.entrada.amount, t.entrada.currency)}. No se registra diferencial
              cambiario.
            </p>
          )}
        </div>
      ),
      okText: 'Confirmar traslado',
      cancelText: 'Cancelar',
      okButtonProps: { style: { background: NAVY } },
      onOk: async () => {
        setAplicando(t.salida.id)
        try {
          await confirmarTraslado({ salidaId: t.salida.id, entradaId: t.entrada.id })
          message.success('Traslado registrado — las dos líneas quedaron conciliadas')
          await cargar()
        } catch (e: any) {
          message.error(e?.response?.data?.message ?? 'No se pudo registrar el traslado')
        } finally { setAplicando(null) }
      },
    })
  }

  const columnas = [
    {
      title: 'Fecha', key: 'fecha', width: 110,
      render: (_: unknown, t: TrasladoDetectado) => (
        <div>
          <div style={{ ...numeros, fontSize: 13 }}>{fecha(t.salida.transactionDate)}</div>
          {t.diasDeDiferencia > 0 && (
            <Tooltip title={`La entrada se acreditó ${t.diasDeDiferencia} día(s) después`}>
              <Text type="secondary" style={{ fontSize: 11 }}>+{t.diasDeDiferencia}d</Text>
            </Tooltip>
          )}
        </div>
      ),
    },
    {
      title: 'Referencia', key: 'ref', width: 110,
      render: (_: unknown, t: TrasladoDetectado) => (
        <Tag color={TURQUESA} style={{ ...numeros, fontSize: 12 }}>{t.referencia}</Tag>
      ),
    },
    {
      title: 'Sale de', key: 'origen',
      render: (_: unknown, t: TrasladoDetectado) => (
        <div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{t.cuentaOrigen.nombre}</div>
          <Text style={{ ...numeros, fontSize: 13, color: '#e5484d' }}>
            − {conMoneda(t.salida.amount, t.salida.currency)}
          </Text>
          <div><Text type="secondary" style={{ fontSize: 11 }}>{t.salida.description}</Text></div>
        </div>
      ),
    },
    {
      title: '', key: 'flecha', width: 40, align: 'center' as const,
      render: () => <ArrowRightOutlined style={{ color: '#9ca3af' }} />,
    },
    {
      title: 'Entra en', key: 'destino',
      render: (_: unknown, t: TrasladoDetectado) => (
        <div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{t.cuentaDestino.nombre}</div>
          <Text style={{ ...numeros, fontSize: 13, color: '#2ea172' }}>
            + {conMoneda(t.entrada.amount, t.entrada.currency)}
          </Text>
          <div><Text type="secondary" style={{ fontSize: 11 }}>{t.entrada.description}</Text></div>
        </div>
      ),
    },
    {
      /**
       * La tasa es lo que el usuario aprueba, así que va a la vista y con sus
       * seis decimales: es el número que cuadra contra el estado de cuenta.
       */
      title: 'Tipo de cambio', key: 'tc', width: 150, align: 'right' as const,
      render: (_: unknown, t: TrasladoDetectado) => (
        t.tipoDeCambio === 1
          ? <Text type="secondary">—</Text>
          : (
            <Tooltip title="Sale de esta operación, no de Banguat: por eso la póliza cuadra exacta y no hay diferencial">
              <div>
                <div style={{ ...numeros, fontSize: 13, fontWeight: 600 }}>{t.tipoDeCambio.toFixed(6)}</div>
                <Text type="secondary" style={{ fontSize: 11 }}>de la operación</Text>
              </div>
            </Tooltip>
          )
      ),
    },
    {
      title: 'Póliza', key: 'poliza', width: 130, align: 'right' as const,
      render: (_: unknown, t: TrasladoDetectado) => (
        <Text strong style={{ ...numeros, fontSize: 13 }}>Q {fmt(t.montoEnQuetzales)}</Text>
      ),
    },
    {
      title: '', key: 'accion', width: 130, align: 'right' as const,
      render: (_: unknown, t: TrasladoDetectado) => (
        can('bancos:transferencias:create') ? (
          <Button
            type="primary" size="small" style={{ background: NAVY }}
            loading={aplicando === t.salida.id}
            onClick={() => confirmar(t)}
          >
            Confirmar
          </Button>
        ) : null
      ),
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, gap: 12, flexWrap: 'wrap' }}>
        <Space align="center">
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/bancos')} />
          <SwapOutlined style={{ fontSize: 22, color: TURQUESA }} />
          <div>
            <Title level={4} style={{ margin: 0, color: '#0a0a0a' }}>Traslados entre cuentas</Title>
            <Text type="secondary">
              Operaciones que aparecen en dos estados de cuenta y son una sola
            </Text>
          </div>
        </Space>
        <Button icon={<ReloadOutlined />} loading={cargando} onClick={cargar}>Actualizar</Button>
      </div>

      <Alert
        type="info" showIcon style={{ marginBottom: 16 }}
        message="Qué pasa al confirmar"
        description={
          <>
            Se enlazan las <strong>dos líneas que ya están importadas</strong> y las dos quedan
            conciliadas con <strong>una sola póliza</strong>. No se crean movimientos nuevos, así
            que el traslado no se puede contabilizar dos veces. El tipo de cambio sale de la
            propia operación —no de Banguat—, por eso la póliza cuadra al centavo y no se
            registra diferencial cambiario.
          </>
        }
      />

      <Card
        bordered={false}
        style={{ borderRadius: 10, boxShadow: '0 1px 6px rgba(0,0,0,0.06)', marginBottom: 16 }}
        bodyStyle={{ padding: 0 }}
      >
        <Table
          rowKey={t => t.salida.id}
          columns={columnas}
          dataSource={traslados}
          loading={cargando}
          size="middle"
          pagination={false}
          scroll={{ x: 1100 }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  <div style={{ maxWidth: 520, margin: '0 auto' }}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>
                      No se reconoció ningún traslado
                    </div>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      Se emparejan los movimientos <strong>sin conciliar</strong> de dos cuentas
                      distintas que comparten el número de referencia del banco. Si ya conciliaste
                      alguna de las dos líneas, esa operación ya no aparece aquí.
                    </Text>
                  </div>
                }
              />
            ),
          }}
        />
      </Card>

      {/*
        * Lo que comparte referencia pero NO se puede dar por seguro.
        *
        * En un estado de cuenta real conviven referencias de verdad con las que
        * el banco pone por poner: «Ref. 1» repetida cinco veces en la misma
        * página. Emparejar eso solo sería inventar contabilidad, así que se
        * muestra aparte, con el motivo escrito, y lo decide una persona.
        */}
      {dudosos.length > 0 && (
        <Card
          bordered={false}
          style={{ borderRadius: 10, boxShadow: '0 1px 6px rgba(0,0,0,0.06)' }}
          title={
            <Space>
              <WarningOutlined style={{ color: '#ff7f00' }} />
              <span>Comparten referencia, pero no se pueden emparejar solos</span>
            </Space>
          }
        >
          <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 12 }}>
            Lucía no los empareja porque hay más de una lectura posible. Revisalos y, si alguno
            es un traslado, registralo desde la cuenta que corresponda.
          </Text>

          {dudosos.map(d => (
            <div key={d.referencia} style={{ marginBottom: 14 }}>
              <Space align="center" style={{ marginBottom: 6 }}>
                <Tag style={numeros}>{d.referencia}</Tag>
                <Text type="secondary" style={{ fontSize: 12 }}>{d.motivo}</Text>
              </Space>
              <Table
                rowKey="id"
                size="small"
                pagination={false}
                dataSource={d.movimientos}
                columns={[
                  { title: 'Fecha', dataIndex: 'transactionDate', width: 110,
                    render: (v: string) => <Text style={{ ...numeros, fontSize: 12 }}>{fecha(v)}</Text> },
                  { title: 'Cuenta', dataIndex: 'cuenta', width: 200,
                    render: (v: string) => <Text style={{ fontSize: 12 }}>{v}</Text> },
                  { title: 'Descripción', dataIndex: 'description',
                    render: (v: string) => <Text style={{ fontSize: 12 }}>{v || '—'}</Text> },
                  { title: 'Monto', width: 150, align: 'right' as const,
                    render: (_: unknown, m: any) => (
                      <Text style={{ ...numeros, fontSize: 12, color: m.type === 'credit' ? '#2ea172' : '#e5484d' }}>
                        {m.type === 'credit' ? '+' : '−'} {conMoneda(m.amount, m.currency)}
                      </Text>
                    ) },
                ]}
              />
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}
