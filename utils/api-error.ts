export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}
export function assert(
  value: unknown,
  status = 400,
  code = "INVALID_REQUEST",
): asserts value {
  if (!value) throw new ApiError(status, code);
}
