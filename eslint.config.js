import js from '@eslint/js'
import globals from 'globals'

export default [
  { ignores: ['dist/**', 'MyGame/**', '.verification/**', 'playwright-report/**', 'test-results/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    rules: { 'no-empty': ['error', { allowEmptyCatch: true }] },
  },
  { files: ['*.js', 'test/**/*.js'], languageOptions: { globals: globals.node } },
  { files: ['src/**/*.js', 'test/browser/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['public/**/*.js'], languageOptions: { globals: globals.serviceworker } },
]
