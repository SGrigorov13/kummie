import { describe, expect, it } from "vitest";
import { InvoiceRequest, savedInvoiceKey } from "./shop";

const ro = {
  kind: "company",
  country: "RO",
  name: "Exemplu SRL",
  address: "Str. Exemplu 1, București",
  cui: "RO 14399840",
  regCom: null,
  vatNumber: null,
};

describe("InvoiceRequest (MSG-010)", () => {
  it("keeps the CUI of a Romanian company without the prefix", () => {
    const parsed = InvoiceRequest.parse(ro);
    expect(parsed).toMatchObject({ country: "RO", cui: "14399840" });
    expect(savedInvoiceKey(parsed)).toBe("RO");
  });

  it("refuses a wrong CUI and a Bulgarian company without ЕИК", () => {
    expect(InvoiceRequest.safeParse({ ...ro, cui: "14399841" }).success).toBe(false);
    expect(InvoiceRequest.safeParse({ ...ro, country: "BG" }).success).toBe(false);
  });

  it("accepts a private person in every country", () => {
    const person = { kind: "person", name: "Ana Pop", address: "Cluj-Napoca" };
    expect(savedInvoiceKey(InvoiceRequest.parse(person))).toBe("person");
  });
});
