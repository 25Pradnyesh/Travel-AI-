import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores(['.next/**', 'out/**', 'build/**', 'next-env.d.ts']),
  {
    files: ['scripts/*.js'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  // Keep existing violations visible while enforcing these rules on new files.
  {
    files: ['app/api/waitlist/route.ts', 'app/waitlist/WaitlistClient.tsx', 'components/WaitlistSection.tsx'],
    rules: { '@typescript-eslint/no-explicit-any': 'warn' },
  },
  {
    files: ['app/qr/page.tsx', 'components/DemoVideoSection.tsx', 'components/HeroSlideshow.tsx'],
    rules: { 'react-hooks/set-state-in-effect': 'warn' },
  },
]);
