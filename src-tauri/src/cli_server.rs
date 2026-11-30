//! Command servers: long-running `<cli> commands --serve` processes, one set per CLI program, that take a page's
//! commands one line at a time, so a page does not pay a CLI's start (about 0.6 s of loading Node modules) on every
//! call. wcat gets two servers and is kept warm while the app runs; any other CLI gets one, started on its first call
//! and ended after about two idle minutes, so twenty installed CLIs do not keep forty Node processes of about 150 MB
//! each. wcat's next server starts while the old one still answers, and the old one is retired once the new one is
//! ready. A call that finds no server with room waits up to a second for one that is starting; past that, or for a CLI
//! without the server, it starts its own process as before, so the worst case is about the old behaviour.
//!
//! Protocol (cli-core): the first stdout line is `{"ready":true,"protocol":1,"version":…}`; each request is
//! `{"id":n,"argv":[…]}` on stdin, each answer `{"id":n,"code":…,"stdout":…,"stderr":…}`, exactly what a started
//! process would have printed. A ready line with `"concurrent":n` runs up to n requests at once and answers each when
//! it ends, so answers come in any order; without it, one request at a time.

use crate::cache::Stamp;
use crate::run::{self, Output, RunError};
use std::collections::{HashMap, HashSet};
use std::ffi::{OsStr, OsString};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Stdio};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError, Sender};
use std::sync::{Arc, Condvar, LazyLock, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

/// How a CLI starts its command server; the one place to change when cli-core settles the name.
pub const SERVER_ARGV: [&str; 2] = ["commands", "--serve"];
const PROTOCOL: u64 = 1;
const NOT_IN_SERVER: &str = "start it as a process of its own";
const WCAT_SERVERS: usize = 2;
const READY_WAIT: Duration = Duration::from_secs(10);
/// The Logs, Agents and Tools pages call every installed CLI once; their servers are not asked again soon.
const IDLE_KEPT: Duration = Duration::from_mins(2);
/// A cli-core server quits after 10 idle minutes; a request written as it quits would be lost, so it is retired first.
const WCAT_IDLE_KEPT: Duration = Duration::from_mins(9);
/// How often idle servers are ended and wcat's is started again. The sweep retires another CLI's server one round
/// before its limits rather than up to a round after.
const TEND_EVERY: Duration = Duration::from_secs(30);
/// wcat's next server starts this long before the old one's limits. A round may first see the old one due up to a
/// round plus the last round's start (`READY_WAIT`) late, and the next server takes up to `READY_WAIT` to get ready.
const HANDOVER: Duration = Duration::from_mins(1);
/// An update outside the app may leave the program's file stamp as it was; the version cache in `tools.rs` is
/// asked again after the same time.
const SERVER_KEPT: Duration = Duration::from_mins(10);
/// A server gets ready in about 0.35 s; a call waits this long for one that is starting before it starts the CLI itself.
const STARTING_WAIT: Duration = Duration::from_secs(1);
/// A server that only failed to get ready in time may have met a busy moment, so it is tried again after this; each
/// slow start in a row doubles the pause, so a CLI that hangs at start does not hold a page for 10 s every 2 minutes.
const SLOW_START_KEPT: Duration = Duration::from_mins(2);
const SLOW_START_DOUBLINGS: u32 = 4;
/// How long a request waits for one of the same command on its server before it starts its own process.
const LANE_WAIT: Duration = Duration::from_secs(1);

static POOL: LazyLock<Pool> = LazyLock::new(|| Pool::new(&SERVER_ARGV, WCAT_SERVERS, READY_WAIT, is_wcat));

fn tool_of(bin: &Path) -> Option<&'static crate::catalog::Tool> {
    crate::catalog::catalog().tools.iter().find(|t| bin.file_stem() == Some(OsStr::new(&t.bin)))
}

/// wcat answers most of the pages' calls, often two at once; every other CLI is asked now and then.
fn is_wcat(bin: &Path) -> bool {
    tool_of(bin).is_some_and(|t| t.id == "memo")
}

/// Only the official tools are built on cli-core; a community or own tool may not know `commands --serve` and could
/// hang on it.
fn has_server(bin: &Path) -> bool {
    tool_of(bin).is_some_and(|t| t.source == crate::community::Source::Official)
}

/// One CLI command through a server with room, waiting a moment for one that is starting, or its own process. The
/// same `Output` and the same errors a started process gives.
pub fn run(bin: &Path, args: &[&str], timeout: Duration) -> Result<Output, RunError> {
    let search = crate::paths::search_path();
    if !has_server(bin) {
        return run::run(bin, args, Some(&search), timeout);
    }
    POOL.run(bin, args, &search, timeout)
}

/// Ends every server of every CLI for good, when the app exits. A server busy with requests ends when it gives the
/// last one back.
pub fn stop_all() {
    std::mem::forget(POOL.pause());
}

/// Runs for the app's life: ends idle servers and keeps one wcat server ready, so a page never waits for wcat's start.
/// A wcat server that ended or runs a replaced program file wakes it before the round is up.
pub fn keep() -> ! {
    loop {
        POOL.tend(crate::memory::memo_bin().ok().as_deref(), &crate::paths::search_path());
        POOL.rest(TEND_EVERY);
    }
}

/// Ends every server and starts none until the guard is dropped: an install replaces a CLI's files, and a reset or a
/// repair needs the store free, so calls meanwhile start their own processes.
pub fn pause() -> Paused<'static> {
    POOL.pause()
}

pub struct Paused<'a>(&'a Pool);

impl Drop for Paused<'_> {
    fn drop(&mut self) {
        self.0.paused.fetch_sub(1, Ordering::Relaxed);
    }
}

/// Commands the servers answered since launch; `page_loads` prints them beside the processes started.
#[cfg(test)]
pub fn served() -> usize {
    POOL.served.load(Ordering::Relaxed)
}

pub struct Pool {
    argv: &'static [&'static str],
    /// Servers per program for the programs `wide` picks; every other program gets one.
    size: usize,
    wide: fn(&Path) -> bool,
    ready_wait: Duration,
    state: Mutex<State>,
    generation: AtomicU64,
    paused: AtomicUsize,
    max_age: Duration,
    idle_kept: Duration,
    wide_idle_kept: Duration,
    handover: Duration,
    starting_wait: Duration,
    /// Rung when a server gets ready or fails to.
    changed: Condvar,
    /// Set when wcat needs a new server before the next round.
    nudged: Mutex<bool>,
    nudge: Condvar,
    served: AtomicUsize,
    #[cfg(test)]
    starts: AtomicUsize,
}

#[derive(Default)]
struct State {
    by_bin: HashMap<PathBuf, Servers>,
    refused: HashMap<PathBuf, Refusal>,
    slow_starts: HashMap<PathBuf, (Stamp, u32)>,
}

fn slow_start_pause(in_a_row: u32) -> Duration {
    SLOW_START_KEPT * 2u32.pow(in_a_row.saturating_sub(1).min(SLOW_START_DOUBLINGS))
}

#[derive(Default)]
struct Servers {
    live: Vec<Slot>,
    /// Started and not ready yet; they count toward the pool's size.
    starting: usize,
}

/// A server out of `live` takes no new request; the callers still on it hold it, and the last one's drop ends it.
struct Slot {
    server: Arc<Server>,
    busy: usize,
    idle_since: Instant,
}

struct Refusal {
    stamp: Stamp,
    until: Option<Instant>,
}

struct Server {
    child: Mutex<Child>,
    stdin: Mutex<ChildStdin>,
    waiting: Arc<Mutex<Waiting>>,
    concurrent: usize,
    stamp: Stamp,
    search: OsString,
    generation: u64,
    born: Instant,
    next_id: AtomicU64,
    /// The commands running now, by their first two words. memo 0.131.76's server mixes up the options of two
    /// requests of one command at once (`people list kind:person` and `kind:organization` both answered the second),
    /// so a request waits for the one of its command before it; other commands still run side by side.
    running: Mutex<HashSet<String>>,
    finished: Condvar,
}

/// A command's place on a server, given back when the request ends, answered or not.
struct Lane<'a> {
    server: &'a Server,
    key: String,
}

impl Drop for Lane<'_> {
    fn drop(&mut self) {
        locked(&self.server.running).remove(&self.key);
        self.server.finished.notify_all();
    }
}

/// Who waits for which answer. The reader thread holds only this, never the server, so dropping the server ends it.
#[derive(Default)]
struct Waiting {
    by_id: HashMap<u64, Sender<Answer>>,
    closed: bool,
}

impl Drop for Server {
    fn drop(&mut self) {
        run::kill(self.child.get_mut().unwrap_or_else(PoisonError::into_inner));
    }
}

enum Checkout {
    Lent(Arc<Server>),
    Start,
    Spawn,
}

enum Asked {
    NotSent,
    Failed(RunError),
    /// A request of the same command runs on this server: the server is fine, the call starts its own process.
    Busy,
}

fn locked<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Pool {
    pub fn new(argv: &'static [&'static str], size: usize, ready_wait: Duration, wide: fn(&Path) -> bool) -> Pool {
        Pool {
            argv,
            size,
            wide,
            ready_wait,
            state: Mutex::new(State::default()),
            generation: AtomicU64::new(0),
            paused: AtomicUsize::new(0),
            max_age: SERVER_KEPT,
            idle_kept: IDLE_KEPT,
            wide_idle_kept: WCAT_IDLE_KEPT,
            handover: HANDOVER,
            starting_wait: STARTING_WAIT,
            changed: Condvar::new(),
            nudged: Mutex::new(false),
            nudge: Condvar::new(),
            served: AtomicUsize::new(0),
            #[cfg(test)]
            starts: AtomicUsize::new(0),
        }
    }

    pub fn run(&self, bin: &Path, args: &[&str], search: &OsStr, timeout: Duration) -> Result<Output, RunError> {
        let spawn = || run::run(bin, args, Some(search), timeout);
        let Some(stamp) = Stamp::of(bin) else { return spawn() };
        let server = match self.checkout(bin, &stamp, search) {
            Checkout::Spawn => return spawn(),
            Checkout::Lent(server) => server,
            Checkout::Start => {
                let started = self.start(bin, stamp, search, timeout.min(self.ready_wait));
                match self.started(bin, started, 1) {
                    Some(server) => server,
                    None => return spawn(),
                }
            }
        };
        let out = self.ask(bin, server, args, timeout).or_else(|asked| match asked {
            Asked::NotSent | Asked::Busy => spawn(),
            Asked::Failed(e) => Err(e),
        })?;
        // cli-core refuses in a server a command that never returns, waits on a person or reads stdin; a process of
        // its own runs it as before.
        if out.code != Some(0) && out.stderr.contains(NOT_IN_SERVER) {
            return spawn();
        }
        Ok(out)
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        locked(&self.state)
    }

    fn idle_kept(&self, bin: &Path) -> Duration {
        if (self.wide)(bin) { self.wide_idle_kept } else { self.idle_kept }
    }

    /// Starts a server for `warm_bin` when it has none that is fresh, then ends the servers past their time without
    /// waiting for a call to find them. `warm_bin`'s old server keeps answering until a fresh one is ready.
    fn tend(&self, warm_bin: Option<&Path>, search: &OsStr) {
        if let Some(bin) = warm_bin {
            self.warm(bin, search);
        }
        let generation = self.generation.load(Ordering::Relaxed);
        let retired: Vec<Slot> = {
            let mut state = self.lock();
            let mut retired = Vec::new();
            for (bin, servers) in &mut state.by_bin {
                let Some(stamp) = Stamp::of(bin) else {
                    retired.append(&mut servers.live);
                    continue;
                };
                let idle_kept = self.idle_kept(bin);
                let warm = warm_bin == Some(bin.as_path());
                let fresh = |slot: &Slot| self.fresh(slot, bin, &stamp, search, generation);
                let handed_over = warm && servers.live.iter().any(fresh);
                let (kept, gone): (Vec<Slot>, Vec<Slot>) =
                    std::mem::take(&mut servers.live).into_iter().partition(|slot| {
                        if warm {
                            return fresh(slot)
                                || (!handed_over
                                    && slot.server.runs(&stamp, true)
                                    && slot.answers(search, generation, self.max_age, idle_kept));
                        }
                        let early = |d: Duration| d.saturating_sub(TEND_EVERY);
                        slot.usable(&stamp, search, generation, early(self.max_age), early(idle_kept))
                    });
                servers.live = kept;
                retired.extend(gone);
            }
            retired
        };
        drop(retired);
    }

    /// Short of `handover` before its limits, on the current program file.
    fn fresh(&self, slot: &Slot, bin: &Path, stamp: &Stamp, search: &OsStr, generation: u64) -> bool {
        let early = |d: Duration| d.saturating_sub(self.handover);
        slot.usable(stamp, search, generation, early(self.max_age), early(self.idle_kept(bin)))
    }

    fn rest(&self, longest: Duration) {
        let nudged = locked(&self.nudged);
        let mut nudged =
            self.nudge.wait_timeout_while(nudged, longest, |n| !*n).unwrap_or_else(PoisonError::into_inner).0;
        *nudged = false;
    }

    fn wake_keeper(&self) {
        *locked(&self.nudged) = true;
        self.nudge.notify_all();
    }

    /// A call that finds a server starting waits for it rather than paying the CLI's start itself.
    fn checkout(&self, bin: &Path, stamp: &Stamp, search: &OsStr) -> Checkout {
        let deadline = Instant::now() + self.starting_wait;
        let wide = (self.wide)(bin);
        let size = if wide { self.size } else { 1 };
        let mut retired: Vec<Slot> = Vec::new();
        let mut wake = false;
        let mut state = self.lock();
        let picked = loop {
            if self.paused.load(Ordering::Relaxed) > 0 {
                break Checkout::Spawn;
            }
            // A refusal stops a start, not a server that already answers.
            let refused = match state.refused.get(bin) {
                Some(r) if r.stamp == *stamp && r.until.is_none_or(|u| Instant::now() < u) => true,
                Some(_) => {
                    state.refused.remove(bin);
                    false
                }
                None => false,
            };
            let generation = self.generation.load(Ordering::Relaxed);
            let servers = state.by_bin.entry(bin.to_path_buf()).or_default();
            let (kept, gone): (Vec<Slot>, Vec<Slot>) =
                std::mem::take(&mut servers.live).into_iter().partition(|slot| {
                    slot.server.runs(stamp, wide) && slot.answers(search, generation, self.max_age, self.idle_kept(bin))
                });
            servers.live = kept;
            retired.extend(gone);
            wake |= wide && !servers.live.iter().any(|slot| slot.server.stamp == *stamp);
            if let Some(slot) = servers
                .live
                .iter_mut()
                .filter(|slot| slot.busy < slot.server.concurrent)
                .min_by_key(|slot| slot.server.stamp != *stamp)
            {
                slot.busy += 1;
                break Checkout::Lent(Arc::clone(&slot.server));
            }
            if refused {
                break Checkout::Spawn;
            }
            if servers.starting == 0 && servers.live.len() < size {
                servers.starting += 1;
                break Checkout::Start;
            }
            let left = deadline.saturating_duration_since(Instant::now());
            if servers.starting == 0 || left.is_zero() {
                break Checkout::Spawn;
            }
            state = self.changed.wait_timeout(state, left).unwrap_or_else(PoisonError::into_inner).0;
        };
        drop(state);
        drop(retired);
        if wake {
            self.wake_keeper();
        }
        picked
    }

    /// Starts a server in the background when `bin` has no fresh one, so the first page finds it ready.
    fn warm(&self, bin: &Path, search: &OsStr) {
        let Some(stamp) = Stamp::of(bin) else { return };
        let generation = self.generation.load(Ordering::Relaxed);
        {
            let mut state = self.lock();
            let refused =
                state.refused.get(bin).is_some_and(|r| r.stamp == stamp && r.until.is_none_or(|u| Instant::now() < u));
            let servers = state.by_bin.entry(bin.to_path_buf()).or_default();
            if self.paused.load(Ordering::Relaxed) > 0
                || refused
                || servers.starting > 0
                || servers.live.iter().any(|slot| self.fresh(slot, bin, &stamp, search, generation))
            {
                return;
            }
            servers.starting += 1;
        }
        let started = self.start(bin, stamp, search, self.ready_wait);
        self.started(bin, started, 0);
    }

    /// Puts a server that got ready into the pool, lent to `busy` requests; a refusal is remembered. Wakes the calls
    /// that wait for it either way.
    fn started(&self, bin: &Path, started: Result<Server, Option<Refusal>>, busy: usize) -> Option<Arc<Server>> {
        let mut state = self.lock();
        let servers = state.by_bin.entry(bin.to_path_buf()).or_default();
        servers.starting = servers.starting.saturating_sub(1);
        let mut ended = None;
        let server = match started {
            // A pause or the app's exit came while it started.
            Ok(server)
                if self.paused.load(Ordering::Relaxed) > 0
                    || server.generation != self.generation.load(Ordering::Relaxed) =>
            {
                ended = Some(server);
                None
            }
            Ok(server) => {
                let server = Arc::new(server);
                servers.live.push(Slot { server: Arc::clone(&server), busy, idle_since: Instant::now() });
                state.slow_starts.remove(bin);
                Some(server)
            }
            Err(refusal) => {
                if let Some(mut r) = refusal {
                    if r.until.is_some() {
                        let in_a_row = match state.slow_starts.get(bin) {
                            Some((stamp, n)) if *stamp == r.stamp => n + 1,
                            _ => 1,
                        };
                        state.slow_starts.insert(bin.to_path_buf(), (r.stamp.clone(), in_a_row));
                        r.until = Some(Instant::now() + slow_start_pause(in_a_row));
                    }
                    state.refused.insert(bin.to_path_buf(), r);
                }
                None
            }
        };
        self.changed.notify_all();
        drop(state);
        drop(ended);
        server
    }

    /// Gives a request's place back. A server that failed a request takes no new one and ends when the others on it
    /// are answered.
    fn returned(&self, bin: &Path, server: &Arc<Server>, answered: bool) {
        let generation = self.generation.load(Ordering::Relaxed);
        let wide = (self.wide)(bin);
        let mut retired = None;
        {
            let mut state = self.lock();
            let servers = state.by_bin.entry(bin.to_path_buf()).or_default();
            if let Some(at) = servers.live.iter().position(|slot| Arc::ptr_eq(&slot.server, server)) {
                let slot = &mut servers.live[at];
                slot.busy = slot.busy.saturating_sub(1);
                slot.idle_since = Instant::now();
                // An update changes the program under a running server; it keeps the code it loaded.
                let current = slot.busy > 0
                    || (Stamp::of(bin).is_some_and(|now| server.runs(&now, wide))
                        && server.generation == generation
                        && server.alive());
                if !answered || !current {
                    retired = Some(servers.live.remove(at));
                }
            }
        }
        self.changed.notify_all();
        if wide && retired.is_some() {
            self.wake_keeper();
        }
        drop(retired);
    }

    fn start(&self, bin: &Path, stamp: Stamp, search: &OsStr, wait: Duration) -> Result<Server, Option<Refusal>> {
        #[cfg(test)]
        self.starts.fetch_add(1, Ordering::Relaxed);
        let started = Instant::now();
        let mut cmd = run::command(bin, self.argv, Some(search));
        cmd.stdin(Stdio::piped());
        // A program that cannot start says so again, with its own error, when the call starts it.
        let mut child = run::spawn_counted(cmd).map_err(|_| None)?;
        let (stdin, stdout, mut stderr) =
            (child.stdin.take().unwrap(), child.stdout.take().unwrap(), child.stderr.take().unwrap());
        let waiting = Arc::new(Mutex::new(Waiting::default()));
        let (ready_tx, ready) = mpsc::channel();
        let routed = Arc::clone(&waiting);
        thread::spawn(move || read_answers(stdout, &ready_tx, &routed));
        // Node's warnings go to stderr; an unread pipe would fill and stop the server.
        thread::spawn(move || std::io::copy(&mut stderr, &mut std::io::sink()));
        let mut server = Server {
            child: Mutex::new(child),
            stdin: Mutex::new(stdin),
            waiting,
            concurrent: 1,
            stamp: stamp.clone(),
            search: search.to_os_string(),
            generation: self.generation.load(Ordering::Relaxed),
            born: Instant::now(),
            next_id: AtomicU64::new(0),
            running: Mutex::new(HashSet::new()),
            finished: Condvar::new(),
        };
        let outcome = match ready.recv_timeout(wait.saturating_sub(started.elapsed())) {
            Ok(Ready::Speaks(concurrent)) => {
                server.concurrent = concurrent;
                return Ok(server);
            }
            // A CLI without the server refuses the command and exits.
            Ok(Ready::Refused) | Err(RecvTimeoutError::Disconnected) => Refusal { stamp, until: None },
            Err(RecvTimeoutError::Timeout) => Refusal { stamp, until: Some(Instant::now() + SLOW_START_KEPT) },
        };
        crate::log::program(bin.as_os_str(), started, "server refused");
        drop(server);
        Err(Some(outcome))
    }

    fn ask(&self, bin: &Path, server: Arc<Server>, args: &[&str], timeout: Duration) -> Result<Output, Asked> {
        let started = Instant::now();
        let result = server.request(args, timeout);
        let name = bin.file_name().unwrap_or_default().to_string_lossy();
        match &result {
            Ok(out) => {
                self.served.fetch_add(1, Ordering::Relaxed);
                run::record(bin.as_os_str(), &name, args.len(), started, Ok(out.code));
            }
            Err(Asked::Failed(e)) => run::record(bin.as_os_str(), &name, args.len(), started, Err(e)),
            Err(Asked::NotSent | Asked::Busy) => {}
        }
        // A server that did not answer may still be working on the request, and so has one place less than it says.
        self.returned(bin, &server, matches!(result, Ok(_) | Err(Asked::Busy)));
        result
    }

    fn pause(&self) -> Paused<'_> {
        self.paused.fetch_add(1, Ordering::Relaxed);
        self.stop_all();
        Paused(self)
    }

    fn stop_all(&self) {
        self.generation.fetch_add(1, Ordering::Relaxed);
        let live: Vec<Slot> = {
            let mut state = self.lock();
            state.by_bin.values_mut().flat_map(|s| s.live.drain(..)).collect()
        };
        drop(live);
    }
}

impl Slot {
    fn usable(&self, stamp: &Stamp, search: &OsStr, generation: u64, max_age: Duration, idle_kept: Duration) -> bool {
        self.server.runs(stamp, false) && self.answers(search, generation, max_age, idle_kept)
    }

    /// Within its limits, whatever program file it runs.
    fn answers(&self, search: &OsStr, generation: u64, max_age: Duration, idle_kept: Duration) -> bool {
        let s = &self.server;
        s.search == search
            && s.generation == generation
            && (self.busy > 0 || self.idle_since.elapsed() < idle_kept)
            && s.born.elapsed() < max_age
            && s.alive()
    }
}

impl Server {
    /// Runs `stamp`'s program file, or with `or_replaced` one that an update replaced and is still there: the old
    /// code answers until its replacement is ready.
    fn runs(&self, stamp: &Stamp, or_replaced: bool) -> bool {
        self.stamp == *stamp || (or_replaced && self.stamp.still_there())
    }

    fn alive(&self) -> bool {
        matches!(locked(&self.child).try_wait(), Ok(None))
    }

    /// Waits a moment until no request of the same command runs on this server; past that the caller starts its
    /// own process rather than queue behind a slow one.
    fn lane(&self, args: &[&str]) -> Option<Lane<'_>> {
        let key = args.iter().take(2).copied().collect::<Vec<_>>().join(" ");
        let deadline = Instant::now() + LANE_WAIT;
        let mut running = locked(&self.running);
        while running.contains(&key) {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return None;
            }
            running = self.finished.wait_timeout(running, left).unwrap_or_else(PoisonError::into_inner).0;
        }
        running.insert(key.clone());
        Some(Lane { server: self, key })
    }

    fn request(&self, args: &[&str], timeout: Duration) -> Result<Output, Asked> {
        let Some(taken) = self.lane(args) else { return Err(Asked::Busy) };
        let id = self.next_id.fetch_add(1, Ordering::Relaxed) + 1;
        let words = serde_json::to_string(args).map_err(|e| Asked::Failed(RunError::Other(e.to_string())))?;
        let line = format!("{{\"id\":{id},\"argv\":{words}}}\n");
        let (tx, answered) = mpsc::channel();
        {
            let mut waiting = locked(&self.waiting);
            if waiting.closed {
                return Err(Asked::NotSent);
            }
            // Before the write: a quick answer would otherwise find nobody waiting and be skipped.
            waiting.by_id.insert(id, tx);
        }
        let sent = {
            let mut stdin = locked(&self.stdin);
            stdin.write_all(line.as_bytes()).and_then(|()| stdin.flush())
        };
        if sent.is_err() {
            locked(&self.waiting).by_id.remove(&id);
            return Err(Asked::NotSent);
        }
        match answered.recv_timeout(timeout) {
            Ok(Answer::Ours(out)) => Ok(out),
            Ok(Answer::Unreadable) => {
                Err(Asked::Failed(RunError::Other("the command server answered in a form WireCat cannot read".into())))
            }
            Err(RecvTimeoutError::Timeout) => {
                locked(&self.waiting).by_id.remove(&id);
                // The CLI is still running it: the lane stays taken so no request of this command joins it there.
                std::mem::forget(taken);
                Err(Asked::Failed(RunError::TimedOut))
            }
            Err(RecvTimeoutError::Disconnected) => {
                Err(Asked::Failed(RunError::Other("the command server stopped before it answered".into())))
            }
        }
    }
}

/// Sends what the ready line said once, then hands each answer to whoever waits for
/// its id. Lines nobody waits for (a note, a late answer to a request that timed out) are skipped.
fn read_answers(stdout: ChildStdout, ready: &Sender<Ready>, waiting: &Mutex<Waiting>) {
    let mut lines = BufReader::new(stdout).lines().map_while(Result::ok);
    for line in lines.by_ref() {
        if let Some(said) = ready_line(&line) {
            let _ = ready.send(said);
            break;
        }
    }
    for line in lines {
        if let Some((id, answer)) = answer(&line)
            && let Some(tx) = locked(waiting).by_id.remove(&id)
        {
            let _ = tx.send(answer);
        }
    }
    let mut waiting = locked(waiting);
    waiting.closed = true;
    waiting.by_id.clear();
}

#[derive(Debug, PartialEq)]
enum Ready {
    /// How many requests it runs at once; a server that does not say takes one at a time.
    Speaks(usize),
    /// Any other JSON: the CLI's refusal.
    Refused,
}

/// `None` for a line that is not JSON.
fn ready_line(line: &str) -> Option<Ready> {
    let v: serde_json::Value = serde_json::from_str(line).ok()?;
    if v["ready"] != true || v["protocol"].as_u64() != Some(PROTOCOL) {
        return Some(Ready::Refused);
    }
    let concurrent = v["concurrent"].as_u64().and_then(|n| usize::try_from(n).ok()).filter(|n| *n >= 1);
    Some(Ready::Speaks(concurrent.unwrap_or(1)))
}

enum Answer {
    Ours(Output),
    Unreadable,
}

/// The id a line answers and what it says; `None` for a line that answers no request.
fn answer(line: &str) -> Option<(u64, Answer)> {
    let v = serde_json::from_str::<serde_json::Value>(line).ok()?;
    let id = v["id"].as_u64()?;
    let code = match &v["code"] {
        serde_json::Value::Null => None,
        c => match c.as_i64().and_then(|c| i32::try_from(c).ok()) {
            Some(c) => Some(c),
            None => return Some((id, Answer::Unreadable)),
        },
    };
    let answer = match (v["stdout"].as_str(), v["stderr"].as_str()) {
        (Some(stdout), Some(stderr)) => Answer::Ours(Output { code, stdout: stdout.into(), stderr: stderr.into() }),
        _ => Answer::Unreadable,
    };
    Some((id, answer))
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    const SPEAKS: &str = r#"
if [ "$1 $2" = "commands --serve" ]; then
  echo 'starting up'
  echo '{"ready":true,"protocol":1,"version":"9.9.9"}'
  while IFS= read -r line; do
    id=$(printf '%s' "$line" | sed 's/^{"id":\([0-9]*\),.*/\1/')
    case "$line" in
      *'"slow"'*) sleep 30 ;;
      *'"hold"'*) sleep 1 ;;
      *'"die"'*) exit 3 ;;
      *'"bad"'*) echo "{\"id\":$id,\"code\":0}"; continue ;;
      *'"waits"'*) echo "{\"id\":$id,\"code\":2,\"stdout\":\"\",\"stderr\":\"error: waits on a person; start it as a process of its own\"}"; continue ;;
      *'"stray"'*) echo 'a note'; echo '{"id":999,"code":0,"stdout":"","stderr":""}' ;;
    esac
    printf '{"id":%s,"code":0,"stdout":"{\\"via\\":\\"server\\",\\"pid\\":%s}\\n","stderr":"%s"}\n' "$id" "$$" "$WIRECAT_CALLER"
  done
  exit 0
fi
echo '{"via":"spawn"}'
"#;

    /// cli-core's server since #2812: each request runs in the background and is answered when it ends.
    const CONCURRENT: &str = r#"
if [ "$1 $2" = "commands --serve" ]; then
  echo '{"ready":true,"protocol":1,"version":"9.9.9","concurrent":8}'
  while IFS= read -r line; do
    (
      id=$(printf '%s' "$line" | sed 's/^{"id":\([0-9]*\),.*/\1/')
      case "$line" in
        *'"slow"'*) sleep 30 ;;
        *'"hold3"'*) sleep 3 ;;
        *'"hold"'*) sleep 1 ;;
      esac
      printf '{"id":%s,"code":0,"stdout":"{\\"via\\":\\"server\\",\\"pid\\":%s}\\n","stderr":""}\n' "$id" "$$"
    ) &
  done
  wait
  exit 0
fi
echo '{"via":"spawn"}'
"#;

    const REFUSES: &str = r#"
if [ "$1 $2" = "commands --serve" ]; then echo "error: unknown command 'commands'" >&2; exit 1; fi
echo '{"via":"spawn"}'
"#;

    const NEVER_READY: &str = r#"
if [ "$1 $2" = "commands --serve" ]; then sleep 30; fi
echo '{"via":"spawn"}'
"#;

    /// Takes 0.3 s to get ready, and never once a `.hang` file sits beside it.
    fn slow_start(body: &str) -> String {
        body.replacen("then\n", "then\n  [ -e \"$0.hang\" ] && sleep 30\n  sleep 0.3\n", 1)
    }

    struct Fake(PathBuf);

    impl Fake {
        fn new(name: &str, body: &str) -> Fake {
            let dir = std::env::temp_dir().join(format!("wirecat-wcat-server-{}-{name}", std::process::id()));
            std::fs::create_dir_all(&dir).unwrap();
            let fake = Fake(dir.join("memo"));
            fake.write(body);
            fake
        }

        /// Returns once the script can run. A test on another thread that forks while the script is open for
        /// writing hands that open file to its child until the child's exec, and an exec of the script meanwhile fails
        /// with ETXTBSY: the pool's start then fails and the call runs as a process of its own (CI, 2026-11-12).
        fn write(&self, body: &str) {
            std::fs::write(&self.0, format!("#!/bin/sh\n{body}")).unwrap();
            std::fs::set_permissions(&self.0, std::fs::Permissions::from_mode(0o755)).unwrap();
            let since = Instant::now();
            while let Err(e) = std::process::Command::new(&self.0).stdout(Stdio::null()).status() {
                assert_eq!(e.raw_os_error(), Some(libc::ETXTBSY), "{e}");
                assert!(since.elapsed() < Duration::from_secs(5), "the fake stayed busy");
                thread::yield_now();
            }
        }
    }

    impl Drop for Fake {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(self.0.parent().unwrap());
        }
    }

    fn pool(size: usize, ready_wait: Duration) -> Pool {
        Pool::new(&SERVER_ARGV, size, ready_wait, |_| true)
    }

    fn call(pool: &Pool, fake: &Fake, word: &str, timeout: Duration) -> Result<Output, RunError> {
        let search = std::env::var_os("PATH").unwrap_or_default();
        pool.run(&fake.0, &[word, "--json", "--no-record"], &search, timeout)
    }

    /// Who answered: the server (with its pid) or a process of its own.
    fn via(out: &Output) -> (String, Option<u64>) {
        let v = out.json().unwrap();
        (v["via"].as_str().unwrap().to_string(), v["pid"].as_u64())
    }

    fn served_by(pool: &Pool, fake: &Fake) -> u64 {
        let out = call(pool, fake, "list", Duration::from_secs(10)).unwrap();
        let (who, pid) = via(&out);
        assert_eq!(who, "server");
        pid.unwrap()
    }

    fn alive(pid: u64) -> bool {
        std::process::Command::new("kill")
            .args(["-0", &pid.to_string()])
            .stderr(Stdio::null())
            .status()
            .is_ok_and(|s| s.success())
    }

    fn busy(pool: &Pool, fake: &Fake) -> usize {
        pool.lock().by_bin.get(&fake.0).map_or(0, |s| s.live.iter().map(|slot| slot.busy).sum())
    }

    fn wait_until_busy(pool: &Pool, fake: &Fake, n: usize) {
        let since = Instant::now();
        while busy(pool, fake) < n {
            assert!(since.elapsed() < Duration::from_secs(5), "the held call never took the server");
            thread::yield_now();
        }
    }

    fn starts(pool: &Pool) -> usize {
        pool.starts.load(Ordering::Relaxed)
    }

    fn wait_until_starting(pool: &Pool, fake: &Fake) {
        let since = Instant::now();
        while pool.lock().by_bin.get(&fake.0).is_none_or(|s| s.starting != 1) {
            assert!(since.elapsed() < Duration::from_secs(5), "the server never started");
            thread::yield_now();
        }
    }

    fn keeper_woken(pool: &Pool) -> bool {
        let since = Instant::now();
        pool.rest(Duration::from_secs(10));
        since.elapsed() < Duration::from_secs(5)
    }

    #[test]
    fn answers_from_one_server_and_keeps_it_for_the_next_call() {
        let fake = Fake::new("reuse", SPEAKS);
        let pool = pool(2, Duration::from_secs(10));
        let out = call(&pool, &fake, "list", Duration::from_secs(10)).unwrap();
        assert_eq!((out.code, out.stderr.as_str()), (Some(0), "desktop"));
        let first = via(&out).1.unwrap();
        assert_eq!(served_by(&pool, &fake), first);
        assert_eq!((starts(&pool), pool.served.load(Ordering::Relaxed)), (1, 2));
    }

    #[test]
    fn wcat_gets_two_servers_and_only_official_tools_get_any() {
        let wcat = &crate::catalog::tool("memo").unwrap().bin;
        assert!(is_wcat(&Path::new("/bin").join(wcat)));
        assert!(is_wcat(&Path::new("/bin").join(format!("{wcat}.cmd"))));
        assert!(!is_wcat(Path::new("/bin/tg")));
        assert!(has_server(Path::new("/bin/tg")) && !has_server(Path::new("/bin/not-in-the-catalog")));
    }

    #[test]
    fn a_cli_other_than_wcat_keeps_one_server_and_a_call_past_it_starts_its_own_process() {
        let fake = Fake::new("one-server", SPEAKS);
        let pool = Pool::new(&SERVER_ARGV, 2, Duration::from_secs(10), |_| false);
        let server = served_by(&pool, &fake);
        thread::scope(|s| {
            let held = s.spawn(|| call(&pool, &fake, "hold", Duration::from_secs(10)).unwrap());
            wait_until_busy(&pool, &fake, 1);
            assert_eq!(via(&call(&pool, &fake, "list", Duration::from_secs(10)).unwrap()), ("spawn".into(), None));
            assert_eq!(via(&held.join().unwrap()), ("server".into(), Some(server)));
        });
        let refused = call(&pool, &fake, "waits", Duration::from_secs(10)).unwrap();
        assert_eq!(via(&refused), ("spawn".into(), None));
        assert_eq!(served_by(&pool, &fake), server);
        assert_eq!(starts(&pool), 1);
    }

    #[test]
    fn a_cli_other_than_wcat_without_the_server_runs_in_its_own_process() {
        let fake = Fake::new("other-refuses", REFUSES);
        let pool = Pool::new(&SERVER_ARGV, 2, Duration::from_secs(10), |_| false);
        for _ in 0..2 {
            assert_eq!(via(&call(&pool, &fake, "list", Duration::from_secs(10)).unwrap()), ("spawn".into(), None));
        }
        assert_eq!(starts(&pool), 1);
    }

    #[test]
    fn each_cli_has_its_own_server_and_stop_and_pause_end_them_all() {
        let (tg, mail) = (Fake::new("all-tg", SPEAKS), Fake::new("all-mail", CONCURRENT));
        let pool = Pool::new(&SERVER_ARGV, 2, Duration::from_secs(10), |_| false);
        let first = (served_by(&pool, &tg), served_by(&pool, &mail));
        assert_ne!(first.0, first.1);
        pool.stop_all();
        assert!(!alive(first.0) && !alive(first.1));
        let second = (served_by(&pool, &tg), served_by(&pool, &mail));
        let paused = pool.pause();
        assert!(!alive(second.0) && !alive(second.1));
        for fake in [&tg, &mail] {
            assert_eq!(via(&call(&pool, fake, "list", Duration::from_secs(10)).unwrap()), ("spawn".into(), None));
        }
        drop(paused);
        served_by(&pool, &tg);
        assert_eq!(starts(&pool), 5);
    }

    #[test]
    fn a_command_the_server_refuses_runs_in_a_process_of_its_own() {
        let fake = Fake::new("refused-here", SPEAKS);
        let pool = pool(1, Duration::from_secs(10));
        let server = served_by(&pool, &fake);
        let out = call(&pool, &fake, "waits", Duration::from_secs(10)).unwrap();
        assert_eq!((out.code, via(&out)), (Some(0), ("spawn".into(), None)));
        assert_eq!(served_by(&pool, &fake), server);
    }

    #[test]
    fn a_server_that_does_not_say_concurrent_takes_one_request_at_a_time() {
        let fake = Fake::new("busy", SPEAKS);
        let pool = pool(1, Duration::from_secs(10));
        let server = served_by(&pool, &fake);
        thread::scope(|s| {
            let held = s.spawn(|| call(&pool, &fake, "hold", Duration::from_secs(10)).unwrap());
            wait_until_busy(&pool, &fake, 1);
            let own = call(&pool, &fake, "list", Duration::from_secs(10)).unwrap();
            assert_eq!(via(&own), ("spawn".into(), None));
            assert_eq!(via(&held.join().unwrap()), ("server".into(), Some(server)));
        });
        assert_eq!(starts(&pool), 1);
    }

    #[test]
    fn a_concurrent_server_answers_a_quick_request_while_a_slow_one_runs() {
        let fake = Fake::new("concurrent", CONCURRENT);
        let pool = pool(1, Duration::from_secs(10));
        let server = served_by(&pool, &fake);
        thread::scope(|s| {
            let held = s.spawn(|| call(&pool, &fake, "hold", Duration::from_secs(10)).unwrap());
            wait_until_busy(&pool, &fake, 1);
            assert_eq!(served_by(&pool, &fake), server);
            assert!(!held.is_finished(), "the quick request waited for the slow one");
            assert_eq!(via(&held.join().unwrap()), ("server".into(), Some(server)));
        });
        assert_eq!(starts(&pool), 1);
    }

    #[test]
    fn a_request_of_a_command_already_running_on_the_server_goes_to_its_own_process() {
        let fake = Fake::new("same-command", CONCURRENT);
        let pool = pool(1, Duration::from_secs(10));
        let server = served_by(&pool, &fake);
        thread::scope(|s| {
            let held = s.spawn(|| call(&pool, &fake, "hold3", Duration::from_secs(10)).unwrap());
            wait_until_busy(&pool, &fake, 1);
            let second = call(&pool, &fake, "hold3", Duration::from_secs(10)).unwrap();
            assert_eq!(via(&second), ("spawn".into(), None), "wcat would mix the two requests' options");
            assert_eq!(via(&held.join().unwrap()), ("server".into(), Some(server)));
        });
        assert_eq!(served_by(&pool, &fake), server, "a busy lane does not retire the server");
        assert_eq!(starts(&pool), 1);
    }

    #[test]
    fn a_timeout_on_a_concurrent_server_leaves_the_other_requests_on_it_running() {
        let fake = Fake::new("concurrent-timeout", CONCURRENT);
        let pool = pool(1, Duration::from_secs(10));
        let server = served_by(&pool, &fake);
        thread::scope(|s| {
            let held = s.spawn(|| call(&pool, &fake, "hold", Duration::from_secs(10)).unwrap());
            wait_until_busy(&pool, &fake, 1);
            let slow = call(&pool, &fake, "slow", Duration::from_millis(300));
            assert!(matches!(slow, Err(RunError::TimedOut)), "{:?}", slow.map(|o| o.stdout));
            assert!(alive(server));
            assert_ne!(served_by(&pool, &fake), server, "a server that timed out took a new request");
            assert_eq!(via(&held.join().unwrap()), ("server".into(), Some(server)));
        });
        assert!(!alive(server));
        assert_eq!(starts(&pool), 2);
    }

    #[test]
    fn a_burst_while_the_server_starts_waits_for_it_and_goes_through_it() {
        let fake = Fake::new("burst", &CONCURRENT.replacen("then\n", "then\n  sleep 0.3\n", 1));
        let pool = pool(2, Duration::from_secs(10));
        let answers: Vec<_> = thread::scope(|s| {
            let calls: Vec<_> =
                (0..7).map(|_| s.spawn(|| call(&pool, &fake, "list", Duration::from_secs(10)).unwrap())).collect();
            calls.into_iter().map(|c| via(&c.join().unwrap())).collect()
        });
        let pid = answers[0].1;
        assert!(pid.is_some() && answers.iter().all(|a| *a == ("server".into(), pid)), "{answers:?}");
        assert_eq!(starts(&pool), 1);
    }

    #[test]
    fn a_call_waits_a_moment_for_a_starting_server_then_starts_its_own_process() {
        let fake = Fake::new("slow-start", NEVER_READY);
        let mut pool = pool(2, Duration::from_secs(10));
        pool.starting_wait = Duration::from_millis(300);
        thread::scope(|s| {
            let starter = s.spawn(|| call(&pool, &fake, "list", Duration::from_secs(2)).unwrap());
            wait_until_starting(&pool, &fake);
            let asked = Instant::now();
            let own = call(&pool, &fake, "list", Duration::from_secs(10)).unwrap();
            assert_eq!(via(&own), ("spawn".into(), None));
            assert!((Duration::from_millis(300)..Duration::from_secs(2)).contains(&asked.elapsed()));
            assert_eq!(via(&starter.join().unwrap()), ("spawn".into(), None));
        });
        assert_eq!(starts(&pool), 1);
    }

    #[test]
    fn a_warmed_server_answers_the_first_call() {
        let fake = Fake::new("warm", SPEAKS);
        let pool = pool(2, Duration::from_secs(10));
        let search = std::env::var_os("PATH").unwrap_or_default();
        pool.warm(&fake.0, &search);
        pool.warm(&fake.0, &search);
        assert_eq!(busy(&pool, &fake), 0);
        served_by(&pool, &fake);
        assert_eq!(starts(&pool), 1);
    }

    fn tend(pool: &Pool, warm: Option<&Fake>) {
        pool.tend(warm.map(|f| f.0.as_path()), &std::env::var_os("PATH").unwrap_or_default());
    }

    fn live(pool: &Pool, fake: &Fake) -> usize {
        pool.lock().by_bin.get(&fake.0).map_or(0, |s| s.live.len())
    }

    #[test]
    fn a_cli_other_than_wcat_loses_its_idle_server_without_another_call() {
        let fake = Fake::new("idle", SPEAKS);
        let mut pool = Pool::new(&SERVER_ARGV, 2, Duration::from_secs(10), |_| false);
        pool.idle_kept = Duration::ZERO;
        let server = served_by(&pool, &fake);
        tend(&pool, None);
        assert!(!alive(server));
        assert_eq!((live(&pool, &fake), starts(&pool)), (0, 1));
    }

    #[test]
    fn wcat_keeps_its_idle_server_longer_than_another_cli() {
        let fake = Fake::new("wcat-idle", SPEAKS);
        let mut pool = pool(2, Duration::from_secs(10));
        pool.idle_kept = Duration::ZERO;
        let server = served_by(&pool, &fake);
        tend(&pool, None);
        assert!(alive(server));
        assert_eq!(served_by(&pool, &fake), server);
    }

    #[test]
    fn wcat_gets_a_new_server_once_its_server_ends() {
        let fake = Fake::new("rewarm", SPEAKS);
        let pool = pool(2, Duration::from_secs(10));
        let first = served_by(&pool, &fake);
        assert!(call(&pool, &fake, "die", Duration::from_secs(10)).is_err());
        assert!(keeper_woken(&pool));
        tend(&pool, Some(&fake));
        assert_eq!(starts(&pool), 2);
        let next = served_by(&pool, &fake);
        assert_ne!(next, first);
        assert_eq!(starts(&pool), 2);
    }

    #[test]
    fn wcat_answers_from_its_old_server_until_the_new_one_is_ready() {
        let fake = Fake::new("handover", &slow_start(SPEAKS));
        let mut pool = pool(2, Duration::from_secs(10));
        pool.max_age = pool.handover + Duration::from_secs(2);
        let old = served_by(&pool, &fake);
        thread::sleep(Duration::from_millis(2100));
        thread::scope(|s| {
            let tending = s.spawn(|| tend(&pool, Some(&fake)));
            wait_until_starting(&pool, &fake);
            assert_eq!(served_by(&pool, &fake), old);
            assert_eq!(starts(&pool), 2, "the call started a server of its own");
            assert!(alive(old));
            tending.join().unwrap();
        });
        assert!(!alive(old));
        assert_ne!(served_by(&pool, &fake), old);
        assert_eq!((live(&pool, &fake), starts(&pool)), (1, 2));
    }

    #[test]
    fn an_update_of_wcat_switches_to_a_new_server_once_it_is_ready() {
        let fake = Fake::new("wcat-update", SPEAKS);
        let pool = pool(2, Duration::from_secs(10));
        let old = served_by(&pool, &fake);
        fake.write(&format!("# 9.9.10\n{}", slow_start(SPEAKS)));
        assert_eq!(served_by(&pool, &fake), old);
        assert!(keeper_woken(&pool));
        thread::scope(|s| {
            let tending = s.spawn(|| tend(&pool, Some(&fake)));
            wait_until_starting(&pool, &fake);
            assert_eq!(served_by(&pool, &fake), old);
            tending.join().unwrap();
        });
        assert!(!alive(old));
        assert_ne!(served_by(&pool, &fake), old);
        assert_eq!(starts(&pool), 2);
    }

    #[test]
    fn a_pause_during_a_handover_ends_the_old_server_and_keeps_no_new_one() {
        let fake = Fake::new("handover-pause", &slow_start(SPEAKS));
        let mut pool = pool(2, Duration::from_secs(10));
        pool.max_age = pool.handover;
        let old = served_by(&pool, &fake);
        thread::scope(|s| {
            let tending = s.spawn(|| tend(&pool, Some(&fake)));
            wait_until_starting(&pool, &fake);
            let _paused = pool.pause();
            assert!(!alive(old));
            tending.join().unwrap();
            assert_eq!(live(&pool, &fake), 0);
            assert_eq!(via(&call(&pool, &fake, "list", Duration::from_secs(10)).unwrap()), ("spawn".into(), None));
        });
        assert_eq!(starts(&pool), 2);
    }

    #[test]
    fn wcat_keeps_its_old_server_until_its_limit_when_the_new_one_never_gets_ready() {
        let fake = Fake::new("handover-slow", &slow_start(SPEAKS));
        let mut pool = pool(2, Duration::from_secs(1));
        pool.max_age = pool.handover;
        let old = served_by(&pool, &fake);
        std::fs::write(fake.0.with_extension("hang"), "").unwrap();
        tend(&pool, Some(&fake));
        assert_eq!(served_by(&pool, &fake), old);
        tend(&pool, Some(&fake));
        assert_eq!(served_by(&pool, &fake), old);
        assert_eq!(starts(&pool), 2);
        assert!(pool.lock().refused[&fake.0].until.is_some());
        pool.max_age = Duration::ZERO;
        assert_eq!(via(&call(&pool, &fake, "list", Duration::from_secs(10)).unwrap()), ("spawn".into(), None));
        assert!(!alive(old));
        assert_eq!(starts(&pool), 2);
    }

    #[test]
    fn no_wcat_server_starts_while_paused() {
        let fake = Fake::new("rewarm-paused", SPEAKS);
        let pool = pool(2, Duration::from_secs(10));
        tend(&pool, Some(&fake));
        let paused = pool.pause();
        tend(&pool, Some(&fake));
        assert_eq!((live(&pool, &fake), starts(&pool)), (0, 1));
        drop(paused);
        tend(&pool, Some(&fake));
        assert_eq!((live(&pool, &fake), starts(&pool)), (1, 2));
    }

    #[test]
    fn a_server_that_got_ready_during_a_pause_is_not_kept() {
        let fake = Fake::new("ready-in-pause", SPEAKS);
        let pool = pool(2, Duration::from_secs(10));
        let search = std::env::var_os("PATH").unwrap_or_default();
        let stamp = Stamp::of(&fake.0).unwrap();
        let started = pool.start(&fake.0, stamp, &search, Duration::from_secs(10));
        let _paused = pool.pause();
        assert!(pool.started(&fake.0, started, 0).is_none());
        assert_eq!(live(&pool, &fake), 0);
    }

    #[test]
    fn a_wcat_that_hangs_at_start_is_not_started_again_until_its_pause_ends() {
        let fake = Fake::new("rewarm-slow", NEVER_READY);
        let pool = pool(2, Duration::from_millis(300));
        tend(&pool, Some(&fake));
        tend(&pool, Some(&fake));
        assert_eq!(starts(&pool), 1);
        pool.lock().refused.get_mut(&fake.0).unwrap().until = Some(Instant::now());
        tend(&pool, Some(&fake));
        assert_eq!(starts(&pool), 2);
        assert_eq!(pool.lock().slow_starts[&fake.0].1, 2);
        let left = pool.lock().refused[&fake.0].until.unwrap().saturating_duration_since(Instant::now());
        assert!(left > Duration::from_mins(3), "{left:?}");
    }

    #[test]
    fn a_timed_out_request_kills_its_server_and_the_next_call_starts_another() {
        let fake = Fake::new("timeout", SPEAKS);
        let pool = pool(2, Duration::from_secs(10));
        let first = served_by(&pool, &fake);
        let slow = call(&pool, &fake, "slow", Duration::from_millis(300));
        assert!(matches!(slow, Err(RunError::TimedOut)), "{:?}", slow.map(|o| o.stdout));
        assert!(!alive(first));
        assert_ne!(served_by(&pool, &fake), first);
        assert_eq!(starts(&pool), 2);
    }

    #[test]
    fn a_memo_without_the_server_is_asked_once_then_started_as_before() {
        let fake = Fake::new("refuses", REFUSES);
        let pool = pool(2, Duration::from_secs(10));
        for _ in 0..2 {
            let out = call(&pool, &fake, "list", Duration::from_secs(10)).unwrap();
            assert_eq!(via(&out), ("spawn".into(), None));
        }
        assert_eq!(starts(&pool), 1);
    }

    #[test]
    fn a_server_that_never_gets_ready_is_left_for_a_while() {
        let fake = Fake::new("never-ready", NEVER_READY);
        let pool = pool(2, Duration::from_millis(300));
        for _ in 0..2 {
            let out = call(&pool, &fake, "list", Duration::from_secs(10)).unwrap();
            assert_eq!(via(&out), ("spawn".into(), None));
        }
        assert_eq!(starts(&pool), 1);
        assert!(pool.lock().refused[&fake.0].until.is_some());
    }

    #[test]
    fn each_slow_start_in_a_row_waits_twice_as_long_up_to_32_minutes() {
        let pauses: Vec<u64> = (1..=7).map(|n| slow_start_pause(n).as_secs() / 60).collect();
        assert_eq!(pauses, [2, 4, 8, 16, 32, 32, 32]);
    }

    #[test]
    fn a_server_that_stays_slow_is_left_longer_each_time() {
        let fake = Fake::new("slow-again", NEVER_READY);
        let pool = pool(2, Duration::from_millis(300));
        call(&pool, &fake, "list", Duration::from_secs(10)).unwrap();
        pool.lock().refused.get_mut(&fake.0).unwrap().until = Some(Instant::now());
        call(&pool, &fake, "list", Duration::from_secs(10)).unwrap();
        assert_eq!(starts(&pool), 2);
        assert_eq!(pool.lock().slow_starts[&fake.0].1, 2);
        let left = pool.lock().refused[&fake.0].until.unwrap().saturating_duration_since(Instant::now());
        assert!(left > Duration::from_mins(3), "{left:?}");
    }

    #[test]
    fn a_new_version_of_memo_is_asked_again_after_a_refusal() {
        let fake = Fake::new("upgraded", REFUSES);
        let pool = pool(2, Duration::from_secs(10));
        call(&pool, &fake, "list", Duration::from_secs(10)).unwrap();
        fake.write(SPEAKS);
        served_by(&pool, &fake);
        assert_eq!(starts(&pool), 2);
    }

    #[test]
    fn stray_lines_are_skipped_and_an_unreadable_answer_ends_the_server() {
        let fake = Fake::new("malformed", SPEAKS);
        let pool = pool(2, Duration::from_secs(10));
        let out = call(&pool, &fake, "stray", Duration::from_secs(10)).unwrap();
        let (who, first) = via(&out);
        assert_eq!(who, "server");
        let bad = call(&pool, &fake, "bad", Duration::from_secs(10));
        assert!(matches!(bad, Err(RunError::Other(ref m)) if m.contains("cannot read")));
        assert!(!alive(first.unwrap()));
        assert_ne!(Some(served_by(&pool, &fake)), first);
    }

    #[test]
    fn a_server_that_dies_mid_request_is_not_asked_again() {
        let fake = Fake::new("dies", SPEAKS);
        let pool = pool(2, Duration::from_secs(10));
        let first = served_by(&pool, &fake);
        let died = call(&pool, &fake, "die", Duration::from_secs(10));
        assert!(matches!(died, Err(RunError::Other(ref m)) if m.contains("stopped")));
        assert_ne!(served_by(&pool, &fake), first);
        assert_eq!(starts(&pool), 2);
    }

    #[test]
    fn an_update_of_a_cli_other_than_wcat_retires_the_server_that_runs_the_old_one() {
        let fake = Fake::new("update", SPEAKS);
        let pool = Pool::new(&SERVER_ARGV, 2, Duration::from_secs(10), |_| false);
        let old = served_by(&pool, &fake);
        fake.write(&format!("# 9.9.10\n{SPEAKS}"));
        assert_ne!(served_by(&pool, &fake), old);
        assert!(!alive(old));
    }

    #[test]
    fn a_server_past_its_age_is_retired_even_when_memo_looks_unchanged() {
        let fake = Fake::new("age", SPEAKS);
        let mut pool = pool(2, Duration::from_secs(10));
        pool.max_age = Duration::ZERO;
        let old = served_by(&pool, &fake);
        assert_ne!(served_by(&pool, &fake), old);
        assert!(!alive(old));
    }

    #[test]
    fn a_paused_pool_ends_its_servers_and_starts_none_until_resumed() {
        let fake = Fake::new("pause", SPEAKS);
        let pool = pool(2, Duration::from_secs(10));
        let old = served_by(&pool, &fake);
        let paused = pool.pause();
        assert!(!alive(old));
        let own = call(&pool, &fake, "list", Duration::from_secs(10)).unwrap();
        assert_eq!(via(&own), ("spawn".into(), None));
        drop(paused);
        served_by(&pool, &fake);
        assert_eq!(starts(&pool), 2);
    }

    #[test]
    fn stop_all_ends_the_idle_servers() {
        let fake = Fake::new("stop", SPEAKS);
        let pool = pool(2, Duration::from_secs(10));
        let old = served_by(&pool, &fake);
        pool.stop_all();
        assert!(!alive(old));
        assert_ne!(served_by(&pool, &fake), old);
    }

    #[test]
    fn reads_an_answer_as_the_process_would_have_printed_it() {
        let Some((3, Answer::Ours(out))) = answer(r#"{"id":3,"code":6,"stdout":"","stderr":"{\"error\":{}}"}"#) else {
            panic!("not read")
        };
        assert_eq!((out.code, out.stderr.as_str()), (Some(6), "{\"error\":{}}"));
        assert!(answer("a note").is_none());
        assert!(matches!(answer(r#"{"id":3,"code":"0","stdout":"","stderr":""}"#), Some((3, Answer::Unreadable))));
        assert_eq!(ready_line(r#"{"ready":true,"protocol":2}"#), Some(Ready::Refused));
        assert_eq!(ready_line(r#"{"ready":true,"protocol":1}"#), Some(Ready::Speaks(1)));
        assert_eq!(ready_line(r#"{"ready":true,"protocol":1,"concurrent":8}"#), Some(Ready::Speaks(8)));
        assert_eq!(ready_line(r#"{"ready":true,"protocol":1,"concurrent":0}"#), Some(Ready::Speaks(1)));
        assert_eq!(ready_line("loading"), None);
    }
}
