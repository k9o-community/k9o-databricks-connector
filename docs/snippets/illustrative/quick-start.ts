// Illustrative: shows the shape of the call. Replace the placeholders for your project.
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const databricks = k9o.extensions.get("databricks-connector");

try {
  console.log(await databricks.statements.execute({ body: { warehouse_id: "<warehouse-id>", statement: "SELECT * FROM orders WHERE region = :region", parameters: [{ name: "region", type: "STRING", value: "eu" }] } }));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
}
