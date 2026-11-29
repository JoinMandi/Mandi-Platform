/** Cookie names shared by the edge middleware and server code. */

/** First landing path and host (`path|host`), set once by the middleware. */
export const FIRST_TOUCH_COOKIE = "mandi_src";

/** Pseudonymous visitor id; set once she gives C1. Keeps her price group. */
export const VISITOR_COOKIE = "mandi_vid";

/** One year, in seconds. */
export const LONG_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
