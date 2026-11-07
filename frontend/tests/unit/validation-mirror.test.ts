import { describe, expect, it } from "vitest";

import cases from "../fixtures/validation-cases.json";
import {
  gstinCheckChar,
  stateCodeFromText,
  validateInvoice,
  type InvoiceLike,
} from "@/lib/validation-mirror";

describe("validation mirror", () => {
  it.each(cases.cases.map((c) => [c.name, c] as const))("agrees with the server: %s", (_, c) => {
    const got = validateInvoice(c.invoice as unknown as InvoiceLike, cases.today)
      .map((x) => `${x.code}|${x.field}|${x.severity}`)
      .sort();
    expect(got).toEqual(c.failed);
  });

  it("computes the GSTIN check character", () => {
    // Published by DSP Asset Managers on https://www.dspim.com/gst
    expect(gstinCheckChar("29AAICD5570D1Z")).toBe("K");
    expect(gstinCheckChar("27AAICD5570D2Z")).toBe("N");
  });

  it("reads place of supply in its printed forms", () => {
    expect(stateCodeFromText("29-Karnataka")).toBe("29");
    expect(stateCodeFromText("Karnataka (29)")).toBe("29");
    expect(stateCodeFromText("KARNATAKA")).toBe("29");
    expect(stateCodeFromText("Orissa")).toBe("21");
  });
});
