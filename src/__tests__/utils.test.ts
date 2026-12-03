import { describe, expect, it } from "vitest";
import { csv, nextBirthday, normalizePhone, renderTemplate, zonedToUtc } from "../lib/utils";
import { genCode } from "../lib/coupons-code";

describe("renderTemplate", () => {
  it("replaces variables and blanks unknown ones", () => expect(renderTemplate("Hi {{first_name}}! {{x}}", { first_name: "Ana" })).toBe("Hi Ana! "));
});
describe("normalizePhone", () => {
  it("accepts E.164 with spaces", () => expect(normalizePhone("+351 912 345 678")).toBe("+351912345678"));
  it("converts 00 prefix", () => expect(normalizePhone("00351912345678")).toBe("+351912345678"));
  it("rejects numbers without country code", () => expect(normalizePhone("912345678")).toBeNull());
});
describe("zonedToUtc (Europe/Lisbon)", () => {
  it("winter = UTC+0", () => expect(zonedToUtc(2026, 1, 15, 10, "Europe/Lisbon").toISOString()).toBe("2026-01-15T10:00:00.000Z"));
  it("summer = UTC+1", () => expect(zonedToUtc(2026, 7, 15, 10, "Europe/Lisbon").toISOString()).toBe("2026-07-15T09:00:00.000Z"));
});
describe("nextBirthday", () => {
  const dob = new Date("1990-03-10T00:00:00Z");
  it("picks this year when still ahead", () => expect(nextBirthday(dob, new Date("2026-01-01T00:00:00Z"), "Europe/Lisbon").year).toBe(2026));
  it("rolls to next year when passed", () => expect(nextBirthday(dob, new Date("2026-06-01T00:00:00Z"), "Europe/Lisbon").year).toBe(2027));
  it("handles Feb 29 in non-leap years", () => expect(nextBirthday(new Date("1992-02-29T00:00:00Z"), new Date("2026-01-01T00:00:00Z"), "Europe/Lisbon").day).toBe(28));
});
describe("csv", () => {
  it("escapes quotes and neutralises formulas", () => expect(csv([['a"b', "=SUM(A1)"]])).toBe(`"a""b",'=SUM(A1)`));
});
describe("genCode", () => {
  it("is unambiguous and unique-ish", () => {
    const a = genCode("WLC"), b = genCode("WLC");
    expect(a).toMatch(/^WLC-[A-HJ-NP-Z2-9]{8}$/);
    expect(a).not.toBe(b);
  });
});
