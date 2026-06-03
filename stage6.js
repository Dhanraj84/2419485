const axios = require('axios');
const Log = require('./logging_middleware/logger');

// Priority weights mapping
const PRIORITY_WEIGHTS = {
  'Placement': 3,
  'Result': 2,
  'Event': 1
};

// Calculate a score based on priority weight and recency
// We give higher weight to the category, and add a small fraction based on timestamp so newer ones win ties
function calculateScore(notification) {
  const weight = PRIORITY_WEIGHTS[notification.Type] || 0;
  // Convert timestamp to a numeric value for recency. 
  // Using the time in milliseconds since epoch
  const timeValue = new Date(notification.Timestamp).getTime();
  
  // The score is the primary weight, plus a tiny factor for recency
  // so that among the same weight, newer notifications have a higher score.
  return weight + (timeValue / 10000000000000); 
}

async function fetchNotifications() {
  try {
    await Log('backend', 'info', 'service', 'Fetching notifications from API...');
    
    // The token should be in the .env file and loaded into process.env by the logger
    const token = process.env.ACCESS_TOKEN;
    
    const response = await axios.get('http://4.224.186.213/evaluation-service/notifications', {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    const notifications = response.data.notifications || [];
    await Log('backend', 'info', 'service', `Fetched ${notifications.length} notifications successfully.`);
    return notifications;
  } catch (error) {
    await Log('backend', 'error', 'service', `Failed to fetch notifications: ${error.message}`);
    return [];
  }
}

async function runStage6() {
  await Log('backend', 'info', 'handler', 'Starting Stage 6 Priority Inbox processing');

  const notifications = await fetchNotifications();

  if (notifications.length === 0) {
    await Log('backend', 'warn', 'handler', 'No notifications found to process.');
    return;
  }

  // Calculate scores and sort them descending (highest score first)
  const scoredNotifications = notifications.map(n => ({
    ...n,
    score: calculateScore(n)
  }));

  // Sort by score descending
  scoredNotifications.sort((a, b) => b.score - a.score);

  // Get Top 10
  const top10 = scoredNotifications.slice(0, 10);

  // Format the output to be readable
  let outputMessage = "Top 10 Priority Notifications:\\n";
  top10.forEach((n, index) => {
    outputMessage += `${index + 1}. [${n.Type}] ${n.Message} (Time: ${n.Timestamp})\\n`;
  });

  // Log the final top 10 result using the mandated logger
  // Because message length is restricted to 48 chars in the logger remote API, 
  // the logger middleware handles truncation for the remote API but keeps it full locally.
  // To be safe, we will log each notification individually so it's readable.
  
  await Log('backend', 'info', 'handler', '--- TOP 10 PRIORITY INBOX ---');
  for (let i = 0; i < top10.length; i++) {
    const n = top10[i];
    const logMsg = `#${i+1} [${n.Type}] ${n.Message}`;
    await Log('backend', 'info', 'handler', logMsg);
  }
  
  await Log('backend', 'info', 'handler', 'Priority Inbox processing completed.');
}

runStage6();
