import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { InferResponseType } from 'hono/client'
import { useId, useOptimistic, useState, useTransition } from 'react'
import toast from 'react-hot-toast'
import { BiRepost } from 'react-icons/bi'
import {
  FaBookmark,
  FaHeart,
  FaRegBookmark,
  FaRegComment,
  FaRegHeart,
  FaTrash,
} from 'react-icons/fa'

import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui/Spinner'
import {
  getPostsKey,
  useSuspenseAuthMe,
  useDeletePostsPostId,
  useDeletePostsPostIdBookmark,
  useDeletePostsPostIdLike,
  useDeletePostsPostIdRepost,
  usePutPostsPostIdBookmark,
  usePutPostsPostIdLike,
  usePutPostsPostIdRepost,
} from '@/hooks'
import type { client } from '@/lib'

import { CommentSection } from './CommentSection'
import { LinkEmbed } from './LinkEmbed'
import { MENTION_RE } from './MentionSuggestions'
import { formatPostDate } from './postDate'

/** `GET /api/posts` が返すポスト 1 件の型（投稿者・リポスト / いいね / ブックマークの状態を含む） */
type Post = InferResponseType<typeof client.posts.$get, 200>['items'][number]

// URL として扱うのは ASCII の範囲だけ。日本語の文章は URL の直後に空白を挟まず続くことが多いので、
// 全角文字に出会ったところで URL を打ち切る。
const URL_RE = /https?:\/\/[^\s<>"')\P{ASCII}]+/gu

/**
 * 本文中の URL を取り出す。URL の直後によく書かれる句読点（「https://example.com.」の末尾の「.」など）は
 * URL の一部ではないので取り除く。
 *
 * @param text - ポスト本文
 * @returns URL と、本文の中での位置（`start` から `end` の手前まで）。出てきた順
 *
 * @example
 * ```ts
 * readLinks('見て https://example.com.') // => [{ url: 'https://example.com', start: 3, end: 22 }]
 * ```
 */
function readLinks(text: string) {
  return [...text.matchAll(URL_RE)].map((match) => {
    const url = match[0].replace(/[.,;:!?]+$/u, '')
    return { url, start: match.index, end: match.index + url.length }
  })
}

/**
 * 本文中のメンション（`@ユーザー名`）のうち、サーバーがメンションとして記録したもの（`post.mentions`）を取り出す。
 * 存在しないユーザー名や、URL の中に書かれた `@…` は取り出さない（素の文字のまま残る）。
 *
 * @param text - ポスト本文
 * @param mentions - このポストでメンションされたユーザー（`post.mentions`）
 * @param links - 本文中の URL（readLinks の結果）。この範囲に入っている `@…` は URL の一部として扱う
 * @returns リンク先のユーザー名（登録したときの表記）と、本文の中での位置（`start` から `end` の手前まで）。出てきた順
 *
 * @example
 * ```ts
 * readMentions('@Alice と @nobody へ', [{ username: 'alice' }], [])
 * // => [{ username: 'alice', start: 0, end: 6 }]
 * ```
 */
function readMentions(
  text: string,
  mentions: readonly { readonly username: string }[],
  links: ReturnType<typeof readLinks>,
) {
  const usernameByKey = new Map(
    mentions.map((user) => [user.username.toLowerCase(), user.username]),
  )
  return [...text.matchAll(MENTION_RE)].flatMap((match) => {
    const username = usernameByKey.get((match[1] ?? '').toLowerCase())
    const start = match.index
    const end = start + match[0].length
    if (username === undefined || links.some((link) => start < link.end && link.start < end)) {
      return []
    }
    return [{ username, start, end }]
  })
}

/**
 * 本文中の URL とメンションをリンクに置き換えた React ノードの配列を返す。
 * URL は新しいタブで開く外部リンクに、メンションはそのユーザーのプロフィールへのリンクにする。
 *
 * @param text - ポスト本文
 * @param links - 本文中の URL（readLinks の結果）
 * @param mentions - 本文中のメンション（readMentions の結果。URL とは重ならない）
 * @returns 文字列とリンク要素が、本文の順に並んだ配列
 */
function renderText(
  text: string,
  links: ReturnType<typeof readLinks>,
  mentions: ReturnType<typeof readMentions>,
) {
  const parts = [
    ...links.map((link) => ({ ...link, kind: 'link' as const })),
    ...mentions.map((mention) => ({ ...mention, kind: 'mention' as const })),
  ].toSorted((a, b) => a.start - b.start)
  const nodes = parts.flatMap((part, index) => {
    const previousEnd = parts[index - 1]?.end ?? 0
    const before = part.start > previousEnd ? [text.slice(previousEnd, part.start)] : []
    return [
      ...before,
      part.kind === 'link' ? (
        <a
          key={part.start}
          href={part.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-400 hover:underline"
        >
          {part.url}
        </a>
      ) : (
        <Link
          key={part.start}
          to="/profile/$username"
          params={{ username: part.username }}
          className="text-sky-400 hover:underline"
        >
          {text.slice(part.start, part.end)}
        </Link>
      ),
    ]
  })
  const lastEnd = parts.at(-1)?.end ?? 0
  return lastEnd < text.length ? [...nodes, text.slice(lastEnd)] : nodes
}

/**
 * ポスト 1 件を表示する。投稿者のアイコン・名前・投稿日時、本文（URL はリンク化）、リンクカード
 * （本文中の URL 最大 3 件）、添付画像、コメント・リポスト・いいね・ブックマークのボタンを並べる。
 *
 * ユーザーができること:
 * - **コメント** — 吹き出しボタンでポストの下にコメント欄（{@link CommentSection}）を開閉する。件数はコメント数
 * - **リポスト / いいね / ブックマーク（と、それぞれの取り消し）** — 押した瞬間に色と件数を変える楽観的更新
 *   （`useOptimistic`）。失敗するとトランジションの終了とともに表示が元に戻り、エラーをトースト表示する。
 *   ブックマークは本人にしか見えないので件数は出さない
 * - **削除**（自分のポストのみ）— ゴミ箱ボタンで確認の {@link Modal} を開き、「削除」を押したときだけ
 *   削除する（取り消せない操作なので誤タップを防ぐ）。結果をトースト表示し、削除中はスピナーを出す
 * - アイコン・名前・「〜さんがリポストしました」から各ユーザーのプロフィールへ移動する
 *
 * データ: `useSuspenseAuthMe()`（`['auth', '/auth/me']`。先読み済み）で自分のポストかを判定する。
 * 削除・リポスト・いいね・ブックマークとその取り消しが成功すると `getPostsKey()`（`['posts']`）を無効化する。同じポストは
 * おすすめ・フォロー中・ブックマーク・プロフィールの複数の一覧（`['posts', '/posts', 'infinite', …]`）に出うるので、
 * 先頭の `['posts']` でまとめて取り直して表示を確定させる。
 *
 * ```mermaid
 * sequenceDiagram
 *   actor User as ユーザー
 *   participant Post
 *   participant API as PUT / DELETE /api/posts/:postId/repost
 *   participant QC as QueryClient
 *   User->>Post: リポストボタンを押す
 *   Post->>Post: setOptimisticRepost(!reposted)（色と件数を即座に変える）
 *   Post->>API: repost / unrepost.mutateAsync
 *   alt 成功
 *     API-->>Post: 200
 *     Post->>QC: invalidateQueries(getPostsKey())
 *     QC-->>Post: 新しい post（reposted / repostCount が確定）
 *   else 失敗
 *     API-->>Post: エラー
 *     Post-->>User: toast.error（トランジション終了で表示は元に戻る）
 *   end
 * ```
 *
 * @example
 * ```tsx
 * const now = new Date(dataUpdatedAt) // 一覧を取得した時刻
 * {posts.map((post) => <Post key={post.id} post={post} now={now} />)}
 * ```
 */
export function Post({
  post,
  now,
}: {
  /** 表示するポスト（`GET /api/posts` の 1 件）。`repostedBy` があれば「〜さんがリポストしました」を出す */
  post: Post
  /** 投稿日時の相対表記（「5分」など）の基準にする時刻。一覧を取得した時刻（`dataUpdatedAt`）を受け取る */
  now: Date
}) {
  const queryClient = useQueryClient()
  const { data: authUser } = useSuspenseAuthMe()

  const mutation = {
    onSuccess: () => queryClient.invalidateQueries({ queryKey: getPostsKey() }),
  }

  const deletePost = useDeletePostsPostId({ mutation })
  const repost = usePutPostsPostIdRepost({ mutation })
  const unrepost = useDeletePostsPostIdRepost({ mutation })
  const like = usePutPostsPostIdLike({ mutation })
  const unlike = useDeletePostsPostIdLike({ mutation })
  const bookmark = usePutPostsPostIdBookmark({ mutation })
  const unbookmark = useDeletePostsPostIdBookmark({ mutation })

  const [optimisticRepost, setOptimisticRepost] = useOptimistic(
    { reposted: post.reposted, repostCount: post.repostCount },
    (_state, nextReposted: boolean) => ({
      reposted: nextReposted,
      repostCount: post.repostCount + (nextReposted ? 1 : -1),
    }),
  )
  const [isReposting, startRepost] = useTransition()
  const [optimisticLike, setOptimisticLike] = useOptimistic(
    { liked: post.liked, likeCount: post.likeCount },
    (_state, nextLiked: boolean) => ({
      liked: nextLiked,
      likeCount: post.likeCount + (nextLiked ? 1 : -1),
    }),
  )
  const [isLiking, startLike] = useTransition()
  const [optimisticBookmarked, setOptimisticBookmarked] = useOptimistic(post.bookmarked)
  const [isBookmarking, startBookmark] = useTransition()
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const authorNameId = useId()

  const owner = post.author
  const isMyPost = authUser.id === owner.id
  const text = post.text ?? ''
  const links = readLinks(text)
  const embedUrls = [...new Set(links.map((link) => link.url))].slice(0, 3)

  return (
    <article
      aria-labelledby={authorNameId}
      className="flex items-start gap-2 border-b border-gray-700 p-4 motion-safe:animate-fade-in"
    >
      <Link to="/profile/$username" params={{ username: owner.username }} className="shrink-0">
        <Avatar src={owner.profileImg} alt={`${owner.fullName}のアイコン`} className="h-10 w-10" />
      </Link>

      <div className="flex min-w-0 flex-1 flex-col">
        {post.repostedBy !== undefined && (
          <span className="mb-1 flex items-center gap-2 text-xs font-bold text-gray-500">
            <BiRepost className="h-3 w-3" />
            <Link
              to="/profile/$username"
              params={{ username: post.repostedBy.username }}
              className="hover:underline"
            >
              {post.repostedBy.fullName}さんがリポストしました
            </Link>
          </span>
        )}
        <div className="flex min-w-0 items-center gap-2">
          <Link
            id={authorNameId}
            to="/profile/$username"
            params={{ username: owner.username }}
            className="min-w-0 truncate font-bold"
          >
            {owner.fullName}
          </Link>
          <span className="flex min-w-0 gap-1 text-sm whitespace-nowrap text-gray-500">
            <Link
              to="/profile/$username"
              params={{ username: owner.username }}
              className="min-w-0 truncate"
            >
              @{owner.username}
            </Link>
            <span>·</span>
            <time dateTime={post.createdAt}>{formatPostDate(post.createdAt, now)}</time>
          </span>
          {isMyPost && (
            <span className="flex flex-1 justify-end">
              {deletePost.isPending ? (
                <Spinner size="sm" />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setConfirmOpen(true)
                  }}
                  aria-label="ポストを削除"
                >
                  <FaTrash className="h-4 w-4 cursor-pointer hover:text-red-500" />
                </button>
              )}
              <Modal
                open={confirmOpen}
                onClose={() => {
                  setConfirmOpen(false)
                }}
                title="ポストを削除しますか？"
              >
                <p className="text-sm text-gray-500">この操作は取り消せません。</p>
                <div className="mt-6 flex justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setConfirmOpen(false)
                    }}
                  >
                    キャンセル
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setConfirmOpen(false)
                      // mutate の onSuccess はアンマウントされると呼ばれない。一覧の自動の取り直しで
                      // 削除の完了より先にこのポストが消えることがあるので、mutateAsync の結果でトーストを出す
                      void deletePost
                        .mutateAsync({ param: { postId: post.id } })
                        .then(() => toast.success('ポストを削除しました'))
                        .catch(() => toast.error('削除できませんでした'))
                    }}
                  >
                    削除
                  </Button>
                </div>
              </Modal>
            </span>
          )}
        </div>

        <div className="flex flex-col gap-3 overflow-hidden">
          {text !== '' && (
            <span className="[overflow-wrap:anywhere] whitespace-pre-wrap">
              {renderText(text, links, readMentions(text, post.mentions, links))}
            </span>
          )}
          {embedUrls.map((url) => (
            <LinkEmbed key={url} url={url} />
          ))}
          {post.img !== undefined && (
            <a
              href={post.img}
              target="_blank"
              rel="noreferrer"
              aria-label="添付画像を開く"
              className="w-fit"
            >
              <img
                src={post.img}
                alt=""
                className="h-80 cursor-pointer rounded-lg border border-gray-700 object-contain"
              />
            </a>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between">
          <button
            type="button"
            className="group flex cursor-pointer items-center gap-1"
            onClick={() => {
              setCommentsOpen((open) => !open)
            }}
            aria-label={`コメント（${post.commentCount}件）`}
            aria-expanded={commentsOpen}
          >
            <FaRegComment
              className={`h-4 w-4 group-hover:text-sky-400 ${
                commentsOpen ? 'text-sky-400' : 'text-gray-500'
              }`}
            />
            <span
              className={`text-sm group-hover:text-sky-400 ${
                commentsOpen ? 'text-sky-400' : 'text-gray-500'
              }`}
            >
              {post.commentCount}
            </span>
          </button>
          <button
            type="button"
            className="group flex cursor-pointer items-center gap-1"
            onClick={() => {
              startRepost(async () => {
                setOptimisticRepost(!post.reposted)
                try {
                  await (post.reposted ? unrepost : repost).mutateAsync({
                    param: { postId: post.id },
                  })
                } catch {
                  toast.error(
                    post.reposted ? 'リポストを取り消せませんでした' : 'リポストできませんでした',
                  )
                }
              })
            }}
            disabled={isReposting}
            aria-label={`リポスト（${optimisticRepost.repostCount}件）`}
            aria-pressed={optimisticRepost.reposted}
          >
            <BiRepost
              className={`h-4 w-4 group-hover:text-green-500 ${
                optimisticRepost.reposted ? 'text-green-500' : 'text-gray-500'
              }`}
            />
            <span
              className={`text-sm group-hover:text-green-500 ${
                optimisticRepost.reposted ? 'text-green-500' : 'text-gray-500'
              }`}
            >
              {optimisticRepost.repostCount}
            </span>
          </button>
          <button
            type="button"
            className="group flex cursor-pointer items-center gap-1"
            onClick={() => {
              startLike(async () => {
                setOptimisticLike(!post.liked)
                try {
                  await (post.liked ? unlike : like).mutateAsync({ param: { postId: post.id } })
                } catch {
                  toast.error(
                    post.liked ? 'いいねを取り消せませんでした' : 'いいねできませんでした',
                  )
                }
              })
            }}
            disabled={isLiking}
            aria-label={`いいね（${optimisticLike.likeCount}件）`}
            aria-pressed={optimisticLike.liked}
          >
            {optimisticLike.liked ? (
              <FaHeart className="h-4 w-4 text-pink-500" />
            ) : (
              <FaRegHeart className="h-4 w-4 text-gray-500 group-hover:text-pink-500" />
            )}
            <span
              className={`text-sm group-hover:text-pink-500 ${
                optimisticLike.liked ? 'text-pink-500' : 'text-gray-500'
              }`}
            >
              {optimisticLike.likeCount}
            </span>
          </button>
          <button
            type="button"
            className="group flex cursor-pointer items-center"
            onClick={() => {
              startBookmark(async () => {
                setOptimisticBookmarked(!post.bookmarked)
                try {
                  await (post.bookmarked ? unbookmark : bookmark).mutateAsync({
                    param: { postId: post.id },
                  })
                } catch {
                  toast.error(
                    post.bookmarked
                      ? 'ブックマークを外せませんでした'
                      : 'ブックマークできませんでした',
                  )
                }
              })
            }}
            disabled={isBookmarking}
            aria-label="ブックマーク"
            aria-pressed={optimisticBookmarked}
          >
            {optimisticBookmarked ? (
              <FaBookmark className="h-4 w-4 text-sky-500" />
            ) : (
              <FaRegBookmark className="h-4 w-4 text-gray-500 group-hover:text-sky-500" />
            )}
          </button>
        </div>
        {commentsOpen && <CommentSection postId={post.id} />}
      </div>
    </article>
  )
}
