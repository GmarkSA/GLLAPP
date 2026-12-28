import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Alert, Button, Card, Empty, Input, InputNumber, Modal, Select, Space, Statistic, Table, Tooltip, Typography, message, Spin } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import ResponsiveTable from '../../components/responsive/ResponsiveTable'
import MobileCard from '../../components/responsive/MobileCard'
import { ArrowLeftOutlined, CheckCircleOutlined, HistoryOutlined, MailOutlined, PrinterOutlined, ReloadOutlined, RobotOutlined, RollbackOutlined, SearchOutlined, SendOutlined, SyncOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import {
  autoMatchReconciliation,
  getBankAccount,
  getTransactions,
  getPendingReconciliation,
  getReconciliationSummary,
  listReconciliationPeriods,
  saveReconciliationPeriod,
  reconcileTransaction,
  unreconcileTransaction,
  sendEmailConciliacion,
  TRANSACTION_STATUS_CONFIG,
  type BankAccount,
  type BankTransaction,
  type ReconciliationSummary,
  type ReconciliationPeriod,
  type TransactionStatus,
} from '../../api/bancos'
import { simboloDeMoneda, moneyFmt, NAVY, pageHeaderStyle, panelStyle } from './bancosShared'
import { colors } from '../../styles/theme'
import { Etiqueta, mensajeDeError } from '../../components/ui'

const { Title, Text } = Typography

type StatusFilter = 'pending' | 'categorized' | 'matched' | 'reconciled' | undefined

export default function ConciliacionPage() {
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const [urlParams] = useSearchParams()
  // Parámetros de sesión pasados al iniciar conciliación desde la cuenta
  const urlMonth  = Number(urlParams.get('month')  || 0) || null
  const urlYear   = Number(urlParams.get('year')   || 0) || null
  const urlSaldo  = Number(urlParams.get('refSaldo') || 0) || null
  const [periodTxs, setPeriodTxs] = useState<BankTransaction[]>([])
  const [account, setAccount] = useState<BankAccount | null>(null)
  const [summary, setSummary] = useState<ReconciliationSummary | null>(null)
  const [rows, setRows] = useState<BankTransaction[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(undefined)
  const [loading, setLoading] = useState(false)
  const [matching, setMatching] = useState(false)
  const [periods, setPeriods] = useState<ReconciliationPeriod[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [savingPeriod, setSavingPeriod] = useState(false)
  const [showCloseModal, setShowCloseModal] = useState(false)
  const [closeMes, setCloseMes]     = useState<number>(dayjs().month() + 1)
  const [closeAnio, setCloseAnio]   = useState<number>(dayjs().year())
  const [closeSaldo, setCloseSaldo] = useState<number | null>(null)
  const [showEmailModal, setShowEmailModal] = useState(false)
  const [emailTo, setEmailTo]     = useState('')
  const [emailCc, setEmailCc]     = useState('')
  const [selectedTxIds, setSelectedTxIds] = useState<React.Key[]>([])
  const [savingReconcile, setSavingReconcile] = useState(false)
  const [sessionSearch, setSessionSearch] = useState('')
  const [emailMes, setEmailMes]   = useState<number>(dayjs().month() + 1)
  const [emailAnio, setEmailAnio] = useState<number>(dayjs().year())
  const [sendingEmail, setSendingEmail] = useState(false)

  useEffect(() => {
    if (!id) return
    getBankAccount(id).then(setAccount).catch(() => navigate('/bancos'))
    listReconciliationPeriods(id).then(setPeriods).catch(() => null)
    // Pre-rellenar valores del modal de cierre si vienen en la URL
    if (urlMonth) setCloseMes(urlMonth)
    if (urlYear)  setCloseAnio(urlYear)
    if (urlSaldo != null) setCloseSaldo(urlSaldo)
    // Persistir sesión en localStorage para que TransaccionesPage detecte sesión activa
    if (urlMonth && urlYear && urlSaldo != null) {
      localStorage.setItem(`conciliacion_${id}`, JSON.stringify({ month: urlMonth, year: urlYear, saldo: urlSaldo }))
    }
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Cargar transacciones del período de sesión para el panel de referencia
  useEffect(() => {
    if (!id || !urlMonth || !urlYear) return
    const fromDate = `${urlYear}-${String(urlMonth).padStart(2, '0')}-01`
    const toDate   = dayjs(fromDate).endOf('month').format('YYYY-MM-DD')
    getTransactions(id, { limit: 2000, fromDate, toDate })
      .then(r => setPeriodTxs(r.data || []))
      .catch(() => null)
  }, [id, urlMonth, urlYear])

  const load = useCallback(async () => {
    if (!id) return
    setLoading(true)
    try {
      const [pending, sum] = await Promise.all([
        getPendingReconciliation(id, {
          page,
          limit: 50,
          search: search || undefined,
          status: statusFilter ?? undefined,
        }),
        getReconciliationSummary(id).catch(() => null),
      ])
      setRows(Array.isArray(pending.data) ? pending.data : [])
      setTotal(pending.total || 0)
      setSummary(sum)
      // Refrescar transacciones del período de sesión para actualizar el panel de referencia
      if (urlMonth && urlYear) {
        const fromDate = `${urlYear}-${String(urlMonth).padStart(2, '0')}-01`
        const toDate   = dayjs(fromDate).endOf('month').format('YYYY-MM-DD')
        getTransactions(id, { limit: 2000, fromDate, toDate })
          .then(r => setPeriodTxs(r.data || []))
          .catch(() => null)
      }
    } catch {
      setRows([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }, [id, page, search, statusFilter])

  useEffect(() => { load() }, [load])

  const totals = useMemo(() => ({
    nonReconciled: (summary?.pending ?? 0) + (summary?.categorized ?? 0) + (summary?.matched ?? 0),
    matched:    summary?.matched ?? 0,
    reconciled: summary?.reconciled ?? 0,
    difference: account?.bankBalance == null ? null : Number(account.bankBalance) - Number(account.currentBalance),
  }), [account, summary])

  const isSessionMode = !!(urlMonth && urlYear && urlSaldo != null)

  // Transacciones del período de sesión visibles en modo conciliacion (excluye anuladas/excluidas)
  const sessionRows = useMemo(() => {
    const base = periodTxs.filter(t => t.status !== 'excluded' && t.status !== 'voided')
    if (!sessionSearch.trim()) return base
    const q = sessionSearch.toLowerCase()
    return base.filter(t =>
      t.description?.toLowerCase().includes(q) ||
      t.reference?.toLowerCase().includes(q) ||
      t.accountName?.toLowerCase().includes(q),
    )
  }, [periodTxs, sessionSearch])

  const handleBatchReconcile = async () => {
    if (!id || !selectedTxIds.length) { message.warning('Selecciona al menos una transaccion'); return }
    setSavingReconcile(true)
    try {
      await Promise.all((selectedTxIds as string[]).map(txId => reconcileTransaction({ transactionId: txId })))
      message.success(`${selectedTxIds.length} transacciones marcadas como conciliadas`)
      setSelectedTxIds([])
      if (urlMonth && urlYear) {
        const fromDate = `${urlYear}-${String(urlMonth).padStart(2, '0')}-01`
        const toDate   = dayjs(fromDate).endOf('month').format('YYYY-MM-DD')
        const r = await getTransactions(id, { limit: 2000, fromDate, toDate })
        setPeriodTxs(r.data || [])
      }
      listReconciliationPeriods(id).then(setPeriods).catch(() => null)
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudieron guardar los cambios'))
    } finally {
      setSavingReconcile(false)
    }
  }

  const sessionColumns: ColumnsType<BankTransaction> = [
    {
      title: 'Estado', dataIndex: 'status', width: 130,
      filters: [
        { text: 'Pendiente',        value: 'pending' },
        { text: 'Con coincidencia', value: 'matched' },
        { text: 'Categorizada',     value: 'categorized' },
        { text: 'Conciliada',       value: 'reconciled' },
      ],
      onFilter: (value, record) => record.status === value,
      render: v => {
        const cfg = TRANSACTION_STATUS_CONFIG[v as TransactionStatus] || TRANSACTION_STATUS_CONFIG.pending
        return <Etiqueta color={cfg.color}>{cfg.label}</Etiqueta>
      },
    },
    { title: 'Fecha', dataIndex: 'transactionDate', width: 100, render: v => dayjs(v).format('DD/MM/YYYY') },
    {
      title: 'Descripcion', dataIndex: 'description', ellipsis: true,
      render: (v, row) => (
        <div>
          <Text strong style={{ color: row.status === 'reconciled' ? colors.muted2 : undefined }}>{v}</Text>
          {row.reference && <div style={{ fontSize: 12, color: colors.muted2 }}>Ref. {row.reference}</div>}
        </div>
      ),
    },
    { title: 'Tipo', dataIndex: 'type', width: 90, render: v => <Etiqueta color={v === 'credit' ? colors.success : colors.danger}>{v === 'credit' ? 'Ingreso' : 'Egreso'}</Etiqueta> },
    {
      title: 'Monto', dataIndex: 'amount', width: 140, align: 'right',
      render: (v, row) => (
        <Text style={{ fontVariantNumeric: 'tabular-nums', color: row.status === 'reconciled' ? colors.muted2 : row.type === 'credit' ? colors.success : colors.danger }}>
          {moneyFmt(Number(v), account?.currency)}
        </Text>
      ),
    },
    {
      title: 'Cuenta contable', dataIndex: 'accountName', width: 200,
      render: (v, row) => row.accountName
        ? <Text style={{ fontSize: 12, color: colors.inkSoft }}>{row.accountName}</Text>
        : <Text type="secondary" style={{ fontSize: 12 }}>Sin categorizar</Text>,
    },
  ]

  const rowSelection = {
    selectedRowKeys: selectedTxIds,
    onChange: (keys: React.Key[]) => setSelectedTxIds(keys),
    getCheckboxProps: (row: BankTransaction) => ({
      disabled: row.status === 'reconciled',
    }),
  }

  const handleFilterClick = (filter: StatusFilter) => {
    setStatusFilter(prev => prev === filter ? undefined : filter)
    setPage(1)
  }

  const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

  const openCloseModal = () => {
    const defaultMonth = account?.lastStatementDate
      ? dayjs(account.lastStatementDate).month() + 1
      : dayjs().month() + 1
    const defaultYear  = account?.lastStatementDate
      ? dayjs(account.lastStatementDate).year()
      : dayjs().year()
    setCloseMes(defaultMonth)
    setCloseAnio(defaultYear)
    setCloseSaldo(null)
    setShowCloseModal(true)
  }

  const handleSavePeriod = async () => {
    if (!id || !account) return
    if (closeSaldo == null) {
      message.warning('Ingresa el saldo al cierre según el estado de cuenta bancario')
      return
    }
    setSavingPeriod(true)
    try {
      // Calcular balances y totales desde las transacciones reales del período
      const fromDate = `${closeAnio}-${String(closeMes).padStart(2, '0')}-01`
      const toDate   = dayjs(fromDate).endOf('month').format('YYYY-MM-DD')
      const txRes    = await getTransactions(id, { limit: 2000, fromDate, toDate })
      const periodTxs = txRes.data || []

      const totalCredito    = periodTxs.filter(t => t.type === 'credit').reduce((s, t) => s + Number(t.amount), 0)
      const totalDebito     = periodTxs.filter(t => t.type === 'debit').reduce((s, t) => s + Number(t.amount), 0)
      const reconciledCount = periodTxs.filter(t => t.status === 'reconciled').length
      const pendingCount    = periodTxs.filter(t => t.status === 'pending').length

      // saldoBanco = lo que el usuario declaró del estado de cuenta; fallback a runningBalance
      const lastTx = [...periodTxs].sort((a, b) => a.transactionDate > b.transactionDate ? -1 : 1)[0]
      const saldoBanco = closeSaldo != null
        ? closeSaldo
        : lastTx?.runningBalance != null
          ? Number(lastTx.runningBalance)
          : Number(account.bankBalance ?? account.currentBalance)

      // diferencia = monto de transacciones no conciliadas del período
      const diferencia = periodTxs
        .filter(t => t.status === 'pending')
        .reduce((s, t) => s + (t.type === 'credit' ? Number(t.amount) : -Number(t.amount)), 0)
      const saldoSistema = saldoBanco - diferencia

      const saved = await saveReconciliationPeriod(id, {
        month: closeMes,
        year:  closeAnio,
        saldoBanco,
        saldoSistema,
        diferencia,
        totalCredito,
        totalDebito,
        totalTransactions: periodTxs.length,
        reconciledCount,
        pendingCount,
      })
      setPeriods(prev => {
        const idx = prev.findIndex(p => p.month === closeMes && p.year === closeAnio)
        if (idx >= 0) { const next = [...prev]; next[idx] = saved; return next }
        return [saved, ...prev]
      })
      message.success(`Período ${meses[closeMes - 1]} ${closeAnio} guardado correctamente`)
      localStorage.removeItem(`conciliacion_${id}`)
      setShowCloseModal(false)
      navigate(`/bancos/${id}`)
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo guardar el período'))
    } finally {
      setSavingPeriod(false)
    }
  }

  // Recalcula los saldos de un período ya guardado usando las transacciones reales del mes
  const recalcularPeriodo = async (month: number, year: number) => {
    if (!id || !account) return
    const fromDate = `${year}-${String(month).padStart(2, '0')}-01`
    const toDate   = dayjs(fromDate).endOf('month').format('YYYY-MM-DD')
    try {
      const txRes     = await getTransactions(id, { limit: 2000, fromDate, toDate })
      const periodTxs = txRes.data || []

      const totalCredito    = periodTxs.filter(t => t.type === 'credit').reduce((s, t) => s + Number(t.amount), 0)
      const totalDebito     = periodTxs.filter(t => t.type === 'debit').reduce((s, t) => s + Number(t.amount), 0)
      const reconciledCount = periodTxs.filter(t => t.status === 'reconciled').length
      const pendingCount    = periodTxs.filter(t => t.status === 'pending').length

      const lastTx = [...periodTxs].sort((a, b) => a.transactionDate > b.transactionDate ? -1 : 1)[0]
      const saldoBanco = lastTx?.runningBalance != null
        ? Number(lastTx.runningBalance)
        : Number(account.bankBalance ?? account.currentBalance)

      const diferencia   = periodTxs
        .filter(t => t.status === 'pending')
        .reduce((s, t) => s + (t.type === 'credit' ? Number(t.amount) : -Number(t.amount)), 0)
      const saldoSistema = saldoBanco - diferencia

      const saved = await saveReconciliationPeriod(id, {
        month, year, saldoBanco, saldoSistema, diferencia,
        totalCredito, totalDebito,
        totalTransactions: periodTxs.length,
        reconciledCount, pendingCount,
      })
      setPeriods(prev => prev.map(p => (p.month === month && p.year === year) ? saved : p))
      message.success(`Saldos de ${meses[month - 1]} ${year} recalculados`)
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo recalcular'))
    }
  }

  const handleSendEmail = async () => {
    if (!id || !emailTo) return
    setSendingEmail(true)
    try {
      const res = await sendEmailConciliacion(id, { to: emailTo, cc: emailCc || undefined, month: emailMes, year: emailAnio })
      if (res.sent) {
        message.success(`Correo enviado a ${emailTo}`)
        setShowEmailModal(false)
      } else {
        message.warning('El servidor de correo no está configurado. Usa la opción de imprimir y enviar manualmente.')
      }
    } catch (e: any) {
      message.error(mensajeDeError(e, 'No se pudo enviar el correo'))
    } finally {
      setSendingEmail(false)
    }
  }

  const handleAutoMatch = async () => {
    if (!id) return
    setMatching(true)
    try {
      const res = await autoMatchReconciliation(id)
      message.success(res.message || `Coincidencias encontradas: ${res.matched}`)
      load()
    } catch (e) {
      message.error(mensajeDeError(e, 'No se pudo ejecutar la conciliación automática'))
    } finally {
      setMatching(false)
    }
  }

  const handleReconcile = (row: BankTransaction) => {
    Modal.confirm({
      title: 'Confirmar conciliacion',
      content: 'La transaccion quedara vinculada como conciliada para esta cuenta.',
      okText: 'Conciliar',
      onOk: async () => {
        await reconcileTransaction({ transactionId: row.id, accountId: row.accountId })
        message.success('Transaccion conciliada')
        load()
      },
    })
  }

  const handleUnreconcile = (row: BankTransaction) => {
    const isReconciled = row.status === 'reconciled'
    Modal.confirm({
      title: isReconciled ? 'Anular conciliacion' : 'Marcar como pendiente',
      content: 'La transaccion volvera a estado Pendiente. Esta accion no anula el cobro o pago vinculado.',
      okText: isReconciled ? 'Anular conciliacion' : 'Marcar pendiente',
      okType: 'danger',
      onOk: async () => {
        try {
          await unreconcileTransaction({ transactionId: row.id })
          message.success('Transaccion marcada como Pendiente')
          setStatusFilter(undefined)
          setPage(1)
        } catch (e: any) {
          message.error(mensajeDeError(e, 'No se pudo actualizar la transacción'))
          throw e
        }
      },
    })
  }

  const cardStyle = (active: boolean) => ({
    ...panelStyle,
    cursor: 'pointer',
    border: active ? `2px solid ${NAVY}` : '1px solid rgba(10,10,10,0.08)',
    transition: 'border 0.15s',
  })

  const columns: ColumnsType<BankTransaction> = [
    { title: 'Fecha', dataIndex: 'transactionDate', width: 110, fixed: 'left', render: v => dayjs(v).format('DD/MM/YYYY') },
    {
      title: 'Movimiento bancario',
      dataIndex: 'description',
      width: 360,
      ellipsis: true,
      render: (v, row) => (
        <div>
          <Text strong>{v}</Text>
          {row.reference && <div style={{ fontSize: 12, color: colors.muted }}>Ref. {row.reference}</div>}
        </div>
      ),
    },
    { title: 'Tipo', dataIndex: 'type', width: 100, render: v => <Etiqueta color={v === 'credit' ? colors.success : colors.danger}>{v === 'credit' ? 'Ingreso' : 'Egreso'}</Etiqueta> },
    { title: 'Monto', dataIndex: 'amount', width: 150, align: 'right', render: (v, row) => <Text style={{ fontVariantNumeric: 'tabular-nums', color: row.type === 'credit' ? colors.success : colors.danger }}>{moneyFmt(Number(v), account?.currency)}</Text> },
    { title: 'Estado', dataIndex: 'status', width: 150, render: v => {
      const cfg = TRANSACTION_STATUS_CONFIG[v as TransactionStatus] || TRANSACTION_STATUS_CONFIG.pending
      return <Etiqueta color={cfg.color}>{cfg.label}</Etiqueta>
    } },
    { title: 'Sugerencia', key: 'match', width: 200, render: (_, row) => row.matchedPaymentId || row.matchedInvoiceId || row.matchedJournalEntryId ? <Etiqueta color={colors.muted}>Coincidencia detectada</Etiqueta> : <Text type="secondary">Sin coincidencia</Text> },
    {
      title: '',
      key: 'actions',
      width: 150,
      fixed: 'right',
      render: (_, row) => {
        if (row.status === 'reconciled') {
          return (
            <Button size="small" danger icon={<RollbackOutlined />} onClick={() => handleUnreconcile(row)}>
              Desconciliar
            </Button>
          )
        }
        if (row.status === 'categorized') {
          return (
            <Button size="small" icon={<RollbackOutlined />} onClick={() => handleUnreconcile(row)}>
              Marcar pendiente
            </Button>
          )
        }
        return (
          <Button size="small" type="primary" icon={<CheckCircleOutlined />} onClick={() => handleReconcile(row)}>
            Conciliar
          </Button>
        )
      },
    },
  ]

  if (!account) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: 280 }}>
        <Spin size="large" />
      </div>
    )
  }

  return (
    <div>
      <div style={pageHeaderStyle}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(`/bancos/${account.id}`)} />
          <div>
            <Title level={4} style={{ margin: 0, color: colors.ink }}>
              {isSessionMode ? `Conciliando ${meses[(urlMonth ?? 1) - 1]} ${urlYear}` : 'Conciliacion bancaria'}
            </Title>
            <Text type="secondary">{account.name} - {account.bankName}</Text>
          </div>
        </div>
        <Space wrap>
          {isSessionMode && (
            <>
              <Button
                size="small"
                onClick={() => setSelectedTxIds([])}
                disabled={!selectedTxIds.length}
              >
                Limpiar seleccion
              </Button>
              <Button
                size="small"
                type="primary"
                icon={<CheckCircleOutlined />}
                loading={savingReconcile}
                disabled={!selectedTxIds.length}
                onClick={handleBatchReconcile}
              >
                Guardar cambios ({selectedTxIds.length})
              </Button>
              <Button
                size="small"
                icon={<SendOutlined />}
                disabled={savingReconcile}
                onClick={() => {
                  setSelectedTxIds([])
                  load()
                }}
              >
                Continuar conciliando
              </Button>
            </>
          )}
          <Button icon={<ReloadOutlined />} loading={loading} onClick={load}>Actualizar</Button>
          {!isSessionMode && (
            <>
              <Button icon={<HistoryOutlined />} onClick={() => setShowHistory(true)}>
                Historial ({periods.length})
              </Button>
              <Button icon={<HistoryOutlined />} onClick={openCloseModal}>
                Guardar cierre
              </Button>
              <Button icon={<PrinterOutlined />} onClick={() => {
                const lastClosed = [...periods]
                  .filter(p => p.status === 'closed' || p.status === 'approved')
                  .sort((a, b) => a.year !== b.year ? b.year - a.year : b.month - a.month)[0]
                const month = lastClosed ? lastClosed.month
                  : account.lastStatementDate ? dayjs(account.lastStatementDate).month() + 1
                  : dayjs().month() + 1
                const year  = lastClosed ? lastClosed.year
                  : account.lastStatementDate ? dayjs(account.lastStatementDate).year()
                  : dayjs().year()
                window.open(`/bancos/${account.id}/conciliacion/imprimir?month=${month}&year=${year}`, '_blank')
              }}>
                Imprimir / PDF
              </Button>
              <Button icon={<MailOutlined />} onClick={() => {
                const defaultMonth = account?.lastStatementDate ? dayjs(account.lastStatementDate).month() + 1 : dayjs().month() + 1
                const defaultYear  = account?.lastStatementDate ? dayjs(account.lastStatementDate).year() : dayjs().year()
                setEmailMes(defaultMonth); setEmailAnio(defaultYear)
                setShowEmailModal(true)
              }}>
                Enviar por correo
              </Button>
            </>
          )}
          <Button type="primary" icon={<RobotOutlined />} loading={matching} onClick={handleAutoMatch}>
            Buscar coincidencias
          </Button>
        </Space>
      </div>

      {!isSessionMode && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 12 }}>
          <Card
            size="small"
            style={cardStyle(statusFilter === undefined)}
            onClick={() => handleFilterClick(undefined)}
          >
            <Statistic
              title={<span>Pendientes{statusFilter === undefined && <Etiqueta color={NAVY} style={{ marginLeft: 6, fontSize: 10 }}>Activo</Etiqueta>}</span>}
              value={totals.nonReconciled}
              valueStyle={{ color: colors.accent, fontSize: 18 }}
            />
          </Card>
          <Card
            size="small"
            style={cardStyle(statusFilter === 'matched')}
            onClick={() => handleFilterClick('matched')}
          >
            <Statistic
              title={<span>Con coincidencia{statusFilter === 'matched' && <Etiqueta color={NAVY} style={{ marginLeft: 6, fontSize: 10 }}>Activo</Etiqueta>}</span>}
              value={totals.matched}
              valueStyle={{ color: colors.muted, fontSize: 18 }}
            />
          </Card>
          <Card
            size="small"
            style={cardStyle(statusFilter === 'reconciled')}
            onClick={() => handleFilterClick('reconciled')}
          >
            <Statistic
              title={<span>Conciliadas{statusFilter === 'reconciled' && <Etiqueta color={NAVY} style={{ marginLeft: 6, fontSize: 10 }}>Activo</Etiqueta>}</span>}
              value={totals.reconciled}
              valueStyle={{ color: colors.success, fontSize: 18 }}
            />
          </Card>
          <Card size="small" style={panelStyle}>
            <Statistic
              title="Diferencia"
              value={totals.difference ?? 0}
              formatter={v => totals.difference == null ? 'Sin saldo banco' : moneyFmt(Number(v), account.currency)}
              valueStyle={{ color: totals.difference != null && Math.abs(totals.difference) > 0.01 ? colors.danger : colors.ink, fontSize: 18 }}
            />
          </Card>
        </div>
      )}

      {urlSaldo != null && urlMonth && urlYear && (() => {
        const reconciledTxs = periodTxs.filter(t => t.status === 'reconciled')
        const pendingTxs    = periodTxs.filter(t => t.status === 'pending')
        const reconciledAmt = reconciledTxs.reduce((s, t) => s + Number(t.amount), 0)
        const pendingAmt    = pendingTxs.reduce((s, t) => s + Number(t.amount), 0)
        const cuadrado      = pendingAmt < 0.01 && periodTxs.length > 0
        const totalTxs      = periodTxs.filter(t => t.status !== 'excluded' && t.status !== 'voided').length
        return (
          <Card size="small" style={{ ...panelStyle, marginBottom: 12, border: `2px solid ${cuadrado ? colors.success : colors.accent}` }}>
            <div style={{ textAlign: 'center', marginBottom: 8 }}>
              <Text type="secondary" style={{ fontSize: 11 }}>
                Conciliacion {meses[urlMonth - 1]} {urlYear}
                {cuadrado && <Etiqueta color={colors.success} style={{ marginLeft: 8 }}>Cuadrado ✓</Etiqueta>}
              </Text>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, textAlign: 'center' }}>
              <div>
                <Text type="secondary" style={{ fontSize: 11 }}>Saldo banco (estado de cuenta)</Text>
                <div style={{ fontSize: 20, fontWeight: 700, color: colors.ink, fontVariantNumeric: 'tabular-nums' }}>{moneyFmt(urlSaldo, account.currency)}</div>
              </div>
              <div>
                <Text type="secondary" style={{ fontSize: 11 }}>Conciliado este mes</Text>
                <div style={{ fontSize: 20, fontWeight: 700, color: colors.success, fontVariantNumeric: 'tabular-nums' }}>{moneyFmt(reconciledAmt, account.currency)}</div>
                <Text type="secondary" style={{ fontSize: 10 }}>{reconciledTxs.length} de {totalTxs} transacciones</Text>
              </div>
              <div>
                <Text type="secondary" style={{ fontSize: 11 }}>Sin conciliar</Text>
                <div style={{ fontSize: 20, fontWeight: 700, color: cuadrado ? colors.success : colors.danger, fontVariantNumeric: 'tabular-nums' }}>
                  {moneyFmt(pendingAmt, account.currency)}
                </div>
                <Text type="secondary" style={{ fontSize: 10 }}>{pendingTxs.length} transacciones pendientes</Text>
              </div>
            </div>
          </Card>
        )
      })()}

      {!isSessionMode && (
        <Card size="small" style={{ ...panelStyle, marginBottom: 12 }}>
          <Space wrap>
            <Input
              allowClear
              size="small"
              prefix={<SearchOutlined />}
              placeholder="Buscar descripcion o referencia"
              value={search}
              onChange={e => setSearch(e.target.value)}
              onPressEnter={() => { setPage(1); load() }}
              style={{ width: 320 }}
            />
            <Button size="small" onClick={() => { setPage(1); load() }}>Filtrar</Button>
            {statusFilter && (
              <Button size="small" onClick={() => { setStatusFilter(undefined); setPage(1) }}>
                Limpiar filtro
              </Button>
            )}
          </Space>
        </Card>
      )}

      {isSessionMode && (
        <Card size="small" style={{ ...panelStyle, marginBottom: 12 }}>
          <Space wrap style={{ justifyContent: 'space-between', width: '100%' }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              {sessionRows.filter(t => t.status === 'reconciled').length} de {sessionRows.length} transacciones conciliadas
              {selectedTxIds.length > 0 && <Etiqueta color={NAVY} style={{ marginLeft: 8 }}>{selectedTxIds.length} seleccionadas</Etiqueta>}
            </Text>
            <Input
              allowClear
              size="small"
              prefix={<SearchOutlined />}
              placeholder="Buscar en este mes"
              value={sessionSearch}
              onChange={e => setSessionSearch(e.target.value)}
              style={{ width: 260 }}
            />
          </Space>
        </Card>
      )}

      <Card size="small" style={panelStyle} styles={{ body: { padding: 0 } }}>
        {isSessionMode ? (
          /**
           * El modo sesión se queda como tabla también en el teléfono: ahí se
           * marcan varios movimientos con la casilla para conciliarlos en
           * lote, y una pila de tarjetas no tiene dónde poner esa casilla.
           * Se corre de lado, que es peor que una tarjeta pero no quita lo
           * que ya funciona.
           */
          <ResponsiveTable<BankTransaction>
            columns={sessionColumns}
            dataSource={sessionRows}
            rowKey="id"
            size="small"
            loading={loading || savingReconcile}
            rowSelection={rowSelection}
            scroll={{ x: 'max-content', y: 'calc(100vh - 452px)' }}
            pagination={sessionRows.length > 100 ? { pageSize: 100, showTotal: t => `${t} movimientos del mes` } : false}
            locale={{ emptyText: <Empty description="Sin movimientos en este mes" /> }}
            rowClassName={row => row.status === 'reconciled' ? 'tx-reconciled-row' : ''}
          />
        ) : (
          <ResponsiveTable<BankTransaction>
            columns={columns}
            dataSource={rows}
            rowKey="id"
            size="small"
            loading={loading}
            scroll={{ x: 'max-content', y: 'calc(100vh - 432px)' }}
            pagination={{ current: page, pageSize: 50, total, showTotal: t => `${t} registros`, onChange: setPage }}
            locale={{ emptyText: <Empty description="Sin movimientos en este estado" /> }}
            mobileEmptyText="Sin movimientos en este estado"
            renderMobileCard={row => {
              const cfgEstado = TRANSACTION_STATUS_CONFIG[row.status as TransactionStatus]
                || TRANSACTION_STATUS_CONFIG.pending
              const esIngreso = row.type === 'credit'
              const tieneCoincidencia = !!(row.matchedPaymentId || row.matchedInvoiceId || row.matchedJournalEntryId)
              return (
                <MobileCard
                  chevron={false}
                  title={row.description}
                  subtitle={
                    <span>
                      {dayjs(row.transactionDate).format('DD/MM/YYYY')}
                      {row.reference ? ` · Ref. ${row.reference}` : ''}
                      <br />
                      {tieneCoincidencia ? 'Coincidencia detectada' : 'Sin coincidencia'}
                    </span>
                  }
                  amount={
                    <span style={{ color: esIngreso ? colors.success : colors.danger }}>
                      {moneyFmt(Number(row.amount), account?.currency)}
                    </span>
                  }
                  status={<Etiqueta color={cfgEstado.color}>{cfgEstado.label}</Etiqueta>}
                  extra={row.status === 'reconciled'
                    ? <Button size="small" danger block icon={<RollbackOutlined />} onClick={() => handleUnreconcile(row)}>Desconciliar</Button>
                    : row.status === 'categorized'
                      ? <Button size="small" block icon={<RollbackOutlined />} onClick={() => handleUnreconcile(row)}>Marcar pendiente</Button>
                      : <Button size="small" type="primary" block icon={<CheckCircleOutlined />} onClick={() => handleReconcile(row)}>Conciliar</Button>}
                />
              )
            }}
          />
        )}
      </Card>

      {/* ── Modal cerrar período ────────────────────────────────────────────── */}
      <Modal
        title={<><HistoryOutlined /> Guardar cierre de conciliación</>}
        open={showCloseModal}
        onCancel={() => setShowCloseModal(false)}
        okText="Guardar cierre"
        okButtonProps={{ loading: savingPeriod }}
        onOk={handleSavePeriod}
        width={440}
      >
        <Alert
          type="info" showIcon
          message="Se guardará el saldo del estado de cuenta para generar el PDF de conciliación. Las transacciones pueden seguir editándose en cualquier momento."
          style={{ marginBottom: 18 }}
        />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <Text style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>Mes</Text>
            <Select size="small" value={closeMes} onChange={setCloseMes} style={{ width: '100%' }}>
              {meses.map((m, i) => <Select.Option key={i + 1} value={i + 1}>{m}</Select.Option>)}
            </Select>
          </div>
          <div>
            <Text style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>Año</Text>
            <Select size="small" value={closeAnio} onChange={setCloseAnio} style={{ width: '100%' }}>
              {Array.from({ length: 5 }, (_, i) => dayjs().year() - i).map(y =>
                <Select.Option key={y} value={y}>{y}</Select.Option>
              )}
            </Select>
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          <Text style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>
            Saldo al cierre según estado de cuenta bancario <Text type="danger">*</Text>
          </Text>
          <InputNumber
            size="small"
            prefix={simboloDeMoneda(account?.currency)}
            style={{ width: '100%' }}
            value={closeSaldo}
            onChange={v => setCloseSaldo(v)}
            precision={2}
            min={0}
            placeholder="Ingresa el saldo que muestra el banco al final del período"
          />
          <Text type="secondary" style={{ fontSize: 11, marginTop: 4, display: 'block' }}>
            Este es el saldo oficial del banco al {dayjs(`${closeAnio}-${String(closeMes).padStart(2,'0')}-01`).endOf('month').format('DD/MM/YYYY')}
          </Text>
        </div>
        <div style={{ marginTop: 12, padding: '8px 12px', background: colors.neutralSoft, borderRadius: 6, border: `1px solid ${colors.borderStrong}` }}>
          <Text type="secondary" style={{ fontSize: 12 }}>Cuenta: </Text>
          <Text strong style={{ fontSize: 12 }}>{account.name}</Text>
          <Text type="secondary" style={{ fontSize: 12, marginLeft: 12 }}>Período: </Text>
          <Text strong style={{ fontSize: 12, color: colors.ink }}>{meses[closeMes - 1]} {closeAnio}</Text>
        </div>
      </Modal>

      {/* ── Modal enviar por correo ─────────────────────────────────────────── */}
      <Modal
        title={<><MailOutlined /> Enviar conciliación por correo</>}
        open={showEmailModal}
        onCancel={() => setShowEmailModal(false)}
        footer={null}
        width={480}
      >
        <div style={{ display: 'grid', gap: 14 }}>
          {/* Selector de período */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <Text style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>Período — Mes</Text>
              <Select size="small" value={emailMes} onChange={setEmailMes} style={{ width: '100%' }}>
                {meses.map((m, i) => <Select.Option key={i + 1} value={i + 1}>{m}</Select.Option>)}
              </Select>
            </div>
            <div>
              <Text style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>Año</Text>
              <Select size="small" value={emailAnio} onChange={setEmailAnio} style={{ width: '100%' }}>
                {Array.from({ length: 5 }, (_, i) => dayjs().year() - i).map(y =>
                  <Select.Option key={y} value={y}>{y}</Select.Option>
                )}
              </Select>
            </div>
          </div>

          {/* Destinatarios */}
          <div>
            <Text style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>Para (requerido)</Text>
            <Input
              size="small"
              placeholder="correo@empresa.com"
              value={emailTo}
              onChange={e => setEmailTo(e.target.value)}
            />
          </div>
          <div>
            <Text style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>Con copia (Cc — opcional)</Text>
            <Input
              size="small"
              placeholder="copia@empresa.com"
              value={emailCc}
              onChange={e => setEmailCc(e.target.value)}
            />
          </div>

          {/* Preview de lo que se enviará */}
          <div style={{ background: colors.neutralSoft, border: `1px solid ${colors.borderStrong}`, borderRadius: 8, padding: '10px 14px', fontSize: 12 }}>
            <div><Text type="secondary">Asunto: </Text><Text>Conciliación Bancaria — {account.name} — {meses[emailMes - 1]} {emailAnio}</Text></div>
            <div style={{ marginTop: 4 }}><Text type="secondary">Contenido: </Text><Text>Resumen de saldos + enlace al PDF</Text></div>
          </div>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button onClick={() => setShowEmailModal(false)}>Cancelar</Button>
            <Button
              type="primary"
              icon={<SendOutlined />}
              disabled={!emailTo}
              loading={sendingEmail}
              onClick={handleSendEmail}
            >
              Enviar correo
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Modal historial de períodos ─────────────────────────────────────── */}
      <Modal
        title={<><HistoryOutlined /> Historial de conciliaciones — {account.name}</>}
        open={showHistory}
        onCancel={() => setShowHistory(false)}
        footer={null}
        width={960}
      >
        {periods.length === 0 ? (
          <Empty description="Sin períodos guardados. Usa 'Cerrar período' para guardar el estado actual." />
        ) : (
          <Table<ReconciliationPeriod>
            size="small"
            rowKey="id"
            dataSource={periods}
            pagination={false}
            scroll={{ y: 420 }}
            columns={[
              {
                title: 'Período',
                key: 'period',
                width: 120,
                render: (_, r) => {
                  const meses = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
                  return <Text strong>{meses[r.month - 1]} {r.year}</Text>
                },
              },
              {
                title: 'Estado',
                dataIndex: 'status',
                width: 100,
                render: v => (
                  <Etiqueta color={v === 'approved' ? colors.success : v === 'closed' ? NAVY : colors.muted}>
                    {v === 'approved' ? 'Aprobado' : v === 'closed' ? 'Cerrado' : 'Borrador'}
                  </Etiqueta>
                ),
              },
              {
                title: 'Saldo banco',
                dataIndex: 'saldoBanco',
                width: 130,
                align: 'right',
                render: v => <Text style={{ fontVariantNumeric: 'tabular-nums' }}>{moneyFmt(Number(v), account.currency)}</Text>,
              },
              {
                title: 'Diferencia',
                dataIndex: 'diferencia',
                width: 110,
                align: 'right',
                render: v => (
                  <Text style={{ fontVariantNumeric: 'tabular-nums', color: Math.abs(Number(v)) < 0.01 ? colors.success : colors.danger }}>
                    {moneyFmt(Number(v), account.currency)}
                  </Text>
                ),
              },
              {
                title: 'Cerrado por',
                dataIndex: 'closedByName',
                ellipsis: true,
                render: (v, r) => v ? (
                  <Tooltip title={r.closedAt ? dayjs(r.closedAt).format('DD/MM/YYYY HH:mm') : ''}>
                    <Text style={{ fontSize: 12 }}>{v}</Text>
                  </Tooltip>
                ) : <Text type="secondary">—</Text>,
              },
              {
                title: 'Acciones',
                key: 'actions',
                width: 120,
                render: (_, r) => (
                  <Space size={4}>
                    <Tooltip title="Recalcular saldos del período">
                      <Button size="small" icon={<SyncOutlined />}
                        onClick={() => recalcularPeriodo(r.month, r.year)} />
                    </Tooltip>
                    <Tooltip title="Reimprimir PDF">
                      <Button size="small" icon={<PrinterOutlined />}
                        onClick={() => window.open(`/bancos/${account.id}/conciliacion/imprimir?month=${r.month}&year=${r.year}`, '_blank')} />
                    </Tooltip>
                  </Space>
                ),
              },
            ]}
          />
        )}
      </Modal>
    </div>
  )
}
