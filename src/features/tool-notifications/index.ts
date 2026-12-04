import { lazy } from "react"

export { useToolNotifications, useToolNotificationWatch } from "./store"
export { ToolBell } from "./ToolBell"

/** Settings' rules section, loaded with the Settings page rather than at start (it pulls in the route picker). */
export const ToolAlertRules = lazy(() => import("./RulesSetting").then((m) => ({ default: m.RulesSetting })))
