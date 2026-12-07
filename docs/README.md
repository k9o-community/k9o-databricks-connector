# Databricks connector

Runs parameterised SQL on a Databricks SQL warehouse and starts and reads job runs. The operator binds the workspace and the token; the platform sends each call and the extension never holds it.

## How it works

Each route is one Databricks request that Kilimanjaro sends for the extension. The operator binds the `databricks-api` role at install: the origin (the workspace origin, such as `https://<workspace>.cloud.databricks.com`, optionally with the path prefix `/api/`) and the credential, a bearer token (a personal access token or a service principal token). The extension names only a path; it never sees, stores or sets the credential. Every route needs a signed-in operator with the project role PROJECT_ADMIN, and each call writes one audit event (`extensions.databricks-connector.outbound_call`) holding the operation, the outcome and a byte count.

## Routes

| Method and path | SDK | Does |
| --- | --- | --- |
| `POST /sql/statements` | `statements.execute` | Run a SQL statement |
| `GET /sql/statements/:statement_id` | `statements.get` | Read a statement |
| `DELETE /sql/statements/:statement_id` | `statements.cancel` | Cancel a statement |
| `POST /jobs/:job_id/run` | `jobs.run` | Run a job |
| `GET /jobs/runs/:run_id` | `runs.get` | Read a job run |

Statement results are returned inline, held to 262144 bytes of result data by the request; `truncated` says rows were left out. Narrow a large query with `LIMIT`, `OFFSET` or `row_limit`.

## More

- [Usage guide](./usage-guide.md)
- [API reference](./api-reference.md)
