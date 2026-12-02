# The files CLI's `sources` answers

Captured 2026-12-02 from `@wirecat/files-cli` 0.6.3 next to `@wirecat/wirecat` 3.10.7, run on a throwaway store with
made-up people (a throwaway `HOME` and `XDG_*` folders, `DBUS_SESSION_BUS_ADDRESS=disabled:`). `run_id` and
`duration_ms` were removed. `url-refused.json`, `no-text.json` and `unsupported.json` are what files printed on stderr
with exit code 2. `mentions.json` is still memo's answer from cli-memo PR #711 (2026-11-08): files answers in the same
shape, and a person added by name alone is not matched in a throwaway store.
