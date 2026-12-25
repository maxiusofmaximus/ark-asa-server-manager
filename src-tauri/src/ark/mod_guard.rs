//! Inspect local ASA content as data only. Never open mod executables or scripts.
use crate::config::ServerConfig;
use std::path::{Path, PathBuf};

fn project_folder(name: &str, id: &str) -> bool {
    name == id
        || name
            .strip_prefix(id)
            .and_then(|suffix| {
                suffix
                    .strip_prefix('_')
                    .or_else(|| suffix.strip_prefix('-'))
            })
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}

pub(super) fn regular(path: &Path) -> Result<std::fs::Metadata, String> {
    let meta = path
        .symlink_metadata()
        .map_err(|_| format!("No se puede leer {}", path.display()))?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return Err("Se detectó un enlace o punto de reanálisis en la ruta de mods.".into());
        }
    }
    if meta.is_symlink() || !(meta.is_file() || meta.is_dir()) {
        return Err("Tipo de archivo no permitido en Mods.".into());
    }
    Ok(meta)
}

pub(super) fn inspect(path: &Path, depth: usize, count: &mut usize) -> Result<(), String> {
    use std::io::Read;
    if depth > 32 || *count > 100_000 {
        return Err("Límite de inspección excedido.".into());
    }
    let meta = regular(path)?;
    if meta.is_dir() {
        for child in std::fs::read_dir(path).map_err(|e| e.to_string())? {
            inspect(&child.map_err(|e| e.to_string())?.path(), depth + 1, count)?;
        }
        return Ok(());
    }
    let ext = path
        .extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_ascii_lowercase();
    let mut header = [0; 4];
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    if meta.len() >= 2 {
        let n = meta.len().min(4) as usize;
        file.read_exact(&mut header[..n])
            .map_err(|e| e.to_string())?;
    }
    if matches!(
        ext.as_str(),
        "exe"
            | "com"
            | "msi"
            | "dll"
            | "sys"
            | "bat"
            | "cmd"
            | "ps1"
            | "vbs"
            | "js"
            | "jse"
            | "vbe"
            | "wsf"
            | "wsh"
            | "lnk"
            | "scr"
            | "pif"
            | "hta"
            | "cpl"
            | "reg"
            | "url"
            | "sh"
            | "so"
    ) || header.starts_with(b"MZ")
        || &header == b"\x7fELF"
        || header.starts_with(b"#!")
    {
        return Err(format!(
            "Contenido ejecutable o script bloqueado en {}",
            path.display()
        ));
    }
    if meta.len() > 0 {
        *count += 1;
    }
    Ok(())
}

fn inventory(root: &Path, ids: &[String]) -> Result<usize, String> {
    let mut count = 0;
    let mut found = std::collections::HashSet::new();
    for entry in std::fs::read_dir(root).map_err(|_| {
        "No hay carpeta local de mods. No se pueden analizar descargas futuras de ARK."
    })? {
        let path = entry.map_err(|e| e.to_string())?.path();
        let name = path.file_name().unwrap_or_default().to_string_lossy();
        let before = count;
        inspect(&path, 0, &mut count)?;
        if count > before && path.is_dir() {
            for id in ids {
                if project_folder(&name, id) {
                    found.insert(id);
                }
            }
        }
    }
    if let Some(id) = ids.iter().find(|id| !found.contains(id)) {
        return Err(format!("Mod {id} sin archivos locales reconocibles. Inicio bloqueado antes de la descarga automática."));
    }
    Ok(count)
}

#[cfg(windows)]
pub(super) async fn defender(root: &Path) -> Result<(), String> {
    let mut cmd = tokio::process::Command::new(r"C:\Program Files\Windows Defender\MpCmdRun.exe");
    cmd.args(["-Scan", "-ScanType", "3", "-File"])
        .arg(root)
        .arg("-DisableRemediation")
        .creation_flags(0x08000000)
        .kill_on_drop(true);
    let output = tokio::time::timeout(std::time::Duration::from_secs(600), cmd.output())
        .await
        .map_err(|_| "Defender excedió el tiempo de análisis. Inicio bloqueado.")?
        .map_err(|_| "No se pudo ejecutar Microsoft Defender. Inicio bloqueado.")?;
    if !output.status.success() {
        return Err(
            "Defender detectó una amenaza o no completó el análisis. Revisa Seguridad de Windows."
                .into(),
        );
    }
    Ok(())
}

#[cfg(windows)]
fn sandbox(root: &Path) -> Result<(), String> {
    use base64::Engine;
    let path = root.to_str().ok_or("Ruta de mods inválida")?;
    if path.contains(['<', '>', '&', '%', '"', '\'']) {
        return Err("Ruta no apta para Sandbox.".into());
    }
    // The guest has no writable host share, no network and no key. Only hash files.
    let script = r#"$ErrorActionPreference='Stop'
$scanner = 'C:\Program Files\Windows Defender\MpCmdRun.exe'
if (Test-Path -LiteralPath $scanner) {
  & $scanner -Scan -ScanType 3 -File C:\ASA -DisableRemediation
  if ($LASTEXITCODE -ne 0) { Write-Warning 'Alerta o error de Defender en el entorno aislado.' }
} else { Write-Warning 'Sin Defender en el entorno aislado. Solo se calcularan las huellas.' }
Write-Host 'Inventario aislado de ASA | Solo lectura | SHA-256'
Get-ChildItem -LiteralPath C:\ASA -File -Recurse | ForEach-Object {
  Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256 | Format-List Path,Hash
}
Write-Host 'Inventario terminado. Las huellas no certifican la seguridad del contenido.'"#;
    let encoded = base64::engine::general_purpose::STANDARD.encode(
        script
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect::<Vec<_>>(),
    );
    let xml = format!(
        r#"<Configuration>
<Networking>Disable</Networking><VGpu>Disable</VGpu>
<ClipboardRedirection>Disable</ClipboardRedirection><AudioInput>Disable</AudioInput>
<VideoInput>Disable</VideoInput><PrinterRedirection>Disable</PrinterRedirection>
<MappedFolders><MappedFolder><HostFolder>{path}</HostFolder><SandboxFolder>C:\ASA</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder></MappedFolders>
<LogonCommand><Command>powershell.exe -NoProfile -NoExit -EncodedCommand {encoded}</Command></LogonCommand>
</Configuration>"#
    );
    use std::io::Write;
    let wsb = std::env::temp_dir().join(format!("asa-{}.wsb", uuid::Uuid::new_v4()));
    std::fs::File::create_new(&wsb)
        .and_then(|mut f| f.write_all(xml.as_bytes()))
        .map_err(|e| e.to_string())?;
    let result = std::process::Command::new(r"C:\Windows\System32\WindowsSandbox.exe")
        .arg(&wsb)
        .spawn();
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(120)).await;
        let _ = tokio::fs::remove_file(wsb).await;
    });
    result
        .map(|_| ())
        .map_err(|_| "No se pudo abrir Windows Sandbox.".into())
}

pub async fn verify(exe: &str, ids: &[String], isolated: bool) -> Result<String, String> {
    if ids.is_empty() {
        return Ok("Sin mods activos. No se realizó ningún análisis.".into());
    }
    if ids
        .iter()
        .any(|s| !s.parse::<u32>().is_ok_and(|i| i > 0 && i.to_string() == *s))
    {
        return Err("Identificador de mod inválido.".into());
    }
    #[cfg(not(windows))]
    {
        let _ = (exe, isolated);
        return Ok("Defender solo está disponible en Windows.".into());
    }
    #[cfg(windows)]
    {
        let exe = PathBuf::from(exe);
        let root = exe
            .parent()
            .ok_or("Ruta inválida")?
            .join("ShooterGame/Mods/83374");
        if !matches!(root.components().next(), Some(std::path::Component::Prefix(p)) if matches!(p.kind(), std::path::Prefix::Disk(_)))
            || !root.is_absolute()
            || root
                .components()
                .any(|p| matches!(p, std::path::Component::ParentDir))
        {
            return Err("Usa una ruta local absoluta para analizar los mods.".into());
        }
        if !root.exists() {
            return Err(
                "No hay mods locales para analizar. Se bloqueó el inicio con descargas pendientes."
                    .into(),
            );
        }
        for dir in root.ancestors() {
            regular(dir)?;
        }
        let (dir, projects) = (root.clone(), ids.to_vec());
        let count = tokio::task::spawn_blocking(move || inventory(&dir, &projects))
            .await
            .map_err(|e| e.to_string())??;
        defender(&root).await?;
        if isolated {
            sandbox(&root)?;
        }
        Ok(format!(
            "Defender · {count} archivos locales sin alertas. {}",
            if isolated {
                "Apertura de Sandbox solicitada."
            } else {
                "Análisis de los archivos presentes."
            }
        ))
    }
}

pub async fn prepare_launch(exe: &str, ids: &[String]) -> Result<String, String> {
    #[cfg(windows)]
    if !ids.is_empty() {
        super::mod_install::sync(exe, ids).await?;
    }
    verify(exe, ids, false).await
}

#[tauri::command]
pub async fn sync_managed_mods(config: ServerConfig) -> Result<String, String> {
    #[cfg(windows)]
    {
        super::mod_install::sync(&config.paths.ark_exe(), &config.mods.active_mods).await
    }
    #[cfg(not(windows))]
    {
        let _ = config;
        Err("La descarga aislada requiere Windows.".into())
    }
}

#[tauri::command]
pub async fn inspect_local_mods(config: ServerConfig, isolated: bool) -> Result<String, String> {
    verify(&config.paths.ark_exe(), &config.mods.active_mods, isolated).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(windows)]
    #[tokio::test]
    #[ignore = "requires active Microsoft Defender"]
    async fn defender_inert_fixture() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        std::fs::create_dir(&dir).unwrap();
        let file = dir.join("test.txt");
        std::fs::write(&file, b"ASA scanner verification").unwrap();
        let result = defender(&dir).await;
        std::fs::remove_file(file).unwrap();
        std::fs::remove_dir(dir).unwrap();
        result.unwrap();
    }

    #[test]
    fn checks_identity_and_rejects_executable_data() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        let project = dir.join("123_456");
        std::fs::create_dir_all(&project).unwrap();
        let file = project.join("content.pak");
        std::fs::write(&file, b"fixture").unwrap();
        assert_eq!(inventory(&dir, &["123".into()]).unwrap(), 1);
        assert!(inventory(&dir, &["12".into()]).is_err());
        std::fs::write(&file, b"MZ").unwrap();
        assert!(inventory(&dir, &["123".into()]).is_err());
        std::fs::remove_file(&file).unwrap();
        std::fs::remove_dir(project).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}
