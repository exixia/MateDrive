import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'

const EE_IMPORT_RESTRICTION = {
  patterns: [
    {
      group: ['@/ee', '@/ee/*', 'ee', 'ee/*', './ee', './ee/*', '../ee', '../ee/*', '**/ee', '**/ee/*'],
      message:
        'MIT core files must not import from ee/. Route extensions through lib/pro-bridge.ts and components/ProSlot.tsx.',
    },
  ],
}

const eslintConfig = [
  ...nextCoreWebVitals,
  {
    ignores: ['.next/**', '.open-next/**', '.wrangler/**', 'node_modules/**', 'public/sw.js'],
  },
  // Open Core 强制隔离规则：严禁 MIT 开源核心直接依赖商业目录 ee/
  {
    files: ['**/*.{ts,tsx,js,jsx,mjs,cjs}'],
    ignores: ['ee/**', 'lib/pro-server-registry.ts', 'lib/pro-client-registry.ts'],
    rules: {
      'no-restricted-imports': ['error', EE_IMPORT_RESTRICTION],
    },
  },
]

export default eslintConfig
