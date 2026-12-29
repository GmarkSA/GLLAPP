import { useNavigate, Outlet, useLocation } from 'react-router-dom'
import { Typography } from 'antd'
import { useEffect, useState } from 'react'
import {
  BarChartOutlined, LineChartOutlined, FundOutlined,
  AuditOutlined, RiseOutlined, AccountBookOutlined,
  FileTextOutlined, BookOutlined, ShopOutlined,
  PieChartOutlined, DashboardOutlined, TeamOutlined,
  WalletOutlined, BankOutlined, FileProtectOutlined, DollarOutlined,
  ApartmentOutlined,
} from '@ant-design/icons'
import { getEmpresaInfo } from '../../api/reportes'
import { companiesApi } from '../../api/companies'
import { useCompanyStore } from '../../store/companyStore'
import { useAuthStore } from '../../store/authStore'
import { colors } from '../../styles/theme'

const { Title, Text } = Typography

interface ReportCard {
  key:   string
  icon:  React.ReactNode
  title: string
  desc:  string
  path:  string
  color: string
}

interface ReportGroup {
  id:      string
  label:   string
  reports: ReportCard[]
}

const GROUPS: ReportGroup[] = [
  {
    id: 'financieros',
    label: 'Financieros',
    reports: [
      { key: 'balance-general',    icon: <AuditOutlined />,       title: 'Balance General',        desc: 'Activos, pasivos y patrimonio al cierre del período.',          path: '/reportes/balance-general',    color: colors.action },
      { key: 'estado-resultados',  icon: <LineChartOutlined />,   title: 'Estado de Resultados',   desc: 'Ingresos, costos, gastos y utilidad neta del período.',          path: '/reportes/estado-resultados',  color: colors.success },
      { key: 'flujo-efectivo',     icon: <FundOutlined />,        title: 'Flujo de Caja',          desc: 'Entradas y salidas de efectivo: operación, inversión y fin.',    path: '/reportes/flujo-efectivo',     color: colors.action },
      { key: 'tipos-cambio',       icon: <DollarOutlined />,      title: 'Tipos de cambio',        desc: 'Historial USD/GTQ oficial Banguat, variación diaria y exportación.', path: '/reportes/tipos-cambio',       color: colors.ink },
      { key: 'tasas-rendimiento',  icon: <RiseOutlined />,        title: 'Tasas de Rendimiento',   desc: 'Ratios de liquidez, endeudamiento y rentabilidad ROA/ROE.',      path: '/reportes/tasas-rendimiento',  color: colors.accent },
      { key: 'movimiento-capital', icon: <BarChartOutlined />,    title: 'Movimiento de Capital',  desc: 'Cambios en patrimonio, utilidades retenidas y distribuciones.',  path: '/reportes/movimiento-capital', color: colors.danger },
    ],
  },
  {
    id: 'libros-sat',
    label: 'Libros SAT',
    reports: [
      { key: 'balanza',       icon: <AccountBookOutlined />, title: 'Balanza de Comprobación', desc: 'Débitos y créditos por cuenta. Base para estados financieros.',       path: '/reportes/balanza',       color: colors.action },
      { key: 'libro-diario',  icon: <FileTextOutlined />,   title: 'Libro Diario',            desc: 'Pólizas contables en orden cronológico. Requerido por SAT.',          path: '/reportes/libro-diario',  color: colors.action },
      { key: 'libro-mayor',   icon: <BookOutlined />,       title: 'Libro Mayor',             desc: 'Saldo y movimientos por cuenta contable del catálogo.',                path: '/reportes/libro-mayor',   color: colors.success },
      { key: 'libro-compras', icon: <ShopOutlined />,       title: 'Libro de Compras',        desc: 'Facturas de proveedor con IVA y totales del período. Obligatorio.',    path: '/reportes/libro-compras', color: colors.accent },
      { key: 'libro-ventas',  icon: <LineChartOutlined />,  title: 'Libro de Ventas',         desc: 'Facturas emitidas con IVA y totales del período. Obligatorio.',        path: '/reportes/libro-ventas',  color: colors.danger },
    ],
  },
  {
    id: 'cartera',
    label: 'Cartera',
    reports: [
      { key: 'ap-aging',          icon: <WalletOutlined />,  title: 'AP Aging — CxP',      desc: 'Cuentas por pagar clasificadas por antigüedad de saldo.',             path: '/reportes/ap-aging',          color: colors.accent },
      { key: 'ar-aging',          icon: <BankOutlined />,    title: 'AR Aging — CxC',      desc: 'Cuentas por cobrar clasificadas por antigüedad de saldo.',             path: '/reportes/ar-aging',          color: colors.action },
      { key: 'proyectado-pagos',  icon: <TeamOutlined />,    title: 'Proyectado de Pagos', desc: 'Flujo proyectado de pagos y cobros por vencer.',                       path: '/reportes/proyectado-pagos',  color: colors.success },
    ],
  },
  {
    id: 'analiticos',
    label: 'Analíticos',
    reports: [
      { key: 'activos-fijos',      icon: <DashboardOutlined />, title: 'Activos Fijos',              desc: 'Depreciación acumulada, valor en libros y vida útil restante.',        path: '/reportes/activos-fijos',      color: colors.muted },
      { key: 'centros-beneficio',  icon: <PieChartOutlined />,  title: 'Rentabilidad por División',  desc: 'P&L por línea de negocio con análisis de concentración y tendencia.',   path: '/reportes/centros-beneficio',  color: colors.action },
      { key: 'centros-costo',      icon: <DashboardOutlined />, title: 'Ejecución C. Costo',         desc: 'Gasto real vs presupuesto por centro de costo y proyección al cierre.',  path: '/reportes/centros-costo',      color: colors.accent },
    ],
  },
  {
    id: 'impuestos',
    label: 'Impuestos',
    reports: [
      { key: 'declaracion-iva', icon: <FileProtectOutlined />, title: 'Declaración IVA', desc: 'Cierre mensual: débito fiscal, crédito fiscal y póliza de regularización SAT-2237.', path: '/reportes/declaracion-iva', color: colors.ink },
      { key: 'declaracion-isr', icon: <FileProtectOutlined />, title: 'ISR Opcional Mensual', desc: 'Declaración mensual ISR Opcional Simplificado (SAT-1311). 5%/7% sobre renta imponible.', path: '/reportes/declaracion-isr', color: colors.ink },
      { key: 'declaracion-iso', icon: <FileProtectOutlined />, title: 'ISO Trimestral', desc: 'Impuesto de Solidaridad (SAT-1608). 1% sobre la mayor entre activo neto e ingresos brutos.', path: '/reportes/declaracion-iso', color: colors.ink },
    ],
  },
  {
    id: 'inventario',
    label: 'Inventario',
    reports: [
      { key: 'inventario', icon: <PieChartOutlined />, title: 'Inventario', desc: 'Ventas por cliente, artículo, día y mes · Kardex con compras, ventas y ajustes · Valorización al costo promedio.', path: '/reportes/inventario', color: colors.success },
    ],
  },
  {
    id: 'cierre',
    label: 'Cierre Contable',
    reports: [
      { key: 'estados-financieros', icon: <AuditOutlined />, title: 'Estados Financieros', desc: 'Balance General y Estado de Resultados con drill-down a la integración de cada cuenta.', path: '/reportes/estados-financieros', color: colors.ink },
      { key: 'consolidacion', icon: <ApartmentOutlined />, title: 'Consolidación', desc: 'Balance General, Estado de Resultados y planificación fiscal multi-empresa con recomendaciones ISR.', path: '/reportes/consolidacion', color: colors.action },
    ],
  },
]

function ReportCard({ report, onClick }: { report: ReportCard; onClick: () => void }) {
  return (
    <div
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '10px 14px',
        borderRadius: 8,
        border: '1px solid rgba(10,10,10,0.07)',
        background: colors.surface,
        cursor: 'pointer',
        transition: 'all 0.15s',
        minWidth: 0,
      }}
      onMouseEnter={e => {
        const el = e.currentTarget as HTMLDivElement
        el.style.borderColor = report.color
        el.style.boxShadow = `0 2px 8px rgba(0,0,0,0.08)`
        el.style.background = colors.neutralSoft
      }}
      onMouseLeave={e => {
        const el = e.currentTarget as HTMLDivElement
        el.style.borderColor = 'rgba(10,10,10,0.07)'
        el.style.boxShadow = 'none'
        el.style.background = colors.surface
      }}
    >
      <div style={{
        width: 34, height: 34, borderRadius: 8, flexShrink: 0,
        background: `${report.color}18`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 16, color: report.color,
      }}>
        {report.icon}
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 13, color: colors.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {report.title}
        </div>
        <div style={{ fontSize: 11, color: colors.muted2, lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
          {report.desc}
        </div>
      </div>
    </div>
  )
}

// Reportes que requieren Régimen General (no aplican a Pequeño Contribuyente)
// El ISO es del Régimen Sobre Utilidades: un Pequeño Contribuyente no lo paga.
const REGIMEN_GENERAL_ONLY = new Set(['declaracion-iva', 'declaracion-isr', 'declaracion-iso'])

export default function ReportesPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const isHub    = location.pathname === '/reportes' || location.pathname === '/reportes/'

  const activeCompany = useCompanyStore(s => s.activeCompany)
  const permissions   = useAuthStore(s => s.permissions)
  const can           = useAuthStore(s => s.can)
  const [fiscalRegimeCode, setFiscalRegimeCode] = useState<string | undefined>()

  useEffect(() => {
    if (!isHub) return
    const resolve = async () => {
      // 1. Intentar getEmpresaInfo (backend con JOIN fiscal_regimes)
      try {
        const e = await getEmpresaInfo()
        if (e.fiscal_regime_code) { setFiscalRegimeCode(e.fiscal_regime_code); return }
      } catch { /* continúa */ }

      // 2. Fallback: leer de settingsJson.fiscalRegimeCode (guardado desde EmpresaFormPage)
      if (activeCompany?.id) {
        try {
          const s = await companiesApi.getSettings(activeCompany.id)
          const code = (s.settingsJson as any)?.fiscalRegimeCode
          if (code) { setFiscalRegimeCode(code); return }
        } catch { /* continúa */ }
      }
    }
    resolve()
  }, [isHub, activeCompany?.id])

  if (!isHub) return <Outlet />

  const isPequeno = fiscalRegimeCode === 'gt_pequeno_contribuyente'

  // Cada tarjeta exige su permiso de lectura (matriz de roles: reportes:<key>:read);
  // admin/superadmin ven todas. Mientras los permisos no han cargado no se oculta nada.
  const visibleGroups = GROUPS.map(group => ({
    ...group,
    reports: group.reports.filter(r =>
      !(isPequeno && REGIMEN_GENERAL_ONLY.has(r.key))
      && (permissions.size === 0 || can(`reportes:${r.key}:read`))),
  })).filter(group => group.reports.length > 0)

  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <Title level={4} style={{ margin: 0, color: colors.ink }}>Reportes</Title>
        <Text type="secondary" style={{ fontSize: 12 }}>
          Estados financieros, libros SAT y reportes analíticos
        </Text>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
        {visibleGroups.map(group => (
          <div key={group.id}>
            <div style={{
              fontSize: 11, fontWeight: 700, letterSpacing: '0.06em',
              textTransform: 'uppercase', color: colors.muted2,
              marginBottom: 10,
              paddingBottom: 6,
              borderBottom: '1px solid rgba(10,10,10,0.06)',
            }}>
              {group.label}
            </div>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
              gap: 8,
            }}>
              {group.reports.map(r => (
                <ReportCard key={r.key} report={r} onClick={() => navigate(r.path)} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
