import { create } from "zustand"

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
