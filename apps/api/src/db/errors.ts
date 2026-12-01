function errorCodes(err: unknown): string[] {
  const codes: string[] = [];
  let current: unknown = err;
  for (let depth = 0; current !== null && current !== undefined && depth < 8; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string") codes.push(code);
    current = (current as { cause?: unknown }).cause;
  }
  return codes;
}

export function isUniqueViolation(err: unknown): boolean {
  return errorCodes(err).includes("SQLITE_CONSTRAINT_UNIQUE");
}

export function isForeignKeyViolation(err: unknown): boolean {
  const codes = errorCodes(err);
  return codes.includes("SQLITE_CONSTRAINT_TRIGGER") || codes.includes("SQLITE_CONSTRAINT_FOREIGNKEY");
}
