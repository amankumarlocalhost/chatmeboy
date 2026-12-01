export class ApiError extends Error {
  /**
   * @param {number} status HTTP status
   * @param {string} message user-safe message
   * @param {string} [code]
   * @param {unknown} [details]
   */
  constructor(status, message, code = "ERROR", details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  static badRequest(msg = "Bad request", details) {
    return new ApiError(400, msg, "BAD_REQUEST", details);
  }
  static unauthorized(msg = "Authentication required") {
    return new ApiError(401, msg, "UNAUTHORIZED");
  }
  static forbidden(msg = "You do not have permission to do that") {
    return new ApiError(403, msg, "FORBIDDEN");
  }
  static notFound(msg = "Not found") {
    return new ApiError(404, msg, "NOT_FOUND");
  }
  static conflict(msg = "Already exists") {
    return new ApiError(409, msg, "CONFLICT");
  }
  static tooMany(msg = "Too many requests, please slow down") {
    return new ApiError(429, msg, "RATE_LIMITED");
  }
  static unavailable(msg = "Service unavailable") {
    return new ApiError(503, msg, "UNAVAILABLE");
  }
}
