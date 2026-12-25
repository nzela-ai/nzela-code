use std::fs;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

const BUNDLED_APP_YAML: &str = include_str!("../../agents/tidecode/app.yaml");
const BUNDLED_SKILL_ARCHITECT: &str = include_str!("../../agents/tidecode/skills/architect.md");
const BUNDLED_SKILL_REVIEW: &str = include_str!("../../agents/tidecode/skills/review.md");
const BUNDLED_SKILL_TEST: &str = include_str!("../../agents/tidecode/skills/test.md");

pub const LOCAL_TIDED_ADDR: &str = "127.0.0.1:18920";

pub struct DaemonPaths {
    pub data_dir: PathBuf,
    pub config_path: PathBuf,
    pub key_file: PathBuf,
    pub tided_bin: Option<PathBuf>,
    pub project_root: Option<PathBuf>,
}

fn user_home_dir() -> Option<PathBuf> {
    if let Ok(h) = std::env::var("HOME") {
        if !h.trim().is_empty() {
            return Some(PathBuf::from(h));
        }
    }
    if let Ok(up) = std::env::var("USERPROFILE") {
        if !up.trim().is_empty() {
            return Some(PathBuf::from(up));
        }
    }
    None
}

fn resolve_workspace_dev_root() -> Option<PathBuf> {
    let cwd = std::env::current_dir().ok()?;
    for candidate in [cwd.clone(), cwd.parent().map(PathBuf::from).unwrap_or(cwd)] {
        if candidate.join("runtime.dev.yaml").is_file() && candidate.join(".tide-data").is_dir() {
            return Some(candidate);
        }
    }
    None
}

pub fn locate_tided_binary(dev_root: Option<&Path>) -> Option<PathBuf> {
    if let Ok(explicit) = std::env::var("TIDED_BIN") {
        let p = PathBuf::from(explicit.trim());
        if p.is_file() {
            return Some(p);
        }
    }

    let bin_names: &[&str] = if cfg!(windows) {
        &["nzela-tided.exe", "tided.exe"]
    } else {
        &["nzela-tided", "tided"]
    };
    let dev_bin_name = if cfg!(windows) { "tided.exe" } else { "tided" };

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            for candidate_name in bin_names {
                let direct = exe_dir.join(candidate_name);
                if direct.is_file() {
                    return Some(direct);
                }
            }
            if let Ok(entries) = fs::read_dir(exe_dir) {
                for entry in entries.flatten() {
                    let name = entry.file_name();
                    let name_str = name.to_string_lossy();
                    if (name_str.starts_with("nzela-tided-") || name_str.starts_with("tided-"))
                        && entry.path().is_file()
                    {
                        return Some(entry.path());
                    }
                }
            }
            if let Some(parent) = exe_dir.parent() {
                for candidate_name in bin_names {
                    let mac_res = parent.join("Resources").join(candidate_name);
                    if mac_res.is_file() {
                        return Some(mac_res);
                    }
                }
            }
        }
    }

    if let Some(root) = dev_root {
        let dev_bin = root.join(".tide-bin").join(dev_bin_name);
        if dev_bin.is_file() {
            return Some(dev_bin);
        }
    }

    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            for candidate_name in bin_names {
                let candidate = dir.join(candidate_name);
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }

    None
}

fn yaml_quote(path: &Path) -> String {
    let s = path.to_string_lossy().replace('\\', "/");
    format!("\"{}\"", s.replace('"', "\\\""))
}

fn ensure_bundled_runtime_files(data_dir: &Path) -> Result<PathBuf, String> {
    let agent_dir = data_dir.join("agent-bundle").join("tidecode");
    let skills_dir = agent_dir.join("skills");
    fs::create_dir_all(&skills_dir)
        .map_err(|e| format!("Failed creating agent bundle directory: {e}"))?;
    fs::create_dir_all(data_dir.join("sessions"))
        .map_err(|e| format!("Failed creating sessions directory: {e}"))?;
    fs::create_dir_all(data_dir.join("apps"))
        .map_err(|e| format!("Failed creating apps directory: {e}"))?;

    let write_if_changed = |target: &Path, contents: &str| -> Result<(), String> {
        let same = fs::read_to_string(target).ok().as_deref() == Some(contents);
        if !same {
            fs::write(target, contents)
                .map_err(|e| format!("Failed writing {}: {e}", target.display()))?;
        }
        Ok(())
    };

    write_if_changed(&agent_dir.join("app.yaml"), BUNDLED_APP_YAML)?;
    write_if_changed(&skills_dir.join("architect.md"), BUNDLED_SKILL_ARCHITECT)?;
    write_if_changed(&skills_dir.join("review.md"), BUNDLED_SKILL_REVIEW)?;
    write_if_changed(&skills_dir.join("test.md"), BUNDLED_SKILL_TEST)?;

    let config_path = data_dir.join("runtime.yaml");
    let needs_write = match fs::read_to_string(&config_path) {
        Ok(existing) => !existing.contains("fsync:"),
        Err(_) => true,
    };
    if needs_write {
        let account_billing = crate::nzela::bills_account();
        let gateway_url = std::env::var("TIDE_GATEWAY_URL")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .or_else(|| account_billing.then(crate::nzela::gateway_url));
        let auth_jwks = std::env::var("TIDE_AUTH_JWKS_URL")
            .ok()
            .filter(|v| !v.trim().is_empty());
        let auth_issuer = std::env::var("TIDE_AUTH_ISSUER")
            .ok()
            .filter(|v| !v.trim().is_empty());

        let mut yaml = format!(
            "server:\n\
             \x20 host: 127.0.0.1\n\
             \x20 port: 18920\n\
             \x20 public_base_url: http://127.0.0.1:18920\n\
             \x20 cors_origins:\n\
             \x20   - http://localhost:5173\n\
             \x20   - http://127.0.0.1:5173\n\
             \x20   - http://localhost:4173\n\
             \x20   - http://127.0.0.1:4173\n\
             \x20   - tauri://localhost\n\
             \x20   - http://tauri.localhost\n\
             \x20   - https://tauri.localhost\n\n\
             public_api:\n\
             \x20 enabled: true\n\n\
             sessions:\n\
             \x20 root: {}\n\
             \x20 fsync: false\n\n\
             database:\n\
             \x20 driver: sqlite\n\
             \x20 dsn: {}\n\n\
             apps:\n\
             \x20 root: {}\n\
             \x20 env:\n\
             \x20   all: true\n\
             \x20 install:\n\
             \x20   - {}\n\n\
             background:\n\
             \x20 manage: false\n\n\
             voice:\n\
             \x20 manage: false\n\n\
             workers:\n\
             \x20 embeddings:\n\
             \x20   disabled: true\n",
            yaml_quote(&data_dir.join("sessions")),
            yaml_quote(&data_dir.join("runtime.db")),
            yaml_quote(&data_dir.join("apps")),
            yaml_quote(&agent_dir),
        );

        if let Some(gw) = gateway_url {
            yaml.push_str(&format!(
                "\x20 llm:\n\x20   gateway_url: \"{}\"\n",
                gw.trim().replace('"', "\\\"")
            ));
        }

        if let Some(jwks) = auth_jwks {
            yaml.push_str(&format!(
                "\nauth:\n\x20 enabled: true\n\x20 jwks_url: \"{}\"\n",
                jwks.trim().replace('"', "\\\"")
            ));
            if let Some(iss) = auth_issuer {
                yaml.push_str(&format!(
                    "\x20 issuer: \"{}\"\n",
                    iss.trim().replace('"', "\\\"")
                ));
            }
        } else {
            yaml.push_str("\nauth:\n  enabled: false\n");
        }
        if account_billing {
            yaml.push_str(&format!(
                "\x20 account_gateway_tokens: true\n\x20 refresh_url: \"{}/auth/v1/refresh\"\n",
                crate::nzela::issuer().replace('"', "\\\"")
            ));
        }

        yaml.push_str("\nlogging:\n  level: info\n  format: text\n");
        fs::write(&config_path, yaml)
            .map_err(|e| format!("Failed writing runtime.yaml: {e}"))?;
    }

    Ok(config_path)
}

pub fn resolve_daemon_paths() -> Result<DaemonPaths, String> {
    let dev_root = resolve_workspace_dev_root();
    let tided_bin = locate_tided_binary(dev_root.as_deref());

    if let Some(root) = dev_root {
        let data_dir = root.join(".tide-data");
        return Ok(DaemonPaths {
            config_path: root.join("runtime.dev.yaml"),
            key_file: data_dir.join("dev-project-key"),
            data_dir,
            tided_bin,
            project_root: Some(root),
        });
    }

    let base = if cfg!(windows) {
        std::env::var("LOCALAPPDATA")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .map(PathBuf::from)
            .or_else(user_home_dir)
            .unwrap_or_else(std::env::temp_dir)
            .join("TideCode")
    } else {
        user_home_dir()
            .unwrap_or_else(std::env::temp_dir)
            .join(".tidecode")
    };

    fs::create_dir_all(&base).map_err(|e| format!("Failed creating {}: {e}", base.display()))?;
    let config_path = ensure_bundled_runtime_files(&base)?;
    Ok(DaemonPaths {
        key_file: base.join("dev-project-key"),
        data_dir: base,
        config_path,
        tided_bin,
        project_root: None,
    })
}

pub fn probe_tided_ready() -> bool {
    let addr: SocketAddr = match LOCAL_TIDED_ADDR.parse() {
        Ok(a) => a,
        Err(_) => return false,
    };
    let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_millis(350)) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(500)));
    let req = b"GET /readyz HTTP/1.1\r\nHost: 127.0.0.1:18920\r\nConnection: close\r\n\r\n";
    if stream.write_all(req).is_err() {
        return false;
    }
    let mut buf = [0u8; 256];
    let n = match stream.read(&mut buf) {
        Ok(n) if n > 0 => n,
        _ => return false,
    };
    let head = String::from_utf8_lossy(&buf[..n]);
    head.lines()
        .next()
        .is_some_and(|line| line.contains(" 200 "))
}

pub fn ensure_local_project_key(paths: &DaemonPaths) -> Option<String> {
    if let Ok(key) = std::env::var("TIDE_PROJECT_SECRET_KEY") {
        let trimmed = key.trim().to_string();
        if !trimmed.is_empty() {
            return Some(trimmed);
        }
    }
    if let Ok(existing) = fs::read_to_string(&paths.key_file) {
        let trimmed = existing.trim().to_string();
        if !trimmed.is_empty() {
            return Some(trimmed);
        }
    }
    let bin = paths.tided_bin.as_ref()?;
    let mut key_cmd = Command::new(bin);
    if let Some(ref root) = paths.project_root {
        key_cmd.env("TIDE_PROJECT_ROOT", root);
    }
    key_cmd.args([
        "-config",
        &paths.config_path.to_string_lossy(),
        "key",
        "create",
        "--agent",
        "tidecode",
        "--name",
        "tidecode-desktop",
        "--origin",
        "http://localhost:5173",
        "--origin",
        "http://127.0.0.1:5173",
        "--origin",
        "http://localhost:4173",
        "--origin",
        "http://127.0.0.1:4173",
        "--origin",
        "tauri://localhost",
        "--origin",
        "http://tauri.localhost",
        "--origin",
        "https://tauri.localhost",
    ]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        key_cmd.creation_flags(0x0800_0000);
    }
    let out = key_cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let minted = String::from_utf8_lossy(&out.stdout)
        .lines()
        .next()?
        .trim()
        .to_string();
    if minted.is_empty() {
        return None;
    }
    let _ = fs::write(&paths.key_file, format!("{minted}\n"));
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&paths.key_file, fs::Permissions::from_mode(0o600));
    }
    Some(minted)
}

fn resolve_default_gateway_key() -> (String, bool) {
    if let Ok(k) = std::env::var("TIDE_LLM_API_KEY") {
        if !k.trim().is_empty() {
            return (k.trim().to_string(), false);
        }
    }
    if let Ok(f) = std::env::var("TIDE_LLM_API_KEY_FILE") {
        if let Ok(raw) = fs::read_to_string(f.trim()) {
            if !raw.trim().is_empty() {
                return (raw.trim().to_string(), false);
            }
        }
    }
    if let Some(home) = user_home_dir() {
        let candidate = home.join(".config").join("nzela").join("gateway-key");
        if let Ok(raw) = fs::read_to_string(candidate) {
            if !raw.trim().is_empty() {
                return (raw.trim().to_string(), true);
            }
        }
    }
    ("pending-gateway-key".to_string(), false)
}

pub struct DaemonSupervisor {
    stopping: AtomicBool,
    supervised: AtomicBool,
    child: Mutex<Option<Child>>,
    data_dir: Mutex<String>,
}

impl DaemonSupervisor {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            stopping: AtomicBool::new(false),
            supervised: AtomicBool::new(false),
            child: Mutex::new(None),
            data_dir: Mutex::new(String::new()),
        })
    }

    pub fn start_background(self: &Arc<Self>) {
        let sup = Arc::clone(self);
        thread::spawn(move || {
            let paths = match resolve_daemon_paths() {
                Ok(p) => p,
                Err(_) => return,
            };
            if let Ok(mut d) = sup.data_dir.lock() {
                *d = paths.data_dir.to_string_lossy().to_string();
            }

            // If an external tided is already serving 18920 (e.g. dev-stack), reuse it cleanly.
            if probe_tided_ready() {
                let _ = ensure_local_project_key(&paths);
                return;
            }

            let Some(bin) = paths.tided_bin.clone() else {
                return;
            };
            sup.supervised.store(true, Ordering::SeqCst);

            let mut backoff_ms = 600u64;
            while !sup.stopping.load(Ordering::SeqCst) {
                if probe_tided_ready() {
                    thread::sleep(Duration::from_secs(2));
                    continue;
                }

                let (api_key, base_url, model) = if crate::nzela::bills_account() {
                    (String::new(), String::new(), crate::nzela::model())
                } else {
                    let (api_key, from_gateway_file) = resolve_default_gateway_key();
                    let base_url = std::env::var("TIDE_LLM_BASE_URL")
                        .ok()
                        .filter(|v| !v.trim().is_empty())
                        .unwrap_or_else(|| {
                            if from_gateway_file {
                                "https://api.nzela.dev/v1".to_string()
                            } else {
                                "https://gateway.tidert.dev/v1".to_string()
                            }
                        });
                    let model = std::env::var("TIDE_LLM_MODEL")
                        .ok()
                        .filter(|v| !v.trim().is_empty())
                        .unwrap_or_else(|| "glm-5.3-flash".to_string());
                    (api_key, base_url, model)
                };

                let started_at = Instant::now();
                let mut cmd = Command::new(&bin);
                if let Some(ref root) = paths.project_root {
                    cmd.env("TIDE_PROJECT_ROOT", root);
                }
                cmd.args(["-config", &paths.config_path.to_string_lossy()])
                    .current_dir(&paths.data_dir)
                    .env(
                        "TIDE_SANDBOX",
                        std::env::var("TIDE_SANDBOX").unwrap_or_else(|_| "off".to_string()),
                    )
                    .env(
                        "TIDE_EGRESS_GUARD",
                        std::env::var("TIDE_EGRESS_GUARD").unwrap_or_else(|_| "0".to_string()),
                    )
                    .env("TIDE_LLM_MODEL", model)
                    .env("TIDE_LLM_API_KEY", api_key)
                    .env("TIDE_LLM_BASE_URL", base_url)
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null());
                #[cfg(windows)]
                {
                    use std::os::windows::process::CommandExt;
                    cmd.creation_flags(0x0800_0000);
                }

                let spawned = match cmd.spawn() {
                    Ok(c) => c,
                    Err(_) => {
                        thread::sleep(Duration::from_millis(backoff_ms));
                        backoff_ms = (backoff_ms * 2).min(8000);
                        continue;
                    }
                };

                if let Ok(mut slot) = sup.child.lock() {
                    *slot = Some(spawned);
                }

                // Wait briefly for /readyz then ensure local project key exists.
                for _ in 0..40 {
                    if sup.stopping.load(Ordering::SeqCst) {
                        break;
                    }
                    if probe_tided_ready() {
                        let _ = ensure_local_project_key(&paths);
                        break;
                    }
                    thread::sleep(Duration::from_millis(150));
                }

                // Poll child exit without holding the mutex across blocking wait.
                loop {
                    if sup.stopping.load(Ordering::SeqCst) {
                        break;
                    }
                    let exited = {
                        let mut slot = match sup.child.lock() {
                            Ok(g) => g,
                            Err(_) => break,
                        };
                        match slot.as_mut() {
                            Some(child) => match child.try_wait() {
                                Ok(Some(_)) | Err(_) => {
                                    *slot = None;
                                    true
                                }
                                Ok(None) => false,
                            },
                            None => true,
                        }
                    };
                    if exited {
                        break;
                    }
                    thread::sleep(Duration::from_millis(500));
                }

                if sup.stopping.load(Ordering::SeqCst) {
                    break;
                }
                if started_at.elapsed() > Duration::from_secs(10) {
                    backoff_ms = 600;
                } else {
                    backoff_ms = (backoff_ms * 2).min(8000);
                }
                thread::sleep(Duration::from_millis(backoff_ms));
            }
        });
    }

    pub fn is_supervised(&self) -> bool {
        self.supervised.load(Ordering::SeqCst)
    }

    pub fn data_dir_string(&self) -> String {
        self.data_dir
            .lock()
            .map(|d| d.clone())
            .unwrap_or_default()
    }

    pub fn shutdown(&self) {
        self.stopping.store(true, Ordering::SeqCst);
        if let Ok(mut slot) = self.child.lock() {
            if let Some(mut child) = slot.take() {
                #[cfg(unix)]
                unsafe {
                    let _ = libc::kill(child.id() as i32, libc::SIGTERM);
                }
                #[cfg(not(unix))]
                {
                    let _ = child.kill();
                }
                let deadline = Instant::now() + Duration::from_secs(3);
                while Instant::now() < deadline {
                    if let Ok(Some(_)) = child.try_wait() {
                        return;
                    }
                    thread::sleep(Duration::from_millis(60));
                }
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}
