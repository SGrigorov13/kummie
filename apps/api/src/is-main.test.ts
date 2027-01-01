import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { isMain } from "./is-main";

const dir = mkdtempSync(join(tmpdir(), "kummie-main-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("isMain", () => {
  it("recognises the cron worker started through the `current` link of a release", () => {
    mkdirSync(join(dir, "releases", "r1"), { recursive: true });
    const real = join(dir, "releases", "r1", "tick.js");
    writeFileSync(real, "");
    // "junction" works on Windows without admin rights and is ignored elsewhere.
    symlinkSync(join(dir, "releases", "r1"), join(dir, "current"), "junction");
    const url = pathToFileURL(real).href;
    expect(isMain(url, join(dir, "current", "tick.js"))).toBe(true);
    expect(isMain(url, real)).toBe(true);
    expect(isMain(url, join(dir, "other.js"))).toBe(false);
    expect(isMain(url, "")).toBe(false);
  });
});
