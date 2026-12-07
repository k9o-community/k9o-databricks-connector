/**
 * Databricks REST operations: job run and run status, and the shared request helper for the SQL operations (query.ts).
 *
 * Each operation builds a path-relative request and hands it to an `AuthenticatedSender` (credentials.ts), which is
 * one `k9o.credentials.send` on the role. The operator binds the origin and the credential; the platform attaches the
 * credential and sends. Nothing here reads, builds or sets a credential or a host. No vendor body is passed on.
 */

import { DatabricksErrorCode, ExtensionError } from "./error.ts";

// ---------------------------------------------------------------------------
// Seam
// ---------------------------------------------------------------------------

/** Credential role name the install descriptor binds for Databricks calls. */
export const DATABRICKS_API_ROLE = "databricks-api";

export type SenderRequest = {
  method: string;
  /**
   * Path-relative request target (e.g. `/api/2.0/sql/statements`). The
   * destination host is bound by the install; a sender must ignore any host.
   */
  url: string;
  headers?: Record<string, string>;
  body?: string;
};

export type SenderResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
};

/** Mirrors the oracle verb `authenticated_send(role, request)`. */
export interface AuthenticatedSender {
  send(role: string, request: SenderRequest): Promise<SenderResponse>;
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type RunJobOptions = {
  job_id: number;
  job_parameters?: Record<string, string>;
  idempotency_token?: string;
};

export type RunJobResult = {
  run_id: number;
  number_in_job: number;
};

export type RunStatusOptions = { run_id: number };

export type RunStatus = {
  run_id: number;
  state: "PENDING" | "RUNNING" | "TERMINATING" | "TERMINATED" | "SKIPPED" | "INTERNAL_ERROR";
  result_state?: "SUCCESS" | "FAILED" | "TIMEDOUT" | "CANCELED";
  start_time: number;
  end_time: number;
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function invalid(message: string): ExtensionError {
  return new ExtensionError(DatabricksErrorCode.VALIDATION_ERROR, message);
}

/**
 * Send one request through the injected sender under DATABRICKS_API_ROLE and
 * return the raw 2xx body. Non-2xx maps to a typed ExtensionError.
 */
export async function sendRaw(
  sender: AuthenticatedSender,
  op: string,
  request: SenderRequest,
): Promise<SenderResponse> {
  const res = await sender.send(DATABRICKS_API_ROLE, request);
  const status = res.status;
  if (status < 200 || status >= 300) {
    const code =
      status === 401 || status === 403
        ? DatabricksErrorCode.AUTH_FAILED
        : status === 404
          ? DatabricksErrorCode.NOT_FOUND
          : status === 429
            ? DatabricksErrorCode.RATE_LIMITED
            : DatabricksErrorCode.API_ERROR;
    throw new ExtensionError(code, `Databricks ${op} error ${status}`, { status });
  }
  return res;
}

export async function callDatabricks(
  sender: AuthenticatedSender,
  op: string,
  request: SenderRequest,
): Promise<unknown> {
  const res = await sendRaw(sender, op, request);
  const status = res.status;
  try {
    return JSON.parse(res.body);
  } catch {
    throw new ExtensionError(
      DatabricksErrorCode.API_ERROR,
      `Databricks ${op} returned a non-JSON response`,
      { status },
    );
  }
}

export function asObject(raw: unknown, op: string): Record<string, unknown> {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ExtensionError(DatabricksErrorCode.API_ERROR, `Databricks ${op} returned no result object.`);
  }
  return raw as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

export async function runJob(
  opts: RunJobOptions,
  sender: AuthenticatedSender,
): Promise<RunJobResult> {
  if (typeof opts.job_id !== "number" || !Number.isFinite(opts.job_id) || opts.job_id <= 0) {
    throw invalid("runJob: job_id must be a positive number.");
  }
  const body: Record<string, unknown> = { job_id: opts.job_id };
  if (opts.job_parameters && Object.keys(opts.job_parameters).length > 0) {
    body["job_parameters"] = opts.job_parameters;
  }
  if (opts.idempotency_token) body["idempotency_token"] = opts.idempotency_token;
  const json = asObject(
    await callDatabricks(sender, "runJob", {
      method: "POST",
      url: "/api/2.1/jobs/run-now",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    "runJob",
  ) as { run_id?: number; number_in_job?: number };
  return { run_id: json.run_id ?? 0, number_in_job: json.number_in_job ?? 0 };
}

export async function getRunStatus(
  opts: RunStatusOptions,
  sender: AuthenticatedSender,
): Promise<RunStatus> {
  if (typeof opts.run_id !== "number" || !Number.isFinite(opts.run_id) || opts.run_id <= 0) {
    throw invalid("getRunStatus: run_id must be a positive number.");
  }
  const json = asObject(
    await callDatabricks(sender, "getRunStatus", {
      method: "GET",
      url: `/api/2.1/jobs/runs/get?run_id=${opts.run_id}`,
      headers: { Accept: "application/json" },
    }),
    "getRunStatus",
  ) as {
    run_id?: number;
    state?: { life_cycle_state?: string; result_state?: string };
    start_time?: number;
    end_time?: number;
  };
  const result: RunStatus = {
    run_id: json.run_id ?? opts.run_id,
    state: (json.state?.life_cycle_state ?? "PENDING") as RunStatus["state"],
    start_time: json.start_time ?? 0,
    end_time: json.end_time ?? 0,
  };
  const rs = json.state?.result_state;
  if (rs) {
    result.result_state = rs as NonNullable<RunStatus["result_state"]>;
  }
  return result;
}
