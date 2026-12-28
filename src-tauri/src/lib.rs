mod daemon;
mod nzela;
mod pty;

use daemon::{
    ensure_local_project_key, probe_tided_ready, resolve_daemon_paths, DaemonSupervisor,
    LOCAL_TIDED_ADDR,
};
use pty::{DesktopPtyCreated, PtyRegistry};
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Manager, RunEvent, State};
use tauri_plugin_updater::UpdaterExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DefaultIdentity {
    handle: String,
    name: String,
    email: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProviderStatus {
    oauth_configured: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ProvidersResponse {
    broker_available: bool,
    default_identity: DefaultIdentity,
    providers: std::collections::HashMap<String, ProviderStatus>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DaemonStatusResponse {
    ready: bool,
    supervised: bool,
    data_dir: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExchangeInput {
    provider: String,
    handle: String,
    name: String,
    email: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AuthUser {
    id: String,
    handle: String,
    name: String,
    email: Option<String>,
    provider: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExchangeResponse {
    token: String,
    user: AuthUser,
}

fn read_git_config(key: &str) -> Option<String> {
    let mut cmd = Command::new("git");
    cmd.args(["config", "--get", key]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let val = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if val.is_empty() {
        None
    } else {
        Some(val)
    }
}

fn resolve_local_secret_key() -> Option<String> {
    let paths = resolve_daemon_paths().ok()?;
    ensure_local_project_key(&paths)
}

fn wait_for_tided_ready(max_wait: Duration) -> bool {
    let step = Duration::from_millis(120);
    let mut waited = Duration::ZERO;
    while waited <= max_wait {
        if probe_tided_ready() {
            return true;
        }
        thread::sleep(step);
        waited += step;
    }
    false
}

fn http_json_local(method: &str, path: &str, secret_key: &str, body: &str) -> Result<String, String> {
    let _ = wait_for_tided_ready(Duration::from_secs(5));
    let mut stream = TcpStream::connect(LOCAL_TIDED_ADDR)
        .map_err(|e| format!("Cannot connect to local tided daemon on {LOCAL_TIDED_ADDR}: {e}"))?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));

    let req = format!(
        "{method} {path} HTTP/1.1\r\nHost: {LOCAL_TIDED_ADDR}\r\nAuthorization: Bearer {secret_key}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream
        .write_all(req.as_bytes())
        .map_err(|e| format!("Failed sending request to tided: {e}"))?;

    let mut raw = String::new();
    stream
        .read_to_string(&mut raw)
        .map_err(|e| format!("Failed reading response from tided: {e}"))?;

    let (head, payload) = raw
        .split_once("\r\n\r\n")
        .ok_or_else(|| "Malformed HTTP response from tided".to_string())?;
    let status_ok = head.lines().next().is_some_and(|line| {
        line.contains(" 200 ") || line.contains(" 201 ")
    });
    if !status_ok {
        return Err(format!("tided rejected token mint: {payload}"));
    }
    Ok(payload.to_string())
}

fn looks_like_project_directory(dir: &Path) -> bool {
    if dir.parent().is_none() {
        return false;
    }
    for env_home in ["HOME", "USERPROFILE"] {
        if let Ok(home) = std::env::var(env_home) {
            if !home.trim().is_empty() && PathBuf::from(home.trim()) == dir {
                return false;
            }
        }
    }
    const MARKERS: &[&str] = &[
        ".git",
        "package.json",
        "Cargo.toml",
        "go.mod",
        "pyproject.toml",
        "requirements.txt",
        "Makefile",
        "CMakeLists.txt",
        "pom.xml",
        "build.gradle",
        "composer.json",
    ];
    MARKERS.iter().any(|marker| dir.join(marker).exists())
}

#[tauri::command]
fn host_cwd() -> Option<String> {
    if let Ok(explicit) = std::env::var("TIDE_DEFAULT_WORKDIR") {
        let trimmed = explicit.trim();
        if !trimmed.is_empty() && Path::new(trimmed).is_dir() {
            return Some(trimmed.to_string());
        }
    }
    let cwd = std::env::current_dir().ok()?;
    if !looks_like_project_directory(&cwd) {
        return None;
    }
    cwd.into_os_string().into_string().ok()
}

#[tauri::command]
fn desktop_daemon_status(sup: State<'_, Arc<DaemonSupervisor>>) -> DaemonStatusResponse {
    DaemonStatusResponse {
        ready: probe_tided_ready(),
        supervised: sup.is_supervised(),
        data_dir: sup.data_dir_string(),
    }
}

#[tauri::command]
fn desktop_auth_providers() -> ProvidersResponse {
    let _ = wait_for_tided_ready(Duration::from_secs(3));
    let git_name = read_git_config("user.name")
        .or_else(|| std::env::var("USER").ok())
        .or_else(|| std::env::var("USERNAME").ok())
        .unwrap_or_else(|| "developer".to_string());
    let git_email = read_git_config("user.email");
    let raw_handle = std::env::var("USER")
        .or_else(|_| std::env::var("USERNAME"))
        .unwrap_or_else(|_| git_name.clone());
    let handle: String = raw_handle
        .to_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '_' || *c == '-')
        .collect();
    let clean_handle = if handle.is_empty() {
        "developer".to_string()
    } else {
        handle
    };

    let mut providers = std::collections::HashMap::new();
    for p in ["github", "gitlab", "google"] {
        providers.insert(p.to_string(), ProviderStatus { oauth_configured: false });
    }
    providers.insert("nzela".to_string(), ProviderStatus { oauth_configured: true });

    ProvidersResponse {
        broker_available: resolve_local_secret_key().is_some(),
        default_identity: DefaultIdentity {
            handle: clean_handle,
            name: git_name,
            email: git_email,
        },
        providers,
    }
}

fn mint_local_user(
    secret_key: &str,
    user_id: &str,
    name: &str,
    email: Option<&str>,
    provider: &str,
    handle: &str,
    avatar_url: Option<&str>,
) -> Result<String, String> {
    let mut claims = serde_json::json!({ "provider": provider, "handle": handle });
    if let Some(a) = avatar_url {
        claims["avatar_url"] = serde_json::Value::String(a.to_string());
    }
    let user_body = serde_json::json!({ "name": name, "email": email, "claims": claims });
    let _ = http_json_local("PUT", &format!("/v1/users/{user_id}"), secret_key, &user_body.to_string());
    mint_token(secret_key, user_id)
}

fn open_nzela_session(
    person: nzela::NzelaPerson,
    session: Option<serde_json::Value>,
) -> Result<ExchangeResponse, String> {
    let _ = wait_for_tided_ready(Duration::from_secs(5));
    let secret_key = resolve_local_secret_key()
        .ok_or_else(|| "Local tided project key could not be minted or located".to_string())?;
    let user_id = format!(
        "nzela_{}",
        person.sub.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-').collect::<String>()
    );
    let base = person
        .email
        .as_deref()
        .and_then(|e| e.split('@').next())
        .map(str::to_string)
        .or_else(|| person.name.clone())
        .unwrap_or_else(|| "developer".to_string());
    let handle: String = base
        .to_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '_' || *c == '-')
        .collect();
    let handle = if handle.is_empty() { "developer".to_string() } else { handle };
    let name = person.name.clone().unwrap_or_else(|| handle.clone());
    let token = mint_local_user(
        &secret_key,
        &user_id,
        &name,
        person.email.as_deref(),
        "nzela",
        &handle,
        person.picture.as_deref(),
    )?;
    if let Some(session) = session {
        http_json_local(
            "PUT",
            &format!("/v1/users/{user_id}/account-session"),
            &secret_key,
            &session.to_string(),
        )
        .map_err(|e| format!("Nzela Code could not keep your Nzela session: {e}"))?;
    }
    Ok(ExchangeResponse {
        token,
        user: AuthUser { id: user_id, handle, name, email: person.email, provider: "nzela".to_string() },
    })
}

#[tauri::command]
async fn desktop_nzela_sign_in() -> Result<ExchangeResponse, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let person = nzela::sign_in(Duration::from_secs(600))?;
        let session = person
            .refresh_token
            .as_ref()
            .map(|refresh| serde_json::json!({ "refresh_token": refresh }));
        open_nzela_session(person, session)
    })
    .await
    .map_err(|e| format!("sign-in task failed: {e}"))?
}

fn is_nzela_user(user_id: &str) -> bool {
    user_id.starts_with("nzela_")
        && user_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn mint_token(secret_key: &str, user_id: &str) -> Result<String, String> {
    let raw = http_json_local(
        "POST",
        &format!("/v1/users/{user_id}/token"),
        secret_key,
        r#"{"ttl":86400,"allow_workdir":true}"#,
    )?;
    let parsed: serde_json::Value =
        serde_json::from_str(&raw).map_err(|e| format!("Invalid token JSON: {e}"))?;
    parsed
        .get("token")
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .ok_or_else(|| "Missing token in tided response".to_string())
}

#[tauri::command]
async fn desktop_nzela_renew(user_id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !is_nzela_user(&user_id) {
            return Err("not a Nzela user".to_string());
        }
        let secret_key = resolve_local_secret_key()
            .ok_or_else(|| "Local tided project key could not be located".to_string())?;
        mint_token(&secret_key, &user_id)
    })
    .await
    .map_err(|e| format!("renewal task failed: {e}"))?
}

#[tauri::command]
async fn desktop_nzela_sign_out(user_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !is_nzela_user(&user_id) {
            return Err("not a Nzela user".to_string());
        }
        let secret_key = resolve_local_secret_key()
            .ok_or_else(|| "Local tided project key could not be located".to_string())?;
        http_json_local("POST", &format!("/v1/users/{user_id}/sign-out"), &secret_key, "{}").map(|_| ())
    })
    .await
    .map_err(|e| format!("sign-out task failed: {e}"))?
}

#[tauri::command]
async fn desktop_nzela_key_sign_in(api_key: String) -> Result<ExchangeResponse, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let key = api_key.trim();
        let person = nzela::key_owner(key)?;
        open_nzela_session(person, Some(serde_json::json!({ "api_key": key })))
    })
    .await
    .map_err(|e| format!("sign-in task failed: {e}"))?
}

#[tauri::command]
fn desktop_nzela_top_up() -> Result<(), String> {
    nzela::open_top_up()
}

#[tauri::command]
fn desktop_exchange_auth(input: ExchangeInput) -> Result<ExchangeResponse, String> {
    let _ = wait_for_tided_ready(Duration::from_secs(5));
    let secret_key = resolve_local_secret_key()
        .ok_or_else(|| "Local tided project key could not be minted or located".to_string())?;
    let clean_id: String = input
        .handle
        .trim()
        .trim_start_matches('@')
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || "._:@+-".contains(c) {
                c
            } else {
                '-'
            }
        })
        .take(64)
        .collect();
    let user_id = if clean_id.is_empty() {
        "developer".to_string()
    } else {
        clean_id
    };
    let name = if input.name.trim().is_empty() {
        user_id.clone()
    } else {
        input.name.trim().to_string()
    };

    let token = mint_local_user(&secret_key, &user_id, &name, input.email.as_deref(), &input.provider, &user_id, None)?;

    Ok(ExchangeResponse {
        token,
        user: AuthUser {
            id: user_id.clone(),
            handle: user_id,
            name,
            email: input.email,
            provider: input.provider,
        },
    })
}

#[tauri::command]
fn desktop_pty_open(
    app: AppHandle,
    registry: State<'_, Arc<PtyRegistry>>,
    cwd: Option<String>,
    cols: Option<u16>,
    rows: Option<u16>,
) -> Result<DesktopPtyCreated, String> {
    registry.open(app, cwd, cols.unwrap_or(100), rows.unwrap_or(24))
}

#[tauri::command]
fn desktop_pty_write(
    registry: State<'_, Arc<PtyRegistry>>,
    id: String,
    b64: String,
) -> Result<(), String> {
    registry.write_input(&id, &b64)
}

#[tauri::command]
fn desktop_pty_resize(
    registry: State<'_, Arc<PtyRegistry>>,
    id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    registry.resize(&id, cols, rows)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GhCliStatusResponse {
    available: bool,
    login: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GhCliTokenResponse {
    token: String,
    login: Option<String>,
}

fn read_local_gh_cli(args: &[&str]) -> Option<String> {
    let mut cmd = Command::new("gh");
    cmd.args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let val = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if val.is_empty() {
        None
    } else {
        Some(val)
    }
}

fn decode_eut_internal_user_id(token: &str) -> Option<String> {
    let trimmed = token.trim().trim_start_matches("Bearer ").trim();
    let rest = trimmed.strip_prefix("eut_")?;
    let (body_b64, _) = rest.split_once('.')?;
    let padded = match body_b64.len() % 4 {
        2 => format!("{body_b64}=="),
        3 => format!("{body_b64}="),
        0 => body_b64.to_string(),
        _ => return None,
    };
    let std_b64 = padded.replace('-', "+").replace('_', "/");
    use base64::Engine as _;
    let bytes = base64::engine::general_purpose::STANDARD.decode(std_b64).ok()?;
    let json: serde_json::Value = serde_json::from_slice(&bytes).ok()?;
    let u = json.get("u")?.as_str()?.trim();
    if u.is_empty() {
        None
    } else {
        Some(format!("eu_{u}"))
    }
}

fn http_local_with_user(method: &str, path: &str, user_id: &str, body: &str) -> Result<String, String> {
    let _ = wait_for_tided_ready(Duration::from_secs(5));
    let mut stream = TcpStream::connect(LOCAL_TIDED_ADDR)
        .map_err(|e| format!("Cannot connect to local tided daemon on {LOCAL_TIDED_ADDR}: {e}"))?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));

    let content_headers = if method == "GET" || method == "DELETE" {
        String::new()
    } else {
        format!("Content-Type: application/json\r\nContent-Length: {}\r\n", body.len())
    };
    let req_body = if method == "GET" || method == "DELETE" { "" } else { body };
    let req = format!(
        "{method} {path} HTTP/1.1\r\nHost: {LOCAL_TIDED_ADDR}\r\nAccept: application/json\r\nX-User-ID: {user_id}\r\n{content_headers}Connection: close\r\n\r\n{req_body}"
    );
    stream
        .write_all(req.as_bytes())
        .map_err(|e| format!("Failed sending MCP request to tided: {e}"))?;

    let mut raw = String::new();
    stream
        .read_to_string(&mut raw)
        .map_err(|e| format!("Failed reading MCP response from tided: {e}"))?;

    let (head, payload) = raw
        .split_once("\r\n\r\n")
        .ok_or_else(|| "Malformed HTTP response from tided".to_string())?;
    let status_line = head.lines().next().unwrap_or("");
    let ok = status_line.contains(" 200 ")
        || status_line.contains(" 201 ")
        || status_line.contains(" 204 ");
    if !ok {
        if status_line.contains(" 409 ") {
            return Err(format!("HTTP_409:{payload}"));
        }
        return Err(payload.to_string());
    }
    Ok(payload.to_string())
}

#[tauri::command]
fn desktop_github_cli_status() -> GhCliStatusResponse {
    let tok = read_local_gh_cli(&["auth", "token"]);
    let login = if tok.is_some() {
        read_local_gh_cli(&["api", "user", "-q", ".login"])
    } else {
        None
    };
    GhCliStatusResponse {
        available: tok.is_some(),
        login,
    }
}

#[tauri::command]
fn desktop_github_cli_token() -> Result<GhCliTokenResponse, String> {
    let token = read_local_gh_cli(&["auth", "token"])
        .ok_or_else(|| "GitHub CLI (gh) is not authenticated on this machine".to_string())?;
    let login = read_local_gh_cli(&["api", "user", "-q", ".login"]);
    Ok(GhCliTokenResponse { token, login })
}

fn extract_set_cookie_header(head: &str) -> Option<String> {
    for line in head.lines() {
        if let Some((name, val)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("set-cookie") {
                let trimmed = val.trim();
                if trimmed.starts_with("tide_mcp_oauth") {
                    return Some(trimmed.to_string());
                }
            }
        }
    }
    None
}

fn http_local_oauth_init(
    path: &str,
    bearer_or_empty: &str,
    user_id_or_empty: &str,
) -> Result<(Option<String>, serde_json::Value), String> {
    let _ = wait_for_tided_ready(Duration::from_secs(5));
    let mut stream = TcpStream::connect(LOCAL_TIDED_ADDR)
        .map_err(|e| format!("Cannot connect to local tided daemon on {LOCAL_TIDED_ADDR}: {e}"))?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(20)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));

    let auth_header = if !bearer_or_empty.is_empty() {
        format!("Authorization: Bearer {bearer_or_empty}\r\n")
    } else {
        format!("X-User-ID: {user_id_or_empty}\r\n")
    };
    let body = "{}";
    let req = format!(
        "POST {path} HTTP/1.1\r\nHost: {LOCAL_TIDED_ADDR}\r\nAccept: application/json\r\n{auth_header}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    stream
        .write_all(req.as_bytes())
        .map_err(|e| format!("Failed sending OAuth request to tided: {e}"))?;

    let mut raw = String::new();
    stream
        .read_to_string(&mut raw)
        .map_err(|e| format!("Failed reading OAuth response from tided: {e}"))?;

    let (head, payload) = raw
        .split_once("\r\n\r\n")
        .ok_or_else(|| "Malformed HTTP response from tided".to_string())?;
    let status_line = head.lines().next().unwrap_or("");
    let ok = status_line.contains(" 200 ") || status_line.contains(" 201 ");
    if !ok {
        return Err(payload.to_string());
    }
    let cookie = extract_set_cookie_header(head);
    let parsed: serde_json::Value =
        serde_json::from_str(payload).map_err(|e| format!("Invalid OAuth JSON from tided: {e}"))?;
    Ok((cookie, parsed))
}

fn resolve_verified_internal_user_id(token: &str) -> Result<String, String> {
    let clean = token.trim().trim_start_matches("Bearer ").trim();
    let me_raw = http_json_local("GET", "/v1/me", clean, "")?;
    if let Some(eu) = decode_eut_internal_user_id(clean) {
        return Ok(eu);
    }
    let parsed: serde_json::Value =
        serde_json::from_str(&me_raw).map_err(|e| format!("Invalid /v1/me JSON: {e}"))?;
    parsed
        .pointer("/account/id")
        .or_else(|| parsed.pointer("/user/id"))
        .and_then(|v| v.as_str())
        .map(str::to_string)
        .ok_or_else(|| "Unable to resolve internal user ID".to_string())
}

#[tauri::command]
async fn desktop_open_mcp_oauth(
    kind: String,
    agent_id: Option<String>,
    target_id: String,
    token: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_token = token.trim().trim_start_matches("Bearer ").trim().to_string();
        let safe_target: String = target_id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-' || *c == '.')
            .collect();
        if safe_target.is_empty() {
            return Err("Invalid connector identifier".to_string());
        }

        let (cookie, data) = if kind == "native" {
            let safe_agent: String = agent_id
                .unwrap_or_else(|| "tidecode".to_string())
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-' || *c == '.')
                .collect();
            let ag = if safe_agent.is_empty() { "tidecode" } else { &safe_agent };
            http_local_oauth_init(
                &format!("/v1/agents/{ag}/connectors/{safe_target}/connect"),
                &clean_token,
                "",
            )?
        } else {
            let user_id = resolve_verified_internal_user_id(&clean_token)?;
            http_local_oauth_init(
                &format!("/api/mcp/servers/{safe_target}/connect"),
                "",
                &user_id,
            )?
        };

        let auth_url = data
            .get("authorize_url")
            .or_else(|| data.get("auth_url"))
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .filter(|s| !s.is_empty())
            .unwrap_or_default();

        if auth_url.is_empty() {
            return Ok(String::new());
        }

        let Some(set_cookie) = cookie else {
            open::that_detached(&auth_url)
                .map_err(|e| format!("Cannot open system browser: {e}"))?;
            return Ok(auth_url);
        };

        let listener = std::net::TcpListener::bind("127.0.0.1:0")
            .map_err(|e| format!("Cannot bind local OAuth launch port: {e}"))?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        let mut nonce_bytes = [0u8; 16];
        getrandom::fill(&mut nonce_bytes).map_err(|e| e.to_string())?;
        let nonce: String = nonce_bytes.iter().map(|b| format!("{b:02x}")).collect();
        let expected_prefix = format!("GET /oauth-start/{nonce} ");
        let launch_url = format!("http://127.0.0.1:{port}/oauth-start/{nonce}");
        let redirect_target = auth_url.clone();

        let _ = listener.set_nonblocking(true);
        thread::spawn(move || {
            let deadline = std::time::Instant::now() + Duration::from_secs(45);
            while std::time::Instant::now() < deadline {
                match listener.accept() {
                    Ok((mut stream, _)) => {
                        let _ = stream.set_nonblocking(false);
                        let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
                        let mut buf = [0u8; 1024];
                        let n = stream.read(&mut buf).unwrap_or(0);
                        let req_head = String::from_utf8_lossy(&buf[..n]);
                        if req_head.starts_with(&expected_prefix) {
                            let resp = format!(
                                "HTTP/1.1 302 Found\r\nLocation: {redirect_target}\r\nSet-Cookie: {set_cookie}\r\nCache-Control: no-store\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                            );
                            let _ = stream.write_all(resp.as_bytes());
                            let _ = stream.flush();
                            break;
                        } else {
                            let _ = stream.write_all(
                                b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                            );
                        }
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(40));
                    }
                    Err(_) => break,
                }
            }
        });

        open::that_detached(&launch_url)
            .map_err(|e| format!("Cannot open system browser: {e}"))?;
        Ok(auth_url)
    })
    .await
    .map_err(|e| format!("OAuth launch task failed: {e}"))?
}

#[tauri::command]
async fn desktop_mcp_request(
    method: String,
    subpath: String,
    token: String,
    body: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let user_id = resolve_verified_internal_user_id(&token)?;

        let target_path = if method == "GET" && subpath.starts_with("/catalog/") {
            let app_id: String = subpath
                .trim_start_matches("/catalog/")
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
                .collect();
            let safe_app = if app_id.is_empty() { "tidecode" } else { &app_id };
            format!("/api/apps/{safe_app}/tools/catalog")
        } else if subpath == "/probe" || subpath == "/servers" || subpath.starts_with("/servers/") {
            format!("/api/mcp{subpath}")
        } else {
            return Err("Unknown MCP desktop route".to_string());
        };

        http_local_with_user(&method, &target_path, &user_id, body.as_deref().unwrap_or("{}"))
    })
    .await
    .map_err(|e| format!("MCP desktop task failed: {e}"))?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopUpdateInfo {
    available: bool,
    current_version: String,
    version: Option<String>,
    body: Option<String>,
}

#[tauri::command]
async fn desktop_check_update(app: AppHandle) -> Result<DesktopUpdateInfo, String> {
    let current_version = app.package_info().version.to_string();
    let updater = app.updater().map_err(|e| e.to_string())?;
    match updater.check().await.map_err(|e| e.to_string())? {
        Some(update) => Ok(DesktopUpdateInfo {
            available: true,
            current_version,
            version: Some(update.version),
            body: update.body,
        }),
        None => Ok(DesktopUpdateInfo {
            available: false,
            current_version,
            version: None,
            body: None,
        }),
    }
}

#[tauri::command]
async fn desktop_install_update(app: AppHandle) -> Result<bool, String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
        return Ok(false);
    };
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    app.restart();
    #[allow(unreachable_code)]
    Ok(true)
}

#[tauri::command]
fn desktop_open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("Only http:// and https:// URLs can be opened externally".to_string());
    }
    let normalized = trimmed
        .replace("://0.0.0.0:", "://localhost:")
        .replace("://[::]:", "://localhost:");
    open::that_detached(&normalized).map_err(|e| format!("Cannot open system browser: {e}"))
}

#[tauri::command]
fn desktop_pty_close(registry: State<'_, Arc<PtyRegistry>>, id: String) {
    registry.close(&id);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let supervisor = DaemonSupervisor::new();
    let pty_registry = PtyRegistry::new();

    let sup_for_setup = Arc::clone(&supervisor);
    let sup_for_exit = Arc::clone(&supervisor);
    let pty_for_exit = Arc::clone(&pty_registry);

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(supervisor)
        .manage(pty_registry)
        .setup(move |_app| {
            sup_for_setup.start_background();
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            host_cwd,
            desktop_daemon_status,
            desktop_auth_providers,
            desktop_exchange_auth,
            desktop_nzela_sign_in,
            desktop_nzela_key_sign_in,
            desktop_nzela_sign_out,
            desktop_nzela_renew,
            desktop_nzela_top_up,
            desktop_github_cli_status,
            desktop_github_cli_token,
            desktop_open_mcp_oauth,
            desktop_mcp_request,
            desktop_check_update,
            desktop_install_update,
            desktop_open_external_url,
            desktop_pty_open,
            desktop_pty_write,
            desktop_pty_resize,
            desktop_pty_close
        ])
        .build(tauri::generate_context!())
        .expect("error while building Nzela Code desktop application");

    app.run(move |app_handle, event| {
        if matches!(event, RunEvent::Exit) {
            pty_for_exit.close_all();
            sup_for_exit.shutdown();
            let _ = app_handle.try_state::<Arc<DaemonSupervisor>>();
        }
    });
}
