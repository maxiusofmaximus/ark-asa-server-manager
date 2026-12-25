pub(crate) const LOGIN_ARG: &str = "--start-in-tray";

#[cfg(windows)]
mod windows {
    use super::LOGIN_ARG;
    use std::io::{self, ErrorKind};
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};

    const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    const SETTINGS: &str = r"Software\com.arkasa.configmanager";
    const NAME: &str = "ASA Server Manager";
    const LAST: &str = "StartupCommand";

    fn read(key: &RegKey, name: &str) -> io::Result<Option<String>> {
        match key.get_value(name) {
            Ok(value) => Ok(Some(value)),
            Err(err) if err.kind() == ErrorKind::NotFound => Ok(None),
            Err(err) => Err(err),
        }
    }

    // Only apply the default on the first launch. Removing the login entry
    // outside the manager must also survive subsequent launches.
    fn desired(first: bool, active: bool, choice: Option<bool>) -> bool {
        choice.unwrap_or(first || active)
    }

    pub(super) fn configure(choice: Option<bool>) -> io::Result<bool> {
        let user = RegKey::predef(HKEY_CURRENT_USER);
        let (settings, _) = user.create_subkey(SETTINGS)?;
        let (run, _) = user.create_subkey(RUN)?;
        let previous = read(&settings, LAST)?;
        let current = read(&run, NAME)?;
        let command = format!("\"{}\" {}", std::env::current_exe()?.display(), LOGIN_ARG);
        if current.is_some() && current.as_ref() != Some(&command) && current != previous {
            return Err(io::Error::new(ErrorKind::AlreadyExists,
                "Otra aplicación usa el mismo nombre de inicio. No se cambió su entrada."));
        }
        let enabled = desired(previous.is_none(), current.is_some(), choice);
        if enabled && current.as_ref() != Some(&command) {
            if command.encode_utf16().count() > 260 {
                return Err(io::Error::new(ErrorKind::InvalidInput, "La ruta del gestor es demasiado larga para el inicio de Windows."));
            }
            run.set_value(NAME, &command)?;
        } else if !enabled && current.is_some() {
            run.delete_value(NAME)?;
        }
        if previous.as_ref() != Some(&command) {
            settings.set_value(LAST, &command)?;
        }
        Ok(read(&run, NAME)?.as_ref() == Some(&command))
    }

    #[test]
    fn startup_defaults_on_once_and_respects_subsequent_changes() {
        assert!(desired(true, false, None));
        assert!(desired(false, true, None));
        assert!(!desired(false, false, None));
        assert!(!desired(false, true, Some(false)));
        assert!(desired(false, false, Some(true)));
    }
}

pub(crate) fn initialize() -> Result<(), String> {
    #[cfg(windows)]
    windows::configure(None).map_err(|err| err.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn windows_startup(enabled: Option<bool>) -> Result<Option<bool>, String> {
    #[cfg(windows)]
    return windows::configure(enabled).map(Some).map_err(|err| err.to_string());
    #[cfg(not(windows))]
    {
        let _ = enabled;
        Ok(None)
    }
}
