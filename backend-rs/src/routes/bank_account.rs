//! Tài khoản ngân hàng của user — mirror `src/routers/bank_account.py`.

use axum::body::Bytes;
use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use serde_json::{json, Value};

use crate::error::{AppError, AppResult, RequestId};
use crate::extract::CurrentUser;
use crate::routes::AppState;
use crate::store;
use crate::validation::{body_object, finish, opt_str_field, parse_body};

fn invalid(rid: &RequestId, field: &str) -> AppError {
    let message = match field {
        "bank_bin" => "Mã ngân hàng (BIN) phải là 6 chữ số.",
        "account" => "Số tài khoản phải gồm 6-19 chữ số.",
        _ => "Dữ liệu đầu vào không hợp lệ.",
    };
    AppError::new("VALIDATION_ERROR", message, StatusCode::BAD_REQUEST).with_request_id(rid)
}

fn payload(row: Option<store::LinkedBankRow>) -> Value {
    match row {
        None => Value::Null,
        Some(r) => json!({
            "bank_bin": r.bank_bin,
            "account": r.account,
            "account_name": r.account_name,
            "bank_app_id": r.bank_app_id,
        }),
    }
}

/// GET /auth/bank-account
pub async fn get_account(
    State(state): State<AppState>,
    rid: RequestId,
    user: CurrentUser,
) -> AppResult<Json<Value>> {
    let row = store::get_linked_bank(&state.pool, &rid, &user.id).await?;
    Ok(Json(json!({ "account": payload(row) })))
}

/// PUT /auth/bank-account
pub async fn put_account(
    State(state): State<AppState>,
    rid: RequestId,
    user: CurrentUser,
    body: Bytes,
) -> AppResult<Json<Value>> {
    let mut fields = Vec::new();
    let parsed = parse_body(&body, &mut fields);
    let obj = parsed.as_ref().and_then(|v| body_object(v, &mut fields));
    let (bank_bin, account, account_name, bank_app_id) = match obj {
        Some(o) => (
            opt_str_field(o, "bank_bin", &mut fields).unwrap_or_default(),
            opt_str_field(o, "account", &mut fields).unwrap_or_default(),
            opt_str_field(o, "account_name", &mut fields).unwrap_or_default(),
            opt_str_field(o, "bank_app_id", &mut fields).unwrap_or_default(),
        ),
        None => (String::new(), String::new(), String::new(), String::new()),
    };
    finish(fields)?;

    let bank_bin = bank_bin.trim().to_owned();
    let account = account.trim().to_owned();
    if bank_bin.len() != 6 || !bank_bin.bytes().all(|b| b.is_ascii_digit()) {
        return Err(invalid(&rid, "bank_bin"));
    }
    if !(6..=19).contains(&account.len()) || !account.bytes().all(|b| b.is_ascii_digit()) {
        return Err(invalid(&rid, "account"));
    }
    let account_name = account_name.trim();
    let bank_app_id = bank_app_id.trim();
    if account_name.chars().count() > 64 || bank_app_id.chars().count() > 32 {
        return Err(invalid(&rid, "account_name"));
    }

    store::upsert_linked_bank(
        &state.pool,
        &rid,
        &user.id,
        &bank_bin,
        &account,
        account_name,
        bank_app_id,
    )
    .await?;
    let row = store::get_linked_bank(&state.pool, &rid, &user.id).await?;
    Ok(Json(json!({ "account": payload(row) })))
}

/// DELETE /auth/bank-account
pub async fn delete_account(
    State(state): State<AppState>,
    rid: RequestId,
    user: CurrentUser,
) -> AppResult<Json<Value>> {
    if !store::delete_linked_bank(&state.pool, &rid, &user.id).await? {
        return Err(AppError::new(
            "NOT_LINKED",
            "Chưa có tài khoản ngân hàng nào được liên kết.",
            StatusCode::NOT_FOUND,
        )
        .with_request_id(&rid));
    }
    Ok(Json(json!({ "message": "Đã bỏ liên kết tài khoản ngân hàng." })))
}
