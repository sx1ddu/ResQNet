const js = require('@eslint/js');
const importPlugin = require('eslint-plugin-import');

module.exports = [
  { ignores: ['node_modules/**', 'coverage/**', 'scripts/migrations/**'] },
  js.configs.recommended,
  {
    files: ['src/**/*.js', 'scripts/**/*.js'],
    plugins: {
      import: importPlugin,
    },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        require: 'readonly',
        module: 'readonly',
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        fetch: 'readonly',
        AbortController: 'readonly',
        AbortSignal: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
      },
    },
    rules: {
      'import/named': 'error',
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        require: 'readonly',
        module: 'readonly',
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        fetch: 'readonly',
        AbortController: 'readonly',
        URL: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['src/domain/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: ['express', 'mongoose', 'socket.io', '**/application/**', '**/adapters/**', '**/http/**'],
        },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'process', property: 'env', message: 'Read config instead of process.env outside config/env.js' },
      ],
    },
  },
  {
    files: ['src/application/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: ['express', 'socket.io', '**/http/**', '**/realtime/**'],
        },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'process', property: 'env', message: 'Read config instead of process.env outside config/env.js' },
      ],
    },
  },
  {
    files: ['src/http/controllers/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: ['**/persistence/models/**', 'mongoose'],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[object.name='req'][property.name=/^(body|query|params)$/]",
          message: 'Use req.valid instead of raw req.body/query/params',
        },
      ],
    },
  },
];
