import { create } from "zustand"
import { platform } from "@/platform/bridge"
import type { Speech, SpeechChoice, SpeechKeyRemoved } from "@/platform/recordings-schemas"
import { errorText as message } from "@/shared/errors"

type Busy = "save" | "unset" | "key" | "unkey"

type SpeechState = {
  /** null until wcat answers. */
  answer: Speech | null
  /** wcat's refusal of the read: `ai.setting-invalid` has its own fix, anything else is shown as it came. */
  error: string | null
  busy: Busy | null
  /** wcat's refusal of the last change: a reason the page words, or wcat's own words. */
  actionError: string | null
  /** wcat's answer to the last Remove the key: where it removed a copy from, and what may remain. */
  removal: SpeechKeyRemoved | null
  load(): Promise<void>
  set(choice: SpeechChoice): Promise<boolean>
  unset(): Promise<boolean>
  keySet(key: string): Promise<boolean>
  keyRemove(): Promise<boolean>
}

/** wcat's shared transcription setting, as wcat reports it; every change is wcat's own command. */
export const useSpeech = create<SpeechState>((set, get) => {
  const run = async (busy: Busy, work: () => Promise<void>) => {
    if (get().busy) return false
    set({ busy, actionError: null, removal: null })
    try {
      await work()
      return true
    } catch (e) {
      set({ actionError: message(e) })
      return false
    } finally {
      set({ busy: null })
    }
  }
  const ready = (setting: Extract<Speech, { state: "ready" }>["setting"]) =>
    set({ answer: { state: "ready", setting }, error: null })
  const origin = () => {
    const a = get().answer
    return a?.state === "ready" ? a.setting.origin : null
  }
  return {
    answer: null,
    error: null,
    busy: null,
    actionError: null,
    removal: null,
    async load() {
      set({ error: null })
      try {
        set({ answer: await platform.speechStatus() })
      } catch (e) {
        set({ error: message(e) })
      }
    },
    set: (choice) => run("save", async () => ready(await platform.speechSet(choice))),
    unset: (): Promise<boolean> => run("unset", async () => ready(await platform.speechUnset())),
    keySet: (key) =>
      run("key", async () => {
        const at = origin()
        if (!at) return
        await platform.speechKeySet(at, key)
        await get().load()
      }),
    keyRemove: () =>
      run("unkey", async () => {
        const at = origin()
        if (!at) return
        const removal = await platform.speechKeyRemove(at)
        await get().load()
        set({ removal })
      }),
  }
})
