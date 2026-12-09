use std::sync::{Arc, Mutex};
use serde::Serialize;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioSession {
    pub device_id: String,
    pub device_name: String,
    pub session_id: String,
    pub process_id: u32,
    pub name: String,
    pub active: bool,
    pub peak: f32,
    pub volume: f32,
    pub muted: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioSnapshot {
    pub sessions: Vec<AudioSession>,
    pub warnings: Vec<String>,
    pub can_restore: bool,
}

#[derive(Clone)]
struct MuteRestore {
    device_id: String,
    session_id: String,
    previous: bool,
    applied: bool,
}

#[derive(Default)]
pub struct MixerState {
    restore: Arc<Mutex<Vec<MuteRestore>>>,
}

#[cfg(target_os = "windows")]
mod platform {
    use super::*;
    use windows::core::{Interface, PCWSTR, PWSTR};
    use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::Media::Audio::*;
    use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
    use windows::Win32::System::Com::*;
    use windows::Win32::System::Com::StructuredStorage::{PropVariantClear, PropVariantToStringAlloc};
    use windows::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use std::collections::HashMap;

    struct ComGuard;
    impl ComGuard {
        fn new() -> Result<Self, String> {
            unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok().map_err(|error| error.to_string())?; }
            Ok(Self)
        }
    }
    impl Drop for ComGuard {
        fn drop(&mut self) { unsafe { CoUninitialize(); } }
    }

    struct LiveSession {
        info: AudioSession,
        control: ISimpleAudioVolume,
    }

    fn take_string(value: PWSTR) -> String {
        if value.0.is_null() { return String::new(); }
        unsafe {
            let text = value.to_string().unwrap_or_default();
            CoTaskMemFree(Some(value.0 as _));
            text
        }
    }

    fn process_parents() -> HashMap<u32, (u32, String)> {
        let mut processes = HashMap::new();
        unsafe {
            let Ok(handle) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return processes; };
            let mut entry = PROCESSENTRY32W::default();
            entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
            if Process32FirstW(handle, &mut entry).is_ok() {
                loop {
                    let length = entry.szExeFile.iter().position(|value| *value == 0).unwrap_or(entry.szExeFile.len());
                    let name = String::from_utf16_lossy(&entry.szExeFile[..length]);
                    processes.insert(entry.th32ProcessID, (entry.th32ParentProcessID, name));
                    if Process32NextW(handle, &mut entry).is_err() { break; }
                }
            }
            let _ = CloseHandle(handle);
        }
        processes
    }

    fn process_name(pid: u32, processes: &HashMap<u32, (u32, String)>) -> String {
        let mut current = pid;
        for _ in 0..8 {
            let Some((parent, name)) = processes.get(&current) else { break; };
            if !name.eq_ignore_ascii_case("msedgewebview2.exe") {
                return std::path::Path::new(name).file_stem().map(|stem| stem.to_string_lossy().into_owned()).unwrap_or_else(|| name.clone());
            }
            current = *parent;
        }
        unsafe {
            let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return format!("应用 {pid}"); };
            let mut buffer = vec![0u16; 32768];
            let mut length = buffer.len() as u32;
            let result = QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(buffer.as_mut_ptr()), &mut length);
            let _ = CloseHandle(handle);
            if result.is_err() { return format!("应用 {pid}"); }
            let path = String::from_utf16_lossy(&buffer[..length as usize]);
            std::path::Path::new(&path).file_stem().map(|name| name.to_string_lossy().into_owned()).unwrap_or_else(|| format!("应用 {pid}"))
        }
    }

    fn device_name(device: &IMMDevice) -> String {
        unsafe {
            let result = device.OpenPropertyStore(STGM_READ).and_then(|store| store.GetValue(&PKEY_Device_FriendlyName));
            let Ok(mut value) = result else { return "音频输出设备".into(); };
            let name = PropVariantToStringAlloc(&value).map(take_string).unwrap_or_else(|_| "音频输出设备".into());
            let _ = PropVariantClear(&mut value);
            name
        }
    }

    fn read_device(device: &IMMDevice, processes: &HashMap<u32, (u32, String)>) -> windows::core::Result<Vec<LiveSession>> {
        unsafe {
            let device_id = take_string(device.GetId()?);
            let device_name = device_name(device);
            let manager: IAudioSessionManager2 = device.Activate(CLSCTX_ALL, None)?;
            let sessions = manager.GetSessionEnumerator()?;
            let mut result = Vec::new();
            for index in 0..sessions.GetCount()? {
                let control = sessions.GetSession(index)?;
                let extended: IAudioSessionControl2 = control.cast()?;
                let state = control.GetState()?;
                if state == AudioSessionStateExpired { continue; }
                let volume: ISimpleAudioVolume = control.cast()?;
                let pid = extended.GetProcessId().unwrap_or(0);
                let display_name = control.GetDisplayName().map(take_string).unwrap_or_default();
                let name = if extended.IsSystemSoundsSession().0 == 0 { "系统提示音".into() }
                    else if !display_name.is_empty() && !display_name.starts_with('@') { display_name }
                    else { process_name(pid, processes) };
                let peak = control.cast::<IAudioMeterInformation>().and_then(|meter| meter.GetPeakValue()).unwrap_or(0.0);
                result.push(LiveSession {
                    info: AudioSession {
                        device_id: device_id.clone(), device_name: device_name.clone(),
                        session_id: take_string(extended.GetSessionInstanceIdentifier()?),
                        process_id: pid, name, active: state == AudioSessionStateActive,
                        peak, volume: volume.GetMasterVolume()?, muted: volume.GetMute()?.as_bool(),
                    },
                    control: volume,
                });
            }
            Ok(result)
        }
    }

    fn enumerate() -> Result<(Vec<LiveSession>, Vec<String>), String> {
        unsafe {
            let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(|error| error.to_string())?;
            let devices = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE).map_err(|error| error.to_string())?;
            let mut sessions = Vec::new();
            let mut warnings = Vec::new();
            let processes = process_parents();
            for index in 0..devices.GetCount().map_err(|error| error.to_string())? {
                let device = devices.Item(index).map_err(|error| error.to_string())?;
                match read_device(&device, &processes) {
                    Ok(mut items) => sessions.append(&mut items),
                    Err(_) => warnings.push(format!("暂时无法读取 {}", device_name(&device))),
                }
            }
            Ok((sessions, warnings))
        }
    }

    fn matches(session: &AudioSession, device_id: &str, session_id: &str) -> bool {
        session.device_id == device_id && session.session_id == session_id
    }

    pub fn snapshot(restore: &Mutex<Vec<MuteRestore>>) -> Result<AudioSnapshot, String> {
        let _com = ComGuard::new()?;
        let (sessions, warnings) = enumerate()?;
        let can_restore = !restore.lock().map_err(|_| "声音状态暂不可用")?.is_empty();
        Ok(AudioSnapshot { sessions: sessions.into_iter().map(|session| session.info).collect(), warnings, can_restore })
    }

    pub fn set(restore: &Mutex<Vec<MuteRestore>>, device_id: &str, session_id: &str, volume: Option<f32>, muted: Option<bool>) -> Result<(), String> {
        if volume.is_some_and(|value| !value.is_finite() || !(0.0..=1.0).contains(&value)) { return Err("音量必须在 0% 到 100% 之间".into()); }
        let _com = ComGuard::new()?;
        let mut saved = restore.lock().map_err(|_| "声音状态暂不可用")?;
        let (sessions, _) = enumerate()?;
        let session = sessions.iter().find(|session| matches(&session.info, device_id, session_id)).ok_or("这个声音会话已结束，请刷新列表")?;
        unsafe {
            if let Some(value) = volume { session.control.SetMasterVolume(value, std::ptr::null()).map_err(|error| error.to_string())?; }
            if let Some(value) = muted {
                if let Err(error) = session.control.SetMute(value, std::ptr::null()) {
                    let _ = session.control.SetMasterVolume(session.info.volume, std::ptr::null());
                    return Err(error.to_string());
                }
            }
        }
        if muted.is_some() { saved.retain(|setting| !matches(&session.info, &setting.device_id, &setting.session_id)); }
        Ok(())
    }

    pub fn solo(restore: &Mutex<Vec<MuteRestore>>, device_id: &str, session_id: &str) -> Result<(), String> {
        let _com = ComGuard::new()?;
        let mut saved = restore.lock().map_err(|_| "声音状态暂不可用")?;
        let (sessions, warnings) = enumerate()?;
        if !warnings.is_empty() { return Err("有输出设备暂不可读取，请刷新后重试".into()); }
        if !sessions.iter().any(|session| matches(&session.info, device_id, session_id)) { return Err("这个声音会话已结束，请刷新列表".into()); }
        let mut next_restore = Vec::new();
        let mut changed: Vec<&LiveSession> = Vec::new();
        for session in &sessions {
            let desired = !matches(&session.info, device_id, session_id);
            let previous = saved.iter().find(|setting| matches(&session.info, &setting.device_id, &setting.session_id)).map(|setting| setting.previous).unwrap_or(session.info.muted);
            if previous != desired { next_restore.push(MuteRestore { device_id: session.info.device_id.clone(), session_id: session.info.session_id.clone(), previous, applied: desired }); }
            if desired == session.info.muted { continue; }
            if let Err(error) = unsafe { session.control.SetMute(desired, std::ptr::null()) } {
                for original in changed { unsafe { let _ = original.control.SetMute(original.info.muted, std::ptr::null()); } }
                return Err(error.to_string());
            }
            changed.push(session);
        }
        *saved = next_restore;
        Ok(())
    }

    pub fn restore(restore: &Mutex<Vec<MuteRestore>>) -> Result<(), String> {
        let _com = ComGuard::new()?;
        let mut saved = restore.lock().map_err(|_| "声音状态暂不可用")?;
        let (sessions, warnings) = enumerate()?;
        let mut failed = Vec::new();
        for setting in saved.iter() {
            let Some(session) = sessions.iter().find(|session| matches(&session.info, &setting.device_id, &setting.session_id)) else {
                if !warnings.is_empty() { failed.push(setting.clone()); }
                continue;
            };
            unsafe {
                if session.control.GetMute().map_err(|error| error.to_string())?.as_bool() != setting.applied { continue; }
                if session.control.SetMute(setting.previous, std::ptr::null()).is_err() { failed.push(setting.clone()); }
            }
        }
        *saved = failed;
        if saved.is_empty() { Ok(()) } else { Err("部分声音暂时无法恢复，请重试".into()) }
    }
}

#[tauri::command]
pub async fn list_audio_sessions(state: tauri::State<'_, MixerState>) -> Result<AudioSnapshot, String> {
    let restore = state.restore.clone();
    tauri::async_runtime::spawn_blocking(move || inspect_with_state(&restore)).await.map_err(|error| error.to_string())?
}

fn inspect_with_state(restore: &Mutex<Vec<MuteRestore>>) -> Result<AudioSnapshot, String> {
    #[cfg(target_os = "windows")]
    { platform::snapshot(restore) }
    #[cfg(not(target_os = "windows"))]
    { let _ = restore; Err("系统声音管理目前支持 Windows 桌面版".into()) }
}

pub fn inspect() -> Result<AudioSnapshot, String> { inspect_with_state(&Mutex::new(Vec::new())) }

#[tauri::command]
pub async fn set_audio_session(state: tauri::State<'_, MixerState>, device_id: String, session_id: String, volume: Option<f32>, muted: Option<bool>) -> Result<(), String> {
    let restore = state.restore.clone();
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        { platform::set(&restore, &device_id, &session_id, volume, muted) }
        #[cfg(not(target_os = "windows"))]
        { let _ = (restore, device_id, session_id, volume, muted); Err("系统声音管理目前支持 Windows 桌面版".into()) }
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn solo_audio_session(state: tauri::State<'_, MixerState>, device_id: String, session_id: String) -> Result<(), String> {
    let restore = state.restore.clone();
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        { platform::solo(&restore, &device_id, &session_id) }
        #[cfg(not(target_os = "windows"))]
        { let _ = (restore, device_id, session_id); Err("系统声音管理目前支持 Windows 桌面版".into()) }
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn restore_audio_sessions(state: tauri::State<'_, MixerState>) -> Result<(), String> {
    let restore = state.restore.clone();
    tauri::async_runtime::spawn_blocking(move || restore_now(&restore)).await.map_err(|error| error.to_string())?
}

fn restore_now(restore: &Mutex<Vec<MuteRestore>>) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    { platform::restore(restore) }
    #[cfg(not(target_os = "windows"))]
    { let _ = restore; Ok(()) }
}

pub fn restore_on_exit(state: &MixerState) {
    if state.restore.lock().map(|settings| settings.is_empty()).unwrap_or(false) { return; }
    let restore = state.restore.clone();
    let _ = std::thread::spawn(move || restore_now(&restore)).join();
}
