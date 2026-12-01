import * as Dialog from '@radix-ui/react-dialog'
import { IoCloseSharp } from 'react-icons/io5'

/**
 * 画面中央に表示するモーダルダイアログ（Radix UI の Dialog）。
 *
 * 右上の閉じるボタン・背景のクリック・Escape キーで閉じようとすると `onClose` が呼ばれる。
 * 開閉の状態は呼び出し側が持つ（制御コンポーネント）。フォーカスの閉じ込めは Radix が行う。
 *
 * @example
 * ```tsx
 * <Modal open={open} onClose={() => setOpen(false)} title="プロフィールを編集">
 *   <form>...</form>
 * </Modal>
 * ```
 */
export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  /** 開いているか */
  open: boolean
  /** ユーザーが閉じようとしたときに呼ばれる。ここで `open` を `false` にする */
  onClose: () => void
  /** 見出し。ダイアログの名前としてスクリーンリーダーにも読まれる */
  title: string
  /** ダイアログの中身 */
  children: React.ReactNode
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-gray-700 bg-black p-6 shadow-xl focus:outline-none"
        >
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-lg font-bold">{title}</Dialog.Title>
            <Dialog.Close aria-label="閉じる" className="rounded-full p-1 hover:bg-white/10">
              <IoCloseSharp className="h-5 w-5" />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
