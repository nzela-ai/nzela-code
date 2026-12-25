use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde::Serialize;
use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use tauri::{AppHandle, Emitter};

const MAX_PTY_SESSIONS: usize = 12;
static NEXT_PTY_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopPtyCreated {
    pub id: String,
    pub cwd: String,
    pub shell: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopPtyEvent {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub b64: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<i32>,
}

struct PtySession {
    writer: File,
    #[cfg(unix)]
    master_fd: i32,
    child_pid: u32,
    exited: Arc<Mutex<bool>>,
}

impl PtySession {
    fn terminate(&mut self) {
        #[cfg(unix)]
        unsafe {
            if self.child_pid > 0 {
                let _ = libc::kill(-(self.child_pid as i32), libc::SIGHUP);
                let _ = libc::kill(self.child_pid as i32, libc::SIGHUP);
            }
        }
        #[cfg(windows)]
        {
            if self.child_pid > 0 {
                use std::os::windows::process::CommandExt;
                let mut cmd = Command::new("taskkill");
                cmd.args(["/PID", &self.child_pid.to_string(), "/T", "/F"])
                    .creation_flags(0x0800_0000);
                let _ = cmd.output();
            }
        }
    }
}

pub struct PtyRegistry {
    sessions: Mutex<HashMap<String, PtySession>>,
}

impl PtyRegistry {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            sessions: Mutex::new(HashMap::new()),
        })
    }

    pub fn close_all(&self) {
        if let Ok(mut map) = self.sessions.lock() {
            for (_, mut s) in map.drain() {
                s.terminate();
            }
        }
    }

    pub fn close(&self, id: &str) {
        if let Ok(mut map) = self.sessions.lock() {
            if let Some(mut s) = map.remove(id) {
                s.terminate();
            }
        }
    }

    pub fn write_input(&self, id: &str, b64: &str) -> Result<(), String> {
        let bytes = B64
            .decode(b64)
            .map_err(|e| format!("Invalid base64 terminal input: {e}"))?;
        if bytes.is_empty() {
            return Ok(());
        }
        let mut map = self
            .sessions
            .lock()
            .map_err(|_| "PTY registry lock poisoned".to_string())?;
        let session = map
            .get_mut(id)
            .ok_or_else(|| "PTY session not found".to_string())?;
        session
            .writer
            .write_all(&bytes)
            .and_then(|_| session.writer.flush())
            .map_err(|e| format!("PTY write failed: {e}"))
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<(), String> {
        let clamped_cols = cols.clamp(20, 400);
        let clamped_rows = rows.clamp(5, 200);
        let map = self
            .sessions
            .lock()
            .map_err(|_| "PTY registry lock poisoned".to_string())?;
        let session = map
            .get(id)
            .ok_or_else(|| "PTY session not found".to_string())?;
        #[cfg(unix)]
        unsafe {
            let ws = libc::winsize {
                ws_row: clamped_rows,
                ws_col: clamped_cols,
                ws_xpixel: 0,
                ws_ypixel: 0,
            };
            let _ = libc::ioctl(session.master_fd, libc::TIOCSWINSZ as _, &ws);
        }
        #[cfg(not(unix))]
        {
            let _ = (session, clamped_cols, clamped_rows);
        }
        Ok(())
    }

    pub fn open(
        self: &Arc<Self>,
        app: AppHandle,
        requested_cwd: Option<String>,
        cols: u16,
        rows: u16,
    ) -> Result<DesktopPtyCreated, String> {
        let resolved_cwd = resolve_pty_cwd(requested_cwd.as_deref());
        {
            let mut map = self
                .sessions
                .lock()
                .map_err(|_| "PTY registry lock poisoned".to_string())?;
            if map.len() >= MAX_PTY_SESSIONS {
                let exited_victim = map
                    .iter()
                    .find(|(_, s)| s.exited.lock().map(|g| *g).unwrap_or(false))
                    .map(|(k, _)| k.clone())
                    .or_else(|| map.keys().next().cloned());
                if let Some(victim) = exited_victim {
                    if let Some(mut old) = map.remove(&victim) {
                        old.terminate();
                    }
                }
            }
        }

        let id = format!(
            "dpty_{}_{}",
            std::process::id(),
            NEXT_PTY_SEQ.fetch_add(1, Ordering::Relaxed)
        );

        #[cfg(unix)]
        {
            let clamped_cols = cols.clamp(20, 400);
            let clamped_rows = rows.clamp(5, 200);
            self.open_unix(app, id, resolved_cwd, clamped_cols, clamped_rows)
        }
        #[cfg(not(unix))]
        {
            let _ = (cols, rows);
            self.open_fallback(app, id, resolved_cwd)
        }
    }

    #[cfg(unix)]
    fn open_unix(
        self: &Arc<Self>,
        app: AppHandle,
        id: String,
        cwd: PathBuf,
        cols: u16,
        rows: u16,
    ) -> Result<DesktopPtyCreated, String> {
        use std::os::fd::FromRawFd;
        use std::os::unix::process::CommandExt;

        let shell_path = resolve_unix_shell();
        let shell_label = Path::new(&shell_path)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "sh".to_string());

        let mut master_fd: libc::c_int = -1;
        let mut slave_fd: libc::c_int = -1;
        #[allow(unused_mut)]
        let mut ws = libc::winsize {
            ws_row: rows,
            ws_col: cols,
            ws_xpixel: 0,
            ws_ypixel: 0,
        };

        let rc = unsafe {
            #[cfg(any(
                target_os = "macos",
                target_os = "ios",
                target_os = "freebsd",
                target_os = "openbsd",
                target_os = "netbsd"
            ))]
            let winp = &mut ws as *mut libc::winsize;
            #[cfg(not(any(
                target_os = "macos",
                target_os = "ios",
                target_os = "freebsd",
                target_os = "openbsd",
                target_os = "netbsd"
            )))]
            let winp = &ws as *const libc::winsize;

            libc::openpty(
                &mut master_fd,
                &mut slave_fd,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                winp,
            )
        };
        if rc != 0 || master_fd < 0 || slave_fd < 0 {
            return Err("openpty failed on host OS".to_string());
        }

        let reader_fd = unsafe { libc::dup(master_fd) };
        if reader_fd < 0 {
            unsafe {
                libc::close(master_fd);
                libc::close(slave_fd);
            }
            return Err("dup(master_fd) failed".to_string());
        }

        let slave_in = unsafe { File::from_raw_fd(slave_fd) };
        let slave_out = slave_in
            .try_clone()
            .map_err(|e| format!("Failed cloning slave PTY fd: {e}"))?;
        let slave_err = slave_in
            .try_clone()
            .map_err(|e| format!("Failed cloning slave stderr PTY fd: {e}"))?;

        let mut cmd = Command::new(&shell_path);
        cmd.current_dir(&cwd)
            .env("TERM", "xterm-256color")
            .env("COLORTERM", "truecolor")
            .stdin(slave_in)
            .stdout(slave_out)
            .stderr(slave_err);

        unsafe {
            let m_fd = master_fd;
            let r_fd = reader_fd;
            cmd.pre_exec(move || {
                let _ = libc::close(m_fd);
                let _ = libc::close(r_fd);
                if libc::setsid() < 0 {
                    return Err(std::io::Error::last_os_error());
                }
                let _ = libc::ioctl(0, libc::TIOCSCTTY as _, 0);
                Ok(())
            });
        }

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                unsafe {
                    libc::close(master_fd);
                    libc::close(reader_fd);
                }
                return Err(format!("Failed spawning shell {shell_path}: {e}"));
            }
        };

        let child_pid = child.id();
        let writer = unsafe { File::from_raw_fd(master_fd) };
        let mut reader = unsafe { File::from_raw_fd(reader_fd) };
        let exited = Arc::new(Mutex::new(false));

        {
            let mut map = self
                .sessions
                .lock()
                .map_err(|_| "PTY registry lock poisoned".to_string())?;
            map.insert(
                id.clone(),
                PtySession {
                    writer,
                    master_fd,
                    child_pid,
                    exited: Arc::clone(&exited),
                },
            );
        }

        let read_app = app.clone();
        let read_id = id.clone();
        thread::spawn(move || {
            let mut buf = [0u8; 8192];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        let _ = read_app.emit(
                            "desktop-pty-event",
                            DesktopPtyEvent {
                                id: read_id.clone(),
                                kind: "data",
                                b64: Some(B64.encode(&buf[..n])),
                                code: None,
                            },
                        );
                    }
                    Err(_) => break,
                }
            }
        });

        let wait_app = app;
        let wait_id = id.clone();
        let wait_exited = exited;
        thread::spawn(move || {
            let code = child
                .wait()
                .ok()
                .and_then(|st| st.code())
                .unwrap_or(0);
            if let Ok(mut g) = wait_exited.lock() {
                *g = true;
            }
            let _ = wait_app.emit(
                "desktop-pty-event",
                DesktopPtyEvent {
                    id: wait_id,
                    kind: "exit",
                    b64: None,
                    code: Some(code),
                },
            );
        });

        Ok(DesktopPtyCreated {
            id,
            cwd: cwd.to_string_lossy().to_string(),
            shell: shell_label,
        })
    }

    #[cfg(not(unix))]
    fn open_fallback(
        self: &Arc<Self>,
        app: AppHandle,
        id: String,
        cwd: PathBuf,
    ) -> Result<DesktopPtyCreated, String> {
        use std::process::Stdio;

        let shell_path = std::env::var("COMSPEC").unwrap_or_else(|_| "powershell.exe".to_string());
        let shell_label = Path::new(&shell_path)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "powershell".to_string());

        let mut cmd = Command::new(&shell_path);
        cmd.current_dir(&cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000);
        }
        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed spawning {shell_path}: {e}"))?;

        let child_pid = child.id();
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Missing child stdin".to_string())?;
        let writer: File = std::os::windows::io::OwnedHandle::from(stdin).into();
        let mut stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Missing child stdout".to_string())?;
        let mut stderr = child
            .stderr
            .take()
            .ok_or_else(|| "Missing child stderr".to_string())?;
        let exited = Arc::new(Mutex::new(false));

        {
            let mut map = self
                .sessions
                .lock()
                .map_err(|_| "PTY registry lock poisoned".to_string())?;
            map.insert(
                id.clone(),
                PtySession {
                    writer,
                    child_pid,
                    exited: Arc::clone(&exited),
                },
            );
        }

        for mut stream in [
            Box::new(stdout) as Box<dyn Read + Send>,
            Box::new(stderr) as Box<dyn Read + Send>,
        ] {
            let stream_app = app.clone();
            let stream_id = id.clone();
            thread::spawn(move || {
                let mut buf = [0u8; 4096];
                while let Ok(n) = stream.read(&mut buf) {
                    if n == 0 {
                        break;
                    }
                    let _ = stream_app.emit(
                        "desktop-pty-event",
                        DesktopPtyEvent {
                            id: stream_id.clone(),
                            kind: "data",
                            b64: Some(B64.encode(&buf[..n])),
                            code: None,
                        },
                    );
                }
            });
        }

        let wait_id = id.clone();
        thread::spawn(move || {
            let code = child.wait().ok().and_then(|s| s.code()).unwrap_or(0);
            if let Ok(mut g) = exited.lock() {
                *g = true;
            }
            let _ = app.emit(
                "desktop-pty-event",
                DesktopPtyEvent {
                    id: wait_id,
                    kind: "exit",
                    b64: None,
                    code: Some(code),
                },
            );
        });

        Ok(DesktopPtyCreated {
            id,
            cwd: cwd.to_string_lossy().to_string(),
            shell: shell_label,
        })
    }
}

fn resolve_pty_cwd(requested: Option<&str>) -> PathBuf {
    if let Some(raw) = requested {
        let trimmed = raw.trim();
        if !trimmed.is_empty() {
            let p = PathBuf::from(trimmed);
            if p.is_dir() {
                return p;
            }
        }
    }
    if let Ok(def) = std::env::var("TIDE_DEFAULT_WORKDIR") {
        let p = PathBuf::from(def.trim());
        if p.is_dir() {
            return p;
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        let p = PathBuf::from(home.trim());
        if p.is_dir() {
            return p;
        }
    }
    if let Ok(up) = std::env::var("USERPROFILE") {
        let p = PathBuf::from(up.trim());
        if p.is_dir() {
            return p;
        }
    }
    std::env::current_dir().unwrap_or_else(|_| std::env::temp_dir())
}

#[cfg(unix)]
fn resolve_unix_shell() -> String {
    if let Ok(sh) = std::env::var("SHELL") {
        let trimmed = sh.trim();
        if !trimmed.is_empty() && Path::new(trimmed).is_file() {
            return trimmed.to_string();
        }
    }
    for candidate in ["/bin/bash", "/bin/zsh", "/bin/sh"] {
        if Path::new(candidate).is_file() {
            return candidate.to_string();
        }
    }
    "/bin/sh".to_string()
}
