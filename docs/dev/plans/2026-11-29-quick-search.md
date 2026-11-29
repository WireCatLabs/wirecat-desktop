# Plan: quick search

Status: built, 2026-11-29 (`src/features/quick-search/`, `src-tauri/src/quick_search.rs`). Asked by the owner:
"like Spotlight or Raycast, one field, results as you type".

## What it does

- Ctrl+K or Ctrl+/ inside the app (Cmd on macOS) opens one field over everything wcat keeps.
- A system-wide shortcut opens it from any app and brings the window forward. Settings changes it or turns it off.
- From 3 characters, wcat's `search all --json` answers as the owner types, 180 ms after the last key, and on Enter
  with nothing to open. Once cli-core ships a quick mode for typing (words only, word starts kept), its flag goes in
  `quickSearch.typing` in the catalog: typing then asks with it and the full search runs 600 ms after the last key.
  Not `--exact`: it also drops word starts and word forms. Results stand in groups
  by kind (People, Messages, Mail, Notes and documents, Meetings and events, Deals and records, Tasks and issues),
  three each with a row for the rest, each with its kind's icon, source badge, title, sender, time and excerpt. Up
  and Down move across the groups, Enter opens the source, Esc closes. Results that come with meaning are added
  below the rows on screen, so nothing moves under the cursor (2026-11-29, groups upgrade).
- People come from `wcat search people --no-record` from the first character (cli-core 3.3.0 matches one or two
  characters at the start of a word). The other groups keep the 3 character minimum until cli-core's engine change.

## The default system-wide shortcut

The owner asked for Ctrl+Shift+Space (Cmd+Shift+Space on macOS), unless it clashes with a system default. It does,
and with editors, so the default is **Ctrl+Alt+Shift+Space** (⌘⌥⇧Space on macOS). Checked on 2026-11-29 in the
official pages below.

| Shortcut | What already uses it |
| --- | --- |
| Ctrl+Shift+Space / ⇧⌘Space | macOS 27 with Siri AI: "ask Siri about the active window" (system). VS Code: Trigger Parameter Hints. JetBrains: Type-Matching Completion. Slack: mute in a huddle. Word: non-breaking space; Excel: select the sheet. |
| Ctrl+Alt+Space / ⌥⌘Space | macOS: Spotlight search in a Finder window. JetBrains: Second Basic Completion. |
| ⌃⌥Space | macOS: next input source. |
| Alt+Space / ⌥Space | Windows: the window's menu; the Copilot app. GNOME: window menu. KDE: KRunner. |
| Win+Alt+Space | PowerToys Command Palette; Windows reserves Win shortcuts for itself. |
| **Ctrl+Alt+Shift+Space / ⌘⌥⇧Space** | Nothing found on any page below. KDE has Meta+Ctrl+Alt+Shift+Space (emoji), which adds Meta. |

Not verified: Firefox's main shortcut page did not load; VS Code's full built-in list (only its docs page and PDFs);
whether Ctrl+Alt acts as AltGr on some European layouts on Windows.

Sources: [Apple](https://support.apple.com/en-us/102650),
[Windows](https://support.microsoft.com/en-us/windows/keyboard-shortcuts-in-windows-dcc61a57-8ff0-cffe-9796-cb9706c75eec),
[GNOME](https://help.gnome.org/users/gnome-help/stable/keyboard-shortcuts-set.html.en),
[KDE KRunner](https://invent.kde.org/plasma/plasma-workspace/-/blob/ec22342f40b7abbb33ea38c7951cab902215d81d/krunner/org.kde.krunner.desktop.cmake#L72),
[Chrome](https://support.google.com/chrome/answer/157179),
[Slack](https://slack.com/help/articles/201374536-Slack-keyboard-shortcuts),
[VS Code](https://code.visualstudio.com/docs/reference/default-keybindings),
[JetBrains](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html),
[Word](https://support.microsoft.com/en-us/office/keyboard-shortcuts-in-word-95ef89dd-7142-4b50-afb2-f762f663ceb2),
[Excel](https://support.microsoft.com/en-us/office/keyboard-shortcuts-in-excel-1798d9d5-842a-42b8-9c99-9b7213f0040f),
[PowerToys](https://learn.microsoft.com/en-us/windows/powertoys/command-palette/overview).

## Wayland

The global-hotkey crate under tauri-plugin-global-shortcut supports Linux on X11 only; its docs say Wayland is not
supported. On a Wayland session (GNOME and KDE by default) the app registers nothing and Settings shows a command,
`<program> --quick-search`, to bind in the system's own keyboard settings. A second launch with that argument reaches
the running window through the single-instance plugin and opens the quick search.

## What Enter opens

| Kind | Opens |
| --- | --- |
| message, mail | its conversation (`msg:` ref, the link page's `openTarget`) |
| meeting | the Meetings page with it open |
| document | the Documents page with it open |
| deal, lead | its card on Clients |
| person (`person:`) | its card in Contacts |
| note | the window's read-only reader (Files' `notes show`), with Open the file |
| anything else with a `url` | the address in the browser, through `open_url` |
| the rest (events without a link, a contact never linked to a person) | the detail pane: the full excerpt and the reference to copy |

## For the wirecat.dev page

A Desktop docs page in cli-docs should say:

1. Ctrl+K or Ctrl+/ (Cmd on macOS) opens quick search inside WireCat.
2. Ctrl+Alt+Shift+Space (⌘⌥⇧Space) opens it from any app; why not Ctrl+Shift+Space; how to change or turn it off in
   Settings, App.
3. On Linux with Wayland: no app gets a system-wide key; copy the command from Settings into Settings, Keyboard,
   Custom Shortcuts (GNOME) or System Settings, Shortcuts (KDE).
4. What it searches: people, messages, mail, notes, calendar events, meetings, documents, CRM and business records,
   tracker issues, in groups; not memories. It reads this computer only.
5. People show from the first letter, the rest from 3 characters; the query is the same language as
   `wcat search all` (fields, phrases, `-word`).
6. What Enter opens for each kind (the table above), and the detail pane for the rest.
7. Screenshots: the window with results, light and dark; the Settings section.
