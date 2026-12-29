import { useState, type ReactNode } from 'react'
import { Layout, Menu, Button, Avatar, Dropdown, Tooltip } from 'antd'
import type { MenuProps } from 'antd'
import {
  ArrowLeftOutlined, HomeOutlined, DashboardOutlined, LineChartOutlined, FlagOutlined,
  CheckSquareOutlined, IssuesCloseOutlined, TeamOutlined, NotificationOutlined, EyeOutlined,
  ApartmentOutlined, GlobalOutlined, LogoutOutlined, MenuFoldOutlined, MenuUnfoldOutlined,
  SafetyCertificateOutlined, CustomerServiceOutlined, CalendarOutlined, FileDoneOutlined, ScheduleOutlined, SettingOutlined, TableOutlined,
  RiseOutlined,
} from '@ant-design/icons'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { useMenuColapsable } from '../hooks/useMediaQuery'
import { SECCIONES_EOS, nivelAdmin, tieneCapAdmin } from '../auth/accesoAdmin'
import ForcePasswordChangeModal from '../components/ForcePasswordChangeModal'
import { BotonCrearEos, CrearEosHost } from '../pages/admin/eos/CrearEos'
import { colors } from '../styles/theme'
import { EtiquetaNeutra } from '../components/ui'

const { Header, Sider, Content } = Layout

const ANCHO = 248

const ICONOS: Record<string, ReactNode> = {
  resumen:     <DashboardOutlined />,
  scorecard:   <LineChartOutlined />,
  rocks:       <FlagOutlined />,
  todos:       <CheckSquareOutlined />,
  issues:      <IssuesCloseOutlined />,
  calendario:  <CalendarOutlined />,
  reuniones:   <TeamOutlined />,
  tendencias:  <RiseOutlined />,
  headlines:   <NotificationOutlined />,
  vision:      <EyeOutlined />,
  organigrama: <ApartmentOutlined />,
}

/** Ruta de cada sección del EOS: el Resumen es la portada /admin/ops. */
export const rutaEos = (clave: string) => (clave === 'resumen' ? '/admin/ops' : `/admin/ops/${clave}`)

/** El menú del área Admin según lo que la persona puede abrir (misma regla que la ruta). */
export function menuAdmin(user: Parameters<typeof nivelAdmin>[0]): MenuProps['items'] {
  const items: NonNullable<MenuProps['items']> = []
  const nivel = nivelAdmin(user)
  if (!nivel) return items

  if (tieneCapAdmin(user, 'admin.operaciones')) {
    const de = (grupo: 'semana' | 'planeacion') => SECCIONES_EOS
      .filter(s => s.grupo === grupo && s.listo)
      .map(s => ({ key: rutaEos(s.clave), icon: ICONOS[s.clave], label: s.titulo }))
    items.push(
      { type: 'group', key: 'g-eos', label: 'Ops System (EOS)', children: de('semana') },
      { type: 'group', key: 'g-planeacion', label: 'Planeación', children: de('planeacion') },
      {
        type: 'group', key: 'g-cumplimiento', label: 'Cumplimiento de clientes',
        children: [
          { key: '/admin/ops/tablero-clientes', icon: <TableOutlined />, label: 'Tablero de clientes' },
          { key: '/admin/ops/formularios', icon: <FileDoneOutlined />, label: 'Formularios' },
          { key: '/admin/ops/calendario-tributario', icon: <ScheduleOutlined />, label: 'Calendario tributario' },
          { key: '/admin/ops/obligaciones', icon: <SettingOutlined />, label: 'Asignar formularios' },
        ],
      },
    )
  } else {
    items.push({ key: '/admin/inicio', icon: <HomeOutlined />, label: 'Inicio' })
  }

  if (tieneCapAdmin(user, 'admin.soporte')) {
    items.push({
      type: 'group', key: 'g-soporte', label: 'Clientes',
      children: [{ key: '/admin/soporte', icon: <CustomerServiceOutlined />, label: 'Soporte a clientes' }],
    })
  }

  if (nivel === 'full') {
    items.push({
      type: 'group', key: 'g-plataforma', label: 'Plataforma',
      children: [{ key: '/admin/platform', icon: <GlobalOutlined />, label: 'Panel de plataforma' }],
    })
  }
  return items
}

/** Clave del menú que corresponde a la ruta actual. */
function claveActiva(pathname: string): string {
  const p = pathname.replace(/\/+$/, '')
  if (p.startsWith('/admin/ops/')) return `/admin/ops/${p.split('/')[3]}`
  return p
}

/**
 * Espacio del área Admin interna de GLL, aparte del de los clientes.
 *
 * No muestra la marca ni el menú de un cliente, ni selector de organización o
 * empresa: Admin no depende de ningún cliente. El panel izquierdo lleva el Ops
 * System (EOS) y, para el Super Admin, el panel de plataforma. Arriba y abajo
 * hay un enlace para volver al espacio de clientes.
 */
export default function AdminLayout() {
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const esMovil = useMenuColapsable()
  const [abierto, setAbierto] = useState(false)

  const nivel = nivelAdmin(user)
  const usaEos = tieneCapAdmin(user, 'admin.operaciones')
  const nombre = user ? (user.fullName || `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || user.email) : ''
  const iniciales = nombre.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('')
  const volver = () => navigate('/dashboard')

  const menuUsuario: MenuProps = {
    items: [
      { key: 'clientes', icon: <ArrowLeftOutlined />, label: 'Volver a clientes' },
      { type: 'divider' },
      { key: 'logout', icon: <LogoutOutlined />, label: 'Cerrar sesión', danger: true },
    ],
    onClick: ({ key }) => {
      if (key === 'clientes') volver()
      if (key === 'logout') { logout(); navigate('/login') }
    },
  }

  const visible = !esMovil || abierto

  // Admin GLL usa el mismo estilo que el espacio de los clientes (menú claro,
  // selección en cian y botón principal en cian oscuro). Lo que lo distingue es
  // la etiqueta ADMIN y el aviso de arriba, no un color propio.
  return (
    <Layout style={{ minHeight: '100vh' }}>
      {esMovil && abierto && (
        <div onClick={() => setAbierto(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1050 }} />
      )}

      <Sider
        trigger={null}
        width={ANCHO}
        style={{
          background: colors.surface,
          borderRight: `1px solid ${colors.border}`,
          position: 'fixed',
          height: '100vh',
          left: 0,
          top: 0,
          zIndex: esMovil ? 1100 : 100,
          transform: visible ? 'translateX(0)' : 'translateX(-100%)',
          transition: 'transform 0.3s ease',
        }}
      >
        <div style={{ height: 72, display: 'flex', alignItems: 'center', gap: 10, padding: '0 20px', borderBottom: `1px solid ${colors.border}` }}>
          <SafetyCertificateOutlined style={{ fontSize: 26, color: colors.actionText }} />
          <div style={{ lineHeight: 1.2 }}>
            <div style={{ color: colors.ink, fontWeight: 700, fontSize: 16 }}>Admin GLL</div>
            <div style={{ color: colors.muted, fontSize: 11 }}>Espacio interno del equipo</div>
          </div>
        </div>

        <div style={{ height: 'calc(100vh - 72px - 64px)', overflowY: 'auto', paddingTop: 8 }}>
          <Menu
            theme="light"
            mode="inline"
            selectedKeys={[claveActiva(pathname)]}
            items={menuAdmin(user)}
            onClick={({ key }) => { navigate(key); if (esMovil) setAbierto(false) }}
            style={{ background: 'transparent', borderRight: 'none', padding: '0 8px' }}
          />
        </div>

        <div style={{ height: 64, display: 'flex', alignItems: 'center', padding: '0 16px', borderTop: `1px solid ${colors.border}` }}>
          <Button block icon={<ArrowLeftOutlined />} onClick={volver} data-testid="volver-clientes-menu">
            Volver a clientes
          </Button>
        </div>
      </Sider>

      <Layout style={{ marginLeft: esMovil ? 0 : ANCHO }}>
        <Header style={{
          position: 'sticky', top: 0, zIndex: 99, height: 60,
          background: colors.surface, borderBottom: `1px solid ${colors.border}`,
          padding: esMovil ? '0 12px' : '0 24px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {esMovil && (
              <Button type="text" icon={abierto ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />} onClick={() => setAbierto(o => !o)} />
            )}
            <EtiquetaNeutra>ADMIN</EtiquetaNeutra>
            {!esMovil && <span style={{ color: colors.muted, fontSize: 13 }}>Estás en el espacio interno de GLL, separado de los clientes</span>}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {usaEos && <BotonCrearEos compacto={esMovil} />}
            <Tooltip title="Volver al espacio de clientes">
              <Button icon={<ArrowLeftOutlined />} onClick={volver} data-testid="volver-clientes">
                {!esMovil && 'Volver a clientes'}
              </Button>
            </Tooltip>
            <Dropdown menu={menuUsuario} placement="bottomRight" trigger={['click']}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '4px 10px 4px 4px', borderRadius: 30, background: 'rgba(0,0,0,0.04)' }}>
                <Avatar size={30} style={{ background: colors.neutralSoft, color: colors.ink, fontSize: 12, fontWeight: 700 }}>{iniciales || 'A'}</Avatar>
                {!esMovil && (
                  <div style={{ lineHeight: 1.25 }}>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>{nombre}</div>
                    <div style={{ fontSize: 10, color: colors.muted }}>{nivel === 'full' ? 'Super Admin' : 'Staff GLL'}</div>
                  </div>
                )}
              </div>
            </Dropdown>
          </div>
        </Header>

        <Content style={{ padding: esMovil ? 12 : 24, background: colors.bg, minHeight: 'calc(100vh - 60px)' }}>
          <Outlet />
        </Content>
      </Layout>

      {/* Crear un rock, issue o to-do desde cualquier pantalla de Admin */}
      {usaEos && <CrearEosHost />}

      {/* Clave temporal: el mismo bloqueo que en el espacio de clientes, también aquí */}
      <ForcePasswordChangeModal />
    </Layout>
  )
}
