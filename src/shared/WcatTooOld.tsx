import { ToolNeeded } from "./ToolNeeded"
import { useTools } from "./tools-store"

/** The first wcat the Companies page, a company's page and a person's deals read with (business.rs `COMPANIES`). */
const COMPANIES_WCAT = "3.10.14"

/** A read inside a dialog that the installed wcat refused as too old, with the update one click away. */
export function WcatTooOld({ onGo }: { onGo: () => void }) {
  const version = useTools((s) => s.installs.memo?.[0]?.version ?? null)
  return <ToolNeeded inline gap={{ kind: "old", tool: "memo", version, need: COMPANIES_WCAT }} onGo={onGo} />
}
