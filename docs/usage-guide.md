# Databricks usage guide

## Bind the credential

1. Install the extension.
2. In the install's credential settings, bind `databricks-api`: the workspace origin, such as `https://<workspace>.cloud.databricks.com`, optionally with the path prefix `/api/`.
3. Enter the credential: a bearer token (a personal access token or a service principal token).

A path prefix narrows the calls the binding admits; a call outside it is refused with `K9O_ACCESS_DENIED`.

## Call it

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const databricks = k9o.extensions.get("databricks-connector");
```

### Run a SQL statement

```ts
await databricks.statements.execute({ body: { warehouse_id: "<warehouse-id>", statement: "SELECT * FROM orders WHERE region = :region", parameters: [{ name: "region", type: "STRING", value: "eu" }] } });
```

### Read a statement

```ts
await databricks.statements.get({ pathParam: { statementId: "<statement-id>" } });
```

### Cancel a statement

```ts
await databricks.statements.cancel({ pathParam: { statementId: "<statement-id>" } });
```

### Run a job

```ts
await databricks.jobs.run({ pathParam: { jobId: "123" }, body: { job_parameters: { day: "2026-12-07" } } });
```

### Read a job run

```ts
await databricks.runs.get({ pathParam: { runId: "456" } });
```

## Limits

Statement results are returned inline, held to 262144 bytes of result data by the request; `truncated` says rows were left out. Narrow a large query with `LIMIT`, `OFFSET` or `row_limit`. A request or an answer is at most 512 KiB, a call lasts at most 30 seconds and redirects are not followed.

## More operations

| Operation | Route | Platform SDK | curl |
|---|---|---|---|
| `statements.get` | `GET /sql/statements/{statement_id}` | see above | [curl](snippets/illustrative/statements-get.sh) |
| `statements.cancel` | `DELETE /sql/statements/{statement_id}` | see above | [curl](snippets/illustrative/statements-cancel.sh) |
| `jobs.run` | `POST /jobs/{job_id}/run` | see above | [curl](snippets/illustrative/jobs-run.sh) |
| `runs.get` | `GET /jobs/runs/{run_id}` | see above | [curl](snippets/illustrative/runs-get.sh) |
