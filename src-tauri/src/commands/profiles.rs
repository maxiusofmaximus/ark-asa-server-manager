//! Tauri commands for the multi-server profile registry (`config::profiles`).

use crate::commands::get_config_dir;
use crate::config::profiles::{ProfileStore, ServerProfile};

fn store(app: &tauri::AppHandle) -> Result<ProfileStore, String> {
    Ok(ProfileStore::new(get_config_dir(app)?))
}

/// Keep the multi-channel router pointed at the active profile. The router
/// resolves `ARK_ASA_CONFIG_PATH` lazily at dispatch time, so updating the
/// process env here is enough to make chat/loopback/Convex follow the switch.
fn pin_router_config(store: &ProfileStore) {
    if let Ok(path) = store.resolve_config_path(None) {
        std::env::set_var("ARK_ASA_CONFIG_PATH", &path);
    }
}

#[tauri::command]
pub fn list_server_profiles(app: tauri::AppHandle) -> Result<Vec<ServerProfile>, String> {
    Ok(store(&app)?.list())
}

#[tauri::command]
pub fn active_server_profile(app: tauri::AppHandle) -> Result<String, String> {
    Ok(store(&app)?.active_id())
}

#[tauri::command]
pub fn set_active_server_profile(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let s = store(&app)?;
    s.set_active(&id)?;
    pin_router_config(&s);
    Ok(())
}

#[tauri::command]
pub async fn create_server_profile(
    app: tauri::AppHandle,
    name: String,
    maps: Option<Vec<String>>,
    pve: Option<bool>,
) -> Result<ServerProfile, String> {
    let store = store(&app)?;
    let mut config = crate::config::ServerConfig::default();
    config.identification.session_name = name.trim().to_owned();
    if let Some(maps) = maps.filter(|m| !m.is_empty()) {
        config.cluster_maps = maps;
    }
    if let Some(pve) = pve {
        config.gameplay.server_pve = pve;
    }
    let profile = store.create(&name)?;
    // Seed only the profile TOML. Default INI paths may point to another installation.
    let path = std::path::PathBuf::from(&profile.config_path);
    if let Err(err) = crate::config::ConfigPersister::save_toml(&config, &path).await {
        store.delete(&profile.id)?;
        return Err(err.to_string());
    }
    Ok(profile)
}

#[tauri::command]
pub fn rename_server_profile(app: tauri::AppHandle, id: String, name: String) -> Result<(), String> {
    store(&app)?.rename(&id, &name)
}

#[tauri::command]
pub fn delete_server_profile(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let s = store(&app)?;
    s.delete(&id)?;
    pin_router_config(&s);
    Ok(())
}

/// Absolute `server-config.toml` path for a profile (active when `id` is None).
#[tauri::command]
pub fn server_profile_config_path(app: tauri::AppHandle, id: Option<String>) -> Result<String, String> {
    let s = store(&app)?;
    Ok(s.resolve_config_path(id.as_deref())?.to_string_lossy().to_string())
}

#[tauri::command]
pub fn set_profile_auto_start(app: tauri::AppHandle, id: String, enabled: bool) -> Result<(), String> {
    store(&app)?.set_auto_start(&id, enabled)
}

#[tauri::command]
pub fn take_startup_profiles(app: tauri::AppHandle) -> Result<Vec<ServerProfile>, String> {
    use std::sync::atomic::{AtomicBool, Ordering};
    static TAKEN: AtomicBool = AtomicBool::new(false);
    let registry = store(&app)?;
    if TAKEN.swap(true, Ordering::AcqRel) {
        return Ok(Vec::new());
    }
    Ok(registry.list().into_iter().filter(|p| p.auto_start).collect())
}
