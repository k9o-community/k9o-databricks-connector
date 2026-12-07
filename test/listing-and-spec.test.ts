import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { manifest } from "../manifest.ts";

const spec = readFileSync(join(import.meta.dir, "..", "openapi.yaml"), "utf8");

describe("listing copy: sync is the bridge's job, not this package's", () => {
  test("the description, tagline and long description do not offer sync", () => {
    const listing = manifest.listing as { tagline?: string; long_description?: string };
    for (const text of [manifest.description, listing.tagline ?? "", listing.long_description ?? ""]) {
      expect(text).not.toMatch(/sync/i);
      expect(text).not.toContain("runOutboundSync");
    }
  });
});

describe("the bundled spec and the package offer no sync", () => {
  test("no sync tag, no outbound-sync operation, no sync wording in the spec", () => {
    expect(spec).not.toMatch(/sync/i);
  });
  test("src exports no sync entry point", async () => {
    const main = (await import("../src/main.ts")) as Record<string, unknown>;
    expect(main["runOutboundSync"]).toBeUndefined();
    expect(main["collectionRowsToInsertSql"]).toBeUndefined();
  });
});

describe("openapi servers: the placeholder host, no real host", () => {
  test("servers[0] is https://{orgSlug}.{apiHost} plus this extension's path", () => {
    expect(spec).toMatch(/^servers:\n {2}- url: "https:\/\/\{orgSlug\}\.\{apiHost\}\/@\{projectSlug\}\/extensions\/[a-z0-9-]+\/v1"$/m);
  });
  test("no k9o.io domain, and no variable default that is a host", () => {
    expect(spec).not.toMatch(/k9o\.io/i);
    const serversBlock = spec.slice(spec.indexOf("\nservers:"), spec.indexOf("\ntags:"));
    for (const m of serversBlock.matchAll(/default: "([^"]*)"/g)) expect(m[1]).not.toMatch(/[./:]/);
  });
  test("the spec version follows the manifest", () => {
    expect(spec).toMatch(new RegExp(`^ {2}version: "${manifest.version.replace(/\./g, "\\.")}"$`, "m"));
  });
});
