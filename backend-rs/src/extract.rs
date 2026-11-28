//! Extractors: RequestId và CurrentUser (bearer JWT → user, như api/deps.py).

use axum::extract::FromRequestParts;
use axum::http::header;
use axum::http::request::Parts;
use axum::http::StatusCode;

use crate::error::{AppError, RequestId};
use crate::routes::AppState;
use crate::security::decode_token;
use crate::store;

pub fn rid_from_parts(parts: &Parts) -> RequestId {
    parts
        .extensions
        .get::<RequestId>()
        .cloned()
        .unwrap_or_else(|| RequestId(crate::security::new_request_id()))
}

impl FromRequestParts<AppState> for RequestId {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(
        parts: &mut Parts,
        _state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        Ok(rid_from_parts(parts))
    }
}

/// IP client đáng tin cậy — mirror _client_ip_from_scope của Python.
///
/// Chỉ tin header khi peer kết nối nằm trong RATE_LIMIT_TRUSTED_PROXIES.
/// Lấy phần tử CUỐI của X-Forwarded-For: Caddy **append** IP của peer thật vào
/// cuối, còn phần đầu do client tự gửi nên giả mạo được. (Đã kiểm chứng: client
/// gửi "6.6.6.6" → upstream nhận "6.6.6.6, 127.0.0.1", IP Caddy nằm ở cuối.)
///
/// KHÔNG dùng X-Real-IP: Caddy mặc định không đặt header này, nên giá trị đến
/// từ chính client — tin nó là mở đường né rate limit bằng header giả.
pub struct ClientIp(pub String);

/// Chọn IP client từ peer + header. Tách riêng để test không cần HTTP.
pub fn resolve_client_ip(peer: &str, trusted: &[String], forwarded_for: Option<&str>) -> String {
    if trusted.is_empty() || !trusted.iter().any(|p| p == peer) {
        return peer.to_owned();
    }
    forwarded_for
        .and_then(|v| v.rsplit(',').next())
        .map(|s| s.trim())
        .and_then(|s| s.parse::<std::net::IpAddr>().ok())
        .map(|ip| ip.to_string())
        .unwrap_or_else(|| peer.to_owned())
}

impl FromRequestParts<AppState> for ClientIp {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let peer = parts
            .extensions
            .get::<axum::extract::ConnectInfo<std::net::SocketAddr>>()
            .map(|c| c.0.ip().to_string())
            .unwrap_or_else(|| "unknown".to_owned());

        let forwarded = parts
            .headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok());

        Ok(Self(resolve_client_ip(
            &peer,
            &state.settings.rate_limit_trusted_proxies,
            forwarded,
        )))
    }
}

/// User từ JWT bearer. 401 khi thiếu header hoặc token không hợp lệ —
/// khớp current_user() của Python (HTTPBearer auto_error=False).
pub struct CurrentUser {
    pub id: String,
    pub username: String,
    pub email: String,
    pub password_hash: String,
}

impl FromRequestParts<AppState> for CurrentUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let rid = rid_from_parts(parts);
        let unauthorized_invalid = || {
            AppError::new("UNAUTHORIZED", "Token không hợp lệ.", StatusCode::UNAUTHORIZED)
                .with_request_id(&rid)
        };
        // "Bearer <token>" — scheme không phân biệt hoa/thường như Starlette
        let token = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.split_once(' '))
            .filter(|(scheme, _)| scheme.eq_ignore_ascii_case("bearer"))
            .map(|(_, rest)| rest.trim());
        let Some(token) = token.filter(|t| !t.is_empty()) else {
            return Err(AppError::unauthorized(&rid));
        };
        let Some(user_id) = decode_token(token, &state.settings.jwt_secret) else {
            return Err(unauthorized_invalid());
        };
        let user = store::get_user_by_id(&state.pool, &rid, &user_id).await?;
        match user {
            Some(u) => Ok(Self {
                id: u.id,
                username: u.username,
                email: u.email,
                password_hash: u.password_hash,
            }),
            None => Err(unauthorized_invalid()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::resolve_client_ip;

    fn trusted() -> Vec<String> {
        vec!["172.28.0.10".to_owned()]
    }

    #[test]
    fn uses_last_forwarded_for_from_caddy() {
        // Caddy append IP thật vào cuối; phần đầu là client tự gửi (giả mạo).
        assert_eq!(
            resolve_client_ip("172.28.0.10", &trusted(), Some("6.6.6.6, 203.0.113.9")),
            "203.0.113.9"
        );
    }

    #[test]
    fn single_forwarded_value_is_the_peer() {
        assert_eq!(
            resolve_client_ip("172.28.0.10", &trusted(), Some("203.0.113.9")),
            "203.0.113.9"
        );
    }

    #[test]
    fn ignores_headers_from_untrusted_peer() {
        assert_eq!(
            resolve_client_ip("198.51.100.7", &trusted(), Some("1.2.3.4")),
            "198.51.100.7"
        );
    }

    #[test]
    fn ignores_headers_when_no_trusted_proxies_configured() {
        assert_eq!(
            resolve_client_ip("127.0.0.1", &[], Some("1.2.3.4")),
            "127.0.0.1"
        );
    }

    #[test]
    fn falls_back_to_peer_on_garbage_header() {
        assert_eq!(
            resolve_client_ip("172.28.0.10", &trusted(), Some("not-an-ip")),
            "172.28.0.10"
        );
    }
}
