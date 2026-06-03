const Log = require("../../logging_middleware/logger");

/**
 * Express error handling middleware.
 * Automatically catches unhandled router errors, logs them to Affordmed API,
 * and outputs a standard JSON response.
 */
async function errorMiddleware(err, req, res, next) {
  const status = err.status || 500;
  const message = err.message || "An unexpected system error occurred";

  // Log error using logging middleware
  try {
    await Log("backend", "error", "middleware", `Unhandled route error: ${message}. Stack: ${err.stack}`);
  } catch (logErr) {
    console.error("Critical: Logging middleware failed within error handler:", logErr.message);
  }

  res.status(status).json({
    success: false,
    status,
    error: {
      message,
      // Only include stack trace if in development mode
      stack: process.env.NODE_ENV === "development" ? err.stack : undefined
    }
  });
}

module.exports = errorMiddleware;
