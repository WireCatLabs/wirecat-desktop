import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import * as v from "valibot"
import { expect, it } from "vitest"
import seed from "../../scripts/sandbox-seed/agency/digests.json"
import { ReportSchema } from "./digest-schemas"

const dir = join(__dirname, "../../scripts/sandbox-seed/agency")

it.each(seed.days.map((day) => [day.days_ago, day]))("the agency digest of %i days ago reads as a report", (_, day) => {
  const result = v.safeParse(ReportSchema, { ...day.report, date: "2026-12-04" })
  expect(result.issues ?? []).toEqual([])
})

// burobiz.ai writes Russian without the letter, so the screenshots must not show it either.
it.each(readdirSync(dir).filter((f) => f.endsWith(".json")))("%s has no letter yo", (file) => {
  expect(readFileSync(join(dir, file), "utf8")).not.toMatch(/[ёЁ]/)
})
