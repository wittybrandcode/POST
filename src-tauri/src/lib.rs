use futures_util::StreamExt;
use reqwest::redirect::Policy;
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::net::TcpListener;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

const GITHUB_REPO_OWNER: &str = "wittybrandcode";
const GITHUB_REPO_NAME: &str = "POST";
const MIN_INSTALLER_BYTES: u64 = 100 * 1024;
const ALLOWED_GITHUB_HOSTS: &[&str] = &[
    "api.github.com",
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "github-releases.githubusercontent.com",
];

#[derive(Default)]
struct SidecarState {
    child: Mutex<Option<CommandChild>>,
    base_url: Mutex<String>,
    last_error: Mutex<Option<String>>,
}

#[derive(Default)]
struct StagedUpdateState(Mutex<Option<PathBuf>>);

#[derive(Clone, Default)]
struct UpdateCancelState(Arc<AtomicBool>);

fn strip_windows_verbatim_prefix(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{rest}");
    }
    if let Some(rest) = trimmed.strip_prefix(r"\\?\unc\") {
        return format!(r"\\{rest}");
    }
    if let Some(rest) = trimmed.strip_prefix(r"\\?\") {
        return rest.to_string();
    }
    trimmed.to_string()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FileStatDto {
    size: u64,
    modified_at: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfoDto {
    version: String,
    current_version: String,
    date: Option<String>,
    body: Option<String>,
    channel: String,
    verification_level: String,
    is_prerelease: bool,
    release_url: Option<String>,
    download_url: Option<String>,
    asset_name: Option<String>,
    asset_size_bytes: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateCheckDto {
    status: String,
    current_version: String,
    can_auto_install: bool,
    update: Option<UpdateInfoDto>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressDto {
    phase: String,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
}

#[derive(Clone, Debug, Deserialize)]
struct GithubAsset {
    name: String,
    size: Option<u64>,
    browser_download_url: String,
    digest: Option<String>,
}

#[derive(Clone, Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    body: Option<String>,
    published_at: Option<String>,
    html_url: Option<String>,
    draft: Option<bool>,
    #[allow(dead_code)]
    prerelease: Option<bool>,
    assets: Option<Vec<GithubAsset>>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct ParsedSemver {
    major: u64,
    minor: u64,
    patch: u64,
    prerelease: Vec<String>,
}

fn parse_semver(raw: &str) -> Option<ParsedSemver> {
    let clean = raw
        .trim()
        .strip_prefix('v')
        .or_else(|| raw.trim().strip_prefix('V'))
        .unwrap_or(raw.trim());
    let without_build = clean.split('+').next().unwrap_or(clean);
    let (core, pre_opt) = match without_build.split_once('-') {
        Some((c, p)) => (c, Some(p)),
        None => (without_build, None),
    };
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next()?.parse::<u64>().ok()?;
    let patch = parts.next()?.parse::<u64>().ok()?;
    if parts.next().is_some() {
        return None;
    }
    let prerelease = pre_opt
        .map(|p| {
            p.split('.')
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string())
                .collect()
        })
        .unwrap_or_default();
    Some(ParsedSemver {
        major,
        minor,
        patch,
        prerelease,
    })
}

fn compare_semver(a: &str, b: &str) -> i8 {
    let (Some(pa), Some(pb)) = (parse_semver(a), parse_semver(b)) else {
        return 0;
    };
    if pa.major != pb.major {
        return if pa.major > pb.major { 1 } else { -1 };
    }
    if pa.minor != pb.minor {
        return if pa.minor > pb.minor { 1 } else { -1 };
    }
    if pa.patch != pb.patch {
        return if pa.patch > pb.patch { 1 } else { -1 };
    }
    match (pa.prerelease.is_empty(), pb.prerelease.is_empty()) {
        (true, true) => 0,
        (true, false) => 1,
        (false, true) => -1,
        (false, false) => {
            let max_len = pa.prerelease.len().max(pb.prerelease.len());
            for i in 0..max_len {
                let Some(ai) = pa.prerelease.get(i) else {
                    return -1;
                };
                let Some(bi) = pb.prerelease.get(i) else {
                    return 1;
                };
                if ai == bi {
                    continue;
                }
                let a_num = ai.parse::<u64>().ok();
                let b_num = bi.parse::<u64>().ok();
                return match (a_num, b_num) {
                    (Some(an), Some(bn)) => {
                        if an > bn {
                            1
                        } else {
                            -1
                        }
                    }
                    (Some(_), None) => -1,
                    (None, Some(_)) => 1,
                    (None, None) => {
                        if ai > bi {
                            1
                        } else {
                            -1
                        }
                    }
                };
            }
            0
        }
    }
}

fn normalize_channel(channel: Option<String>) -> &'static str {
    match channel
        .as_deref()
        .map(|s| s.trim().to_ascii_lowercase())
        .as_deref()
    {
        Some("beta") => "beta",
        _ => "stable",
    }
}

fn is_allowed_github_url(raw: &str) -> bool {
    let Ok(parsed) = Url::parse(raw.trim()) else {
        return false;
    };
    if parsed.scheme() != "https" {
        return false;
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return false;
    }
    if parsed.port().map_or(false, |p| p != 443) {
        return false;
    }
    let Some(host) = parsed.host_str() else {
        return false;
    };
    let lower = host.to_ascii_lowercase();
    ALLOWED_GITHUB_HOSTS.iter().any(|allowed| *allowed == lower)
}

fn sanitize_version_for_filename(raw: &str) -> String {
    let trimmed_raw = raw.trim();
    let clean = trimmed_raw
        .strip_prefix('v')
        .or_else(|| trimmed_raw.strip_prefix('V'))
        .unwrap_or(trimmed_raw);
    let mut out = String::with_capacity(clean.len());
    for ch in clean.chars() {
        if ch.is_ascii_alphanumeric() || ch == '.' || ch == '-' || ch == '_' {
            out.push(ch);
        }
    }
    let mut collapsed = out;
    while collapsed.contains("..") {
        collapsed = collapsed.replace("..", "");
    }
    let trimmed = collapsed.trim_matches(|c| c == '.' || c == '-' || c == '_');
    if trimmed.is_empty() {
        "latest".to_string()
    } else {
        trimmed.chars().take(64).collect()
    }
}

fn parse_sha256_digest(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    let candidate = trimmed
        .strip_prefix("sha256:")
        .or_else(|| trimmed.strip_prefix("SHA256:"))
        .unwrap_or(trimmed)
        .trim();
    if candidate.len() != 64 || !candidate.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    Some(candidate.to_ascii_lowercase())
}

fn parse_sha256sums(content: &str, installer_name: &str) -> Option<String> {
    let target_lower = installer_name.trim().to_ascii_lowercase();
    let mut single_line_fallback: Option<String> = None;
    let mut non_empty_lines = 0usize;

    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        non_empty_lines += 1;
        let parts: Vec<&str> = line.split_whitespace().collect();
        if let Some(first) = parts.first() {
            if let Some(hash) = parse_sha256_digest(first) {
                if parts.len() == 1 {
                    single_line_fallback = Some(hash);
                } else {
                    let filename = parts[1..].join(" ");
                    let clean_name = filename.trim_start_matches('*').trim().to_ascii_lowercase();
                    let base_name = Path::new(&clean_name)
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or(&clean_name);
                    if base_name == target_lower || clean_name == target_lower {
                        return Some(hash);
                    }
                }
            }
        }
    }

    if non_empty_lines == 1 {
        single_line_fallback
    } else {
        None
    }
}

#[cfg(test)]
fn validate_pe_header(bytes: &[u8]) -> bool {
    if bytes.len() < 64 {
        return false;
    }
    if bytes[0] != b'M' || bytes[1] != b'Z' {
        return false;
    }
    let e_lfanew = u32::from_le_bytes([bytes[60], bytes[61], bytes[62], bytes[63]]) as usize;
    let Some(end) = e_lfanew.checked_add(4) else {
        return false;
    };
    if end > bytes.len() {
        return false;
    }
    &bytes[e_lfanew..end] == b"PE\0\0"
}

fn validate_pe_file(path: &Path) -> Result<(), String> {
    let mut file =
        File::open(path).map_err(|e| format!("تعذر قراءة ملف التثبيت للتحقق منه: {e}"))?;
    let mut dos_header = [0u8; 64];
    file.read_exact(&mut dos_header)
        .map_err(|_| "ملف التثبيت تالف أو غير مكتمل.".to_string())?;
    if dos_header[0] != b'M' || dos_header[1] != b'Z' {
        return Err("تم رفض ملف التحديث لأنه ليس ملف تثبيت Windows صالحاً (PE/MZ).".to_string());
    }
    let e_lfanew = u32::from_le_bytes([
        dos_header[60],
        dos_header[61],
        dos_header[62],
        dos_header[63],
    ]) as u64;
    let file_len = file
        .metadata()
        .map_err(|e| format!("تعذر قراءة حجم ملف التثبيت: {e}"))?
        .len();
    let Some(end) = e_lfanew.checked_add(4) else {
        return Err("ترويسة ملف التثبيت غير صالحة (overflow).".to_string());
    };
    if end > file_len {
        return Err("تم رفض ملف التحديث لأن ترويسة PE خارج حدود الملف.".to_string());
    }
    file.seek(SeekFrom::Start(e_lfanew))
        .map_err(|_| "تعذر فحص ترويسة PE داخل ملف التثبيت.".to_string())?;
    let mut pe_sig = [0u8; 4];
    file.read_exact(&mut pe_sig)
        .map_err(|_| "تعذر قراءة توقيع PE داخل ملف التثبيت.".to_string())?;
    if &pe_sig != b"PE\0\0" {
        return Err("تم رفض ملف التحديث لأن توقيع PE غير مطابق.".to_string());
    }
    Ok(())
}

fn select_installer_asset<'a>(assets: &'a [GithubAsset]) -> Option<&'a GithubAsset> {
    let candidates: Vec<&'a GithubAsset> = assets
        .iter()
        .filter(|a| {
            let lower = a.name.to_ascii_lowercase();
            lower.ends_with(".exe") && is_allowed_github_url(&a.browser_download_url)
        })
        .collect();

    if let Some(best) = candidates.iter().find(|a| {
        let lower = a.name.to_ascii_lowercase();
        lower.contains("setup") && lower.contains("x64")
    }) {
        return Some(*best);
    }
    if let Some(setup) = candidates
        .iter()
        .find(|a| a.name.to_ascii_lowercase().contains("setup"))
    {
        return Some(*setup);
    }
    candidates.first().copied()
}

fn select_checksum_asset<'a>(
    assets: &'a [GithubAsset],
    installer_name: &str,
) -> Option<&'a GithubAsset> {
    let exact_name = format!("{}.sha256", installer_name.to_ascii_lowercase());
    let valid: Vec<&'a GithubAsset> = assets
        .iter()
        .filter(|a| is_allowed_github_url(&a.browser_download_url))
        .collect();

    if let Some(exact) = valid
        .iter()
        .find(|a| a.name.to_ascii_lowercase() == exact_name)
    {
        return Some(*exact);
    }
    if let Some(sums) = valid.iter().find(|a| {
        let lower = a.name.to_ascii_lowercase();
        lower == "sha256sums.txt" || lower == "checksums.txt" || lower == "sha256sums"
    }) {
        return Some(*sums);
    }
    valid
        .iter()
        .find(|a| a.name.to_ascii_lowercase().ends_with(".sha256"))
        .copied()
}

fn resolve_verification_level(
    assets: &[GithubAsset],
    installer: Option<&GithubAsset>,
) -> &'static str {
    let valid: Vec<&GithubAsset> = assets
        .iter()
        .filter(|a| is_allowed_github_url(&a.browser_download_url))
        .collect();
    let installer_name = installer
        .map(|a| a.name.to_ascii_lowercase())
        .unwrap_or_default();

    let has_sig = valid.iter().any(|a| {
        let lower = a.name.to_ascii_lowercase();
        lower == "latest.json"
            || (!installer_name.is_empty() && lower == format!("{installer_name}.sig"))
            || lower.ends_with(".sig")
    });

    let has_digest = installer
        .and_then(|a| a.digest.as_deref())
        .and_then(parse_sha256_digest)
        .is_some();

    let has_checksum_file = installer
        .map(|a| select_checksum_asset(assets, &a.name).is_some())
        .unwrap_or(false);

    let has_hash = has_digest || has_checksum_file;
    if has_sig && has_hash {
        "signed_and_hashed"
    } else if has_hash {
        "hashed_only"
    } else {
        "unverified"
    }
}

fn build_github_client(user_agent: &str) -> Result<Client, String> {
    let redirect_policy = Policy::custom(|attempt| {
        if attempt.previous().len() >= 8 {
            return attempt.error("تم تجاوز الحد الأقصى لإعادة التوجيه أثناء التحديث.");
        }
        if !is_allowed_github_url(attempt.url().as_str()) {
            return attempt.error("تم حظر إعادة التوجيه إلى نطاق غير موثوق.");
        }
        attempt.follow()
    });

    Client::builder()
        .user_agent(user_agent)
        .redirect(redirect_policy)
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(30))
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|e| format!("تعذر تهيئة عميل التحديث الآمن: {e}"))
}

async fn fetch_target_release(
    client: &Client,
    channel: &str,
) -> Result<Option<GithubRelease>, String> {
    let latest_url = format!(
        "https://api.github.com/repos/{GITHUB_REPO_OWNER}/{GITHUB_REPO_NAME}/releases/latest"
    );
    let list_url = format!(
        "https://api.github.com/repos/{GITHUB_REPO_OWNER}/{GITHUB_REPO_NAME}/releases?per_page=15"
    );

    if channel == "stable" {
        let resp = client
            .get(&latest_url)
            .header("Accept", "application/vnd.github+json")
            .send()
            .await
            .map_err(|e| format!("error sending request: {e}"))?;

        if resp.status().as_u16() == 404 {
            return Err(
                "تعذر الوصول إلى الإصدارات على GitHub (404): قد يكون المستودع خاصاً (Private) أو لا يوجد إصدار منشور للعامة بعد.".to_string(),
            );
        }
        if !resp.status().is_success() {
            return Err(format!("GitHub Releases API ({})", resp.status().as_u16()));
        }
        let release = resp
            .json::<GithubRelease>()
            .await
            .map_err(|e| format!("تعذر قراءة استجابة الإصدار: {e}"))?;
        if release.draft.unwrap_or(false) {
            return Ok(None);
        }
        return Ok(Some(release));
    }

    let resp = client
        .get(&list_url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("error sending request: {e}"))?;

    if resp.status().as_u16() == 404 {
        return Err(
            "تعذر الوصول إلى الإصدارات على GitHub (404): قد يكون المستودع خاصاً (Private) أو لا يوجد إصدار منشور للعامة بعد.".to_string(),
        );
    }
    if !resp.status().is_success() {
        return Err(format!("GitHub Releases API ({})", resp.status().as_u16()));
    }
    let releases = resp
        .json::<Vec<GithubRelease>>()
        .await
        .map_err(|e| format!("تعذر قراءة قائمة الإصدارات: {e}"))?;

    let mut best: Option<GithubRelease> = None;
    for rel in releases {
        if rel.draft.unwrap_or(false) {
            continue;
        }
        let replace = match &best {
            None => true,
            Some(current) => compare_semver(&rel.tag_name, &current.tag_name) > 0,
        };
        if replace {
            best = Some(rel);
        }
    }
    Ok(best)
}

async fn resolve_expected_sha256(
    client: &Client,
    installer: &GithubAsset,
    assets: &[GithubAsset],
) -> Result<Option<String>, String> {
    if let Some(digest) = installer.digest.as_deref() {
        if let Some(parsed) = parse_sha256_digest(digest) {
            return Ok(Some(parsed));
        }
    }

    let Some(checksum_asset) = select_checksum_asset(assets, &installer.name) else {
        return Ok(None);
    };

    if !is_allowed_github_url(&checksum_asset.browser_download_url) {
        return Err("تم رفض رابط ملف التحقق SHA-256 لأنه خارج النطاق المسموح به.".to_string());
    }

    let resp = client
        .get(&checksum_asset.browser_download_url)
        .send()
        .await
        .map_err(|e| format!("error sending request for checksum: {e}"))?;
    if !resp.status().is_success() {
        return Ok(None);
    }
    let text = resp
        .text()
        .await
        .map_err(|e| format!("تعذر قراءة ملف SHA-256: {e}"))?;
    Ok(parse_sha256sums(&text, &installer.name))
}

fn clear_staged_file(staged: &StagedUpdateState) {
    if let Ok(mut guard) = staged.0.lock() {
        if let Some(path) = guard.take() {
            let _ = fs::remove_file(path);
        }
    }
}

fn update_temp_dir() -> PathBuf {
    std::env::temp_dir().join("POST-Update")
}

fn pick_ephemeral_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| format!("Failed to reserve loopback port: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Failed to read reserved port: {e}"))?
        .port();
    drop(listener);
    Ok(port)
}

fn ensure_safe_workspace_path(raw: &str, allow_dir: bool) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("المسار فارغ.".to_string());
    }
    let path = PathBuf::from(trimmed);
    if !path.is_absolute() {
        return Err("يجب استخدام مسار مطلق صالح.".to_string());
    }
    if path.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("تم رفض المسار لأنه يحتوي على تنقّل غير آمن (..).".to_string());
    }
    if !allow_dir {
        let lower = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_lowercase();
        let allowed = lower.ends_with(".post.json")
            || lower.ends_with(".post.json.tmp")
            || lower.ends_with(".json")
            || lower.ends_with(".json.tmp");
        if !allowed {
            return Err("يُسمح فقط بملفات الأرشيف بصيغة .post.json أو .json.".to_string());
        }
    }
    Ok(path)
}

fn stop_sidecar(app: &AppHandle) {
    if let Some(state) = app.try_state::<SidecarState>() {
        if let Ok(mut guard) = state.child.lock() {
            if let Some(child) = guard.take() {
                let _ = child.kill();
            }
        }
    }
}

fn spawn_sidecar(app: &AppHandle) -> Result<String, String> {
    let port = pick_ephemeral_port()?;
    let base_url = format!("http://127.0.0.1:{port}");
    let raw_resource_dir = app
        .path()
        .resource_dir()
        .map_err(|e| format!("Failed to resolve resource_dir: {e}"))?;
    let resource_dir = strip_windows_verbatim_prefix(&raw_resource_dir.to_string_lossy());

    let sidecar_cmd = app
        .shell()
        .sidecar("post-server")
        .map_err(|e| format!("Failed to locate post-server sidecar: {e}"))?
        .env("NODE_ENV", "production")
        .env("HOST", "127.0.0.1")
        .env("PORT", port.to_string())
        .env("POST_DESKTOP_MODE", "true")
        .env("POST_RESOURCES_DIR", resource_dir)
        .env("ALLOW_LOCAL_LLM", "true");

    let (mut rx, child) = sidecar_cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn post-server sidecar: {e}"))?;

    if let Some(state) = app.try_state::<SidecarState>() {
        if let Ok(mut child_guard) = state.child.lock() {
            *child_guard = Some(child);
        }
        if let Ok(mut url_guard) = state.base_url.lock() {
            *url_guard = base_url.clone();
        }
        if let Ok(mut err_guard) = state.last_error.lock() {
            *err_guard = None;
        }
    }

    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(line_bytes) => {
                    let line = String::from_utf8_lossy(&line_bytes);
                    if let Some(idx) = line.find("POST_SIDECAR_READY:") {
                        let payload = &line[idx + "POST_SIDECAR_READY:".len()..];
                        if let Ok(json) = serde_json::from_str::<serde_json::Value>(payload.trim())
                        {
                            if let (Some(h), Some(p)) = (
                                json.get("host").and_then(|v| v.as_str()),
                                json.get("port").and_then(|v| v.as_u64()),
                            ) {
                                let resolved = format!("http://{h}:{p}");
                                if let Some(state) = app_handle.try_state::<SidecarState>() {
                                    if let Ok(mut url_guard) = state.base_url.lock() {
                                        *url_guard = resolved;
                                    }
                                }
                            }
                        }
                    }
                }
                CommandEvent::Stderr(line_bytes) => {
                    let line = String::from_utf8_lossy(&line_bytes).trim().to_string();
                    if !line.is_empty() {
                        if let Some(state) = app_handle.try_state::<SidecarState>() {
                            if let Ok(mut err_guard) = state.last_error.lock() {
                                let snippet: String = line.chars().take(240).collect();
                                *err_guard = Some(snippet);
                            }
                        }
                    }
                }
                CommandEvent::Error(msg) => {
                    if let Some(state) = app_handle.try_state::<SidecarState>() {
                        if let Ok(mut err_guard) = state.last_error.lock() {
                            let snippet: String = msg.chars().take(240).collect();
                            *err_guard = Some(snippet);
                        }
                    }
                }
                _ => {}
            }
        }
    });

    Ok(base_url)
}

#[tauri::command]
fn get_sidecar_base_url(state: tauri::State<'_, SidecarState>) -> String {
    state
        .base_url
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

#[tauri::command]
fn get_sidecar_last_error(state: tauri::State<'_, SidecarState>) -> Option<String> {
    state.last_error.lock().ok().and_then(|g| g.clone())
}

#[tauri::command]
async fn post_pick_save_path(
    app: AppHandle,
    suggested_name: String,
) -> Result<Option<String>, String> {
    let clean_name = Path::new(&suggested_name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("post-archive.post.json")
        .to_string();

    let picked = app
        .dialog()
        .file()
        .set_file_name(clean_name)
        .add_filter("POST Archive", &["post.json", "json"])
        .blocking_save_file();

    Ok(picked.map(|fp| fp.to_string()))
}

#[tauri::command]
async fn post_pick_open_path(app: AppHandle) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .add_filter("POST Archive", &["post.json", "json"])
        .blocking_pick_file();

    Ok(picked.map(|fp| fp.to_string()))
}

#[tauri::command]
fn post_fs_exists(path: String) -> Result<bool, String> {
    let safe = ensure_safe_workspace_path(&path, true)?;
    Ok(safe.exists())
}

#[tauri::command]
fn post_fs_stat(path: String) -> Result<FileStatDto, String> {
    let safe = ensure_safe_workspace_path(&path, true)?;
    let meta = fs::metadata(&safe).map_err(|e| format!("تعذر قراءة بيانات الملف: {e}"))?;
    let modified_at = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    Ok(FileStatDto {
        size: meta.len(),
        modified_at,
    })
}

#[tauri::command]
fn post_fs_read_text(path: String) -> Result<String, String> {
    let safe = ensure_safe_workspace_path(&path, false)?;
    fs::read_to_string(&safe).map_err(|e| format!("تعذر قراءة الملف: {e}"))
}

#[tauri::command]
fn post_fs_write_text(path: String, content: String) -> Result<(), String> {
    let safe = ensure_safe_workspace_path(&path, false)?;
    if let Some(parent) = safe.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("تعذر إنشاء المجلد: {e}"))?;
    }
    fs::write(&safe, content.as_bytes()).map_err(|e| format!("تعذر كتابة الملف: {e}"))
}

#[tauri::command]
fn post_fs_rename(from_path: String, to_path: String) -> Result<(), String> {
    let src = ensure_safe_workspace_path(&from_path, false)?;
    let dst = ensure_safe_workspace_path(&to_path, false)?;
    fs::rename(&src, &dst).map_err(|e| format!("تعذر استبدال الملف ذرّياً: {e}"))
}

#[tauri::command]
fn post_fs_mkdir(path: String) -> Result<(), String> {
    let safe = ensure_safe_workspace_path(&path, true)?;
    fs::create_dir_all(&safe).map_err(|e| format!("تعذر إنشاء المجلد: {e}"))
}

#[tauri::command]
fn post_fs_read_dir(path: String) -> Result<Vec<String>, String> {
    let safe = ensure_safe_workspace_path(&path, true)?;
    if !safe.exists() {
        return Ok(Vec::new());
    }
    let mut names = Vec::new();
    let entries = fs::read_dir(&safe).map_err(|e| format!("تعذر قراءة المجلد: {e}"))?;
    for entry in entries.flatten() {
        if let Some(name) = entry.file_name().to_str() {
            names.push(name.to_string());
        }
    }
    Ok(names)
}

#[tauri::command]
fn post_fs_remove(path: String) -> Result<(), String> {
    let safe = ensure_safe_workspace_path(&path, false)?;
    if safe.exists() {
        fs::remove_file(&safe).map_err(|e| format!("تعذر حذف الملف: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
async fn post_check_update(
    app: AppHandle,
    channel: Option<String>,
) -> Result<UpdateCheckDto, String> {
    let current_version = app.package_info().version.to_string();
    let active_channel = normalize_channel(channel);
    let client = build_github_client(&format!("POST-Desktop/{current_version}"))?;

    let Some(release) = fetch_target_release(&client, active_channel).await? else {
        return Ok(UpdateCheckDto {
            status: "up_to_date".to_string(),
            current_version,
            can_auto_install: false,
            update: None,
        });
    };

    let clean_remote = release
        .tag_name
        .trim()
        .strip_prefix('v')
        .or_else(|| release.tag_name.trim().strip_prefix('V'))
        .unwrap_or(release.tag_name.trim())
        .to_string();

    if compare_semver(&clean_remote, &current_version) <= 0 {
        return Ok(UpdateCheckDto {
            status: "up_to_date".to_string(),
            current_version,
            can_auto_install: false,
            update: None,
        });
    }

    let assets = release.assets.unwrap_or_default();
    let installer = select_installer_asset(&assets);
    let can_auto_install = installer.is_some();
    let verification_level = resolve_verification_level(&assets, installer).to_string();
    let is_prerelease = release.prerelease.unwrap_or(false) || clean_remote.contains('-');

    let safe_release_url = release
        .html_url
        .as_deref()
        .filter(|u| is_allowed_github_url(u))
        .map(|s| s.trim().to_string());

    Ok(UpdateCheckDto {
        status: "available".to_string(),
        current_version: current_version.clone(),
        can_auto_install,
        update: Some(UpdateInfoDto {
            version: clean_remote,
            current_version,
            date: release.published_at,
            body: release.body,
            channel: active_channel.to_string(),
            verification_level,
            is_prerelease,
            release_url: safe_release_url,
            download_url: installer.map(|a| a.browser_download_url.clone()),
            asset_name: installer.map(|a| a.name.clone()),
            asset_size_bytes: installer.and_then(|a| a.size),
        }),
    })
}

#[tauri::command]
fn post_cancel_update_download(
    cancel_state: tauri::State<'_, UpdateCancelState>,
    staged: tauri::State<'_, StagedUpdateState>,
) -> Result<(), String> {
    cancel_state.0.store(true, Ordering::SeqCst);
    clear_staged_file(&staged);
    Ok(())
}

#[tauri::command]
async fn post_install_update(
    app: AppHandle,
    channel: Option<String>,
    staged: tauri::State<'_, StagedUpdateState>,
    cancel_state: tauri::State<'_, UpdateCancelState>,
) -> Result<(), String> {
    cancel_state.0.store(false, Ordering::SeqCst);
    clear_staged_file(&staged);

    let current_version = app.package_info().version.to_string();
    let active_channel = normalize_channel(channel);
    let client = build_github_client(&format!("POST-Desktop/{current_version}"))?;

    let Some(release) = fetch_target_release(&client, active_channel).await? else {
        return Err("لا يوجد تحديث متاح حالياً.".to_string());
    };
    if cancel_state.0.load(Ordering::SeqCst) {
        return Err("UPDATE_CANCELLED".to_string());
    }

    let clean_remote = release
        .tag_name
        .trim()
        .strip_prefix('v')
        .or_else(|| release.tag_name.trim().strip_prefix('V'))
        .unwrap_or(release.tag_name.trim())
        .to_string();

    if compare_semver(&clean_remote, &current_version) <= 0 {
        return Err("التطبيق يعمل بالفعل على أحدث إصدار.".to_string());
    }

    let assets = release.assets.unwrap_or_default();
    let Some(installer) = select_installer_asset(&assets).cloned() else {
        return Err("لم يُعثر على ملف تثبيت Windows (.exe) صالح داخل الإصدار.".to_string());
    };

    if !is_allowed_github_url(&installer.browser_download_url) {
        return Err("تم رفض رابط التنزيل لأنه خارج نطاق GitHub الموثوق.".to_string());
    }

    let expected_sha256 = resolve_expected_sha256(&client, &installer, &assets).await?;
    if cancel_state.0.load(Ordering::SeqCst) {
        return Err("UPDATE_CANCELLED".to_string());
    }

    let temp_dir = update_temp_dir();
    fs::create_dir_all(&temp_dir)
        .map_err(|e| format!("تعذر إنشاء مجلد التحديث المؤقت: {e}"))?;
    let safe_ver = sanitize_version_for_filename(&clean_remote);
    let dest_path = temp_dir.join(format!("POST-{safe_ver}-setup.exe"));
    if dest_path.exists() {
        let _ = fs::remove_file(&dest_path);
    }

    let response = client
        .get(&installer.browser_download_url)
        .send()
        .await
        .map_err(|e| format!("error sending request: {e}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "فشل تنزيل التحديث (HTTP {}).",
            response.status().as_u16()
        ));
    }

    let expected_len = response.content_length().or(installer.size);
    let mut file =
        File::create(&dest_path).map_err(|e| format!("تعذر حفظ ملف التحديث المؤقت: {e}"))?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_percent: Option<u64> = None;
    let mut last_unknown_emit: u64 = 0;

    let mut stream = response.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        if cancel_state.0.load(Ordering::SeqCst) {
            drop(file);
            let _ = fs::remove_file(&dest_path);
            return Err("UPDATE_CANCELLED".to_string());
        }
        let chunk = match chunk_res {
            Ok(c) => c,
            Err(e) => {
                drop(file);
                let _ = fs::remove_file(&dest_path);
                return Err(format!("انقطع الاتصال أثناء تنزيل التحديث: {e}"));
            }
        };
        if let Err(e) = file.write_all(&chunk) {
            drop(file);
            let _ = fs::remove_file(&dest_path);
            return Err(format!("تعذر كتابة بيانات التحديث على القرص: {e}"));
        }
        hasher.update(&chunk);
        downloaded += chunk.len() as u64;

        let should_emit = match expected_len {
            Some(total) if total > 0 => {
                let pct = ((downloaded.saturating_mul(100)) / total).min(100);
                if last_percent != Some(pct) {
                    last_percent = Some(pct);
                    true
                } else {
                    false
                }
            }
            _ => {
                if downloaded.saturating_sub(last_unknown_emit) >= 128 * 1024 {
                    last_unknown_emit = downloaded;
                    true
                } else {
                    false
                }
            }
        };

        if should_emit {
            let _ = app.emit(
                "post-update-progress",
                UpdateProgressDto {
                    phase: "downloading".to_string(),
                    downloaded_bytes: downloaded,
                    total_bytes: expected_len,
                },
            );
        }
    }

    if let Err(e) = file.flush() {
        drop(file);
        let _ = fs::remove_file(&dest_path);
        return Err(format!("تعذر إنهاء كتابة ملف التحديث: {e}"));
    }
    drop(file);

    if cancel_state.0.load(Ordering::SeqCst) {
        let _ = fs::remove_file(&dest_path);
        return Err("UPDATE_CANCELLED".to_string());
    }

    // Multi-layer integrity verification
    if downloaded < MIN_INSTALLER_BYTES {
        let _ = fs::remove_file(&dest_path);
        return Err("تم رفض ملف التحديث لأن حجمه أقل من الحد الأدنى المتوقع.".to_string());
    }
    if let Some(total) = expected_len {
        if total > 0 && downloaded != total {
            let _ = fs::remove_file(&dest_path);
            return Err("ملف التحديث غير مكتمل (عدم تطابق الحجم).".to_string());
        }
    }
    if let Err(err) = validate_pe_file(&dest_path) {
        let _ = fs::remove_file(&dest_path);
        return Err(err);
    }

    let actual_hex: String = hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    if let Some(expected_hex) = expected_sha256 {
        if actual_hex != expected_hex {
            let _ = fs::remove_file(&dest_path);
            return Err(
                "تم رفض ملف التحديث لعدم تطابق بصمة التحقق SHA-256.".to_string(),
            );
        }
    }

    if let Ok(mut guard) = staged.0.lock() {
        *guard = Some(dest_path);
    }

    let _ = app.emit(
        "post-update-progress",
        UpdateProgressDto {
            phase: "installing".to_string(),
            downloaded_bytes: downloaded,
            total_bytes: Some(downloaded),
        },
    );

    Ok(())
}

#[tauri::command]
async fn post_apply_staged_update_and_relaunch(
    app: AppHandle,
    staged: tauri::State<'_, StagedUpdateState>,
) -> Result<(), String> {
    let setup_path = {
        let mut guard = staged
            .0
            .lock()
            .map_err(|_| "تعذر قراءة حالة ملف التحديث المجهّز.".to_string())?;
        guard.take()
    };
    let Some(setup_path) = setup_path else {
        return Err("لا يوجد ملف تحديث جاهز للتثبيت.".to_string());
    };
    if !setup_path.exists() {
        return Err("ملف التحديث المجهّز لم يعد موجوداً.".to_string());
    }

    let _ = app.emit(
        "post-update-progress",
        UpdateProgressDto {
            phase: "restarting".to_string(),
            downloaded_bytes: 0,
            total_bytes: None,
        },
    );

    stop_sidecar(&app);

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let current_exe = std::env::current_exe().unwrap_or_default();
        let fallback_exe = std::env::var("LOCALAPPDATA")
            .map(|dir| PathBuf::from(dir).join("POST").join("post-desktop.exe"))
            .unwrap_or_default();
        let ps_script = r#"
$targetPid = [int]$env:UPD_PID
$setup = $env:UPD_SETUP
$exe = $env:UPD_EXE
$fallback = $env:UPD_FALLBACK_EXE
for ($i = 0; $i -lt 30; $i++) {
  if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 500
}
if ($setup -and (Test-Path -LiteralPath $setup)) {
  Start-Process -FilePath $setup -ArgumentList '/S' -Wait
  Remove-Item -LiteralPath $setup -Force -ErrorAction SilentlyContinue
}
if ($exe -and (Test-Path -LiteralPath $exe)) {
  Start-Process -FilePath $exe
} elseif ($fallback -and (Test-Path -LiteralPath $fallback)) {
  Start-Process -FilePath $fallback
}
"#;

        std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps_script])
            .env("UPD_PID", std::process::id().to_string())
            .env("UPD_SETUP", setup_path.to_string_lossy().to_string())
            .env("UPD_EXE", current_exe.to_string_lossy().to_string())
            .env("UPD_FALLBACK_EXE", fallback_exe.to_string_lossy().to_string())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("تعذر تشغيل المثبّت الصامت للتحديث: {e}"))?;

        let app_exit = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(180));
            app_exit.exit(0);
        });
        return Ok(());
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = fs::remove_file(&setup_path);
        app.restart();
    }
}

#[tauri::command]
fn post_close_main_window(app: AppHandle) {
    stop_sidecar(&app);
    if let Some(window) = app.get_webview_window("main") {
        if window.destroy().is_ok() {
            return;
        }
    }
    app.exit(0);
}

fn is_allowed_external_url(raw: &str, sidecar_base_url: &str) -> bool {
    let clean = raw.trim();
    if clean.is_empty() || clean.len() > 2048 {
        return false;
    }
    if clean
        .chars()
        .any(|c| c.is_control() || c == '"' || c == '\'' || c == '`')
    {
        return false;
    }
    if clean.starts_with("https://") {
        return true;
    }
    if let Some(port) = sidecar_base_url.rsplit(':').next() {
        let local_prefix = format!("http://localhost:{port}/desktop-auth");
        let ip_prefix = format!("http://127.0.0.1:{port}/desktop-auth");
        if clean.starts_with(&local_prefix) || clean.starts_with(&ip_prefix) {
            return true;
        }
    }
    false
}

#[tauri::command]
fn post_open_external_url(
    state: tauri::State<'_, SidecarState>,
    url: String,
) -> Result<(), String> {
    let base_url = state
        .base_url
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default();
    let clean = url.trim().to_string();
    if !is_allowed_external_url(&clean, &base_url) {
        return Err("تم رفض فتح الرابط لأنه خارج النطاق المسموح به.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        if std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &clean])
            .spawn()
            .is_ok()
        {
            return Ok(());
        }
        std::process::Command::new("explorer.exe")
            .arg(&clean)
            .spawn()
            .map_err(|e| format!("تعذر فتح المتصفح لإتمام الدخول: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&clean)
            .spawn()
            .map_err(|e| format!("تعذر فتح المتصفح لإتمام الدخول: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&clean)
            .spawn()
            .map_err(|e| format!("تعذر فتح المتصفح لإتمام الدخول: {e}"))?;
        return Ok(());
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(SidecarState::default())
        .manage(StagedUpdateState::default())
        .manage(UpdateCancelState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            get_sidecar_base_url,
            get_sidecar_last_error,
            post_open_external_url,
            post_pick_save_path,
            post_pick_open_path,
            post_fs_exists,
            post_fs_stat,
            post_fs_read_text,
            post_fs_write_text,
            post_fs_rename,
            post_fs_mkdir,
            post_fs_read_dir,
            post_fs_remove,
            post_check_update,
            post_cancel_update_download,
            post_install_update,
            post_apply_staged_update_and_relaunch,
            post_close_main_window,
        ])
        .setup(|app| {
            let base_url = spawn_sidecar(app.handle())?;
            if let Some(window) = app.get_webview_window("main") {
                let script = format!("window.__POST_API_BASE__ = {:?};", base_url);
                let _ = window.eval(&script);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(event, WindowEvent::Destroyed) {
                stop_sidecar(window.app_handle());
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building POST desktop application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::Exit) {
            stop_sidecar(app_handle);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compare_semver_orders_stable_and_prerelease() {
        assert_eq!(compare_semver("v1.0.2", "1.0.1"), 1);
        assert_eq!(compare_semver("1.0.1", "1.0.1"), 0);
        assert_eq!(compare_semver("1.0.0", "1.0.1"), -1);
        assert_eq!(compare_semver("1.1.0", "1.1.0-beta.1"), 1);
        assert_eq!(compare_semver("1.1.0-beta.2", "1.1.0-beta.1"), 1);
        assert_eq!(compare_semver("1.1.0-rc.1", "1.1.0-beta.9"), 1);
        assert_eq!(compare_semver("bad", "1.0.0"), 0);
    }

    #[test]
    fn github_url_allowlist_blocks_unsafe_urls() {
        assert!(is_allowed_github_url(
            "https://api.github.com/repos/wittybrandcode/POST/releases/latest"
        ));
        assert!(is_allowed_github_url(
            "https://objects.githubusercontent.com/assets/POST_1.0.1_x64-setup.exe"
        ));
        assert!(!is_allowed_github_url(
            "http://github.com/wittybrandcode/POST/releases"
        ));
        assert!(!is_allowed_github_url(
            "https://github.com:8443/wittybrandcode/POST"
        ));
        assert!(!is_allowed_github_url(
            "https://evil.example.com/POST_1.0.1_x64-setup.exe"
        ));
        assert!(!is_allowed_github_url(
            "https://user:pass@github.com/wittybrandcode/POST"
        ));
    }

    #[test]
    fn sanitize_version_strips_traversal_and_unsafe_chars() {
        assert_eq!(sanitize_version_for_filename("v1.0.1"), "1.0.1");
        assert_eq!(sanitize_version_for_filename("../1.0.1/../../bad"), "1.0.1bad");
        assert_eq!(sanitize_version_for_filename("../../"), "latest");
        assert_eq!(sanitize_version_for_filename("   "), "latest");
        assert_eq!(sanitize_version_for_filename("v1.2.0-beta.1"), "1.2.0-beta.1");
    }

    #[test]
    fn sha256_digest_and_sums_parser_work() {
        let valid_hash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        assert_eq!(
            parse_sha256_digest(&format!("sha256:{valid_hash}")),
            Some(valid_hash.to_string())
        );
        assert_eq!(parse_sha256_digest("sha256:short"), None);

        let sums = format!(
            "# comment\n{} *other.exe\n{}  POST_1.0.1_x64-setup.exe\n",
            "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            valid_hash
        );
        assert_eq!(
            parse_sha256sums(&sums, "POST_1.0.1_x64-setup.exe"),
            Some(valid_hash.to_string())
        );
        assert_eq!(parse_sha256sums(&sums, "missing.exe"), None);
        assert_eq!(
            parse_sha256sums(valid_hash, "POST_1.0.1_x64-setup.exe"),
            Some(valid_hash.to_string())
        );
    }

    #[test]
    fn verification_level_classifies_signed_hashed_and_unverified_assets() {
        let exe = GithubAsset {
            name: "POST_1.1.0_x64-setup.exe".to_string(),
            size: Some(12_000_000),
            browser_download_url:
                "https://github.com/wittybrandcode/POST/releases/download/v1.1.0/POST_1.1.0_x64-setup.exe".to_string(),
            digest: None,
        };
        let sums = GithubAsset {
            name: "SHA256SUMS.txt".to_string(),
            size: Some(128),
            browser_download_url:
                "https://github.com/wittybrandcode/POST/releases/download/v1.1.0/SHA256SUMS.txt".to_string(),
            digest: None,
        };
        let sig = GithubAsset {
            name: "POST_1.1.0_x64-setup.exe.sig".to_string(),
            size: Some(256),
            browser_download_url:
                "https://github.com/wittybrandcode/POST/releases/download/v1.1.0/POST_1.1.0_x64-setup.exe.sig".to_string(),
            digest: None,
        };

        assert_eq!(
            resolve_verification_level(&[exe.clone()], Some(&exe)),
            "unverified"
        );
        assert_eq!(
            resolve_verification_level(&[exe.clone(), sums.clone()], Some(&exe)),
            "hashed_only"
        );
        assert_eq!(
            resolve_verification_level(&[exe.clone(), sums, sig], Some(&exe)),
            "signed_and_hashed"
        );
    }

    #[test]
    fn pe_header_validator_accepts_valid_pe_and_rejects_html() {
        let mut fake_pe = vec![0u8; 128];
        fake_pe[0] = b'M';
        fake_pe[1] = b'Z';
        let pe_offset: u32 = 80;
        fake_pe[60..64].copy_from_slice(&pe_offset.to_le_bytes());
        fake_pe[80..84].copy_from_slice(b"PE\0\0");
        assert!(validate_pe_header(&fake_pe));

        let html = b"<!DOCTYPE html><html><body>Not found</body></html>";
        assert!(!validate_pe_header(html));

        let mut overflow_pe = vec![0u8; 128];
        overflow_pe[0] = b'M';
        overflow_pe[1] = b'Z';
        overflow_pe[60..64].copy_from_slice(&u32::MAX.to_le_bytes());
        assert!(!validate_pe_header(&overflow_pe));
    }

    #[test]
    fn asset_selectors_pick_setup_x64_and_checksum() {
        let assets = vec![
            GithubAsset {
                name: "POST_1.0.1_portable.exe".to_string(),
                size: Some(500_000),
                browser_download_url: "https://github.com/wittybrandcode/POST/releases/download/v1.0.1/POST_1.0.1_portable.exe".to_string(),
                digest: None,
            },
            GithubAsset {
                name: "POST_1.0.1_x64-setup.exe".to_string(),
                size: Some(900_000),
                browser_download_url: "https://github.com/wittybrandcode/POST/releases/download/v1.0.1/POST_1.0.1_x64-setup.exe".to_string(),
                digest: None,
            },
            GithubAsset {
                name: "SHA256SUMS.txt".to_string(),
                size: Some(120),
                browser_download_url: "https://github.com/wittybrandcode/POST/releases/download/v1.0.1/SHA256SUMS.txt".to_string(),
                digest: None,
            },
        ];
        let installer = select_installer_asset(&assets).expect("installer");
        assert_eq!(installer.name, "POST_1.0.1_x64-setup.exe");
        let checksum = select_checksum_asset(&assets, &installer.name).expect("checksum");
        assert_eq!(checksum.name, "SHA256SUMS.txt");
    }
}
