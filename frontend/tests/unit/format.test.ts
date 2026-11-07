import { describe, expect, it } from "vitest";

import { formatDate, formatINR, formatQuantity, maskGSTIN, toNumber } from "@/lib/format";

describe("format", () => {
  it("uses Indian digit grouping for rupees", () => {
    expect(formatINR("1234567.8")).toBe("₹12,34,567.80");
    expect(formatINR(1000, false)).toBe("1,000.00");
    expect(formatINR(null)).toBe("–");
  });
  it("formats quantities and dates", () => {
    expect(formatQuantity("1250.500")).toBe("1,250.5");
    expect(formatDate("2025-06-14")).toBe("14 Jun 2025");
  });
  it("groups GSTINs for proof-reading", () => {
    expect(maskGSTIN("29aaicd5570d1zk")).toBe("29 AAICD5570D 1ZK");
  });
  it("parses API decimals", () => {
    expect(toNumber("12,345.67")).toBe(12345.67);
    expect(toNumber("abc")).toBeNull();
  });
});
