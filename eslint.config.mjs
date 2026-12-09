// React Hook & TypeScript engineering correctness gate.
//
// Enforces React Hook rules (`rules-of-hooks`, `exhaustive-deps`), explicit type-only imports
// (`@typescript-eslint/consistent-type-imports` so Metro/esbuild elide type imports cleanly),
// zero `any` escapes (`@typescript-eslint/no-explicit-any`), and structured logging discipline
// (`no-console` allowing only `console.warn` / `console.error`).
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

const parser = {
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true }, sourceType: 'module' },
  },
}

export default [
  {
    ignores: ['node_modules/**', 'ios/**', 'android/**', 'dist/**', '.expo/**', 'coverage/**'],
  },
  {
    files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
    ...parser,
    plugins: { '@typescript-eslint': tseslint.plugin, 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports', disallowTypeAnnotations: false },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['tests/**/*.{ts,tsx}'],
    ...parser,
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports', disallowTypeAnnotations: false },
      ],
    },
  },
]
