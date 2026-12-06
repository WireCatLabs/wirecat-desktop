import type { Lang } from "@/i18n"
import type { Plan } from "./messages-plan"

/**
 * gthb's two ways in, checked in github-cli `docs/installation.md` after PR #46 (2026-12-06): WireCat App installed on
 * an account or organization for chosen repositories, a one-time code on github.com/login/device that works for 15
 * minutes, no server of the app's own, `--owner` when it is installed on several; the fine-grained token's resource
 * owner and its five read-only permissions; the sign-in in the keyring, else a private file.
 */
const APP_INSTALL = "https://github.com/apps/wirecat-app/installations/new"
const TOKEN_NEW = "https://github.com/settings/personal-access-tokens/new"

export const GITHUB_PLANS: Record<Lang, Record<string, Plan>> = {
  en: {
    "gthb:app": {
      steps: [
        {
          text: "Install WireCat App on your GitHub account or organization and choose the repositories it may read. Once is enough.",
          link: { url: APP_INSTALL, label: "Install WireCat App" },
        },
        "WireCat shows a one-time code. Open GitHub's page, enter the code and allow WireCat App.",
        "If the app is on several accounts, type the one this profile reads below, or choose it from the list WireCat shows after the code.",
      ],
      time: "Allow about five minutes. The code works for 15 minutes.",
      kept: [
        "The code goes only to GitHub. WireCat App has no server: this computer asks GitHub directly.",
        "The sign-in is saved in your system's password store, or in a private file in the tool's own folder when there is none.",
      ],
    },
    "gthb:token": {
      steps: [
        {
          text: "Make a fine-grained personal access token on GitHub. Its resource owner is the account or organization this profile reads.",
          link: { url: TOKEN_NEW, label: "Open GitHub tokens" },
        },
        "Give it only the repositories you will copy, and only Read-only permissions: Metadata, Contents, Issues, Pull requests and Actions.",
        "Type the resource owner below and paste the token. gthb checks it with GitHub before it keeps it.",
      ],
      time: "Allow about five minutes.",
      kept: [
        "The token can only read what you gave it. To stop it, delete it on the same GitHub page.",
        "The token is saved in your system's password store, or in a private file in the tool's own folder when there is none.",
      ],
    },
  },
  ru: {
    "gthb:app": {
      steps: [
        {
          text: "Установите WireCat App в свой аккаунт или организацию на GitHub и выберите репозитории, которые она может читать. Это нужно сделать один раз.",
          link: { url: APP_INSTALL, label: "Установить WireCat App" },
        },
        "WireCat покажет одноразовый код. Откройте страницу GitHub, введите код и разрешите доступ WireCat App.",
        "Если приложение установлено в нескольких аккаунтах, впишите ниже тот, который читает этот профиль, или выберите его из списка, который WireCat покажет после кода.",
      ],
      time: "Около пяти минут. Код действует 15 минут.",
      kept: [
        "Код уходит только в GitHub. У WireCat App нет своего сервера: этот компьютер обращается к GitHub напрямую.",
        "Вход сохраняется в системном хранилище паролей, а если его нет, в закрытом файле в папке инструмента.",
      ],
    },
    "gthb:token": {
      steps: [
        {
          text: "Создайте на GitHub fine-grained personal access token. Его владелец ресурсов (Resource owner) — аккаунт или организация, которую читает этот профиль.",
          link: { url: TOKEN_NEW, label: "Открыть токены GitHub" },
        },
        "Дайте ему только те репозитории, которые нужно копировать, и только права «Read-only»: Metadata, Contents, Issues, Pull requests и Actions.",
        "Впишите ниже владельца ресурсов и вставьте токен. gthb проверит его в GitHub, прежде чем сохранить.",
      ],
      time: "Около пяти минут.",
      kept: [
        "Токен может только читать то, что вы ему дали. Чтобы отключить его, удалите его на той же странице GitHub.",
        "Токен сохраняется в системном хранилище паролей, а если его нет, в закрытом файле в папке инструмента.",
      ],
    },
  },
  es: {
    "gthb:app": {
      steps: [
        {
          text: "Instala WireCat App en tu cuenta u organización de GitHub y elige los repositorios que puede leer. Basta con hacerlo una vez.",
          link: { url: APP_INSTALL, label: "Instalar WireCat App" },
        },
        "WireCat muestra un código de un solo uso. Abre la página de GitHub, escribe el código y permite WireCat App.",
        "Si la aplicación está en varias cuentas, escribe abajo la que lee este perfil, o elígela de la lista que WireCat muestra después del código.",
      ],
      time: "Unos cinco minutos. El código vale 15 minutos.",
      kept: [
        "El código va solo a GitHub. WireCat App no tiene servidor: este ordenador pregunta a GitHub directamente.",
        "El inicio de sesión se guarda en el almacén de contraseñas del sistema o, si no lo hay, en un archivo privado en la carpeta de la herramienta.",
      ],
    },
    "gthb:token": {
      steps: [
        {
          text: "Crea en GitHub un fine-grained personal access token. Su propietario de recursos (Resource owner) es la cuenta u organización que lee este perfil.",
          link: { url: TOKEN_NEW, label: "Abrir tokens de GitHub" },
        },
        "Dale solo los repositorios que vas a copiar y solo permisos Read-only: Metadata, Contents, Issues, Pull requests y Actions.",
        "Escribe abajo el propietario de recursos y pega el token. gthb lo comprueba con GitHub antes de guardarlo.",
      ],
      time: "Unos cinco minutos.",
      kept: [
        "El token solo puede leer lo que le diste. Para desactivarlo, bórralo en la misma página de GitHub.",
        "El token se guarda en el almacén de contraseñas del sistema o, si no lo hay, en un archivo privado en la carpeta de la herramienta.",
      ],
    },
  },
}
