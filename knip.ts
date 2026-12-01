// knip（https://knip.dev）の設定。使われていないファイル・export・依存を見つける。
//
// 方針（knip のベストプラクティスに沿う）:
// - entry / project は最小限にし、Vite・Vitest・Playwright・TanStack Router・Drizzle・Prisma などは
//   プラグインが自動で entry を足すのに任せる。
// - `ignore` は使わない。knip が見えない場所から読まれるものは、entry に足すか compiler で見えるようにする。
//   それでも足りないものだけ ignoreDependencies / ignoreBinaries / ignoreIssues に、理由を添えて書く。
// - `!` を付けたものは production モード（`pnpm knip --production`）でも対象にする。テストや設定ファイルは付けない。
// - 設定のヒント（不要な entry など）はエラーにして、設定が古くならないようにする。

import type { KnipConfig } from 'knip'

export default {
  $schema: 'https://unpkg.com/knip@6/schema.json',
  entry: [
    // Worker の入口。cloudflare.config.ts の `entrypoint` が文字列で指すので、knip からは見えない。
    'src/index.ts!',
    // ファイルベースのルート。TanStack Router のプラグインが src/routeTree.gen.ts に集めて読むが、
    // その生成物は .gitignore に入っていて knip からは見えない。
    'src/routes/**/*.tsx!',
    // ツールが名前で読む設定ファイル（knip にプラグインがない）。
    // cf と @cloudflare/vite-plugin が読む Worker の設定
    'cloudflare.config.ts',
    // hono-takibi（`pnpm exec hono-takibi`）が読むコード生成の設定
    'hono-takibi.config.ts',
    // tspconfig.yaml の `typespeclint/recommended` が読む TypeSpec の lint 設定
    'typespeclint.config.ts',
    // API の契約。`import "..."` を下の compiler で読み、TypeSpec ライブラリの依存を追う。
    'main.tsp',
    // index.html の `<link rel="stylesheet">` で読まれる。`@import` を下の compiler で読む。
    'src/style.css!',
  ],
  project: ['src/**/*.{ts,tsx,css}!', 'e2e/**/*.ts', 'lint/**/*.{js,ts}', '*.{ts,tsp,prisma}'],
  compilers: {
    // TypeSpec の `import "@typespec/http";` を、knip が読める ES の import に変える。
    tsp: (text: string) =>
      Array.from(text.matchAll(/^import\s+"([^"]+)";/gmu), (match) => `import '${match[1]}'`).join(
        '\n',
      ),
    // CSS の `@import 'tailwindcss';` を ES の import に変える（Tailwind v4 は CSS から読み込む）。
    css: (text: string) =>
      Array.from(
        text.matchAll(/@import\s+['"]([^'"]+)['"]/gu),
        (match) => `import '${match[1]}'`,
      ).join('\n'),
  },
  // schema.prisma の `generator { provider = "hekireki-drizzle" }` から `prisma generate` が呼ぶ。
  // .prisma のジェネレータは knip から見えない。
  ignoreDependencies: ['hekireki'],
  // hono-takibi が main.tsp から生成するファイル。契約のすべてを export するのが仕様なので、
  // 使っていない export は報告しない（ファイル自体が使われていないことや依存は、引き続き調べる）。
  ignoreIssues: {
    'src/api/routes/index.ts': ['exports', 'types'],
    'src/hooks/index.ts': ['exports', 'types'],
  },
  treatConfigHintsAsErrors: true,
} satisfies KnipConfig
