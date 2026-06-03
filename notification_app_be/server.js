const express = require("express");
const Log = require("../logging_middleware/logger");
const apiRoutes = require("./route/routes");
const errorMiddleware = require("./middleware/errorMiddleware");

const app = express();


app.use(express.json());

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept, Authorization"
  );
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});


app.use("/api", apiRoutes);


app.get("/", async (req, res, next) => {
  try {
    await Log("backend", "info", "handler", "Home status endpoint accessed");
    res.json({
      status: "online",
      message: "Notification Management Backend API is running.",
      version: "1.0.0"
    });
  } catch (error) {
    next(error);
  }
});

// Error handling middleware (must be registered last)
app.use(errorMiddleware);

const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  console.log(`[BACKEND] Notification server successfully running on port ${PORT}`);
  try {
    // Log startup log to the remote API
    await Log("backend", "info", "handler", `Notification backend service initialized on port ${PORT}`);
  } catch (err) {
    console.error("[BACKEND] Critical: Startup log failed:", err.message);
  }
});