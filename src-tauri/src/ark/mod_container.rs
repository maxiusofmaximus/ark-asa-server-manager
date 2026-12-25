//! Short-lived Windows AppContainer with just InternetClient. No inherited
//! handles, credentials, proxy variables, shell or access grants to the server.
use std::{
    ffi::c_void,
    mem::{size_of, zeroed},
    path::PathBuf,
    ptr::{null, null_mut},
};
use windows_sys::Win32::{
    Foundation::CloseHandle,
    Security::{Isolation::*, *},
    System::Threading::*,
};

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}
struct Profile {
    name: Vec<u16>,
    sid: PSID,
}
impl Drop for Profile {
    fn drop(&mut self) {
        unsafe {
            FreeSid(self.sid);
            if DeleteAppContainerProfile(self.name.as_ptr()) < 0 {
                log::warn!("Unable to remove temporary ASA AppContainer");
            }
        }
    }
}
pub fn download(url: &str, size: u64, dest: &std::path::Path) -> Result<(), String> {
    let u = reqwest::Url::parse(url).map_err(|_| "URL de descarga inválida")?;
    if u.scheme() != "https"
        || !matches!(
            u.host_str(),
            Some("edge.forgecdn.net" | "mediafilez.forgecdn.net" | "media.forgecdn.net")
        )
        || !u.username().is_empty()
        || u.password().is_some()
        || u.port().is_some()
        || !u.path().starts_with("/files/")
        || url.contains(['"', '\\', '\r', '\n', '\0'])
        || size == 0
        || size > 2_147_483_648
    {
        return Err("Descarga no autorizada o tamaño fuera del límite (2 GiB).".into());
    }
    let id = format!("ASA.Mod.{}", uuid::Uuid::new_v4().simple());
    let name = wide(&id);
    let base = PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or("Falta LOCALAPPDATA")?)
        .join("Packages")
        .join(&id)
        .join("LocalState");
    let zip = base.join("download.zip");
    let mut sid = null_mut();
    // SAFETY: Windows owns the SID until FreeSid. The profile outlives the child.
    unsafe {
        let hr = CreateAppContainerProfile(
            name.as_ptr(),
            name.as_ptr(),
            name.as_ptr(),
            null(),
            0,
            &mut sid,
        );
        if hr < 0 {
            return Err(format!("Error de AppContainer {hr:#x}"));
        }
    }
    let profile = Profile { name, sid };
    std::fs::create_dir_all(&base).map_err(|e| e.to_string())?;
    use std::os::windows::process::CommandExt;
    // Grant only this unique container access to its own disposable directory.
    let sid_text = unsafe {
        let s = &*sid.cast::<SID>();
        let mut text = String::from("S-1-15");
        for i in 0..s.SubAuthorityCount {
            text.push_str(&format!("-{}", *GetSidSubAuthority(sid, i.into())));
        }
        text
    };
    for args in [
        ["/grant", &format!("*{sid_text}:(OI)(CI)M")],
        ["/setintegritylevel", "(OI)(CI)L"],
    ] {
        let res = std::process::Command::new(r"C:\Windows\System32\icacls.exe")
            .arg(&base)
            .args(args)
            .creation_flags(0x08000000)
            .output()
            .map_err(|e| e.to_string())?;
        if !res.status.success() {
            return Err("No se pudo preparar el almacenamiento aislado.".into());
        }
    }
    let exe = wide(r"C:\Windows\System32\curl.exe");
    let mut cmd = wide(&format!(
        r#"curl.exe --disable --globoff --silent --fail --proto =https --proto-redir =https --location --max-redirs 3 --connect-timeout 20 --max-time 600 --max-filesize {size} --output "{}" --url "{}""#,
        zip.display(),
        u.as_str()
    ));
    let mut vars = String::new();
    for key in [
        "ALLUSERSPROFILE",
        "APPDATA",
        "HOMEDRIVE",
        "HOMEPATH",
        "LOCALAPPDATA",
        "ProgramData",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "SystemDrive",
        "SystemRoot",
        "TEMP",
        "TMP",
        "USERPROFILE",
        "WINDIR",
    ] {
        if let Ok(v) = std::env::var(key) {
            vars.push_str(&format!("{key}={v}\0"));
        }
    }
    let env = wide(&vars);
    let cwd = wide(base.to_str().ok_or("Ruta no válida")?);
    let mut info: PROCESS_INFORMATION = unsafe { zeroed() };
    // SAFETY: All attribute memory is aligned and held through CreateProcessW.
    // The security capabilities attribute is mandatory; never retry without it.
    unsafe {
        let mut buf = [0usize; 16];
        let mut len = std::mem::size_of_val(&buf) as u32;
        if CreateWellKnownSid(
            WinCapabilityInternetClientSid,
            null_mut(),
            buf.as_mut_ptr().cast(),
            &mut len,
        ) == 0
        {
            return Err("No se pudo restringir la red".into());
        }
        let mut cap = SID_AND_ATTRIBUTES {
            Sid: buf.as_mut_ptr().cast(),
            Attributes: 4,
        };
        let caps = SECURITY_CAPABILITIES {
            AppContainerSid: profile.sid,
            Capabilities: &mut cap,
            CapabilityCount: 1,
            Reserved: 0,
        };
        let mut bytes = 0;
        InitializeProcThreadAttributeList(null_mut(), 1, 0, &mut bytes);
        if bytes == 0 {
            return Err("Error de atributos de aislamiento".into());
        }
        let mut data = vec![0usize; bytes.div_ceil(size_of::<usize>())];
        let mut si: STARTUPINFOEXW = zeroed();
        si.StartupInfo.cb = size_of::<STARTUPINFOEXW>() as u32;
        si.lpAttributeList = data.as_mut_ptr().cast();
        if InitializeProcThreadAttributeList(si.lpAttributeList, 1, 0, &mut bytes) == 0 {
            return Err("Error de aislamiento".into());
        }
        let ok = UpdateProcThreadAttribute(
            si.lpAttributeList,
            0,
            PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES as usize,
            (&caps as *const SECURITY_CAPABILITIES).cast::<c_void>(),
            size_of::<SECURITY_CAPABILITIES>(),
            null_mut(),
            null(),
        ) != 0
            && CreateProcessW(
                exe.as_ptr(),
                cmd.as_mut_ptr(),
                null(),
                null(),
                0,
                EXTENDED_STARTUPINFO_PRESENT | CREATE_NO_WINDOW | CREATE_UNICODE_ENVIRONMENT,
                env.as_ptr().cast(),
                cwd.as_ptr(),
                &si.StartupInfo,
                &mut info,
            ) != 0;
        let error = std::io::Error::last_os_error();
        DeleteProcThreadAttributeList(si.lpAttributeList);
        if !ok {
            return Err(format!("No se pudo iniciar la descarga aislada: {error}"));
        }
        CloseHandle(info.hThread);
        let mut code = 1;
        if WaitForSingleObject(info.hProcess, 615_000) != 0 {
            TerminateProcess(info.hProcess, 1);
            WaitForSingleObject(info.hProcess, 5000);
        } else {
            GetExitCodeProcess(info.hProcess, &mut code);
        }
        CloseHandle(info.hProcess);
        if code != 0 {
            return Err(format!(
                "Descarga de CurseForge en AppContainer fallida (curl {code})."
            ));
        }
    }
    if super::mod_guard::regular(&zip)?.len() != size {
        return Err("Descarga incompleta".into());
    }
    std::fs::copy(zip, dest).map_err(|e| e.to_string())?;
    Ok(())
}
