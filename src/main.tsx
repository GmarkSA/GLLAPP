import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ConfigProvider } from 'antd'
import esES from 'antd/locale/es_ES'
import dayjs from 'dayjs'
import 'dayjs/locale/es'
import * as Sentry from '@sentry/react'
import App from './App'
import { colors, radius, shadow } from './styles/theme'
import './index.css'

dayjs.locale('es')

// Cuando Vercel despliega una nueva versión, los chunks con hash viejo ya no existen.
// Vite emite este evento al fallar un import dinámico → recargamos para obtener el HTML nuevo.
window.addEventListener('vite:preloadError', () => {
  window.location.reload()
})

if (import.meta.env.VITE_SENTRY_DSN) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.MODE,
    // El commit con el que se construyó: es lo que permite que Sentry señale el
    // cambio que introdujo un error, con el repositorio conectado.
    release: __COMMIT__,
    tracesSampleRate: 0.1,
    integrations: [Sentry.browserTracingIntegration()],
  })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ConfigProvider
        locale={esES}
        theme={{
          token: {
            /* Los valores salen de styles/theme.ts: ningún color se repite aquí. */
            colorPrimary:          colors.action,
            colorLink:             colors.actionText,
            colorLinkHover:        colors.actionTextHover,
            colorSuccess:          colors.success,
            colorWarning:          colors.accent,
            colorError:            colors.danger,
            colorInfo:             colors.action,
            colorText:             colors.ink,
            colorTextSecondary:    colors.muted,
            colorTextTertiary:     colors.muted2,
            borderRadius:          radius.lg,
            borderRadiusLG:        radius.lg,
            borderRadiusSM:        radius.sm,
            fontFamily:            "'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif",
            fontSize:              14,
            fontSizeLG:            16,
            lineHeight:            1.6,
            colorBgContainer:      colors.surface,
            colorBgLayout:         colors.bg,
            colorBorder:           colors.border,
            colorBorderSecondary:  'rgba(10,10,10,0.05)',
            boxShadow:             shadow.rest,
            boxShadowSecondary:    shadow.hover,
            motion:                true,
          },
          components: {
            /* El botón principal va en cian oscuro (contraste 4.7:1 con texto blanco). */
            Button:     { borderRadius: radius.md, controlHeight: 36, fontWeight: 500, colorPrimary: colors.actionText, colorPrimaryHover: colors.actionTextHover, colorPrimaryActive: colors.actionTextHover },
            Input:      { borderRadius: radius.sm, controlHeight: 36 },
            Select:     { borderRadius: radius.sm, controlHeight: 36 },
            DatePicker: { borderRadius: radius.sm, controlHeight: 36 },
            Table: {
              borderRadius:  radius.lg,
              headerBg:      colors.neutralSoft,
              headerColor:   colors.inkSoft,
              rowHoverBg:    colors.rowHover,
            },
            Card:   { borderRadius: radius.lg, paddingLG: 20 },
            Menu:   { itemBorderRadius: radius.md, subMenuItemBorderRadius: radius.sm },
            Tag:    { borderRadius: 20 },
            Badge:  { colorPrimary: colors.danger },
            Checkbox: { colorBorder: colors.inkSoft },
          },
        }}
      >
        <App />
      </ConfigProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
