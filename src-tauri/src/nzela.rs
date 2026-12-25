use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use sha2::{Digest, Sha256};
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::time::{Duration, Instant};

pub struct NzelaPerson {
    pub sub: String,
    pub name: Option<String>,
    pub email: Option<String>,
    pub picture: Option<String>,
    pub refresh_token: Option<String>,
}

pub fn bills_account() -> bool {
    std::env::var("NZELA_BILLING").map(|v| v.trim() != "key").unwrap_or(true)
}

pub fn gateway_url() -> String {
    std::env::var("NZELA_GATEWAY_URL")
        .ok()
        .map(|v| v.trim().trim_end_matches('/').to_string())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| "https://api.nzela.dev".to_string())
}

pub fn open_top_up() -> Result<(), String> {
    let console = std::env::var("NZELA_CONSOLE_URL")
        .ok()
        .map(|v| v.trim().trim_end_matches('/').to_string())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| "https://nzela.dev".to_string());
    open::that_detached(format!("{console}/credits")).map_err(|e| format!("cannot open the browser: {e}"))
}

pub fn key_owner(api_key: &str) -> Result<NzelaPerson, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(20)))
        .build()
        .into();
    let mut res = agent
        .get(format!("{}/v1/auth/key", gateway_url()))
        .header("Authorization", &format!("Bearer {api_key}"))
        .call()
        .map_err(|e| match e {
            ureq::Error::StatusCode(401 | 403) => "nzela_key_refused".to_string(),
            _ => "nzela_unreachable".to_string(),
        })?;
    let answer: serde_json::Value = res
        .body_mut()
        .read_json()
        .map_err(|_| "nzela_unreachable".to_string())?;
    let text = |k: &str| answer["data"][k].as_str().map(str::to_string).filter(|s| !s.is_empty());
    Ok(NzelaPerson {
        sub: text("user_id").ok_or_else(|| "nzela_unreachable".to_string())?,
        name: None,
        email: text("email"),
        picture: None,
        refresh_token: None,
    })
}

pub fn model() -> String {
    std::env::var("NZELA_MODEL")
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| "deepseek/deepseek-v4.1-flash".to_string())
}

pub fn issuer() -> String {
    std::env::var("NZELA_ISSUER_URL")
        .ok()
        .map(|v| v.trim().trim_end_matches('/').to_string())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| "https://id.nzela.dev".to_string())
}

pub fn client_id() -> String {
    std::env::var("NZELA_DESKTOP_CLIENT_ID")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "tidecode-desktop".to_string())
}

fn random_token(bytes: usize) -> Result<String, String> {
    let mut buf = vec![0u8; bytes];
    getrandom::fill(&mut buf).map_err(|e| format!("random generator unavailable: {e}"))?;
    Ok(URL_SAFE_NO_PAD.encode(buf))
}

fn query_param(query: &str, key: &str) -> Option<String> {
    query.split('&').find_map(|pair| {
        let (k, v) = pair.split_once('=')?;
        if k != key {
            return None;
        }
        let bytes = v.replace('+', " ").into_bytes();
        let mut out = Vec::with_capacity(bytes.len());
        let mut i = 0;
        while i < bytes.len() {
            if bytes[i] == b'%' && i + 2 < bytes.len() {
                if let Ok(b) = u8::from_str_radix(std::str::from_utf8(&bytes[i + 1..i + 3]).ok()?, 16) {
                    out.push(b);
                    i += 3;
                    continue;
                }
            }
            out.push(bytes[i]);
            i += 1;
        }
        String::from_utf8(out).ok()
    })
}

fn encode(value: &str) -> String {
    value
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

const PAGE: &str = "<!doctype html><meta charset=utf-8><title>Nzela Code</title><body style=\"font-family:system-ui;background:#0b0b0c;color:#eee;display:grid;place-items:center;height:100vh;margin:0\"><div style=\"text-align:center\"><h2>{TITLE}</h2><p style=\"color:#999\">{TEXT}</p></div>";

fn answer(stream: &mut std::net::TcpStream, ok: bool) {
    let body = if ok {
        PAGE.replace("{TITLE}", "Connected to Nzela Code").replace("{TEXT}", "You can close this tab and go back to the app.")
    } else {
        PAGE.replace("{TITLE}", "Sign-in failed").replace("{TEXT}", "Go back to Nzela Code and try again.")
    };
    let _ = write!(
        stream,
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    );
}

pub fn sign_in(timeout: Duration) -> Result<NzelaPerson, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| format!("cannot open a local port: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");
    let state = random_token(16)?;
    let verifier = random_token(32)?;
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let iss = issuer();
    let cid = client_id();
    let url = format!(
        "{iss}/oauth/authorize?client_id={}&redirect_uri={}&response_type=code&scope={}&state={}&code_challenge={}&code_challenge_method=S256",
        encode(&cid),
        encode(&redirect_uri),
        encode("openid profile email"),
        encode(&state),
        encode(&challenge)
    );
    open::that_detached(&url).map_err(|e| format!("cannot open the browser: {e}"))?;

    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let deadline = Instant::now() + timeout;
    let code = loop {
        if Instant::now() > deadline {
            return Err("Sign-in timed out: the browser did not come back to Nzela Code.".to_string());
        }
        let mut stream = match listener.accept() {
            Ok((s, _)) => s,
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(150));
                continue;
            }
            Err(e) => return Err(e.to_string()),
        };
        let _ = stream.set_nonblocking(false);
        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
        let mut line = String::new();
        if BufReader::new(&stream).read_line(&mut line).is_err() {
            continue;
        }
        let target = line.split_whitespace().nth(1).unwrap_or("");
        let Some(query) = target.strip_prefix("/callback?") else {
            let _ = write!(stream, "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            continue;
        };
        if query_param(query, "state").as_deref() != Some(state.as_str()) {
            answer(&mut stream, false);
            return Err("Sign-in failed: the answer did not match this request.".to_string());
        }
        match query_param(query, "code") {
            Some(c) if !c.is_empty() => {
                answer(&mut stream, true);
                break c;
            }
            _ => {
                answer(&mut stream, false);
                let reason = query_param(query, "error_description")
                    .or_else(|| query_param(query, "error"))
                    .unwrap_or_else(|| "no code returned".to_string());
                return Err(format!("Sign-in failed: {reason}"));
            }
        }
    };

    let agent = ureq::Agent::new_with_defaults();
    let mut token_res = agent
        .post(format!("{iss}/oauth/token"))
        .send_form([
            ("grant_type", "authorization_code"),
            ("code", code.as_str()),
            ("code_verifier", verifier.as_str()),
            ("client_id", cid.as_str()),
            ("redirect_uri", redirect_uri.as_str()),
        ])
        .map_err(|e| format!("Nzela ID refused the sign-in: {e}"))?;
    let tokens: serde_json::Value = token_res
        .body_mut()
        .read_json()
        .map_err(|e| format!("invalid answer from Nzela ID: {e}"))?;
    let access = tokens
        .get("access_token")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Nzela ID gave no access token".to_string())?;

    let mut info_res = agent
        .get(format!("{iss}/oauth/userinfo"))
        .header("Authorization", &format!("Bearer {access}"))
        .call()
        .map_err(|e| format!("cannot read the Nzela account: {e}"))?;
    let info: serde_json::Value = info_res
        .body_mut()
        .read_json()
        .map_err(|e| format!("invalid account from Nzela ID: {e}"))?;
    let text = |k: &str| info.get(k).and_then(|v| v.as_str()).map(str::to_string).filter(|s| !s.is_empty());
    let sub = text("sub").ok_or_else(|| "Nzela ID gave no account id".to_string())?;
    let verified = info.get("email_verified").and_then(|v| v.as_bool()).unwrap_or(true);
    Ok(NzelaPerson {
        sub,
        name: text("name"),
        email: if verified { text("email") } else { None },
        picture: text("picture"),
        refresh_token: tokens
            .get("refresh_token")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .filter(|s| !s.is_empty()),
    })
}
