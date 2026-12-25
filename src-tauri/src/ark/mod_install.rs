//! Only official, distributable WindowsServer releases can enter managed storage.
use super::{mod_container, mod_guard};
use crate::commands::mods::{read_api_key, HTTP_CLIENT};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
};

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
struct Release {
    project: u32,
    file: u64,
    size: u64,
    sha1: String,
}
async fn metadata(key: &str, path: &str) -> Result<Value, String> {
    if key.is_empty() {
        return Err("Configura la clave de CurseForge.".into());
    }
    let response = HTTP_CLIENT
        .get(format!("https://api.curseforge.com/v1/mods/{path}"))
        .header("x-api-key", key)
        .send()
        .await
        .map_err(|_| "Sin conexión a CurseForge")?;
    if !response.status().is_success() {
        return Err(format!("CurseForge: {}", response.status()));
    }
    let mut body: Value = response
        .json()
        .await
        .map_err(|_| "Respuesta inválida de CurseForge")?;
    Ok(body["data"].take())
}
async fn latest(key: &str, project: u32) -> Result<(Release, String), String> {
    let item = metadata(key, &project.to_string()).await?;
    if item["id"] != project
        || item["gameId"] != 83374
        || item["isAvailable"] != true
        || item["allowModDistribution"] != true
    {
        return Err(format!("Mod {project}: CurseForge no autoriza la distribución externa o el proyecto no está disponible para ASA."));
    }
    let files = metadata(key, &format!("{project}/files?pageSize=50")).await?;
    let file = files
        .as_array()
        .ok_or("Lista de archivos inválida")?
        .iter()
        .filter(|f| {
            let name = f["fileName"].as_str().unwrap_or("").to_ascii_lowercase();
            f["modId"] == project
                && f["gameId"] == 83374
                && f["isAvailable"] == true
                && f["releaseType"] == 1
                && name.contains("-windowsserver")
                && name.ends_with(".zip")
        })
        .max_by_key(|f| f["id"].as_u64())
        .ok_or_else(|| format!("Mod {project}: falta una versión estable para Windows Server"))?;
    let sha1 = file["hashes"]
        .as_array()
        .and_then(|a| a.iter().find(|h| h["algo"] == 1))
        .and_then(|h| h["value"].as_str())
        .filter(|v| v.len() == 40)
        .ok_or("Falta el hash oficial")?
        .to_lowercase();
    Ok((
        Release {
            project,
            file: file["id"].as_u64().ok_or("Falta el ID de archivo")?,
            size: file["fileLength"].as_u64().ok_or("Falta el tamaño")?,
            sha1,
        },
        file["downloadUrl"]
            .as_str()
            .ok_or("Descarga no disponible en CurseForge")?
            .to_owned(),
    ))
}
fn digest_file(path: &Path) -> Result<(String, String), String> {
    let mut input = fs::File::open(path).map_err(|e| e.to_string())?;
    let mut sha1 = sha1_smol::Sha1::new();
    let mut sha256 = Sha256::new();
    let mut buf = [0; 65536];
    loop {
        let n = input.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        sha1.update(&buf[..n]);
        sha256.update(&buf[..n]);
    }
    Ok((
        sha1.digest().to_string(),
        format!("{:x}", sha256.finalize()),
    ))
}
fn unpack(zip: &Path, out: &Path) -> Result<(), String> {
    let mut archive = zip::ZipArchive::new(fs::File::open(zip).map_err(|e| e.to_string())?)
        .map_err(|_| "ZIP inválido")?;
    if archive.is_empty() || archive.len() > 20000 {
        return Err("Número de archivos inválido".into());
    }
    let mut remain = 4u64 * 1024 * 1024 * 1024;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|_| "Error leyendo ZIP")?;
        let name = entry.name().trim_end_matches('/');
        if entry.is_symlink()
            || entry.enclosed_name().is_none()
            || name.contains(['\\', ':', '\0'])
            || name.split('/').any(|part| {
                part.is_empty()
                    || part.ends_with(['.', ' '])
                    || matches!(
                        part.split('.')
                            .next()
                            .unwrap_or("")
                            .to_ascii_uppercase()
                            .as_str(),
                        "NUL" | "PRN" | "CON" | "AUX"
                    )
                    || part.to_ascii_uppercase().starts_with("COM")
                        && part.chars().nth(3).is_some_and(|c| c.is_ascii_digit())
                    || part.to_ascii_uppercase().starts_with("LPT")
                        && part.chars().nth(3).is_some_and(|c| c.is_ascii_digit())
            })
        {
            return Err("Ruta de ZIP no permitida".into());
        }
        let dest = out.join(name);
        if entry.is_dir() {
            fs::create_dir_all(dest).map_err(|e| e.to_string())?;
            continue;
        }
        let size = entry.size();
        remain = remain.checked_sub(size).ok_or("ZIP demasiado grande")?;
        fs::create_dir_all(dest.parent().ok_or("Ruta inválida")?).map_err(|e| e.to_string())?;
        let mut output = fs::File::create_new(&dest).map_err(|e| e.to_string())?;
        if std::io::copy(&mut entry.by_ref().take(size + 1), &mut output)
            .map_err(|e| e.to_string())?
            != size
        {
            return Err("Tamaño extraído incorrecto".into());
        }
    }
    let mut count = 0;
    mod_guard::inspect(out, 0, &mut count)?;
    if count == 0 {
        return Err("Mod vacío".into());
    }
    Ok(())
}
async fn stage(release: &Release, url: String, dir: &Path) -> Result<(), String> {
    let zip = dir.join("transfer.zip");
    let out = dir.join(format!("{}_{}", release.project, release.file));
    let path = zip.clone();
    let size = release.size;
    tokio::task::spawn_blocking(move || mod_container::download(&url, size, &path))
        .await
        .map_err(|e| e.to_string())??;
    let (sha, hash) = digest_file(&zip)?;
    if sha != release.sha1 {
        return Err("El ZIP no coincide con el hash de CurseForge".into());
    }
    mod_guard::defender(&zip).await?;
    log::info!(
        "Defender ZIP OK, proyecto {}, archivo {}, SHA256 {}",
        release.project,
        release.file,
        hash
    );
    #[cfg(test)]
    println!(
        "ZIP verificado {} {} SHA256={hash}",
        release.project, release.file
    );
    fs::create_dir(&out).map_err(|e| e.to_string())?;
    unpack(&zip, &out)?;
    fs::remove_file(&zip).map_err(|e| e.to_string())?;
    mod_guard::defender(&out).await?;
    Ok(())
}

const MANIFEST: &str = ".asa-verified.json";
static LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
#[derive(serde::Serialize, serde::Deserialize)]
struct Installation {
    releases: Vec<Release>,
    files: std::collections::BTreeMap<PathBuf, String>,
}
fn permissions(root: &Path, mode: &str) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let output =
        std::process::Command::new(r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                include_str!("mod_permissions.ps1"),
            ])
            .env("ASA_MOD_ROOT", root)
            .env("ASA_MOD_MODE", mode)
            .creation_flags(0x08000000)
            .output()
            .map_err(|e| e.to_string())?;
    if !output.status.success() {
        #[cfg(test)]
        eprintln!("{}", String::from_utf8_lossy(&output.stderr));
        return Err(format!(
            "No se pudo garantizar el acceso de solo lectura a los mods ({mode})."
        ));
    }
    Ok(())
}
fn hashes(root: &Path) -> Result<std::collections::BTreeMap<PathBuf, String>, String> {
    let mut result = std::collections::BTreeMap::new();
    for entry in walkdir::WalkDir::new(root).follow_links(false) {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if !mod_guard::regular(path)?.is_file() {
            continue;
        }
        let name = path.strip_prefix(root).map_err(|e| e.to_string())?;
        if name != Path::new(MANIFEST) {
            result.insert(name.to_owned(), digest_file(path)?.1);
        }
    }
    Ok(result)
}
fn installed(root: &Path) -> Result<Installation, String> {
    let marker = root.join(MANIFEST);
    if !marker.is_file() {
        return Err("Carpeta Mods externa. Se conserva sin cambios. Usa una instalación limpia para la descarga administrada.".into());
    }
    mod_guard::regular(&marker)?;
    let current: Installation =
        serde_json::from_reader(fs::File::open(marker).map_err(|e| e.to_string())?)
            .map_err(|_| "Registro de mods ilegible")?;
    if current.files.is_empty() || hashes(root)? != current.files {
        return Err("Los archivos de Mods cambiaron desde su análisis. Inicio bloqueado.".into());
    }
    permissions(root, "check")?;
    Ok(current)
}
fn stopped() -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let out = std::process::Command::new(r"C:\Windows\System32\tasklist.exe")
        .args(["/FI", "IMAGENAME eq ArkAscendedServer.exe", "/NH"])
        .creation_flags(0x08000000)
        .output()
        .map_err(|e| e.to_string())?;
    if !out.status.success()
        || String::from_utf8_lossy(&out.stdout)
            .to_ascii_lowercase()
            .contains("arkascendedserver.exe")
    {
        return Err("Detén las instancias de ARK antes de actualizar los mods.".into());
    }
    Ok(())
}
fn local_root(exe: &Path) -> Result<PathBuf, String> {
    let root = exe
        .parent()
        .ok_or("Ruta de servidor inválida")?
        .join("ShooterGame");
    if !matches!(root.components().next(),Some(std::path::Component::Prefix(p)) if matches!(p.kind(),std::path::Prefix::Disk(_)))
        || !root.is_absolute()
        || root
            .components()
            .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err("El servidor requiere una unidad local.".into());
    }
    // A profile may have been created before SteamCMD has installed the engine.
    // Only create the fixed ASA suffix, under an existing local server directory.
    let parts: Vec<_> = root.ancestors().collect();
    for (depth, dir) in parts.iter().enumerate().rev() {
        if depth < 4 && !dir.exists() {
            fs::create_dir(dir).map_err(|e| e.to_string())?;
        }
        if !mod_guard::regular(dir)?.is_dir() {
            return Err("La ruta de instalación no es un directorio.".into());
        }
    }
    Ok(root)
}
async fn deploy(parent: &Path, packages: Vec<(Release, String)>) -> Result<String, String> {
    let live = parent.join("Mods");
    let releases: Vec<_> = packages.iter().map(|(r, _)| r.clone()).collect();
    if releases.is_empty() {
        return Err("No hay mods activos.".into());
    }
    let mut existing = None;
    if live.exists() {
        mod_guard::regular(&live)?;
        if fs::read_dir(&live)
            .map_err(|e| e.to_string())?
            .next()
            .is_some()
        {
            let current = installed(&live)?;
            if current.releases == releases {
                return Ok(format!(
                    "{} mods al día · integridad verificada.",
                    releases.len()
                ));
            }
            existing = Some(current);
        }
    }
    stopped()?;
    let temp = tempfile::Builder::new()
        .prefix(".asa-stage-")
        .tempdir_in(parent)
        .map_err(|e| e.to_string())?;
    let payload = temp.path().join("Mods");
    let content = payload.join("83374");
    fs::create_dir_all(&content).map_err(|e| e.to_string())?;
    for (release, url) in packages {
        if let Some(current) = existing
            .as_ref()
            .filter(|old| old.releases.contains(&release))
        {
            // Reuse only files covered by the verified manifest. Re-hash the
            // copy and scan it again so changing one mod never fetches the rest.
            let folder = format!("{}_{}", release.project, release.file);
            let prefix = Path::new("83374").join(&folder);
            for (path, expected) in &current.files {
                if !path.starts_with(&prefix) {
                    continue;
                }
                let copy = payload.join(path);
                fs::create_dir_all(copy.parent().ok_or("Ruta inválida")?)
                    .map_err(|e| e.to_string())?;
                fs::copy(live.join(path), &copy).map_err(|e| e.to_string())?;
                if digest_file(&copy)?.1 != *expected {
                    return Err("Contenido modificado al copiar.".into());
                }
            }
            mod_guard::defender(&content.join(folder)).await?;
        } else {
            stage(&release, url, &content).await?;
        }
    }
    let mut count = 0;
    mod_guard::inspect(&content, 0, &mut count)?;
    let files = hashes(&payload)?;
    let status = releases
        .iter()
        .map(|r| format!("{} · {}", r.project, r.file))
        .collect::<Vec<_>>()
        .join(", ");
    let record = Installation { releases, files };
    let data = serde_json::to_vec(&record).map_err(|e| e.to_string())?;
    fs::write(payload.join(MANIFEST), data).map_err(|e| e.to_string())?;
    stopped()?;
    permissions(&payload, "seal")?;
    installed(&payload)?;
    let backup = parent.join(format!(".asa-previous-{}", uuid::Uuid::new_v4()));
    let prior = live.exists();
    if prior {
        let managed = live.join(MANIFEST).exists();
        if managed {
            installed(&live)?;
            permissions(&live, "move")?;
        }
        if let Err(e) = fs::rename(&live, &backup) {
            if managed {
                permissions(&live, "seal")?;
            }
            return Err(format!("No se pudo conservar la versión anterior: {e}"));
        }
    }
    if let Err(e) = fs::rename(&payload, &live) {
        if prior {
            fs::rename(&backup, &live)
                .map_err(|err| format!("Restaura {}: {err}", backup.display()))?;
            if live.join(MANIFEST).exists() {
                permissions(&live, "seal")?;
            }
        }
        return Err(format!("No se pudo publicar el contenido analizado: {e}"));
    }
    Ok(format!(
        "Instalación verificada · proyecto y archivo: {status}"
    ))
}

pub async fn sync(exe: &str, ids: &[String]) -> Result<String, String> {
    let _guard = LOCK.lock().await;
    let mut unique = std::collections::BTreeSet::new();
    for id in ids {
        let project = id.parse::<u32>().map_err(|_| "ID de mod inválido")?;
        if project == 0 || project.to_string() != *id || !unique.insert(project) {
            return Err("ID de mod inválido o repetido.".into());
        }
    }
    if unique.is_empty() {
        return Ok("Sin mods activos.".into());
    }
    let appdata = std::env::var_os("APPDATA").ok_or("Falta APPDATA")?;
    let key = read_api_key(&PathBuf::from(appdata).join("ARK ASA Config Manager")).await;
    let mut packages = Vec::new();
    for id in unique {
        packages.push(latest(&key, id).await?)
    }
    let parent = local_root(Path::new(exe))?;
    deploy(&parent, packages).await
}

#[cfg(test)]
#[tokio::test]
#[ignore = "live CurseForge + Windows AppContainer + Defender"]
async fn live_asa_pipeline() {
    let dir = tempfile::tempdir().unwrap();
    let exe = dir
        .path()
        .join("ShooterGame/Binaries/Win64/ArkAscendedServer.exe");
    let parent = &local_root(&exe).unwrap();
    let key = read_api_key(&dir.path().to_owned()).await;
    let (release, url) = latest(&key, 929578).await.unwrap();
    let old = metadata(&key, "929578/files/6623785").await.unwrap();
    let old_url = old["downloadUrl"].as_str().unwrap().to_owned();
    let prior = Release {
        project: 929578,
        file: 6623785,
        size: 74980,
        sha1: "0745906406c8b2c67a805fe8d75c21131114c971".into(),
    };
    let live = parent.join("Mods");
    let result = async {
        println!("{}", deploy(parent, vec![(prior, old_url)]).await?);
        assert!(fs::File::create_new(live.join("83374/unscanned.pak")).is_err());
        let first = installed(&live)?;
        assert!(fs::OpenOptions::new()
            .write(true)
            .open(live.join(first.files.keys().next().unwrap()))
            .is_err());
        println!("Write protection verified");
        let mut invalid = release.clone();
        invalid.sha1 = "0".repeat(40);
        let err = deploy(parent, vec![(invalid, url.clone())])
            .await
            .unwrap_err();
        assert!(err.contains("hash"));
        assert_eq!(installed(&live)?.releases, first.releases);
        println!("Rejected bad hash; previous installation intact");
        println!(
            "{}",
            deploy(parent, vec![(release.clone(), url.clone())]).await?
        );
        assert_eq!(installed(&live)?.releases, vec![release.clone()]);

        println!(
            "{}",
            super::mod_guard::prepare_launch(exe.to_str().unwrap(), &["929578".to_string()])
                .await?
        );
        println!("{}", deploy(parent, vec![(release, url)]).await?);
        assert!(fs::File::create_new(live.join("83374/new.pak")).is_err());
        let file = installed(&live)?.files.into_keys().next().unwrap();
        permissions(&live, "release")?;
        fs::write(live.join(file), b"tamper test").unwrap();
        assert!(installed(&live).is_err());
        println!("Tampering detected");
        Ok::<(), String>(())
    }
    .await;
    permissions(dir.path(), "release").unwrap();
    result.unwrap();
}
