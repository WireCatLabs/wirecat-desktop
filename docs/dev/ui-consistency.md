# UI consistency: one component per job

The owner saw the same job look different from page to page (Memory's filters and tabs, for one). This page names the
one component for each UI job, lists every place that still does the job by hand, and says what replaces it. Audited
on 2026-11-10 and 2026-11-11. A row is removed once its fix is merged; a row half done lists only what is left.

## The canonical components

| Job | Use | Not |
|---|---|---|
| Page frame and header: title, one size on every page, β badge, a live status beside the title, intro with a guide link, Back (`back`), actions on the title's line | `Page` and `PageHeader` (`src/shared/Page.tsx`; in `shared/` because the guide link opens through the platform and the β badge reads the section list) | a hand-written `h1` or frame; `src/ui/one-way.test.ts` refuses both |
| Guide link at the end of an intro | `PageHeader`'s `guide` prop | an `<a>`/`<button>` with `ExternalLink` per page |
| A page with a board (Clients, Tasks) | `PageHeader compact` in every view (the same title, intro behind an "i", guide link beside it), `FilterBar inline`, and in board view `Page fill` with `Board fill`: the board takes the window's height left and its columns scroll inside | a column height guessed from the window (`calc(100dvh-…)`) |
| Read again / Check again | `RefreshButton` (`src/ui/RefreshButton.tsx`; `variant`, `iconOnly`) | a `Button` with its own `RefreshCw` and spinner |
| Search field with filter chips | `FilterBar`, `FilterMenu`, `ToggleChip` | — (Tasks, Memory and Documents use it; Meetings puts `QueryBar` beside the same chips) |
| Search field over plain words, no chips | `SearchField` (`src/ui/SearchField.tsx`): FilterBar's 2.8rem field in the body font, Escape clears | an input with its own magnifier (Guides and Email's mail rules use it) |
| A one-of-few switch: view, status tab, range, "by people / by chats" | `Segmented` (`size="md"` with labels; `count` per option) | a hand `fieldset` of radios or `aria-pressed` buttons |
| Content tabs (panels under them) | `Tabs`/`TabList` with `LineTab` (`src/ui/Tabs.tsx`): `md` in a panel (a tool's settings and JSON), `lg` for a page's tabs (`app/TabbedPage.tsx`: Tools and Agents, Data and Storage) | a tab styled by hand; a `Segmented` for content tabs |
| Table | `DataTable` | a `<table>` for a list of records (a key–value list or a chart legend may stay a table) |
| Pager | `Pager` with `PAGE_SIZES` (Memory's taller rows: `MEMORY_PAGE_SIZES`, 20 first), pages from the server | slicing a list loaded whole |
| Empty state and "nothing matches" | `EmptyState` (`src/ui/EmptyState.tsx`) | a bordered `div` per page |
| Loading | `Skeleton` in the shape of what comes; `PageSkeleton` for a page | a spinner where the shape is known |
| Error | `ErrorNotice`: a plain translated sentence, and the tool's own text in `raw`, folded under "Details". A page that could not read what it shows: `PageError` (`src/shared/PageError.tsx`), the same notice with Try again and Report this; the header's Read again hides while it shows, so there is one retry | a red box by hand; a raw error appended to the sentence; a second retry beside the header's |
| Several notices above a page's content (a tool to install, things to confirm, read only) | `NoticeChips` (`src/ui/NoticeChips.tsx`): one line of chips, a chip opens its full text and action under the line; Clients uses it | stacked `ErrorNotice` boxes that push the content down |
| A service's name in front of data ("Telegram @kai_m") | `ServiceIcon` (`src/shared/ServiceIcon.tsx`): the logo with the name on hover and for screen readers; beside a visible name, `ToolIcon` | the word repeated in every row; keep the word in headings, explanations and first-run |
| Warning or notice banner | `ErrorNotice` with a `tone` (`bad` by default, `warn`); `noticeBox(tone)` (`src/ui/notice.ts`) for a list, a form or several buttons | `border-warn/40 bg-warn/10` by hand; `src/ui/one-way.test.ts` refuses it |
| A short explanation on hover or focus: an "i", a badge with its reason, a card's details | `InfoTip` for a trigger of its own (`trigger` for a badge); `useTip` and `TipPanel` (`src/ui/Tooltip.tsx`) on an element that is already interactive, such as a board card. The panel goes outside every scrolling box | a `title` attribute, an absolutely placed box inside a scroller |
| Status word on a record | `Pill`, words from one state set per feature | two word sets for the same states |
| Status light | `Lamp` (39 files use it) | a coloured dot by hand |
| Buttons | `Button` (`primary` once per surface, `secondary` for Cancel and any row action, `ghost` for Back, Close, an icon alone, `danger`; `sm` in headers and rows); no ellipsis in a label | a styled `<button>`, a ghost as a row's only action |
| A link inside a sentence | `LinkButton` (`src/ui/LinkButton.tsx`) in the app, `ExtLink` to a web page | a `<button>` with `text-brand` |
| Heading of a block on a page | `SectionTitle` (`src/ui/SectionTitle.tsx`) | a size per page |
| A tree of choices that narrows a list (Documents' accounts and folders, opened from a chip in the filter row) | `TreeList` (`src/ui/TreeList.tsx`): the WAI-ARIA tree, one tab stop, children folded inside their item | nested buttons or a list indented by hand |
| Meetings on a week of hours | `TimeGrid` (`src/ui/TimeGrid.tsx`) with `layoutDay`: hour gutter, overlaps as Google Calendar draws them (same start side by side, a later one over the earlier, each keeping a strip and hiding its time line when covered), and where a run of overlaps cannot all be shown 6rem wide, one "+N" for the whole run in a gutter at the right edge, never over a block; the now line, one tab stop | absolutely placed blocks drawn by a page |
| A query field with suggestions (fields, values, titles) | `QueryBar` (`src/features/query`): Search, Logs, Meetings | an input with a list of its own |
| A month of days | `MonthGrid` (`src/ui/MonthGrid.tsx`): the WAI-ARIA grid, one tab stop, Enter into a cell | a `<table>` or a CSS grid of buttons |
| Find in a text (a config file, a transcript) | `FindBar` (`src/ui/FindBar.tsx`): count, Enter and Shift+Enter, the arrows, Escape clears | an input with its own counter and buttons |
| Dialog | `Dialog` | — (checked: no `aria-modal` or `fixed inset-0` outside `ui/`; Bell and Calendar are popovers, not dialogs) |

## Findings

Ids are local to this page. "Owner" is who is editing that area now; "free" means nobody is.

| Id | Job | Where (on `82c0c839` and the owned-pages PR) | Fix | Owner |
|---|---|---|---|---|
| C13 | Skeletons | page-local skeletons are fine (they draw the shape). Contacts now draws its real table with `DataTable`'s `placeholders` instead of a rack of its own | keep; share only when a second rack copy appears | — |
| C14 | Hand tables | Record lists outside `DataTable`: `logs/RunsTable.tsx` (the runs), `logs/RunDetail.tsx` (a run's events), `logs/Groups.tsx` (Logs grouped by a field: a value, its count and a bar per row), `search/SearchPage.tsx` (Search grouped by a field, the same shape), `analytics/sections.tsx` (the projects table, with its own `Pager`), `storage/TablesExplorer.tsx`, `agents/AgentsMatrix.tsx`. Analytics' charts and daily counts, Storage's facts and `tools/OwnReview.tsx`'s access table are key–value or chart tables and may stay | `DataTable` (sorting, density, paging) | Logs and Storage next; the two grouped views together; Agents matrix is a grid of switches, kept |
| C15 | Paging rule (12) | Memory loads the whole list and slices it (`MemoryPage.tsx:54`). Logs, Digests' two tables, Storage tables, Agents' skills, Contacts' matches and Analytics' projects have a pager, but page in the app (Email's mail rules page and search in Rust, as `rules list` answers every rule at once): Logs reads 500 runs per tool with `runs list --limit --page` and pages the merged runs; Contacts reads up to 500 matches with `people review --limit 500` and pages the cards (`people/Matches.tsx`); Analytics pages its projects 8 at a time from counts it already holds; `memo digest list`, `people review`, the store's table list and the skills have no `--page`. Recordings asks `wcat recordings list --limit` again with a bigger limit while wcat says `has_more` (its `next` line names `--page`, which wcat 3.10.16 refuses), and `recordings rules list` has no limit | server paging; Memory needs memo paging on its reads first | Memory: the coordinator routes it to the CLI side; the others need a paged read in their CLI |
| C19 | Text sizes | 562 uses of `text-[0.9rem]`, 291 of `text-[0.95rem]`, 58 of `text-body`; DESIGN.md says body copy is `text-body` | shared components use `text-body`; pages move as they are touched | debt, no sweep |
| C20 | Hand-styled buttons and links | Guides' jump list and the HelpMenu rows are raw buttons by design (menu items); external links go through `ExtLink` (a link in text) or `OpenLink` (a button with a copy beside it); `src/ui/one-way.test.ts` refuses `platform.openUrl` elsewhere, except a menu action, the Help menu and a message's own links | `Button`, `ExtLink` | — |
| C21 | Count beside a label | Guides' jump list styles its number by hand | `Segmented`'s `count` where it is a switch; the jump list may keep it | later |
| C23 | Search field without chips | Guides' own input, at FilterBar's 2.8rem, is now `SearchField`, shared with the mail rules dialog: it searches plain words, so FilterBar's mono `field:value` look does not fit | `SearchField` | done |
| C24 | Page errors differ | Tasks, Clients, Memory, Contacts, Digests, Storage and Search use `PageError`. Logs marks a tool that failed to read with a red dot in Log settings only, and Analytics says nothing above the fold when a source fails | `NoticeChips` for Logs; a notice at the top of Analytics | free |
| C25 | Hand icon buttons | about 15 copies of `grid size-N place-items-center … hover:bg-app-3`, sizes 1.3rem to 2.2rem, and 21 icon-only ghost `Button`s | an `IconButton` in `ui/` | after 0.6.0 |
| C26 | Small panel labels | 0.85, 0.9 and 0.95rem in `ink-dim` across details panels | `SectionTitle`'s small size | after 0.6.0 |

## Where the owner's rules stand

- **A button is never disabled for a missing or wrong value** (CLAUDE.md rule 10): the buttons hold; field errors partly. A click says what is
  missing at the field through `useFieldError`; its `live` option keeps an error that follows the value as it is typed.
  Buttons stay disabled only while busy, or for what cannot be done at all (an older memo, no agent, nothing to undo).
  A field's error goes through `FieldError`; `src/ui/one-way.test.ts` refuses a red line a field points at by id
  outside it. Four live lines still write their own (QueryBar, QueryDraft, BackupPassword, ScheduleCard's day), listed
  in that test. Other forms still mark the field by hand (NewTask, CloudflareGuide, AnswerForm, SearchPage), and a red
  `<span role="alert">` inside a field's hint line (BotSteps, BitrixSteps, the mail app password, the sign-in plan,
  AnswerForm) is a shape the test does not catch. Reading pictures' agent choice moves focus but sets no
  `aria-invalid`, because `Segmented` takes no field props.
- **Creation presets above lists** (rule 11): holds; Digests puts its templates above the table, and no other page
  creates from presets.
- **Every list pages on the server** (rule 12): see C15.
