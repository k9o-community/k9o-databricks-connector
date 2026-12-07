/**
 * k9o-databricks-connector: Databricks operations for operators, through the platform's brokered send.
 *
 * The extension holds no Databricks credential and names no host. The operator binds an exact https origin, an optional path
 * prefix and the secret to the `databricks-api` role at install; each route is one `credentials.send` of a path on that role.
 * No tables, no settings, no webhooks.
 */

import type { Manifest } from "@k9o/extension-manifest";
import { MANIFEST_VERSION_V2_LAUNCH } from "@k9o/extension-manifest";

export const manifest: Manifest = {
  manifest_version: MANIFEST_VERSION_V2_LAUNCH,
  slug: "databricks-connector",
  name: "Databricks",
  version: "1.1.0",
  publisher: { name: "Kilimanjaro", url: "https://kilimanjaro.dev" },
  description: "Runs parameterised SQL on a Databricks SQL warehouse and starts and reads job runs. The operator binds the workspace and the token; the platform sends each call and the extension never holds it.",
  requires: [
    {
      role: "databricks-api",
      shape: "bearer",
      issuer: "operator-endpoint",
      purpose: "The tenant's Databricks workspace, such as https://dbc-example.cloud.databricks.com",
    },
  ],
  permissions: [
    { domain: "egress", action: "authenticated_send", qualifier: ["databricks-api"] },
    // One content-free event per call.
    { domain: "audit", action: "write", qualifier: "_self" },
  ],
  external_endpoints: [
    { method: "POST", path: "/sql/statements", auth: "operator-jwt", min_role: "PROJECT_ADMIN", description: "Submits one statement. Values go as named parameters (:name in the statement). One Databricks call." },
    { method: "GET", path: "/sql/statements/:statement_id", auth: "operator-jwt", min_role: "PROJECT_ADMIN", description: "Reads the state and result of a statement. One Databricks call." },
    { method: "DELETE", path: "/sql/statements/:statement_id", auth: "operator-jwt", min_role: "PROJECT_ADMIN", description: "Asks Databricks to cancel a running statement. One Databricks call." },
    { method: "POST", path: "/jobs/:job_id/run", auth: "operator-jwt", min_role: "PROJECT_ADMIN", description: "Starts one run of a job. One Databricks call." },
    { method: "GET", path: "/jobs/runs/:run_id", auth: "operator-jwt", min_role: "PROJECT_ADMIN", description: "Reads the state of one run. One Databricks call." },
  ],
  surfaces: {
    console: null,
    runtime_api: { spec: "./openapi.yaml", function: "host" },
    background_logic: {
      runtime_tier: "wasm",
      functions: [{ name: "host", runtime: "bun", tier: "sandbox", entry_point: "function/main.ts", description: "Serves the Databricks routes; stateless." }],
    },
  },
  attribution: {
    built_by: "Kilimanjaro",
    function_category: "analytics-bi",
  },
  listing: {
    documentation_url: "https://github.com/k9o-community/k9o-databricks-connector/docs/",
    tagline: "Databricks SQL statements and job runs.",
    long_description: "**Databricks for Kilimanjaro.** Runs parameterised SQL on a Databricks SQL warehouse and starts and reads job runs. The operator binds the workspace and the token; the platform sends each call and the extension never holds it. Statement results are returned inline, held to 262144 bytes of result data by the request; `truncated` says rows were left out. Narrow a large query with `LIMIT`, `OFFSET` or `row_limit`. Every route needs the project role PROJECT_ADMIN.",
    categories_secondary: ["analytics", "data-warehouse", "data-lakehouse", "etl"],
    keywords: ["databricks", "lakehouse", "data-warehouse", "spark", "delta-lake", "unity-catalog"],
  } as Manifest["listing"] & {
    readonly appIconUrl?: string;
    readonly bannerUrl?: string;
    readonly previewUrls?: readonly string[];
  },
};
