#!/usr/bin/env bash
# Tạo release keystore CỐ ĐỊNH cho app — chỉ chạy MỘT LẦN, rồi cất kỹ.
#
#   ./scripts/create-release-keystore.sh
#
# Vì sao phải giữ: Android nhận diện app bằng (applicationId + chữ ký). Nếu mất
# keystore hoặc tạo keystore mới, bản cập nhật sẽ KHÔNG cài đè được — người dùng
# buộc phải gỡ app cũ (mất dữ liệu đã lưu trên máy).
#
# Kết quả:
#   frontend/android/quanh-ta-release.keystore   ← SAO LƯU file này
#   frontend/android/keystore.properties         ← mật khẩu (đã git-ignore)
#
# Cả hai đều nằm trong .gitignore. Đừng commit, đừng đưa lên chat/cloud công khai.
set -euo pipefail

cd "$(dirname "$0")/.."
OUT_DIR="frontend/android"
KEYSTORE="$OUT_DIR/quanh-ta-release.keystore"
PROPS="$OUT_DIR/keystore.properties"
ALIAS="quanh-ta"

if [ -f "$KEYSTORE" ]; then
  echo "ĐÃ CÓ $KEYSTORE — không ghi đè."
  echo "Ghi đè sẽ làm mọi bản cập nhật sau không cài đè được. Xoá tay nếu thật sự muốn tạo mới."
  exit 1
fi

export JAVA_HOME="${JAVA_HOME:-/home/khanh/androidsdk/jdk-21.0.5+11}"
KEYTOOL="$JAVA_HOME/bin/keytool"
[ -x "$KEYTOOL" ] || KEYTOOL="$(command -v keytool)"

PASSWORD=$(python3 -c 'import secrets,string; a=string.ascii_letters+string.digits; print("".join(secrets.choice(a) for _ in range(32)))')

"$KEYTOOL" -genkeypair -v \
  -keystore "$KEYSTORE" \
  -alias "$ALIAS" \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass "$PASSWORD" -keypass "$PASSWORD" \
  -dname "CN=Quanh Ta, O=Quanh Ta, C=VN"

cat > "$PROPS" <<EOF
storeFile=quanh-ta-release.keystore
storePassword=$PASSWORD
keyAlias=$ALIAS
keyPassword=$PASSWORD
versionCode=1
versionName=1.0
EOF

chmod 600 "$KEYSTORE" "$PROPS"

cat <<MSG

✅ Đã tạo:
   $KEYSTORE
   $PROPS

⚠️  SAO LƯU NGAY file keystore + mật khẩu ở nơi an toàn (USB/1Password).
    Mất = không phát hành được bản cập nhật cài đè, người dùng phải gỡ app.

Bản phát hành tiếp theo (tăng versionCode trong keystore.properties trước):
   VITE_API_BASE=https://<domain> ./scripts/build-apk.sh --release
MSG
