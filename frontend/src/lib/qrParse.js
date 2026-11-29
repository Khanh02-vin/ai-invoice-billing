// Đọc số tiền từ nội dung QR — port của src/qr.py.
//
// Nhận bốn dạng thường gặp: JSON, URL có query, chuỗi số thuần, và VietQR/EMVCo
// (dạng TLV in trên bill chuyển khoản của ngân hàng Việt Nam). Không hiểu gì thì
// trả null để UI bắt người dùng tự nhập — không bao giờ đoán bừa ra một con số.

export const MIN_AMOUNT = 1_000;
export const MAX_AMOUNT = 100_000_000;

const AMOUNT_KEYS = new Set([
  "amount", "sotien", "tongtien", "tong", "total", "totalamount", "price", "tien", "giatri",
]);
const PARTY_KEYS = new Set(["peoplesize", "partysize", "songuoi", "people", "guests", "quantity", "soluong"]);
const MERCHANT_KEYS = new Set(["merchantname", "merchant", "shopname", "shop", "storename", "tenquan", "name"]);

function normKey(key) {
  return String(key).trim().toLowerCase().replace(/_/g, "").replace(/-/g, "").replace(/ /g, "");
}

/** "125.000đ", "125k", 125000 → 125000. Ngoài khoảng hợp lý → null. */
function toInt(value) {
  if (typeof value === "boolean" || value === null || value === undefined) return null;
  let number;
  if (typeof value === "number") {
    number = Math.trunc(value);
  } else if (typeof value === "string") {
    let text = value.trim().toLowerCase();
    for (const junk of ["vnđ", "vnd", "₫", "đ", "\u00a0", " "]) text = text.split(junk).join("");
    let multiplier = 1;
    if (text.endsWith("k")) {
      multiplier = 1_000;
      text = text.slice(0, -1);
    }
    text = text.split(".").join("").split(",").join("");
    if (!/^\d+$/.test(text)) return null;
    number = parseInt(text, 10) * multiplier;
  } else {
    return null;
  }
  if (!(MIN_AMOUNT <= number && number <= MAX_AMOUNT)) return null;
  return number;
}

/** Số người là số nhỏ — không dùng chung ngưỡng tiền với toInt. */
function toCount(value) {
  if (typeof value === "boolean" || value === null || value === undefined) return null;
  if (typeof value === "number") return Math.trunc(value);
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return parseInt(value.trim(), 10);
  return null;
}

function first(data, keys) {
  for (const [key, value] of Object.entries(data)) {
    if (keys.has(normKey(key))) return value;
  }
  return undefined;
}

function fromJson(raw) {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function fromQuery(raw) {
  const at = raw.indexOf("?");
  if (at < 0) return null;
  const query = raw.slice(at + 1);
  if (!query) return null;
  const out = {};
  for (const [key, value] of new URLSearchParams(query)) out[key] = value;
  return Object.keys(out).length ? out : null;
}

/** Tách chuỗi EMVCo: 2 số tag + 2 số độ dài + giá trị, lặp đến hết. */
function tlvFields(text) {
  const fields = {};
  let index = 0;
  while (index + 4 <= text.length) {
    const tag = text.slice(index, index + 2);
    const length = text.slice(index + 2, index + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(length)) break;
    const size = parseInt(length, 10);
    const value = text.slice(index + 4, index + 4 + size);
    if (value.length !== size) break;
    if (!(tag in fields)) fields[tag] = value;
    index += 4 + size;
  }
  return fields;
}

/** Tag 54: "125000" hoặc "125000.00" — không đọc hàng nghìn kiểu Việt Nam. */
function emvAmount(value) {
  if (!value) return null;
  const text = value.trim();
  let number;
  if (/^\d+$/.test(text)) number = parseInt(text, 10);
  else if (/^\d+\.\d{1,2}$/.test(text)) number = Math.round(parseFloat(text));
  else return null;
  if (!(MIN_AMOUNT <= number && number <= MAX_AMOUNT)) return null;
  return number;
}

/**
 * VietQR/EMVCo → { amount, merchant }. Chỉ nhận khi có tag 53 (mã tiền tệ).
 * QR tĩnh không có tag 54: amount null nhưng vẫn giữ tên quán.
 */
function fromEmv(raw) {
  const fields = tlvFields(raw);
  if (!fields["53"]) return null;
  const merchant = (fields["59"] || "").trim() || null;
  return { amount: emvAmount(fields["54"]), merchant };
}

/**
 * Tag 38 → { bankBin, account }. Chỉ nhận GUI NAPAS "A000000727" —
 * tag 38 của ví khác cũng là TLV nhưng đánh số khác, đọc bừa là chuyển nhầm người.
 */
function emvBankAccount(raw) {
  const nested = tlvFields(tlvFields(raw)["38"] || "");
  if (nested["00"] !== "A000000727") return null;
  const inner = tlvFields(nested["01"] || "");
  const bankBin = (inner["00"] || "").trim();
  const account = (inner["01"] || "").trim();
  if (!(/^\d{6}$/.test(bankBin))) return null;
  if (!/^[0-9A-Za-z]{4,32}$/.test(account)) return null;
  return { bankBin, account };
}

/**
 * Có phải VietQR thật không (đủ để chuyển khoản ngay)?
 *
 * Chỉ khi giải mã được tag 38 với GUI NAPAS `A000000727` và có BIN + số tài
 * khoản hợp lệ. Đây là điều kiện để app TỰ ĐỘNG mở ngân hàng — quầy thu ngân VN
 * hay đặt 2-3 mã cạnh nhau (Wi-Fi, Zalo, tích điểm, khuyến mãi `?amount=`), và
 * không được để camera lướt trúng mã lạ rồi đẩy người dùng sang app ngân hàng.
 */
export function isVietQr(parsed) {
  return Boolean(parsed?.bank_bin && parsed?.account);
}

/**
 * @param {string} text nội dung QR
 * @returns {{amount: ?number, party_size: ?number, merchant_name: ?string, bank_bin: ?string, account: ?string, raw: string}}
 */
export function parseQrText(text) {
  const raw = (text || "").trim();
  let amount = null;
  let partySize = null;
  let merchantName = null;
  let bankBin = null;
  let account = null;

  const data = fromJson(raw) || fromQuery(raw);
  if (data) {
    amount = toInt(first(data, AMOUNT_KEYS));
    partySize = toCount(first(data, PARTY_KEYS));
    const name = first(data, MERCHANT_KEYS);
    merchantName = (name === undefined || name === null ? "" : String(name).trim()) || null;
  }

  const emv = fromEmv(raw);
  if (emv) {
    if (amount === null) amount = emv.amount;
    if (merchantName === null) merchantName = emv.merchant;
    const bank = emvBankAccount(raw);
    if (bank) {
      bankBin = bank.bankBin;
      account = bank.account;
    }
  }

  if (amount === null) amount = toInt(raw);

  if (partySize !== null && !(1 <= partySize && partySize <= 50)) partySize = null;
  return { amount, party_size: partySize, merchant_name: merchantName, bank_bin: bankBin, account, raw };
}
