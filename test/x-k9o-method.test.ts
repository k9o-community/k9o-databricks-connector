import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const METHOD_RE = /^[a-z][A-Za-z0-9]*\.[a-z][A-Za-z0-9]*$/;
const FORBIDDEN = new Set([
  "then",
  "constructor",
  "prototype",
  "toString",
  "valueOf",
  "hasOwnProperty",
  "__proto__",
  "toJSON",
]);
const HTTP_METHODS = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);

type Op = { route: string; verb: string; operationId: string; method: string | undefined };

// Minimal line-based reader: the spec indents paths by 2, methods by 4, and
// operation fields by 6.
function readOperations(): Op[] {
  const lines = readFileSync(join(import.meta.dir, "..", "openapi.yaml"), "utf8").split("\n");
  const ops: Op[] = [];
  let inPaths = false;
  let route = "";
  let cur: Op | null = null;
  for (const line of lines) {
    if (/^\S/.test(line)) {
      inPaths = /^paths:\s*$/.test(line);
      cur = null;
      continue;
    }
    if (!inPaths) continue;
    let m = /^ {2}(\/\S*):\s*$/.exec(line);
    if (m) {
      route = m[1]!;
      cur = null;
      continue;
    }
    m = /^ {4}([a-z]+):\s*$/.exec(line);
    if (m && HTTP_METHODS.has(m[1]!)) {
      cur = { route, verb: m[1]!, operationId: "", method: undefined };
      ops.push(cur);
      continue;
    }
    if (!cur) continue;
    m = /^ {6}operationId:\s*(\S+)\s*$/.exec(line);
    if (m) cur.operationId = m[1]!;
    m = /^ {6}x-k9o-method:\s*"?([^"\s]+)"?\s*$/.exec(line);
    if (m) cur.method = m[1]!;
  }
  return ops;
}

describe("x-k9o-method declarations", () => {
  const ops = readOperations();

  test("the spec has operations", () => {
    expect(ops.length).toBeGreaterThan(0);
  });

  test("every operation declares x-k9o-method", () => {
    const missing = ops.filter((o) => o.method === undefined).map((o) => `${o.verb.toUpperCase()} ${o.route}`);
    expect(missing).toEqual([]);
  });

  test("every x-k9o-method is group.verb and avoids forbidden names", () => {
    for (const o of ops) {
      const name = o.method ?? "";
      expect(METHOD_RE.test(name)).toBe(true);
      for (const part of name.split(".")) expect(FORBIDDEN.has(part)).toBe(false);
    }
  });

  test("x-k9o-method names are unique", () => {
    const names = ops.map((o) => o.method);
    expect(new Set(names).size).toBe(names.length);
  });
});
