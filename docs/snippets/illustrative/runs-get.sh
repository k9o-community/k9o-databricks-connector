# Illustrative: shows the shape of the call. Replace the placeholders for your project.

# Read a job run.
curl -X GET "<gateway-url>/@<project-slug>/extensions/databricks-connector/api/jobs/runs/<run-id>" \
  -H "Authorization: Bearer <operator-token>"
