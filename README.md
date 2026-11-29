# Quanh Ta

> Ghi một lần bạn đã chi bao nhiêu ở một quán → biết "mức chi quen thuộc" của mình → tìm quán quanh đây khớp mức đó.

App mobile (iOS + Android) chạy **hoàn toàn trên máy**: không server, không đăng nhập,
không tài khoản. Dữ liệu chi tiêu, ảnh biên lai và cài đặt nằm trong IndexedDB của máy bạn.

## Vấn đề

Bạn không nhớ quán nào "vừa túi tiền". Giá trên menu thì mỗi nơi một kiểu, review thì
quảng cáo. Nhưng **bạn nhớ mình đã trả bao nhiêu** — và đó là tín hiệu đáng tin hơn.

## Cách hoạt động

1. **Ghi** — trả tiền ở quán: nhập số tiền, số người, địa điểm (hoặc quét QR chuyển khoản).
2. **Hồ sơ mức chi** — app gom các lần chi theo loại địa điểm (quán cà phê, quán ăn,
   trà sữa…) và tính khoảng p25–p75 của **mức chi trên mỗi người**.
3. **Khám phá** — quán quanh bạn được chấm điểm theo mức chi, khoảng cách, loại quán và
   lịch sử ghé. Quán khớp khoảng chi được gắn nhãn **"Phù hợp mức chi tiêu"**.

### Quy ước dữ liệu — đọc trước khi dùng số

Số tiền chuyển khoản **không phải giá món**. Một lần trả 250.000đ có thể là 2 người,
5 người hay cả nhóm. Vì vậy mọi con số trong app đều được gọi là
**"mức chi ghi nhận tại địa điểm"** (chia cho số người), không bao giờ là
"giá trung bình mỗi món" hay "giá niêm yết".

Hệ quả trực tiếp trong code:

- `party_size` là trường bắt buộc của mỗi lần chi — nó là thứ làm con số trên trung thực.
- `spend_per_person` là **thuộc tính dẫn xuất** (`amount / party_size`), không lưu vào DB.
- Quán **chưa có lần chi nào** (ví dụ gợi ý từ OpenStreetMap) không được chấm điểm giá và
  không bao giờ nhận nhãn "Phù hợp mức chi tiêu" — chúng nằm ở nhóm "chưa rõ giá".
- Dưới 3 lần chi cho một loại quán thì khoảng chi là **ước lượng ban đầu** (`isDefault`),
  không phải số đo của bạn.

Chấm điểm: `0.35 × mức chi + 0.30 × khoảng cách + 0.20 × loại quán + 0.15 × lịch sử`.
Trọng số là giả thuyết ban đầu, **chưa được hiệu chỉnh bằng dữ liệu thật** — đừng coi
điểm số là kết luận khoa học.

Không có AI/LLM trong luồng này. Chỉ lọc, xếp hạng và thống kê.

## Ghi trước, định danh sau

Lúc trả tiền bạn đang vội — app **không bắt đặt tên quán**. Chỉ lưu bằng chứng thô:

```
Quét QR → chuyển khoản → chụp/xác nhận ảnh
   ↓
spends: amount, party_size, occurred_at, receipt_blob, scan_lat, scan_lon, raw_qr_name
places:  status="unidentified", lat/lon từ scanPos, raw_qr_name
   ↓  (quán chưa định danh KHÔNG vào thống kê p25–p75)
Mở Lịch sử lúc rảnh → bấm "🔍 Truy tìm quán"
   ↓
App ghép 3 manh mối có sẵn trên máy:
   • toạ độ đã lưu → địa chỉ chữ (Nominatim)
   • ảnh biên lai → BẠN tự nhìn (app không có OCR)
   • raw_qr_name → tên người nhận trên QR
   ↓
Bạn chạm xác nhận → status="verified" + tự gắn category từ món
   ↓
Lần sau đến quán đó: tự khớp trong 50m, không phải tìm lại
```

**Vì sao không dùng `raw_qr_name` làm tên quán:** ở quán nhỏ, tên người nhận trên QR
là tên chủ tài khoản (`NGUYEN VAN A`), không phải tên quán. Ghi vào sẽ lặng lẽ làm sai
dữ liệu. Nó được giữ lại chỉ để làm manh mối khi bạn truy tìm.

Nếu đặt tên trùng với quán đã có trong 50m, hai bản ghi **tự gộp** và mọi khoản chi cũ
được trỏ sang quán đã có.

## Đưa quán từ TikTok/Facebook vào app

TikTok và Facebook **không có API tra cứu địa điểm** (Facebook đóng `search?type=place`
từ 2018, TikTok không có endpoint tìm kiếm nào). Nên app dùng cách thủ công có kiểm soát:

```
Gõ tên quán  →  bấm "tìm trên TikTok"  →  xem video, món, địa chỉ
                                              ↓
                          copy địa chỉ, dán vào ô Địa chỉ
                                              ↓
                    "Tìm toạ độ từ địa chỉ" (Nominatim, miễn phí)
                                              ↓
                            chạm chọn đúng vị trí  →  Lưu
```

Nếu đang đứng tại quán: dùng **"📍 Điền tên từ vị trí hiện tại"** — GPS chính xác hơn
geocode địa chỉ chữ.

**Độ chính xác geocode phụ thuộc cách viết** (đã thử thực tế):

| Địa chỉ nhập | Kết quả |
|---|---|
| `146 Pasteur, Ho Chi Minh City` | ✅ đúng số nhà |
| `Bun bo Hue Nguyen Du Ho Chi Minh` | ✅ đúng quán |
| `Pasteur, Quan 1, Ho Chi Minh` | ❌ không tìm thấy |

Vì vậy kết quả **luôn là gợi ý để chạm chọn**, app không tự lưu theo kết quả đầu tiên.

## Luồng trả tiền

Quét mã là chạy tiếp luôn, không cần bấm thêm:

```
Quét QR  →  đọc số tiền / ngân hàng / STK
         →  chốt GPS ngay lúc quét
         →  tạo phiên chờ + hẹn thông báo 60s
         →  MỞ APP NGÂN HÀNG ngay
         ↓
   [bạn chuyển khoản trong app ngân hàng]
         ↓
   60s sau: 📱 thông báo nhắc chụp biên lai
         ↓
   bấm vào → 📷 camera mở thẳng → chụp → lưu ảnh + GPS
```

QR **không ghi số tiền** thì app dừng lại hỏi số tiền trước, rồi mới mở ngân hàng.

Có thêm nút **🏦 Mở NH tự quét** cho trường hợp muốn quét QR một lần ngay trong app
ngân hàng: chốt GPS, tạo phiên chờ `amount: 0`, hẹn nhắc, mở app. Đổi lại app không
biết số tiền nên popup sau đó sẽ hỏi.

**Lưu ý:** app ngân hàng không nhận số tiền qua deeplink (không ngân hàng VN nào có),
nên số tiền vẫn phải nhập trong app ngân hàng. Muốn tự điền thì dùng **💾 Lưu mã QR**
rồi quét ảnh đó trong app ngân hàng.

**Popup xác nhận sẽ bắt nhập số tiền** khi phiên không có số — không bao giờ lưu một
khoản chi 0 đồng vào lịch sử. Test `bankOnly.test.mjs` khoá hành vi này.

Lưu ý: hầu hết app ngân hàng VN không có deeplink mở thẳng camera quét QR, nên sau khi
mở app bạn vẫn phải chạm thêm 1 lần vào biểu tượng QR trong app đó.

## Chụp biên lai

Trong popup xác nhận sau khi chuyển khoản, native dùng camera plugin (không qua
thư viện ảnh):

| Nút | Việc |
|---|---|
| **📷 Chụp biên lai** | Mở thẳng camera (`CameraSource.Camera`), không hiện menu chọn nguồn |
| Chọn ảnh có sẵn | Mở thư viện (`CameraSource.Photos`) — cho biên lai chụp màn hình từ app ngân hàng |
| **📋 Dán ảnh** | Đọc ảnh từ clipboard — **chỉ iOS** |

**Vì sao dán ảnh chỉ có trên iOS:** `Clipboard.read()` trả ảnh dưới dạng
`data:image/png;base64` trên iOS, nhưng trên Android nó dùng `coerceToText()` nên
chỉ trả về `content://...` — không decode được trong JS. Nên nút đó bị ẩn trên
Android thay vì cho bấm rồi báo lỗi.

Trên web (không phải app native), vẫn dùng `<input type="file">` của trình duyệt.

## Tự điền số tiền khi chuyển khoản

Ngân hàng Việt Nam (kể cả VCB Digibank) **không có deeplink nhận số tiền** — app
không thể mở ngân hàng với số tiền điền sẵn. Cách duy nhất là dùng VietQR:

```
Quét QR → đọc số tiền → bấm "💾 Lưu mã QR"
   ↓
Mở app ngân hàng → "Quét QR" → "Chọn ảnh từ thư viện"
   ↓
Số tài khoản + số tiền + nội dung tự điền 100%
   ↓
Chỉ còn bấm xác nhận chuyển
```

Mã QR do app sinh ra đã có sẵn số tiền trong tag 54 (chuẩn EMVCo), nên máy quét
của ngân hàng đọc ra là điền đúng. Có thêm nút "Chia sẻ mã QR" để gửi qua Zalo.

## Tìm theo món & gợi ý tương tự

Ô tìm kiếm ở tab Khám phá khớp **cả tên quán lẫn tên món**:

- Khớp qua **tên món** → không lọc bán kính (gõ "bún bò" lúc ở nhà vẫn thấy quán ở xa)
- Khớp qua **tên quán** → vẫn lọc trong 3 km
- Không có trong dữ liệu → hiện nút **"Tìm trên TikTok"** với từ khoá đó

Nút **"Quán tương tự"** trên mỗi quán đã có mức chi, tiêu chí:

```
cùng loại quán  +  mức chi chênh ≤ 30%  +  trong 3 km  +  khác chính nó
```

Quán chưa có mức chi không tham gia — không có cơ sở để nói "tương tự".

## Nhắc chụp biên lai

App ngân hàng **không thể** gọi sang app khác khi chuyển khoản xong — cả iOS lẫn Android
đều cô lập app. Nên cách duy nhất chạy được trên cả hai nền tảng là **hẹn thông báo hệ
thống** theo phiên giao dịch chờ:

```
Quét QR → chốt GPS + ngân hàng + số tiền → phiên chờ (IndexedDB)
   ↓ bấm "Đã mở app — lưu & nhắc tôi"
Hẹn LocalNotification sau 60s (đồng bộ, TRƯỚC khi rời app)
   ↓
[Ở app ngân hàng, chuyển khoản]
   ├─ quay lại sớm → huỷ thông báo, mở phiên chờ
   └─ hết giờ → thông báo hiện → bấm vào → màn chụp biên lai mở sẵn
                     ↓
        Chụp ảnh → lưu ảnh + GPS + số tiền → Lịch sử
```

Thời điểm nhắc chỉnh được trong tab **Tài khoản** (30 giây / 60 giây / 2 phút / Tắt).
Mỗi lần hẹn dùng cùng một notification id nên lịch mới luôn ghi đè lịch cũ — không bao
giờ có nhiều thông báo chồng nhau.

## Tính năng

- Ghi lần chi: số tiền, số người, loại, địa điểm, ghi chú.
- Quét QR chuyển khoản để điền số tiền + tên quán (VietQR/EMVCo, JSON, URL, số trần).
- Tạo mã VietQR nhận tiền ngay trên máy (không gọi vietqr.io).
- Ảnh biên lai kèm mỗi giao dịch, lưu trong máy.
- Lịch sử chi tiêu, xoá từng lần chi.
- Bản đồ các quán đã ghi (Leaflet).
- Tìm quán theo tên / loại / khoảng mức chi / bán kính.
- Gợi ý địa điểm từ OpenStreetMap khi cần (cần mạng, đánh dấu rõ là chưa có giá).

## Kiến trúc

```
├── frontend/
│   ├── src/
│   │   ├── store/localDb.js      # IndexedDB: spends, places, pending, settings
│   │   ├── lib/
│   │   │   ├── repo.js           # nghiệp vụ local: ghim địa điểm, confirm phiên chờ, discover
│   │   │   ├── notify.js         # LocalNotification: hẹn / huỷ / bắt sự kiện bấm
│   │   │   ├── qrParse.js        # đọc số tiền từ QR (port của qr.py cũ)
│   │   │   ├── discovery.js      # band p25–p75 + chấm điểm (port của discovery.py cũ)
│   │   │   └── geo.js            # haversine, chuẩn hoá tên quán
│   │   ├── ScanView.jsx          # quét QR + phiên chờ + popup chụp biên lai
│   │   ├── History.jsx           # form ghi chi + lịch sử
│   │   ├── Discover.jsx          # shell (tab), khám phá
│   │   ├── AccountView.jsx       # tài khoản nhận tiền + cài đặt nhắc nhở
│   │   └── components/           # MapView (Leaflet), ReminderSettings
│   ├── android/                  # Capacitor Android
│   ├── ios/                      # Capacitor iOS (Swift Package, không CocoaPods)
│   └── tests/                    # node --test
└── scripts/                      # build-apk.sh, create-release-keystore.sh
```

Dữ liệu **không** rời khỏi máy. Không còn backend, không còn `.env`, không còn JWT.

## Chạy local

```bash
cd frontend
npm ci
npm run dev        # http://localhost:5173
```

Test:

```bash
cd frontend && node --test tests/*.mjs
```

Build bản web:

```bash
cd frontend && npm run build
```

### Android

```bash
./scripts/build-apk.sh             # debug APK
./scripts/build-apk.sh --release   # cần keystore, xem create-release-keystore.sh
```

### iOS

Linux **không build được IPA** (cần Xcode). Hai đường:

1. Máy Mac: `npx cap open ios`, chọn team, Archive.
2. GitHub Actions: workflow `build-ios.yml` chạy trên `macos-latest`, xuất **IPA
   unsigned** — cài lên iPhone bằng AltStore / SideStore / Sideloadly với Apple ID.

```bash
gh workflow run build-ios.yml
gh run download --name quanh-ta-ipa
```

## Chưa làm (cố ý)

- **Biết chính xác bạn đã chuyển khoản chưa** — bất khả thi cả hai nền tảng. Thông báo là
  *nhắc theo giờ*, không phải *xác nhận giao dịch*.
- **OCR đọc số tiền từ ảnh biên lai** — cần mô hình nhận dạng chữ, kém chính xác với ảnh
  chụp màn hình ngân hàng Việt Nam. Bạn tự nhập số tiền.
- **Đọc thông báo ngân hàng** — chỉ Android (`NotificationListenerService`), dễ hỏng khi
  ngân hàng đổi câu chữ, Google Play hạn chế quyền này.
- **Bản đồ offline** — tiles OpenStreetMap cần mạng.
- **Đồng bộ nhiều thiết bị** — dữ liệu chỉ nằm trên máy; đổi máy là mất dữ liệu.
- Chia sẻ cộng đồng, nhập dữ liệu TikTok, LLM, tổ chức/API key/push/report.

## Giới hạn đã biết

- Trọng số chấm điểm chưa hiệu chỉnh; chưa có dữ liệu người dùng thật để đo.
- Khoảng chi theo loại quán cần ≥3 lần chi mới là số đo của bạn, ít hơn thì dùng mặc định.
- Một lần chi lớn cho nhiều người vẫn làm lệch p75 nếu bạn quên nhập `party_size`.
- Gợi ý OSM không có giá — app không suy đoán giá cho chúng.
- Bản đồ cần mạng để tải tile ảnh.
