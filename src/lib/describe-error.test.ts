import { describe, expect, it } from "vitest";

import { describeUnexpectedError } from "./describe-error";

describe("describeUnexpectedError", () => {
  it("keeps the class name and a Prisma code only", () => {
    expect(describeUnexpectedError(Object.assign(new Error("SELECT … SECRETO"), { code: "P2002" }))).toEqual({
      name: "Error",
      code: "P2002",
    });
    expect(describeUnexpectedError(Object.assign(new TypeError("Luna, alergia"), { code: "ECONNREFUSED" }))).toEqual({
      name: "TypeError",
    });
    expect(describeUnexpectedError("texto")).toEqual({ name: "string" });
  });
});
