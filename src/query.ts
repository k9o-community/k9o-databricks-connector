/**
 * SQL statements (Databricks SQL Statement Execution API): submit, poll, cancel. Values go as named parameters.
 * Results come back inline and are held under the platform's size cap by `byte_limit` (and `row_limit` when given);
 * `truncated` says that rows were left out.
 */

import {
  asObject,
  invalid,
  sendRaw,
  callDatabricks,
  type AuthenticatedSender,
} from "./outbound.ts";

export type DatabricksParamType =
  | "STRING" | "INT" | "BIGINT" | "DOUBLE" | "FLOAT"
  | "BOOLEAN" | "TIMESTAMP" | "DATE" | "BINARY" | "DECIMAL";

export type StatementParameter = {
  name: string;
  type: DatabricksParamType;
  value: string;
};

export type StatementRequest = {
  /** SQL statement (Databricks SQL dialect) */
  statement: string;
  /** Seconds to wait for the result: 0 (answer at once) or 5 to 25. Default 10. */
  wait_timeout_seconds?: number;
  /** SQL warehouse id (required; no default is held by the extension) */
  warehouse_id: string;
  /** Catalog context */
  catalog?: string;
  /** Schema context */
  schema?: string;
  /** Named parameters (Databricks uses `:name` binding) */
  parameters?: StatementParameter[];
  /** The most rows to return. */
  row_limit?: number;
};

export const RESULT_BYTE_LIMIT = 262_144;
const ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/;

function statementPath(statementId: string): string {
  if (typeof statementId !== "string" || !ID.test(statementId)) throw invalid("statement_id is not a statement id.");
  return `/api/2.0/sql/statements/${statementId}`;
}

export type StatementState = "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELED" | "CLOSED";

export type StatementResult = {
  /** True when state === SUCCEEDED on the response */
  completed: boolean;
  /** Databricks-issued statement_id */
  statement_id: string;
  /** Current state */
  state: StatementState;
  /** Total rows in the result set (when completed) */
  total_rows: number;
  /** Total bytes processed */
  total_bytes: number;
  /** Column metadata */
  columns: Array<{ name: string; type: string; nullable: boolean }>;
  /** Row data; values are strings per JSON_ARRAY format, null for SQL NULL */
  rows: Array<Array<string | null>>;
  /** True when rows were left out to keep within a limit */
  truncated: boolean;
  /** Databricks' error code when the statement failed, else empty */
  error_code: string;
};

/**
 * executeStatement — submit a SQL statement through the sender and parse the
 * response. Distinct from `queryStatement` (outbound.ts): it also sets
 * catalog/schema, requests JSON_ARRAY/INLINE and returns the poll-oriented
 * StatementResult shape.
 *
 * Returns completed=false when state is PENDING/RUNNING/CLOSED after the
 * wait_timeout expires; caller polls via `pollStatement`.
 */
export async function executeStatement(
  req: StatementRequest,
  sender: AuthenticatedSender,
): Promise<StatementResult> {
  if (!req.statement || req.statement.trim() === "") {
    throw invalid("executeStatement: statement is required.");
  }
  const wait = req.wait_timeout_seconds ?? 10;
  if (!Number.isInteger(wait) || (wait !== 0 && (wait < 5 || wait > 25))) throw invalid("wait_timeout_seconds must be 0 or 5 to 25.");
  if (req.row_limit !== undefined && (!Number.isSafeInteger(req.row_limit) || req.row_limit < 1)) throw invalid("row_limit must be a positive integer.");
  if (!req.warehouse_id || req.warehouse_id.trim() === "") {
    throw invalid("executeStatement: warehouse_id is required.");
  }
  const body = JSON.stringify({
    statement: req.statement,
    warehouse_id: req.warehouse_id,
    ...(req.catalog ? { catalog: req.catalog } : {}),
    ...(req.schema ? { schema: req.schema } : {}),
    wait_timeout: `${wait}s`,
    byte_limit: RESULT_BYTE_LIMIT,
    ...(req.row_limit !== undefined ? { row_limit: req.row_limit } : {}),
    format: "JSON_ARRAY",
    disposition: "INLINE",
    ...(req.parameters && req.parameters.length > 0 ? { parameters: req.parameters } : {}),
  });
  const raw = await callDatabricks(sender, "executeStatement", {
    method: "POST",
    url: "/api/2.0/sql/statements",
    headers: { "Content-Type": "application/json" },
    body,
  });
  return parseStatementResponse(raw, "executeStatement");
}

/**
 * pollStatement — fetch the current status / result of a pending statement.
 */
export async function pollStatement(
  statementId: string,
  sender: AuthenticatedSender,
): Promise<StatementResult> {
  const url = statementPath(statementId);
  const raw = await callDatabricks(sender, "pollStatement", {
    method: "GET",
    url,
    headers: { Accept: "application/json" },
  });
  return parseStatementResponse(raw, "pollStatement");
}

/**
 * cancelStatement — request cancellation of an in-flight statement.
 */
export async function cancelStatement(
  statementId: string,
  sender: AuthenticatedSender,
): Promise<void> {
  const path = statementPath(statementId);
  await sendRaw(sender, "cancelStatement", {
    method: "POST",
    url: `${path}/cancel`,
    headers: { Accept: "application/json" },
  });
}

function parseStatementResponse(parsed: unknown, op: string): StatementResult {
  const raw = asObject(parsed, op);

  const statementId = String(raw["statement_id"] ?? "");
  const status = (raw["status"] as Record<string, unknown> | undefined) ?? {};
  const state = String(status["state"] ?? "PENDING") as StatementState;
  const code = String((status["error"] as Record<string, unknown> | undefined)?.["error_code"] ?? "");
  const error_code = /^[A-Z_]{1,64}$/.test(code) ? code : "";

  if (state !== "SUCCEEDED") {
    return {
      completed: false,
      statement_id: statementId,
      state,
      total_rows: 0,
      total_bytes: 0,
      columns: [],
      rows: [],
      truncated: false,
      error_code,
    };
  }

  const manifest = (raw["manifest"] as Record<string, unknown> | undefined) ?? {};
  const schema = (manifest["schema"] as Record<string, unknown> | undefined) ?? {};
  const columnsRaw = (schema["columns"] as Array<Record<string, unknown>> | undefined) ?? [];
  const columns = columnsRaw.map((c) => ({
    name: String(c["name"] ?? ""),
    type: String(c["type_text"] ?? c["type_name"] ?? ""),
    nullable: c["nullable"] !== false,
  }));

  const total_rows = Number(manifest["total_row_count"] ?? 0);
  const total_bytes = Number(manifest["total_byte_count"] ?? 0);

  const result = (raw["result"] as Record<string, unknown> | undefined) ?? {};
  const dataArray = result["data_array"];
  const rows = Array.isArray(dataArray)
    ? (dataArray as unknown[]).map((row) =>
        Array.isArray(row) ? (row as unknown[]).map((v) => (v === null ? null : String(v))) : [],
      )
    : [];

  return {
    completed: true,
    statement_id: statementId,
    state,
    total_rows,
    total_bytes,
    columns,
    rows,
    truncated: manifest["truncated"] === true,
    error_code: "",
  };
}
