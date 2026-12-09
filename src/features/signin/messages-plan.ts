import type { Messages } from "@/i18n"
import { GITHUB_PLANS } from "./messages-plan-github"

/**
 * What each sign-in will ask and what happens to it. Every claim is the tool's own behaviour, checked in its source
 * (2026-11-02): tg-cli `src/telegram/credentials.ts` (app keys in the keyring, else a file in its config folder),
 * `storage.ts` (the session file), `session.ts` (the questions, the phone asked once; the password is never written),
 * mtcute's `checkPassword` (Telegram gets an SRP proof, not the password); max-cli `session.ts` (two minutes for the
 * scan); tg-cli's postinstall note ("allow about five minutes"). Files are 0600, which binds only on macOS and Linux,
 * so the text does not promise that only the owner can read them. A tool without an entry shows only the steps and WireCat's own line.
 * Mail, Calendar and Drive (2026-11-05): mail-cli 0.14 `src/oauth.ts` (the scopes and what they allow, WireCat's
 * Microsoft app, no WireCat Google app yet), `src/providers.ts` (Outlook.com's IMAP switch, Gmail's app password),
 * `session start` (the server found from the address, the domain alone sent to DNS and autoconfig, the password
 * checked before it is saved); gcal 0.19 and drive 0.59 ask for `calendar.readonly` and `drive.readonly`, and keep the
 * owner's client with the sign-in; newer ones ask for changes too unless `--access read`, so the steps claim neither
 * (the "Allow changes" switch says which); zoom-cli `docs/zoom-app.md` (no WireCat Zoom app, the Public Client ID).
 * Yandex Disk (2026-11-18): ydisk-cli PR #7 `docs/installation.md` and cli-docs `content/docs/ydisk*.mdx`, checked
 * against Yandex's register-api and Disk API quickstart (the app type, the Disk rights by Yandex's own labels, the
 * token page; the token checked before it is kept in the keyring, else a private file).
 * Notion (2026-11-23): Notion's https://developers.notion.com/guides/connections-and-tokens/personal-access-tokens
 * (New token and Create token on the developer portal's token page, the Notion API capability, a chosen expiry of up to
 * a year, shown once, revoked on the portal; on Free and Business only owners make one by default) and its internal
 * connections page (owners only, sees only the pages shared with it); notion-cli `docs/commands.md` (`session start`
 * reads the token from stdin, checks it with Notion and keeps it in the keyring, else a private file).
 * Attio (2026-11-18): Attio's help page https://attio.com/help/apps/other-apps/generating-an-api-key (admins only,
 * the menu labels, tokens that never expire and are deleted on the same page); the scope ids from the "Required
 * scopes" of Attio's OpenAPI text in attio-cli `src/generated/manifest.ts`, not their labels in the Scopes screen,
 * which the help page does not show; attio-cli `docs/commands.md` (`session start` checks the token with Attio and
 * keeps it in the keyring, else a private file).
 * Linear (2026-11-19): Linear's https://linear.app/docs/api-and-webhooks (admins and permitted members make personal
 * API keys in Settings → Account → Security & access; an admin can turn members' keys off; full access or Read, Write,
 * Admin, Create issues, Create comments; limited to some teams) and https://linear.app/developers/graphql (the
 * Security & access page, where keys are made and managed); linear-cli `docs/commands.md` (`session start` reads the
 * key from stdin, checks it with Linear and keeps it in the keyring, else a private file). Read is enough for `sync`;
 * `issues assign` needs Write.
 * WordPress (2026-11-21): the Application Passwords integration guide on make.wordpress.org (since 5.6, made and revoked on
 * the user's profile, available by default only over https, a site can turn it off); wordpress-cli 0.1.2 `session start
 * --help` (the password asked hidden or read from stdin, never an argument, checked with WordPress, kept in the
 * keyring, else a private file) and its `--wcat-describe` (Users → Profile → Application Passwords, WordPress 5.7+).
 * GitHub: `messages-plan-github.ts`.
 */
/**
 * `appKeys`: the steps open with making the owner's own app keys (`messages-telegram.ts`), the first time only.
 * `guide`: a page with the provider's own steps. `own`: what "Use my own app" means for this sign-in, and its guide.
 */
/**
 * A step with a page to open. `ask` is one short value the owner types first (a ClientID), added to the end of `url`:
 * the address is too long to read, and a page opened without it is useless. `waits` says why the button is still off.
 */
type PlanStep = { text: string; link: { url: string; label: string; ask?: string; waits?: string } }

export type Plan = {
  steps: (string | PlanStep)[]
  time?: string
  kept?: string[]
  appKeys?: boolean
  guide?: { url: string; label: string }
  own?: { text: string; guide?: string }
}

const PROVIDERS_GUIDE = "https://wirecat.dev/en/docs/mail/providers"
const MICROSOFT_APP_GUIDE = "https://wirecat.dev/en/docs/mail/oauth-microsoft"
const GOOGLE_APP_GUIDE = "https://wirecat.dev/en/docs/mail/oauth-google"
const ZOOM_APP_GUIDE = "https://wirecat.dev/en/docs/zm/zoom-app"
const YDISK_GUIDE = "https://wirecat.dev/en/docs/ydisk"
const NOTION_TOKENS = "https://www.notion.so/developers/tokens"
const NOTION_GUIDE = "https://developers.notion.com/guides/connections-and-tokens/personal-access-tokens"
const ATTIO_APP = "https://app.attio.com/"
const ATTIO_GUIDE = "https://attio.com/help/apps/other-apps/generating-an-api-key"
const LINEAR_SECURITY = "https://linear.app/settings/account/security"
const LINEAR_GUIDE = "https://linear.app/docs/api-and-webhooks"
const WORDPRESS_GUIDE = "https://make.wordpress.org/core/2020/11/05/application-passwords-integration-guide/"
const YANDEX_NEW_APP = "https://oauth.yandex.ru/client/new/"
const YANDEX_TOKEN = "https://oauth.yandex.ru/authorize?response_type=token&client_id="

const en = {
  what: "What happens",
  time: "How long",
  kept: "What happens to what you share",
  start: "Start sign-in",
  wirecat: "WireCat keeps no copy: what you type goes straight to the tool on this computer.",
  pick: "Where is your mail?",
  providers: {
    microsoft: { name: "Microsoft", detail: "Outlook.com, Hotmail, Live and Microsoft 365" },
    gmail: { name: "Gmail", detail: "Gmail and Google Workspace" },
    imap: { name: "Another mail server", detail: "Yandex, iCloud, Mail.ru, Fastmail, a domain of your own…" },
  } as Record<string, { name: string; detail: string }>,
  address: "Mail address",
  password: "App password",
  token: "Token",
  site: "Site address",
  siteHint: "Such as blog.example.com or https://example.com/blog.",
  login: "User name",
  appPassword: "Application password",
  needSite: "Type the site's address first.",
  badSite: "Type the address as https://… or the host alone, without http://, a user name or a question mark.",
  badLogin: "Type the user name on one line, without a colon.",
  needLogin: "Type your user name first.",
  needAppPassword: "Paste the application password first.",
  needAddress: "Type the mail address first.",
  needPassword: "Paste the app password first, or use your own app below.",
  needToken: "Paste the token first.",
  owner: "Account or organization",
  ownerHint: "The GitHub user or organization this profile reads, such as octo-org.",
  ownerOptional: "Account or organization (optional)",
  ownerOptionalHint: "Leave it empty if the app is on one account only.",
  needOwner: "Type the account or organization first.",
  badOwner: "Type the name as GitHub shows it: letters, digits, dots, dashes and underscores, such as octo-org.",
  device: {
    steps: ["WireCat shows a one-time code.", "Open the service's page, enter the code and allow the sign-in."],
  } as Plan,
  ownApp: "Use my own app",
  ownGuide: "How to make the app",
  clientFile: "Choose the client file",
  clientFileOther: "Choose another file",
  clientFileChosen: (name: string) => `Chosen: ${name}. It is read once, when you sign in.`,
  clientFileUnreadable: "This file could not be read. Choose the JSON file you downloaded.",
  clientId: "Application (client) ID",
  clientIdHint: "Leave it empty to sign in with WireCat's app.",
  noWireCatApp: (name: string) =>
    `This version of ${name} has no WireCat app for Google yet. Sign in with a Google app of your own: choose its client file.`,
  plans: {
    "tg:qr": {
      appKeys: true,
      steps: [
        "Scan a QR code in Telegram on your phone: Settings → Devices → Link Desktop Device.",
        "If your account has two-step verification: its password.",
      ],
      time: "Allow about five minutes.",
      kept: [
        "Your phone number and the codes go only to Telegram.",
        "The two-step password is never saved. Telegram receives only a proof made from it, not the password itself.",
        "The app keys (api_id and api_hash) are saved in your system's password store, or in the tool's own folder when there is none, so you are not asked again.",
        "The sign-in itself is saved on this computer, in the tool's own folder.",
      ],
    },
    "tg:phone": {
      appKeys: true,
      steps: [
        "Type your phone number, with + and the country code.",
        "Type the code Telegram sends as a message to your Telegram app.",
        "If your account has two-step verification: its password.",
      ],
      time: "Allow about five minutes.",
      kept: [
        "Your phone number and the codes go only to Telegram.",
        "The two-step password is never saved. Telegram receives only a proof made from it, not the password itself.",
        "The app keys (api_id and api_hash) are saved in your system's password store, or in the tool's own folder when there is none, so you are not asked again.",
        "The sign-in itself is saved on this computer, in the tool's own folder.",
      ],
    },
    wa: {
      steps: [
        "Scan a QR code in WhatsApp on your phone: Settings → Linked devices → Link a device.",
        "WhatsApp then sends your recent chats to this computer. Keep it open on the phone until it is done.",
      ],
      kept: ["Nothing to type: the phone and WhatsApp confirm it is you."],
    },
    "wa:phone": {
      steps: [
        "Type your phone number with + and the country code.",
        "WhatsApp shows a code here. On the phone, tap WhatsApp's notification, or open Settings → Linked devices → Link a device → Link with phone number instead, and type the code.",
        "WhatsApp then sends your recent chats to this computer. Keep it open on the phone until it is done.",
      ],
      kept: [
        "Use this when the phone cannot scan a QR code, for example when WhatsApp runs on this same screen.",
        "Your number goes only to WhatsApp, to ask for the code.",
      ],
    },
    "max:token": {
      steps: [
        "Open web.max.ru in a browser on this computer and sign in there.",
        "Copy the value of __oneme_auth from the browser's developer tools. The next step shows where.",
        "Paste it here. Only the token in it goes to max.",
      ],
      time: "Allow about three minutes.",
      kept: [
        "The token goes straight to max on this computer and is saved in your system's password store, or in the tool's own folder when there is none.",
        "Use this when the QR code does not work for you: a token copied from web.max.ru is the same login as that tab.",
      ],
    },
    max: {
      steps: ["Scan a QR code with the MAX app on your phone."],
      time: "The code waits up to two minutes for the scan.",
      kept: ["Nothing to type: the phone and MAX confirm it is you."],
    },
    zm: {
      steps: [
        "The first time: an app of your own in the Zoom App Marketplace. Zoom lets a program in only through such an app, and it has not approved a WireCat app for everyone yet. You make it once, and the guide shows each screen.",
        "Paste its Public Client ID here when asked. Not the Client ID or the Client Secret: the tool uses neither.",
        "Press the button to open Zoom in your browser. You approve access there, not here.",
      ],
      guide: { url: ZOOM_APP_GUIDE, label: "How to make the Zoom app" },
      kept: [
        "Your Zoom password is typed only on Zoom's own page.",
        "The tool can do only what you allow when you make the app. The guide lists the five permissions that read your meetings, transcripts and summaries.",
      ],
    },
    drive: {
      steps: [
        "Press the button to open Google in your browser.",
        "Choose the account and allow the access to Drive that WireCat's app asks for.",
        "Come back here. The window goes on by itself.",
      ],
      kept: [
        "Your Google password is typed only on Google's own page.",
        "The folders you choose are copied to this computer only.",
        "The sign-in is saved in your system's password store, or in the tool's own folder when there is none.",
      ],
      own: {
        text: "Sign in with a Google app of your own instead of WireCat's: a Desktop app client from Google Cloud Console. Choose its JSON file. The tool keeps the client with the sign-in, so the file is not needed again.",
      },
    },
    gcal: {
      steps: [
        "Press the button to open Google in your browser.",
        "Choose the account and allow the access to Calendar that WireCat's app asks for.",
        "Come back here. The window goes on by itself.",
      ],
      kept: [
        "Your Google password is typed only on Google's own page.",
        "Your events are copied to this computer only.",
        "The sign-in is saved in your system's password store, or in the tool's own folder when there is none.",
      ],
      own: {
        text: "Sign in with a Google app of your own instead of WireCat's: a Desktop app client from Google Cloud Console. Choose its JSON file. The tool keeps the client with the sign-in, so the file is not needed again.",
      },
    },
    ydisk: {
      steps: [
        {
          text: "Open Yandex's page for a new app and sign in with the account whose Disk you want to use. If Yandex asks for the app type, choose For API access or debugging («Для доступа к API или отладки»).",
          link: { url: YANDEX_NEW_APP, label: "Open Yandex's app page" },
        },
        "Enter any name for the app and your email.",
        "Under data access («Доступ к данным») tick «Чтение всего Диска» (read the whole Disk) and «Доступ к информации о Диске» (Disk information). Tick «Запись в любом месте на Диске» (write anywhere) only if your agent may change files.",
        "Create the app («Создать приложение») and copy its ClientID from the app's page.",
        {
          text: "Paste the ClientID below and press Get the token. Allow the access, and Yandex shows the token.",
          link: {
            url: YANDEX_TOKEN,
            label: "Get the token",
            ask: "ClientID",
            waits: "The button works once the ClientID is in: 32 characters, digits and letters a to f.",
          },
        },
        "Paste the token into the field below. ydisk checks it with Yandex before it keeps it.",
      ],
      guide: { url: YDISK_GUIDE, label: "How to get the token" },
      time: "Allow about five minutes the first time.",
      kept: [
        "Your Yandex password is typed only on Yandex's own page.",
        "The token can do only what you allowed when you registered the app.",
        "The token is saved in your system's password store, or in a private file in the tool's own folder when there is none.",
      ],
    },
    notion: {
      steps: [
        {
          text: "Open Notion's token page, signed in to the workspace you want to use.",
          link: { url: NOTION_TOKENS, label: "Open Notion's token page" },
        },
        "Click New token. If there is no such button, your plan lets only workspace owners make tokens: ask an owner. An internal connection's token works too and sees only the pages shared with it.",
        "Give the token any name, tick Notion API and choose how long it lasts. When it expires, sign in again with a new one.",
        "Click Create token and copy it. Notion shows it only this once.",
        "Paste the token into the field below. notion checks it with Notion before it keeps it.",
      ],
      guide: { url: NOTION_GUIDE, label: "Notion's help page" },
      time: "Allow about two minutes.",
      kept: [
        "The token acts as you and sees the pages you can see. To stop it, revoke it in Notion's developer portal.",
        "The token is saved in your system's password store, or in a private file in the tool's own folder when there is none.",
      ],
    },
    attio: {
      steps: [
        {
          text: "Open Attio and sign in to the workspace you want to use. Only a workspace admin can make an access token.",
          link: { url: ATTIO_APP, label: "Open Attio" },
        },
        "From the dropdown beside your workspace name, click Workspace settings, then the Developers tab.",
        "Click + New access token and give it any name.",
        "Under Scopes, give it read-write on records, notes and tasks, and read on object configuration and user management (record_permission:read-write, note:read-write, task:read-write, object_configuration:read, user_management:read). For read only, give read in place of each read-write.",
        "Save the token and copy it.",
        "Paste the token into the field below. attio checks it with Attio before it keeps it.",
      ],
      guide: { url: ATTIO_GUIDE, label: "Attio's help page" },
      time: "Allow about two minutes.",
      kept: [
        "The token can do only what its scopes allow, and it never expires. Delete it on the same Developers page to stop it.",
        "The token is saved in your system's password store, or in a private file in the tool's own folder when there is none.",
      ],
    },
    linear: {
      steps: [
        {
          text: "Open Linear's Security & access settings, signed in to the workspace you want to use.",
          link: { url: LINEAR_SECURITY, label: "Open Linear settings" },
        },
        "Create a personal API key. If Linear does not offer it, an admin has turned off API keys for members: ask them to allow it.",
        "Give it Read access, which is enough to sync. Add Write if your agent should change issues.",
        "You can limit the key to some teams. The copy on this computer then holds only those teams.",
        "Copy the key and paste it into the field below. lnr checks it with Linear before it keeps it.",
      ],
      guide: { url: LINEAR_GUIDE, label: "Linear's help page" },
      time: "Allow about two minutes.",
      kept: [
        "The key can do only what its permissions and teams allow. To stop it, revoke it in the same Security & access settings.",
        "The key is saved in your system's password store, or in a private file in the tool's own folder when there is none.",
      ],
    },
    ...GITHUB_PLANS.en,
    wordpress: {
      steps: [
        "Open your site's dashboard, signed in as the user your agent should act as, and go to Users → Profile, or Profile if you are not an administrator.",
        "Under Application Passwords, type a name such as WireCat and add a new application password.",
        "Copy the password WordPress shows. It is shown only this once. The spaces in it can stay.",
        "Type the site's address and your user name below, and paste the password. wordpress checks them with your site before it keeps them.",
      ],
      guide: { url: WORDPRESS_GUIDE, label: "WordPress's guide to application passwords" },
      time: "Allow about two minutes.",
      kept: [
        "The password can do what your WordPress user can, no more. To stop it, revoke it in the same Application Passwords list.",
        "The password is saved in your system's password store, or in a private file in the tool's own folder when there is none.",
      ],
    },
    "email:microsoft": {
      steps: [
        "Type your mail address. The server is found from it.",
        "Outlook.com, Hotmail and Live only: turn on IMAP first. In Outlook on the web open Settings → Mail → Forwarding and IMAP, turn on Let devices and apps use IMAP, and save.",
        "Press the button to open Microsoft in your browser. Sign in there and allow access for WireCat's app. Then come back here.",
      ],
      kept: [
        "Your Microsoft password is typed only on Microsoft's own page.",
        "Microsoft asks for three things: to stay signed in (so a sync needs no new sign-in), to read and change your mail, and to send mail as you. A sync only reads. Mail is sent only when you or your agent ask for it.",
        "Your mail is copied to this computer only. A sync never changes your mailbox.",
        "The sign-in is saved in your system's password store, or in the tool's own folder when there is none.",
      ],
      own: {
        text: "If your organisation does not allow WireCat's app, register a Microsoft app of your own and paste its Application (client) ID here. It is saved for this profile only.",
        guide: MICROSOFT_APP_GUIDE,
      },
    },
    "email:gmail": {
      steps: [
        "Type your Gmail address.",
        "Next, make an app password with the steps shown and paste it there.",
        "Gmail checks the password before anything is saved.",
      ],
      kept: [
        "Your Google password stays with you: the program never sees it. You can delete the app password in your Google Account at any time, and the program then loses access.",
        "Your mail is copied to this computer only. A sync never changes your mailbox.",
        "The app password is saved in your system's password store, or in the tool's own folder when there is none.",
      ],
    },
    "email:gmail:browser": {
      steps: [
        "Press the button to open Google in your browser. Choose the account and allow access to Gmail, with WireCat's app. Then come back here.",
        'Google may first show an "unverified app" screen: its review of WireCat\'s app is not finished. Use the link on that screen that goes on to the app.',
      ],
      kept: [
        "Your Google password is typed only on Google's own page.",
        "Google asks to read, change and send your Gmail: it has no narrower access for mail programs. A sync only reads.",
        "The sign-in is saved in your system's password store, or in the tool's own folder when there is none.",
      ],
      own: {
        text: "Sign in with a Google app of your own instead of WireCat's: a Desktop app client from Google Cloud Console. Choose its JSON file, or type its client ID and secret. The tool keeps the client with the sign-in, so the file is not needed again.",
        guide: GOOGLE_APP_GUIDE,
      },
    },
    "email:imap": {
      steps: [
        "Type your mail address. The server is found from it. For a domain the tool does not know, only the domain, never the whole address, goes to DNS and to the public lists of mail servers.",
        "Make an app password in your mail service's settings: a password made only for this program. Your main password stays secret, and you can delete the app password at any time. Some services also need IMAP turned on.",
        "Paste the app password here. It is checked with the server before anything is saved.",
      ],
      guide: { url: PROVIDERS_GUIDE, label: "Steps for Yandex, iCloud, Mail.ru and others" },
      kept: [
        "Your mail is copied to this computer only. A sync never changes your mailbox.",
        "The app password is saved in your system's password store, or in the tool's own folder when there is none.",
      ],
    },
  } as Record<string, Plan>,
}

export type PlanText = typeof en

const TG_RU: Plan = {
  appKeys: true,
  steps: [
    "Отсканируйте QR-код в Telegram на телефоне: Настройки → Устройства → Подключить устройство.",
    "Если включена двухэтапная проверка — ее пароль.",
  ],
  time: "Заложите около пяти минут.",
  kept: [
    "Номер телефона и коды уходят только в Telegram.",
    "Пароль двухэтапной проверки нигде не сохраняется. Telegram получает только доказательство, вычисленное из него, а не сам пароль.",
    "Ключи приложения (api_id и api_hash) сохраняются в системном хранилище паролей, а если его нет — в папке самого инструмента, чтобы не спрашивать их снова.",
    "Сам вход сохраняется на этом компьютере, в папке самого инструмента.",
  ],
}

const ru: PlanText = {
  what: "Что будет",
  time: "Сколько займет",
  kept: "Что происходит с тем, что вы вводите",
  start: "Начать вход",
  wirecat: "WireCat не хранит копий: все, что вы вводите, идет прямо в инструмент на этом компьютере.",
  pick: "Где ваша почта?",
  providers: {
    microsoft: { name: "Microsoft", detail: "Outlook.com, Hotmail, Live и Microsoft 365" },
    gmail: { name: "Gmail", detail: "Gmail и Google Workspace" },
    imap: { name: "Другой почтовый сервер", detail: "Яндекс, iCloud, Mail.ru, Fastmail, свой домен…" },
  },
  address: "Адрес почты",
  password: "Пароль приложения",
  token: "Токен",
  site: "Адрес сайта",
  siteHint: "Например, blog.example.com или https://example.com/blog.",
  login: "Имя пользователя",
  appPassword: "Пароль приложения",
  needSite: "Сначала введите адрес сайта.",
  badSite: "Введите адрес как https://… или только имя сайта, без http://, имени пользователя и вопросительного знака.",
  badLogin: "Введите имя пользователя одной строкой, без двоеточия.",
  needLogin: "Сначала введите имя пользователя.",
  needAppPassword: "Сначала вставьте пароль приложения.",
  needAddress: "Сначала введите адрес почты.",
  needPassword: "Сначала вставьте пароль приложения или выберите свое приложение ниже.",
  needToken: "Сначала вставьте токен.",
  owner: "Аккаунт или организация",
  ownerHint: "Пользователь или организация на GitHub, которую читает этот профиль, например octo-org.",
  ownerOptional: "Аккаунт или организация (необязательно)",
  ownerOptionalHint: "Оставьте пустым, если приложение установлено только в одном аккаунте.",
  needOwner: "Сначала впишите аккаунт или организацию.",
  badOwner:
    "Впишите имя так, как его показывает GitHub: буквы, цифры, точки, дефисы и подчеркивания, например octo-org.",
  device: {
    steps: ["WireCat покажет одноразовый код.", "Откройте страницу сервиса, введите код и разрешите вход."],
  },
  ownApp: "Использовать свое приложение",
  ownGuide: "Как создать приложение",
  clientFile: "Выбрать файл клиента",
  clientFileOther: "Выбрать другой файл",
  clientFileChosen: (name) => `Выбран: ${name}. Он читается один раз, при входе.`,
  clientFileUnreadable: "Не удалось прочитать файл. Выберите скачанный JSON-файл.",
  clientId: "Application (client) ID",
  clientIdHint: "Оставьте пустым, чтобы войти через приложение WireCat.",
  noWireCatApp: (name) =>
    `В этой версии ${name} еще нет приложения WireCat для Google. Войдите через свое приложение Google: выберите файл его клиента.`,
  plans: {
    "tg:qr": TG_RU,
    "tg:phone": {
      ...TG_RU,
      steps: [
        "Введите номер телефона с + и кодом страны.",
        "Введите код, который Telegram пришлет сообщением в приложение Telegram.",
        TG_RU.steps[1] ?? "",
      ],
    },
    wa: {
      steps: [
        "Отсканируйте QR-код в WhatsApp на телефоне: Настройки → Связанные устройства → Привязка устройства.",
        "Затем WhatsApp отправит недавние чаты на этот компьютер. Не закрывайте его на телефоне, пока это не закончится.",
      ],
      kept: ["Вводить ничего не нужно: телефон и WhatsApp сами подтверждают, что это вы."],
    },
    "wa:phone": {
      steps: [
        "Введите номер телефона с + и кодом страны.",
        "WhatsApp покажет здесь код. На телефоне нажмите уведомление WhatsApp или откройте Настройки → Связанные устройства → Привязка устройства → Привязать по номеру телефона и введите код.",
        "Затем WhatsApp отправит недавние чаты на этот компьютер. Не закрывайте его на телефоне, пока это не закончится.",
      ],
      kept: [
        "Этот способ нужен, когда телефон не может отсканировать QR-код, например если WhatsApp открыт на этом же экране.",
        "Номер уходит только в WhatsApp, чтобы запросить код.",
      ],
    },
    "max:token": {
      steps: [
        "Откройте web.max.ru в браузере на этом компьютере и войдите там.",
        "Скопируйте значение __oneme_auth из инструментов разработчика браузера. Где оно, покажет следующий шаг.",
        "Вставьте его сюда. В max уйдет только токен из него.",
      ],
      time: "Заложите около трех минут.",
      kept: [
        "Токен уходит прямо в max на этом компьютере и сохраняется в системном хранилище паролей, а если его нет — в папке самого инструмента.",
        "Этот способ — на случай, если QR-код не подходит: токен из web.max.ru — тот же вход, что и в этой вкладке.",
      ],
    },
    max: {
      steps: ["Отсканируйте QR-код приложением MAX на телефоне."],
      time: "Код ждет сканирования до двух минут.",
      kept: ["Вводить ничего не нужно: телефон и MAX сами подтверждают, что это вы."],
    },
    zm: {
      steps: [
        "В первый раз: свое приложение в Zoom App Marketplace. Zoom пускает программу только через такое приложение, а приложение WireCat для всех еще не одобрил. Вы создаете его один раз, а инструкция показывает каждый экран.",
        "Когда спросят, вставьте его Public Client ID. Не Client ID и не Client Secret: инструмент не использует ни то, ни другое.",
        "Нажмите кнопку, чтобы открыть Zoom в браузере. Разрешаете доступ вы там, а не здесь.",
      ],
      guide: { url: ZOOM_APP_GUIDE, label: "Как создать приложение Zoom" },
      kept: [
        "Пароль от Zoom вводится только на странице самого Zoom.",
        "Инструмент может только то, что вы разрешите при создании приложения. В инструкции перечислены пять разрешений, чтобы читать встречи, расшифровки и итоги.",
      ],
    },
    drive: {
      steps: [
        "Нажмите кнопку, чтобы открыть Google в браузере.",
        "Выберите аккаунт и разрешите доступ к Диску, который запрашивает приложение WireCat.",
        "Вернитесь сюда. Окно само перейдет дальше.",
      ],
      kept: [
        "Пароль от Google вводится только на странице самого Google.",
        "Выбранные папки копируются только на этот компьютер.",
        "Вход сохраняется в системном хранилище паролей, а если его нет — в папке самого инструмента.",
      ],
      own: {
        text: "Войдите через свое приложение Google вместо приложения WireCat: клиент типа Desktop app из Google Cloud Console. Выберите его JSON-файл. Инструмент хранит клиента вместе со входом, так что файл больше не понадобится.",
      },
    },
    gcal: {
      steps: [
        "Нажмите кнопку, чтобы открыть Google в браузере.",
        "Выберите аккаунт и разрешите доступ к Календарю, который запрашивает приложение WireCat.",
        "Вернитесь сюда. Окно само перейдет дальше.",
      ],
      kept: [
        "Пароль от Google вводится только на странице самого Google.",
        "События копируются только на этот компьютер.",
        "Вход сохраняется в системном хранилище паролей, а если его нет — в папке самого инструмента.",
      ],
      own: {
        text: "Войдите через свое приложение Google вместо приложения WireCat: клиент типа Desktop app из Google Cloud Console. Выберите его JSON-файл. Инструмент хранит клиента вместе со входом, так что файл больше не понадобится.",
      },
    },
    ydisk: {
      steps: [
        {
          text: "Откройте страницу Яндекса для нового приложения и войдите в аккаунт, Диск которого хотите подключить. Если Яндекс спросит тип приложения, выберите «Для доступа к API или отладки».",
          link: { url: YANDEX_NEW_APP, label: "Открыть страницу Яндекса" },
        },
        "Введите любое название приложения и свою почту.",
        "В разделе «Доступ к данным» отметьте «Чтение всего Диска» и «Доступ к информации о Диске». «Запись в любом месте на Диске» отметьте, только если агент может менять файлы.",
        "Нажмите «Создать приложение» и скопируйте ClientID со страницы приложения.",
        {
          text: "Вставьте ClientID ниже и нажмите «Получить токен». Разрешите доступ, и Яндекс покажет токен.",
          link: {
            url: YANDEX_TOKEN,
            label: "Получить токен",
            ask: "ClientID",
            waits: "Кнопка заработает, когда вы вставите ClientID: 32 знака, цифры и латинские буквы от a до f.",
          },
        },
        "Вставьте токен в поле ниже. ydisk проверит его в Яндексе, прежде чем сохранить.",
      ],
      guide: { url: YDISK_GUIDE, label: "Как получить токен" },
      time: "В первый раз это займет около пяти минут.",
      kept: [
        "Пароль от Яндекса вводится только на странице самого Яндекса.",
        "Токен может только то, что вы разрешили при регистрации приложения.",
        "Токен сохраняется в системном хранилище паролей, а если его нет, в закрытом файле в папке инструмента.",
      ],
    },
    notion: {
      steps: [
        {
          text: "Откройте страницу токенов Notion, войдя в нужное рабочее пространство.",
          link: { url: NOTION_TOKENS, label: "Открыть страницу токенов Notion" },
        },
        "Нажмите «New token». Если такой кнопки нет, на вашем тарифе токены создают только владельцы пространства: попросите владельца. Токен внутреннего подключения тоже подходит и видит только страницы, к которым подключение добавили.",
        "Дайте токену любое имя, отметьте «Notion API» и выберите срок действия. Когда срок выйдет, войдите снова с новым токеном.",
        "Нажмите «Create token» и скопируйте его. Notion показывает его только один раз.",
        "Вставьте токен в поле ниже. notion проверит его в Notion, прежде чем сохранить.",
      ],
      guide: { url: NOTION_GUIDE, label: "Справка Notion" },
      time: "Около двух минут.",
      kept: [
        "Токен действует от вашего имени и видит те же страницы, что и вы. Чтобы отключить его, отзовите его в портале разработчика Notion.",
        "Токен сохраняется в системном хранилище паролей, а если его нет, в закрытом файле в папке инструмента.",
      ],
    },
    attio: {
      steps: [
        {
          text: "Откройте Attio и войдите в нужное рабочее пространство. Токен доступа может создать только администратор пространства.",
          link: { url: ATTIO_APP, label: "Открыть Attio" },
        },
        "В меню рядом с названием пространства выберите «Workspace settings», затем вкладку «Developers».",
        "Нажмите «+ New access token» и дайте токену любое название.",
        "В разделе «Scopes» дайте чтение и запись для записей, заметок и задач и чтение настроек объектов и пользователей (record_permission:read-write, note:read-write, task:read-write, object_configuration:read, user_management:read). Чтобы агент только читал, дайте read вместо каждого read-write.",
        "Сохраните токен и скопируйте его.",
        "Вставьте токен в поле ниже. attio проверит его в Attio, прежде чем сохранить.",
      ],
      guide: { url: ATTIO_GUIDE, label: "Справка Attio" },
      time: "Около двух минут.",
      kept: [
        "Токен может делать только то, что разрешают его права, и не истекает. Чтобы отключить его, удалите его на той же странице «Developers».",
        "Токен сохраняется в системном хранилище паролей, а если его нет, в закрытом файле в папке инструмента.",
      ],
    },
    linear: {
      steps: [
        {
          text: "Откройте настройки «Security & access» в Linear, войдя в нужное рабочее пространство.",
          link: { url: LINEAR_SECURITY, label: "Открыть настройки Linear" },
        },
        "Создайте личный API-ключ. Если Linear этого не предлагает, администратор запретил ключи участникам: попросите его разрешить.",
        "Дайте ключу право «Read» — этого хватает для синхронизации. Добавьте «Write», если агент должен менять задачи.",
        "Ключ можно ограничить отдельными командами. Тогда на этот компьютер копируются данные только этих команд.",
        "Скопируйте ключ и вставьте его в поле ниже. lnr проверит его в Linear, прежде чем сохранить.",
      ],
      guide: { url: LINEAR_GUIDE, label: "Справка Linear" },
      time: "Около двух минут.",
      kept: [
        "Ключ может делать только то, что разрешают его права и команды. Чтобы отключить его, отзовите его в тех же настройках «Security & access».",
        "Ключ сохраняется в системном хранилище паролей, а если его нет, в закрытом файле в папке инструмента.",
      ],
    },
    ...GITHUB_PLANS.ru,
    wordpress: {
      steps: [
        "Откройте консоль сайта под пользователем, от имени которого будет работать агент, и перейдите в «Пользователи → Профиль», а если вы не администратор, в «Профиль».",
        "В разделе «Пароли приложений» введите название, например WireCat, и добавьте новый пароль приложения.",
        "Скопируйте пароль, который покажет WordPress. Он показывается только один раз. Пробелы в нем можно оставить.",
        "Введите ниже адрес сайта и имя пользователя и вставьте пароль. wordpress проверит их на вашем сайте, прежде чем сохранить.",
      ],
      guide: { url: WORDPRESS_GUIDE, label: "Руководство WordPress по паролям приложений" },
      time: "Около двух минут.",
      kept: [
        "Пароль может делать то же, что ваш пользователь WordPress, и не больше. Чтобы отключить его, отзовите его в том же списке «Пароли приложений».",
        "Пароль сохраняется в системном хранилище паролей, а если его нет, в закрытом файле в папке инструмента.",
      ],
    },
    "email:microsoft": {
      steps: [
        "Введите адрес почты. Сервер найдется по нему.",
        "Только Outlook.com, Hotmail и Live: сначала включите IMAP. В Outlook в браузере откройте Settings → Mail → Forwarding and IMAP (так в английском интерфейсе), включите Let devices and apps use IMAP и сохраните.",
        "Нажмите кнопку, чтобы открыть Microsoft в браузере. Войдите там и разрешите доступ приложению WireCat. Затем вернитесь сюда.",
      ],
      kept: [
        "Пароль от Microsoft вводится только на странице самого Microsoft.",
        "Microsoft попросит три разрешения: оставаться в системе (чтобы синхронизация не требовала нового входа), читать и изменять почту, отправлять письма от вашего имени. Синхронизация только читает. Письмо уходит, только когда об этом попросите вы или ваш агент.",
        "Почта копируется только на этот компьютер. Синхронизация никогда не меняет ваш ящик.",
        "Вход сохраняется в системном хранилище паролей, а если его нет — в папке самого инструмента.",
      ],
      own: {
        text: "Если ваша организация не разрешает приложение WireCat, зарегистрируйте свое приложение Microsoft и вставьте сюда его Application (client) ID. Он сохранится только для этого профиля.",
        guide: MICROSOFT_APP_GUIDE,
      },
    },
    "email:gmail": {
      steps: [
        "Введите адрес Gmail.",
        "Дальше создайте пароль приложения по показанным шагам и вставьте его там же.",
        "Gmail проверит пароль до того, как что-то сохранится.",
      ],
      kept: [
        "Пароль от Google остается у вас: программа его не видит. Пароль приложения можно удалить в аккаунте Google в любой момент — тогда программа потеряет доступ.",
        "Почта копируется только на этот компьютер. Синхронизация никогда не меняет ваш ящик.",
        "Пароль приложения сохраняется в системном хранилище паролей, а если его нет — в папке самого инструмента.",
      ],
    },
    "email:gmail:browser": {
      steps: [
        "Нажмите кнопку, чтобы открыть Google в браузере. Выберите аккаунт и разрешите приложению WireCat доступ к Gmail. Затем вернитесь сюда.",
        "Сначала Google может показать экран «Приложение не проверено»: проверка приложения WireCat еще не закончена. Нажмите на этом экране ссылку, которая ведет дальше к приложению.",
      ],
      kept: [
        "Пароль от Google вводится только на странице самого Google.",
        "Google попросит разрешение читать, изменять и отправлять почту Gmail: более узкого доступа для почтовых программ у него нет. Синхронизация только читает.",
        "Вход сохраняется в системном хранилище паролей, а если его нет — в папке самого инструмента.",
      ],
      own: {
        text: "Войдите через свое приложение Google вместо приложения WireCat: клиент типа Desktop app из Google Cloud Console. Выберите его JSON-файл или введите Client ID и secret. Инструмент хранит клиента вместе со входом, так что файл больше не понадобится.",
        guide: GOOGLE_APP_GUIDE,
      },
    },
    "email:imap": {
      steps: [
        "Введите адрес почты. Сервер найдется по нему. Для незнакомого домена в DNS и в открытые списки почтовых серверов уходит только домен, а не весь адрес.",
        "Создайте пароль приложения в настройках почты — отдельный пароль только для этой программы. Основной пароль остается в секрете, а пароль приложения можно удалить в любой момент. В некоторых сервисах нужно еще включить IMAP.",
        "Вставьте сюда пароль приложения. Он проверяется на сервере до того, как что-то сохранится.",
      ],
      guide: { url: PROVIDERS_GUIDE, label: "Шаги для Яндекса, iCloud, Mail.ru и других" },
      kept: [
        "Почта копируется только на этот компьютер. Синхронизация никогда не меняет ваш ящик.",
        "Пароль приложения сохраняется в системном хранилище паролей, а если его нет — в папке самого инструмента.",
      ],
    },
  },
}

const TG_ES: Plan = {
  appKeys: true,
  steps: [
    "Escanea un código QR en Telegram en el teléfono: Ajustes → Dispositivos → Vincular dispositivo.",
    "Si tu cuenta tiene verificación en dos pasos: su contraseña.",
  ],
  time: "Cuenta con unos cinco minutos.",
  kept: [
    "Tu número y los códigos solo van a Telegram.",
    "La contraseña de dos pasos nunca se guarda. Telegram recibe solo una prueba calculada a partir de ella, no la contraseña.",
    "Las claves de la aplicación (api_id y api_hash) se guardan en el almacén de contraseñas del sistema, o en la carpeta de la propia herramienta si no hay ninguno, para no volver a pedirlas.",
    "El inicio de sesión se guarda en este equipo, en la carpeta de la propia herramienta.",
  ],
}

const es: PlanText = {
  what: "Qué va a pasar",
  time: "Cuánto tarda",
  kept: "Qué pasa con lo que compartes",
  start: "Empezar",
  wirecat: "WireCat no guarda copia: lo que escribes va directo a la herramienta en este equipo.",
  pick: "¿Dónde está tu correo?",
  providers: {
    microsoft: { name: "Microsoft", detail: "Outlook.com, Hotmail, Live y Microsoft 365" },
    gmail: { name: "Gmail", detail: "Gmail y Google Workspace" },
    imap: { name: "Otro servidor de correo", detail: "Yandex, iCloud, Mail.ru, Fastmail, un dominio propio…" },
  },
  address: "Dirección de correo",
  password: "Contraseña de aplicación",
  token: "Token",
  site: "Dirección del sitio",
  siteHint: "Como blog.example.com o https://example.com/blog.",
  login: "Nombre de usuario",
  appPassword: "Contraseña de aplicación",
  needSite: "Escribe primero la dirección del sitio.",
  badSite:
    "Escribe la dirección como https://… o solo el nombre del sitio, sin http://, nombre de usuario ni signo de interrogación.",
  badLogin: "Escribe el nombre de usuario en una línea, sin dos puntos.",
  needLogin: "Escribe primero tu nombre de usuario.",
  needAppPassword: "Pega primero la contraseña de aplicación.",
  needAddress: "Escribe primero la dirección de correo.",
  needPassword: "Pega primero la contraseña de aplicación, o usa tu propia app abajo.",
  needToken: "Pega primero el token.",
  owner: "Cuenta u organización",
  ownerHint: "El usuario u organización de GitHub que lee este perfil, como octo-org.",
  ownerOptional: "Cuenta u organización (opcional)",
  ownerOptionalHint: "Déjalo vacío si la aplicación está en una sola cuenta.",
  needOwner: "Escribe primero la cuenta u organización.",
  badOwner: "Escribe el nombre como lo muestra GitHub: letras, cifras, puntos, guiones y guiones bajos, como octo-org.",
  device: {
    steps: [
      "WireCat muestra un código de un solo uso.",
      "Abre la página del servicio, escribe el código y permite el inicio de sesión.",
    ],
  },
  ownApp: "Usar mi propia app",
  ownGuide: "Cómo crear la app",
  clientFile: "Elegir el archivo del cliente",
  clientFileOther: "Elegir otro archivo",
  clientFileChosen: (name) => `Elegido: ${name}. Se lee una vez, al iniciar sesión.`,
  clientFileUnreadable: "No se pudo leer el archivo. Elige el JSON que descargaste.",
  clientId: "Application (client) ID",
  clientIdHint: "Déjalo vacío para entrar con la app de WireCat.",
  noWireCatApp: (name) =>
    `Esta versión de ${name} aún no tiene app de WireCat para Google. Entra con una app de Google propia: elige el archivo de su cliente.`,
  plans: {
    "tg:qr": TG_ES,
    "tg:phone": {
      ...TG_ES,
      steps: [
        "Escribe tu número de teléfono con + y el prefijo del país.",
        "Escribe el código que Telegram envía como mensaje a tu app de Telegram.",
        TG_ES.steps[1] ?? "",
      ],
    },
    wa: {
      steps: [
        "Escanea un código QR en WhatsApp en el teléfono: Ajustes → Dispositivos vinculados → Vincular un dispositivo.",
        "Después WhatsApp envía tus chats recientes a este equipo. Mantenlo abierto en el teléfono hasta que termine.",
      ],
      kept: ["No hay que escribir nada: el teléfono y WhatsApp confirman que eres tú."],
    },
    "wa:phone": {
      steps: [
        "Escribe tu número de teléfono con + y el prefijo del país.",
        "WhatsApp muestra aquí un código. En el teléfono, toca la notificación de WhatsApp, o abre Ajustes → Dispositivos vinculados → Vincular un dispositivo → Vincular con el número de teléfono, y escribe el código.",
        "Después WhatsApp envía tus chats recientes a este equipo. Mantenlo abierto en el teléfono hasta que termine.",
      ],
      kept: [
        "Úsalo cuando el teléfono no puede escanear un código QR, por ejemplo si WhatsApp está abierto en esta misma pantalla.",
        "Tu número va solo a WhatsApp, para pedir el código.",
      ],
    },
    "max:token": {
      steps: [
        "Abre web.max.ru en un navegador de este equipo e inicia sesión allí.",
        "Copia el valor de __oneme_auth desde las herramientas de desarrollo del navegador. El siguiente paso muestra dónde.",
        "Pégalo aquí. Solo el token que contiene va a max.",
      ],
      time: "Calcula unos tres minutos.",
      kept: [
        "El token va directo a max en este equipo y se guarda en el almacén de contraseñas del sistema, o en la carpeta de la propia herramienta si no hay ninguno.",
        "Úsalo cuando el código QR no te sirva: un token copiado de web.max.ru es la misma sesión que esa pestaña.",
      ],
    },
    max: {
      steps: ["Escanea un código QR con la app MAX en el teléfono."],
      time: "El código espera el escaneo hasta dos minutos.",
      kept: ["No hay que escribir nada: el teléfono y MAX confirman que eres tú."],
    },
    zm: {
      steps: [
        "La primera vez: una app propia en Zoom App Marketplace. Zoom solo deja entrar a un programa a través de una app así, y aún no ha aprobado una app de WireCat para todos. La creas una vez, y la guía muestra cada pantalla.",
        "Cuando se pida, pega su Public Client ID. No el Client ID ni el Client Secret: la herramienta no usa ninguno.",
        "Pulsa el botón para abrir Zoom en el navegador. Apruebas el acceso allí, no aquí.",
      ],
      guide: { url: ZOOM_APP_GUIDE, label: "Cómo crear la app de Zoom" },
      kept: [
        "Tu contraseña de Zoom solo se escribe en la propia página de Zoom.",
        "La herramienta solo puede hacer lo que permitas al crear la app. La guía lista los cinco permisos para leer reuniones, transcripciones y resúmenes.",
      ],
    },
    drive: {
      steps: [
        "Pulsa el botón para abrir Google en el navegador.",
        "Elige la cuenta y permite el acceso a Drive que pide la app de WireCat.",
        "Vuelve aquí. La ventana continúa sola.",
      ],
      kept: [
        "Tu contraseña de Google solo se escribe en la propia página de Google.",
        "Las carpetas que elijas se copian solo a este equipo.",
        "El inicio de sesión se guarda en el almacén de contraseñas del sistema, o en la carpeta de la propia herramienta si no hay ninguno.",
      ],
      own: {
        text: "Entra con una app de Google propia en lugar de la de WireCat: un cliente Desktop app de Google Cloud Console. Elige su archivo JSON. La herramienta guarda el cliente con el inicio de sesión, así que el archivo no hace falta otra vez.",
      },
    },
    gcal: {
      steps: [
        "Pulsa el botón para abrir Google en el navegador.",
        "Elige la cuenta y permite el acceso a Calendar que pide la app de WireCat.",
        "Vuelve aquí. La ventana continúa sola.",
      ],
      kept: [
        "Tu contraseña de Google solo se escribe en la propia página de Google.",
        "Tus eventos se copian solo a este equipo.",
        "El inicio de sesión se guarda en el almacén de contraseñas del sistema, o en la carpeta de la propia herramienta si no hay ninguno.",
      ],
      own: {
        text: "Entra con una app de Google propia en lugar de la de WireCat: un cliente Desktop app de Google Cloud Console. Elige su archivo JSON. La herramienta guarda el cliente con el inicio de sesión, así que el archivo no hace falta otra vez.",
      },
    },
    ydisk: {
      steps: [
        {
          text: "Abre la página de Yandex para una aplicación nueva e inicia sesión con la cuenta cuyo Disk quieres usar. Si Yandex pregunta el tipo de aplicación, elige «Для доступа к API или отладки» (para acceso a la API o depuración).",
          link: { url: YANDEX_NEW_APP, label: "Abrir la página de Yandex" },
        },
        "Escribe cualquier nombre para la aplicación y tu correo.",
        "En acceso a los datos («Доступ к данным») marca «Чтение всего Диска» (leer todo el Disk) y «Доступ к информации о Диске» (información del Disk). Marca «Запись в любом месте на Диске» (escribir en cualquier lugar) solo si tu agente puede cambiar archivos.",
        "Crea la aplicación («Создать приложение») y copia su ClientID de la página de la aplicación.",
        {
          text: "Pega el ClientID abajo y pulsa «Obtener el token». Permite el acceso y Yandex muestra el token.",
          link: {
            url: YANDEX_TOKEN,
            label: "Obtener el token",
            ask: "ClientID",
            waits: "El botón funciona cuando pegas el ClientID: 32 caracteres, cifras y letras de la a a la f.",
          },
        },
        "Pega el token en el campo de abajo. ydisk lo comprueba con Yandex antes de guardarlo.",
      ],
      guide: { url: YDISK_GUIDE, label: "Cómo conseguir el token" },
      time: "La primera vez, unos cinco minutos.",
      kept: [
        "Tu contraseña de Yandex se escribe solo en la página de Yandex.",
        "El token solo puede lo que permitiste al registrar la aplicación.",
        "El token se guarda en el almacén de contraseñas del sistema o, si no lo hay, en un archivo privado en la carpeta de la herramienta.",
      ],
    },
    notion: {
      steps: [
        {
          text: "Abre la página de tokens de Notion, con la sesión iniciada en el espacio de trabajo que quieres usar.",
          link: { url: NOTION_TOKENS, label: "Abrir la página de tokens de Notion" },
        },
        "Pulsa New token. Si no aparece, en tu plan solo los propietarios del espacio crean tokens: pídeselo a uno. El token de una conexión interna también sirve y solo ve las páginas compartidas con ella.",
        "Ponle al token cualquier nombre, marca Notion API y elige cuánto dura. Cuando caduque, inicia sesión de nuevo con otro.",
        "Pulsa Create token y cópialo. Notion lo muestra solo esta vez.",
        "Pega el token en el campo de abajo. notion lo comprueba con Notion antes de guardarlo.",
      ],
      guide: { url: NOTION_GUIDE, label: "Ayuda de Notion" },
      time: "Unos dos minutos.",
      kept: [
        "El token actúa en tu nombre y ve las páginas que tú ves. Para desactivarlo, revócalo en el portal de desarrolladores de Notion.",
        "El token se guarda en el almacén de contraseñas del sistema o, si no lo hay, en un archivo privado en la carpeta de la herramienta.",
      ],
    },
    attio: {
      steps: [
        {
          text: "Abre Attio e inicia sesión en el espacio de trabajo que quieres usar. Solo un administrador del espacio puede crear un token de acceso.",
          link: { url: ATTIO_APP, label: "Abrir Attio" },
        },
        "En el menú junto al nombre del espacio, elige Workspace settings y después la pestaña Developers.",
        "Pulsa + New access token y ponle cualquier nombre.",
        "En Scopes, dale lectura y escritura de registros, notas y tareas, y lectura de configuración de objetos y gestión de usuarios (record_permission:read-write, note:read-write, task:read-write, object_configuration:read, user_management:read). Para solo lectura, da read en lugar de cada read-write.",
        "Guarda el token y cópialo.",
        "Pega el token en el campo de abajo. attio lo comprueba con Attio antes de guardarlo.",
      ],
      guide: { url: ATTIO_GUIDE, label: "Ayuda de Attio" },
      time: "Unos dos minutos.",
      kept: [
        "El token solo puede hacer lo que permiten sus permisos y no caduca. Para desactivarlo, bórralo en la misma página Developers.",
        "El token se guarda en el almacén de contraseñas del sistema o, si no lo hay, en un archivo privado en la carpeta de la herramienta.",
      ],
    },
    linear: {
      steps: [
        {
          text: "Abre los ajustes Security & access de Linear, con la sesión iniciada en el espacio de trabajo que quieres usar.",
          link: { url: LINEAR_SECURITY, label: "Abrir ajustes de Linear" },
        },
        "Crea una clave de API personal. Si Linear no lo ofrece, un administrador desactivó las claves para los miembros: pídele que lo permita.",
        "Dale acceso Read, que basta para sincronizar. Añade Write si tu agente debe cambiar incidencias.",
        "Puedes limitar la clave a algunos equipos. Entonces solo se copian los datos de esos equipos.",
        "Copia la clave y pégala en el campo de abajo. lnr la comprueba con Linear antes de guardarla.",
      ],
      guide: { url: LINEAR_GUIDE, label: "Ayuda de Linear" },
      time: "Unos dos minutos.",
      kept: [
        "La clave solo puede hacer lo que permiten sus permisos y equipos. Para desactivarla, revócala en los mismos ajustes Security & access.",
        "La clave se guarda en el almacén de contraseñas del sistema o, si no lo hay, en un archivo privado en la carpeta de la herramienta.",
      ],
    },
    ...GITHUB_PLANS.es,
    wordpress: {
      steps: [
        "Abre el escritorio de tu sitio con la sesión del usuario con el que actuará tu agente y ve a Usuarios → Perfil, o a Perfil si no eres administrador.",
        "En Contraseñas de aplicación, escribe un nombre como WireCat y añade una nueva contraseña de aplicación.",
        "Copia la contraseña que muestra WordPress. Solo se muestra esta vez. Los espacios pueden quedarse.",
        "Escribe abajo la dirección del sitio y tu nombre de usuario, y pega la contraseña. wordpress los comprueba con tu sitio antes de guardarlos.",
      ],
      guide: { url: WORDPRESS_GUIDE, label: "Guía de WordPress sobre contraseñas de aplicación" },
      time: "Unos dos minutos.",
      kept: [
        "La contraseña puede hacer lo mismo que tu usuario de WordPress, nada más. Para desactivarla, revócala en la misma lista de Contraseñas de aplicación.",
        "La contraseña se guarda en el almacén de contraseñas del sistema o, si no lo hay, en un archivo privado en la carpeta de la herramienta.",
      ],
    },
    "email:microsoft": {
      steps: [
        "Escribe tu dirección de correo. El servidor se encuentra a partir de ella.",
        "Solo Outlook.com, Hotmail y Live: activa IMAP primero. En Outlook en la web abre Settings → Mail → Forwarding and IMAP (así en la interfaz en inglés), activa Let devices and apps use IMAP y guarda.",
        "Pulsa el botón para abrir Microsoft en el navegador. Inicia sesión allí y permite el acceso a la app de WireCat. Después vuelve aquí.",
      ],
      kept: [
        "Tu contraseña de Microsoft solo se escribe en la propia página de Microsoft.",
        "Microsoft pide tres cosas: mantener la sesión (para que la sincronización no pida entrar de nuevo), leer y cambiar tu correo, y enviar correo en tu nombre. La sincronización solo lee. Un correo se envía solo cuando tú o tu agente lo pedís.",
        "Tu correo se copia solo a este equipo. La sincronización nunca cambia tu buzón.",
        "El inicio de sesión se guarda en el almacén de contraseñas del sistema, o en la carpeta de la propia herramienta si no hay ninguno.",
      ],
      own: {
        text: "Si tu organización no permite la app de WireCat, registra una app de Microsoft propia y pega aquí su Application (client) ID. Se guarda solo para este perfil.",
        guide: MICROSOFT_APP_GUIDE,
      },
    },
    "email:gmail": {
      steps: [
        "Escribe tu dirección de Gmail.",
        "Después, crea una contraseña de aplicación con los pasos que se muestran y pégala allí.",
        "Gmail comprueba la contraseña antes de guardar nada.",
      ],
      kept: [
        "Tu contraseña de Google se queda contigo: el programa no la ve. Puedes borrar la contraseña de aplicación en tu cuenta de Google cuando quieras, y el programa pierde el acceso.",
        "Tu correo se copia solo a este equipo. La sincronización nunca cambia tu buzón.",
        "La contraseña de aplicación se guarda en el almacén de contraseñas del sistema, o en la carpeta de la propia herramienta si no hay ninguno.",
      ],
    },
    "email:gmail:browser": {
      steps: [
        "Pulsa el botón para abrir Google en el navegador. Elige la cuenta y permite el acceso a Gmail, con la app de WireCat. Después vuelve aquí.",
        "Google puede mostrar antes una pantalla de «app no verificada»: su revisión de la app de WireCat no ha terminado. Usa el enlace de esa pantalla que lleva a la app.",
      ],
      kept: [
        "Tu contraseña de Google se escribe solo en la propia página de Google.",
        "Google pide leer, cambiar y enviar tu Gmail: no ofrece un acceso más limitado para programas de correo. La sincronización solo lee.",
        "La sesión se guarda en el almacén de contraseñas del sistema, o en la carpeta de la propia herramienta si no hay ninguno.",
      ],
      own: {
        text: "Entra con una app de Google propia en lugar de la de WireCat: un cliente Desktop app de Google Cloud Console. Elige su archivo JSON, o escribe su client ID y su secret. La herramienta guarda el cliente con la sesión, así que el archivo no vuelve a hacer falta.",
        guide: GOOGLE_APP_GUIDE,
      },
    },
    "email:imap": {
      steps: [
        "Escribe tu dirección de correo. El servidor se encuentra a partir de ella. Para un dominio que la herramienta no conoce, solo el dominio, nunca la dirección entera, va al DNS y a las listas públicas de servidores de correo.",
        "Crea una contraseña de aplicación en los ajustes de tu correo: una contraseña solo para este programa. Tu contraseña principal sigue en secreto, y puedes borrar la de aplicación cuando quieras. Algunos servicios piden además activar IMAP.",
        "Pega aquí la contraseña de aplicación. Se comprueba con el servidor antes de guardar nada.",
      ],
      guide: { url: PROVIDERS_GUIDE, label: "Pasos para Yandex, iCloud, Mail.ru y otros" },
      kept: [
        "Tu correo se copia solo a este equipo. La sincronización nunca cambia tu buzón.",
        "La contraseña de aplicación se guarda en el almacén de contraseñas del sistema, o en la carpeta de la propia herramienta si no hay ninguno.",
      ],
    },
  },
}

export const planMessages: Messages<PlanText> = { en, ru, es }

/** `route` names a second way within the method, such as Gmail in the browser. */
export const planFor = (m: PlanText, tool: string, method: string | null, route?: string | null): Plan | undefined =>
  (route ? m.plans[`${tool}:${method}:${route}`] : undefined) ?? m.plans[`${tool}:${method}`] ?? m.plans[tool]
