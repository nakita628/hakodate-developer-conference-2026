/**
 * 生成物の `./client`（API を呼ぶ型付きの hono クライアント）を再エクスポートする。
 *
 * 手で書いたファイルだが消さない。生成された `src/hooks/index.ts` が `import { client } from '../lib'` と
 * ディレクトリから読み込むため。hono-takibi の設定では、この import 先を変えられない。
 */
export * from './client'
