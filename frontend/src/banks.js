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
