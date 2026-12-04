export class AppleMusicError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly details?: unknown;

  constructor(message: string, code: string, status?: number, details?: unknown) {
    super(message);
    this.name = "AppleMusicError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export class MissingCredentialsError extends AppleMusicError {
  constructor(message: string) {
    super(message, "MISSING_CREDENTIALS");
    this.name = "MissingCredentialsError";
  }
}

export class AuthExpiredError extends AppleMusicError {
  constructor(status: number, details?: unknown) {
    super(
      "登录凭证已过期或无权限，请重新打开 https://music.apple.com 并通过插件刷新同步 " +
        "(Apple Music credentials expired or unauthorized. Please reopen https://music.apple.com and refresh credentials via the browser extension).",
      "AUTH_EXPIRED",
      status,
      details,
    );
    this.name = "AuthExpiredError";
  }
}

export class RateLimitError extends AppleMusicError {
  readonly retryAfterMs?: number;

  constructor(retryAfterMs?: number, details?: unknown) {
    super(
      "Apple Music API rate limit exceeded (HTTP 429). Please slow down and retry shortly.",
      "RATE_LIMITED",
      429,
      details,
    );
    this.name = "RateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

export class ApiRequestError extends AppleMusicError {
  constructor(message: string, status: number, details?: unknown) {
    super(message, "API_ERROR", status, details);
    this.name = "ApiRequestError";
  }
}
