import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      }],
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // Estándar de diseño: los colores salen de src/styles/theme.ts y los
    // errores del servidor se muestran con mensajeDeError(). Todas las pantallas
    // ya están migradas, así que un color escrito a mano rompe la revisión.
    files: ['src/pages/**/*.{ts,tsx}', 'src/layouts/**/*.{ts,tsx}', 'src/components/**/*.{ts,tsx}'],
    ignores: [
      'src/components/ui/**',
      '**/*.test.{ts,tsx}',
      // Paleta de las gráficas: define sus tonos de gris una sola vez.
      'src/components/dashboard/graficas/colores.ts',
      // Documentos del cliente (facturas impresas, correos): sus colores son
      // los que el cliente elige y se guardan, no colores de la pantalla.
      'src/components/Print/**',
      'src/pages/configuracion/PlantillasImpresionPage.tsx',
      'src/pages/configuracion/PlantillasCorreoPage.tsx',
    ],
    rules: {
      'no-restricted-syntax': ['error',
        {
          selector: 'Literal[value=/^#[0-9a-fA-F]{3,8}$/]',
          message: 'Color escrito a mano: usa un token de src/styles/theme.ts.',
        },
        {
          // Colores dentro de un valor de CSS: '1px solid #e5e7eb', 'linear-gradient(#fff, #000)'.
          selector: 'Literal[value=/(solid|dashed|dotted|double|gradient\\(|shadow)[^\'"]*#[0-9a-fA-F]{3,8}\\b/]',
          message: 'Color escrito a mano dentro de un valor de CSS: usa `${colors.…}` del tema.',
        },
        {
          selector: 'TemplateElement[value.raw=/(solid|dashed|dotted|double|gradient\\(|shadow)[^`]*#[0-9a-fA-F]{3,8}\\b/]',
          message: 'Color escrito a mano dentro de un valor de CSS: usa `${colors.…}` del tema.',
        },
        {
          selector: "CatchClause CallExpression[callee.object.name='message'][callee.property.name='error'] > Literal.arguments:first-child",
          message: 'Error con texto fijo: usa mensajeDeError(err, \'No se pudo …\') de components/ui.',
        },
      ],
    },
  },
])
