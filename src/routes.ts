/** The routes. Each is one Databricks call and answers a closed set of fields. */
import { getRunStatus, runJob, type RunJobOptions } from "./outbound.ts";
import { cancelStatement, executeStatement, pollStatement, type StatementRequest } from "./query.ts";
import { bodyOf, invalid, type Route } from "./serve.ts";

const text = (v: unknown, name: string): string => {
  if (typeof v !== "string") throw invalid(`${name} must be a string.`);
  return v;
};
const id = (v: string | undefined, name: string): number => {
  if (v === undefined || !/^[1-9][0-9]*$/.test(v) || !Number.isSafeInteger(Number(v))) throw invalid(`${name} must be a positive integer.`);
  return Number(v);
};

function statementOf(b: Record<string, unknown>): StatementRequest {
  const req: StatementRequest = { statement: text(b["statement"], "statement"), warehouse_id: text(b["warehouse_id"], "warehouse_id") };
  if (b["catalog"] !== undefined) req.catalog = text(b["catalog"], "catalog");
  if (b["schema"] !== undefined) req.schema = text(b["schema"], "schema");
  if (b["wait_timeout_seconds"] !== undefined) req.wait_timeout_seconds = b["wait_timeout_seconds"] as number;
  if (b["row_limit"] !== undefined) req.row_limit = b["row_limit"] as number;
  if (b["parameters"] !== undefined) {
    if (!Array.isArray(b["parameters"])) throw invalid("parameters must be an array.");
    req.parameters = b["parameters"] as NonNullable<StatementRequest["parameters"]>;
  }
  return req;
}

export const ROUTES: readonly Route[] = [
  { method: "POST", path: "/sql/statements", operation: "statements.execute", run: (req, send) => executeStatement(statementOf(bodyOf(req)), send) },
  { method: "GET", path: "/sql/statements/:statement_id", operation: "statements.get", run: (req, send) => pollStatement(req.params["statement_id"]!, send) },
  {
    method: "DELETE",
    path: "/sql/statements/:statement_id",
    operation: "statements.cancel",
    run: async (req, send) => {
      await cancelStatement(req.params["statement_id"]!, send);
      return { cancel_requested: true };
    },
  },
  {
    method: "POST",
    path: "/jobs/:job_id/run",
    operation: "jobs.run",
    run: (req, send) => {
      const b = req.body === null || req.body === undefined ? {} : bodyOf(req);
      const opts: RunJobOptions = { job_id: id(req.params["job_id"], "job_id") };
      if (b["job_parameters"] !== undefined) opts.job_parameters = b["job_parameters"] as Record<string, string>;
      if (b["idempotency_token"] !== undefined) opts.idempotency_token = text(b["idempotency_token"], "idempotency_token");
      return runJob(opts, send);
    },
  },
  { method: "GET", path: "/jobs/runs/:run_id", operation: "runs.get", run: (req, send) => getRunStatus({ run_id: id(req.params["run_id"], "run_id") }, send) },
];
