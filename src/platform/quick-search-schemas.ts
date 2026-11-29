import * as v from "valibot"

/** `global_shortcut_set`'s answer (`src-tauri/src/quick_search.rs`): what the system-wide shortcut is now. */
export const ShortcutAnswerSchema = v.variant("kind", [
  v.object({ kind: v.literal("on"), shortcut: v.string() }),
  v.object({ kind: v.literal("off") }),
  /** A Wayland session: no app may take a key system-wide; a shortcut in the system's settings runs `command`. */
  v.object({ kind: v.literal("unsupported"), command: v.string() }),
])
export type ShortcutAnswer = v.InferOutput<typeof ShortcutAnswerSchema>
