import { describe, expect, it } from "vitest";
import { normalizeVitalSigns, parseDecimalText } from "./normalize-vitals";

describe("parseDecimalText", () => {
  it.each([
    ["38,5", 38.5],
    ["38.5", 38.5],
    [" 4,25 ", 4.25],
    ["120", 120],
    ["0,5", 0.5],
    [",5", 0.5],
    ["38,", 38],
    ["-1,5", -1.5], // sign kept: the schema reports "no puede ser negativo"
  ])("parses %j as %d", (text, expected) => {
    expect(parseDecimalText(text)).toBe(expected);
  });

  it.each(["", "   "])("treats %j as a cleared field", (text) => {
    expect(parseDecimalText(text)).toBeNull();
  });

  it.each(["abc", "38,5,1", "1.234,5", "1 234", "38°", "3e2", "0x10", "NaN", "Infinity"])(
    "leaves %j as text for the schema to reject",
    (text) => {
      expect(parseDecimalText(text)).toBe(text);
    },
  );
});

describe("normalizeVitalSigns", () => {
  it("parses only the vital sign fields that are text", () => {
    expect(
      normalizeVitalSigns({
        id: "x",
        weightKg: "4,2",
        temperatureC: "38.9",
        heartRateBpm: 120,
        respiratoryRateRpm: "",
        capillaryRefillSec: null,
        plan: "38,5", // not a vital sign: untouched
      }),
    ).toEqual({
      id: "x",
      weightKg: 4.2,
      temperatureC: 38.9,
      heartRateBpm: 120,
      respiratoryRateRpm: null,
      capillaryRefillSec: null,
      plan: "38,5",
    });
  });

  it("keeps absent fields absent (absent = keep the stored value)", () => {
    expect(normalizeVitalSigns({ plan: "x" })).toEqual({ plan: "x" });
  });

  it("does not mutate the input", () => {
    const input = { weightKg: "4,2" };
    normalizeVitalSigns(input);
    expect(input).toEqual({ weightKg: "4,2" });
  });

  it.each([null, undefined, "text", 42, ["weightKg"], new Date(0)])("returns non-plain input %j unchanged", (input) => {
    expect(normalizeVitalSigns(input)).toBe(input);
  });
});
