import { useState, useEffect, useRef } from 'react'
import { Layout, Menu, Avatar, Dropdown, Badge, Space, Button, Tooltip, Tag, Alert, message } from 'antd'
import {
  DashboardOutlined, ShoppingCartOutlined, ShopOutlined,
  BankOutlined, BarChartOutlined, SettingOutlined,
  LogoutOutlined, UserOutlined, BellOutlined,
  ProjectOutlined, AuditOutlined, InboxOutlined,
  MenuFoldOutlined, MenuUnfoldOutlined,
  TabletOutlined, SearchOutlined,
  TeamOutlined, HomeOutlined, FundOutlined, ClockCircleOutlined,
  CheckCircleOutlined, StopOutlined,
} from '@ant-design/icons'
import { useNavigate, useLocation, Outlet } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { useAuthStore } from '../store/authStore'
import { nivelAdmin } from '../auth/accesoAdmin'
import BotonAdmin from '../components/BotonAdmin'
import { useVersionCheck } from '../hooks/useVersionCheck'
import { useMenuColapsable } from '../hooks/useMediaQuery'
import { useCompanyStore } from '../store/companyStore'
import type { Company } from '../store/authStore'
import CompanySelector from '../components/CompanySelector'
import OrganizationSelector from '../components/OrganizationSelector'
import NoCompanyGuard from '../components/NoCompanyGuard'
import OnboardingProgressBadge from '../components/Onboarding/OnboardingProgressBadge'
import OnboardingChatDrawer from '../components/Onboarding/OnboardingChatDrawer'
import HelpAgentDrawer from '../components/HelpAgent/HelpAgentDrawer'
import ModuleTour from '../components/Tour/ModuleTour'
import ForcePasswordChangeModal from '../components/ForcePasswordChangeModal'
import EnterpriseBreadcrumb from '../components/enterprise/EnterpriseBreadcrumb'
import GlobalSearchModal from '../components/GlobalSearch/GlobalSearchModal'
import NotificationsDrawer, { useAlertCount } from '../components/NotificationsDrawer'
import { getBillingState } from '../api/billing'
import { cerrarSesionSoporte } from '../api/soporteGll'
import { colors } from '../styles/theme'

const { Header, Sider, Content } = Layout

// ID único global derivado del UUID de la empresa (como Zoho: 893773585)
// Convierte los primeros 8 caracteres hex del UUID a decimal → 9-10 dígitos únicos
function formatOrgId(company: Company): string {
  return parseInt(company.id.replace(/-/g, '').slice(0, 8), 16).toString()
}

// ── Acceso por módulo según rol ────────────────────────────────────────────
// SuperAdmin e isSuperAdmin → acceso total
// Admin (gerente del tenant) → acceso total
// Otros roles → acceso específico por módulo

const FULL_ACCESS_ROLES = new Set(['superadmin', 'admin'])

const ROLE_MODULES: Record<string, Set<string>> = {
  contador:   new Set(['contabilidad', 'activos', 'financiero', 'bancos', 'compras', 'reportes', 'configuracion']),
  ventas:     new Set(['ventas', 'inventario', 'reportes', 'configuracion']),
  compras:    new Set(['compras', 'inventario', 'bancos', 'reportes', 'configuracion']),
  planillas:  new Set(['planillas', 'reportes', 'configuracion']),
  tesoreria:  new Set(['bancos', 'compras', 'reportes', 'configuracion']),
  cajero:     new Set(['/pos']),
  lector:     new Set(['reportes', 'configuracion']),
  inventario: new Set(['inventario', 'ventas', 'reportes', 'configuracion']),
}

// ── Acceso por PERMISO (matriz de roles) ────────────────────────────────────
// Un módulo del menú se muestra si el usuario tiene algún permiso con ese prefijo; ROLE_MODULES
// queda como respaldo mientras los permisos aún no cargaron (permissions vacío).
const MENU_PERMISSION_PREFIX: Record<string, string[]> = {
  ventas:          ['ventas:'],
  compras:         ['compras:'],
  bancos:          ['bancos:'],
  contabilidad:    ['contabilidad:catalogo', 'contabilidad:asientos', 'contabilidad:diarios-recurrentes', 'contabilidad:ajuste-moneda', 'contabilidad:bloqueo-transacciones', 'contabilidad:read', 'contabilidad:admin'],
  'activos-fijos': ['contabilidad:activos-fijos', 'contabilidad:clases-activo-fijo', 'contabilidad:read'],
  financiero:      ['contabilidad:presupuesto', 'contabilidad:centros-costo', 'contabilidad:centros-beneficio', 'contabilidad:read'],
  inventario:      ['inventario:'],
  '/pos':          ['ventas:facturas:create'],
  planillas:       ['planillas:'],
  '/proyectos':    ['proyectos:'],
  '/reportes':     ['reportes:'],
}
// Ítem del submenú → permiso de lectura que lo habilita (sin entrada = visible si el módulo lo es)
const MENU_ITEM_PERMISSION: Record<string, string> = {
  '/ventas/clientes':                'ventas:clientes:read',
  '/ventas/estimaciones':            'ventas:estimaciones:read',
  '/ventas/facturas':                'ventas:facturas:read',
  '/ventas/facturas-recurrentes':    'ventas:facturas:read',
  '/ventas/notas-credito':           'ventas:notas-credito:read',
  '/ventas/pagos-recibidos':         'ventas:pagos:read',
  '/ventas/anticipos-clientes':      'ventas:facturas:read',
  '/ventas/dte-sat':                 'ventas:facturas:read',
  '/compras/proveedores':            'compras:proveedores:read',
  '/compras/ordenes':                'compras:oc:read',
  '/compras/facturas':               'compras:facturas:read',
  '/compras/notas-credito-proveedor':'compras:facturas:read',
  '/compras/dte-sat':                'compras:facturas:read',
  '/compras/anticipos-proveedor':    'compras:facturas:read',
  '/bancos':                         'bancos:cuentas:read',
  '/bancos/pagos-realizados':        'compras:pagos:read',
  '/bancos/pagos-realizados/lote':   'compras:pagos:read',
  '/bancos/config-pagos':            'bancos:config:read',
  '/contabilidad/catalogo':          'contabilidad:catalogo:read',
  '/contabilidad/diarios-manuales':  'contabilidad:asientos:read',
  '/contabilidad/diarios-recurrentes': 'contabilidad:asientos:read',
  '/contabilidad/ajuste-moneda':     'contabilidad:ajuste-moneda:read',
  '/contabilidad/bloqueo-transacciones': 'contabilidad:bloqueo-transacciones:read',
  '/contabilidad/cierre-mes':        'contabilidad:read',
  '/contabilidad/activos-fijos':     'contabilidad:read',
  '/contabilidad/clases-activo-fijo':'contabilidad:clases-activo-fijo:read',
  '/contabilidad/presupuesto':       'contabilidad:presupuesto:read',
  '/contabilidad/centros-costo':     'contabilidad:read',
  '/contabilidad/centros-beneficio': 'contabilidad:read',
  '/inventario':                     'inventario:articulos:read',
  '/inventario/grupos':              'inventario:grupos:read',
  '/inventario/almacenes':           'inventario:almacenes:read',
  '/inventario/entregas':            'inventario:entregas:read',
  '/inventario/expedientes':         'inventario:expedientes:read',
  '/inventario/produccion':          'inventario:produccion:read',
  '/inventario/ubicaciones':         'inventario:ubicaciones:read',
  '/inventario/movimientos':         'inventario:movimientos:read',
  '/inventario/recepciones':         'inventario:movimientos:read',
  '/planillas/corridas':             'planillas:corridas:read',
  '/planillas/empleados':            'planillas:empleados:read',
  '/planillas/finiquitos':           'planillas:finiquitos:read',
  '/planillas/configuracion/parametros-fiscales': 'planillas:parametros-fiscales:read',
  '/planillas/configuracion/datos-patrono':       'planillas:datos-patrono:read',
  '/planillas/configuracion/cuentas-contables':   'planillas:cuentas-contables:read',
  '/planillas/configuracion/centros-trabajo':     'planillas:centros-trabajo:read',
}

const ROLE_LABELS: Record<string, string> = {
  superadmin: 'Super Admin',
  admin:      'Admin',
  contador:   'Contador',
  ventas:     'Ventas',
  compras:    'Compras',
  planillas:  'Planillas',
  tesoreria:  'Tesorería',
  cajero:     'Cajero',
  lector:     'Lector',
  inventario: 'Inventario',
}

const getOpenKey = (pathname: string): string[] => {
  if (pathname.startsWith('/ventas'))        return ['ventas']
  if (pathname.startsWith('/compras'))       return ['compras']
  if (pathname.startsWith('/bancos'))        return ['bancos']
  if (pathname.startsWith('/contabilidad/activos') ||
      pathname.startsWith('/contabilidad/clases-activo')) return ['activos-fijos']
  if (pathname.startsWith('/contabilidad/presupuesto')  ||
      pathname.startsWith('/contabilidad/centros')       ||
      pathname.startsWith('/contabilidad/centros-beneficio')) return ['financiero']
  if (pathname.startsWith('/contabilidad'))  return ['contabilidad']
  if (pathname.startsWith('/inventario'))    return ['inventario']
  if (pathname.startsWith('/planillas'))     return ['planillas']
  if (pathname.startsWith('/reportes'))      return ['reportes']
  if (pathname.startsWith('/configuracion')) return ['configuracion']
  return []
}

const menuItems = [
  { key: '/dashboard',        icon: <DashboardOutlined />,    label: 'Dashboard' },
  { key: 'ventas',            icon: <ShoppingCartOutlined />, label: 'Ventas', children: [
    { key: '/ventas/clientes',        label: <span data-tour="ventas-clientes">Clientes</span> },
    { key: '/ventas/estimaciones',         label: <span data-tour="ventas-cotizaciones">Cotizaciones</span> },
    { key: '/ventas/facturas',             label: 'Facturas de venta' },
    { key: '/ventas/facturas-recurrentes', label: 'Facturas recurrentes' },
    { key: '/ventas/notas-credito',        label: 'Notas de crédito' },
    { key: '/ventas/pagos-recibidos',          label: 'Pagos recibidos' },
    { key: '/ventas/anticipos-clientes',       label: 'Anticipos de clientes' },
    { key: '/ventas/dte-sat',                  label: 'DTE SAT Emitidos' },
  ]},
  { key: 'compras',           icon: <ShopOutlined />,         label: 'Compras', children: [
    { key: '/compras/proveedores',                 label: 'Proveedores' },
    { key: '/compras/ordenes',                     label: 'Órdenes de compra' },
    { key: '/compras/facturas',                    label: 'Facturas proveedor' },
    { key: '/compras/notas-credito-proveedor',     label: 'Notas de crédito' },
    { key: '/compras/dte-sat',                     label: 'DTE SAT Recibidos' },
    { key: '/compras/anticipos-proveedor',         label: 'Anticipos a proveedores' },
  ]},
  { key: 'bancos',            icon: <BankOutlined />,         label: 'Bancos y Tesorería', children: [
    { key: '/bancos',                         label: 'Cuentas bancarias' },
    { key: '/bancos/pagos-realizados',        label: 'Pagos a proveedores' },
    { key: '/bancos/pagos-realizados/lote',  label: 'Emisión lote de cheques' },
    { key: '/bancos/config-pagos',            label: 'Config. cheques y ACH' },
  ]},
  { key: 'contabilidad',  icon: <AuditOutlined />, label: 'Contabilidad', children: [
    { key: '/contabilidad/catalogo',              label: 'Catálogo de cuentas' },
    { key: '/contabilidad/diarios-manuales',      label: 'Diarios manuales' },
    { key: '/contabilidad/diarios-recurrentes',   label: 'Diarios recurrentes' },
    { key: '/contabilidad/ajuste-moneda',         label: 'Ajustes de moneda' },
    { key: '/contabilidad/cierre-mes',            label: 'Cierre de mes' },
    { key: '/contabilidad/bloqueo-transacciones', label: 'Bloqueo de transacciones' },
  ]},
  { key: 'activos-fijos', icon: <HomeOutlined />, label: 'Activos Fijos', children: [
    { key: '/contabilidad/activos-fijos',       label: 'Activos fijos' },
    { key: '/contabilidad/clases-activo-fijo',  label: 'Clases de activo fijo' },
  ]},
  { key: 'financiero',    icon: <FundOutlined />, label: 'Financiero', children: [
    { key: '/contabilidad/presupuesto',         label: 'Presupuestos' },
    { key: '/contabilidad/centros-costo',       label: 'Centros de costo' },
    { key: '/contabilidad/centros-beneficio',   label: 'División' },
  ]},
  { key: 'inventario',       icon: <InboxOutlined />,        label: 'Inventario', children: [
    { key: '/inventario',                label: 'Artículos' },
    { key: '/inventario/grupos',         label: 'Grupos de artículos' },
    { key: '/inventario/almacenes',      label: 'Almacenes' },
    { key: '/inventario/entregas',       label: 'Entregas' },
    { key: '/inventario/expedientes',    label: 'Expediente de importación' },
    { key: '/inventario/produccion',     label: 'Producción' },
    { key: '/inventario/ubicaciones',    label: 'Ubicación / POS' },
    { key: '/inventario/movimientos',    label: 'Movimientos de Inventario' },
    { key: '/inventario/recepciones',    label: 'Recepciones de compra' },
  ]},
  { key: '/pos',             icon: <TabletOutlined />,       label: 'Terminal POS' },
  { key: 'planillas',        icon: <TeamOutlined />,         label: 'Planillas', children: [
    { key: '/planillas/corridas',                           label: 'Generar Planilla' },
    { key: '/planillas/empleados',                          label: 'Empleados' },
    { key: '/planillas/finiquitos',                         label: 'Finiquitos' },
    { key: '/planillas/configuracion/parametros-fiscales', label: 'Parámetros fiscales' },
    { key: '/planillas/configuracion/datos-patrono',       label: 'Datos del patrono' },
    { key: '/planillas/configuracion/cuentas-contables',   label: 'Cuentas contables' },
    { key: '/planillas/configuracion/centros-trabajo',     label: 'Centros de trabajo' },
  ]},
  { key: '/proyectos',       icon: <ProjectOutlined />,      label: 'Proyectos' },
  { key: '/reportes',        icon: <BarChartOutlined />,     label: 'Reportes' },
]

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.28, ease: 'easeOut' as const } },
  exit:    { opacity: 0, y: -8, transition: { duration: 0.18, ease: 'easeIn' as const } },
}

export default function MainLayout() {
  /**
   * El menú deja de estar fijo en teléfono Y en tablet: hasta 1024 el ancho
   * se necesita para el contenido. Antes el corte era 991, así que una
   * tablet de 1024 se quedaba con el menú fijo comiéndose el espacio.
   */
  const isMobile = useMenuColapsable()
  const [collapsed,      setCollapsed]      = useState(true)
  const [mobileOpen,     setMobileOpen]     = useState(false)   // sidebar off-canvas en móvil/tablet
  const [searchOpen,     setSearchOpen]     = useState(false)
  const [notifOpen,      setNotifOpen]      = useState(false)
  const [trialDaysLeft,  setTrialDaysLeft]  = useState<number | null>(null)
  const [trialEndsAt,    setTrialEndsAt]    = useState<string | null>(null)
  const [planActivo,     setPlanActivo]     = useState<string | null>(null)
  const [planNombre,     setPlanNombre]     = useState<string | null>(null)   // displayName real (editable por el admin)
  const [soloLectura,    setSoloLectura]    = useState(false)
  const [maxCompanies,   setMaxCompanies]   = useState<number>(Infinity)
  const alertCount = useAlertCount()

  useEffect(() => {
    getBillingState().then(data => {
      const st = data?.tenant?.status
      if (st === 'trial' && data.tenant.trialEndsAt) {
        const endsAt = new Date(data.tenant.trialEndsAt)
        const days = Math.max(0, Math.ceil(
          (endsAt.getTime() - Date.now()) / 86400000
        ))
        setTrialDaysLeft(days)
        setTrialEndsAt(data.tenant.trialEndsAt)
      } else if (st === 'active' && data.tenant.plan) {
        // Ya pagó: mostrar el plan activo en vez del contador de prueba
        setPlanActivo(data.tenant.plan)
        // Nombre real del plan (displayName de plan_configs, renombrable por el admin)
        const dn = (data as any)?.plans?.find((p: any) => p.plan === data.tenant.plan)?.displayName
        if (dn) setPlanNombre(String(dn))
        const pc = (data as any).plans?.find((p: any) => p.plan === data.tenant.plan)
        if (pc?.maxCompanies) setMaxCompanies(Number(pc.maxCompanies))
      }
      // Suspendido (trial de demo vencido / falta de pago): el backend solo permite
      // consultar; avisamos con un banner permanente y el camino para reactivar.
      setSoloLectura(st === 'suspended')
    }).catch(() => {/* no bloqueante */})
  }, [])

  // Sin PLAN_LABELS hardcodeado: planNombre viene de plan_configs.displayName (dinámico).
  // Si no viene, planActivo (la clave del plan) es el fallback.

  // ── Impersonación de tenant ──────────────────────────────────────────────
  const impersonationTenantName = sessionStorage.getItem('impersonationTenantName')
  const isImpersonating         = !!sessionStorage.getItem('impersonationToken')

  const handleExitImpersonation = () => {
    // Vuelve a donde se entró: Soporte a clientes o el panel de plataforma
    navigate(cerrarSesionSoporte())
  }
  const lastNavKey = useRef('')
  const navigate = useNavigate()
  const location = useLocation()
  // Permisos efectivos (matriz de roles) — vacío hasta que /auth/me los cargue
  const permissions = useAuthStore(s => s.permissions)
  const can         = useAuthStore(s => s.can)
  const canAny      = useAuthStore(s => s.canAny)
  const { user, logout } = useAuthStore()
  useEffect(() => { void useCompanyStore.getState().loadTenantRestrictions() }, [])

  // Cmd+K / Ctrl+K abre el buscador global
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setSearchOpen(prev => !prev)
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [])
  // Suscripción al valor reactivo enabledModules (no solo a la función isModuleEnabled,
  // cuya referencia es estable): así el menú lateral se recalcula al instante cuando se
  // habilitan/deshabilitan módulos desde Configuración, sin recargar ni reiniciar sesión.
  const enabledModules   = useCompanyStore(s => s.enabledModules)
  const allowedModules   = useCompanyStore(s => s.allowedModules)   // restricción del Platform Admin
  const activeCompany    = useCompanyStore(s => s.activeCompany)
  const companies        = useCompanyStore(s => s.companies)
  const [openKeys, setOpenKeys] = useState<string[]>(() => getOpenKey(location.pathname))
  const hasUpdate = useVersionCheck()

  // ── Lógica de acceso por rol ──────────────────────────────────────────────
  // roles puede llegar como string[] o como objeto[] {id, name} según el endpoint
  const getRoleName = (r: any): string =>
    (typeof r === 'string' ? r : (r?.name ?? '')).toLowerCase()

  const userRoles     = (user?.roles ?? []).map(getRoleName).filter(Boolean)
  const hasFullAccess = user?.isSuperAdmin || userRoles.some(r => FULL_ACCESS_ROLES.has(r))

  // Por PERMISO (matriz de roles); ROLE_MODULES solo como respaldo mientras no hay permisos cargados
  const canSeeModule = (moduleKey: string): boolean => {
    if (hasFullAccess) return true
    if (permissions.size === 0) return userRoles.some(r => ROLE_MODULES[r]?.has(moduleKey) ?? false)
    const prefixes = MENU_PERMISSION_PREFIX[moduleKey] ?? MENU_PERMISSION_PREFIX[`/${moduleKey}`]
    if (!prefixes) return true
    return prefixes.some(p => canAny(p))
  }
  const canSeeItem = (itemKey: string): boolean => {
    if (hasFullAccess || permissions.size === 0) return true
    const slug = MENU_ITEM_PERMISSION[itemKey]
    return slug ? can(slug) : true
  }

  const roleDisplayName = user?.isSuperAdmin
    ? 'Super Admin'
    : userRoles.length > 0
      ? userRoles.map(r => ROLE_LABELS[r] ?? r.charAt(0).toUpperCase() + r.slice(1)).join(', ')
      : 'Usuario'

  // ── Filtrado del menú ─────────────────────────────────────────────────────
  // Paso 1: filtrar por módulos habilitados en la empresa activa
  // Activos Fijos y Financiero son módulos propios desde sep 2026 (las listas viejas heredan vía normalizarModulosLegacy)
  const resolveModuleKey = (key: string) =>
    key === 'activos-fijos' ? 'activos' : key

  // Mismo criterio que companyStore.isModuleEnabled, pero leyendo enabledModules suscrito
  // para que el filtrado reaccione en caliente. null/[] = todos habilitados; array = solo esos.
  const moduleEnabled = (moduleKey: string): boolean => {
    if (!activeCompany) return false
    // Bloqueo del Platform Admin: manda sobre lo que la empresa haya habilitado
    if (allowedModules && allowedModules.length > 0 && !allowedModules.includes(moduleKey)) return false
    if (!enabledModules || enabledModules.length === 0) return true
    return enabledModules.includes(moduleKey)
  }

  const filteredMenuItems = menuItems.filter(item => {
    // Configuración nunca se oculta: no es un módulo que se elija (ni el onboarding ni
    // los planes la listan), y sin ella la empresa se queda sin dónde habilitar módulos.
    const alwaysVisible = ['/dashboard', '/admin/platform', '/configuracion']
    if (alwaysVisible.includes(item.key)) return true
    const moduleKey = resolveModuleKey(item.key.startsWith('/') ? item.key.slice(1) : item.key)
    return moduleEnabled(moduleKey)
  })

  const handleOpenChange = (keys: string[]) => {
    const newKey = keys.find(k => !openKeys.includes(k))
    setOpenKeys(newKey ? [newKey] : keys)
  }

  // Guard: cajero solo accede al POS
  const isCajero = !!(userRoles.includes('cajero') && !user?.isSuperAdmin)
  useEffect(() => {
    if (isCajero) navigate('/pos', { replace: true })
  }, [isCajero])

  useEffect(() => {
    if (!collapsed) setOpenKeys(getOpenKey(lastNavKey.current || location.pathname))
  }, [collapsed])

  // Al volver a desktop, cierra el drawer móvil (evita backdrop atascado).
  useEffect(() => {
    if (!isMobile) setMobileOpen(false)
  }, [isMobile])

  // Paso 2: filtrar por rol del usuario
  const visibleMenuItems = filteredMenuItems
    .filter(item => {
      if (item.key === '/dashboard')      return true
      if (item.key === '/admin/platform') return nivelAdmin(user) === 'full'
      return canSeeModule(resolveModuleKey(item.key))
    })
    // Submenú: cada ítem exige su permiso de lectura (p. ej. Empleados → planillas:empleados:read)
    .map(item => ('children' in item && Array.isArray((item as any).children)
      ? { ...item, children: (item as any).children.filter((c: any) => canSeeItem(c.key)) }
      : item))
    .filter(item => !('children' in item) || ((item as any).children?.length ?? 0) > 0)

  // Guard de ruta: si escriben la URL de un módulo/ítem sin permiso, de vuelta al dashboard
  useEffect(() => {
    if (hasFullAccess || permissions.size === 0) return
    const path = location.pathname
    const item = Object.keys(MENU_ITEM_PERMISSION).sort((a, b) => b.length - a.length).find(k => path === k || path.startsWith(k + '/'))
    const seg  = path.split('/')[1] ?? ''
    const modKey = path.startsWith('/contabilidad/activos-fijos') || path.startsWith('/contabilidad/clases-activo-fijo') ? 'activos-fijos'
      : path.startsWith('/contabilidad/presupuesto') || path.startsWith('/contabilidad/centros-') ? 'financiero'
      : seg === 'pos' ? '/pos' : seg
    const permitido = (item ? canSeeItem(item) : true) && (MENU_PERMISSION_PREFIX[modKey] || MENU_PERMISSION_PREFIX[`/${modKey}`] ? canSeeModule(modKey) : true)
    if (!permitido) {
      message.warning('No tenés permiso para esa sección')
      navigate('/dashboard', { replace: true })
    }
  }, [location.pathname, permissions, hasFullAccess]) // eslint-disable-line react-hooks/exhaustive-deps

  const userMenu = {
    items: [
      { key: 'profile', icon: <UserOutlined />, label: 'Mi perfil' },
      { type: 'divider' as const },
      { key: 'logout', icon: <LogoutOutlined />, label: 'Cerrar sesión', danger: true },
    ],
    onClick: ({ key }: { key: string }) => {
      if (key === 'logout') { logout(); navigate('/login') }
    },
  }

  const initials = user ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}` : 'U'

  return (
    <Layout style={{ minHeight: '100vh' }}>

      {/* ── Banner de impersonación ──────────────────────────────── */}
      {isImpersonating && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, zIndex: 1000,
          background: colors.ink, color: colors.surface, // banner del soporte de GLL: oscuro para que no se confunda con la pantalla del cliente
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16,
          padding: '6px 24px', fontSize: 13, fontWeight: 500,
        }}>
          <span style={{ opacity: 0.7 }}>👁</span>
          <span>
            Soporte de GLL en: <strong style={{ color: colors.action }}>{impersonationTenantName}</strong>
            {' '}— Cada cambio queda en el historial del cliente
          </span>
          <Button
            size="small"
            onClick={handleExitImpersonation}
            style={{
              background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.3)',
              color: colors.surface, fontWeight: 600, fontSize: 12,
            }}
          >
            Salir ✕
          </Button>
        </div>
      )}

      {/* ── Backdrop del sidebar en móvil ────────────────────────── */}
      {isMobile && mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            top: isImpersonating ? 34 : 0,
            background: 'rgba(0,0,0,0.45)',
            zIndex: 1050,
          }}
        />
      )}

      {/* ── Sidebar ─────────────────────────────────────────────── */}
      <Sider
        trigger={null}
        collapsible
        collapsed={isMobile ? false : collapsed}
        width={248}
        style={{
          background: colors.surface,
          position: 'fixed',
          height: isImpersonating ? 'calc(100vh - 34px)' : '100vh',
          left: 0,
          top: isImpersonating ? 34 : 0,
          zIndex: isMobile ? 1100 : 100,
          borderRight: '1px solid rgba(10,10,10,0.08)',
          boxShadow: isMobile && mobileOpen ? '0 0 24px rgba(0,0,0,0.25)' : '2px 0 8px rgba(10,10,10,0.04)',
          transform: isMobile && !mobileOpen ? 'translateX(-100%)' : 'translateX(0)',
          transition: 'transform 0.3s ease, width 0.35s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
        }}
        onClick={() => { if (!isMobile && collapsed) setCollapsed(false) }}
      >
        {/* Logo */}
        <div style={{
          height: 72,
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'flex-start',
          padding: collapsed ? 0 : '0 10px 0 0',
          borderBottom: '1px solid rgba(10,10,10,0.06)',
          marginBottom: 8,
        }}>
          {collapsed ? (
            <img src="/lucia-icon.svg" alt="Lucía" style={{ width: 34, height: 34 }} />
          ) : (
            <img src="/lucia-logo.svg?v=3" alt="Lucía" style={{ height: 64, width: 'auto', marginLeft: 32 }} />
          )}
        </div>

        <div className="sidebar-scroll" style={{
          height: 'calc(100vh - 72px)',
          overflowY: 'auto',
          overflowX: 'hidden',
        }}>
          <Menu
            theme="light"
            mode="inline"
            selectedKeys={[location.pathname]}
            openKeys={openKeys}
            onOpenChange={handleOpenChange}
            items={visibleMenuItems}
            onClick={({ key }) => { lastNavKey.current = key; navigate(key); if (isMobile) setMobileOpen(false) }}
            style={{
              background: 'transparent',
              borderRight: 'none',
              padding: '0 8px',
            }}
          />
        </div>
      </Sider>

      {/* ── Main area ───────────────────────────────────────────── */}
      <Layout style={{
        marginLeft: isMobile ? 0 : (collapsed ? 80 : 248),
        marginTop: isImpersonating ? 34 : 0,
        transition: 'margin 0.35s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
      }}>

        {/* Header glassmorphism */}
        <Header style={{
          position: 'sticky',
          top: 0,
          zIndex: 99,
          background: 'rgba(240,242,247,0.85)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          padding: isMobile ? '0 12px' : '0 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid rgba(0,0,0,0.06)',
          boxShadow: '0 1px 0 rgba(0,0,0,0.04)',
          height: 60,
        }}>
          {/* Left */}
          <Space size={isMobile ? 6 : 12} style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
            <Tooltip title={isMobile ? 'Menú' : (collapsed ? 'Expandir menú' : 'Colapsar menú')}>
              <Button
                type="text"
                icon={
                  isMobile
                    ? (mobileOpen ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />)
                    : (collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />)
                }
                onClick={() => (isMobile ? setMobileOpen(o => !o) : setCollapsed(!collapsed))}
                style={{ color: colors.muted, borderRadius: 8 }}
              />
            </Tooltip>
            {/* Organización (cliente): solo aparece si el usuario tiene más de una */}
            {!isMobile && <OrganizationSelector />}
            <CompanySelector placement="header" />
            {/* key fuerza remonte del badge al cambiar empresa → re-fetch del porcentaje */}
            {!isMobile && <OnboardingProgressBadge key={activeCompany?.id} />}
            {activeCompany && !isMobile && (
              <Tooltip title="ID de tu organización — clic para copiar">
                <Tag
                  color="cyan"
                  style={{ fontFamily: 'monospace', fontSize: 11, cursor: 'pointer', margin: 0 }}
                  onClick={() => { navigator.clipboard.writeText(formatOrgId(activeCompany)) }}
                >
                  <span style={{ fontWeight: 400, opacity: 0.8 }}>ID org: </span>
                  <span style={{ fontWeight: 700 }}>{formatOrgId(activeCompany)}</span>
                </Tag>
              </Tooltip>
            )}
            {hasUpdate && (
              <Tooltip title="Hay cambios recientes — actualiza para ver la versión más reciente">
                <Tag
                  color={colors.actionText}
                  style={{ cursor: 'pointer', fontSize: 11, fontWeight: 600, margin: 0 }}
                  onClick={() => window.location.reload()}
                >
                  ↻ Actualizar ahora
                </Tag>
              </Tooltip>
            )}
            {trialDaysLeft !== null && (() => {
              const fmtDate = (iso: string) => {
                const d = new Date(iso)
                return d.toLocaleDateString('es-GT', { day: '2-digit', month: '2-digit', year: 'numeric' })
              }
              const tooltipText = trialDaysLeft <= 0
                ? 'Tu período de prueba ha terminado. Activa tu suscripción para continuar.'
                : trialEndsAt
                  ? `Período de prueba gratuita — vence el ${fmtDate(trialEndsAt)}. Haz clic para activar tu suscripción.`
                  : 'Haz clic para actualizar tu suscripción'
              return (
                <Tooltip title={tooltipText}>
                  <Tag
                    color={trialDaysLeft <= 7 ? 'red' : trialDaysLeft <= 15 ? 'orange' : 'geekblue'}
                    icon={<ClockCircleOutlined />}
                    style={{ cursor: 'pointer', fontSize: 12, fontWeight: 600, margin: 0, padding: '3px 10px', borderRadius: 20 }}
                    onClick={() => navigate('/configuracion/suscripcion')}
                  >
                    {trialDaysLeft > 0
                      ? `Prueba gratis — ${trialDaysLeft} día${trialDaysLeft !== 1 ? 's' : ''}`
                      : 'Prueba vencida — Activar plan'}
                  </Tag>
                </Tooltip>
              )
            })()}
            {trialDaysLeft === null && planActivo && (() => {
              const atLimit = companies.length >= maxCompanies
              return (
                <Tooltip title={atLimit
                  ? `Límite de ${maxCompanies} empresa${maxCompanies !== 1 ? 's' : ''} alcanzado. Actualiza tu plan.`
                  : 'Tu suscripción está activa. Haz clic para gestionar tu plan.'
                }>
                  <Tag
                    color={atLimit ? 'orange' : 'green'}
                    icon={atLimit ? <StopOutlined /> : <CheckCircleOutlined />}
                    style={{ cursor: 'pointer', fontSize: 12, fontWeight: 600, margin: 0, padding: '3px 10px', borderRadius: 20 }}
                    onClick={() => navigate('/configuracion/suscripcion')}
                  >
                    Plan {(planNombre ?? planActivo ?? '').replace(/^plan\s+/i, '')}
                  </Tag>
                </Tooltip>
              )
            })()}
          </Space>

          {/* Right */}
          <Space size={8}>
            {/* Área Admin interna: solo Super Admin y staff de GLL, nunca usuarios de clientes */}
            <BotonAdmin compacto={isMobile} />
            <Tooltip title="Buscar  Cmd+K">
              <Button
                type="text"
                shape="circle"
                icon={<SearchOutlined style={{ color: colors.muted }} />}
                onClick={() => setSearchOpen(true)}
                style={{ borderRadius: 10 }}
              />
            </Tooltip>

            <Tooltip title="Alertas del negocio">
              <Badge count={alertCount} size="small" offset={[-2, 2]} overflowCount={99}>
                <Button
                  type="text"
                  shape="circle"
                  icon={<BellOutlined style={{ fontSize: 17, color: notifOpen ? colors.action : colors.muted }} />}
                  style={{ borderRadius: 10, background: notifOpen ? 'rgba(31,174,194,0.1)' : undefined }}
                  onClick={() => setNotifOpen(true)}
                />
              </Badge>
            </Tooltip>

            <Tooltip title="Configuración">
              <Button
                type="text"
                shape="circle"
                icon={<SettingOutlined style={{ fontSize: 17, color: location.pathname.startsWith('/configuracion') ? colors.action : colors.muted }} />}
                onClick={() => navigate('/configuracion')}
                style={{
                  borderRadius: 10,
                  background: location.pathname.startsWith('/configuracion') ? 'rgba(31,174,194,0.1)' : undefined,
                }}
              />
            </Tooltip>

            <Dropdown menu={userMenu} placement="bottomRight" trigger={['click']}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 10,
                cursor: 'pointer', padding: '4px 10px 4px 4px',
                borderRadius: 30,
                background: 'rgba(0,0,0,0.04)',
                border: '1px solid rgba(0,0,0,0.06)',
                transition: 'background 0.2s',
              }}
                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(0,0,0,0.07)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'rgba(0,0,0,0.04)')}
              >
                <Avatar
                  size={30}
                  style={{
                    background: `linear-gradient(135deg, ${colors.accent}, ${colors.accent})`,
                    fontSize: 12, fontWeight: 700,
                  }}
                >
                  {initials}
                </Avatar>
                <div style={{ lineHeight: 1.25 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: colors.ink }}>
                    {user
                      ? (user.fullName || `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || user.email)
                      : 'Usuario'}
                  </div>
                  <div style={{ fontSize: 10, color: colors.muted2 }}>
                    {roleDisplayName}
                  </div>
                </div>
              </div>
            </Dropdown>
          </Space>
        </Header>

        {/* Breadcrumb enterprise */}
        <EnterpriseBreadcrumb />

        {/* Tenant suspendido → modo solo lectura */}
        {soloLectura && (
          <Alert
            type="warning"
            showIcon
            banner
            message="Tu cuenta está en modo solo lectura"
            description="Tu período de prueba finalizó o la suscripción está suspendida. Podés consultar toda tu información, pero no registrar operaciones hasta activar un plan."
            action={
              <Button size="small" type="primary" onClick={() => navigate('/configuracion/suscripcion')} style={{ background: colors.action }}>
                Activar mi plan
              </Button>
            }
          />
        )}

        {/* Contenido con transición */}
        <Content style={{ padding: isMobile ? '12px 12px 42px' : '24px 24px 54px', minHeight: 'calc(100vh - 60px)' }} onClick={() => { if (!isMobile) setCollapsed(true) }}>
          <NoCompanyGuard>
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              variants={pageVariants}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
          </NoCompanyGuard>
        </Content>

        {/* Pie de página fijo — marco inferior estilo Zoho (siempre visible) */}
        <div style={{
          position: 'fixed', bottom: 0, right: 0, zIndex: 97,
          left: isMobile ? 0 : (collapsed ? 80 : 248),
          height: 30,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '0 16px',
          background: 'rgba(240,242,247,0.92)',
          backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
          borderTop: '1px solid rgba(0,0,0,0.06)',
          fontSize: 11, color: colors.muted,
          transition: 'left 0.35s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
        }}>
          <span><strong style={{ color: colors.ink }}>Lucía</strong> ERP · © {new Date().getFullYear()} GLL Consulting</span>
          <Button
            type="link" size="small"
            style={{ fontSize: 11, padding: 0, height: 'auto', color: colors.actionText }}
            onClick={() => window.dispatchEvent(new Event('lucia:abrir-ayuda'))}
          >
            ¿Necesitas ayuda?
          </Button>
        </div>
      </Layout>

      <OnboardingChatDrawer />
      <HelpAgentDrawer />
      <ModuleTour />
      <ForcePasswordChangeModal />
      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <NotificationsDrawer open={notifOpen} onClose={() => setNotifOpen(false)} />
    </Layout>
  )
}
