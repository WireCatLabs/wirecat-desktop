# 2026-12-13 — WireCat на другом компьютере (WireCat Box)

Агент: `remote-host` · ветка: `feat/remote-host` · начато: `16:10` Europe/Madrid

---

## 1. Задачи

**TASK-164 · Режим сервера (d) и SSH (c) для WireCat Box: дизайн и первая фаза**
Статус: сделано (фаза 1), остальное в плане.
План: [docs/dev/plans/2026-12-13-remote-box.md](../dev/plans/2026-12-13-remote-box.md). Шов — граница команд, не
`run.rs`: бокс запускает тот же бинарник как `wirecat-desktop --serve-stdio` и отвечает теми же функциями команд;
SSH и потом WebSocket — транспорты одного протокола JSON-строк. Фаза 1: Settings → «WireCat on another computer»,
адрес SSH, список инструментов на боксе с версиями, профили инструмента и его проверка (`doctor --json`).
На живом боксе не проверено: `radxa7a`, `radxa7a.local` и Tailscale не резолвились с ноутбука (FIND-289).

**TASK-165 · Фаза 2: страница «Инструменты» на боксе по SSH; задел фазы 4**
Статус: сделано в коде и тестах, на плате не проверено (плата офлайн). Ветка `feat/remote-box-tools` поверх
`feat/remote-host`. Одно `ssh` на бокс держится открытым; события `Channel` идут строками `{id, event}`; окно ходит
через `remote_invoke` (имя команды из `remote::SERVED`, проверяется на обеих сторонах). На боксе: установка и
обновление, свой Node.js 24, вход (QR, код, ответы в окне, страница в браузере через `ssh -L`), синхронизация,
состояние keyring. Все остальное отклоняется по имени, без подмены на ноутбук (`src/platform/box.ts`). arm64 в
apt-репозиторий — отдельный PR #564. systemd-юнит для `--serve-stdio` не нужен (его запускает `ssh` на одно
соединение); набросок юнита для `--serve` — в плане.

**TASK-166 · Расписания синхронизации на боксе (решение Славы B, 2026-12-13)**
Статус: сделано в коде и тестах, на плате не проверено. Ветка `feat/remote-box-schedules` поверх
`feat/remote-box-tools`. Бокс отдает `sync_schedule_set` (список команд по-прежнему фиксированный; `sync_schedule_test`
не отдается — его зовут только Settings этого компьютера). Таймер пишет сам CLI (`schedule command`, systemd user
timer на боксе). Новое расписание бокс отклоняет (`remote::timer_refusal`), если таймеры не получат
`WIRECAT_CREDENTIAL_STORAGE=keyring` (окружение user-менеджера, `systemctl --user show-environment`), если у
пользователя нет linger или systemd не отвечает; выключить можно всегда. `box_status` отдает `timers`, BoxBar
показывает причину и строку-исправление. Закрытый keyring при запуске — см. FIND-292, FIND-293, RISK-134.
Dev-mock: `?section=tools&box=<host>&remote=locked` (у tg personal упавший прогон по расписанию),
`&remote=timers-files|nolinger|notimers`. Попутно: `batch-update.test.tsx` падает и без этих изменений.

**TASK-167 · Обновление Desktop через apt на arm64 (решение Славы A, 2026-12-13)**
Статус: PR #566 поверх #564. Путь apt уже был (`Kind::Apt`, PackageKit + polkit, правило 6), но включался только на
x86_64. Теперь `package_update::source_serves`: путь apt, если установленный `wirecat.sources` перечисляет
архитектуру машины (или поля нет). `pkexec apt-get` не добавлен: PackageKit — существующий путь, пакет называется
`wirecat`, а не `wirecat-desktop`. Нет PackageKit — уже обработано (`?update=apt&update-fail=unavailable`).

**TASK-168 · Проверка #563, #565, #567 на настоящей плате (radxa@192.168.1.86)**
Статус: сделано, багов в коде PR не найдено. Сборка arm64: dry run релиза на ветке `feat/remote-box-schedules`
(run 49146600970, артефакт `release-ubuntu-22.04-arm`, без тега и без публикации), AppImage распакован на плате (нет
libfuse2) в `~/Applications/wirecat-pr567`. Ноутбук: настоящий `remote::invoke` (тот же код, что за `remote_invoke`
окна) из временного `#[ignore]`-теста, не закоммичен; окно Tauri не запускалось (Wayland, кликать нечем), состояния
окна — моки браузера. Подробно FIND-294.

**TASK-169 · Состояние бокса и Wi-Fi в Desktop** (просьба Славы 2026-12-13, «не переусложняем»). Одна панель над
инструментами бокса на странице «Инструменты»: температура, память, диск, время работы, Wi-Fi, Tailscale, keyring,
обновления; список сетей Wi-Fi и подключение к выбранной. Два новых серверных метода: `box_health`, `wifi_connect`
(`src-tauri/src/box_health.rs`). PR поверх #567.

**TASK-170 · Первый запуск спрашивает, где работает WireCat (решение Славы 2026-12-13) + черновик заметок 0.13.0**
Статус: сделано в коде и тестах; на плате не проверено (FIND-302). Ветка `feat/remote-box-first-run` поверх #570.
На шаге «Начало» — выбор «На этом компьютере» (по умолчанию, дальше прежний поток) или «На другом компьютере (WireCat
Box)». Второй показывает ту же форму, что в Settings (`RemoteSetting bare`, без второй формы); кнопка держится, пока
бокс не ответил на Look, потом «Open Tools on <host>» завершает настройку и открывает «Инструменты» на боксе. Шаги
«Компьютер»…«Готово» про этот компьютер и для бокса пропускаются; выборы «На этом компьютере» (автозапуск, ночная
синхронизация) скрыты и не применяются. Мок: `?onboarding=welcome&where=box`. Заметки: `docs/releases/0.13.0.md`.

## 2. Вопросы Славы

Нет.

## 3. Находки

**FIND-289 · Бокс не виден с ноутбука в этой сессии**
`ssh radxa7a` и `ssh radxa@radxa7a.local` — «Could not resolve hostname»; в `tailscale status` его нет. Поэтому SSH до
бокса не проверен; проверен сервер локально без дисплея и без keyring (`src-tauri/tests/serve_stdio.rs`, 0.45 с).

**RISK-129 · Коды входа в сети.** QR, коды привязки и коды из SMS — токены входа; только внутри SSH, TLS или канала,
зашифрованного ключом привязки. Подробно в плане.

**RISK-130 · OAuth в браузере на боксе.** Callback CLI слушает `127.0.0.1` бокса; браузер ноутбука до него не
достает. Фаза 2: проброс порта по SSH; без SSH нужен device code в CLI.

**RISK-131 · На безголовом боксе нет разблокированного keyring.** Вход CLI на боксе зависит от файлового фолбэка
(ветка `fix/keyring-file-fallback`) и `--credential-storage file`.
**поправка (2026-12-13, решение Славы):** на боксе keyring с паролем (gnome-keyring + linger), разблокируется вручную
после каждой перезагрузки (`ssh -t <host> .local/bin/keyring-unlock`); `WIRECAT_CREDENTIAL_STORAGE=keyring`, файлового
фолбэка на боксе нет. Закрытый keyring — отдельное состояние в окне со строкой разблокировки, не «не выполнен вход».

**FIND-290 · Канал Tauri работает без окна.** `Channel::new` (tauri 2.12.5) принимает свой обработчик, так что те же
команды с прогрессом отдают события строками на боксе. Проверено: `remote::tests::a_channel_without_a_window…`,
`src-tauri/tests/serve_stdio.rs` (синхронизация на боксе шлет событие и ответ по своему id).

**RISK-133 · Ответы бокса другой версии.** Окно проверяет схемой только `detect_tools`, `list_profiles`, `diagnose`,
`box_status` и события входа; остальные ответы бокса берутся как есть. Если версии Desktop на ноутбуке и боксе
разойдутся по форме ответа, страница может показать неверное. Протокол один (1), версия бокса видна на странице.

**DEBT-69 · Тест `log::tests::a_command_logs_its_name…` иногда падает при полном прогоне** (1 из 4 прогонов, отдельно
проходит). Похоже на гонку кэша интереса `tracing`, о которой сказано в самом тесте; новые тесты `remote` вызывают
команды, которые логируют, в соседних потоках. Не чинил.
**поправка:** еще 10 прогонов — этот тест не упал ни разу; один раз упал другой, `mcp_server::tests::a_tunnel_never_opens…`
(гонка за свободный порт с соседними тестами). Тот же класс гонок, что и до этой работы; на `main` 2026-12-13 тоже
падает `batch-update.test.tsx` локально (и в CI PR #563), не связан с боксом.

**FIND-291 · `WIRECAT_CREDENTIAL_STORAGE=keyring` с бокса не доходит до `--serve-stdio`.** Настройка бокса пишет его в
`.zshrc` и `environment.d`, а `ssh host команда` не читает ни то, ни другое
(`ubuntu_setup-radxa/sbc/radxa-cubie-a7a/bin/provision:98-102`, `:140`). Поэтому сервер бокса сам задает `keyring` по
умолчанию для запускаемых CLI (`run::credential_storage`); значение, заданное на боксе, побеждает, и все кроме
`keyring` показывается на странице предупреждением. Проверено: `src-tauri/tests/serve_stdio.rs`.

**RISK-132 · Старый Desktop на боксе.** Без флага открыл бы окно; `env -u DISPLAY -u WAYLAND_DISPLAY` заставляет его
упасть сразу. Если на боксе открыт WireCat в сессии KDE, single-instance может передать аргументы окну. На боксе не
проверено.

**FIND-292 · Причина упавшего прогона по расписанию никогда не узнавалась.** cli-core пишет `reason` как
`<code> (<reason id>)` (`cli-core/src/background/schedules.ts:48` `failureOf`), а `SyncSchedule.tsx` сравнивал всю
строку с кодом (`advice`): реальное `authentication_error (auth.failed)` не давало Reconnect, моки и тесты
использовали голый код. Исправлено (`scheduleFailure`), голый код тоже понимается.
**поправка:** голый код бывает только в старых моках; без reason id cli-core пишет `exit N`, так что ошибки входа без
reason id (например, «no session» у max) по-прежнему видны как общая ошибка. Баг есть и на main у всех локальных
расписаний; Settings (`machine-setup.ts`) причину с кодами не сравнивает и не затронут.

**FIND-293 · Таймер CLI не несет `WIRECAT_CREDENTIAL_STORAGE`.** `schedule command` кладет в окружение расписания
только профиль, папки, PATH и read-only (`cli-core/src/cli/messenger/schedule-command.ts:106`), в `.service` нет
`Environment=`. Значит, ключ доходит до таймера только из `~/.config/environment.d` бокса (provision пишет
`50-wirecat.conf`). При принудительном `keyring` cli-base бросает сырую ошибку keyring
(`cli-base/src/credentials.ts:155`), а `credentials.unreachable` выдает только max-cli и только в фоне
(`max-cli/src/client/session.ts:78`). Что реально делает чтение из закрытого gnome-keyring под таймером (ошибка,
пусто или ожидание промпта) — не проверено, нужна плата.

**RISK-134 · Прогон упал при закрытом keyring, а владелец смотрит уже после разблокировки.** Пока keyring закрыт,
страница показывает любой упавший прогон как «keyring на боксе был закрыт». После разблокировки остается только
причина от CLI: если CLI прочитал пустоту и сказал `authentication_error`, строка покажет «вход сброшен» и
Reconnect. Закрывается только в CLI (NEED-2904).

**FIND-294 · На плате все работает (2026-12-13, 0.12.19 из ветки #567).** Через ноутбучный `remote::invoke`:
`box_status` → `keyring: unlocked`, `credentialStorage: keyring`, `timers: {credentialStorage: keyring, linger: true}`;
первый запрос с SSH 1.4 с, следующие 0.4–2.3 с по одному соединению. `detect_tools` видит wcat 3.14.1 и files 0.9.0
(mise), `readiness` находит Node 24 через login shell; `install_tool tg` поставил 0.148.5 за 32 с, 33 события дошли
строками. `diagnose`, `list_profiles`, `sync_last`, `store_compat`, `background_status`, `sync_run` (профиль без
входа → `profile.unknown`) отвечают; `uninstall_tool` отклонен по имени; недоступный адрес → сообщение ssh. Ответы
бокса проходят схемы окна (`RemoteBoxSchema`, `RemoteToolsSchema`, `RemoteProfilesSchema`, `RemoteDiagnosisSchema`).
Расписание `tg boxtest` (без входа) на 04:17: появился `tg-schedule-tg-boxtest.timer`, в `.service` нет
`Environment=` (FIND-293), но процесс прогона (`/proc/<MainPID>/environ`) получил `WIRECAT_CREDENTIAL_STORAGE=keyring`
от user-менеджера; прогон упал `authentication_error (auth.failed)`, «no session». Выключение удалило `.timer`,
`.service` и `timers.target.wants`; история прогонов CLI осталась в `~/.local/share/tg-cli/schedules/tg-boxtest`.
`ssh -L` для входа через браузер к боксу открылся и освободил порт. Не проверено: вход (QR, код, браузер) — запрещено
на реальных сервисах; закрытый keyring — только мок `?remote=locked`, keyring владельца не закрывали.

**FIND-295 · AppImage на боксе не находится по `ssh host команда`.** PATH такого `ssh` —
`/usr/local/bin:/usr/bin:/bin:/usr/games`, без `~/.local/bin` (zsh читает только `~/.zshenv`, его не было). Для теста:
обертка `~/.local/bin/wirecat-desktop` → `squashfs-root/AppRun` и строка PATH в `~/.zshenv` (CLEANUP.md). Продукту
нужен `.deb` (`/usr/bin/wirecat-desktop`), как и написано в плане; без libfuse2 AppImage сам не монтируется.

**FIND-296 · PATH расписания несет папки AppImage.** `schedule command` сохраняет PATH сервера, а AppRun ставит в его
начало `squashfs-root/usr/bin` и др. (`~/.local/share/tg-cli/schedules/tg-boxtest/schedule.json`). `host_open.rs`
чистит окружение AppImage только для открываемых программ, не для CLI. Так и на `main` у любой установки AppImage
(на ноутбуке — `/tmp/.mount_*`, которой при срабатывании таймера уже нет). Вреда не видно: пропавшая папка в PATH
пропускается. Не чинил.

**FIND-297 · Строка прогресса pnpm при установке маскируется как `[secret]`.** Лента `+++…` после `Packages: +173`
похожа на токен для `redact.rs`. Косметика, так же локально. Не чинил.

**RISK-135 · Таймер указывает на путь pnpm с хешем.** `ExecStart` таймера —
`…/pnpm/home/global/v11/<хеш>/node_modules/@wirecat/tg-cli/dist/bin/tg.js`. Если обновление инструмента или другой
глобальный пакет меняет этот каталог, таймер может сломаться до пересоздания расписания. Не проверено (вывод из пути). Так же он закреплен на `mise/installs/node/24.24.0/bin/node`: обновление Node в mise
может оставить таймер без Node.

**FIND-298 · Инструмент, поставленный через бокс, не виден агентам бокса.** `install_tool` дописал блок PATH в
`~/.zshrc` бокса, но `ssh host команда` его не читает (`command -v tg` → не найден), и сервис Hermes
(`hermes-gateway.service`) живет со своим PATH без `~/.local/share/dev.wirecat.desktop/pnpm/home/bin`. Окно WireCat tg
находит (свой поиск по папкам), а агенты на боксе — нет. Для фазы 4: PATH для неинтерактивных оболочек и сервисов
бокса (`~/.zshenv`, `environment.d`). Не баг этих PR.

**поправка к FIND-294:** в «0.12.19 из ветки #567» — версия не поднята в ветке, так что `.deb` из dry run называется
как релиз 0.12.19 и подписан одноразовым ключом обновлений. `node_offer` на боксе предложил Node 26.15.0, не 24
(комментарий в `remote.rs` и план поправлены).

**FIND-299 · Форматы на плате (только чтение, 2026-12-13).** Зоны `/sys/class/thermal`: `cpul_thermal_zone`,
`cpub_thermal_zone` и др. в миллиградусах; `MemAvailable` 3.7 ГБ при `MemFree` 0.75 ГБ; `tailscale status --json
--peers=false` → `BackendState: Running`; `apt-get -s upgrade` работает без root, 0 обновлений; `nmcli -t -f
ACTIVE,SSID,SIGNAL,SECURITY dev wifi list` → `yes:Digi-Ultra:72:WPA2 WPA3` (код 0 и с `--rescan yes`, хотя
`wifi.scan` = `auth`); `nmcli -t general permissions`: `wifi.scan`, `network-control`, `settings.modify.system` =
`auth`.

**FIND-300 · `nmcli --ask` нельзя кормить паролем Wi-Fi через stdin.** В NetworkManager 1.52 `--ask` включает и
polkit-агента nmcli (`src/nmcli/polkit-agent.c`, проверка `nmc->ask`), который читает пароль polkit из того же ввода.
При `auth` пароль Wi-Fi ушел бы в запрос polkit как пароль пользователя. Поэтому пароль идет аргументом `password`
(видно в списке процессов бокса его пользователю и root на время работы nmcli), без оболочки; `run.rs` пишет в лог
только число аргументов; пароль вычищается из ошибки nmcli.

**RISK-136 · Смена сети уводит бокс.** Если бокс уходит из сети, через которую его видит ноутбук, SSH рвется. Форма
предупреждает заранее (строже, когда Tailscale выключен); обрыв во время подключения показывается как ожидаемый.
Подключение на плате не проверялось: оно сменило бы ее сеть.

**FIND-301 · Стек бокса не сливается с main и красный сам по себе.** (1) CI #570 падал на
`src/app/architecture-docs.test.ts`: `box_health.rs` не был назван в ARCHITECTURE.md (run 49162729081); исправлено
коммитом в TASK-170. (2) `git merge-tree` стека с `origin/main` (0.12.20, #568 «show why a timed run failed») дает
конфликт в `src/features/tools/SyncSchedule.tsx`: #567 и #568 чинят одно и то же (FIND-292). #567 нужно перебазировать
на main до релиза.

**FIND-302 · Плата недоступна во время TASK-170.** `tailscale status`: `radxa7a … offline, last seen 37m ago`;
`ssh radxa@radxa7a` — timeout, `radxa7a.local` не резолвится, прежний LAN-адрес 192.168.1.86 — «No route to host».
Возможно, идет provision или перезагрузка. Тесты (a)–(c) на плате не выполнены.
**поправка (22:35):** плата вернулась после перезагрузки (`uptime` 0 min), provision не запущен; тесты сделаны, см. FIND-303.

**FIND-303 · Стек до #571 работает на плате по Tailscale и по LAN (2026-12-13 23:20).** Сборка: dry run релиза на
`feat/remote-box-first-run` (run 49166164020), AppImage arm64 распакован в `~/Applications/wirecat-pr571`, обертка
`~/.local/bin/wirecat-desktop` теперь указывает на него. Проверка — протокол `--serve-stdio` по той же строке `ssh`, что
строит `remote.rs` (скрипт в scratchpad, только чтение; окно Tauri не запускалось, UI — моки и тесты).
(a) `radxa@radxa7a` → 100.101.180.58 через `tailscale0`: `box_status` (keyring locked после перезагрузки,
`credentialStorage: keyring`, timers keyring + linger), `detect_tools` (tg 0.148.5, memo 3.14.2, files 0.9.0),
`box_health` все 7 полей (47 °C, Tailscale on, 0 обновлений, 1 сеть Wi-Fi, `canJoin: false`).
(b) `radxa@192.168.1.86` через `wlp194s0` — то же; Tailscale ноутбука не трогали, т.е. «без Tailscale на пути», не
«с выключенным Tailscale». (c) Группы `wirecat-box` нет, `nmcli general permissions` — `auth` для всех трех действий,
значит Join выключен с «needs the wirecat-box package»; `wifi_connect` не вызывался. Старая сборка #567 до замены
отказывала `box_health` по имени, как и должен старый бокс.
Окно: настоящий ответ `box_health` с платы (имена сетей заменены) проходит `BoxHealthSchema` (временный тест, не
закоммичен). Попутно в TASK-170: `toBox` сперва переключает окно на бокс, потом завершает настройку. Иначе обход
`applyOn(null)` в конце настройки брал установленные инструменты ноутбука и спрашивал их профили уже у бокса; спасала
только отмена запроса при `queryClient().clear()` (проверено трассировкой: список был `[tg]`, теперь `[]`). Тест в
`where.test.tsx`.

## 4. Вопросы к Славе

**NEED-2901 · Какой транспорт — продукт: SSH или WebSocket с привязкой по коду?**
- Сейчас: фаза 1 работает только по SSH с ключом владельца.
- Варианты: **A** SSH — путь разработчика, WebSocket с привязкой — продукт · **B** только SSH
- Я бы: **A** — у нетехнического владельца нет SSH-ключей.
- Если не ответить: фаза 3 (привязка, TLS) не начнется, бокс останется для тех, кто умеет в SSH.
- **Ответ Славы (2026-12-13):** A — SSH для разработчиков сейчас; привязка по коду + WebSocket по LAN/Tailscale —
  продукт, фаза 3 после отдельного ревью безопасности.

**NEED-2902 · Отдавать ли полные страницы браузеру в tailnet или только Desktop?**
- Сейчас: ничего не отдается по сети.
- Варианты: **A** да, за `tailscale serve` и логином владельца · **B** только Desktop
- Я бы: **A** — телефон и браузер получают бокс бесплатно; замок — личность Tailscale, после ревью фазы 3.
- Если не ответить: фаза 5 (телефон) без основы.
- **Ответ Славы (2026-12-13):** A — бокс отдает страницы Desktop браузеру в tailnet за `tailscale serve`, только
  логин владельца (фаза 3+).

**NEED-2903 · Как обновляется бокс?**
- Сейчас: arm64 `.deb` обновляется только встроенным апдейтером окна; `apt.wirecat.dev` только amd64.
- Варианты: **A** arm64 в apt-репозиторий + unattended-upgrades · **B** ноутбук просит бокс скачать `.deb`, владелец
  один раз подтверждает `sudo`
- Я бы: **A** — бокс живет сам по себе.
- Если не ответить: сервер на боксе устаревает молча, протокол расходится с ноутбуком.
- **Ответ Славы (2026-12-13):** A — arm64 в apt-репозитории WireCat с автообновлениями (фаза 4). PR #564.

**NEED-2904 · Научить CLI сообщать о закрытом keyring одинаково?**
- Сейчас: при `WIRECAT_CREDENTIAL_STORAGE=keyring` ошибку keyring каждый CLI отдает по-своему; Desktop узнает
  закрытый keyring по `credentials.unreachable` (только max) или по состоянию keyring сейчас (RISK-134).
- Варианты: **A** cli-base: при принудительном `keyring` ошибка keyring → `provider_unavailable`
  (`credentials.unreachable`); cli-core: расписание запоминает `WIRECAT_CREDENTIAL_STORAGE` рядом с PATH (не в
  `locationVariables` — от них зависят имена юнитов) · **B** оставить на `environment.d` бокса и состояние «сейчас»
- Я бы: **A** — правило 1 (недостающее — в CLI), и таймер не зависит от настройки бокса; нужен релиз cli-base,
  cli-core и CLI.
- Если не ответить: прогон, упавший ночью при закрытом keyring, утром может выглядеть как «вход сброшен».

**NEED-2905 · Строка разблокировки keyring: `.local/bin/keyring-unlock` или `~/.local/bin/keyring-unlock`?**
- Сейчас: Desktop показывает `ssh -t <host> .local/bin/keyring-unlock` (путь от домашней папки на боксе). В задаче
  была форма с `~`, но без кавычек `~` раскрывает оболочка ноутбука: бокс получил бы `/home/leemour/...`.
- Варианты: **A** оставить как есть · **B** `ssh -t <host> '~/.local/bin/keyring-unlock'` (в кавычках)
- Я бы: **A** — работает в любой оболочке, короче, уже в тестах.
- Если не ответить: остается A, все работает.
