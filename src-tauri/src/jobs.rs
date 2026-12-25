use crate::models::{FinishPayload, LogPayload, ProgressPayload};
use crate::tools::find_binary;
use std::collections::{HashMap, HashSet};
use std::io::{BufReader, Read};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::LazyLock;
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

/// Per-task child process tracking. A single global PID + cancel flag races
/// when a main job overlaps background work: cancelling could kill the wrong
/// process or clear another task's flag. Each spawned job registers here with
/// its own PID slot and cancellation flag instead.
struct JobState {
    pid: Option<u32>,
    foreground: bool,
    cancelled: Arc<AtomicBool>,
}

static RUNNING_JOBS: LazyLock<Mutex<HashMap<u64, JobState>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
static FOREGROUND_JOB: Mutex<Option<u64>> = Mutex::new(None);
static NEXT_JOB_ID: AtomicU64 = AtomicU64::new(1);

/// Registers a job and returns its id plus its private cancellation flag.
/// Foreground jobs (ffmpeg / yt-dlp / image-ai) occupy the foreground slot
/// and are the only ones affected by user cancellation; background helper
/// tasks never register, so they can neither be killed by Cancel nor disturb
/// main-job state.
fn register_job_exclusive(foreground: bool) -> Result<(u64, Arc<AtomicBool>), String> {
    let mut jobs = RUNNING_JOBS.lock().unwrap();
    let mut fg = FOREGROUND_JOB.lock().unwrap();
    if foreground && fg.is_some() {
        return Err("A foreground job is already running. Cancel it before starting another.".into());
    }
    let id = NEXT_JOB_ID.fetch_add(1, Ordering::SeqCst);
    let cancelled = Arc::new(AtomicBool::new(false));
    jobs.insert(
        id,
        JobState {
            pid: None,
            foreground,
            cancelled: cancelled.clone(),
        },
    );
    if foreground {
        *fg = Some(id);
    }
    Ok((id, cancelled))
}

fn set_job_pid(id: u64, pid: u32) {
    if let Some(job) = RUNNING_JOBS.lock().unwrap().get_mut(&id) {
        job.pid = Some(pid);
    }
}

/// Unregisters a finished job. Only clears the foreground slot when it still
/// points at this job, so a newer job is never disturbed by a stale thread.
fn finish_job(id: u64) {
    RUNNING_JOBS.lock().unwrap().remove(&id);
    let mut fg = FOREGROUND_JOB.lock().unwrap();
    if *fg == Some(id) {
        *fg = None;
    }
}

fn kill_pid(pid: u32) {
    #[cfg(windows)]
    {
        let _ = Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/F", "/T"])
            .creation_flags(0x08000000)
            .output();
    }
    #[cfg(not(windows))]
    {
        let _ = Command::new("kill").args(["-9", &pid.to_string()]).output();
    }
}

/// Marks every foreground job cancelled and kills its process. Background
/// helper tasks (thumbnails, probes) are deliberately left running.
fn cancel_foreground_jobs() {
    let pids: Vec<u32> = {
        let mut jobs = RUNNING_JOBS.lock().unwrap();
        let mut pids = Vec::new();
        for job in jobs.values_mut() {
            if job.foreground {
                job.cancelled.store(true, Ordering::SeqCst);
                if let Some(pid) = job.pid.take() {
                    pids.push(pid);
                }
            }
        }
        pids
    };
    for pid in pids {
        kill_pid(pid);
    }
}

/// Marks and kills every tracked job. Used only for forced app exit.
fn kill_all_jobs() {
    let pids: Vec<u32> = {
        let mut jobs = RUNNING_JOBS.lock().unwrap();
        let mut pids = Vec::new();
        for job in jobs.values_mut() {
            job.cancelled.store(true, Ordering::SeqCst);
            if let Some(pid) = job.pid.take() {
                pids.push(pid);
            }
        }
        pids
    };
    for pid in pids {
        kill_pid(pid);
    }
    *FOREGROUND_JOB.lock().unwrap() = None;
}

pub fn is_foreground_job_active() -> bool {
    FOREGROUND_JOB.lock().unwrap().is_some()
}

#[tauri::command]
pub fn cancel_ffmpeg() -> Result<(), String> {
    cancel_foreground_jobs();
    Ok(())
}

#[tauri::command]
pub fn cancel_job() -> Result<(), String> {
    cancel_ffmpeg()
}

fn strip_ansi_codes(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_escape = false;
    for c in s.chars() {
        if c == '\x1b' {
            in_escape = true;
        } else if in_escape {
            if c.is_ascii_alphabetic() {
                in_escape = false;
            }
        } else {
            out.push(c);
        }
    }
    out
}

fn extract_kv_value(line: &str, key: &str) -> Option<String> {
    if let Some(idx) = line.find(key) {
        let after_key = &line[idx + key.len()..];
        let trimmed = after_key.trim_start();
        let end = trimmed.find(|c: char| c.is_whitespace()).unwrap_or(trimmed.len());
        let val = trimmed[..end].trim();
        if !val.is_empty() && val != "N/A" {
            return Some(val.to_string());
        }
    }
    None
}

fn parse_duration_from_str(s: &str) -> Option<f64> {
    let target = if let Some(idx) = s.find("Duration: ") {
        let sub = &s[idx + 10..];
        let end = sub.find(',').unwrap_or(sub.len());
        sub[..end].trim()
    } else {
        s.trim()
    };
    if target.is_empty() || target == "N/A" {
        return None;
    }
    let parts: Vec<&str> = target.split(':').collect();
    if parts.len() == 3 {
        let h = parts[0].trim().parse::<f64>().ok()?;
        let m = parts[1].trim().parse::<f64>().ok()?;
        let s = parts[2].trim().parse::<f64>().ok()?;
        Some(h * 3600.0 + m * 60.0 + s)
    } else if parts.len() == 2 {
        let m = parts[0].trim().parse::<f64>().ok()?;
        let s = parts[1].trim().parse::<f64>().ok()?;
        Some(m * 60.0 + s)
    } else if let Ok(sec) = target.parse::<f64>() {
        Some(sec)
    } else {
        None
    }
}

fn format_seconds_to_hms(sec: f64) -> String {
    let s_total = sec.round() as u64;
    let h = s_total / 3600;
    let m = (s_total % 3600) / 60;
    let s = s_total % 60;
    if h > 0 {
        format!("{:02}:{:02}:{:02}", h, m, s)
    } else {
        format!("00:{:02}:{:02}", m, s)
    }
}

fn stream_lines<R: Read + Send + 'static, F: FnMut(String) + Send + 'static>(
    reader: R,
    cancel: Arc<AtomicBool>,
    mut on_line: F,
) {
    let mut buf = BufReader::new(reader);
    let mut line_bytes = Vec::new();
    let mut byte = [0u8; 1];

    while let Ok(n) = buf.read(&mut byte) {
        if n == 0 {
            break;
        }
        if cancel.load(Ordering::SeqCst) {
            break;
        }
        let b = byte[0];
        if b == b'\n' || b == b'\r' {
            if !line_bytes.is_empty() {
                if let Ok(s) = String::from_utf8(line_bytes.clone()) {
                    let cleaned = strip_ansi_codes(&s);
                    let trimmed = cleaned.trim();
                    if !trimmed.is_empty() {
                        on_line(trimmed.to_string());
                    }
                }
                line_bytes.clear();
            }
        } else {
            line_bytes.push(b);
        }
    }
    if !line_bytes.is_empty() {
        if let Ok(s) = String::from_utf8(line_bytes) {
            let cleaned = strip_ansi_codes(&s);
            let trimmed = cleaned.trim();
            if !trimmed.is_empty() {
                on_line(trimmed.to_string());
            }
        }
    }
}

fn is_hardware_acceleration_failure(line: &str) -> bool {
    let lower = line.to_lowercase();
    lower.contains("initializeencoder failed")
        || lower.contains("error creating a mfx session")
        || lower.contains("mfx implementation is not supported")
        || lower.contains("dll amfrt64.dll failed to open")
        || lower.contains("failed to create  hardware device context")
        || lower.contains("failed to create hardware device context")
        || lower.contains("cannot load nvcuda.dll")
        || lower.contains("device creation failed")
        || lower.contains("failed to initialize amf")
        || lower.contains("selected hardware device not found")
        || lower.contains("hardware acceleration failed")
        || lower.contains("device setup failed for decoder on input")
        || lower.contains("no nvenc capable devices found")
        || lower.contains("no capable devices found")
        || lower.contains("driver does not support the required nvenc api version")
        || lower.contains("error while opening encoder")
}

fn uses_hardware_acceleration(args: &[String]) -> bool {
    args.iter().any(|arg| {
        arg == "-hwaccel"
            || arg.ends_with("_nvenc")
            || arg.ends_with("_qsv")
            || arg.ends_with("_amf")
            || arg.ends_with("_videotoolbox")
            || arg.ends_with("_d3d12va")
    })
}

fn convert_args_to_cpu_fallback(args: &[String]) -> Vec<String> {
    let mut fallback = Vec::new();
    let mut skip_next = false;
    let mut i = 0;

    while i < args.len() {
        if skip_next {
            skip_next = false;
            i += 1;
            continue;
        }

        let arg = &args[i];

        // 1. Remove -hwaccel and its argument
        if arg == "-hwaccel" {
            skip_next = true;
            i += 1;
            continue;
        }

        // 2. Map video encoders to software CPU encoders
        if arg == "-c:v" && i + 1 < args.len() {
            let enc = &args[i + 1];
            let cpu_enc = if enc.contains("h264_") {
                "libx264"
            } else if enc.contains("hevc_") {
                "libx265"
            } else if enc.contains("av1_") {
                "libsvtav1"
            } else if enc.contains("vp9_") {
                "libvpx-vp9"
            } else {
                enc.as_str()
            };
            fallback.push("-c:v".to_string());
            fallback.push(cpu_enc.to_string());
            i += 2;
            continue;
        }

        // 3. Convert NVENC/QSV quality parameters (-cq, -global_quality) to -crf
        if arg == "-cq" || arg == "-global_quality" {
            fallback.push("-crf".to_string());
            if i + 1 < args.len() {
                fallback.push(args[i + 1].clone());
                i += 2;
                continue;
            }
        }

        // 4. Clean AMF rate control flags (-rc cqp -qp_i <val> -qp_p <val>)
        if arg == "-rc" && i + 1 < args.len() && args[i + 1] == "cqp" {
            i += 2;
            continue;
        }
        if arg == "-qp_i" && i + 1 < args.len() {
            fallback.push("-crf".to_string());
            fallback.push(args[i + 1].clone());
            i += 2;
            continue;
        }
        if arg == "-qp_p" && i + 1 < args.len() {
            i += 2;
            continue;
        }

        // 5. Convert NVENC presets (p1..p7) to libx264/libx265 presets
        if arg == "-preset" && i + 1 < args.len() {
            let p = &args[i + 1];
            if p.starts_with('p') && p.len() == 2 && p[1..].chars().all(|c| c.is_ascii_digit()) {
                let mapped_p = match p.as_str() {
                    "p1" => "ultrafast",
                    "p2" => "veryfast",
                    "p3" => "fast",
                    "p6" | "p7" => "slow",
                    _ => "medium",
                };
                fallback.push("-preset".to_string());
                fallback.push(mapped_p.to_string());
                i += 2;
                continue;
            }
        }

        fallback.push(arg.clone());
        i += 1;
    }

    fallback
}

fn run_ffmpeg_process(
    app: &tauri::AppHandle,
    ffmpeg_bin: &str,
    args: &[String],
    job_id: u64,
    job_key: &str,
    job_cancelled: &Arc<AtomicBool>,
    dur_state: &Arc<Mutex<f64>>,
    had_hw_failure: &Arc<AtomicBool>,
) -> Result<std::process::ExitStatus, String> {
    let mut child_cmd = Command::new(ffmpeg_bin);
    child_cmd.args(args);
    child_cmd.stdout(Stdio::piped());
    child_cmd.stderr(Stdio::piped());

    #[cfg(windows)]
    child_cmd.creation_flags(0x08000000);

    let mut child = child_cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn ffmpeg: {}", e))?;
    set_job_pid(job_id, child.id());

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let app_out = app.clone();
    let cancel_out = job_cancelled.clone();
    let job_key_out = job_key.to_string();
    let out_handle = std::thread::spawn(move || {
        if let Some(out) = stdout {
            let cancel_line = cancel_out.clone();
            stream_lines(out, cancel_out, move |line| {
                if cancel_line.load(Ordering::SeqCst) {
                    return;
                }
                let _ = app_out.emit("ffmpeg-log", LogPayload {
                    job_id: Some(job_key_out.clone()),
                    line,
                });
            });
        }
    });

    let app_err = app.clone();
    let cancel_err = job_cancelled.clone();
    let dur_clone = dur_state.clone();
    let hw_fail = had_hw_failure.clone();
    let job_key_err = job_key.to_string();

    let err_handle = std::thread::spawn(move || {
        if let Some(err) = stderr {
            let cancel_line = cancel_err.clone();
            stream_lines(err, cancel_err, move |line| {
                if cancel_line.load(Ordering::SeqCst) {
                    return;
                }

                if is_hardware_acceleration_failure(&line) {
                    hw_fail.store(true, Ordering::SeqCst);
                }

                if line.contains("Duration:") {
                    if let Some(d) = parse_duration_from_str(&line) {
                        let mut guard = dur_clone.lock().unwrap();
                        if *guard == 0.0 {
                            *guard = d;
                        }
                    }
                }

                if line.contains("time=") {
                    let time_str = extract_kv_value(&line, "time=")
                        .unwrap_or_else(|| "00:00:00".into());
                    let fps = extract_kv_value(&line, "fps=").unwrap_or_else(|| "0".into());
                    let speed = extract_kv_value(&line, "speed=").unwrap_or_else(|| "0x".into());
                    let bitrate = extract_kv_value(&line, "bitrate=")
                        .unwrap_or_else(|| "0 kbits/s".into());

                    let cur_sec = parse_duration_from_str(&time_str).unwrap_or(0.0);
                    let tot = *dur_clone.lock().unwrap();
                    let pct = if tot > 0.0 {
                        ((cur_sec / tot) * 100.0).clamp(0.0, 100.0) as u32
                    } else {
                        0
                    };

                    let eta_str = if tot > 0.0 && cur_sec > 0.0 {
                        let rem_sec = (tot - cur_sec).max(0.0);
                        Some(format_seconds_to_hms(rem_sec))
                    } else {
                        None
                    };

                    let _ = app_err.emit(
                        "ffmpeg-progress",
                        ProgressPayload {
                            job_id: Some(job_key_err.clone()),
                            time: time_str,
                            eta: eta_str,
                            fps,
                            speed,
                            bitrate,
                            pct,
                            playlist_item: None,
                            playlist_total: None,
                            current_item_title: None,
                        },
                    );
                }

                let _ = app_err.emit("ffmpeg-log", LogPayload {
                    job_id: Some(job_key_err.clone()),
                    line,
                });
            });
        }
    });

    let status = child
        .wait()
        .map_err(|e| format!("Failed to wait for ffmpeg: {}", e));
    let _ = out_handle.join();
    let _ = err_handle.join();
    status
}

#[tauri::command]
pub fn execute_ffmpeg(
    app: tauri::AppHandle,
    args: Vec<String>,
    total_duration: Option<f64>,
    duration_seconds: Option<f64>,
    ffmpeg_path: Option<String>,
    job_id: Option<String>,
    cleanup_paths: Option<Vec<String>>,
) -> Result<String, String> {
    let (internal_id, job_cancelled) = register_job_exclusive(true)?;
    let job_key = job_id.unwrap_or_else(|| internal_id.to_string());
    let job_key_ret = job_key.clone();

    std::thread::spawn(move || {
        let ffmpeg_bin = ffmpeg_path
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty() && p != "ffmpeg (System PATH)")
            .unwrap_or_else(|| find_binary("ffmpeg"));
        let dur_hint = duration_seconds.or(total_duration).unwrap_or(0.0);
        let dur_state = Arc::new(Mutex::new(dur_hint));
        let had_hw_failure = Arc::new(AtomicBool::new(false));
        let inferred_output = args
            .last()
            .filter(|s| !s.starts_with('-') && *s != "pipe:1" && !s.is_empty())
            .cloned();

        let mut status = run_ffmpeg_process(
            &app,
            &ffmpeg_bin,
            &args,
            internal_id,
            &job_key,
            &job_cancelled,
            &dur_state,
            &had_hw_failure,
        );

        let was_cancelled = job_cancelled.load(Ordering::SeqCst);
        let hw_failed = had_hw_failure.load(Ordering::SeqCst);
        let is_err = status.as_ref().map(|s| !s.success()).unwrap_or(true);

        let mut used_fallback = false;

        if !was_cancelled && is_err && hw_failed && uses_hardware_acceleration(&args) {
            let fallback_args = convert_args_to_cpu_fallback(&args);
            let _ = app.emit(
                "ffmpeg-log",
                LogPayload {
                    job_id: Some(job_key.clone()),
                    line: "[AnEdiKit] Hardware encoder initialization failed. Automatically falling back to CPU software encoding (libx264/libx265)...".to_string(),
                },
            );

            let dummy_hw_fail = Arc::new(AtomicBool::new(false));
            status = run_ffmpeg_process(
                &app,
                &ffmpeg_bin,
                &fallback_args,
                internal_id,
                &job_key,
                &job_cancelled,
                &dur_state,
                &dummy_hw_fail,
            );
            used_fallback = true;
        }

        if let Some(paths) = cleanup_paths {
            for p in paths {
                let _ = std::fs::remove_file(p);
            }
        }

        finish_job(internal_id);

        let final_cancelled = job_cancelled.load(Ordering::SeqCst);
        match status {
            Ok(s) => {
                let code = s.code().unwrap_or(0);
                let ok = !final_cancelled && s.success();
                let _ = app.emit(
                    "ffmpeg-finished",
                    FinishPayload {
                        job_id: Some(job_key.clone()),
                        success: ok,
                        exit_code: if final_cancelled { -999 } else { code },
                        message: if final_cancelled {
                            "Operation cancelled by user".into()
                        } else if s.success() {
                            if used_fallback {
                                "Operation completed successfully (CPU fallback)".into()
                            } else {
                                "Operation completed successfully".into()
                            }
                        } else {
                            format!("ffmpeg exited with code {}", code)
                        },
                        output_path: if ok { inferred_output } else { None },
                        cancelled: final_cancelled,
                        result_json: None,
                    },
                );
            }
            Err(e) => {
                let _ = app.emit(
                    "ffmpeg-finished",
                    FinishPayload {
                        job_id: Some(job_key.clone()),
                        success: false,
                        exit_code: -1,
                        message: e,
                        output_path: None,
                        cancelled: final_cancelled,
                        result_json: None,
                    },
                );
            }
        }
    });

    Ok(job_key_ret)
}

#[tauri::command]
pub fn execute_ytdlp(
    app: tauri::AppHandle,
    args: Vec<String>,
    job_id: Option<String>,
) -> Result<String, String> {
    let (internal_id, job_cancelled) = register_job_exclusive(true)?;
    let job_key = job_id.unwrap_or_else(|| internal_id.to_string());
    let job_key_ret = job_key.clone();

    std::thread::spawn(move || {
        let ytdlp_bin = find_binary("yt-dlp");
        let ffmpeg_bin = find_binary("ffmpeg");
        let mut final_args = args.clone();
        crate::tools::resolve_ytdlp_cookie_args(&mut final_args);

        let is_playlist = final_args.iter().any(|a| a == "--yes-playlist");
        let ignore_errors = final_args
            .iter()
            .any(|a| a == "-i" || a == "--ignore-errors");
        let skip_download = final_args.iter().any(|a| a == "--skip-download");

        // Ensure parent directory exists for --download-archive if supplied.
        for pair in final_args.windows(2) {
            if pair[0] == "--download-archive" {
                if let Some(parent) = std::path::Path::new(&pair[1]).parent() {
                    if !parent.as_os_str().is_empty() {
                        let _ = std::fs::create_dir_all(parent);
                    }
                }
                break;
            }
        }

        if let Some(p) = std::path::Path::new(&ffmpeg_bin).parent() {
            final_args.push("--ffmpeg-location".to_string());
            final_args.push(p.to_string_lossy().to_string());
        }

        if !final_args.iter().any(|a| a == "--no-quiet") {
            final_args.push("--no-quiet".to_string());
        }
        if !final_args.iter().any(|a| a == "--newline") {
            final_args.push("--newline".to_string());
        }
        if !skip_download && !final_args.iter().any(|a| a == "--no-simulate") {
            final_args.push("--no-simulate".to_string());
        }
        if is_playlist && !skip_download {
            final_args.push("--print".to_string());
            final_args.push(
                "pre_process:ANEDIKIT_ITEM:%(playlist_index|NA)s|%(id)s|%(title)s".to_string(),
            );
        }

        final_args.push("--print".to_string());
        final_args.push("after_move:filepath:%(filepath)s".to_string());

        let mut child_cmd = Command::new(&ytdlp_bin);
        crate::tools::configure_ytdlp_env(&mut child_cmd);
        child_cmd.args(&final_args);
        child_cmd.stdout(Stdio::piped());
        child_cmd.stderr(Stdio::piped());

        #[cfg(windows)]
        child_cmd.creation_flags(0x08000000);

        let mut child = match child_cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                finish_job(internal_id);
                let _ = app.emit(
                    "ffmpeg-finished",
                    FinishPayload {
                        job_id: Some(job_key.clone()),
                        success: false,
                        exit_code: -1,
                        message: format!("Failed to spawn yt-dlp: {}", e),
                        output_path: None,
                        cancelled: false,
                        result_json: None,
                    },
                );
                return;
            }
        };

        set_job_pid(internal_id, child.id());

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        let app_out = app.clone();
        let cancel_out = job_cancelled.clone();
        let playlist_item_state = Arc::new(Mutex::new(None::<u32>));
        let playlist_total_state = Arc::new(Mutex::new(None::<u32>));
        let current_title_state = Arc::new(Mutex::new(None::<String>));
        let final_filepath_state = Arc::new(Mutex::new(None::<String>));
        let downloaded_count = Arc::new(AtomicU32::new(0));
        let skipped_count = Arc::new(AtomicU32::new(0));
        let failed_count = Arc::new(AtomicU32::new(0));
        let playlist_finished = Arc::new(AtomicBool::new(false));
        let current_item_key = Arc::new(Mutex::new(None::<String>));
        let item_outcomes = Arc::new(Mutex::new(HashMap::<String, &'static str>::new()));
        let seen_error_ids = Arc::new(Mutex::new(HashSet::<String>::new()));

        let pi_clone = playlist_item_state.clone();
        let pt_clone = playlist_total_state.clone();
        let ct_clone = current_title_state.clone();
        let fp_clone = final_filepath_state.clone();
        let dl_clone = downloaded_count.clone();
        let sk_clone = skipped_count.clone();
        let fl_clone = failed_count.clone();
        let pf_clone = playlist_finished.clone();
        let cik_out = current_item_key.clone();
        let io_out = item_outcomes.clone();
        let job_key_out = job_key.clone();

        let out_handle = std::thread::spawn(move || {
            if let Some(out) = stdout {
                let cancel_line = cancel_out.clone();
                stream_lines(out, cancel_out, move |line| {
                    if cancel_line.load(Ordering::SeqCst) {
                        return;
                    }

                    if line.contains("Downloading ") && line.contains(" items of ") {
                        if let Some(idx) = line.find("Downloading ") {
                            let sub = &line[idx + 12..];
                            let parts: Vec<&str> = sub.split_whitespace().collect();
                            if parts.len() >= 4 && parts[1] == "items" && parts[2] == "of" {
                                if let Ok(tot) = parts[0].parse::<u32>() {
                                    let mut pt = pt_clone.lock().unwrap();
                                    if pt.is_none() {
                                        *pt = Some(tot);
                                    }
                                }
                            }
                        }
                    }

                    if line.contains("Downloading item ") {
                        if let Some(idx) = line.find("Downloading item ") {
                            let sub = &line[idx + 17..];
                            let parts: Vec<&str> = sub.split_whitespace().collect();
                            if parts.len() >= 3 && parts[1] == "of" {
                                if let (Ok(cur), Ok(tot)) =
                                    (parts[0].parse::<u32>(), parts[2].parse::<u32>())
                                {
                                    *pi_clone.lock().unwrap() = Some(cur);
                                    *pt_clone.lock().unwrap() = Some(tot);
                                    *cik_out.lock().unwrap() = Some(format!("pos:{}", cur));
                                    let title = ct_clone.lock().unwrap().clone();
                                    let display_pct = if tot > 0 {
                                        let c = cur.max(1).min(tot);
                                        (((c - 1) as f32 / tot as f32) * 100.0).clamp(0.0, 100.0)
                                            as u32
                                    } else {
                                        0
                                    };
                                    let _ = app_out.emit(
                                        "ffmpeg-progress",
                                        ProgressPayload {
                                            job_id: Some(job_key_out.clone()),
                                            time: format!("Item {} of {}", cur, tot),
                                            eta: None,
                                            fps: "--".into(),
                                            speed: "--".into(),
                                            bitrate: "--".into(),
                                            pct: display_pct,
                                            playlist_item: Some(cur),
                                            playlist_total: Some(tot),
                                            current_item_title: title,
                                        },
                                    );
                                }
                            }
                        }
                    }

                    if let Some(rest) = line.strip_prefix("ANEDIKIT_ITEM:") {
                        let mut parts = rest.splitn(3, '|');
                        let _pl_idx = parts.next();
                        let vid_id = parts.next().unwrap_or("").trim();
                        let title = parts.next().unwrap_or("").trim();
                        if !title.is_empty() && title != "NA" {
                            *ct_clone.lock().unwrap() = Some(title.to_string());
                        }
                        if !vid_id.is_empty() && vid_id != "NA" {
                            let mut cik = cik_out.lock().unwrap();
                            if cik.is_none() {
                                *cik = Some(format!("id:{}", vid_id));
                            }
                        }
                    }

                    if line.contains("has already been recorded in the archive") {
                        let arch_key = line
                            .strip_prefix("[download]")
                            .and_then(|s| s.trim().split(':').next())
                            .map(|id| format!("arch:{}", id.trim()))
                            .unwrap_or_else(|| format!("arch_line:{}", sk_clone.load(Ordering::SeqCst)));
                        let mut outcomes = io_out.lock().unwrap();
                        if !outcomes.contains_key(&arch_key) {
                            outcomes.insert(arch_key, "skipped");
                            let sk = sk_clone.fetch_add(1, Ordering::SeqCst) + 1;
                            let dl = dl_clone.load(Ordering::SeqCst);
                            let fl = fl_clone.load(Ordering::SeqCst);
                            let processed = dl + sk + fl;
                            let tot_items = *pt_clone.lock().unwrap();
                            let pct = if let Some(tot) = tot_items {
                                if tot > 0 {
                                    ((processed as f32 / tot as f32) * 100.0).clamp(0.0, 100.0)
                                        as u32
                                } else {
                                    0
                                }
                            } else {
                                0
                            };
                            let _ = app_out.emit(
                                "ffmpeg-progress",
                                ProgressPayload {
                                    job_id: Some(job_key_out.clone()),
                                    time: format!("Skipped ({} archived)", sk),
                                    eta: None,
                                    fps: "--".into(),
                                    speed: "--".into(),
                                    bitrate: "--".into(),
                                    pct,
                                    playlist_item: Some(processed.min(tot_items.unwrap_or(processed))),
                                    playlist_total: tot_items,
                                    current_item_title: None,
                                },
                            );
                        }
                    } else if line.contains("has already been downloaded") {
                        let cur_key = cik_out
                            .lock()
                            .unwrap()
                            .clone()
                            .unwrap_or_else(|| format!("disk:{}", sk_clone.load(Ordering::SeqCst)));
                        let mut outcomes = io_out.lock().unwrap();
                        if !outcomes.contains_key(&cur_key) {
                            outcomes.insert(cur_key, "skipped");
                            sk_clone.fetch_add(1, Ordering::SeqCst);
                        }
                    }

                    if line.contains("Finished downloading playlist:") {
                        pf_clone.store(true, Ordering::SeqCst);
                    }

                    if line.contains("Destination:") {
                        if let Some(idx) = line.find("Destination:") {
                            let path_str = line[idx + 12..].trim();
                            if let Some(fname) = std::path::Path::new(path_str).file_name() {
                                *ct_clone.lock().unwrap() =
                                    Some(fname.to_string_lossy().to_string());
                            }
                        }
                    }

                    if line.starts_with("filepath:") {
                        let path_str = line[9..].trim();
                        if path_str != "NA" && !path_str.is_empty() {
                            *fp_clone.lock().unwrap() = Some(path_str.to_string());
                            if let Some(fname) = std::path::Path::new(path_str).file_name() {
                                *ct_clone.lock().unwrap() =
                                    Some(fname.to_string_lossy().to_string());
                            }
                            let cur_key = cik_out
                                .lock()
                                .unwrap()
                                .clone()
                                .unwrap_or_else(|| format!("fp:{}", path_str));
                            let mut outcomes = io_out.lock().unwrap();
                            if !outcomes.contains_key(&cur_key) {
                                outcomes.insert(cur_key, "downloaded");
                                dl_clone.fetch_add(1, Ordering::SeqCst);
                            }
                        }
                    }

                    if line.contains("[download]") && line.contains('%') {
                        let parts: Vec<&str> = line.split_whitespace().collect();
                        let mut item_pct: u32 = 0;
                        let mut speed = "0x".to_string();
                        let mut eta: Option<String> = None;
                        let mut size_str = "0 MB".to_string();

                        for (i, &p) in parts.iter().enumerate() {
                            if p.ends_with('%') {
                                if let Ok(val) = p.trim_end_matches('%').parse::<f32>() {
                                    item_pct = val.clamp(0.0, 100.0) as u32;
                                }
                            } else if p == "of" && i + 1 < parts.len() {
                                size_str = parts[i + 1].to_string();
                            } else if p == "at" && i + 1 < parts.len() {
                                speed = parts[i + 1].to_string();
                            } else if p == "ETA" && i + 1 < parts.len() {
                                eta = Some(parts[i + 1].to_string());
                            }
                        }

                        let cur_item = *pi_clone.lock().unwrap();
                        let tot_items = *pt_clone.lock().unwrap();
                        let title = ct_clone.lock().unwrap().clone();

                        let display_pct = if let (Some(cur), Some(tot)) = (cur_item, tot_items) {
                            if tot > 0 {
                                let c = cur.max(1).min(tot);
                                let base = ((c - 1) as f32 / tot as f32) * 100.0;
                                let slice = item_pct as f32 / tot as f32;
                                (base + slice).clamp(0.0, 100.0) as u32
                            } else {
                                item_pct
                            }
                        } else {
                            item_pct
                        };

                        let _ = app_out.emit(
                            "ffmpeg-progress",
                            ProgressPayload {
                                job_id: Some(job_key_out.clone()),
                                time: format!("Size: {}", size_str),
                                eta,
                                fps: "--".into(),
                                speed,
                                bitrate: "--".into(),
                                pct: display_pct,
                                playlist_item: cur_item,
                                playlist_total: tot_items,
                                current_item_title: title,
                            },
                        );
                    }

                    let _ = app_out.emit("ffmpeg-log", LogPayload {
                        job_id: Some(job_key_out.clone()),
                        line,
                    });
                });
            }
        });

        let app_err = app.clone();
        let cancel_err = job_cancelled.clone();
        let job_key_err = job_key.clone();
        let fl_err = failed_count.clone();
        let cik_err = current_item_key.clone();
        let io_err = item_outcomes.clone();
        let seen_err = seen_error_ids.clone();
        let err_handle = std::thread::spawn(move || {
            if let Some(err) = stderr {
                let cancel_line = cancel_err.clone();
                stream_lines(err, cancel_err, move |line| {
                    if cancel_line.load(Ordering::SeqCst) {
                        return;
                    }
                    if is_playlist && line.trim_start().starts_with("ERROR:") {
                        let cur_key = cik_err.lock().unwrap().clone();
                        let err_id = line
                            .split(']')
                            .nth(1)
                            .and_then(|rest| rest.trim().split(':').next())
                            .map(|id| id.trim().to_string())
                            .filter(|id| !id.is_empty());

                        let count_key = if let Some(ref k) = cur_key {
                            let outcomes = io_err.lock().unwrap();
                            if outcomes.contains_key(k) {
                                err_id.map(|id| format!("err:{}", id))
                            } else {
                                Some(k.clone())
                            }
                        } else {
                            err_id.map(|id| format!("err:{}", id))
                        };

                        if let Some(k) = count_key {
                            let mut outcomes = io_err.lock().unwrap();
                            let mut seen = seen_err.lock().unwrap();
                            if !outcomes.contains_key(&k) && seen.insert(k.clone()) {
                                outcomes.insert(k, "failed");
                                fl_err.fetch_add(1, Ordering::SeqCst);
                            }
                        }
                    }
                    let _ = app_err.emit("ffmpeg-log", LogPayload {
                        job_id: Some(job_key_err.clone()),
                        line,
                    });
                });
            }
        });

        let status = child.wait();
        let _ = out_handle.join();
        let _ = err_handle.join();

        finish_job(internal_id);

        let was_cancelled = job_cancelled.load(Ordering::SeqCst);
        let output_path = final_filepath_state.lock().unwrap().clone();
        let dl = downloaded_count.load(Ordering::SeqCst);
        let sk = skipped_count.load(Ordering::SeqCst);
        let fl = failed_count.load(Ordering::SeqCst);
        let pl_done = playlist_finished.load(Ordering::SeqCst);

        match status {
            Ok(s) => {
                let code = s.code().unwrap_or(0);
                let partial_ok = !was_cancelled
                    && is_playlist
                    && ignore_errors
                    && !s.success()
                    && (dl + sk > 0 || pl_done);
                let ok = !was_cancelled && (s.success() || partial_ok);
                let message = if was_cancelled {
                    "Download cancelled by user".into()
                } else if is_playlist && ok {
                    if fl > 0 {
                        format!(
                            "Playlist finished: {} downloaded, {} skipped, {} failed",
                            dl, sk, fl
                        )
                    } else {
                        format!("Playlist complete: {} downloaded, {} skipped", dl, sk)
                    }
                } else if s.success() {
                    "Download completed successfully".into()
                } else {
                    format!("yt-dlp exited with code {}", code)
                };
                let result_json = if is_playlist {
                    Some(
                        serde_json::json!({
                            "downloaded": dl,
                            "skipped": sk,
                            "failed": fl,
                            "partial": partial_ok,
                        })
                        .to_string(),
                    )
                } else {
                    None
                };
                let _ = app.emit(
                    "ffmpeg-finished",
                    FinishPayload {
                        job_id: Some(job_key.clone()),
                        success: ok,
                        exit_code: if was_cancelled { -999 } else { code },
                        message,
                        output_path: if ok { output_path } else { None },
                        cancelled: was_cancelled,
                        result_json,
                    },
                );
            }
            Err(e) => {
                let _ = app.emit(
                    "ffmpeg-finished",
                    FinishPayload {
                        job_id: Some(job_key.clone()),
                        success: false,
                        exit_code: -1,
                        message: format!("Failed to wait for yt-dlp: {}", e),
                        output_path: None,
                        cancelled: was_cancelled,
                        result_json: None,
                    },
                );
            }
        }
    });

    Ok(job_key_ret)
}

fn clean_script_path(p: std::path::PathBuf) -> std::path::PathBuf {
    if let Ok(canon) = p.canonicalize() {
        let s = canon.to_string_lossy();
        if let Some(stripped) = s.strip_prefix(r"\\?\") {
            return std::path::PathBuf::from(stripped);
        }
        return canon;
    }
    p
}

fn find_python_script(app: &tauri::AppHandle, script_name: &str) -> std::path::PathBuf {
    // 1. Check bundled resource directory
    if let Ok(resource_dir) = app.path().resource_dir() {
        for candidate in [
            resource_dir.join("src").join("py").join(script_name),
            resource_dir.join("py").join(script_name),
            resource_dir.join("resources").join("src").join("py").join(script_name),
            resource_dir.join(script_name),
        ] {
            if candidate.is_file() {
                return clean_script_path(candidate);
            }
        }
    }

    // 2. Check current executable parent directories and ancestors (up to 6 levels up)
    if let Ok(exe) = std::env::current_exe() {
        let mut curr = exe.parent();
        for _ in 0..6 {
            if let Some(dir) = curr {
                for candidate in [
                    dir.join("src").join("py").join(script_name),
                    dir.join("py").join(script_name),
                    dir.join("resources").join("src").join("py").join(script_name),
                    dir.join(script_name),
                ] {
                    if candidate.is_file() {
                        return clean_script_path(candidate);
                    }
                }
                curr = dir.parent();
            } else {
                break;
            }
        }
    }

    // 3. Check current working directory and its ancestors (up to 6 levels up)
    if let Ok(cwd) = std::env::current_dir() {
        let mut curr = Some(cwd.as_path());
        for _ in 0..6 {
            if let Some(dir) = curr {
                for candidate in [
                    dir.join("src").join("py").join(script_name),
                    dir.join("py").join(script_name),
                    dir.join("resources").join("src").join("py").join(script_name),
                    dir.join(script_name),
                ] {
                    if candidate.is_file() {
                        return clean_script_path(candidate);
                    }
                }
                curr = dir.parent();
            } else {
                break;
            }
        }
    }

    // 4. Check AppData local script storage
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        for candidate in [
            std::path::Path::new(&local_app_data).join("ASDK").join("AnEdiKit").join("py").join(script_name),
            std::path::Path::new(&local_app_data).join("ASDK").join("AnEdiKit").join("src").join("py").join(script_name),
        ] {
            if candidate.is_file() {
                return clean_script_path(candidate);
            }
        }
    }

    // 5. Check Cargo manifest dir (development / testing mode)
    for candidate in [
        std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("src").join("py").join(script_name),
        std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src").join("py").join(script_name),
    ] {
        if candidate.is_file() {
            return clean_script_path(candidate);
        }
    }

    // Fallback default
    std::path::PathBuf::from("src").join("py").join(script_name)
}

fn find_image_ai_script(app: &tauri::AppHandle) -> std::path::PathBuf {
    find_python_script(app, "image_ai_engine.py")
}

fn find_pdf_tools_script(app: &tauri::AppHandle) -> std::path::PathBuf {
    find_python_script(app, "pdf_tools.py")
}

fn run_pdf_preview_worker(
    app: &tauri::AppHandle,
    file_path: &str,
    start_page: Option<usize>,
    end_page: Option<usize>,
    scale: Option<f32>,
) -> Result<Vec<String>, String> {
    let script = find_pdf_tools_script(app);
    if !script.is_file() {
        return Err(format!("PDF worker not found. Checked packaged resources and {}", script.display()));
    }
    let python = find_binary("python");
    let mut command = Command::new(python);
    if let Some(parent) = script.parent() {
        command.current_dir(parent);
    }
    let script_str = script.to_string_lossy().to_string();
    let mut cmd_args = vec![script_str, "--preview".to_string(), file_path.to_string()];
    if let Some(s) = start_page {
        cmd_args.push("--start".to_string());
        cmd_args.push(s.to_string());
    }
    if let Some(e) = end_page {
        cmd_args.push("--end".to_string());
        cmd_args.push(e.to_string());
    }
    if let Some(sc) = scale {
        cmd_args.push("--scale".to_string());
        cmd_args.push(sc.to_string());
    }
    command.args(&cmd_args);
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    let output = command.output().map_err(|error| format!("Unable to start PDF preview worker: {error}"))?;
    if !output.status.success() {
        let detail = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if detail.is_empty() { "Unable to render PDF page previews".into() } else { detail });
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    let candidate = stdout.lines().rev().find(|line| line.trim_start().starts_with('[')).unwrap_or("");
    if candidate.is_empty() {
        return Err(format!("PDF preview worker returned no JSON. Output: {}", stdout.trim()));
    }
    serde_json::from_str(candidate).map_err(|error| format!("Invalid PDF preview response: {error}. Output: {}", stdout.trim()))
}

#[tauri::command]
pub async fn render_pdf_pages(app: tauri::AppHandle, file_path: String) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || run_pdf_preview_worker(&app, &file_path, None, None, None))
        .await
        .map_err(|e| format!("PDF preview task failed: {e}"))?
}

#[tauri::command]
pub async fn render_pdf_page_range(
    app: tauri::AppHandle,
    file_path: String,
    start_page: usize,
    end_page: usize,
    scale: Option<f32>,
) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        run_pdf_preview_worker(&app, &file_path, Some(start_page), Some(end_page), scale)
    })
    .await
    .map_err(|e| format!("PDF range preview task failed: {e}"))?
}

#[tauri::command]
pub async fn get_pdf_info(app: tauri::AppHandle, file_path: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let script = find_pdf_tools_script(&app);
        if !script.is_file() { return Err(format!("PDF worker not found: {}", script.display())); }
        let mut command = Command::new(find_binary("python"));
        if let Some(parent) = script.parent() {
            command.current_dir(parent);
        }
        command.args([script.to_string_lossy().as_ref(), "--info", &file_path]);
        #[cfg(windows)]
        command.creation_flags(0x08000000);
        let output = command.output().map_err(|error| format!("Unable to start PDF information worker: {error}"))?;
        if !output.status.success() { return Err(String::from_utf8_lossy(&output.stderr).trim().to_string()); }
        let stdout = String::from_utf8_lossy(&output.stdout);
        let line = stdout.lines().rev().find(|line| line.trim_start().starts_with('{')).unwrap_or("");
        serde_json::from_str(line).map_err(|error| format!("Invalid PDF information response: {error}"))
    })
    .await
    .map_err(|e| format!("PDF info task failed: {e}"))?
}

#[tauri::command]
pub fn install_pdf_dependencies() -> Result<String, String> {
    let python = find_binary("python");
    let mut command = Command::new(python);
    command.args(["-m", "pip", "install", "pypdf>=5.0.0", "PyMuPDF>=1.24.0", "Pillow>=10.0.0", "reportlab>=4.2.0", "python-docx>=1.1.0", "openpyxl>=3.1.0", "python-pptx>=1.0.0", "weasyprint>=62.0"]);
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    let output = command.output()
        .map_err(|error| format!("Unable to start Python package installer: {error}"))?;
    if output.status.success() {
        Ok("PDF support installed successfully. Retry the operation.".into())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(if stderr.is_empty() { "Python package installation failed.".into() } else { stderr })
    }
}

#[tauri::command]
pub fn execute_image_ai(
    app: tauri::AppHandle,
    task: String,
    params: String,
    job_id: Option<String>,
) -> Result<String, String> {
    let (internal_id, job_cancelled) = register_job_exclusive(true)?;
    let job_key = job_id.unwrap_or_else(|| internal_id.to_string());
    let job_key_ret = job_key.clone();

    std::thread::spawn(move || {
        let py_script = if task == "pdf_tool" { find_pdf_tools_script(&app) } else { find_image_ai_script(&app) };
        let mut py_bin = find_binary("python");
        let mut py_pre_args: Vec<String> = vec!["-u".to_string()];
        if py_bin == "python" {
            let py_fallback = find_binary("py");
            if py_fallback != "py" {
                py_bin = py_fallback;
                py_pre_args = vec!["-3".to_string(), "-u".to_string()];
            }
        }

        if py_bin == "python" {
            finish_job(internal_id);
            let _ = app.emit("ffmpeg-finished", FinishPayload {
                job_id: Some(job_key.clone()),
                success: false,
                exit_code: -1,
                message: "Python not found in PATH. Install Python 3.10+ from python.org or via `winget install Python.Python.3.11` and restart AnEdiKit.".to_string(),
                output_path: None,
                cancelled: false,
                result_json: None,
            });
            return;
        }

        if !py_script.is_file() {
            finish_job(internal_id);
            let worker_label = if task == "pdf_tool" { "PDF worker" } else { "Image AI engine" };
            let _ = app.emit("ffmpeg-finished", FinishPayload {
                job_id: Some(job_key.clone()),
                success: false,
                exit_code: -1,
                message: format!("{} script not found: {}", worker_label, py_script.display()),
                output_path: None,
                cancelled: false,
                result_json: None,
            });
            return;
        }

        let mut child_cmd = Command::new(&py_bin);
        if let Some(parent) = py_script.parent() {
            child_cmd.current_dir(parent);
        }
        child_cmd.env("PYTHONUNBUFFERED", "1");
        child_cmd.args(&py_pre_args);
        child_cmd.arg(py_script.to_string_lossy().as_ref());
        if task != "pdf_tool" {
            child_cmd.args(["--task", &task]);
        }
        child_cmd.args(["--params", &params]);
        child_cmd.stdout(Stdio::piped());
        child_cmd.stderr(Stdio::piped());

        #[cfg(windows)]
        child_cmd.creation_flags(0x08000000);

        let mut child = match child_cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                finish_job(internal_id);
                let _ = app.emit(
                    "ffmpeg-finished",
                    FinishPayload {
                        job_id: Some(job_key.clone()),
                        success: false,
                        exit_code: -1,
                        message: format!("Failed to spawn Python AI engine: {}", e),
                        output_path: None,
                        cancelled: false,
                        result_json: None,
                    },
                );
                return;
            }
        };

        set_job_pid(internal_id, child.id());

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        let last_result_state = Arc::new(Mutex::new(None::<String>));
        let app_out = app.clone();
        let cancel_out = job_cancelled.clone();
        let res_out = last_result_state.clone();
        let job_key_out = job_key.clone();
        let out_handle = std::thread::spawn(move || {
            if let Some(out) = stdout {
                let cancel_line = cancel_out.clone();
                stream_lines(out, cancel_out, move |line| {
                    if cancel_line.load(Ordering::SeqCst) {
                        return;
                    }

                    if let Some(idx) = line.find("ANEDIKIT_RESULT:") {
                        let json_str = line[idx + "ANEDIKIT_RESULT:".len()..].trim().to_string();
                        *res_out.lock().unwrap() = Some(json_str);
                        return;
                    }

                    let progress_json: Option<&str> = if let Some(idx) = line.find("ANEDIKIT_PROGRESS:") {
                        Some(line[idx + "ANEDIKIT_PROGRESS:".len()..].trim())
                    } else if line.starts_with('{') && line.contains("\"type\":\"progress\"") {
                        Some(line.trim())
                    } else {
                        None
                    };
                    if let Some(json_str) = progress_json {
                        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(json_str) {
                            let pct = parsed.get("pct").and_then(|p| p.as_u64()).unwrap_or(0) as u32;
                            let msg = parsed.get("msg").and_then(|m| m.as_str()).unwrap_or("");
                            let speed = parsed.get("speed").and_then(|s| s.as_str()).unwrap_or("--");
                            let eta = parsed.get("eta").and_then(|e| e.as_str()).map(|s| s.to_string());
                            let bitrate = parsed.get("bitrate").and_then(|b| b.as_str()).unwrap_or("--");
                            let _ = app_out.emit(
                                "ffmpeg-progress",
                                ProgressPayload {
                                    job_id: Some(job_key_out.clone()),
                                    time: msg.to_string(),
                                    eta,
                                    fps: "--".into(),
                                    speed: speed.to_string(),
                                    bitrate: bitrate.to_string(),
                                    pct,
                                    playlist_item: None,
                                    playlist_total: None,
                                    current_item_title: None,
                                },
                            );
                            return;
                        }
                    }

                    let _ = app_out.emit("ffmpeg-log", LogPayload {
                        job_id: Some(job_key_out.clone()),
                        line,
                    });
                });
            }
        });

        let app_err = app.clone();
        let cancel_err = job_cancelled.clone();
        let res_err = last_result_state.clone();
        let job_key_err = job_key.clone();
        let err_handle = std::thread::spawn(move || {
            if let Some(err) = stderr {
                let cancel_line = cancel_err.clone();
                stream_lines(err, cancel_err, move |line| {
                    if cancel_line.load(Ordering::SeqCst) {
                        return;
                    }
                    if let Some(idx) = line.find("ANEDIKIT_RESULT:") {
                        let json_str = line[idx + "ANEDIKIT_RESULT:".len()..].trim().to_string();
                        *res_err.lock().unwrap() = Some(json_str);
                        return;
                    }
                    let progress_json: Option<&str> = if let Some(idx) = line.find("ANEDIKIT_PROGRESS:") {
                        Some(line[idx + "ANEDIKIT_PROGRESS:".len()..].trim())
                    } else if line.starts_with('{') && line.contains("\"type\":\"progress\"") {
                        Some(line.trim())
                    } else {
                        None
                    };
                    if let Some(json_str) = progress_json {
                        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(json_str) {
                            let pct = parsed.get("pct").and_then(|p| p.as_u64()).unwrap_or(0) as u32;
                            let msg = parsed.get("msg").and_then(|m| m.as_str()).unwrap_or("");
                            let speed = parsed.get("speed").and_then(|s| s.as_str()).unwrap_or("--");
                            let eta = parsed.get("eta").and_then(|e| e.as_str()).map(|s| s.to_string());
                            let bitrate = parsed.get("bitrate").and_then(|b| b.as_str()).unwrap_or("--");
                            let _ = app_err.emit(
                                "ffmpeg-progress",
                                ProgressPayload {
                                    job_id: Some(job_key_err.clone()),
                                    time: msg.to_string(),
                                    eta,
                                    fps: "--".into(),
                                    speed: speed.to_string(),
                                    bitrate: bitrate.to_string(),
                                    pct,
                                    playlist_item: None,
                                    playlist_total: None,
                                    current_item_title: None,
                                },
                            );
                            return;
                        }
                    }
                    let _ = app_err.emit("ffmpeg-log", LogPayload {
                        job_id: Some(job_key_err.clone()),
                        line,
                    });
                });
            }
        });

        let status = child.wait();
        let _ = out_handle.join();
        let _ = err_handle.join();

        finish_job(internal_id);

        let was_cancelled = job_cancelled.load(Ordering::SeqCst);
        let result_json = last_result_state.lock().unwrap().clone();
        let parsed_result = result_json
            .as_deref()
            .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok());
        let worker_output_path = parsed_result
            .as_ref()
            .and_then(|v| {
                v.get("output_path")
                    .or_else(|| v.get("output_dir"))
                    .and_then(|p| p.as_str())
                    .map(|s| s.to_string())
            });
        let worker_error = parsed_result
            .as_ref()
            .and_then(|v| v.get("error").and_then(|e| e.as_str()).map(|s| s.to_string()));
        let worker_success = parsed_result
            .as_ref()
            .and_then(|v| v.get("success").and_then(|b| b.as_bool()));

        let default_label = if task == "pdf_tool" { "PDF task" } else { "Image AI task" };

        match status {
            Ok(s) => {
                let code = s.code().unwrap_or(0);
                let ok = !was_cancelled && s.success() && worker_success.unwrap_or(true);
                let message = if was_cancelled {
                    format!("{} cancelled by user", default_label)
                } else if ok {
                    format!("{} completed successfully", default_label)
                } else if let Some(err_msg) = worker_error {
                    err_msg
                } else {
                    format!("{} exited with code {}", default_label, code)
                };
                let _ = app.emit(
                    "ffmpeg-finished",
                    FinishPayload {
                        job_id: Some(job_key.clone()),
                        success: ok,
                        exit_code: if was_cancelled { -999 } else { code },
                        message,
                        output_path: if ok { worker_output_path } else { None },
                        cancelled: was_cancelled,
                        result_json,
                    },
                );
            }
            Err(e) => {
                let _ = app.emit(
                    "ffmpeg-finished",
                    FinishPayload {
                        job_id: Some(job_key.clone()),
                        success: false,
                        exit_code: -1,
                        message: format!("Failed to wait for {}: {}", default_label, e),
                        output_path: None,
                        cancelled: was_cancelled,
                        result_json,
                    },
                );
            }
        }
    });

    Ok(job_key_ret)
}

#[tauri::command]
pub fn is_job_active() -> bool {
    FOREGROUND_JOB.lock().unwrap().is_some()
}

#[tauri::command]
pub fn force_exit_app(app: tauri::AppHandle) {
    kill_all_jobs();
    app.exit(0);
}
