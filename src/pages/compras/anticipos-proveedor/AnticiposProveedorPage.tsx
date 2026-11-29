import { useEffect, useState, useCallback } from 'react'
import {
  Card, Table, Button, Space, Typography, Tag,
  Select, message, Popconfirm, Tooltip, Modal, Descriptions, Divider, Alert, DatePicker,
} from 'antd'
import {
  ReloadOutlined, StopOutlined, BookOutlined, WalletOutlined, BankOutlined,
  CheckCircleOutlined, RollbackOutlined, DeleteOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import type { ColumnsType } from 'antd/es/table'
import {
  getVendorAdvances, voidVendorAdvance, unvoidVendorAdvance, getVendorAdvanceJournals,
  removeVendorAdvance,
  applyVendorAdvanceToBill, getBills, desaplicarAnticipoProveedor,
  createVendorAdvance,
  type VendorAdvance, type PurchaseInvoice,
} from '../../../api/compras'
import { getVendors } from '../../../api/contactos'
import AnticipoDeAperturaModal from '../../../components/SaldoInicial/AnticipoDeAperturaModal'
import { useCan } from '../../../auth/can'
import MontoDual from '../../../components/Moneda/MontoDual'
import { esLocal, fmtMoneda as fmtQ, fmtQ as fmtQuetzales, enQuetzales } from '../../../utils/moneda'
import ResponsiveTable from '../../../components/responsive/ResponsiveTable'
import MobileCard from '../../../components/responsive/MobileCard'

const { Text, Title } = Typography


const STATUS_COLOR: Record<string, string> = {
  open:    'blue',
  partial: '#ff7f00',
  applied: '#2ea172',
  voided:  'red',
}

const STATUS_LABEL: Record<string, string> = {
  open:    'Abierto',
  partial: 'Parcial',
  applied: 'Aplicado',
  voided:  'Anulado',
}

export default function AnticiposProveedorPage() {
  const can = useCan()   // gating de botones por permiso (matriz de roles)
  const [data,    setData]    = useState<VendorAdvance[]>([])
  const [total,   setTotal]   = useState(0)
  const [loading, setLoading] = useState(false)
  const [page,    setPage]    = useState(1)
  const [status,  setStatus]  = useState<string | undefined>()
  const [voiding,   setVoiding]   = useState<string | null>(null)
  const [unvoiding, setUnvoiding] = useState(false)
  const [eliminando, setEliminando] = useState<string | null>(null)
  const [detail,   setDetail]   = useState<VendorAdvance | null>(null)
  /** Las pólizas del anticipo: creación, aplicaciones y reversos. */
  const [polizas,  setPolizas]  = useState<any[]>([])
  const [jeLoading, setJeLoading] = useState(false)

  /** Registrar un anticipo que ya existía antes de Lucía. */
  const [aperturaAbierta, setAperturaAbierta] = useState(false)
  const [proveedores, setProveedores] = useState<Array<{ id: string; name: string; currency?: string }>>([])

  useEffect(() => {
    if (!aperturaAbierta || proveedores.length) return
    getVendors({ limit: 500 })
      .then((r: any) => setProveedores(
        (Array.isArray(r) ? r : r?.data ?? []).map((v: any) => ({
          id: v.id, name: v.name, currency: v.currency,
        }))))
      .catch(() => setProveedores([]))
  }, [aperturaAbierta, proveedores.length])

  // Modal: aplicar a factura de compra
  const [applying,     setApplying]     = useState<VendorAdvance | null>(null)
  const [openBills,    setOpenBills]    = useState<PurchaseInvoice[]>([])
  const [loadingBills, setLoadingBills] = useState(false)
  const [selectedBill, setSelectedBill] = useState<string | undefined>()
  const [applyLoading,  setApplyLoading]  = useState(false)
  const [applyDate,     setApplyDate]     = useState<string>(dayjs().format('YYYY-MM-DD'))
  const [desaplicando,  setDesaplicando]  = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await getVendorAdvances({ page, limit: 50, status })
      setData(res.data)
      setTotal(res.total)
    } catch {
      setData([])
    } finally {
      setLoading(false)
    }
  }, [page, status])

  useEffect(() => { load() }, [load])

  const handleVoid = async (id: string) => {
    setVoiding(id)
    try {
      await voidVendorAdvance(id)
      message.success('Anticipo anulado correctamente')
      load()
    } catch (e: any) {
      const d = e?.response?.data
      message.error(d?.error?.message || d?.message || 'Error al anular')
    } finally {
      setVoiding(null)
    }
  }

  /**
   * Borrar un anticipo anulado, con sus pólizas.
   *
   * El mensaje dice lo que de verdad pasó —cuántas pólizas se fueron y
   * cuántos movimientos de banco quedaron libres— porque es lo que el
   * contador necesita saber para ir a buscarlos.
   */
  const handleRemove = async (id: string, advanceNumber: string) => {
    setEliminando(id)
    try {
      const r: any = await removeVendorAdvance(id)
      const piezas = [
        r?.polizas ? `${r.polizas} póliza(s) eliminada(s)` : null,
        r?.movimientosLiberados ? `${r.movimientosLiberados} movimiento(s) de banco de vuelta a pendiente` : null,
      ].filter(Boolean)
      message.success(
        `${advanceNumber} eliminado${piezas.length ? ` — ${piezas.join(' y ')}` : ''}`)
      load()
    } catch (e: any) {
      const d = e?.response?.data
      message.error(d?.error?.message || d?.message || 'No se pudo eliminar el anticipo')
    } finally {
      setEliminando(null)
    }
  }

  const handleUnvoid = async (id: string) => {
    setUnvoiding(true)
    try {
      await unvoidVendorAdvance(id)
      message.success('Anticipo restaurado a Abierto — póliza de reverso eliminada')
      setDetail(null)
      setPolizas([])
      load()
    } catch (e: any) {
      const d = e?.response?.data
      message.error(d?.error?.message || d?.message || 'Error al revertir')
    } finally {
      setUnvoiding(false)
    }
  }

  const handleDesaplicar = async (id: string, advanceNumber: string) => {
    setDesaplicando(id)
    try {
      await desaplicarAnticipoProveedor(id)
      message.success(`Anticipo ${advanceNumber} desaplicado — pólizas y saldos revertidos`)
      load()
    } catch (e: any) {
      const d = e?.response?.data
      message.error(d?.error?.message || d?.message || 'Error al desaplicar el anticipo')
    } finally { setDesaplicando(null) }
  }

  const openApply = async (adv: VendorAdvance) => {
    setApplying(adv)
    setSelectedBill(undefined)
    setApplyDate(dayjs().format('YYYY-MM-DD'))
    setLoadingBills(true)
    try {
      const res = await getBills({ vendorId: adv.vendorId, status: 'open,partial,overdue', limit: 100 })
      const list: PurchaseInvoice[] = Array.isArray(res) ? res : (res?.data ?? [])
      setOpenBills(list.filter(b => Number(b.balance ?? 0) > 0.01))
    } catch { setOpenBills([]) }
    finally { setLoadingBills(false) }
  }

  /** Abre la ficha del anticipo con todas sus pólizas. */
  const verPolizas = (r: VendorAdvance) => {
    setDetail(r)
    setPolizas([])
    setJeLoading(true)
    getVendorAdvanceJournals(r.id)
      .then(setPolizas)
      .catch(() => setPolizas([]))
      .finally(() => setJeLoading(false))
  }

  const handleApply = async () => {
    if (!applying || !selectedBill) return
    setApplyLoading(true)
    try {
      /**
       * El monto que la pantalla PROMETE arriba: lo que alcance el anticipo.
       *
       * Antes se mandaba la orden sin monto y el servidor tomaba el saldo
       * completo de la factura, así que un anticipo de Q1,125 contra una
       * factura de Q1,662.72 se rechazaba —«supera el saldo del anticipo»—
       * aunque el cuadro verde ofreciera aplicar los Q1,125.
       */
      const bill = openBills.find(b => b.id === selectedBill)
      const aAplicar = Math.min(
        Number(applying.balance ?? 0),
        Number(bill?.balance ?? 0),
      )
      await applyVendorAdvanceToBill(applying.id, selectedBill, aAplicar, applyDate)
      message.success(`Anticipo ${applying.advanceNumber} aplicado a ${bill?.invoiceNumber ?? 'factura'}`)
      setApplying(null)
      load()
    } catch (e: any) {
      const d = e?.response?.data
      message.error(d?.error?.message || d?.message || 'Error al aplicar el anticipo')
    } finally { setApplyLoading(false) }
  }

  const columns: ColumnsType<VendorAdvance> = [
    {
      title: 'Número', dataIndex: 'advanceNumber', width: 160,
      render: (v) => <Text strong style={{ fontVariantNumeric: 'tabular-nums', color: '#1faec2' }}>{v}</Text>,
    },
    {
      title: 'Proveedor', dataIndex: 'vendorName', ellipsis: true,
      render: (v) => <Text>{v ?? <Text type="secondary">Sin proveedor</Text>}</Text>,
    },
    {
      title: 'Fecha', dataIndex: 'advanceDate', width: 115,
      render: (v) => dayjs(v).format('DD/MM/YYYY'),
    },
    {
      title: 'Monto', dataIndex: 'amount', width: 140, align: 'right',
      render: (v, r) => <MontoDual monto={v} currency={r.currency} exchangeRate={r.exchangeRate} />,
    },
    {
      title: 'Saldo', dataIndex: 'balance', width: 140, align: 'right',
      render: (v, r) => (
        <MontoDual monto={v} currency={r.currency} exchangeRate={r.exchangeRate}
                   fuerte color={Number(v) > 0 ? '#ff7f00' : '#2ea172'} />
      ),
    },
    {
      title: 'Estado', dataIndex: 'status', width: 110,
      render: (v) => <Tag color={STATUS_COLOR[v] ?? 'default'}>{STATUS_LABEL[v] ?? v}</Tag>,
    },
    {
      key: 'actions', width: 120, align: 'center',
      render: (_, r) => (
        <Space size={4}>
          <Tooltip title="Ver póliza">
            <Button size="small" icon={<BookOutlined />} onClick={() => verPolizas(r)} />
          </Tooltip>
          {r.status !== 'voided' && r.status !== 'applied' && can('compras:facturas:update') && (
            <Tooltip title="Aplicar a factura de compra">
              <Button
                size="small"
                icon={<CheckCircleOutlined />}
                style={{ color: '#1faec2', borderColor: '#1faec2' }}
                onClick={() => openApply(r)}
              />
            </Tooltip>
          )}
          {(r.status === 'partial' || r.status === 'applied') && can('compras:facturas:update') && (
            <Popconfirm
              title={`¿Desaplicar anticipo ${r.advanceNumber}?`}
              description="Se revertirán todas las aplicaciones a facturas y sus pólizas."
              okText="Desaplicar"
              cancelText="Cancelar"
              okButtonProps={{ style: { background: '#d97706' } }}
              onConfirm={() => handleDesaplicar(r.id, r.advanceNumber)}
            >
              <Tooltip title="Desaplicar (revertir aplicaciones)">
                <Button size="small" icon={<RollbackOutlined />}
                  loading={desaplicando === r.id}
                  style={{ color: '#d97706', borderColor: '#d97706' }}
                />
              </Tooltip>
            </Popconfirm>
          )}
          {r.status !== 'voided' && r.status !== 'applied' && can('compras:facturas:update') && (
            <Popconfirm
              title="¿Anular anticipo?"
              description="Se creará un asiento de reverso contable."
              okText="Anular"
              cancelText="Cancelar"
              okButtonProps={{ danger: true }}
              onConfirm={() => handleVoid(r.id)}
            >
              <Tooltip title="Anular">
                <Button size="small" danger icon={<StopOutlined />} loading={voiding === r.id} />
              </Tooltip>
            </Popconfirm>
          )}
          {/*
            * Borrar de verdad, y solo lo ANULADO.
            *
            * Un anticipo anulado se queda tachado en la lista, que está bien
            * cuando la anulación salió limpia. Pero al que nunca debió existir
            * —el creado por equivocación, o el que quedó a medias porque su
            * reverso falló— no había forma de quitarlo sin entrar a la base de
            * datos. Se lleva sus pólizas y suelta sus movimientos de banco.
            */}
          {r.status === 'voided' && can('compras:facturas:delete') && (
            <Popconfirm
              title="¿Eliminar este anticipo?"
              description={
                <div style={{ maxWidth: 320, fontSize: 12 }}>
                  Desaparece junto con <strong>sus pólizas contables</strong>, y los movimientos
                  de banco que colgaban de él vuelven a quedar pendientes.
                  <div style={{ marginTop: 6 }}><strong>Esto no se puede deshacer.</strong></div>
                </div>
              }
              okText="Eliminar"
              cancelText="Cancelar"
              okButtonProps={{ danger: true }}
              onConfirm={() => handleRemove(r.id, r.advanceNumber)}
            >
              <Tooltip title="Eliminar definitivamente">
                <Button size="small" danger icon={<DeleteOutlined />} loading={eliminando === r.id} />
              </Tooltip>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <WalletOutlined style={{ fontSize: 22, color: '#1faec2' }} />
          <div>
            <Title level={4} style={{ margin: 0, color: '#0a0a0a' }}>Anticipos a Proveedores</Title>
            <Text type="secondary">Prepagos y anticipos registrados a proveedores</Text>
          </div>
        </div>
        <Space>
          {/*
            * Los anticipos nacen de un movimiento de banco —este desde Pagos
            * Realizados—, así que no había dónde cargar uno que ya existía
            * antes de Lucía: pedir un banco obligaba a inventar un movimiento
            * que nunca ocurrió.
            */}
          <Button onClick={() => setAperturaAbierta(true)}>
            Anticipo de saldo inicial
          </Button>
          <Button icon={<ReloadOutlined />} onClick={() => load()} loading={loading}>
              Actualizar
          </Button>
        </Space>
      </div>

      <Card
        bordered={false}
        style={{ borderRadius: 10, marginBottom: 12, boxShadow: '0 1px 6px rgba(0,0,0,0.06)' }}
        bodyStyle={{ padding: '12px 16px' }}
      >
        <Select
          placeholder="Estado"
          allowClear
          value={status}
          onChange={v => { setStatus(v); setPage(1) }}
          style={{ width: 150 }}
          options={[
            { value: 'open',    label: 'Abierto' },
            { value: 'partial', label: 'Parcial' },
            { value: 'applied', label: 'Aplicado' },
            { value: 'voided',  label: 'Anulado' },
          ]}
        />
      </Card>

      <Card
        bordered={false}
        style={{ borderRadius: 10, boxShadow: '0 1px 6px rgba(0,0,0,0.06)' }}
        bodyStyle={{ padding: 0 }}
      >
        <ResponsiveTable
          columns={columns}
          dataSource={data}
          rowKey="id"
          loading={loading}
          size="middle"
          scroll={{ x: 900, y: 'calc(100vh - 330px)' }}
          rowClassName={(r) => r.status === 'voided' ? 'row-void' : ''}
          mobileEmptyText="Sin anticipos registrados"
          renderMobileCard={(r: any) => (
            <MobileCard
              title={r.vendorName}
              subtitle={
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {r.advanceNumber}{r.advanceDate ? ` · ${dayjs(r.advanceDate).format('DD/MM/YYYY')}` : ''}
                </span>
              }
              amount={fmtQ(r.amount, r.currency)}
              amountSub={[
                esLocal(r.currency) ? null : fmtQuetzales(enQuetzales(r.amount, r)),
                `Saldo ${fmtQ(r.balance, r.currency)}`,
              ].filter(Boolean).join(' · ')}
              status={<Tag color={STATUS_COLOR[r.status] ?? 'default'}>{STATUS_LABEL[r.status] ?? r.status}</Tag>}
              onClick={() => verPolizas(r)}
            />
          )}
          pagination={{
            total,
            current: page,
            pageSize: 50,
            onChange: setPage,
            showTotal: t => `${t} anticipos`,
            showSizeChanger: false,
          }}
          locale={{ emptyText: 'Sin anticipos registrados' }}
        />
      </Card>

      <Modal
        open={!!detail}
        onCancel={() => { setDetail(null); setPolizas([]) }}
        footer={null}
        title={`Anticipo ${detail?.advanceNumber}`}
        width={620}
      >
        {detail && (
          <>
            <Descriptions column={2} size="small" bordered style={{ marginTop: 8 }}>
              <Descriptions.Item label="Proveedor" span={2}>{detail.vendorName ?? '—'}</Descriptions.Item>
              <Descriptions.Item label="Fecha">{dayjs(detail.advanceDate).format('DD/MM/YYYY')}</Descriptions.Item>
              <Descriptions.Item label="Estado">
                <Tag color={STATUS_COLOR[detail.status]}>{STATUS_LABEL[detail.status]}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Monto">{fmtQ(detail.amount, detail.currency)}</Descriptions.Item>
              <Descriptions.Item label="Saldo">{fmtQ(detail.balance, detail.currency)}</Descriptions.Item>
              {!esLocal(detail.currency) && (
                <>
                  <Descriptions.Item label="Tipo de cambio">
                    {Number(detail.exchangeRate ?? 1).toFixed(6)}
                  </Descriptions.Item>
                  <Descriptions.Item label="Saldo en quetzales">
                    {fmtQuetzales(enQuetzales(detail.balance, detail))}
                  </Descriptions.Item>
                </>
              )}
              {detail.advanceAccountCode && (
                <Descriptions.Item label="Cuenta anticipo" span={2}>
                  <Text code style={{ fontSize: 11 }}>{detail.advanceAccountCode}</Text>
                  <span style={{ marginLeft: 6 }}>{detail.advanceAccountName}</span>
                </Descriptions.Item>
              )}
              {detail.reference && (
                <Descriptions.Item label="Ref. bancaria" span={2}>
                  <BankOutlined style={{ marginRight: 6, color: '#1faec2' }} />
                  <Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>{detail.reference}</Text>
                </Descriptions.Item>
              )}
            </Descriptions>

            {detail.status === 'voided' && can('compras:facturas:update') && (
              <Popconfirm
                title="¿Revertir anulación?"
                description="Se eliminará la póliza de reverso y el anticipo quedará Abierto nuevamente."
                okText="Revertir"
                cancelText="Cancelar"
                onConfirm={() => handleUnvoid(detail.id)}
              >
                <Button
                  block danger loading={unvoiding}
                  style={{ marginTop: 12 }}
                  icon={<StopOutlined />}
                >
                  Revertir anulación — restaurar a Abierto
                </Button>
              </Popconfirm>
            )}

            <Divider style={{ margin: '14px 0 10px' }} />
            <Text strong style={{ fontSize: 13 }}>
              {polizas.length > 1 ? 'Pólizas contables' : 'Póliza contable'}
            </Text>
            {jeLoading && polizas.length === 0 && (
              <div style={{ padding: 16, textAlign: 'center' }}><Text type="secondary">Cargando…</Text></div>
            )}
            {!jeLoading && polizas.length === 0 && (
              <div style={{ padding: 16 }}><Text type="secondary">Sin póliza contable</Text></div>
            )}
            {polizas.map(poliza => (
            <div key={poliza.id} style={{ marginTop: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <Text strong style={{ fontSize: 12, color: '#1B3A6B' }}>{poliza.titulo}</Text>
              <Text type="secondary" style={{ fontSize: 11 }}>
                {poliza.entryNumber} · {String(poliza.entryDate ?? '').slice(0, 10)}
              </Text>
            </div>
            <Table
              size="small"
              dataSource={poliza.lines}
              rowKey={(_, i) => `${poliza.id}-${i}`}
              pagination={false}
              style={{ marginTop: 8 }}
              locale={{ emptyText: 'Sin póliza contable' }}
              columns={[
                {
                  title: 'Cuenta', key: 'cuenta',
                  render: (_: any, row: any) => (
                    <div>
                      <Text code style={{ fontSize: 11 }}>{row.accountCode}</Text>
                      <span style={{ marginLeft: 6, fontSize: 12 }}>{row.accountName}</span>
                      {row.description && <div style={{ fontSize: 11, color: '#9aa1ab', marginTop: 1 }}>{row.description}</div>}
                    </div>
                  ),
                },
                {
                  title: 'Débito', dataIndex: 'debit', align: 'right' as const, width: 120,
                  render: (v: number) => v > 0
                    ? <Text style={{ color: '#e5484d', fontVariantNumeric: 'tabular-nums' }}>Q {Number(v).toLocaleString('es-GT', { minimumFractionDigits: 2 })}</Text>
                    : <Text type="secondary">—</Text>,
                },
                {
                  title: 'Crédito', dataIndex: 'credit', align: 'right' as const, width: 120,
                  render: (v: number) => v > 0
                    ? <Text style={{ color: '#2ea172', fontVariantNumeric: 'tabular-nums' }}>Q {Number(v).toLocaleString('es-GT', { minimumFractionDigits: 2 })}</Text>
                    : <Text type="secondary">—</Text>,
                },
              ]}
              summary={(rows) => {
                const totalD = rows.reduce((s, r) => s + Number(r.debit  ?? 0), 0)
                const totalC = rows.reduce((s, r) => s + Number(r.credit ?? 0), 0)
                return (
                  <Table.Summary.Row>
                    <Table.Summary.Cell index={0} />
                    <Table.Summary.Cell index={1} align="right">
                      <Text strong style={{ color: '#e5484d' }}>Q {totalD.toLocaleString('es-GT', { minimumFractionDigits: 2 })}</Text>
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={2} align="right">
                      <Text strong style={{ color: '#2ea172' }}>Q {totalC.toLocaleString('es-GT', { minimumFractionDigits: 2 })}</Text>
                    </Table.Summary.Cell>
                  </Table.Summary.Row>
                )
              }}
            />
            </div>
            ))}
          </>
        )}
      </Modal>

      <AnticipoDeAperturaModal
        open={aperturaAbierta}
        onClose={() => setAperturaAbierta(false)}
        lado="proveedor"
        contactos={proveedores}
        onGuardar={dto => createVendorAdvance({
          vendorId:     dto.contactoId,
          amount:       dto.monto,
          date:         dto.fecha,
          currency:     dto.moneda,
          exchangeRate: dto.tipoCambio,
          reference:    dto.referencia,
          notes:        dto.notas,
          esSaldoInicial: true,
        })}
        onGuardado={() => load()}
      />

      {/* ── Modal: Aplicar anticipo a factura de compra ─────────────── */}
      <Modal
        title={applying ? `Aplicar ${applying.advanceNumber} — Saldo: ${fmtQ(applying.balance, applying.currency)}` : 'Aplicar anticipo'}
        open={!!applying}
        onCancel={() => setApplying(null)}
        onOk={handleApply}
        okText="Aplicar anticipo"
        confirmLoading={applyLoading}
        okButtonProps={{ disabled: !selectedBill, style: { background: '#1faec2' } }}
        width={520}
      >
        <div style={{ marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, color: '#6b7280', whiteSpace: 'nowrap' }}>Fecha contable</span>
          <DatePicker size="small" format="DD/MM/YYYY" style={{ flex: 1 }}
            value={dayjs(applyDate)}
            onChange={d => setApplyDate(d ? d.format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD'))}
          />
        </div>
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 6 }}>
            Selecciona la factura de compra a la que se aplicará el anticipo
          </div>
          {loadingBills ? (
            <Select disabled placeholder="Cargando facturas..." style={{ width: '100%' }} />
          ) : openBills.length === 0 ? (
            <Alert type="warning" message="Este proveedor no tiene facturas con saldo pendiente." />
          ) : (
            <Select
              placeholder="Seleccionar factura..."
              style={{ width: '100%' }}
              value={selectedBill}
              onChange={v => setSelectedBill(v)}
              optionFilterProp="label"
              showSearch
              options={openBills.map(b => ({
                label: `${b.invoiceNumber} — ${fmtQ(Number(b.balance ?? 0), b.currency)} pendiente`,
                value: b.id,
              }))}
            />
          )}
        </div>
        {applying && selectedBill && (() => {
          const bill = openBills.find(b => b.id === selectedBill)
          if (!bill) return null
          const billBalance = Number(bill.balance ?? 0)
          const applyAmt = Math.min(applying.balance, billBalance)
          return (
            <Alert type="success" showIcon
              message={`Se aplicarán ${fmtQ(applyAmt, applying.currency)} al saldo de ${bill.invoiceNumber}`}
              description={`Saldo restante del anticipo: ${fmtQ(Math.max(0, applying.balance - applyAmt), applying.currency)}`}
            />
          )
        })()}
      </Modal>

      <style>{`
        .row-void td { opacity: 0.45; text-decoration: line-through; }
      `}</style>
    </div>
  )
}
