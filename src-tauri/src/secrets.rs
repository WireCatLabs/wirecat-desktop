use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

// The app's own secrets, the way WireCat's CLIs keep theirs (WC-SECR-4 in cli-base's `docs/standards/security.md`):
// the OS keyring, and when it does not answer (locked, not running, no D-Bus) an owner-only file in the app's config
// folder, without asking. A secret in the file is read from there until a later save reaches the keyring again, which
// removes the file copy. `WIRECAT_CREDENTIAL_STORAGE` picks one store outright, as for the CLIs. No probe: a probe would touch the keyring for nothing and could pass where the real call fails.

const SERVICE: &str = "dev.wirecat.desktop";
const FILE: &str = "secrets.json";
/// The CLIs' family-wide choice of store, which the app follows too: `file`, or `keyring` for a computer whose secrets
/// must never land in a file (an agent box where agents read files). Unset is `Auto`.
pub const STORAGE_ENV: &str = "WIRECAT_CREDENTIAL_STORAGE";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    Auto,
    Keyring,
    File,
}

pub fn mode_of(raw: Option<&str>) -> Result<Mode, String> {
    match raw.map(str::trim) {
        None | Some("") => Ok(Mode::Auto),
        Some("keyring") => Ok(Mode::Keyring),
        Some("file") => Ok(Mode::File),
        Some(other) => Err(format!("{STORAGE_ENV} takes keyring or file; it is set to “{other}”.")),
    }
}

pub trait Keyring {
    fn get(&self, name: &str) -> Result<Option<String>, String>;
    fn set(&self, name: &str, value: &str) -> Result<(), String>;
    fn delete(&self, name: &str) -> Result<(), String>;
}

struct System;

fn entry(name: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, name).map_err(|e| e.to_string())
}

impl Keyring for System {
    fn get(&self, name: &str) -> Result<Option<String>, String> {
        match entry(name)?.get_password() {
            Ok(s) => Ok(Some(s)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        entry(name)?.set_password(value).map_err(|e| e.to_string())
    }

    fn delete(&self, name: &str) -> Result<(), String> {
        match entry(name)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

/// Where a save landed.
#[derive(Debug, PartialEq, Eq)]
pub enum Place {
    Keyring,
    File,
}

pub struct Secrets<'a> {
    keyring: &'a dyn Keyring,
    file: PathBuf,
    mode: Mode,
}

/// The app's store: the system keyring with `secrets.json` in the app's config folder behind it, or only one of the
/// two when `WIRECAT_CREDENTIAL_STORAGE` says so.
pub fn store() -> Result<Secrets<'static>, String> {
    let mode = mode_of(std::env::var(STORAGE_ENV).ok().as_deref())?;
    let dir = crate::node::app_config().ok_or("no folder for the app's settings")?;
    Ok(Secrets { keyring: &System, file: dir.join(FILE), mode })
}

// One log line per run: every save and read after the first would say the same.
static WARNED: AtomicBool = AtomicBool::new(false);

impl Secrets<'_> {
    /// The file, as the interface shows it, while it holds any secret the app reads.
    pub fn file_in_use(&self) -> Option<String> {
        if self.mode == Mode::Keyring {
            return None;
        }
        self.load().filter(|m| !m.is_empty()).map(|_| self.shown())
    }

    pub fn keyring_only(&self) -> bool {
        self.mode == Mode::Keyring
    }

    /// A keyring that does not answer and no copy in the file is an error, not "absent": a stale session bus would
    /// otherwise send the owner to connect again while the secret sits in the keyring. Once the file holds other
    /// secrets, this computer keeps them there and the name is simply absent.
    pub fn read(&self, name: &str) -> Result<Option<String>, String> {
        if self.mode == Mode::Keyring {
            return self.keyring.get(name).map_err(|e| Self::locked(&e));
        }
        let file = self.load();
        if let Some(s) = file.as_ref().and_then(|m| m.get(name)) {
            return Ok(Some(s.clone()));
        }
        if self.mode == Mode::File {
            return Ok(None);
        }
        match self.keyring.get(name) {
            Ok(s) => Ok(s),
            Err(e) if file.as_ref().is_some_and(|m| !m.is_empty()) => {
                self.warn(&e);
                Ok(None)
            }
            Err(e) => Err(format!(
                "The system keyring did not answer ({e}), so WireCat cannot tell whether it holds this. Unlock the \
                 keyring, or log out of the computer and back in, then try again. On a computer without a keyring, \
                 connect again: WireCat then keeps it in a file only you can read."
            )),
        }
    }

    /// Every save in the app is a new sign-in, so it tries the keyring even when the file holds the name, and once
    /// the keyring takes it, removes the file copy.
    pub fn write(&self, name: &str, value: &str) -> Result<Place, String> {
        if self.mode == Mode::Keyring {
            self.keyring.set(name, value).map_err(|e| Self::locked(&e))?;
            return Ok(Place::Keyring);
        }
        if self.mode == Mode::File {
            return self.write_file(name, value);
        }
        match self.keyring.set(name, value) {
            Ok(()) => {
                self.remove_from_file(name)?;
                Ok(Place::Keyring)
            }
            Err(e) => {
                self.warn(&e);
                self.write_file(name, value)
            }
        }
    }

    fn write_file(&self, name: &str, value: &str) -> Result<Place, String> {
        let mut m = self.load().ok_or_else(|| self.unreadable())?;
        m.insert(name.to_string(), value.to_string());
        self.save(&m)?;
        Ok(Place::File)
    }

    fn locked(error: &str) -> String {
        format!(
            "The system keyring did not answer ({error}). {STORAGE_ENV}=keyring keeps WireCat's secrets out of files, \
             so nothing was saved to one. Unlock the keyring, or log out of the computer and back in, then try again."
        )
    }

    /// Removes both copies. A keyring that does not answer fails the removal only when the file had no copy to remove.
    pub fn forget(&self, name: &str) -> Result<(), String> {
        let from_file = self.mode != Mode::Keyring && self.remove_from_file(name)?;
        if self.mode == Mode::File {
            return Ok(());
        }
        match self.keyring.delete(name) {
            Ok(()) => Ok(()),
            Err(_) if from_file => Ok(()),
            Err(e) => Err(format!("Could not remove it from the system keyring: {e}")),
        }
    }

    fn remove_from_file(&self, name: &str) -> Result<bool, String> {
        let Some(mut m) = self.load() else { return Ok(false) };
        if m.remove(name).is_none() {
            return Ok(false);
        }
        if m.is_empty() {
            std::fs::remove_file(&self.file).map_err(|e| format!("Could not remove {}: {e}", self.shown()))?;
        } else {
            self.save(&m)?;
        }
        Ok(true)
    }

    /// `None` when the file exists but is not a store: saving would replace what it holds.
    fn load(&self) -> Option<BTreeMap<String, String>> {
        match std::fs::read(&self.file) {
            Ok(bytes) => serde_json::from_slice(&bytes).ok(),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Some(BTreeMap::new()),
            Err(_) => None,
        }
    }

    fn save(&self, m: &BTreeMap<String, String>) -> Result<(), String> {
        let dir = self.file.parent().ok_or("no folder")?;
        private_dir(dir).map_err(|e| format!("Could not make {}: {e}", crate::paths::tilde(&dir.to_string_lossy())))?;
        let body = serde_json::to_vec_pretty(m).map_err(|e| e.to_string())?;
        let mut partial = self.file.as_os_str().to_owned();
        partial.push(".partial");
        let partial = PathBuf::from(partial);
        let _ = std::fs::remove_file(&partial);
        write_private(&partial, &body)
            .and_then(|()| std::fs::rename(&partial, &self.file))
            .map_err(|e| format!("Could not save {}: {e}", self.shown()))
    }

    fn shown(&self) -> String {
        crate::paths::tilde(&self.file.to_string_lossy())
    }

    fn unreadable(&self) -> String {
        format!(
            "{} is not a file WireCat can read, and saving now would replace every secret in it. Fix it or move it \
             aside, then try again.",
            self.shown()
        )
    }

    fn warn(&self, error: &str) {
        if !WARNED.swap(true, Ordering::Relaxed) {
            tracing::warn!(
                "the system keyring did not answer ({error}); secrets are kept in {}, readable only by you",
                self.shown()
            );
        }
    }
}

fn private_dir(dir: &Path) -> std::io::Result<()> {
    let mut b = std::fs::DirBuilder::new();
    b.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
        b.mode(0o700);
        b.create(dir)?;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))
    }
    #[cfg(not(unix))]
    b.create(dir)
}

fn write_private(path: &Path, body: &[u8]) -> std::io::Result<()> {
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    std::io::Write::write_all(&mut options.open(path)?, body)
}

/// A keyring for tests that can stop answering, and a throwaway folder: tests never reach the owner's keyring.
#[cfg(test)]
pub mod testing {
    use super::{FILE, Keyring, Mode, Secrets};
    use std::cell::{Cell, RefCell};
    use std::collections::HashMap;
    use std::path::{Path, PathBuf};

    #[derive(Default)]
    pub struct Fake {
        pub entries: RefCell<HashMap<String, String>>,
        pub down: Cell<bool>,
    }

    impl Fake {
        fn answer(&self) -> Result<(), String> {
            if self.down.get() { Err("Did not receive a reply".into()) } else { Ok(()) }
        }
    }

    impl Keyring for Fake {
        fn get(&self, name: &str) -> Result<Option<String>, String> {
            self.answer()?;
            Ok(self.entries.borrow().get(name).cloned())
        }
        fn set(&self, name: &str, value: &str) -> Result<(), String> {
            self.answer()?;
            self.entries.borrow_mut().insert(name.into(), value.into());
            Ok(())
        }
        fn delete(&self, name: &str) -> Result<(), String> {
            self.answer()?;
            self.entries.borrow_mut().remove(name);
            Ok(())
        }
    }

    impl<'a> Secrets<'a> {
        pub fn new(keyring: &'a dyn Keyring, dir: &Path) -> Secrets<'a> {
            Self::in_mode(keyring, dir, Mode::Auto)
        }

        pub fn in_mode(keyring: &'a dyn Keyring, dir: &Path, mode: Mode) -> Secrets<'a> {
            Secrets { keyring, file: dir.join(FILE), mode }
        }
    }

    pub fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("wirecat-secrets-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir.join("config")
    }
}

#[cfg(test)]
mod tests {
    use super::testing::{Fake, temp};
    use super::*;

    // Runs only with the session bus cut off on the cargo command, so it can never reach the owner's keyring:
    // DBUS_SESSION_BUS_ADDRESS=disabled: cargo test -- --ignored secrets::tests::the_real_keyring
    #[test]
    #[ignore = "needs DBUS_SESSION_BUS_ADDRESS=disabled:"]
    fn the_real_keyring_with_no_session_bus_fails_instead_of_saying_absent() {
        if std::env::var("DBUS_SESSION_BUS_ADDRESS").as_deref() != Ok("disabled:") {
            return;
        }
        let started = std::time::Instant::now();
        assert!(System.get("wirecat-desktop-test-no-bus").is_err());
        assert!(System.set("wirecat-desktop-test-no-bus", "x").is_err());
        assert!(started.elapsed() < std::time::Duration::from_secs(2), "took {:?}", started.elapsed());
    }

    #[test]
    fn reads_the_same_words_as_the_clis_and_names_a_wrong_one() {
        assert_eq!(mode_of(None), Ok(Mode::Auto));
        assert_eq!(mode_of(Some(" ")), Ok(Mode::Auto));
        assert_eq!(mode_of(Some("keyring")), Ok(Mode::Keyring));
        assert_eq!(mode_of(Some("file")), Ok(Mode::File));
        assert!(mode_of(Some("vault")).is_err_and(|e| e.contains("“vault”") && e.contains(STORAGE_ENV)));
    }

    #[test]
    fn keyring_only_never_writes_a_file_and_says_to_unlock_it() {
        let (k, dir) = (Fake::default(), temp("keyring-only"));
        k.down.set(true);
        let s = Secrets::in_mode(&k, &dir, Mode::Keyring);
        assert!(s.write("cert", "pem").is_err_and(|e| e.contains("Unlock the keyring")));
        assert!(!dir.exists(), "no folder, no file");
        assert!(s.read("cert").is_err_and(|e| e.contains("Unlock the keyring")));
        assert!(s.forget("cert").is_err());
        k.down.set(false);
        assert_eq!(s.write("cert", "pem"), Ok(Place::Keyring));
        assert_eq!(s.read("cert"), Ok(Some("pem".into())));
    }

    #[test]
    fn keyring_only_ignores_a_file_left_from_before() {
        let (k, dir) = (Fake::default(), temp("keyring-only-left"));
        k.down.set(true);
        Secrets::new(&k, &dir).write("cert", "old").unwrap();
        k.down.set(false);
        let s = Secrets::in_mode(&k, &dir, Mode::Keyring);
        assert_eq!(s.read("cert"), Ok(None));
        assert_eq!(s.file_in_use(), None);
        assert!(s.keyring_only());
    }

    #[test]
    fn file_only_never_touches_the_keyring() {
        let (k, dir) = (Fake::default(), temp("file-only"));
        k.entries.borrow_mut().insert("cert".into(), "in keyring".into());
        let s = Secrets::in_mode(&k, &dir, Mode::File);
        assert_eq!(s.read("cert"), Ok(None));
        assert_eq!(s.write("cert", "pem"), Ok(Place::File));
        assert_eq!(s.read("cert"), Ok(Some("pem".into())));
        assert_eq!(s.forget("cert"), Ok(()));
        assert_eq!(k.entries.borrow().get("cert").map(String::as_str), Some("in keyring"));
    }

    #[test]
    fn keeps_secrets_in_the_keyring_when_it_answers() {
        let (k, dir) = (Fake::default(), temp("keyring"));
        let s = Secrets::new(&k, &dir);
        assert_eq!(s.write("cert", "pem"), Ok(Place::Keyring));
        assert_eq!(s.read("cert"), Ok(Some("pem".into())));
        assert!(!dir.exists(), "no file while the keyring works");
        assert_eq!(s.file_in_use(), None);
    }

    #[test]
    fn a_keyring_that_does_not_answer_sends_the_save_to_a_private_file() {
        let (k, dir) = (Fake::default(), temp("down"));
        k.down.set(true);
        let s = Secrets::new(&k, &dir);
        assert_eq!(s.write("cert", "pem"), Ok(Place::File));
        assert_eq!(s.read("cert"), Ok(Some("pem".into())));
        assert!(s.file_in_use().is_some_and(|p| p.ends_with("config/secrets.json")));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
            assert_eq!((mode(&dir.join(FILE)), mode(&dir)), (0o600, 0o700));
        }
    }

    #[test]
    fn a_file_copy_is_read_first_and_moves_back_on_the_next_save_that_reaches_the_keyring() {
        let (k, dir) = (Fake::default(), temp("back"));
        let s = Secrets::new(&k, &dir);
        k.down.set(true);
        s.write("cert", "old").unwrap();
        k.down.set(false);
        k.entries.borrow_mut().insert("cert".into(), "stale".into());
        assert_eq!(s.read("cert"), Ok(Some("old".into())), "the file copy wins while it exists");
        assert_eq!(s.write("cert", "new"), Ok(Place::Keyring));
        assert!(!dir.join(FILE).exists(), "the file copy goes once the keyring holds it");
        assert_eq!(s.read("cert"), Ok(Some("new".into())));
    }

    #[test]
    fn with_no_file_a_keyring_that_does_not_answer_is_not_known_not_empty() {
        let (k, dir) = (Fake::default(), temp("unknown"));
        k.down.set(true);
        let s = Secrets::new(&k, &dir);
        assert!(s.read("cert").is_err_and(|e| e.contains("did not answer")));
    }

    #[test]
    fn once_the_file_holds_secrets_a_name_the_keyring_cannot_answer_is_absent() {
        let (k, dir) = (Fake::default(), temp("absent"));
        k.down.set(true);
        let s = Secrets::new(&k, &dir);
        s.write("tunnel", "json").unwrap();
        assert_eq!(s.read("cert"), Ok(None));
    }

    #[test]
    fn forget_removes_both_copies_and_the_empty_file() {
        let (k, dir) = (Fake::default(), temp("forget"));
        let s = Secrets::new(&k, &dir);
        k.down.set(true);
        s.write("cert", "pem").unwrap();
        assert_eq!(s.forget("cert"), Ok(()), "the file copy is gone, so a silent keyring does not fail it");
        assert!(!dir.join(FILE).exists());
        k.down.set(false);
        s.write("cert", "pem").unwrap();
        assert_eq!(s.forget("cert"), Ok(()));
        assert_eq!(s.read("cert"), Ok(None));
    }

    #[test]
    fn a_file_it_cannot_read_is_never_overwritten() {
        let (k, dir) = (Fake::default(), temp("broken"));
        k.down.set(true);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join(FILE), "not json").unwrap();
        let s = Secrets::new(&k, &dir);
        assert!(s.write("cert", "pem").is_err_and(|e| e.contains("move it aside")));
        assert_eq!(std::fs::read_to_string(dir.join(FILE)).unwrap(), "not json");
    }
}
