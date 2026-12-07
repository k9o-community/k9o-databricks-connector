/** Each route makes exactly the one vendor request it names. */
import { describe, expect, test } from "bun:test";
import { ROUTES } from "../src/routes.ts";
import { mount, ok } from "./harness.ts";

const CASES: Array<[string, string, Parameters<ReturnType<typeof mount>["call"]>[2], string, string]> = [
  ["POST", "/sql/statements", { body: { statement: "SELECT 1", warehouse_id: "w" } }, "POST", "/api/2.0/sql/statements"],
  ["GET", "/sql/statements/:statement_id", { params: { statement_id: "01-a" } }, "GET", "/api/2.0/sql/statements/01-a"],
  ["DELETE", "/sql/statements/:statement_id", { params: { statement_id: "01-a" } }, "POST", "/api/2.0/sql/statements/01-a/cancel"],
  ["POST", "/jobs/:job_id/run", { params: { job_id: "12" } }, "POST", "/api/2.1/jobs/run-now"],
  ["GET", "/jobs/runs/:run_id", { params: { run_id: "34" } }, "GET", "/api/2.1/jobs/runs/get?run_id=34"],
];

describe("routes", () => {
  test("every route has a case", () => {
    expect(CASES.map((c) => `${c[0]} ${c[1]}`).sort()).toEqual(ROUTES.map((r) => `${r.method} ${r.path}`).sort());
  });

  test.each(CASES)("%s %s", async (method, path, opts, vendorMethod, vendorPath) => {
    const m = mount([ok({ id: "1", user: {}, images: {}, nodes: {} })]);
    expect((await m.call(method, path, opts)).status).toBe(200);
    expect(m.sent.map((s) => [s.method, s.path])).toEqual([[vendorMethod, vendorPath]]);
    expect(m.audits.map((a) => a.outcome)).toEqual(["200"]);
  });
});
