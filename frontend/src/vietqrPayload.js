// Tự dựng chuỗi QR chuyển khoản NAPAS 247 (EMVCo TLV) — không gọi vietqr.io.
// Chuẩn tham chiếu: NAPAS QR Interoperability Specification (EMVCo QRCPS).
// Backend src/qr.py đọc ngược đúng chuỗi này nên tạo và quét khớp nhau.

// CRC16-CCITT (poly 0x1021, init 0xFFFF, không XOR cuối) — theo EMVCo.
function crc16(text) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

// TLV: tag(2) + length(2, độ dài BYTE của value) + value.
function tlv(tag, value) {
  const text = String(value);
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > 99) throw new Error(`Giá trị tag ${tag} quá dài (${bytes} byte).`);
  return `${tag}${String(bytes).padStart(2, "0")}${text}`;
}

// Nội dung chuyển khoản phải là ASCII: bỏ dấu tiếng Việt + ký tự ngoài ASCII.
// Nếu để nguyên "Cà phê", TLV sẽ ghi 6 nhưng thực tế 9 byte UTF-8 → QR hỏng.
export function toAscii(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // dấu kết hợp
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^\x20-\x7E]/g, "") // bỏ ký tự không in được / ngoài ASCII
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Dựng payload QR NAPAS 247.
 * @param {{bankBin: string, account: string, amount?: number, content?: string}} p
 * @returns {string}
 */
export function buildVietQrPayload({ bankBin, account, amount = 0, content = "" }) {
  const bin = String(bankBin || "").trim();
  const acct = String(account || "").trim();
  if (!/^\d{6}$/.test(bin) || !/^[0-9A-Za-z]{4,19}$/.test(acct)) {
    throw new Error("Thiếu mã ngân hàng hoặc số tài khoản hợp lệ.");
  }

  const hasAmount = Number(amount) > 0;

  // Tag 38 — Merchant Account Information (NAPAS):
  //   00: A000000727  (GUI của NAPAS)
  //   01: { 00: BIN, 01: số tài khoản }  (beneficiary organization)
  //   02: QRIBFTTA    (service code: chuyển nhanh tới tài khoản)
  const beneficiary = tlv("00", bin) + tlv("01", acct);
  const merchantAccount =
    tlv("38", tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA"));

  // EMVCo yêu cầu các tag ở cấp gốc theo thứ tự TĂNG DẦN:
  //   00, 01, 38, 53, 54, 58, 62, 63. Tag 54 phải đứng TRƯỚC 58 — app ngân hàng
  //   đọc tuần tự, gặp 58 rồi mới thấy 54 có thể bỏ qua số tiền.
  let payload =
    tlv("00", "01") + // payload format indicator
    tlv("01", hasAmount ? "12" : "11") + // 11 = QR tĩnh, 12 = QR động (có số tiền)
    merchantAccount +
    tlv("53", "704"); // tiền tệ: VND

  if (hasAmount) payload += tlv("54", String(Math.round(Number(amount))));

  payload += tlv("58", "VN"); // quốc gia

  const purpose = toAscii(content).slice(0, 25);
  if (purpose) payload += tlv("62", tlv("08", purpose));

  payload += "6304";
  return payload + crc16(payload);
}
