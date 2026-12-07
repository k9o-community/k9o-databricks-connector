# Illustrative: shows the shape of the call. Replace the placeholders for your project.

# Cancel a statement.
curl -X DELETE "<gateway-url>/@<project-slug>/extensions/databricks-connector/api/sql/statements/<statement-id>" \
  -H "Authorization: Bearer <operator-token>"
