import { useEffect, useId, useState } from "react"
import { useLang, useMessages } from "@/i18n"
import type { OwnerProfile } from "@/platform/bindings"
import { platform } from "@/platform/bridge"
import { Button } from "@/ui/Button"
import { cx } from "@/ui/cx"
import { ErrorNotice } from "@/ui/ErrorNotice"
import { invalidBorder, useFieldError } from "@/ui/FieldError"
import { fieldClass } from "@/ui/field"
import { SectionTitle } from "@/ui/SectionTitle"
import { refusalText, useOwnerWrite } from "./api"
import { yourDataMessages } from "./messages"
import { AboutField, card, Saved } from "./parts"

/** The owner's name and the text about him, saved together; the text's revision guards an edit made elsewhere. */
export function AboutYou({ profile, children }: { profile: OwnerProfile; children: React.ReactNode }) {
  const m = useMessages(yourDataMessages)
  const lang = useLang()
  const titleId = useId()
  const nameId = useId()
  const savedName = profile.name ?? ""
  const savedText = profile.about?.text ?? ""
  const [name, setName] = useState(savedName)
  const [text, setText] = useState(savedText)
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new read replaces the drafts only when wcat's text changed
  useEffect(() => {
    setName(savedName)
    setText(savedText)
  }, [savedName, savedText, profile.about?.revision])
  const save = useOwnerWrite(platform.ownerUpdate)
  const nameProblem = name.trim() === "" ? m.nameEmpty : null
  const need = useFieldError(nameId, { live: { problem: nameProblem } })
  const changed = name.trim() !== savedName || (!profile.about?.truncated && text !== savedText)

  const onSave = () => {
    if (nameProblem) return need.fail()
    if (!changed) return need.fail(m.unchanged)
    save.mutate({
      ...(name.trim() === savedName ? {} : { name: name.trim() }),
      ...(text === savedText || profile.about?.truncated ? {} : { text, revision: profile.about?.revision ?? null }),
    })
  }

  return (
    <section aria-labelledby={titleId} className={card}>
      <SectionTitle id={titleId}>{m.you}</SectionTitle>
      <label htmlFor={nameId} className="flex max-w-[28rem] flex-col gap-1 text-[0.9rem] text-ink-soft">
        {m.name}
        <input
          id={nameId}
          {...need.field}
          value={name}
          autoComplete="name"
          onChange={(e) => setName(e.target.value)}
          className={cx(fieldClass, invalidBorder)}
        />
      </label>
      {need.hint}
      <AboutField
        label={m.about}
        hint={m.aboutHint}
        value={text}
        onChange={setText}
        truncated={profile.about?.truncated ?? false}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="primary" busy={save.isPending} onClick={onSave}>
          {save.isPending ? m.saving : m.save}
        </Button>
        <Saved shown={save.isSuccess && !changed} />
      </div>
      {save.error && <ErrorNotice inline>{m.failed(refusalText(lang, save.error))}</ErrorNotice>}
      {children}
    </section>
  )
}
