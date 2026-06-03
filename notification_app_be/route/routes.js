const express = require("express");
const router = express.Router();
const notificationController = require("../controller/notificationController");
const Log = require("../../logging_middleware/logger");

// Router request logging middleware
router.use(async (req, res, next) => {
  await Log("backend", "info", "route", `Incoming request: ${req.method} ${req.originalUrl}`);
  next();
});

// Configure API endpoints
router.post("/notifications", notificationController.createNotification);
router.get("/notifications", notificationController.getNotifications);
router.get("/stats", notificationController.getStats);
router.get("/logs", notificationController.getLogs);
router.delete("/notifications/:id", notificationController.cancelNotification);

module.exports = router;
