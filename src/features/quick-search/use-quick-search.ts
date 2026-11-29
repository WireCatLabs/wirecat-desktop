import { useEffect, useRef } from "react"
import { platform } from "@/platform/bridge"
import { useQuickSearch } from "./store"

/**
 * Ctrl+K and Ctrl+/ (Cmd on macOS) open the quick search inside the app, and the system-wide shortcut brings it up
 * from Rust. By key position, not by letter: on a Russian layout the K key types "л". Nothing opens while the
 * first-run setup covers the window; a press from outside then only brings the window forward.
 */
export function useQuickSearchKeys(ready: boolean) {
  const readyNow = useRef(ready)
  readyNow.current = ready
  useEffect(() => {
    const mac = platform.os === "macos"
    const onKey = (e: KeyboardEvent) => {
      const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
      if (!mod || e.altKey || e.shiftKey || (e.code !== "KeyK" && e.code !== "Slash")) return
      if (!readyNow.current) return
      e.preventDefault()
      useQuickSearch.getState().show()
    }
    window.addEventListener("keydown", onKey)
    let alive = true
    void platform.listenQuickSearch(() => {
      if (alive && readyNow.current) useQuickSearch.getState().show()
    })
    return () => {
      alive = false
      window.removeEventListener("keydown", onKey)
    }
  }, [])
}
