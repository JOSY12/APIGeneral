import globals from 'globals'
export default [
  { ignores: ['node_modules/**', '.local/**', 'coverage/**'] },
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: globals.node },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-unreachable': 'error',
      'no-dupe-args': 'error',
      'no-dupe-keys': 'error',
      'valid-typeof': 'error'
    }
  },
  {
    files: ['public/dashboard/*.js'],
    languageOptions: { globals: globals.browser }
  }
]
