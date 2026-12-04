import { Component, type ReactNode } from 'react'

type Props = {
  /** 子の描画中にエラーが投げられたときに代わりに表示するもの */
  fallback: ReactNode
  /** 通常時に表示する中身 */
  children: ReactNode
  /** この値が変わるとエラー状態を解除して `children` を描画し直す（取得条件を渡すなど） */
  resetKey?: unknown
}

type State = {
  /** 子でエラーが起きて `fallback` を表示中か */
  hasError: boolean
  /** 前回の描画で受け取った `resetKey`（変化の検出用） */
  resetKey: unknown
}

/**
 * 子の描画中に投げられたエラーを受け止め、`fallback` を表示するエラーバウンダリー。
 *
 * 状態を持つ class コンポーネントなので、純粋な部品だけを置く `src/components/` ではなくここに置く。
 *
 * `Suspense` と組み合わせて、データ取得の失敗をその場所だけで扱うのに使う（例: `PostFeed`、
 * `_authenticated` レイアウトの右カラム）。`resetKey` が変わるまではエラー表示のままになる。
 *
 * @example
 * ```tsx
 * <ErrorBoundary resetKey={JSON.stringify(query)} fallback={<p>読み込みに失敗しました</p>}>
 *   <Suspense fallback={<Spinner size="lg" />}>
 *     <PostList query={query} />
 *   </Suspense>
 * </ErrorBoundary>
 * ```
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false, resetKey: this.props.resetKey }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  static getDerivedStateFromProps(props: Props, state: State) {
    return props.resetKey === state.resetKey ? null : { hasError: false, resetKey: props.resetKey }
  }

  override render() {
    return this.state.hasError ? this.props.fallback : this.props.children
  }
}
