use std::time::Duration;

use reqwest::Response;
use serde_json::{json, Value};

use crate::models::{AiChatRequest, AiMessage, AiModelsRequest, AiModelsResponse, AiTextResponse};
use crate::secrets::{ai_key_secret_name, get_secret};
use crate::state::AppState;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(90);
const MODELS_TIMEOUT: Duration = Duration::from_secs(20);
const MAX_MESSAGE_LENGTH: usize = 100_000;

async fn resolve_api_key(
    state: &AppState,
    provider_id: Option<&str>,
    typed: Option<&str>,
) -> Option<String> {
    let typed = typed.unwrap_or("").trim();
    if !typed.is_empty() {
        return Some(typed.to_string());
    }

    let name = ai_key_secret_name(provider_id);
    get_secret(&state.paths.secrets, &name)
}

fn normalize_base_url(value: &str, fallback: &str) -> Result<String, String> {
    let trimmed = if value.trim().is_empty() {
        fallback
    } else {
        value.trim()
    };
    let url = url::Url::parse(trimmed).map_err(|_| format!("Invalid API base URL: {trimmed}"))?;
    let loopback = match url.host() {
        Some(url::Host::Domain(domain)) => domain.eq_ignore_ascii_case("localhost"),
        Some(url::Host::Ipv4(address)) => address.is_loopback(),
        Some(url::Host::Ipv6(address)) => address.is_loopback(),
        None => false,
    };
    match url.scheme() {
        "https" => {}
        "http" if loopback => {}
        "http" => {
            return Err(
                "The API base URL must use https:// (http:// is only allowed for localhost)."
                    .to_string(),
            );
        }
        _ => {
            return Err("The API base URL must start with https:// or http://".to_string());
        }
    }
    Ok(trimmed.trim_end_matches('/').to_string())
}

fn open_ai_url(base_url: &str) -> Result<String, String> {
    let base = normalize_base_url(base_url, "https://api.openai.com/v1")?;
    if base.ends_with("/chat/completions") {
        Ok(base)
    } else {
        Ok(format!("{base}/chat/completions"))
    }
}

fn anthropic_url(base_url: &str) -> Result<String, String> {
    let base = normalize_base_url(base_url, "https://api.anthropic.com")?;
    if base.ends_with("/v1/messages") {
        Ok(base)
    } else if base.ends_with("/v1") {
        Ok(format!("{base}/messages"))
    } else {
        Ok(format!("{base}/v1/messages"))
    }
}

fn open_ai_models_url(base_url: &str) -> Result<String, String> {
    let base = normalize_base_url(base_url, "https://api.openai.com/v1")?;
    if base.ends_with("/models") {
        Ok(base)
    } else {
        Ok(format!("{base}/models"))
    }
}

fn anthropic_models_url(base_url: &str) -> Result<String, String> {
    let base = normalize_base_url(base_url, "https://api.anthropic.com")?;
    if base.ends_with("/v1/models") {
        Ok(base)
    } else if base.ends_with("/v1") {
        Ok(format!("{base}/models"))
    } else {
        Ok(format!("{base}/v1/models?limit=100"))
    }
}

fn clean_messages(messages: &[AiMessage]) -> Result<Vec<Value>, String> {
    if messages.is_empty() {
        return Err("The AI request has no messages.".to_string());
    }

    let cleaned = messages
        .iter()
        .filter(|message| message.role == "user" || message.role == "assistant")
        .map(|message| {
            json!({
                "role": message.role,
                "content": message.content.chars().take(MAX_MESSAGE_LENGTH).collect::<String>(),
            })
        })
        .collect::<Vec<_>>();

    if cleaned.is_empty() {
        return Err("The AI request has no messages.".to_string());
    }
    Ok(cleaned)
}

fn extract_open_ai_text(payload: &Value) -> String {
    let Some(content) = payload
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
        .and_then(|choice| choice.get("message"))
        .and_then(|message| message.get("content"))
    else {
        return String::new();
    };

    if let Some(text) = content.as_str() {
        return text.to_string();
    }
    if let Some(parts) = content.as_array() {
        return parts
            .iter()
            .map(|part| {
                if part.get("type").and_then(Value::as_str) == Some("text") {
                    part.get("text")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string()
                } else {
                    String::new()
                }
            })
            .collect::<String>();
    }
    String::new()
}

fn extract_anthropic_text(payload: &Value) -> String {
    payload
        .get("content")
        .and_then(Value::as_array)
        .map(|blocks| {
            blocks
                .iter()
                .map(|block| {
                    if block.get("type").and_then(Value::as_str) == Some("text") {
                        block
                            .get("text")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string()
                    } else {
                        String::new()
                    }
                })
                .collect::<String>()
        })
        .unwrap_or_default()
}

async fn read_error(response: Response) -> String {
    let status_text = response
        .status()
        .canonical_reason()
        .unwrap_or("")
        .to_string();
    match response.text().await {
        Ok(text) => {
            if let Ok(parsed) = serde_json::from_str::<Value>(&text) {
                if let Some(error) = parsed.get("error") {
                    if let Some(error) = error.as_str() {
                        return error.to_string();
                    }
                    if let Some(message) = error.get("message").and_then(Value::as_str) {
                        return message.to_string();
                    }
                }
            }
            let clipped: String = text.chars().take(2_000).collect();
            if clipped.is_empty() {
                status_text
            } else {
                clipped
            }
        }
        Err(_) => status_text,
    }
}

pub async fn chat(state: &AppState, request: AiChatRequest) -> Result<AiTextResponse, String> {
    let api_key = resolve_api_key(
        state,
        request.provider_id.as_deref(),
        request.api_key.as_deref(),
    )
    .await;
    if request.api_key_required.unwrap_or(true) && api_key.is_none() {
        return Err(
            "No API key is saved for this provider. Open Settings → AI to add one.".to_string(),
        );
    }

    let messages = clean_messages(&request.messages)?;
    let model = request.model.trim().to_string();
    if model.is_empty() {
        return Err("Set an AI model name in Settings → AI.".to_string());
    }

    let anthropic = request.provider == "anthropic";
    let url = if anthropic {
        anthropic_url(&request.base_url)?
    } else {
        open_ai_url(&request.base_url)?
    };

    let body = if anthropic {
        let mut body = json!({
            "model": model,
            "max_tokens": 4096,
            "messages": messages,
        });
        if let Some(system) = request
            .system
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
        {
            body["system"] = Value::String(system.to_string());
        }
        body
    } else {
        let mut payload_messages = Vec::new();
        if let Some(system) = request
            .system
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
        {
            payload_messages.push(json!({ "role": "system", "content": system }));
        }
        payload_messages.extend(messages);
        json!({
            "model": model,
            "messages": payload_messages,
        })
    };

    let mut builder = state
        .ai_http
        .post(&url)
        .timeout(REQUEST_TIMEOUT)
        .header("content-type", "application/json");
    if anthropic {
        builder = builder.header("anthropic-version", "2023-06-01");
        if let Some(key) = &api_key {
            builder = builder.header("x-api-key", key);
        }
    } else if let Some(key) = &api_key {
        builder = builder.header("authorization", format!("Bearer {key}"));
    }

    let response = builder.json(&body).send().await.map_err(|error| {
        if error.is_timeout() {
            "The AI request timed out after 90 seconds.".to_string()
        } else {
            error.to_string()
        }
    })?;

    if !response.status().is_success() {
        let status = response.status();
        return Err(format!(
            "AI request failed (HTTP {}): {}",
            status.as_u16(),
            read_error(response).await
        ));
    }

    let payload = response
        .json::<Value>()
        .await
        .map_err(|error| error.to_string())?;
    let text = if anthropic {
        extract_anthropic_text(&payload)
    } else {
        extract_open_ai_text(&payload)
    };
    let text = text.trim().to_string();
    if text.is_empty() {
        return Err("The AI provider returned an empty response.".to_string());
    }
    Ok(AiTextResponse { text })
}

pub async fn list_models(
    state: &AppState,
    request: AiModelsRequest,
) -> Result<AiModelsResponse, String> {
    let api_key = resolve_api_key(
        state,
        request.provider_id.as_deref(),
        request.api_key.as_deref(),
    )
    .await;
    if request.api_key_required.unwrap_or(true) && api_key.is_none() {
        return Err(
            "No API key is saved for this provider. Open Settings → AI to add one.".to_string(),
        );
    }

    let anthropic = request.provider == "anthropic";
    let url = if anthropic {
        anthropic_models_url(&request.base_url)?
    } else {
        open_ai_models_url(&request.base_url)?
    };

    let mut builder = state.ai_http.get(&url).timeout(MODELS_TIMEOUT);
    if anthropic {
        builder = builder.header("anthropic-version", "2023-06-01");
        if let Some(key) = &api_key {
            builder = builder.header("x-api-key", key);
        }
    } else if let Some(key) = &api_key {
        builder = builder.header("authorization", format!("Bearer {key}"));
    }

    let response = builder.send().await.map_err(|error| {
        if error.is_timeout() {
            "Loading models timed out after 20 seconds.".to_string()
        } else {
            error.to_string()
        }
    })?;

    if !response.status().is_success() {
        let status = response.status();
        return Err(format!(
            "Could not load models (HTTP {}): {}",
            status.as_u16(),
            read_error(response).await
        ));
    }

    let payload = response
        .json::<Value>()
        .await
        .map_err(|error| error.to_string())?;
    let entries = payload
        .get("data")
        .and_then(Value::as_array)
        .or_else(|| payload.get("models").and_then(Value::as_array))
        .cloned()
        .unwrap_or_default();

    let mut models = entries
        .iter()
        .filter_map(|entry| {
            entry
                .get("id")
                .and_then(Value::as_str)
                .or_else(|| entry.get("name").and_then(Value::as_str))
        })
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .collect::<Vec<_>>();
    models.sort();
    models.dedup();

    Ok(AiModelsResponse { models })
}

#[cfg(test)]
mod tests {
    use super::{
        anthropic_models_url, anthropic_url, normalize_base_url, open_ai_models_url, open_ai_url,
    };

    #[test]
    fn allows_https_and_loopback_http_base_urls() {
        assert_eq!(
            normalize_base_url("https://api.example.com/v1/", "").as_deref(),
            Ok("https://api.example.com/v1")
        );
        assert_eq!(
            normalize_base_url("http://localhost:11434/v1", "").as_deref(),
            Ok("http://localhost:11434/v1")
        );
        assert_eq!(
            normalize_base_url("http://127.0.0.1:11434/v1", "").as_deref(),
            Ok("http://127.0.0.1:11434/v1")
        );
        assert_eq!(
            normalize_base_url("http://[::1]:11434/v1", "").as_deref(),
            Ok("http://[::1]:11434/v1")
        );
        assert_eq!(
            normalize_base_url("", "http://localhost:11434/v1").as_deref(),
            Ok("http://localhost:11434/v1")
        );
    }

    #[test]
    fn rejects_insecure_remote_base_urls() {
        for value in [
            "http://api.example.com/v1",
            "http://192.168.1.5:11434/v1",
            "http://10.0.0.2/v1",
            "ftp://example.com/v1",
            "not a url",
        ] {
            assert!(
                normalize_base_url(value, "").is_err(),
                "{value} should be rejected"
            );
        }
        assert_eq!(
            normalize_base_url("http://example.com/v1", ""),
            Err(
                "The API base URL must use https:// (http:// is only allowed for localhost)."
                    .to_string()
            )
        );
    }

    #[test]
    fn builds_provider_urls() {
        assert_eq!(
            open_ai_url("https://api.example.com/v1/").as_deref(),
            Ok("https://api.example.com/v1/chat/completions")
        );
        assert_eq!(
            open_ai_models_url("https://api.example.com/v1").as_deref(),
            Ok("https://api.example.com/v1/models")
        );
        assert_eq!(
            anthropic_url("https://api.example.com").as_deref(),
            Ok("https://api.example.com/v1/messages")
        );
        assert_eq!(
            anthropic_models_url("https://api.example.com/v1").as_deref(),
            Ok("https://api.example.com/v1/models")
        );
    }
}
