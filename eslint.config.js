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
    // errores del servidor se muestran con mensajeDeError(). Empieza como aviso;
    // pasa a error cuando todas las pantallas estén migradas.
    files: ['src/pages/**/*.{ts,tsx}', 'src/layouts/**/*.{ts,tsx}', 'src/components/**/*.{ts,tsx}'],
    ignores: ['src/components/ui/**', '**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['warn',
        {
          selector: 'Literal[value=/^#[0-9a-fA-F]{3,8}$/]',
          message: 'Color escrito a mano: usa un token de src/styles/theme.ts.',
        },
        {
          selector: "CatchClause CallExpression[callee.object.name='message'][callee.property.name='error'] > Literal.arguments:first-child",
          message: 'Error con texto fijo: usa mensajeDeError(err, \'No se pudo …\') de components/ui.',
        },
      ],
    },
  },
])
