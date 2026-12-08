import { useEffect, useRef, type ReactNode } from 'react'

/** A modal built on the native <dialog> element. Escape calls `onClose`. */
export function Dialog({
  open,
  title,
  onClose,
  children,
  className
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className={
        className ??
        'm-auto w-[460px] rounded-xl border border-default bg-surface-raised p-6 text-primary shadow-xl backdrop:bg-black/40'
      }
    >
      {open && (
        <>
          <h2 className="text-title font-semibold">{title}</h2>
          {children}
        </>
      )}
    </dialog>
  )
}
