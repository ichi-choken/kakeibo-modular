import globals from 'globals';

export default [
  { ignores: ['dist/'] },
  {
    files: ['src/js/**/*.js'],
    languageOptions: { globals: { ...globals.browser, Chart: 'readonly' } },
  },
  {
    files: ['scripts/**', 'tests/**', '*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // 分割で壊れやすいもの（未定義の参照・import した値への代入・重複）だけをエラーにする
    rules: {
      'no-undef': 'error',
      'no-import-assign': 'error',
      'no-const-assign': 'error',
      'no-redeclare': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
    },
  },
];
