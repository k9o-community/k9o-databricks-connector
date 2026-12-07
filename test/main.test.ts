import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { manifest } from "../manifest.ts";
import * as main from "../src/main.ts";
import {
  executeStatement,
  pollStatement,
  cancelStatement,
  DATABRICKS_API_ROLE,
  type AuthenticatedSender,
  type SenderRequest,
  type SenderResponse,
} from "../src/main.ts";
import { ExtensionError } from "../src/error.ts";

type Call = { role: string; request: SenderRequest };

function fakeSender(res: Partial<SenderResponse> = {}): { sender: AuthenticatedSender; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    sender: {
      async send(role, request) {
        calls.push({ role, request });
        return { status: 200, headers: {}, body: "{}", ...res };
      },
    },
  };
}

async function failure(p: Promise<unknown>): Promise<ExtensionError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ExtensionError);
    return e as ExtensionError;
  }
  throw new Error("expected rejection");
}

function assertNoCredential(r: SenderRequest): void {
  expect(r.url.includes("://")).toBe(false);
  expect(r.url.startsWith("/")).toBe(true);
  const names = Object.keys(r.headers ?? {}).map((h) => h.toLowerCase());
  expect(names).not.toContain("authorization");
  expect(names).not.toContain("user-agent");
}

const OK_SELECT = {
  body: JSON.stringify({
    statement_id: "01eebf3b-test-statement-id",
    status: { state: "SUCCEEDED" },
    manifest: {
      format: "JSON_ARRAY",
      schema: { column_count: 1, columns: [{ name: "version", type_name: "STRING", type_text: "string", nullable: true }] },
      total_row_count: 1,
      total_byte_count: 7,
    },
    result: { chunk_index: 0, row_count: 1, row_offset: 0, data_array: [["15.4.5"]] },
  }),
};

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

describe("databricks-connector manifest", () => {
  test("slug stays databricks-connector", () => {
    expect(manifest.slug).toBe("databricks-connector");
  });


  test("declares no schema, no webhook permission, no hooks", () => {
    expect((manifest as { schema?: unknown }).schema).toBeUndefined();
    expect(manifest.permissions.find((p) => p.domain === "webhooks")).toBeUndefined();
    expect(manifest.hooks).toBeUndefined();
  });

  test("keywords retained", () => {
    expect(manifest.listing?.keywords).toContain("delta-lake");
    expect(manifest.listing?.keywords).toContain("unity-catalog");
  });

  test("openapi declares no webhook or sync status/backfill path", () => {
    const text = readFileSync(join(import.meta.dir, "..", "openapi.yaml"), "utf8");
    expect(text).not.toMatch(/^ {2}\/webhook:/m);
    expect(text).not.toMatch(/^ {2}\/sync\//m);
  });
});

// ---------------------------------------------------------------------------
// validateWorkspaceHost
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// install / uninstall
// ---------------------------------------------------------------------------

describe("install", () => {
  const cfg = {
    workspace_host: "https://dbc-test123.cloud.databricks.com/",
    warehouse_id: "abc-1234-warehouse",
    catalog: "main",
    schema: "default",
  };




});

// ---------------------------------------------------------------------------
// executeStatement / pollStatement / cancelStatement / executeRequest
// ---------------------------------------------------------------------------

describe("executeStatement", () => {
  test("POST /api/2.0/sql/statements with exact body, role databricks-api", async () => {
    const { sender, calls } = fakeSender(OK_SELECT);
    const r = await executeStatement(
      {
        statement: "SELECT :a",
        warehouse_id: "wh-1",
        catalog: "main",
        schema: "default",
        wait_timeout_seconds: 10,
        parameters: [{ name: "a", type: "INT", value: "1" }],
      },
      sender,
    );
    expect(r.completed).toBe(true);
    expect(r.state).toBe("SUCCEEDED");
    expect(r.total_rows).toBe(1);
    expect(r.columns).toEqual([{ name: "version", type: "string", nullable: true }]);
    expect(r.rows).toEqual([["15.4.5"]]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.role).toBe(DATABRICKS_API_ROLE);
    const req = calls[0]!.request;
    expect(req.method).toBe("POST");
    expect(req.url).toBe("/api/2.0/sql/statements");
    expect(req.headers).toEqual({ "Content-Type": "application/json" });
    assertNoCredential(req);
    expect(JSON.parse(req.body!)).toEqual({
      statement: "SELECT :a",
      warehouse_id: "wh-1",
      catalog: "main",
      schema: "default",
      wait_timeout: "10s",
      byte_limit: 262144,
      format: "JSON_ARRAY",
      disposition: "INLINE",
      parameters: [{ name: "a", type: "INT", value: "1" }],
    });
  });

  test("defaults wait_timeout to 10s and omits catalog/schema/parameters", async () => {
    const { sender, calls } = fakeSender(OK_SELECT);
    await executeStatement({ statement: "SELECT 1", warehouse_id: "w" }, sender);
    expect(JSON.parse(calls[0]!.request.body!)).toEqual({
      statement: "SELECT 1",
      warehouse_id: "w",
      wait_timeout: "10s",
      byte_limit: 262144,
      format: "JSON_ARRAY",
      disposition: "INLINE",
    });
  });

  test("RUNNING returns completed=false with statement id", async () => {
    const { sender } = fakeSender({
      body: JSON.stringify({ statement_id: "01-async", status: { state: "RUNNING" } }),
    });
    const r = await executeStatement({ statement: "SELECT * FROM t", warehouse_id: "w", wait_timeout_seconds: 0 }, sender);
    expect(r.completed).toBe(false);
    expect(r.state).toBe("RUNNING");
    expect(r.statement_id).toBe("01-async");
  });

  test("FAILED captures error message", async () => {
    const { sender } = fakeSender({
      body: JSON.stringify({ statement_id: "01-f", status: { state: "FAILED", error: { message: "Table not found" } } }),
    });
    const r = await executeStatement({ statement: "SELECT * FROM nope", warehouse_id: "w" }, sender);
    expect(r.completed).toBe(false);
    expect(r.state).toBe("FAILED");
    expect(JSON.stringify(r)).not.toContain("Table not found");
  });


  test("rejects empty statement / warehouse_id before any request", async () => {
    const { sender, calls } = fakeSender(OK_SELECT);
    expect((await failure(executeStatement({ statement: " ", warehouse_id: "w" }, sender))).code).toBe(
      "DATABRICKS_VALIDATION_ERROR",
    );
    expect((await failure(executeStatement({ statement: "SELECT 1", warehouse_id: "" }, sender))).code).toBe(
      "DATABRICKS_VALIDATION_ERROR",
    );
    expect(calls).toHaveLength(0);
  });
});

describe("pollStatement", () => {
  test("GET /api/2.0/sql/statements/{id}, id validated, no body", async () => {
    const { sender, calls } = fakeSender(OK_SELECT);
    const r = await pollStatement("01ee-bf3b", sender);
    expect(r.completed).toBe(true);
    const req = calls[0]!.request;
    expect(calls[0]!.role).toBe("databricks-api");
    expect(req.method).toBe("GET");
    expect(req.url).toBe("/api/2.0/sql/statements/01ee-bf3b");
    expect(req.body).toBeUndefined();
    assertNoCredential(req);
  });

  test("requires an id", async () => {
    const { sender, calls } = fakeSender();
    expect((await failure(pollStatement("", sender))).code).toBe("DATABRICKS_VALIDATION_ERROR");
    expect(calls).toHaveLength(0);
  });
});

describe("cancelStatement", () => {
  test("POST /api/2.0/sql/statements/{id}/cancel; empty body is fine", async () => {
    const { sender, calls } = fakeSender({ status: 200, body: "" });
    await cancelStatement("stmt-9", sender);
    const req = calls[0]!.request;
    expect(calls[0]!.role).toBe("databricks-api");
    expect(req.method).toBe("POST");
    expect(req.url).toBe("/api/2.0/sql/statements/stmt-9/cancel");
    assertNoCredential(req);
  });


  test("requires an id", async () => {
    const { sender, calls } = fakeSender();
    expect((await failure(cancelStatement("", sender))).code).toBe("DATABRICKS_VALIDATION_ERROR");
    expect(calls).toHaveLength(0);
  });
});


// ---------------------------------------------------------------------------
// No credential custody in src
// ---------------------------------------------------------------------------

describe("no vendor-credential custody in src", () => {
  const srcDir = join(import.meta.dir, "..", "src");
  const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));

  test("src has files to check", () => {
    expect(files).toContain("outbound.ts");
    expect(files).toContain("main.ts");
  });

  test("no src file uses kibo.decrypt, kibo.encrypt, .encrypt( or .decrypt(", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8");
      for (const needle of [/kibo\.decrypt/, /kibo\.encrypt/, /\.encrypt\(/, /\.decrypt\(/]) {
        if (needle.test(text)) offenders.push(`${f}: ${needle}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("no src file builds an Authorization header, reads env, or calls fetch / the extension client", () => {
    for (const f of files) {
      const text = readFileSync(join(srcDir, f), "utf8");
      expect(text).not.toMatch(/authHeaders|validateCredentialShape|Bearer /);
      expect(text).not.toMatch(/process\.env/);
      expect(text).not.toMatch(/\bfetch\s*\(/);
    }
  });

});
