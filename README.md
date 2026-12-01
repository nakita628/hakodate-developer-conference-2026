# hakodate-developer-conference-2026

## 開発の立ち上げ

```sh
pnpm install
cp .env.example .env  # ローカル開発用の値が入っている（そのまま起動できる）
pnpm generate        # src/db/schema.ts から drizzle/ にマイグレーションを生成
pnpm local:migrate   # ローカルの D1 にマイグレーションを適用
pnpm dev             # http://localhost:8787
```

## ドキュメント

https://nakita628.github.io/hakodate-developer-conference-2026/
