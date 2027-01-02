import { describe, expect, it } from "vitest";
import {
  invoiceCountryFor,
  isValidBgVatNumber,
  isValidCui,
  isValidEik,
  isValidRoVatNumber,
  normalizeCui,
} from "./invoice";

describe("invoice data of a company (MSG-010)", () => {
  it("follows the delivery country", () => {
    expect(invoiceCountryFor("RO")).toBe("RO");
    expect(invoiceCountryFor("BG")).toBe("BG");
    expect(invoiceCountryFor("GR")).toBe("BG");
  });

  it("checks the format of ЕИК and the Bulgarian VAT number", () => {
    expect(isValidEik("123456789")).toBe(true);
    expect(isValidEik("1234567890123")).toBe(true);
    expect(isValidEik("12345678")).toBe(false);
    expect(isValidBgVatNumber("BG123456789")).toBe(true);
    expect(isValidBgVatNumber("RO123456789")).toBe(false);
  });

  it("accepts a CUI with the RO prefix and keeps it without", () => {
    expect(normalizeCui(" ro 14399840 ")).toBe("14399840");
    expect(normalizeCui("14399840")).toBe("14399840");
  });

  it("checks the length and the check digit of a CUI", () => {
    // 1439984: 1·3 + 4·2 + 3·1 + 9·7 + 9·5 + 8·3 + 4·2 = 154; 1540 mod 11 = 0.
    expect(isValidCui("14399840")).toBe(true);
    expect(isValidCui("14399841")).toBe(false);
    // 1: 1·2 = 2; 20 mod 11 = 9. 5: 5·2 = 10; 100 mod 11 = 1. 6: 6·2 = 12; 120 mod 11 = 10 → 0.
    expect(isValidCui("19")).toBe(true);
    expect(isValidCui("51")).toBe(true);
    expect(isValidCui("60")).toBe(true);
    expect(isValidCui("1")).toBe(false);
    expect(isValidCui("12345678901")).toBe(false);
    expect(isValidCui("RO14399840")).toBe(false);
  });

  it("checks the Romanian VAT number", () => {
    expect(isValidRoVatNumber("RO14399840")).toBe(true);
    expect(isValidRoVatNumber("14399840")).toBe(false);
    expect(isValidRoVatNumber("RO14399841")).toBe(false);
  });
});
