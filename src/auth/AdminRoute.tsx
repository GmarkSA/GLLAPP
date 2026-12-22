import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Spin } from 'antd'
import { useAuthStore } from '../store/authStore'
import { inicioAdmin, nivelAdmin, puedeAbrirRutaAdmin } from './accesoAdmin'

/**
 * Guarda de las rutas del área Admin interna (ver accesoAdmin.ts).
 *   · Sin sesión → /login.
 *   · Usuario de un cliente (sin nivel Admin) → /dashboard, como siempre.
 *   · Staff que pide una ruta que sus caps no abren → su inicio de Admin.
 */
export function AdminRoute({ children }: { children: ReactNode }) {
  const { user, isAuthenticated, isLoading } = useAuthStore()
  const { pathname } = useLocation()
  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
        <Spin size="large" />
      </div>
    )
  }
  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (!nivelAdmin(user)) return <Navigate to="/dashboard" replace />
  if (!puedeAbrirRutaAdmin(user, pathname)) return <Navigate to={inicioAdmin(user) ?? '/dashboard'} replace />
  return <>{children}</>
}

/** /admin lleva al panel de plataforma (Super Admin) o al inicio del staff. */
export function AdminIndex() {
  const user = useAuthStore(s => s.user)
  return <Navigate to={inicioAdmin(user) ?? '/dashboard'} replace />
}
