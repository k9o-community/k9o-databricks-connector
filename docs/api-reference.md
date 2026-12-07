# Databricks API reference

Base: `<gateway-url>/@<project-slug>/extensions/databricks-connector/api`. Auth: an operator token with the project role PROJECT_ADMIN.

## statements.execute

`POST /sql/statements`

Submits one statement. Values go as named parameters (`:name` in the statement).

| Body field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `statement` | string | yes | SQL text |
| `warehouse_id` | string | yes | SQL warehouse |
| `catalog` | string | no | Catalog |
| `schema` | string | no | Schema |
| `parameters` | array | no | `{ name, type, value }` entries |
| `wait_timeout_seconds` | integer | no | 0, or 5 to 25; default 10 |
| `row_limit` | integer | no | Most rows to return |

Answer: `completed`, `statement_id`, `state`, `total_rows`, `total_bytes`, `columns`, `rows`, `truncated`, `error_code`.

## statements.get

`GET /sql/statements/:statement_id`

Reads the state and result of a statement.

Answer: `completed`, `statement_id`, `state`, `total_rows`, `total_bytes`, `columns`, `rows`, `truncated`, `error_code`.

## statements.cancel

`DELETE /sql/statements/:statement_id`

Asks Databricks to cancel a running statement.

Answer: `cancel_requested`.

## jobs.run

`POST /jobs/:job_id/run`

Starts one run of a job.

| Body field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `job_parameters` | object | no | Name to string value |
| `idempotency_token` | string | no | Repeats with the same token start one run |

Answer: `run_id`, `number_in_job`.

## runs.get

`GET /jobs/runs/:run_id`

Reads the state of one run.

Answer: `run_id`, `state`, `result_state`, `start_time`, `end_time`.

## Errors

Errors have the form `{ "error": { "code", "message", "context" } }`. No vendor response body is passed on.

| Code | Status | Meaning |
| --- | --- | --- |
| `DATABRICKS_VALIDATION_ERROR` | 400 | A field is missing or outside its rule. Nothing was sent. |
| `K9O_ACCESS_DENIED` | 403 | The platform refused the request for the bound credential. |
| `DATABRICKS_NOT_FOUND` | 404 | Databricks has no such resource. |
| `K9O_STATE_CONFLICT` | 409 | Reason `credential_not_bound`: no credential is bound. |
| `DATABRICKS_TOO_LARGE` | 413 | The request or the answer is over what one call carries. |
| `K9O_RATE_LIMITED` | 429 | The platform's limit on sends is reached. |
| `DATABRICKS_AUTH_FAILED` | 502 | Databricks refused the bound credential. |
| `DATABRICKS_API_ERROR` | 502 | Databricks answered with an error; `context.status` holds the status. |
| `K9O_UPSTREAM_UNAVAILABLE` | 502 | Databricks could not be reached. |
| `DATABRICKS_RATE_LIMITED` | 503 | Databricks's rate limit was reached. |
