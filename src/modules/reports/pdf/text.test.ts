import { describe, expect, it } from "vitest";
import { pdfText } from "./text";

describe("pdfText", () => {
  it("keeps Spanish text and the typography the clinic uses", () => {
    const text = "Ñandú «Mishi» — 38.5 °C ••••-5512 «¿Sí?» ¡Ay! €";
    expect(pdfText(text)).toBe(text);
  });

  it("replaces characters Helvetica can't draw instead of printing garbage", () => {
    expect(pdfText("Antes → después ≥ 2 ✓")).toBe("Antes -> después >= 2 v");
    expect(pdfText("Ā ő")).toBe("A o");
    expect(pdfText("Max 🐾 feliz 👍🏽")).toBe("Max  feliz ");
    expect(pdfText("漢")).toBe("?");
  });

  it("keeps line breaks and normalizes Windows ones", () => {
    expect(pdfText("Línea 1\r\nLínea 2\rLínea 3\tfin")).toBe("Línea 1\nLínea 2\nLínea 3  fin");
  });
});
