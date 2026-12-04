import { type RefObject, useEffect, useState } from "react"
import { reducedMotion } from "./motion"

const CLOSE_MS = 150

/**
 * A panel that drops from a top-bar button: a click outside or Escape closes it (Escape gives the focus back to the
 * button), and tabbing past its last item closes it rather than leave it open behind the focus. Returns whether it is
 * still mounted: after closing it stays while it fades out, so it does not vanish (rule 9).
 */
export function usePopover(
  open: boolean,
  close: () => void,
  root: RefObject<HTMLElement | null>,
  trigger: RefObject<HTMLElement | null>,
): boolean {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  useEffect(() => {
    if (open) return
    const t = setTimeout(() => setMounted(false), reducedMotion() ? 0 : CLOSE_MS)
    return () => clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      close()
      trigger.current?.focus()
    }
    const onFocusOut = (e: FocusEvent) => {
      if (e.relatedTarget && !root.current?.contains(e.relatedTarget as Node)) close()
    }
    const el = root.current
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    el?.addEventListener("focusout", onFocusOut)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
      el?.removeEventListener("focusout", onFocusOut)
    }
  }, [open, close, root, trigger])

  return mounted
}
