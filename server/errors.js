/** A problem to show to the person who caused it. */
export class AppError extends Error {
  constructor(message, status = 400, code = "") { super(message); this.status = status; this.code = code; }
}
