import { HardDrive, Send } from "lucide-react"
import { type FormEvent, useEffect, useId, useState } from "react"
import { hostOfOrigin } from "@/domain/ai-model"
import { REFUSED } from "@/domain/memory-add"
import { useMessages } from "@/i18n"
import type { SpeechSetting as Setting, SpeechKeyRemoved } from "@/platform/recordings-schemas"
import { ToolNeeded } from "@/shared/ToolNeeded"
import { AutoHeight } from "@/ui/AutoHeight"
import { Button } from "@/ui/Button"
import { Collapse } from "@/ui/Collapse"
import { cx } from "@/ui/cx"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { useFieldError } from "@/ui/FieldError"
import { fieldClass } from "@/ui/field"
import { noticeFrame } from "@/ui/notice"
import { SecretField } from "@/ui/SecretField"
import { SectionTitle } from "@/ui/SectionTitle"
import { Segmented } from "@/ui/Segmented"
import { Skeleton } from "@/ui/Skeleton"
import { useMemoGap } from "./memo-gap"
import { SPEECH_REASONS, type SpeechReason, speechMessages } from "./messages-speech"
import { useSpeech } from "./speech-store"

type Engine = Setting["engine"]
const ENGINES: readonly Engine[] = ["local", "openai"]
const INVALID = "ai.setting-invalid"
const OPENAI_URL = "https://api.openai.com/v1"
const DEFAULT_MODEL = "gpt-transcribe"

const worded = (e: string | null): e is SpeechReason => (SPEECH_REASONS as readonly string[]).includes(e ?? "")

/** Settings, "Transcription": the one engine every tool transcribes recordings with, and the key for its address. */
export function SpeechSetting() {
  const m = useMessages(speechMessages)
  const { memo, gap } = useMemoGap()
  const head = useId()
  if (!memo && !gap) return null
  return (
    <section id="transcription" aria-labelledby={head} className="flex scroll-mt-4 flex-col gap-3">
      <div>
        <SectionTitle as="h3" id={head}>
          {m.heading}
        </SectionTitle>
        <p className="mt-1 max-w-[70ch] text-[0.9rem] text-ink-soft">{m.intro}</p>
      </div>
      {memo ? <SpeechBody /> : gap && <ToolNeeded gap={gap} inline />}
    </section>
  )
}

function SpeechBody() {
  const m = useMessages(speechMessages)
  const answer = useSpeech((s) => s.answer)
  const error = useSpeech((s) => s.error)
  const busy = useSpeech((s) => s.busy)
  const actionError = useSpeech((s) => s.actionError)

  useEffect(() => {
    void useSpeech.getState().load()
    return () => useSpeech.setState({ actionError: null, removal: null })
  }, [])

  if (error === INVALID)
    return (
      <div className="flex max-w-[44rem] flex-col gap-2">
        <ErrorNotice
          inline
          action={
            <Button size="sm" busy={busy === "unset"} onClick={() => void useSpeech.getState().unset()}>
              {m.clear}
            </Button>
          }
        >
          {m.reasons[INVALID]}
        </ErrorNotice>
        {actionError && <ErrorNotice inline>{worded(actionError) ? m.reasons[actionError] : actionError}</ErrorNotice>}
      </div>
    )
  if (error)
    return (
      <ErrorNotice raw={error} inline>
        {m.readFailed}
      </ErrorNotice>
    )
  if (answer === null)
    return (
      <div className="flex max-w-[44rem] flex-col gap-3">
        <Skeleton className="h-[2rem] w-full max-w-[20rem]" label={m.looking} />
        <Skeleton chars={60} />
      </div>
    )
  if (answer.state === "old")
    return <ToolNeeded gap={{ kind: "old", tool: "memo", version: answer.version, need: answer.need }} inline />
  return <SpeechForm saved={answer.setting} />
}

function SpeechForm({ saved }: { saved: Setting }) {
  const m = useMessages(speechMessages)
  const busy = useSpeech((s) => s.busy)
  const actionError = useSpeech((s) => s.actionError)
  const [engine, setEngine] = useState<Engine>(saved.engine)
  const [baseUrl, setBaseUrl] = useState(saved.addressFrom === "speech" ? (saved.baseUrl ?? "") : "")
  const [model, setModel] = useState(saved.model === DEFAULT_MODEL ? "" : (saved.model ?? ""))
  const [justSaved, setJustSaved] = useState(false)
  const urlId = useId()
  const modelId = useId()
  const badUrl = useFieldError(urlId)

  useEffect(() => {
    setEngine(saved.engine)
    setBaseUrl(saved.addressFrom === "speech" ? (saved.baseUrl ?? "") : "")
    setModel(saved.model === DEFAULT_MODEL ? "" : (saved.model ?? ""))
  }, [saved])

  useEffect(() => {
    if (actionError === "model.address-refused") badUrl.fail((lang) => speechMessages[lang].reasons[actionError])
  }, [actionError, badUrl.fail])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    badUrl.clear()
    setJustSaved(false)
    if (engine === "openai" && baseUrl.trim() && !/^https?:\/\/[^\s/]/i.test(baseUrl.trim()))
      return badUrl.fail((lang) => speechMessages[lang].reasons["model.address-refused"])
    const ok = await useSpeech.getState().set({
      engine,
      model: engine === "openai" ? model.trim() || null : null,
      baseUrl: engine === "openai" ? baseUrl.trim() || null : null,
    })
    setJustSaved(ok)
  }
  const host = hostOfOrigin(saved.origin)
  const fallback = saved.addressFrom === "ai-model" ? m.fromAiModel : m.fromOpenai

  return (
    <div className="flex max-w-[44rem] flex-col gap-[0.9rem]">
      <form onSubmit={save} className="flex flex-col gap-[0.9rem]" noValidate>
        <Where saved={saved} />
        <Segmented
          label={m.engine}
          size="md"
          value={engine}
          options={ENGINES.map((value) => ({ value, label: m.engines[value] }))}
          onChange={(next) => {
            setJustSaved(false)
            setEngine(next)
          }}
          disabled={busy !== null}
        />
        <AutoHeight swap={engine}>
          {engine === "local" ? (
            <p className="text-[0.9rem] text-ink-soft">{m.localLine}</p>
          ) : (
            <div className="flex flex-col gap-[0.9rem]">
              <p className="text-[0.9rem] text-ink-soft">{m.serviceLine}</p>
              <div className="flex flex-col gap-[0.3rem]">
                <label htmlFor={urlId} className="text-[0.9rem] text-ink-dim">
                  {m.baseUrl}
                </label>
                <input
                  id={urlId}
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={OPENAI_URL}
                  value={baseUrl}
                  onChange={(e) => {
                    badUrl.clear()
                    setBaseUrl(e.target.value)
                  }}
                  {...badUrl.field}
                  className={cx(fieldClass, "selectable font-mono", badUrl.error !== null && "border-bad")}
                />
                {badUrl.hint}
                <p className="text-[0.85rem] text-ink-soft">{m.baseUrlHelp(fallback)}</p>
              </div>
              <div className="flex max-w-[22rem] flex-col gap-[0.3rem]">
                <label htmlFor={modelId} className="text-[0.9rem] text-ink-dim">
                  {m.model}
                </label>
                <input
                  id={modelId}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={DEFAULT_MODEL}
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className={cx(fieldClass, "selectable font-mono")}
                />
                <p className="text-[0.85rem] text-ink-soft">{m.modelHelp}</p>
              </div>
            </div>
          )}
        </AutoHeight>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" variant="primary" busy={busy === "save"} disabled={busy !== null}>
            {m.save}
          </Button>
          {saved.chosen && (
            <Button
              size="sm"
              variant="ghost"
              title={m.clearHelp}
              busy={busy === "unset"}
              disabled={busy !== null}
              onClick={() => void useSpeech.getState().unset()}
            >
              {m.clear}
            </Button>
          )}
          {justSaved && !actionError && (
            <span role="status" className="text-[0.9rem] text-ink-soft">
              {m.saved}
            </span>
          )}
        </div>
        <Collapse open={actionError !== null && actionError !== "model.address-refused"}>
          {actionError && (
            <ErrorNotice
              inline
              action={
                actionError === INVALID ? (
                  <Button size="sm" onClick={() => void useSpeech.getState().unset()}>
                    {m.clear}
                  </Button>
                ) : undefined
              }
            >
              {worded(actionError) ? m.reasons[actionError] : actionError === REFUSED ? m.refused : actionError}
            </ErrorNotice>
          )}
        </Collapse>
      </form>
      <Collapse open={saved.engine === "openai" && saved.origin !== null}>
        {saved.origin && <SpeechKey saved={saved} host={host} />}
      </Collapse>
    </div>
  )
}

/** Where the audio goes now, as wcat says: the one fact the owner must not miss. */
function Where({ saved }: { saved: Setting }) {
  const m = useMessages(speechMessages)
  const host = hostOfOrigin(saved.origin)
  const Icon = saved.leavesComputer ? Send : HardDrive
  return (
    <div
      role="status"
      className={cx(
        "flex items-start gap-2 px-3 py-2 text-[0.92rem]",
        saved.leavesComputer ? noticeFrame("warn") : "rounded-rack border border-line",
      )}
    >
      <Icon
        className={cx("mt-[0.15rem] size-4 shrink-0", saved.leavesComputer ? "text-warn" : "text-ink-dim")}
        aria-hidden
      />
      <div className="flex flex-col gap-0.5">
        <span className="font-medium">{saved.leavesComputer ? m.leavesNow(host || "?") : m.staysNow}</span>
        {saved.leavesComputer && saved.baseUrl && saved.addressFrom && (
          <span className="selectable text-ink-soft">
            {m.usesAddress(saved.baseUrl, m.addressFrom[saved.addressFrom])}
          </span>
        )}
        {!saved.chosen && <span className="text-ink-soft">{m.defaultNote}</span>}
      </div>
    </div>
  )
}

function SpeechKey({ saved, host }: { saved: Setting; host: string }) {
  const m = useMessages(speechMessages)
  const busy = useSpeech((s) => s.busy)
  const removal = useSpeech((s) => s.removal)
  const [key, setKey] = useState("")
  const [stored, setStored] = useState(false)
  const keyId = useId()
  const help = useId()
  const empty = useFieldError(keyId)
  const source = saved.key.source as keyof typeof m.keySources | null
  const status =
    saved.key.stored === null
      ? m.keyUnknown
      : saved.key.stored
        ? m.keyStored(source && source in m.keySources ? m.keySources[source] : (saved.key.source ?? ""))
        : m.keyMissing

  const saveKey = async (e: FormEvent) => {
    e.preventDefault()
    setStored(false)
    if (!key.trim()) return empty.fail((lang) => speechMessages[lang].enterKey)
    const ok = await useSpeech.getState().keySet(key)
    if (ok) {
      setKey("")
      setStored(true)
    }
  }

  return (
    <form
      onSubmit={saveKey}
      noValidate
      className="flex flex-col gap-[0.6rem] rounded-control border border-line px-3 py-3"
    >
      <span className="font-medium">{m.keyHeading(host)}</span>
      <p className={cx("text-[0.9rem]", saved.key.stored === null ? "text-warn" : "text-ink-soft")}>{status}</p>
      <div className="flex flex-col gap-[0.3rem]">
        <label htmlFor={keyId} className="text-[0.9rem] text-ink-dim">
          {m.key}
        </label>
        <SecretField
          id={keyId}
          value={key}
          onChange={(k) => {
            empty.clear()
            setStored(false)
            setKey(k)
          }}
          showLabel={m.showKey}
          hideLabel={m.hideKey}
          describedBy={help}
          invalid={empty.error !== null}
          disabled={busy === "key"}
        />
        {empty.hint}
        <p id={help} className="text-[0.85rem] text-ink-soft">
          {m.keyHelp}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" busy={busy === "key"} disabled={busy !== null}>
          {m.saveKey}
        </Button>
        {saved.key.stored !== false && saved.key.source !== "environment" && (
          <Button
            size="sm"
            variant="danger"
            busy={busy === "unkey"}
            disabled={busy !== null}
            onClick={() => void useSpeech.getState().keyRemove()}
          >
            {m.removeKey}
          </Button>
        )}
        {stored && (
          <span role="status" className="text-[0.9rem] text-ink-soft">
            {m.keySaved}
          </span>
        )}
      </div>
      {removal && <KeyRemoval removal={removal} />}
    </form>
  )
}

/** What wcat removed and from where; a keyring that did not answer may still hold a copy, so the page says so. */
function KeyRemoval({ removal }: { removal: SpeechKeyRemoved }) {
  const m = useMessages(speechMessages)
  const places = removal.removedFrom.map((p) =>
    p in m.removedPlaces ? m.removedPlaces[p as keyof typeof m.removedPlaces] : p,
  )
  const lines = [
    !removal.removed ? m.removedNothing : places.length > 0 ? m.removedFrom(places.join(m.and)) : m.removed,
    !removal.keyringAnswered && m.keyringMayRemain,
    removal.stillFound && m.stillFound,
  ].filter((l): l is string => typeof l === "string")
  const warn = !removal.keyringAnswered || removal.stillFound
  return (
    <div role="status" className={cx("flex flex-col gap-1 text-[0.9rem]", warn ? "text-warn" : "text-ink-soft")}>
      {lines.map((l) => (
        <p key={l}>{l}</p>
      ))}
    </div>
  )
}
