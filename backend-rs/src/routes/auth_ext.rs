//! Refresh/revoke token. Đăng nhập bằng mật khẩu thuần — không email, không OAuth.

use axum::body::Bytes;
use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use serde_json::{json, Value};

use crate::error::{AppError, AppResult, RequestId};
use crate::routes::AppState;
use crate::security::{
    create_refresh_token, create_token, decode_refresh_token, hash_password, token_urlsafe_32,
};
use crate::store;
use crate::timefmt;
use crate::validation::{body_object, finish, parse_body, req_str_field};

fn parse_single_field(body: &[u8], key: &str) -> AppResult<String> {
    let mut fields = Vec::new();
    let parsed = parse_body(body, &mut fields);
    let value = match parsed.as_ref().and_then(|v| body_object(v, &mut fields)) {
        Some(obj) => req_str_field(obj, key, &mut fields),
        None => String::new(),
    };
    finish(fields)?;
    Ok(value)
}

/// POST /refresh — issue new tokens via refresh token (rotation).
pub async fn refresh(
    State(state): State<AppState>,
    rid: RequestId,
    body: Bytes,
) -> AppResult<Json<Value>> {
    let refresh_token = parse_single_field(&body, "refresh_token")?;
    let settings = &state.settings;
    let Some((user_id, jti)) = decode_refresh_token(&refresh_token, &settings.jwt_secret) else {
        return Err(AppError::new(
            "INVALID_TOKEN",
            "Refresh token khong hop le.",
            StatusCode::UNAUTHORIZED,
        )
        .with_request_id(&rid));
    };
    let valid_user_id = store::valid_refresh_user(&state.pool, &rid, &jti).await?;
    if valid_user_id.as_deref() != Some(user_id.as_str()) {
        return Err(AppError::new(
            "INVALID_TOKEN",
            "Refresh token khong hop le hoac da thu hoi.",
            StatusCode::UNAUTHORIZED,
        )
        .with_request_id(&rid));
    }
    // Issue new refresh token (rotation).
    let new_jti = token_urlsafe_32();
    let expires_at = {
        let expiry =
            chrono::Utc::now() + chrono::Duration::days(crate::security::REFRESH_DAYS);
        timefmt::py_isoformat(expiry.naive_utc())
    };
    store::revoke_refresh_token(&state.pool, &rid, &jti).await?;
    store::store_refresh_token(&state.pool, &rid, &new_jti, &user_id, &expires_at).await?;
    Ok(Json(json!({
        "access_token": create_token(&user_id, settings.jwt_expiry_days, &settings.jwt_secret),
        "refresh_token": create_refresh_token(&user_id, &new_jti, &settings.jwt_secret),
    })))
}

/// POST /revoke — revoke a refresh token; token rác vẫn trả success để tránh
/// token enumeration.
pub async fn revoke(
    State(state): State<AppState>,
    rid: RequestId,
    body: Bytes,
) -> AppResult<Json<Value>> {
    let refresh_token = parse_single_field(&body, "refresh_token")?;
    if let Some((_, jti)) =
        decode_refresh_token(&refresh_token, &state.settings.jwt_secret)
    {
        store::revoke_refresh_token(&state.pool, &rid, &jti).await?;
    }
    Ok(Json(json!({ "message": "Refresh token da duoc thu hoi." })))
}

/// POST /auth/dev-reset-password — đặt lại mật khẩu TRỰC TIẾP không cần email.
/// Chỉ bật khi ALLOW_DEV_PASSWORD_RESET=1; production từ chối cờ này lúc khởi động.
pub async fn dev_reset_password(
    State(state): State<AppState>,
    rid: RequestId,
    body: Bytes,
) -> AppResult<Json<Value>> {
    if !state.settings.dev_password_reset {
        return Err(AppError::new(
            "NOT_FOUND",
            "Not Found",
            StatusCode::NOT_FOUND,
        )
        .with_request_id(&rid));
    }
    let mut fields = Vec::new();
    let parsed = parse_body(&body, &mut fields);
    let obj = parsed.as_ref().and_then(|v| body_object(v, &mut fields));
    let (username, new_password) = match obj {
        Some(o) => (
            req_str_field(o, "username", &mut fields),
            req_str_field(o, "new_password", &mut fields),
        ),
        None => {
            crate::validation::push_field(&mut fields, "username");
            crate::validation::push_field(&mut fields, "new_password");
            (String::new(), String::new())
        }
    };
    finish(fields)?;

    let user = store::get_user_by_username_tolerant(&state.pool, &rid, &username).await?;
    let Some(user) = user else {
        return Err(AppError::new(
            "NOT_FOUND",
            "Ten nguoi dung khong ton tai.",
            StatusCode::NOT_FOUND,
        )
        .with_request_id(&rid));
    };
    store::update_password(&state.pool, &rid, &user.id, &hash_password(&new_password)).await?;
    store::revoke_all_user_refresh_tokens(&state.pool, &rid, &user.id).await?;
    Ok(Json(json!({ "message": "Dat lai mat khau thanh cong." })))
}
