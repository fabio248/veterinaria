import { describe, expect, it } from "vitest";
import { uiCopy } from "@/i18n/es/ui";
import { formResult } from "./form-result";

describe("formResult", () => {
  it("is the action's answer when there is one", () => {
    const answer = { error: "Revisa los campos marcados.", fieldErrors: { name: ["Escribe el nombre."] } };
    expect(formResult({ data: answer, isError: false })).toBe(answer);
  });

  it("is a generic error when the request failed without an answer", () => {
    expect(formResult({ data: undefined, isError: true })).toEqual({ error: uiCopy.requestFailed });
  });

  it("is empty before the first submit", () => {
    expect(formResult({ data: undefined, isError: false })).toEqual({});
  });
});
