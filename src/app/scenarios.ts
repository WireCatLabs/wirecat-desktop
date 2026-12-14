import { useSeen } from "@/app/badges"
import { findTool, syncNeedsProfile } from "@/domain/catalog"
import type { MailWay } from "@/domain/mail-signin"
import { useClients } from "@/features/clients"
import { greetOnArrival } from "@/features/guides"
import { useAddSource } from "@/features/memory"
import { useNotifications } from "@/features/notifications"
import { useSearch } from "@/features/search"
import { useSetupFlow } from "@/features/signin"
import { useTasks } from "@/features/tasks"
import { openOwnerPanel, useSync } from "@/features/tools"
import { platform } from "@/platform/bridge"
import { SAMPLE_PROMPTED } from "@/platform/mock-clients"
import { showcase, showcaseQuery } from "@/platform/mock-showcase"
import { MOCK_NOMATCH_QUERY } from "@/platform/mock-tasks"
import { useBotSignIn } from "@/shared/bot-signin-store"
import { openCompany } from "@/shared/company-open"
import { useNav } from "@/shared/nav"
import { STEPS, useOnboarding } from "@/shared/onboarding-store"
import { useOwnDialog } from "@/shared/own-dialog-store"
import { setPassword, useSignIn } from "@/shared/signin-store"
import { useTools } from "@/shared/tools-store"

// Browser-only: starts the install named in `?install=<tool>` so a review can capture the progress state.
// `?onboarding=off` hides the first-run setup for this load, so captures of other screens stay as they were;
// `?onboarding=<step>` opens it at that step; `?where=box` answers its first question with a WireCat Box.
// `?section=<id>` opens that page without a click, so a layout-shift measurement is not hidden by the browser's
// 500 ms grace period after input. `?crash=<section>` opens that section
// and breaks its render. `?signin=<tool>` starts that tool's in-window sign-in for a profile named personal; `?signin-plan=<tool>` opens it on its plan.
// Mail: `&signin-way=appPassword|browser` picks Gmail's way (the plan opens on the browser, a run on the app password), `&signin-address=<address>` fills the address.
// `?bot=<tool>` opens that tool's details and its bot dialog; `?bot-step=token` with a name, sales (`mock-bot.ts`).
// `?mcp=<tool>` and `?mcp-fail=<tool>` open that tool's details, where its MCP server section starts open.
// `?connect=<state>` opens tg's details at that step of the guide (`src/features/tools/connect-scenario.ts`).
// `?tasks=<state>` and `?view=table|board` open the Tasks page in that state (`src/platform/mock-tasks.ts`); `?task=<key>`
// opens that task's dialog there. `?clients=<state>`, `?kind=lead`, `?clients-view=table|board` and `?clients-map` open the Clients page
// (`src/platform/mock-clients.ts`).
// `?company=<ref>` opens that company's page over Clients › Companies (`src/platform/mock-companies.ts`).
// `?sync=<tool>` opens that tool's details and starts its sync for personal (`src/platform/mock-sync.ts`).
// `?memo=<state>` and `?memo-fail=<kind>` open memo's details at its first-run card (`src/platform/mock-notes-setup.ts`).
// `?harder=<state>` opens them at search harder (`src/platform/mock-search-harder.ts`); with `?search=memo`, Search.
// `?showcase` hides the setup, the Agents dot and the Clients stage dialog that opens by itself.
// `?own-review=<package>` opens Add your own tool reading that name (`src/platform/mock-community.ts`).
// `?tailscale=<state>` opens tg's, with the "MCP server (or connect web)" guide's Tailscale steps at that state (`src/platform/mock-tailscale.ts`); `?cloudflare=<state>` the same with the Cloudflare tunnel (`mock-cloudflare.ts`).
export async function runMockScenario() {
  if (platform.kind !== "mock") return
  const params = new URLSearchParams(window.location.search)
  if (showcase) {
    useOnboarding.getState().hide()
    useSeen.getState().see("agents")
    useClients.setState({ prompted: SAMPLE_PROMPTED })
  }
  if (params.has("add")) useNav.setState({ active: "memory" })
  if (params.get("add") === "open") useAddSource.setState({ open: true })
  if (params.get("guides") === "first") greetOnArrival()
  const crash = params.get("crash")
  if (crash) useNav.getState().go(crash)
  const onboarding = params.get("onboarding")
  if (onboarding === "off") useOnboarding.getState().hide()
  const section = params.get("section")
  if (section) useNav.getState().go(section)
  const step = STEPS.find((s) => s === onboarding)
  if (step) useOnboarding.getState().reopen(step)
  if (params.get("where") === "box") useOnboarding.getState().runsOn("box")
  const tasks = params.get("tasks")
  const view = params.get("view")
  if (tasks || view) {
    if (view === "board" || view === "table") useTasks.setState({ view })
    if (tasks === "nomatch") useTasks.setState({ query: MOCK_NOMATCH_QUERY })
    useNav.getState().go("tasks")
  }
  const clients = params.get("clients")
  const clientsMap = params.get("clients-map")
  const clientsView = params.get("clients-view")
  if (clients || clientsMap !== null || clientsView || params.get("kind") === "lead") {
    if (params.get("kind") === "lead") useClients.setState({ kind: "lead" })
    if (clientsMap !== null) useClients.setState({ mapOn: clientsMap })
    if (clientsView === "table" || clientsView === "board") useClients.setState({ view: clientsView })
    useNav.getState().go("clients")
  }
  const task = params.get("task")
  if (task) {
    useNav.getState().go("tasks")
    void useTasks.getState().openTask(task)
  }
  const company = params.get("company")
  if (company) openCompany(company)
  if (params.get("notifications") === "open") openBell()
  const ownReview = params.get("own-review")
  if (ownReview) {
    useNav.getState().go("tools")
    useOwnDialog.getState().show(null, ownReview)
  }
  const [signIn, signInMethod] = (params.get("signin") ?? "").split(":")
  const failing = params.get("signin-fail")?.split(":")
  const mailPlan = (fallback?: MailWay) => {
    const way = params.get("signin-way") ?? fallback
    if (way === "browser" || way === "appPassword") useSignIn.setState({ way })
    const address = params.get("signin-address")
    if (address) useSignIn.setState({ address })
  }
  // Bitrix24's steps up to the paste one, with a sample webhook pasted: `begin` then checks it as the button does.
  const bitrixAt = (step: "webhook" | "paste" | "app", paste: boolean) => {
    useSignIn.setState({ portal: "acme.bitrix24.ru", planStep: step })
    if (step === "app") useSignIn.setState({ method: "app", appId: "local.0123abcd.45678901" })
    if (paste) setPassword(step === "app" ? "sample0app0key" : "https://acme.bitrix24.ru/rest/12/sample0webhook0key/")
  }
  if (signIn === "bitrix" || failing?.[0] === "bitrix") {
    useSignIn.getState().start("bitrix", "personal")
    const app = signInMethod === "app" || failing?.[1]?.startsWith("app-")
    bitrixAt(app ? "app" : "paste", true)
    useSignIn.getState().begin()
  } else if (signIn) {
    useSignIn.getState().start(signIn, "personal")
    if (signInMethod) useSignIn.setState({ method: signInMethod })
    // A run started here has no Google client file to send, so Gmail's run is the app password's.
    mailPlan("appPassword")
    useSignIn.getState().begin()
    // A failure after the app password needs one typed on its step first.
    if (failing && useSignIn.getState().planStep === "password") {
      setPassword("abcd efgh ijkl mnop")
      useSignIn.getState().begin()
    }
  }
  if (failing?.length === 2 && failing[0] && failing[0] !== "bitrix" && !signIn) {
    useSignIn.getState().start(failing[0], "personal")
    useSignIn.getState().begin()
  }
  if (params.has("drive-folders") && !signIn) {
    useSignIn.getState().start("drive", "personal")
    useSignIn.getState().begin()
  }
  // A sample token, as if pasted: ydisk's sign-in reads it on stdin, so it is typed before the run starts.
  if (params.has("ydisk-folders") && !signIn) {
    useSignIn.getState().start("ydisk", "personal")
    setPassword("y0_sample-token")
    useSignIn.getState().begin()
  }
  // `?hubspot-owner=<state>` (`src/platform/mock-crm-owner.ts`): HubSpot's sign-in ends on the owner picker, or the
  // Tools page opens HubSpot's account with its owner panel (`chosen`) or a sync that needs an owner (`missing`).
  const hubspotOwner = params.get("hubspot-owner")
  if (hubspotOwner === "chosen" || hubspotOwner === "missing") {
    await useTools.getState().refresh()
    if (hubspotOwner === "chosen") openOwnerPanel("hubspot", "personal")
    else {
      useNav.getState().go("tools")
      useTools.setState({ expanded: "hubspot" })
      useSync.getState().start("hubspot", "personal")
    }
  } else if (hubspotOwner && !signIn) {
    await useTools.getState().refresh()
    useSignIn.getState().start("hubspot", "personal")
    if (hubspotOwner !== "unavailable") {
      await new Promise<void>((done) => {
        const stop = useSetupFlow.subscribe((flow) => {
          if (!flow.doc) return
          stop()
          done()
        })
      })
      useSetupFlow.getState().secret("token", "sample-service-key")
      void useSetupFlow.getState().next()
    }
  }
  // `?setup=pbx` or `?setup=amo`: the tool describes its own flow (`mock-setup.ts`). `&setup-step=<step>` walks to
  // that step with `&setup-answers=cdr_source:mysql,phone_region:ES+RU` (`+` makes a list); `check` goes on into the
  // run.
  const setup = params.get("setup")
  if (setup) {
    // No pbx release describes its flow yet, so the catalog names no version; this load stands for the one that does.
    const entry = findTool(setup)
    if (entry?.signIn) entry.signIn = { ...entry.signIn, setupFrom: "0.0.0" }
    await useTools.getState().refresh()
    useSignIn.getState().start(setup, "personal")
    const step = params.get("setup-step")
    if (step) {
      const answers = Object.fromEntries(
        (params.get("setup-answers") ?? "")
          .split(",")
          .filter(Boolean)
          .map((pair) => {
            const [key = "", value = ""] = pair.split(":")
            return [key, value.includes("+") ? value.split("+") : value]
          }),
      )
      await new Promise<void>((done) => {
        const stop = useSetupFlow.subscribe((flow) => {
          if (!flow.doc) return
          stop()
          done()
        })
      })
      const flow = useSetupFlow.getState()
      const run = flow.doc?.steps[step]?.kind === "run"
      const before = run ? Object.keys(flow.doc?.steps ?? {}).find((id) => flow.doc?.steps[id]?.next === step) : step
      flow.walkTo(before ?? step, answers)
      if (run) void useSetupFlow.getState().next()
    }
  }
  const [plan, planMethod] = (params.get("signin-plan") ?? "").split(":")
  if (plan) {
    // The plan reads the installed version, as for a mail-cli too old for WireCat's Google app.
    await useTools.getState().refresh()
    useSignIn.getState().start(plan, "personal")
    if (planMethod) useSignIn.setState({ method: planMethod })
    mailPlan()
    const b24Step = params.get("b24-step")
    if (plan === "bitrix" && (b24Step === "webhook" || b24Step === "paste" || b24Step === "app"))
      bitrixAt(b24Step, false)
  }
  const bot = params.get("bot") ?? params.get("bot-fail")
  if (bot) {
    const id = findTool(bot) ? bot : "tg"
    useNav.getState().go("tools")
    await useTools.getState().refresh()
    useTools.getState().toggle(id)
    useBotSignIn.getState().open(id)
    if (params.get("bot-step") === "token") useBotSignIn.getState().toToken("sales")
  }
  const mcp =
    params.get("mcp") ??
    params.get("mcp-fail") ??
    params.get("mcp-old") ??
    params.get("funnel-old") ??
    params.get("code-used") ??
    params.get("service")?.split(":")[0] ??
    params.get("service")?.split(":")[0] ??
    (params.has("tailscale") || params.has("connect") || params.has("cloudflare") ? "tg" : null)
  if (mcp) {
    useNav.getState().go("tools")
    await useTools.getState().refresh()
    useTools.getState().toggle(mcp)
  }
  const accounts = params.get("accounts") ?? params.get("remove-fail")
  if (accounts && findTool(accounts)) {
    useNav.getState().go("tools")
    await useTools.getState().refresh()
    useTools.getState().toggle(accounts)
  }
  if (params.has("sync-schedule")) {
    useNav.getState().go("tools")
    await useTools.getState().refresh()
    useTools.getState().toggle("email")
  }
  if (["memo", "memo-fail", "enrich", "model", "harder"].some((k) => params.has(k))) {
    useNav.getState().go("tools")
    await useTools.getState().refresh()
    useTools.setState({ expanded: "memo" })
  }
  const sync = ["sync", "sync-hold", "sync-fail", "sync-timeout", "sync-limited", "sync-recovered"]
    .map((k) => params.get(k))
    .find((v) => v && v !== "never")
  const syncing = sync ? findTool(sync) : undefined
  if (syncing) {
    useNav.getState().go("tools")
    await useTools.getState().refresh()
    useTools.setState({ expanded: syncing.id })
    useSync.getState().start(syncing.id, syncNeedsProfile(syncing) ? "personal" : null)
  }
  await searchScenario(params)
  const ids = params.get("install")?.split(",").filter(Boolean) ?? []
  if (ids.length === 0) return
  // So `?onboarding=install&install=<tool>[,<tool>…]` shows the same installs on the setup's Install step.
  useOnboarding.setState((s) => ({ chosen: [...new Set([...s.chosen, ...ids])] }))
  await useTools.getState().refresh()
  for (const id of ids) useTools.getState().install(id, { check: params.has("store-check") })
}

// `?search=<tool>` opens Search on that tool's hits, `?search=empty` on a query nothing matches, `?search-fail=query`
// on a query error with a span, `?search-fail=tool` on the tool's refusal, `?search-old=<tool>` on a tool too old to
// search (`src/platform/mock-search.ts`), `?harder-run=applied|kept` then searches harder. Profile personal, else the first, is chosen here as the owner would; the page
// never chooses one.
async function searchScenario(params: URLSearchParams) {
  const asked = params.get("search") ?? params.get("search-old") ?? (params.has("search-fail") ? "tg" : null)
  if (!asked) return
  const tool = findTool(asked) ? asked : "tg"
  useNav.getState().go("search")
  const search = useSearch.getState()
  search.chooseTool(tool)
  while (useSearch.getState().profiles === undefined) await new Promise((r) => setTimeout(r, 50))
  const profiles = useSearch.getState().profiles ?? []
  const profile = profiles.find((p) => p.name === "personal") ?? profiles[0]
  if (profile) search.chooseProfile(profile.name)
  const fail = params.get("search-fail")
  search.setQuery(
    fail === "query"
      ? "invoice bogus:x date>=30d"
      : tool === "zm"
        ? "budget review"
        : showcase
          ? showcaseQuery()
          : "invoice",
  )
  await search.search(1)
  if (params.has("harder-run")) await useSearch.getState().searchHarder()
}

// `?notifications=open` opens the bell's panel once the first check has answered.
function openBell() {
  const show = () => useNotifications.getState().show()
  if (useNotifications.getState().checked) return show()
  const off = useNotifications.subscribe((s) => {
    if (!s.checked) return
    off()
    show()
  })
  useNotifications.getState().check()
}
