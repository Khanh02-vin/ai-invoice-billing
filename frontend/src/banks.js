// Danh sách ngân hàng Việt Nam: BIN (6 số) → tên hiển thị + mã app.
// Nhúng sẵn để không phải gọi api.vietqr.io. Thêm ngân hàng mới = thêm 1 dòng.
// Nguồn BIN: chuẩn NAPAS 247 (BIN in trên thẻ/QR của từng ngân hàng).

export const BANKS = {
  "970436": { name: "Vietcombank", app: "vcb" },
  "970415": { name: "VietinBank", app: "vietinbank" },
  "970418": { name: "BIDV", app: "bidv" },
  "970405": { name: "Agribank", app: "agribank" },
  "970422": { name: "MB Bank", app: "mb" },
  "970407": { name: "Techcombank", app: "techcombank" },
  "970416": { name: "ACB", app: "acb" },
  "970432": { name: "VPBank", app: "vpbank" },
  "970423": { name: "TPBank", app: "tpbank" },
  "970403": { name: "Sacombank", app: "sacombank" },
  "970441": { name: "VIB", app: "vib" },
  "970443": { name: "SHB", app: "shb" },
  "970426": { name: "MSB", app: "msb" },
  "970431": { name: "Eximbank", app: "eximbank" },
  "970440": { name: "SeABank", app: "seabank" },
  "970428": { name: "Nam A Bank", app: "namabank" },
  "970448": { name: "OCB", app: "ocb" },
  "970452": { name: "Kienlongbank", app: "kienlongbank" },
  "970437": { name: "HDBank", app: "hdbank" },
  "970454": { name: "VietCapitalBank", app: "vietcapitalbank" },
  "970442": { name: "Hong Leong Bank", app: "hlbank" },
  "970444": { name: "CBBank", app: "cbbank" },
  "970400": { name: "SaigonBank", app: "saigonbank" },
  "970410": { name: "Standard Chartered", app: "" },
  "970433": { name: "VietBank", app: "vietbank" },
  "970430": { name: "PGBank", app: "pgbank" },
  "970449": { name: "LPBank", app: "lpbank" },
  "970425": { name: "ABBANK", app: "abbank" },
  "970429": { name: "SCB", app: "scb" },
  "970427": { name: "VietABank", app: "vietabank" },
  "970434": { name: "Indovina Bank", app: "indovinabank" },
  "970438": { name: "BaoViet Bank", app: "baovietbank" },
  "970457": { name: "Woori Bank", app: "wooribank" },
  "970458": { name: "UOB", app: "uob" },
};

export function bankName(bin) {
  return BANKS[String(bin)]?.name || (bin ? `BIN ${bin}` : "");
}

// Danh sách cho ô chọn: sắp theo tên.
export const BANK_OPTIONS = Object.entries(BANKS)
  .map(([bin, info]) => ({ bin, ...info }))
  .sort((a, b) => a.name.localeCompare(b.name, "vi"));

// ---------------------------------------------------------------------------
// URL scheme / package name để mở app ngân hàng.
//
// Dữ liệu này KHÔNG có nguồn chuẩn công khai và mỗi ngân hàng tự đặt — có thể
// sai hoặc đổi bất cứ lúc nào. Vì vậy:
//   - thiếu entry → app không thử mở, chỉ chép clipboard;
//   - mở thất bại → rơi về clipboard (xem openBankApp).
// Thêm ngân hàng = thêm 1 dòng { scheme, package }.
// ---------------------------------------------------------------------------
export const BANK_APPS = {
  vcb: { scheme: "vcbdigibank://", package: "com.VCB" },
  vietinbank: { scheme: "vietinbankipay://", package: "vn.vietinbank.ipay" },
  bidv: { scheme: "bidvsmartbanking://", package: "com.vnpay.bidvsmartbanking" },
  agribank: { scheme: "agribankmobile://", package: "com.vnpay.agribankmobile" },
  mb: { scheme: "mbmobile://", package: "com.mbmobile" },
  techcombank: { scheme: "techcombankmobile://", package: "vn.com.techcombank.mobile" },
  acb: { scheme: "acbmobile://", package: "com.acb.acbmobile" },
  vpbank: { scheme: "vpbankneo://", package: "vn.vpbank.neo" },
  tpbank: { scheme: "tpbankmobile://", package: "com.tpb.tpbankmobile" },
  sacombank: { scheme: "sacombankpay://", package: "com.sacombank.sacombankpay" },
  vib: { scheme: "vibdigi://", package: "com.vib.vibdigi" },
  shb: { scheme: "shbmobile://", package: "vn.shb.shbmobile" },
  msb: { scheme: "msbmobile://", package: "vn.com.msb.msbmobile" },
  hdbank: { scheme: "hdbankmobile://", package: "com.hdbank.mobilebanking" },
  ocb: { scheme: "ocbmobile://", package: "com.ocb.ocbmobile" },
  eximbank: { scheme: "eximbankmobile://", package: "com.eximbank.mobile" },
  seabank: { scheme: "seabank://", package: "com.seabank.mobile" },
  namabank: { scheme: "namabank://", package: "com.namabank.mobile" },
  kienlongbank: { scheme: "kienlongbank://", package: "com.kienlongbank.mobile" },
  vietcapitalbank: { scheme: "vietcapital://", package: "com.vietcapitalbank.mobile" },
  vietbank: { scheme: "vietbank://", package: "com.vietbank.mobile" },
  cbbank: { scheme: "cbbank://", package: "com.cbbank.mobile" },
  saigonbank: { scheme: "saigonbank://", package: "com.saigonbank.mobile" },
  abbank: { scheme: "abbankmobile://", package: "com.abbank.mobile" },
  baovietbank: { scheme: "baovietbank://", package: "com.baovietbank.mobile" },
  hlbank: { scheme: "hlbankmobile://", package: "com.hlbank.mobile" },
  indovinabank: { scheme: "indovinabank://", package: "com.indovinabank.mobile" },
  lpbank: { scheme: "lpbank://", package: "com.lpbank.mobile" },
  pgbank: { scheme: "pgbankmobile://", package: "com.pgbank.mobile" },
  scb: { scheme: "scbmobile://", package: "com.scb.mobile" },
  uob: { scheme: "uobmighty://", package: "com.uob.mightyvn" },
  vietabank: { scheme: "vietabankmobile://", package: "com.vietabank.mobile" },
  wooribank: { scheme: "wooribank://", package: "com.wooribank.mobile" },
};

/** Cấu hình mở app cho một BIN; null nghĩa là không biết → chỉ chép clipboard. */
export function bankApp(bin) {
  const app = BANKS[String(bin)]?.app;
  return app ? BANK_APPS[app] || null : null;
}

