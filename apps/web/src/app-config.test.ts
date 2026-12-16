import { describe, expect, it } from "vitest";
import { getProductName, normalizeBasePath } from "./app-config";

describe("getProductName", () => {
  it("uses the default product name when no value is configured", () => {
    expect(getProductName(undefined)).toBe("SupplyLens");
  });

  it("trims a configured product name", () => {
    expect(getProductName("  SupplyLens Demo  ")).toBe("SupplyLens Demo");
  });

  it("falls back when the configured name is blank", () => {
    expect(getProductName("  ")).toBe("SupplyLens");
  });
});

describe("normalizeBasePath", () => {
  it("defaults to root hosting", () => {
    expect(normalizeBasePath(undefined)).toBe("/");
  });

  it("adds a trailing slash to a Pages project path", () => {
    expect(normalizeBasePath("/supplylens")).toBe("/supplylens/");
  });

  it("preserves an already normalized path", () => {
    expect(normalizeBasePath("/supplylens/")).toBe("/supplylens/");
  });

  it("rejects relative paths", () => {
    expect(() => normalizeBasePath("supplylens")).toThrow(/absolute path/);
  });

  it("rejects protocol-relative paths", () => {
    expect(() => normalizeBasePath("//example.com/")).toThrow(/absolute path/);
  });

  it.each([
    "/../outside",
    "/nested/../outside",
    "/assets?x=1",
    "/assets#section",
    "/assets\\path",
  ])("rejects unsafe path %s", (path) => {
    expect(() => normalizeBasePath(path)).toThrow(/safe absolute path/);
  });
});
