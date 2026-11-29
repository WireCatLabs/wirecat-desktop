import { Keyboard, RotateCcw } from "lucide-react"
import { useId, useState } from "react"
import { shortcutLabel, shortcutOf } from "@/domain/quick-search"
import { useMessages } from "@/i18n"
import { platform } from "@/platform/bridge"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { CopyField } from "@/ui/CopyField"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { SectionTitle } from "@/ui/SectionTitle"
import { Switch } from "@/ui/Switch"
import { DEFAULT_SHORTCUT, useGlobalShortcutStore } from "./global-shortcut"
import { shortcutMessages } from "./messages-shortcut"

/** Settings: the system-wide shortcut that opens quick search, changed by pressing it, or turned off. */
export function GlobalShortcutSetting() {
  const m = useMessages(shortcutMessages)
  const mac = platform.os === "macos"
  const { shortcut, answer, error, busy, set } = useGlobalShortcutStore()
  const [recording, setRecording] = useState(false)
  const [hint, setHint] = useState(false)
  const head = useId()
  const switchId = useId()
  const chosen = shortcut ?? DEFAULT_SHORTCUT
  const keys = shortcutLabel(chosen, mac)
  const inApp = mac ? "⌘K / ⌘/" : "Ctrl+K / Ctrl+/"

  return (
    <section aria-labelledby={head} className="flex flex-col gap-3">
      <div>
        <SectionTitle as="h3" id={head}>
          {m.heading}
        </SectionTitle>
        <p className="mt-1 max-w-[70ch] text-[0.9rem] text-ink-soft">{m.intro(inApp)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Switch
          id={switchId}
          checked={shortcut !== null}
          disabled={busy}
          onChange={(on) => void set(on ? DEFAULT_SHORTCUT : null)}
        />
        <label htmlFor={switchId} className="font-medium">
          {m.switchLabel}
        </label>
      </div>
      {shortcut === null ? (
        <p className="text-[0.9rem] text-ink-soft">{m.off}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {recording ? (
            <input
              // biome-ignore lint/a11y/noAutofocus: the owner just pressed Change and the next key is the shortcut
              autoFocus
              readOnly
              aria-label={m.recording}
              placeholder={m.recording}
              onBlur={() => setRecording(false)}
              onKeyDown={(e) => {
                e.preventDefault()
                e.stopPropagation()
                if (e.key === "Escape") return setRecording(false)
                const next = shortcutOf(e.nativeEvent, mac)
                setHint(next === null && !/^(Control|Alt|Shift|Meta|OS)/.test(e.code))
                if (!next) return
                setRecording(false)
                void set(next)
              }}
              className="h-8 w-[22rem] max-w-full rounded-control border border-brand bg-app px-2.5 text-[0.9rem] text-ink placeholder:text-ink-dim"
            />
          ) : (
            <span className="font-mono text-[0.95rem] text-ink">{m.current(keys)}</span>
          )}
          <Button
            size="sm"
            variant="secondary"
            icon={<Keyboard className="size-4" aria-hidden />}
            disabled={busy || recording}
            onClick={() => {
              setHint(false)
              setRecording(true)
            }}
          >
            {m.change}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCcw className="size-4" strokeWidth={1.8} aria-hidden />}
            disabled={busy || chosen === DEFAULT_SHORTCUT}
            onClick={() => void set(DEFAULT_SHORTCUT)}
          >
            {m.reset}
          </Button>
        </div>
      )}
      <Collapse open={hint && recording}>
        <p className="text-[0.85rem] text-warn-ink">{m.needsModifier}</p>
      </Collapse>
      <Collapse open={error !== null}>
        <ErrorNotice inline raw={error}>
          {m.refused}
        </ErrorNotice>
      </Collapse>
      <Collapse open={answer?.kind === "unsupported"}>
        {answer?.kind === "unsupported" && (
          <div className="flex max-w-[44rem] flex-col gap-2">
            <p className="text-[0.9rem] text-ink-soft">{m.wayland}</p>
            <CopyField value={answer.command} label={m.wayland} />
          </div>
        )}
      </Collapse>
    </section>
  )
}
