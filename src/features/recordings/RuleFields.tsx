import { useQuery } from "@tanstack/react-query"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { type ReactNode, useId } from "react"
import { useMessages } from "@/i18n"
import type { Destination, Step } from "@/platform/recordings-schemas"
import { profilesQuery } from "@/shared/query"
import { useTools } from "@/shared/tools-store"
import { Button } from "@/ui/Button"
import { Combobox } from "@/ui/Combobox"
import { cx } from "@/ui/cx"
import { fieldClass } from "@/ui/field"
import { Select } from "@/ui/Select"
import {
  type Address,
  CRM_TOOLS,
  catalogId,
  type Draft,
  EXAMPLE,
  type ModelChoice,
  modelChoice,
  newPlace,
  OUTPUTS,
  PLACES,
  type Place,
  PROVIDERS,
  replaced,
  rowKey,
  SOURCE_TOOLS,
} from "./draft"
import { recordingsMessages } from "./messages"
import { useRecordings } from "./store"

type Change = (patch: Partial<Draft>) => void
const input = cx(fieldClass, "selectable")

export function Group({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-medium">{title}</legend>
      {help && <p className="-mt-1 text-[0.85rem] text-ink-soft">{help}</p>}
      {children}
    </fieldset>
  )
}

function Row({ children, onRemove, label }: { children: ReactNode; onRemove: () => void; label: string }) {
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-control border border-line px-3 py-2">
      {children}
      <Button
        size="sm"
        variant="ghost"
        aria-label={label}
        icon={<Trash2 className="size-4" aria-hidden />}
        onClick={onRemove}
      />
    </div>
  )
}

function Field({ label, children, wide }: { label: string; children: (id: string) => ReactNode; wide?: boolean }) {
  const id = useId()
  return (
    <div className={cx("flex min-w-[9rem] flex-col gap-[0.3rem]", wide && "min-w-[16rem] flex-1")}>
      <label htmlFor={id} className="text-[0.85rem] text-ink-dim">
        {label}
      </label>
      {children(id)}
    </div>
  )
}

/** A profile is typed or picked from the tool's own list; none is ever chosen for the owner. */
function ProfileField({ tool, value, onChange }: { tool: string; value: string; onChange: (v: string) => void }) {
  const m = useMessages(recordingsMessages)
  const id = catalogId(tool)
  const installed = useTools((s) => (s.installs[id]?.length ?? 0) > 0)
  const profiles = useQuery({ ...profilesQuery(id), enabled: installed })
  const options = (profiles.data ?? []).map((p) => p.name)
  return (
    <Field label={m.profile}>
      {(fid) => <Combobox id={fid} value={value} onChange={onChange} options={options} className="font-mono" />}
    </Field>
  )
}

export function Sources({ draft, change }: { draft: Draft; change: Change }) {
  const m = useMessages(recordingsMessages)
  const set = (i: number, patch: Partial<Draft["sources"][number]>) =>
    change({ sources: draft.sources.map((s, j) => (j === i ? replaced(s, { ...s, ...patch }) : s)) })
  return (
    <Group title={m.sources} help={m.sourcesHelp}>
      {draft.sources.map((s, i) => (
        <Row
          key={rowKey(s)}
          label={m.remove}
          onRemove={() => change({ sources: draft.sources.filter((_, j) => j !== i) })}
        >
          <Field label={m.tool}>
            {(id) => (
              <Select
                id={id}
                value={s.tool}
                onChange={(tool) => set(i, { tool, profile: "" })}
                options={[...new Set([...SOURCE_TOOLS, s.tool])]
                  .filter(Boolean)
                  .map((t) => ({ value: t, label: m.tools[t as keyof typeof m.tools] ?? t }))}
                placeholder={m.chooseTool}
              />
            )}
          </Field>
          <ProfileField tool={s.tool} value={s.profile} onChange={(profile) => set(i, { profile })} />
        </Row>
      ))}
      <div>
        <Button
          size="sm"
          icon={<Plus className="size-4" aria-hidden />}
          onClick={() => change({ sources: [...draft.sources, { tool: "", profile: "" }] })}
        >
          {m.addSource}
        </Button>
      </div>
    </Group>
  )
}

export function Steps({
  draft,
  change,
  onEditPrompt,
}: {
  draft: Draft
  change: Change
  onEditPrompt: (name: string | null) => void
}) {
  const m = useMessages(recordingsMessages)
  const prompts = useRecordings((s) => s.prompts)
  const names = [...new Set((prompts ?? []).map((p) => p.key.replace(/^prompt\//, "")))]
  const set = (i: number, patch: Partial<Step>) =>
    change({ steps: draft.steps.map((s, j) => (j === i ? replaced(s, { ...s, ...patch }) : s)) })
  const setModel = (i: number, choice: ModelChoice) =>
    set(i, { model: choice === "address" ? { provider: "openai", model: "" } : choice })
  return (
    <Group title={m.stepsTitle} help={m.stepsHelp}>
      {draft.steps.map((s, i) => {
        const address = typeof s.model === "object" ? (s.model as Address) : null
        const setAddress = (patch: Partial<Address>) => address && set(i, { model: { ...address, ...patch } })
        return (
          <Row
            key={rowKey(s)}
            label={m.remove}
            onRemove={() => change({ steps: draft.steps.filter((_, j) => j !== i) })}
          >
            <Field label={m.stepId}>
              {(id) => (
                <input
                  id={id}
                  value={s.id}
                  onChange={(e) => set(i, { id: e.target.value })}
                  className={cx(input, "w-[8rem] font-mono")}
                />
              )}
            </Field>
            <Field label={m.prompt}>
              {(id) => (
                <div className="flex items-center gap-1">
                  <Select
                    id={id}
                    value={s.prompt}
                    onChange={(prompt) => set(i, { prompt })}
                    options={[...new Set([...names, s.prompt])].filter(Boolean).map((p) => ({ value: p, label: p }))}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={m.editPrompt(s.prompt)}
                    icon={<Pencil className="size-4" aria-hidden />}
                    onClick={() => onEditPrompt(s.prompt)}
                  />
                </div>
              )}
            </Field>
            <Field label={m.modelLabel}>
              {(id) => (
                <Select<ModelChoice>
                  id={id}
                  value={modelChoice(s.model)}
                  onChange={(c) => setModel(i, c)}
                  options={(["default", "agent", "address"] as const).map((c) => ({ value: c, label: m.models[c] }))}
                />
              )}
            </Field>
            <Field label={m.output}>
              {(id) => (
                <Select
                  id={id}
                  value={s.output}
                  onChange={(output) => set(i, { output })}
                  options={OUTPUTS.map((o) => ({ value: o, label: m.outputs[o] }))}
                />
              )}
            </Field>
            {address && (
              <div className="flex w-full flex-wrap gap-2">
                <Field label={m.provider}>
                  {(id) => (
                    <Select
                      id={id}
                      value={address.provider}
                      onChange={(provider) => setAddress({ provider })}
                      options={PROVIDERS.map((p) => ({ value: p, label: p }))}
                    />
                  )}
                </Field>
                <Field label={m.baseUrl} wide>
                  {(id) => (
                    <input
                      id={id}
                      type="url"
                      placeholder={EXAMPLE.address}
                      value={address.base_url ?? ""}
                      onChange={(e) => setAddress({ base_url: e.target.value })}
                      className={cx(input, "font-mono")}
                    />
                  )}
                </Field>
                <Field label={m.modelName}>
                  {(id) => (
                    <input
                      id={id}
                      value={address.model}
                      onChange={(e) => setAddress({ model: e.target.value })}
                      className={cx(input, "font-mono")}
                    />
                  )}
                </Field>
              </div>
            )}
          </Row>
        )
      })}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          icon={<Plus className="size-4" aria-hidden />}
          onClick={() =>
            change({
              steps: [
                ...draft.steps,
                { id: `step-${draft.steps.length + 1}`, prompt: "", model: "default", output: "text" },
              ],
            })
          }
        >
          {m.addStep}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={<Plus className="size-4" aria-hidden />}
          onClick={() => onEditPrompt(null)}
        >
          {m.newPrompt}
        </Button>
      </div>
    </Group>
  )
}

export function Places({ draft, change }: { draft: Draft; change: Change }) {
  const m = useMessages(recordingsMessages)
  const stepIds = draft.steps.map((s) => s.id).filter(Boolean)
  const set = (i: number, patch: Partial<Destination>) =>
    change({ deliver: draft.deliver.map((d, j) => (j === i ? replaced(d, { ...d, ...patch }) : d)) })
  const stepOptions = [{ value: "", label: m.none }, ...stepIds.map((s) => ({ value: s, label: s }))]
  return (
    <Group title={m.sendTo} help={m.sendToHelp}>
      {draft.deliver.map((d, i) => (
        <Row
          key={rowKey(d)}
          label={m.remove}
          onRemove={() => change({ deliver: draft.deliver.filter((_, j) => j !== i) })}
        >
          <span className="w-full text-[0.9rem] font-medium">{m.placeNames[d.to as Place] ?? d.to}</span>
          {d.to === "wirecat" && <p className="text-[0.85rem] text-ink-soft">{m.wirecatHelp}</p>}
          {d.to === "crm" && (
            <>
              <Field label={m.crm}>
                {(id) => (
                  <Select
                    id={id}
                    value={d.tool ?? ""}
                    placeholder={m.chooseTool}
                    onChange={(tool) => set(i, { tool, profile: "" })}
                    options={CRM_TOOLS.map((t) => ({ value: t, label: m.tools[t] }))}
                  />
                )}
              </Field>
              <ProfileField tool={d.tool ?? ""} value={d.profile ?? ""} onChange={(profile) => set(i, { profile })} />
              <Field label={m.on}>
                {(id) => (
                  <Select
                    id={id}
                    value={d.on ?? "contact"}
                    onChange={(on) => set(i, { on })}
                    options={(["contact", "contact+deal"] as const).map((o) => ({ value: o, label: m.ons[o] }))}
                  />
                )}
              </Field>
              <Field label={m.comment}>
                {(id) => (
                  <Select
                    id={id}
                    value={d.comment ?? ""}
                    onChange={(comment) => set(i, { comment: comment || undefined })}
                    options={stepOptions}
                  />
                )}
              </Field>
              <Field label={m.tasks}>
                {(id) => (
                  <Select
                    id={id}
                    value={d.tasks ?? ""}
                    onChange={(tasks) => set(i, { tasks: tasks || undefined })}
                    options={stepOptions}
                  />
                )}
              </Field>
            </>
          )}
          {d.to === "notion" && (
            <>
              <ProfileField tool="notion" value={d.profile ?? ""} onChange={(profile) => set(i, { profile })} />
              <Field label={m.notionParent} wide>
                {(id) => (
                  <input
                    id={id}
                    placeholder={EXAMPLE.notion}
                    value={d.parent ?? ""}
                    onChange={(e) => set(i, { parent: e.target.value })}
                    className={cx(input, "font-mono")}
                  />
                )}
              </Field>
            </>
          )}
          {d.to === "folder" && (
            <>
              <Field label={m.folder} wide>
                {(id) => (
                  <input
                    id={id}
                    placeholder={EXAMPLE.folder}
                    value={d.path ?? ""}
                    onChange={(e) => set(i, { path: e.target.value })}
                    className={cx(input, "font-mono")}
                  />
                )}
              </Field>
              <Field label={m.format}>
                {(id) => (
                  <Select
                    id={id}
                    value={d.format ?? "markdown"}
                    onChange={(format) => set(i, { format })}
                    options={(["markdown", "obsidian"] as const).map((f) => ({ value: f, label: m.formats[f] }))}
                  />
                )}
              </Field>
            </>
          )}
        </Row>
      ))}
      <div className="max-w-[16rem]">
        <Select<Place | "">
          aria-label={m.addPlace}
          value=""
          placeholder={m.addPlace}
          onChange={(to) => to && change({ deliver: [...draft.deliver, newPlace(to)] })}
          options={PLACES.map((p) => ({ value: p, label: m.placeNames[p] }))}
        />
      </div>
    </Group>
  )
}
