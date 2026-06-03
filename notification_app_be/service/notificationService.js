const { readDb, writeDb } = require("../db/db");
const Log = require("../../logging_middleware/logger");
const crypto = require("crypto");


async function simulateGatewayDispatch(type, recipient, content) {
  await new Promise((resolve) => setTimeout(resolve, 200 + Math.random() * 300));

  if (recipient.toLowerCase().includes("fail") || recipient.startsWith("555")) {
    throw new Error("Gateway connection rejected: Invalid address or service timeout");
  }

  if (Math.random() < 0.05) {
    throw new Error("Carrier Gateway Error: Gateway rate limit exceeded");
  }

  return { success: true };
}

async function processNotificationDispatch(notification) {
  const dbData = readDb();
  const index = dbData.notifications.findIndex((n) => n.id === notification.id);
  if (index === -1) return;

  try {
    await Log("backend", "info", "service", `Initiating dispatch for notification ${notification.id} (${notification.type}) to ${notification.recipient}`);

    await simulateGatewayDispatch(notification.type, notification.recipient, notification.content);

    const logResult = await Log(
      "backend",
      "info",
      "service",
      `Successfully delivered ${notification.type} to ${notification.recipient}`
    );

    dbData.notifications[index].status = "sent";
    dbData.notifications[index].sentAt = new Date().toISOString();
    dbData.notifications[index].logID = logResult ? logResult.logID : null;
    dbData.notifications[index].error = null;
  } catch (error) {
    const logResult = await Log(
      "backend",
      "error",
      "service",
      `Failed to deliver ${notification.type} to ${notification.recipient}: ${error.message}`
    );

    dbData.notifications[index].status = "failed";
    dbData.notifications[index].sentAt = new Date().toISOString();
    dbData.notifications[index].logID = logResult ? logResult.logID : null;
    dbData.notifications[index].error = error.message;
  }

  writeDb(dbData);
}


async function sendNotification(data) {
  const { type, recipient, subject, content, scheduleTime } = data;
  const id = crypto.randomUUID();
  const now = new Date();

  const newNotification = {
    id,
    type,
    recipient,
    subject: subject || null,
    content,
    status: scheduleTime ? "scheduled" : "pending",
    scheduledAt: scheduleTime ? new Date(scheduleTime).toISOString() : null,
    sentAt: null,
    logID: null,
    error: null,
    createdAt: now.toISOString(),
  };

  const dbData = readDb();
  dbData.notifications.unshift(newNotification);
  writeDb(dbData);

  if (scheduleTime) {
    await Log(
      "backend",
      "info",
      "service",
      `Scheduled ${type} notification ${id} for ${scheduleTime} to ${recipient}`
    );
  } else {
    // Trigger dispatch asynchronously
    processNotificationDispatch(newNotification).catch((err) =>
      console.error(`Dispatch background error: ${err.message}`)
    );
  }

  return newNotification;
}

function getNotifications(filters = {}) {
  const dbData = readDb();
  let list = dbData.notifications;

  if (filters.type) {
    list = list.filter((n) => n.type === filters.type);
  }
  if (filters.status) {
    list = list.filter((n) => n.status === filters.status);
  }
  if (filters.search) {
    const searchLower = filters.search.toLowerCase();
    list = list.filter(
      (n) =>
        n.recipient.toLowerCase().includes(searchLower) ||
        n.content.toLowerCase().includes(searchLower) ||
        (n.subject && n.subject.toLowerCase().includes(searchLower))
    );
  }

  return list;
}


function getStats() {
  const dbData = readDb();
  const total = dbData.notifications.length;
  const sent = dbData.notifications.filter((n) => n.status === "sent").length;
  const failed = dbData.notifications.filter((n) => n.status === "failed").length;
  const scheduled = dbData.notifications.filter((n) => n.status === "scheduled").length;

  const typeBreakdown = {
    email: dbData.notifications.filter((n) => n.type === "email").length,
    sms: dbData.notifications.filter((n) => n.type === "sms").length,
    push: dbData.notifications.filter((n) => n.type === "push").length,
  };

  const successRate = total > 0 ? Math.round(((sent) / (sent + failed || 1)) * 100) : 100;

  return {
    total,
    sent,
    failed,
    scheduled,
    successRate,
    typeBreakdown,
  };
}


async function cancelScheduledNotification(id) {
  const dbData = readDb();
  const index = dbData.notifications.findIndex((n) => n.id === id);
  
  if (index === -1) {
    throw new Error("Notification not found");
  }

  if (dbData.notifications[index].status !== "scheduled") {
    throw new Error("Only scheduled notifications can be cancelled");
  }

  const removed = dbData.notifications[index];
  dbData.notifications.splice(index, 1);
  writeDb(dbData);

  await Log(
    "backend",
    "info",
    "service",
    `Cancelled scheduled ${removed.type} notification ${id} to ${removed.recipient}`
  );

  return true;
}

setInterval(() => {
  try {
    const dbData = readDb();
    const now = new Date();
    
    const dueNotifications = dbData.notifications.filter(
      (n) => n.status === "scheduled" && n.scheduledAt && new Date(n.scheduledAt) <= now
    );

    if (dueNotifications.length > 0) {
      console.log(`[SCHEDULER] Found ${dueNotifications.length} notifications due for sending.`);
      for (const notification of dueNotifications) {
        
        const index = dbData.notifications.findIndex((n) => n.id === notification.id);
        if (index !== -1) {
          dbData.notifications[index].status = "pending";
        }
        writeDb(dbData);
        
        processNotificationDispatch(notification).catch((err) =>
          console.error(`Scheduler dispatch background error: ${err.message}`)
        );
      }
    }
  } catch (err) {
    console.error("Scheduler run error:", err.message);
  }
}, 5000); 

module.exports = {
  sendNotification,
  getNotifications,
  getStats,
  cancelScheduledNotification,
};
