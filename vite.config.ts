import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite-plus'

import { preset } from './lint/preset'

export default defineConfig(({ mode }) => ({
  // lint/（この preset と自作ルール）は lint の対象から外し、整形だけする。
  // 自作ルールは型のない AST を扱う素の JS なので、src 向けの型のルールに合わない。
  // .pnpmfile.cjs も pnpm が読む素の CommonJS なので同じ扱いにする。
  ...preset({ tailwind: true, lintIgnore: ['lint/**', '.pnpmfile.cjs'] }),
  plugins: [
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    // `vp test` は mode が `test` になる。Cloudflare プラグインは Vitest の dev サーバーと
    // 共存できない（「There is already a server associated with the config.」で落ちる）ため、
    // 純粋関数だけを対象にするユニットテストでは外す。
    // ローカルの D1 / R2 の保存先。`pnpm local:migrate`（`cf d1 migrations apply --persist-to`）と
    // 同じ場所を指すことで、マイグレーションを当てた DB を dev サーバーがそのまま使う。
    // E2E（`--mode e2e`）は開発用のデータを汚さないよう別の場所を使う。
    ...(mode === 'test'
      ? []
      : [
          cloudflare({
            persistState: {
              path: mode === 'e2e' ? '.cloudflare/e2e-state' : '.cloudflare/state',
            },
          }),
        ]),
  ],
  resolve: { tsconfigPaths: true },
  // e2e/*.spec.ts は Playwright のテストなので Vitest の対象から外す
  test: { include: ['src/**/*.test.{ts,tsx}'] },
}))
