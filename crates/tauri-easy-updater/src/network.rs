use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use futures_util::StreamExt;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue, ACCEPT};
use reqwest::redirect::Policy as RedirectPolicy;
use reqwest::{Client, Response, StatusCode};
use url::Url;

use crate::error::{UpdaterError, UpdaterResult};
use crate::security::{validate_parsed_url_sync, validate_remote_url, SecurityPolicy};

const USER_AGENT: &str = concat!("tauri-easy-updater/", env!("CARGO_PKG_VERSION"));

/// Shared async HTTP client enforcing TLS 1.2+, per-hop redirect validation,
/// timeouts, bounded reads, and exponential backoff retries.
#[derive(Clone)]
pub struct NetworkClient {
    client: Client,
    policy: Arc<SecurityPolicy>,
}

impl NetworkClient {
    pub fn new(policy: SecurityPolicy) -> UpdaterResult<Self> {
        let policy = Arc::new(policy);
        let redirect_policy_state = Arc::clone(&policy);

        let redirect = RedirectPolicy::custom(move |attempt| {
            if attempt.previous().len() >= redirect_policy_state.max_redirects {
                return attempt.error("Too many HTTP redirects");
            }
            if let Err(err) = validate_parsed_url_sync(attempt.url(), &redirect_policy_state) {
                return attempt.error(err);
            }
            attempt.follow()
        });

        let client = Client::builder()
            .user_agent(USER_AGENT)
            .min_tls_version(reqwest::tls::Version::TLS_1_2)
            .connect_timeout(policy.connect_timeout)
            .redirect(redirect)
            .build()
            .map_err(|e| UpdaterError::NetworkError(e.to_string()))?;

        Ok(Self { client, policy })
    }

    pub fn policy(&self) -> &SecurityPolicy {
        &self.policy
    }

    /// Executes a validated GET request with retry + exponential backoff on transient failures.
    pub async fn get_with_retry(
        &self,
        raw_url: &str,
        extra_headers: Option<&HashMap<String, String>>,
        bearer_token: Option<&str>,
        total_timeout: Option<Duration>,
    ) -> UpdaterResult<Response> {
        let url = validate_remote_url(raw_url, &self.policy).await?;
        let headers = build_headers(extra_headers, bearer_token)?;

        let max_attempts = self.policy.max_retries.saturating_add(1);
        let mut last_err: Option<UpdaterError> = None;

        for attempt in 0..max_attempts {
            let mut req = self.client.get(url.clone()).headers(headers.clone());
            if let Some(timeout) = total_timeout {
                req = req.timeout(timeout);
            }

            match req.send().await {
                Ok(resp) => {
                    let status = resp.status();
                    if should_retry_status(status) && attempt + 1 < max_attempts {
                        let delay = retry_delay(attempt, &resp);
                        tokio::time::sleep(delay).await;
                        continue;
                    }
                    // Re-verify final post-redirect URL against SSRF/host policy as defense in depth.
                    validate_remote_url(resp.url().as_str(), &self.policy).await?;
                    return Ok(resp);
                }
                Err(err) => {
                    let mapped = map_reqwest_error(err);
                    let retryable = matches!(
                        mapped,
                        UpdaterError::NetworkError(_) | UpdaterError::Timeout(_)
                    );
                    last_err = Some(mapped);
                    if retryable && attempt + 1 < max_attempts {
                        tokio::time::sleep(backoff_duration(attempt)).await;
                        continue;
                    }
                    break;
                }
            }
        }

        Err(last_err
            .unwrap_or_else(|| UpdaterError::NetworkError("Request failed after retries".into())))
    }

    /// Downloads a JSON/text body enforcing `SecurityPolicy::max_manifest_bytes`.
    pub async fn get_bounded_bytes(
        &self,
        raw_url: &str,
        extra_headers: Option<&HashMap<String, String>>,
        bearer_token: Option<&str>,
        max_bytes: u64,
    ) -> UpdaterResult<(StatusCode, Vec<u8>, Url)> {
        let resp = self
            .get_with_retry(
                raw_url,
                extra_headers,
                bearer_token,
                Some(self.policy.request_timeout),
            )
            .await?;

        let status = resp.status();
        let final_url = resp.url().clone();

        if let Some(content_len) = resp.content_length() {
            if content_len > max_bytes {
                return Err(UpdaterError::ResponseTooLarge { max_bytes });
            }
        }

        let mut stream = resp.bytes_stream();
        let mut out = Vec::new();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(map_reqwest_error)?;
            let next_len = (out.len() as u64).saturating_add(chunk.len() as u64);
            if next_len > max_bytes {
                return Err(UpdaterError::ResponseTooLarge { max_bytes });
            }
            out.extend_from_slice(&chunk);
        }

        Ok((status, out, final_url))
    }
}

fn build_headers(
    extra_headers: Option<&HashMap<String, String>>,
    bearer_token: Option<&str>,
) -> UpdaterResult<HeaderMap> {
    let mut map = HeaderMap::new();
    map.insert(ACCEPT, HeaderValue::from_static("application/json"));

    if let Some(extras) = extra_headers {
        for (k, v) in extras {
            let name = HeaderName::from_bytes(k.as_bytes()).map_err(|_| {
                UpdaterError::InvalidInput(format!("Invalid HTTP header name '{k}'"))
            })?;
            let val = HeaderValue::from_str(v).map_err(|_| {
                UpdaterError::InvalidInput(format!("Invalid HTTP header value for '{k}'"))
            })?;
            map.insert(name, val);
        }
    }

    if let Some(token) = bearer_token {
        let mut val = HeaderValue::from_str(&format!("Bearer {token}"))
            .map_err(|_| UpdaterError::InvalidInput("Invalid bearer token format".into()))?;
        val.set_sensitive(true);
        map.insert(reqwest::header::AUTHORIZATION, val);
    }

    Ok(map)
}

fn should_retry_status(status: StatusCode) -> bool {
    matches!(
        status,
        StatusCode::TOO_MANY_REQUESTS
            | StatusCode::INTERNAL_SERVER_ERROR
            | StatusCode::BAD_GATEWAY
            | StatusCode::SERVICE_UNAVAILABLE
            | StatusCode::GATEWAY_TIMEOUT
    )
}

fn retry_delay(attempt: usize, resp: &Response) -> Duration {
    if let Some(retry_after) = resp
        .headers()
        .get(reqwest::header::RETRY_AFTER)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<u64>().ok())
    {
        return Duration::from_secs(retry_after.min(10));
    }
    backoff_duration(attempt)
}

fn backoff_duration(attempt: usize) -> Duration {
    let base_ms: u64 = 250u64.saturating_mul(1u64 << attempt.min(4));
    Duration::from_millis(base_ms.min(4_000))
}

pub fn map_reqwest_error(err: reqwest::Error) -> UpdaterError {
    // Check whether our custom redirect policy wrapped an UpdaterError.
    let mut source: Option<&(dyn std::error::Error + 'static)> = std::error::Error::source(&err);
    while let Some(s) = source {
        if let Some(updater_err) = s.downcast_ref::<UpdaterError>() {
            return match updater_err {
                UpdaterError::InsecureScheme(m) => UpdaterError::InsecureScheme(m.clone()),
                UpdaterError::DisallowedHost(m) => UpdaterError::DisallowedHost(m.clone()),
                UpdaterError::SsrfBlocked(m) => UpdaterError::SsrfBlocked(m.clone()),
                UpdaterError::InvalidUrl(m) => UpdaterError::InvalidUrl(m.clone()),
                other => UpdaterError::NetworkError(other.to_string()),
            };
        }
        source = s.source();
    }

    if err.is_timeout() {
        UpdaterError::Timeout(err.to_string())
    } else {
        UpdaterError::NetworkError(err.to_string())
    }
}
