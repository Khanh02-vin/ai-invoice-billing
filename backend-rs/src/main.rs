//! Điểm vào: `serve` (mặc định) hoặc `reset-password <username> <password>`.
//!
//! reset-password dùng ĐÚNG hàm hash và bảng refresh_tokens của server, để
//! image production (chỉ có Rust, không Python) vẫn đặt lại mật khẩu được:
//!
//!   docker compose -f compose.prod.yml exec backend-rs \
//!     quanh-ta-backend reset-password <username> <new_password>

use quanh_ta_backend::error::RequestId;
use quanh_ta_backend::security::hash_password;
use quanh_ta_backend::{db, routes::{build_router, AppState}, settings::Settings, store};

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(String::as_str) {
        Some("reset-password") => {
            let (Some(username), Some(password)) = (args.get(2), args.get(3)) else {
                eprintln!("Dùng: quanh-ta-backend reset-password <username> <new_password>");
                std::process::exit(2);
            };
            if password.len() < 6 {
                eprintln!("Mật khẩu phải có ít nhất 6 ký tự.");
                std::process::exit(2);
            }
            if let Err(err) = reset_password(username, password).await {
                eprintln!("{err}");
                std::process::exit(1);
            }
        }
        Some(other) => {
            eprintln!("Lệnh không hợp lệ: {other}");
            eprintln!("Dùng: quanh-ta-backend [serve | reset-password <username> <new_password>]");
            std::process::exit(2);
        }
        None => serve().await,
    }
}

async fn open_db(settings: &Settings) -> db::Pool {
    let pool = match db::connect(&settings.database_path).await {
        Ok(pool) => pool,
        Err(err) => {
            eprintln!("Không mở được SQLite {}: {err}", settings.database_path);
            std::process::exit(1);
        }
    };
    if let Err(err) = db::ensure_schema(&pool).await {
        eprintln!("Không tạo được schema: {err}");
        std::process::exit(1);
    }
    pool
}

async fn reset_password(username: &str, password: &str) -> Result<(), String> {
    let settings = Settings::from_env();
    let pool = open_db(&settings).await;
    let rid = RequestId(quanh_ta_backend::security::new_request_id());

    let user = store::get_user_by_username_tolerant(&pool, &rid, username)
        .await
        .map_err(|e| format!("Lỗi truy vấn: {}", e.message))?
        .ok_or_else(|| format!("Không tìm thấy user '{username}'."))?;

    store::update_password(&pool, &rid, &user.id, &hash_password(password))
        .await
        .map_err(|e| format!("Cập nhật mật khẩu thất bại: {}", e.message))?;
    store::revoke_all_user_refresh_tokens(&pool, &rid, &user.id)
        .await
        .map_err(|e| format!("Thu hồi phiên thất bại: {}", e.message))?;

    println!("Đã đặt lại mật khẩu cho '{}' và thu hồi mọi phiên.", user.username);
    Ok(())
}

async fn serve() {
    let settings = Settings::from_env();
    if let Err(err) = settings.ensure_production_readiness() {
        eprintln!("{err}");
        std::process::exit(1);
    }
    let pool = open_db(&settings).await;

    let port = settings.port;
    let http = reqwest::Client::new();
    let app = build_router(AppState {
        pool,
        settings,
        http,
        limiter: std::sync::Arc::new(quanh_ta_backend::rate_limit::RateLimiter::default()),
    });
    let addr = format!("0.0.0.0:{port}");
    match tokio::net::TcpListener::bind(&addr).await {
        Ok(listener) => {
            eprintln!("Quanh Ta backend (Rust/Axum) đang nghe tại http://{addr}");
            if let Err(err) = axum::serve(
                listener,
                app.into_make_service_with_connect_info::<std::net::SocketAddr>(),
            )
            .await
            {
                eprintln!("Lỗi server: {err}");
                std::process::exit(1);
            }
        }
        Err(err) => {
            eprintln!("Không bind được {addr}: {err}");
            std::process::exit(1);
        }
    }
}
