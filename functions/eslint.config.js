
/**
 * Natural Labs OS
 * Enterprise Operations System
 *
 * Backend — ESLint Configuration
 */

import js from '@eslint/js';
import globals from 'globals';

export default [

  {
    ignores: [
      'node_modules/**',
      'coverage/**',
    ],
  },

  js.configs.recommended,

  {
    files: ['**/*.js'],

    languageOptions: {
      ecmaVersion: 'latest',

      sourceType: 'module',

      globals: {
        ...globals.nodeBuiltin,
      },
    },

    rules: {
      'no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
        },
      ],

      'no-var': 'error',

      'prefer-const': 'error',

      'eqeqeq': ['error', 'always'],
    },
  },

];
