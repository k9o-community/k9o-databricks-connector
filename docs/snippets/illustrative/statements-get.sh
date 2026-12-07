# Illustrative: shows the shape of the call. Replace the placeholders for your project.

# Read a statement.
curl -X GET "<gateway-url>/@<project-slug>/extensions/databricks-connector/api/sql/statements/<statement-id>" \
  -H "Authorization: Bearer <operator-token>"
