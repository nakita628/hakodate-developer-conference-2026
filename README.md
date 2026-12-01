# hakodate-developer-conference-2026

## 開発の立ち上げ

```sh
pnpm install
cp .env.example .env  # ローカル開発用の値が入っている（そのまま起動できる）
pnpm generate        # src/db/schema.ts から drizzle/ にマイグレーションを生成
pnpm local:migrate   # ローカルの D1 にマイグレーションを適用
pnpm dev             # http://localhost:8787
```

- ローカルの D1 / R2 は `.cloudflare/state` に作られる。
- `.env` の `CLOUDFLARE_*` はリモートの D1 を操作するときだけ使う。ローカルで動かすだけならダミーのままでよい。