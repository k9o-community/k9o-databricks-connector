# Illustrative: shows the shape of the call. Replace the placeholders for your project.

# Run a job.
curl -X POST "<gateway-url>/@<project-slug>/extensions/databricks-connector/api/jobs/<job-id>/run" \
  -H "Authorization: Bearer <operator-token>" \
  -H "Content-Type: application/json" \
  -d '{
  "job_parameters": {},
  "idempotency_token": "<idempotency-token>"
}'
