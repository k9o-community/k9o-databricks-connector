/**
 * ExtensionError — typed error envelope.
 *
 * Extension-emitted errors carry a typed `DATABRICKS_*` code (extension
 * namespace; gateway-substrate `K9O_*` codes are never emitted here).
 * ExtensionError extends Error and preserves the original message.
 */

export class ExtensionError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.name = "ExtensionError";
  }
}

export const DatabricksErrorCode = {
  VALIDATION_ERROR: "DATABRICKS_VALIDATION_ERROR",
  AUTH_FAILED: "DATABRICKS_AUTH_FAILED",
  RATE_LIMITED: "DATABRICKS_RATE_LIMITED",
  API_ERROR: "DATABRICKS_API_ERROR",
  NOT_FOUND: "DATABRICKS_NOT_FOUND",
} as const;
