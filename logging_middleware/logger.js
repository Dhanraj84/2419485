const axios = require("axios");
const path = require("path");
const fs = require("fs");

// Load environment variables from the backend's .env file
require("dotenv").config({ path: path.join(__dirname, "../notification_app_be/.env") });

const allowedStacks = ["backend", "frontend"];
const allowedLevels = ["debug", "info", "warn", "error", "fatal"];
const allowedBackendPackages = [
  "cache",
  "controller",
  "cron_job",
  "db",
  "domain",
  "handler",
  "repository",
  "route",
  "service",
];
const allowedFrontendPackages = ["api", "component", "hook", "page", "state", "style"];
const allowedCommonPackages = ["auth", "config", "middleware", "utils"];

/**
 * Base64 decodes the payload of a JWT token.
 */
function decodeJwt(token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = Buffer.from(parts[1], 'base64').toString('utf-8');
    return JSON.parse(payload);
  } catch (e) {
    return null;
  }
}

/**
 * Automatically refreshes the JWT token using credentials stored inside the expired token itself.
 * Updates both the memory variable (process.env.ACCESS_TOKEN) and the backend's .env file.
 */
async function refreshAccessToken() {
  const token = process.env.ACCESS_TOKEN;
  if (!token) {
    throw new Error("No ACCESS_TOKEN found in environment variables to rotate.");
  }
  const decoded = decodeJwt(token);
  if (!decoded) {
    throw new Error("Invalid ACCESS_TOKEN format. Cannot decode credentials.");
  }

  const logApiUrl = process.env.LOG_API_URL || "http://4.224.186.213/evaluation-service/register";
  const baseUrl = logApiUrl.includes("/evaluation-service")
    ? logApiUrl.substring(0, logApiUrl.indexOf("/evaluation-service") + "/evaluation-service".length)
    : "http://4.224.186.213/evaluation-service";
  const authUrl = `${baseUrl}/auth`;

  const authPayload = {
    companyName: decoded.companyName || (decoded.MapClaims && decoded.MapClaims.iss) || "Afford Medical Technologies Private Limited",
    clientID: decoded.clientID,
    clientSecret: decoded.clientSecret,
    name: decoded.name,
    email: decoded.email,
    rollNo: decoded.rollNo,
    accessCode: decoded.accessCode
  };

  console.log(`[LOGGER] Refreshing token at ${authUrl} using credentials for roll number ${authPayload.rollNo}...`);

  const response = await axios.post(authUrl, authPayload);
  const newToken = response.data.access_token;
  if (!newToken) {
    throw new Error("Authentication response did not contain access_token.");
  }

  // Update token in running process memory
  process.env.ACCESS_TOKEN = newToken;

  // Persist new token back to the .env file
  try {
    const envPath = path.join(__dirname, "../notification_app_be/.env");
    if (fs.existsSync(envPath)) {
      let content = fs.readFileSync(envPath, "utf8");
      const regex = /^ACCESS_TOKEN=.*/m;
      if (regex.test(content)) {
        content = content.replace(regex, `ACCESS_TOKEN=${newToken}`);
      } else {
        content += `\nACCESS_TOKEN=${newToken}`;
      }
      fs.writeFileSync(envPath, content, "utf8");
      console.log(`[LOGGER] Successfully updated access token in ${envPath}`);
    }
  } catch (err) {
    console.error("[LOGGER] Failed to write updated token to .env file:", err.message);
  }

  return newToken;
}

/**
 * Reusable Log function that validates arguments, logs to local console,
 * and posts the log structured object to the Affordmed logs API.
 * Automatically attempts token rotation on 401 unauthorized.
 */
async function Log(stack, level, packageName, message) {
  if (!allowedStacks.includes(stack)) throw new Error(`Invalid stack: ${stack}`);
  if (!allowedLevels.includes(level)) throw new Error(`Invalid level: ${level}`);

  const validPackages = [
    ...allowedBackendPackages,
    ...allowedFrontendPackages,
    ...allowedCommonPackages,
  ];

  if (!validPackages.includes(packageName)) throw new Error(`Invalid package: ${packageName}`);

  // Format and output log to local standard output
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [${stack.toUpperCase()}] [${level.toUpperCase()}] [${packageName}] ${message}`);

  const logApiUrl = process.env.LOG_API_URL || "http://4.224.186.213/evaluation-service/register";
  const baseUrl = logApiUrl.includes("/evaluation-service")
    ? logApiUrl.substring(0, logApiUrl.indexOf("/evaluation-service") + "/evaluation-service".length)
    : "http://4.224.186.213/evaluation-service";
  const logsUrl = `${baseUrl}/logs`;

  // Truncate message to 48 characters for the remote API to meet constraints
  const remoteMessage = message.length > 48 
    ? message.substring(0, 45) + "..." 
    : message;

  const sendRequest = async (token) => {
    return await axios.post(
      logsUrl,
      {
        stack,
        level,
        package: packageName,
        message: remoteMessage,
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );
  };

  try {
    const res = await sendRequest(process.env.ACCESS_TOKEN);
    // Include local logging capture helper if registered on global process
    if (global.captureLocalLog) {
      global.captureLocalLog({
        timestamp,
        stack,
        level,
        package: packageName,
        message, // Keep full message locally
        logID: res.data.logID,
        status: "transmitted"
      });
    }
    return res.data;
  } catch (error) {
    // If unauthorized (expired token), refresh and retry once
    if (error.response && error.response.status === 401) {
      console.warn("[LOGGER] Unauthorized (401). Attempting automatic token refresh...");
      try {
        const newToken = await refreshAccessToken();
        const res = await sendRequest(newToken);
        console.log("[LOGGER] Retry log succeeded after refreshing token.");
        
        if (global.captureLocalLog) {
          global.captureLocalLog({
            timestamp,
            stack,
            level,
            package: packageName,
            message,
            logID: res.data.logID,
            status: "transmitted_after_refresh"
          });
        }
        return res.data;
      } catch (refreshError) {
        console.error("[LOGGER] Token refresh or retry failed:", refreshError.message);
        if (global.captureLocalLog) {
          global.captureLocalLog({
            timestamp,
            stack,
            level,
            package: packageName,
            message,
            status: "failed",
            error: refreshError.message
          });
        }
        throw refreshError;
      }
    }
    
    if (global.captureLocalLog) {
      global.captureLocalLog({
        timestamp,
        stack,
        level,
        package: packageName,
        message,
        status: "failed",
        error: error.message
      });
    }
    throw error;
  }
}

module.exports = Log;