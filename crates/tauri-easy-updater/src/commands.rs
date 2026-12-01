use semver::Version;
use tauri::{AppHandle, Emitter, Runtime, State};

use crate::error::{UpdaterError, UpdaterResult};
use crate::platform::{
    current_platform_key, current_platform_summary, resolve_artifacts, select_platform,
};
use crate::providers::github::{fetch_manifest_from_github, GitHubFetchOptions};
use crate::providers::http::fetch_manifest;
use crate::providers::s3::fetch_manifest_from_s3;
use crate::security::{validate_ipc_header, validate_open_url, validate_remote_url_sync};
use crate::types::{
    CheckUpdateParams, DownloadParams, DownloadResult, PlatformSummary, UpdateChannel, UpdateInfo,
    UpdateManifest,
};
use crate::{ConfiguredProvider, UpdaterState};

/// Event name emitted to the WebView during streaming downloads.
pub const DOWNLOAD_PROGRESS_EVENT: &str = "easy-updater://download-progress";

/// Parses a SemVer string with an optional leading `v`/`V`.
pub fn parse_semver(raw: &str) -> UpdaterResult<Version> {
    let trimmed = raw.trim();
    let stripped = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    Version::parse(stripped).map_err(|e| UpdaterError::InvalidVersion {
        value: raw.to_string(),
        reason: e.to_string(),
    })
}

/// Evaluates a fetched manifest against `current_version`, `platform_key`, and `SecurityPolicy`.
pub fn evaluate_manifest(
    manifest: UpdateManifest,
    verified_manifest: bool,
    current_version_raw: &str,
    platform_key: &str,
    preferred_format: Option<crate::types::InstallerFormat>,
    state: &UpdaterState,
) -> UpdaterResult<UpdateInfo> {
    let current_ver = parse_semver(current_version_raw)?;
    let latest_ver = parse_semver(&manifest.version)?;

    if state.policy().prevent_downgrade && latest_ver < current_ver {
        return Err(UpdaterError::DowngradeBlocked {
            current: current_ver.to_string(),
            target: latest_ver.to_string(),
        });
    }

    let has_update = latest_ver > current_ver;

    let below_min = if let Some(ref min_raw) = manifest.min_version {
        let min_ver = parse_semver(min_raw)?;
        current_ver < min_ver
    } else {
        false
    };
    let mandatory = has_update && (manifest.mandatory || below_min);

    let selected_platform = select_platform(&manifest, platform_key);

    let (resolved_platform, download_url, sha256, size, format, signature, artifacts) =
        match selected_platform {
            Some((resolved_key, pinfo)) => {
                let (primary, all) = resolve_artifacts(pinfo, preferred_format);
                // Validate every advertised download URL against our SecurityPolicy before returning to UI.
                validate_remote_url_sync(&primary.url, state.policy())?;
                for art in &all {
                    validate_remote_url_sync(&art.url, state.policy())?;
                }
                (
                    resolved_key.to_string(),
                    Some(primary.url),
                    primary.sha256,
                    primary.size,
                    primary.format,
                    primary.signature,
                    all,
                )
            }
            None => {
                if has_update {
                    return Err(UpdaterError::PlatformNotFound(platform_key.to_string()));
                }
                // Already up-to-date: do not error merely because the manifest omits this platform.
                (
                    platform_key.to_string(),
                    None,
                    None,
                    None,
                    None,
                    None,
                    Vec::new(),
                )
            }
        };

    Ok(UpdateInfo {
        has_update,
        current_version: current_ver.to_string(),
        latest_version: latest_ver.to_string(),
        channel: manifest.channel,
        mandatory,
        min_version: manifest.min_version,
        platform: resolved_platform,
        download_url,
        sha256,
        size,
        format,
        signature,
        verified_manifest,
        artifacts,
        release_notes: manifest.notes,
        pub_date: manifest.pub_date,
    })
}

/// Core async update check logic, decoupled from Tauri `AppHandle` for full headless testing.
pub async fn check_update_core(
    state: &UpdaterState,
    params: CheckUpdateParams,
    app_version_fallback: Option<String>,
) -> UpdaterResult<UpdateInfo> {
    let current_version = params
        .current_version
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .or(app_version_fallback)
        .ok_or_else(|| UpdaterError::InvalidInput("currentVersion is required".into()))?;

    let ipc_specified_provider = params.manifest_url.is_some()
        || params.github_owner.is_some()
        || params.github_repo.is_some()
        || params.s3_bucket_url.is_some();

    if state.policy().lock_config && ipc_specified_provider {
        return Err(UpdaterError::ConfigLocked);
    }

    if let Some(ref headers) = params.headers {
        for (k, v) in headers {
            validate_ipc_header(k, v)?;
        }
    }

    let channel = params
        .channel
        .clone()
        .unwrap_or_else(|| state.default_channel().clone());
    let preferred_format = params.preferred_format.or_else(|| state.preferred_format());

    let (manifest, verified_manifest) = if state.policy().lock_config || !ipc_specified_provider {
        fetch_from_configured_provider(state, &channel, preferred_format, params.headers.as_ref())
            .await?
    } else if let (Some(owner), Some(repo)) = (
        params.github_owner.as_deref(),
        params.github_repo.as_deref(),
    ) {
        let asset_name = params
            .manifest_asset_name
            .as_deref()
            .unwrap_or("update-manifest.json");
        fetch_manifest_from_github(
            state.network(),
            &GitHubFetchOptions {
                owner,
                repo,
                manifest_asset_name: asset_name,
                manifest_url_override: params.manifest_url.as_deref(),
                fallback_to_release_api: params.fallback_to_release_api.unwrap_or(true),
                channel: &channel,
                preferred_format,
                token: state.github_token(),
                web_base_url: None,
                api_base_url: None,
            },
        )
        .await?
    } else if let Some(bucket_url) = params.s3_bucket_url.as_deref() {
        fetch_manifest_from_s3(
            state.network(),
            bucket_url,
            params.s3_manifest_path.as_deref(),
            &channel,
            params.headers.as_ref(),
        )
        .await?
    } else if let Some(manifest_url) = params.manifest_url.as_deref() {
        fetch_manifest(state.network(), manifest_url, params.headers.as_ref()).await?
    } else {
        return Err(UpdaterError::InvalidInput(
            "No update provider configured on Rust side or provided in parameters".into(),
        ));
    };

    let platform_key = current_platform_key();
    evaluate_manifest(
        manifest,
        verified_manifest,
        &current_version,
        &platform_key,
        preferred_format,
        state,
    )
}

async fn fetch_from_configured_provider(
    state: &UpdaterState,
    channel: &UpdateChannel,
    preferred_format: Option<crate::types::InstallerFormat>,
    ipc_headers: Option<&std::collections::HashMap<String, String>>,
) -> UpdaterResult<(UpdateManifest, bool)> {
    let provider = state.configured_provider().ok_or_else(|| {
        UpdaterError::InvalidInput(
            "No update provider configured; pass a provider via Builder or check_update params"
                .into(),
        )
    })?;

    match provider {
        ConfiguredProvider::GitHub {
            owner,
            repo,
            manifest_asset_name,
            fallback_to_release_api,
        } => {
            fetch_manifest_from_github(
                state.network(),
                &GitHubFetchOptions {
                    owner,
                    repo,
                    manifest_asset_name,
                    manifest_url_override: None,
                    fallback_to_release_api: *fallback_to_release_api,
                    channel,
                    preferred_format,
                    token: state.github_token(),
                    web_base_url: None,
                    api_base_url: None,
                },
            )
            .await
        }
        ConfiguredProvider::Http {
            manifest_url,
            headers,
        } => {
            let mut merged = headers.clone();
            if !state.policy().lock_config {
                if let Some(extra) = ipc_headers {
                    for (k, v) in extra {
                        merged.insert(k.clone(), v.clone());
                    }
                }
            }
            let headers_opt = if merged.is_empty() {
                None
            } else {
                Some(&merged)
            };
            fetch_manifest(state.network(), manifest_url, headers_opt).await
        }
        ConfiguredProvider::S3 {
            bucket_url,
            manifest_path,
        } => {
            fetch_manifest_from_s3(
                state.network(),
                bucket_url,
                manifest_path.as_deref(),
                channel,
                None,
            )
            .await
        }
    }
}

#[tauri::command]
pub async fn check_update<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, UpdaterState>,
    params: Option<CheckUpdateParams>,
) -> UpdaterResult<UpdateInfo> {
    let app_version = Some(app.package_info().version.to_string());
    check_update_core(&state, params.unwrap_or_default(), app_version).await
}

#[tauri::command]
pub async fn download_update<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, UpdaterState>,
    params: DownloadParams,
) -> UpdaterResult<DownloadResult> {
    let app_handle = app.clone();
    state
        .downloader()
        .download(state.network(), &params, state.github_token(), move |ev| {
            let _ = app_handle.emit(DOWNLOAD_PROGRESS_EVENT, ev);
        })
        .await
}

#[tauri::command]
pub async fn cancel_download(
    state: State<'_, UpdaterState>,
    download_id: String,
) -> UpdaterResult<bool> {
    Ok(state.downloader().cancel(&download_id))
}

#[tauri::command]
pub async fn install_update(
    state: State<'_, UpdaterState>,
    download_id: String,
) -> UpdaterResult<()> {
    state.downloader().install(&download_id)
}

#[tauri::command]
pub async fn open_url(state: State<'_, UpdaterState>, url: String) -> UpdaterResult<()> {
    let validated = validate_open_url(&url, state.policy())?;
    open::that_detached(validated.as_str()).map_err(|e| UpdaterError::OpenUrlFailed(e.to_string()))
}

#[tauri::command]
pub async fn get_platform() -> UpdaterResult<PlatformSummary> {
    Ok(current_platform_summary())
}
