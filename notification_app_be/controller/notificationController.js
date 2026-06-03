const notificationService = require("../service/notificationService");
const { readDb } = require("../db/db");
const Log = require("../../logging_middleware/logger");

/**
 * Validates the body payload of a send request.
 */
function validateNotificationBody(body) {
  const { type, recipient, content, scheduleTime } = body;
  
  if (!type || !["email", "sms", "push"].includes(type)) {
    throw new Error("Invalid or missing notification type. Must be 'email', 'sms', or 'push'.");
  }
  
  if (!recipient || typeof recipient !== "string" || recipient.trim() === "") {
    throw new Error("Recipient address is required and must be a non-empty string.");
  }
  
  if (!content || typeof content !== "string" || content.trim() === "") {
    throw new Error("Notification content/message is required.");
  }

  if (type === "email" && !recipient.includes("@")) {
    throw new Error("Invalid email format for recipient.");
  }

  if (scheduleTime) {
    const date = new Date(scheduleTime);
    if (isNaN(date.getTime())) {
      throw new Error("Invalid scheduleTime format. Must be a valid ISO Date string.");
    }
    if (date <= new Date()) {
      throw new Error("Schedule time must be in the future.");
    }
  }
}

/**
 * Controller methods mapping to notification routes.
 */
const notificationController = {
  /**
   * POST /api/notifications
   */
  async createNotification(req, res, next) {
    try {
      await Log("backend", "info", "controller", "Processing create notification request");
      
      // Perform validation
      validateNotificationBody(req.body);
      
      const notification = await notificationService.sendNotification(req.body);
      
      res.status(201).json({
        success: true,
        message: notification.status === "scheduled" 
          ? "Notification scheduled successfully" 
          : "Notification queued for dispatch",
        data: notification
      });
    } catch (error) {
      await Log("backend", "warn", "controller", `Validation or creation error: ${error.message}`);
      res.status(400).json({
        success: false,
        error: error.message
      });
    }
  },

  /**
   * GET /api/notifications
   */
  async getNotifications(req, res, next) {
    try {
      await Log("backend", "info", "controller", "Fetching notification records from database");
      
      const { type, status, search } = req.query;
      const data = notificationService.getNotifications({ type, status, search });
      
      res.status(200).json({
        success: true,
        data
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/stats
   */
  async getStats(req, res, next) {
    try {
      const stats = notificationService.getStats();
      res.status(200).json({
        success: true,
        data: stats
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * GET /api/logs
   */
  async getLogs(req, res, next) {
    try {
      const dbData = readDb();
      res.status(200).json({
        success: true,
        data: dbData.logs || []
      });
    } catch (error) {
      next(error);
    }
  },

  /**
   * DELETE /api/notifications/:id
   */
  async cancelNotification(req, res, next) {
    try {
      const { id } = req.params;
      await Log("backend", "info", "controller", `Request to cancel scheduled notification: ${id}`);
      
      await notificationService.cancelScheduledNotification(id);
      
      res.status(200).json({
        success: true,
        message: "Scheduled notification cancelled successfully"
      });
    } catch (error) {
      await Log("backend", "warn", "controller", `Failed to cancel notification ${req.params.id}: ${error.message}`);
      res.status(400).json({
        success: false,
        error: error.message
      });
    }
  }
};

module.exports = notificationController;
