/** Extract SDK error details without serializing request objects or credentials. */
export function errorDetails(error: unknown, secrets: (string | undefined)[] = []): string {
  const item = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const message = typeof item.message === "string" ? item.message
    : typeof error === "string" ? error : "Unknown error";
  const status = typeof item.http_code === "number" ? ` HTTP ${item.http_code}` : "";
  const code = typeof item.code === "string" || typeof item.code === "number" ? ` ${item.code}` : "";
  let detail = `${status}${code} ${message}`.trim();
  for (const secret of secrets.filter((v): v is string => !!v)) detail = detail.split(secret).join("[redacted]");
  return detail.replace(/[\r\n]+/g, " ").slice(0, 1000);
}
