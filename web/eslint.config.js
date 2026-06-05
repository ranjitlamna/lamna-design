import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

/** Files that legitimately export components + registry helpers / lazy route stubs. */
const REACT_REFRESH_OFF = [
  'src/App.tsx',
  'src/routes/RequireAuth.tsx',
  'src/components/collab/**/*',
  'src/components/floor-plan/tools/**/*',
  'src/components/layout/PortalSwitcher.tsx',
  'src/components/preview3d/Preview3D.tsx',
  'src/components/share/**/*',
  'src/components/workspace/OnboardingTour.tsx',
  'src/components/workspace/dock/**/*',
  'src/components/workspace/mfg/**/*',
];

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-unused-expressions': [
        'error',
        { allowShortCircuit: true, allowTernary: true },
      ],
    },
  },
  {
    files: REACT_REFRESH_OFF,
    rules: { 'react-refresh/only-export-components': 'off' },
  }
);
