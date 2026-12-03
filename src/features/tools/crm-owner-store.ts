import { create } from "zustand"
import { openToolAt } from "@/shared/go-tool"

/** The account row whose "who you are" panel is open, as `tool:profile`: a failed sync opens it from the row's sync. */
export const useOwnerPanel = create<{
  open: string | null
  show(tool: string, profile: string): void
  hide(): void
}>()((set) => ({
  open: null,
  show: (tool, profile) => set({ open: `${tool}:${profile}` }),
  hide: () => set({ open: null }),
}))

/** The panel lives in the tool's account row, so a sync that failed on another page (Clients) goes there first. */
export function openOwnerPanel(tool: string, profile: string) {
  openToolAt(tool, "accounts")
  useOwnerPanel.getState().show(tool, profile)
}
