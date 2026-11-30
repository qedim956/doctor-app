export type FieldError = { field: string; message: string };

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fieldErrors: FieldError[] = [],
    /** Machine-readable code from the API, e.g. PASSWORD_CHANGE_REQUIRED. */
    public readonly code?: string,
  ) {
    super(message);
  }
}

export class NetworkError extends Error {}
