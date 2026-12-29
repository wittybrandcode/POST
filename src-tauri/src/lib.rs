use serde::Serialize;
use std::fs;
use std::net::TcpListener;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Emitter, Manager, RunEvent, WindowEvent};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;
use tauri_plugin_updater::UpdaterExt;

#[derive(Default)]
struct SidecarState {
    child: Mutex<Option<CommandChild>>,
    base_url: Mutex<String>,
    last_error: Mutex<Option<String>>,
}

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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfoDto {
    version: String,
    current_version: String,
    date: Option<String>,
    body: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateCheckDto {
    status: String,
    current_version: String,
    update: Option<UpdateInfoDto>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgressDto {
    phase: String,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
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
                        if let Ok(json) = serde_json::from_str::<serde_json::Value>(payload.trim()) {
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
    state
        .last_error
        .lock()
        .ok()
        .and_then(|g| g.clone())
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

fn is_updater_configured(app: &AppHandle) -> bool {
    let Some(cfg) = app.config().plugins.0.get("updater") else {
        return false;
    };
    let pubkey = cfg
        .get("pubkey")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim();
    if pubkey.is_empty() {
        return false;
    }
    cfg.get("endpoints")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter().any(|item| {
                item.as_str()
                    .map(|s| {
                        let clean = s.trim();
                        clean.starts_with("https://") && !clean.contains("OWNER/REPO")
                    })
                    .unwrap_or(false)
            })
        })
        .unwrap_or(false)
}

#[tauri::command]
async fn post_check_update(app: AppHandle) -> Result<UpdateCheckDto, String> {
    let current_version = app.package_info().version.to_string();
    if !is_updater_configured(&app) {
        return Ok(UpdateCheckDto {
            status: "unconfigured".to_string(),
            current_version,
            update: None,
        });
    }

    let updater = app
        .updater()
        .map_err(|e| format!("تعذر تهيئة نظام التحديث: {e}"))?;

    let maybe_update = updater
        .check()
        .await
        .map_err(|e| format!("تعذر التحقق من التحديثات: {e}"))?;

    match maybe_update {
        Some(update) => Ok(UpdateCheckDto {
            status: "available".to_string(),
            current_version,
            update: Some(UpdateInfoDto {
                version: update.version,
                current_version: update.current_version,
                date: update.date.map(|d| d.to_string()),
                body: update.body,
            }),
        }),
        None => Ok(UpdateCheckDto {
            status: "up_to_date".to_string(),
            current_version,
            update: None,
        }),
    }
}

#[tauri::command]
async fn post_install_update(app: AppHandle) -> Result<(), String> {
    if !is_updater_configured(&app) {
        return Err("التوقيع الرقمي للتحديثات غير مُعدّ بعد.".to_string());
    }

    let updater = app
        .updater()
        .map_err(|e| format!("تعذر تهيئة نظام التحديث: {e}"))?;

    let Some(update) = updater
        .check()
        .await
        .map_err(|e| format!("تعذر جلب بيانات التحديث: {e}"))?
    else {
        return Err("لا يوجد تحديث متاح حالياً.".to_string());
    };

    let downloaded = Arc::new(AtomicU64::new(0));
    let app_for_chunk = app.clone();
    let app_for_finish = app.clone();

    update
        .download_and_install(
            move |chunk_length, content_length| {
                let total = downloaded.fetch_add(chunk_length as u64, Ordering::Relaxed)
                    + chunk_length as u64;
                let _ = app_for_chunk.emit(
                    "post-update-progress",
                    UpdateProgressDto {
                        phase: "downloading".to_string(),
                        downloaded_bytes: total,
                        total_bytes: content_length,
                    },
                );
            },
            move || {
                let _ = app_for_finish.emit(
                    "post-update-progress",
                    UpdateProgressDto {
                        phase: "installing".to_string(),
                        downloaded_bytes: 0,
                        total_bytes: None,
                    },
                );
            },
        )
        .await
        .map_err(|e| format!("فشل تنزيل التحديث أو التحقق من توقيعه الرقمي: {e}"))?;

    let _ = app.emit(
        "post-update-progress",
        UpdateProgressDto {
            phase: "restarting".to_string(),
            downloaded_bytes: 0,
            total_bytes: None,
        },
    );

    stop_sidecar(&app);
    app.restart();
}

fn is_allowed_external_url(raw: &str, sidecar_base_url: &str) -> bool {
    let clean = raw.trim();
    if clean.is_empty() || clean.len() > 2048 {
        return false;
    }
    if clean.chars().any(|c| c.is_control() || c == '"' || c == '\'' || c == '`') {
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
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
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
            post_install_update,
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
