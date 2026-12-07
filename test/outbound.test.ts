import { describe, expect, test } from "bun:test";
import {
  runJob,
  getRunStatus,
  DATABRICKS_API_ROLE,
  type AuthenticatedSender,
  type SenderRequest,
  type SenderResponse,
} from "../src/outbound.ts";
import { executeStatement, pollStatement, cancelStatement } from "../src/query.ts";
import { ExtensionError } from "../src/error.ts";

type Call = { role: string; request: SenderRequest };

function fakeSender(res: Partial<SenderResponse>): { sender: AuthenticatedSender; calls: Call[] } {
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
  expect(names.some((n) => n.includes("api-key") || n.includes("signature") || n.includes("token"))).toBe(false);
}

const QUERY_OK = {
  body: JSON.stringify({
    statement_id: "01ee-stmt-abc",
    status: { state: "SUCCEEDED" },
    manifest: { schema: { columns: [{ name: "id", type_name: "INT" }, { name: "name", type_name: "STRING" }] } },
    result: { data_array: [["1", "alpha"], ["2", "beta"]], row_count: 2 },
  }),
};


describe("runJob", () => {
  test("POST /api/2.1/jobs/run-now with job_id, parameters, idempotency token", async () => {
    const { sender, calls } = fakeSender({ body: JSON.stringify({ run_id: 42, number_in_job: 7 }) });
    const r = await runJob({ job_id: 12345, job_parameters: { env: "prod" }, idempotency_token: "idem-1" }, sender);
    expect(r).toEqual({ run_id: 42, number_in_job: 7 });
    const req = calls[0]!.request;
    expect(calls[0]!.role).toBe("databricks-api");
    expect(req.method).toBe("POST");
    expect(req.url).toBe("/api/2.1/jobs/run-now");
    expect(req.headers).toEqual({ "Content-Type": "application/json" });
    assertNoCredential(req);
    expect(JSON.parse(req.body!)).toEqual({
      job_id: 12345,
      job_parameters: { env: "prod" },
      idempotency_token: "idem-1",
    });
  });

  test("minimal body is only job_id", async () => {
    const { sender, calls } = fakeSender({ body: JSON.stringify({ run_id: 1 }) });
    expect(await runJob({ job_id: 9, job_parameters: {} }, sender)).toEqual({ run_id: 1, number_in_job: 0 });
    expect(JSON.parse(calls[0]!.request.body!)).toEqual({ job_id: 9 });
  });

  test("rejects non-positive / non-finite job_id before any request", async () => {
    const { sender, calls } = fakeSender({});
    for (const bad of [-1, 0, Number.NaN, Number.POSITIVE_INFINITY, "5" as unknown as number]) {
      const e = await failure(runJob({ job_id: bad }, sender));
      expect(e.code).toBe("DATABRICKS_VALIDATION_ERROR");
      expect(e.message).toContain("job_id must be a positive number");
    }
    expect(calls).toHaveLength(0);
  });

  test("status mapping", async () => {
    expect((await failure(runJob({ job_id: 1 }, fakeSender({ status: 404, body: "gone" }).sender))).message).toBe(
      "Databricks runJob error 404",
    );
    expect((await failure(runJob({ job_id: 1 }, fakeSender({ status: 401 }).sender))).code).toBe(
      "DATABRICKS_AUTH_FAILED",
    );
  });
});

describe("getRunStatus", () => {
  test("GET /api/2.1/jobs/runs/get?run_id=N, maps state", async () => {
    const { sender, calls } = fakeSender({
      body: JSON.stringify({
        run_id: 42,
        state: { life_cycle_state: "TERMINATED", result_state: "SUCCESS" },
        start_time: 1700000000000,
        end_time: 1700000010000,
      }),
    });
    const r = await getRunStatus({ run_id: 42 }, sender);
    expect(r).toEqual({
      run_id: 42,
      state: "TERMINATED",
      result_state: "SUCCESS",
      start_time: 1700000000000,
      end_time: 1700000010000,
    });
    const req = calls[0]!.request;
    expect(calls[0]!.role).toBe("databricks-api");
    expect(req.method).toBe("GET");
    expect(req.url).toBe("/api/2.1/jobs/runs/get?run_id=42");
    expect(req.headers).toEqual({ Accept: "application/json" });
    expect(req.body).toBeUndefined();
    assertNoCredential(req);
  });

  test("defaults when run is pending without result_state", async () => {
    const { sender } = fakeSender({ body: "{}" });
    const r = await getRunStatus({ run_id: 5 }, sender);
    expect(r).toEqual({ run_id: 5, state: "PENDING", start_time: 0, end_time: 0 });
    expect("result_state" in r).toBe(false);
  });

  test("rejects invalid run_id and maps 429", async () => {
    const { sender, calls } = fakeSender({});
    const e = await failure(getRunStatus({ run_id: 0 }, sender));
    expect(e.code).toBe("DATABRICKS_VALIDATION_ERROR");
    expect(e.message).toContain("run_id must be a positive number");
    expect(calls).toHaveLength(0);
    expect((await failure(getRunStatus({ run_id: 1 }, fakeSender({ status: 429 }).sender))).code).toBe(
      "DATABRICKS_RATE_LIMITED",
    );
  });
});

