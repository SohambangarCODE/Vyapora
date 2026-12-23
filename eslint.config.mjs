import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/.expo/**', 'apps/mobile/**', '**/database.types.ts'] },
  ...tseslint.configs.recommended,
);
