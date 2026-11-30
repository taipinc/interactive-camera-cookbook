import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'playwright-report', 'test-results'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  // Student-facing source (copied into generated sketches): plain functions only, no classes,
  // arrow functions, imports or exports, and only the p5 names listed here.
  {
    files: ['src/pixels/**/*.js', 'src/shaders/**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 2021,
      sourceType: 'script',
      globals: {},
    },
    rules: {
      'no-unused-vars': ['error', { vars: 'local' }],
      'no-restricted-syntax': [
        'error',
        { selector: 'ArrowFunctionExpression', message: 'Use a plain function (student style).' },
        { selector: 'ClassDeclaration, ClassExpression', message: 'No classes (student style).' },
        {
          selector: 'ImportDeclaration, ExportNamedDeclaration, ExportDefaultDeclaration',
          message: 'Source files are copied as text: no imports or exports.',
        },
        {
          selector: 'Program > :not(FunctionDeclaration)',
          message: 'Only one function declaration per file.',
        },
      ],
    },
  },
  {
    // Keep in sync with PIXEL_HELPERS in src/engine/compile.ts.
    files: ['src/pixels/**/*.js'],
    languageOptions: {
      globals: Object.fromEntries(
        [
          'floor',
          'round',
          'ceil',
          'abs',
          'min',
          'max',
          'constrain',
          'map',
          'lerp',
          'sqrt',
          'pow',
          'dist',
          'exp',
          'sin',
          'cos',
          'radians',
        ].map((n) => [n, 'readonly']),
      ),
    },
  },
  {
    files: ['src/shaders/**/*.js'],
    languageOptions: {
      globals: Object.fromEntries(
        [
          'uniformFloat',
          'filterColor',
          'getTexture',
          'mix',
          'clamp',
          'smoothstep',
          'step',
          'floor',
          'fract',
          'abs',
          'min',
          'max',
          'sin',
          'cos',
          'length',
          'dot',
          'exp',
          'round',
          'radians',
          'mod',
          'vec2',
        ].map((n) => [n, 'readonly']),
      ),
    },
  },
  {
    files: ['*.config.{js,ts}', 'tests/e2e/**/*.ts'],
    languageOptions: { globals: globals.node },
    rules: {
      // Browser tests reach into the page's debug hooks, which have no types.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  prettier,
);
