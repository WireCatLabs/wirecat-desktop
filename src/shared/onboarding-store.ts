import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import { BASE_TOOLS, furthest, STEPS, type StepId } from "@/domain/onboarding-flow"
import { nameCoveringSurface } from "@/shared/nav"
import { safeStorage } from "@/shared/safe-storage"

export { STEPS, type StepId }

/** Absent on the first start; "later" when the owner postponed it, "done" once finished. */
type Status = "new" | "later" | "done"

/** Where the owner said WireCat runs: here, or a WireCat Box reached over SSH (Settings keeps its address). */
export type Where = "here" | "box"

type OnboardingState = {
  status: Status
  open: boolean
  step: StepId
  /** The furthest step opened, kept across starts as a hint for where to resume. */
  reached: StepId
  /** The setup is reading the computer to decide where to open; no step shows meanwhile. */
  resuming: boolean
  /** Starts with the base set checked; the owner may untick it. */
  chosen: string[]
  where: Where
  /** The box address whose tools were just listed; the setup can open the Tools page on it only then. */
  box: string | null
  go(step: StepId): void
  toggle(id: string): void
  runsOn(where: Where): void
  boxAnswered(box: string | null): void
  later(): void
  finish(): void
  reopen(step?: StepId): void
  hide(): void
}

export const useOnboarding = create<OnboardingState>()(
  persist(
    (set) => ({
      status: "new",
      open: true,
      step: "welcome",
      reached: "welcome",
      resuming: false,
      chosen: [...BASE_TOOLS],
      where: "here",
      box: null,
      go: (step) => set((s) => ({ step, reached: furthest(s.reached, step), resuming: false })),
      toggle: (id) =>
        set((s) => ({ chosen: s.chosen.includes(id) ? s.chosen.filter((c) => c !== id) : [...s.chosen, id] })),
      runsOn: (where) => set({ where, box: null }),
      boxAnswered: (box) => set({ box }),
      later: () => set((s) => ({ status: s.status === "done" ? "done" : "later", open: false, resuming: false })),
      finish: () => set({ status: "done", open: false, resuming: false }),
      reopen: (step) =>
        set((s) => ({
          open: true,
          step: step ?? s.step,
          reached: furthest(s.reached, step ?? s.step),
          resuming: false,
        })),
      hide: () => set({ open: false, resuming: false }),
    }),
    {
      name: "wirecat.onboarding",
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({ status: s.status, reached: s.reached }),
      merge: (persisted, current) => {
        const saved = persisted as { status?: Status; reached?: StepId } | undefined
        const status = saved?.status ?? "new"
        const reached = STEPS.find((s) => s === saved?.reached) ?? "welcome"
        // A setup not finished opens where the computer stands, not where it was left (`resume.ts`).
        return { ...current, status, reached, open: status === "new", resuming: status === "new" }
      },
    },
  ),
)

nameCoveringSurface(() => (useOnboarding.getState().open ? "the first-run setup" : null))
