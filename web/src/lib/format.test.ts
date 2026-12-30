import { describe, expect, it } from "vitest";
import {
  currentBillingPeriod,
  formatDecimal,
  formatTHB,
  formatTimestamp,
} from "./format";

describe("Formatting Utilities", () => {
  it("formats THB currency strings with 2 decimal places", () => {
    const formatted = formatTHB("4500.00");
    expect(formatted).toContain("4,500.00");
    expect(formatted).toContain("฿");
  });

  it("handles invalid THB values safely without NaN", () => {
    expect(formatTHB("not-a-number")).toBe("฿0.00");
  });

  it("formats decimal meter readings with 2 decimal places", () => {
    expect(formatDecimal("1250.5")).toBe("1,250.50");
    expect(formatDecimal("invalid")).toBe("0.00");
  });

  it("returns current billing period in YYYY-MM format", () => {
    expect(currentBillingPeriod()).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
  });

  it("formats ISO timestamps and handles null/empty safely", () => {
    expect(formatTimestamp(null)).toBe("-");
    expect(formatTimestamp(undefined)).toBe("-");
    expect(formatTimestamp("")).toBe("-");
    expect(formatTimestamp("2026-12-29T08:00:00Z")).not.toBe("-");
  });
});
