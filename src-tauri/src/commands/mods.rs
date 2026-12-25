#![allow(unused_imports)]

use crate::{auth, backup, config, integrations, plugins, receipts, stub};
use crate::ark;
use crate::config::{ConfigLoader, ConfigPersister, ServerConfig, CompositeValidator};
use crate::ark::{build_launch_args, RconClient};
use crate::plugins::secret_store_v2::{self as secret_store, StoredSecret};
use serde_json::json;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, LazyLock};
use std::sync::atomic::{AtomicBool, Ordering};
use std::process::Command;
use tauri::{Manager, Emitter};

use crate::commands::get_config_dir;

/// Keyring slot id for the CurseForge API key. P20 / GA-1.
const CURSEFORGE_KEYRING_PLUGIN_ID: &str = "curseforge_api_key_v2";
/// Field label for the API key inside the keyring `StoredSecret.fields` map.
const FIELD_API_KEY: &str = "api_key";
/// Legacy plaintext filename used by pre-GA-1 builds; tolerated on one pass
/// for the migration sweep.
const LEGACY_API_KEY_FILENAME: &str = "curseforge_api_key.txt";

const LOCAL_MODS_JSON: &str = include_str!("../mods_db.json");

static LOCAL_MODS_DB: LazyLock<Vec<CurseForgeMod>> = LazyLock::new(|| {
    serde_json::from_str(LOCAL_MODS_JSON).unwrap_or_default()
});

fn local_mod(id: &str) -> Option<CurseForgeMod> {
    // Ignore legacy records without game provenance.
    LOCAL_MODS_DB.iter().find(|m| m.game_id == ARK_ASA_GAME_ID && m.id == id).cloned()
}

/// Look up the user's CurseForge API key, lifting the pre-GA-1 plaintext
/// `<config_dir>/curseforge_api_key.txt` into the OS keyring once on the
/// first call. After the first migration the legacy file is removed so the
/// leaves-on-disk attack surface shrinks on the next launch.
///
/// Returns an empty string when no key is stored anywhere (defaulting
/// callers to the local-mods fallback instead of leaking `Option` through
/// every call site).
///
/// Uses `spawn_blocking` because `secret_store_v2` is synchronous (it talks
/// to the OS Credential Manager).
pub async fn read_api_key(config_dir: &PathBuf) -> String {
    let dir = config_dir.clone();
    let lift_result: Result<Option<String>, String> =
        tokio::task::spawn_blocking(move || -> Result<Option<String>, String> {
            let legacy_path = dir.join(LEGACY_API_KEY_FILENAME);
            if legacy_path.exists() {
                match std::fs::read_to_string(&legacy_path) {
                    Ok(raw) => {
                        let trimmed = raw.trim().to_string();
                        if !trimmed.is_empty() {
                            let stored = StoredSecret {
                                updated_at_unix: chrono::Utc::now().timestamp(),
                                fields: std::collections::BTreeMap::from([(
                                    FIELD_API_KEY.to_string(),
                                    trimmed.clone(),
                                )]),
                            };
                            if let Err(e) =
                                secret_store::write(CURSEFORGE_KEYRING_PLUGIN_ID, &stored)
                            {
                                log::warn!(
                                    "curseforge: could not migrate legacy api key into keyring: {e}"
                                );
                                // Migration failed; serve from plaintext so the
                                // operator doesn't lose access, but keep the
                                // file intact instead of deleting it before
                                // the secure copy lands.
                                return Ok(Some(trimmed));
                            }
                            if let Err(e) = std::fs::remove_file(&legacy_path) {
                                log::warn!(
                                    "curseforge: lifted api key but could not delete legacy {LEGACY_API_KEY_FILENAME}: {e}"
                                );
                            } else {
                                log::info!(
                                    "curseforge: lifted legacy {LEGACY_API_KEY_FILENAME} into keyring"
                                );
                            }
                            return Ok(Some(trimmed));
                        }
                        // Empty plaintext: delete it and fall through to keyring read.
                        let _ = std::fs::remove_file(&legacy_path);
                    }
                    Err(e) => {
                        log::warn!(
                            "curseforge: could not read legacy api key file {legacy_path:?}: {e}"
                        );
                    }
                }
            }

            let Some(stored) = secret_store::read(CURSEFORGE_KEYRING_PLUGIN_ID) else {
                return Ok(None);
            };
            let key = stored
                .fields
                .get(FIELD_API_KEY)
                .cloned()
                .unwrap_or_default();
            Ok(Some(key))
        })
        .await
        .unwrap_or_else(|e| {
            log::warn!("curseforge: keyring join crashed: {e}");
            Ok(None)
        });

    match lift_result {
        Ok(Some(k)) if !k.is_empty() => k,
        _ => String::new(),
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Shared reqwest client — reuse across all CurseForge calls.
// ─────────────────────────────────────────────────────────────────────────────

pub(crate) static HTTP_CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .redirect(reqwest::redirect::Policy::none())
        .build().expect("CurseForge HTTP client")
});

// ─────────────────────────────────────────────────────────────────────────────

const ARK_ASA_GAME_ID:      u32 = 83_374;

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct CurseForgeMod {
    #[serde(default)]
    pub game_id: u32,
    #[serde(default)]
    pub live: bool,
    #[serde(default)]
    pub date_modified: Option<String>,
    pub id:             String,
    pub name:           String,
    pub summary:        String,
    pub download_count: u64,
    pub categories:     Vec<String>,
    pub logo_url:       Option<String>,
    pub slug:           String,
    #[serde(default)]
    pub client_only:    bool,
}

/// Detect PC-only / client-only mods by category.
fn detect_client_only(categories: &[CfCategory]) -> bool {
    categories.iter().any(|c| {
        let n = c.name.to_lowercase();
        n.contains("custom cosmetic") || n == "cosmetics"
    })
}

// CurseForge API response types
#[derive(serde::Deserialize)]
struct CfResponse {
    data:       Vec<CfMod>,
    pagination: CfPagination,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct CfMod {
    game_id: u32,
    is_available: Option<bool>,
    date_modified: Option<String>,
    id:             u64,
    name:           String,
    summary:        Option<String>,
    download_count: Option<u64>,
    categories:     Option<Vec<CfCategory>>,
    logo:           Option<CfLogo>,
    slug:           Option<String>,
    /// Field part of the CurseForge API envelope; unused today but kept so a
    /// future feature (e.g. listing available update files) can read it via
    /// the existing serde::Deserialize pass without a follow-up audit.
    /// P3.2 audit (IMPLEMENTATION_PLAN.md §7.2.1): kept with rationale.
    #[allow(dead_code)]
    latest_files:   Option<Vec<CfLatestFile>>,
}

#[derive(serde::Deserialize)]
struct CfCategory { name: String }

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct CfLogo { thumbnail_url: Option<String> }

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct CfLatestFile {
    /// Field part of the CurseForge API envelope; unused today but kept for
    /// forward-compat with a "show compatible game versions" UI.
    /// P3.2 audit (IMPLEMENTATION_PLAN.md §7.2.1): kept with rationale.
    #[allow(dead_code)]
    game_versions: Option<Vec<String>>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct CfPagination { total_count: u64 }

impl CfMod {
    fn available(&self) -> bool {
        self.game_id == ARK_ASA_GAME_ID && self.id > 0 && self.is_available != Some(false)
    }
}

fn cf_mod_to_domain(m: CfMod) -> CurseForgeMod {
    let cats       = m.categories.unwrap_or_default();
    let client_only = detect_client_only(&cats);
    CurseForgeMod {
        game_id: m.game_id,
        live: true,
        date_modified: m.date_modified,
        id:             m.id.to_string(),
        name:           m.name,
        summary:        m.summary.unwrap_or_default(),
        download_count: m.download_count.unwrap_or(0),
        categories:     cats.into_iter().map(|c| c.name).collect(),
        logo_url:       m.logo.and_then(|l| l.thumbnail_url),
        slug:           m.slug.unwrap_or_default(),
        client_only,
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// Config commands
// ─────────────────────────────────────────────────────────────────────────────

#[tauri::command]

pub async fn get_curseforge_api_key(app: tauri::AppHandle) -> std::result::Result<String, String> {
    Ok(read_api_key(&get_config_dir(&app)?).await)
}

#[tauri::command]
pub async fn set_curseforge_api_key(app: tauri::AppHandle, api_key: String) -> std::result::Result<(), String> {
    let trimmed = api_key.trim().to_string();
    if trimmed.is_empty() {
        return Err("API key is empty".into());
    }
    let stored = StoredSecret {
        updated_at_unix: chrono::Utc::now().timestamp(),
        fields: std::collections::BTreeMap::from([(
            FIELD_API_KEY.to_string(),
            trimmed.clone(),
        )]),
    };
    tokio::task::spawn_blocking(move || {
        secret_store::write(CURSEFORGE_KEYRING_PLUGIN_ID, &stored)
    })
    .await
    .map_err(|e| format!("keyring write join: {e}"))??;

    // Converge: make sure no plaintext copy lingers from a previous build.
    if let Ok(d) = get_config_dir(&app) {
        let legacy = d.join(LEGACY_API_KEY_FILENAME);
        if legacy.exists() {
            let _ = std::fs::remove_file(&legacy);
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn get_curseforge_mod_by_id(
    app: tauri::AppHandle,
    mod_id: String,
) -> std::result::Result<Option<CurseForgeMod>, String> {
    let api_key = read_api_key(&get_config_dir(&app)?).await;
    if api_key.is_empty() {
        return Ok(local_mod(&mod_id));
    }

    lookup(&api_key, &mod_id).await
}

async fn lookup(api_key: &str, mod_id: &str) -> Result<Option<CurseForgeMod>, String> {
    let id = mod_id.trim().parse::<u32>().map_err(|_| "ID de mod inválido")?;
    let url = format!("https://api.curseforge.com/v1/mods/{id}");
    let resp = HTTP_CLIENT
        .get(&url)
        .header("x-api-key", api_key)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    if resp.status().as_u16() == 404 {
        return Ok(None);
    }
    if !resp.status().is_success() {
        return Err(format!("CurseForge API error: {}", resp.status()));
    }

    #[derive(serde::Deserialize)]
    struct SingleModResp { data: CfMod }

    let body: SingleModResp = resp.json().await.map_err(|e| format!("Parse error: {}", e))?;
    if body.data.id != u64::from(id) || !body.data.available() {
        return Ok(None);
    }
    Ok(Some(cf_mod_to_domain(body.data)))
}

#[tauri::command]
pub async fn check_mods_available(
    app: tauri::AppHandle,
    mod_ids: Vec<String>,
) -> std::result::Result<Vec<String>, String> {
    if mod_ids.is_empty() { return Ok(vec![]); }
    let api_key = read_api_key(&get_config_dir(&app)?).await;
    if api_key.is_empty() { return Ok(vec![]); }

    let mut unavailable = Vec::new();
    for chunk in mod_ids.chunks(6) {
        let results = futures::future::join_all(chunk.iter().map(|id| lookup(&api_key, id))).await;
        for (id, result) in chunk.iter().zip(results) {
            // Network failures do not prove that a project has been removed.
            if matches!(result, Ok(None)) { unavailable.push(id.clone()); }
        }
    }
    Ok(unavailable)
}

#[tauri::command]
pub async fn check_client_only_mods(
    app: tauri::AppHandle,
    mod_ids: Vec<String>,
) -> std::result::Result<Vec<String>, String> {
    if mod_ids.is_empty() { return Ok(vec![]); }
    let api_key = read_api_key(&get_config_dir(&app)?).await;
    if api_key.is_empty() { return Ok(vec![]); }

    #[derive(serde::Deserialize)]
    struct SingleModResp { data: CfMod }

    let checks: Vec<_> = mod_ids.iter().map(|mod_id| {
        let url = format!("https://api.curseforge.com/v1/mods/{}", mod_id.trim());
        let key = api_key.clone();
        let id = mod_id.clone();
        async move {
            let resp = HTTP_CLIENT
                .get(&url)
                .header("x-api-key", &key)
                .header("Accept", "application/json")
                .send()
                .await;
            if let Ok(r) = resp {
                if r.status().is_success() {
                    if let Ok(body) = r.json::<SingleModResp>().await {
                        if !body.data.available() || body.data.id.to_string() != id { return None; }
                        let cats = body.data.categories.unwrap_or_default();
                        if detect_client_only(&cats) { return Some(id); }
                    }
                }
            }
            None
        }
    }).collect();
    let client_only: Vec<String> = futures::future::join_all(checks).await.into_iter().flatten().collect();
    Ok(client_only)
}

#[tauri::command]
pub async fn clear_mods_cache(app: tauri::AppHandle) -> std::result::Result<(), String> {
    tokio::fs::remove_file(get_config_dir(&app)?.join("mods_cache.json"))
        .await
        .ok();
    Ok(())
}

#[tauri::command]
pub async fn fetch_curseforge_mods(
    app: tauri::AppHandle,
    page_size:     Option<u32>,
    index:         Option<u32>,
    search_filter: Option<String>,
    slug: Option<String>,
) -> std::result::Result<serde_json::Value, String> {
    let config_dir  = get_config_dir(&app)?;
    let api_key     = read_api_key(&config_dir).await;

    if api_key.is_empty() {
        return Err("NO_API_KEY".to_string());
    }

    let ps = page_size.unwrap_or(50).clamp(1, 50);
    let page_idx = index.unwrap_or(0);
    let query = search_filter.as_deref().unwrap_or_default().trim();
    if slug.is_none() && !query.is_empty() && query.bytes().all(|b| b.is_ascii_digit()) {
        let mods: Vec<_> = lookup(&api_key, query).await?.into_iter().collect();
        return Ok(json!({ "total_count": mods.len(), "mods": mods }));
    }

    let mut req = HTTP_CLIENT
        .get("https://api.curseforge.com/v1/mods/search")
        .query(&[
            ("gameId",    ARK_ASA_GAME_ID.to_string()),
            ("sortField", "3".to_string()),
            ("sortOrder", "desc".to_string()),
            ("pageSize",  ps.to_string()),
            ("index",     page_idx.to_string()),
        ]);
    if let Some(ref slug) = slug {
        req = req.query(&[("slug", slug)]);
    } else if !query.is_empty() {
        req = req.query(&[("searchFilter", query)]);
    }

    let resp = req
        .header("x-api-key", &api_key)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Network error: {}", e))?;

    let status = resp.status();
    if !status.is_success() {

        return if matches!(status.as_u16(), 401 | 403) {
            Err("INVALID_API_KEY".to_string())
        } else {
            Err(format!("CurseForge API error {}", status))
        };
    }

    let cf_resp: CfResponse = resp.json().await
        .map_err(|e| format!("Failed to parse API response: {}", e))?;

    let total_count = cf_resp.pagination.total_count;
    let mut seen = std::collections::HashSet::new();
    let mods: Vec<_> = cf_resp.data.into_iter()
        .filter(|m| m.available() && slug.as_ref().map_or(true, |s| m.slug.as_ref() == Some(s)) && seen.insert(m.id))
        .map(cf_mod_to_domain).collect();
    Ok(json!({ "mods": mods, "total_count": total_count }))
}

#[cfg(test)]
mod catalog_tests {
    use super::*;

    #[test]
    fn only_available_asa_projects_are_accepted() {
        for (game, available, expected) in [(83374, true, true), (83374, false, false), (1, true, false)] {
            let item: CfMod = serde_json::from_value(json!({
                "id": 123, "name": "Test", "gameId": game, "isAvailable": available
            })).unwrap();
            assert_eq!(item.available(), expected);
        }
    }
}
