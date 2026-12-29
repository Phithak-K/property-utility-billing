/**
 * Thai PromptPay EMVCo Merchant-Presented QR Payload Generator
 * Supports 10-digit Thai mobile numbers (08x-xxx-xxxx -> 00668xxxxxxxx)
 * and 13-digit National ID / Tax ID, with exact 2-decimal THB amount & CRC-16/CCITT-FALSE.
 */

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, "0");
  return `${id}${len}${value}`;
}

function crc16CCITT(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function sanitizeDigits(raw: string): string {
  return raw.replace(/\D/g, "");
}

export function formatPromptPayDisplay(target: string): string {
  const digits = sanitizeDigits(target);
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 13) {
    return `${digits.slice(0, 1)}-${digits.slice(1, 5)}-${digits.slice(5, 10)}-${digits.slice(10, 12)}-${digits.slice(12)}`;
  }
  return target;
}

export function buildPromptPayPayload(target: string, amountStr?: string): string {
  const digits = sanitizeDigits(target);
  let targetSubTag: string;

  if (digits.length === 13) {
    // National ID / Tax ID (sub-tag 02)
    targetSubTag = tlv("02", digits);
  } else {
    // Thai mobile phone (sub-tag 01, format 0066 + 9 digits without leading 0)
    const normalized = digits.startsWith("0")
      ? `0066${digits.slice(1)}`
      : digits.startsWith("66")
        ? `00${digits}`
        : `0066${digits}`;
    targetSubTag = tlv("01", normalized.slice(0, 13));
  }

  const merchantAccountInfo = tlv(
    "29",
    tlv("00", "A000000677010111") + targetSubTag
  );

  const amountNum = amountStr ? Number(amountStr) : 0;
  const hasAmount = !Number.isNaN(amountNum) && amountNum > 0;

  const body =
    tlv("00", "01") + // Payload Format Indicator
    tlv("01", hasAmount ? "12" : "11") + // 12 = Dynamic (with amount), 11 = Static
    merchantAccountInfo +
    tlv("53", "764") + // Currency: THB (ISO 4217 = 764)
    (hasAmount ? tlv("54", amountNum.toFixed(2)) : "") +
    tlv("58", "TH") + // Country Code
    "6304"; // CRC tag + length

  return body + crc16CCITT(body);
}

export const DEFAULT_PROMPTPAY_ID =
  process.env.NEXT_PUBLIC_PROMPTPAY_ID?.trim() || "081-234-5678";
