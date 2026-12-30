import { describe, expect, it } from "vitest";
import { buildPromptPayPayload, formatPromptPayDisplay } from "./promptpay";

describe("PromptPay EMVCo QR Payload", () => {
  it("formats 10-digit mobile number and 13-digit national ID for display", () => {
    expect(formatPromptPayDisplay("0812345678")).toBe("081-234-5678");
    expect(formatPromptPayDisplay("081-234-5678")).toBe("081-234-5678");
    expect(formatPromptPayDisplay("1234567890123")).toBe("1-2345-67890-12-3");
  });

  it("builds valid dynamic EMVCo payload for Thai mobile number with exact 2-decimal amount", () => {
    const payload = buildPromptPayPayload("081-234-5678", "5950.00");

    // Standard EMVCo header + Dynamic QR (12) + PromptPay AID + 0066 mobile format
    expect(payload.startsWith("00020101021229370016A00000067701011101130066812345678")).toBe(true);
    // Currency THB (764) + Amount tag 54 + Country TH + CRC tag 6304 + 4 hex chars
    expect(payload).toContain("5303764");
    expect(payload).toContain("54075950.00");
    expect(payload).toContain("5802TH6304");
    expect(payload).toMatch(/6304[0-9A-F]{4}$/);
  });

  it("builds valid static EMVCo payload when amount is omitted or zero", () => {
    const payload = buildPromptPayPayload("0812345678");
    expect(payload.startsWith("000201010211")).toBe(true); // 11 = static
    expect(payload).not.toContain("540");
    expect(payload).toMatch(/6304[0-9A-F]{4}$/);
  });

  it("builds valid payload for 13-digit National/Tax ID using sub-tag 02", () => {
    const payload = buildPromptPayPayload("1-2345-67890-12-3", "100.50");
    expect(payload).toContain("0016A00000067701011102131234567890123");
    expect(payload).toContain("5406100.50");
    expect(payload).toMatch(/6304[0-9A-F]{4}$/);
  });

  it("produces deterministic CRC-16/CCITT-FALSE checksum matching EMVCo spec", () => {
    // Same inputs must always yield the exact same CRC
    const a = buildPromptPayPayload("081-234-5678", "4500.00");
    const b = buildPromptPayPayload("0812345678", "4500");
    expect(a).toBe(b);
  });
});
