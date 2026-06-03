# Notification System Design

## Stage 1

**REST API Design for Notifications**

To display notifications to logged-in users, the platform needs endpoints to fetch and manage notifications.

**Endpoints:**

1. **GET /api/v1/notifications**
   *   **Description:** Fetches all notifications for the currently logged-in student.
   *   **Headers:** `Authorization: Bearer <token>`
   *   **Request JSON:** None
   *   **Response JSON:**
       ```json
       {
         "notifications": [
           {
             "id": "uuid",
             "type": "Placement",
             "message": "Interview scheduled",
             "is_read": false,
             "created_at": "2026-06-03T10:00:00Z"
           }
         ]
       }
       ```

2. **PUT /api/v1/notifications/:id/read**
   *   **Description:** Marks a specific notification as read.
   *   **Headers:** `Authorization: Bearer <token>`
   *   **Request JSON:** None
   *   **Response JSON:**
       ```json
       {
         "success": true,
         "message": "Notification marked as read"
       }
       ```

**Real-time notifications mechanism:**
I will use **WebSockets** (e.g., Socket.io) for real-time notifications. When a student logs in, the client establishes a persistent WebSocket connection to the server. Whenever a new event/placement/result occurs, the backend emits an event over the socket directly to the specific student's connected client, allowing the UI to update instantly without needing to refresh the page.

---

## Stage 2

**Persistent Storage (DB)**

I suggest using a relational database like **PostgreSQL**.
*   **Choice:** Relational databases are great because notification data is highly structured (has specific fields like user_id, type, message, timestamp) and we need to run queries like "get unread notifications for a specific user" which SQL handles very efficiently with indexing.

**Applicable DB Schema:**
```sql
CREATE TABLE notifications (
    id UUID PRIMARY KEY,
    student_id INT NOT NULL,
    type VARCHAR(50) NOT NULL, -- Enum: 'Placement', 'Event', 'Result'
    message TEXT NOT NULL,
    is_read BOOLEAN DEFAULT false,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

**Problems with data volume increase:**
As data increases, query speeds will slow down (due to larger table scans) and storage costs will rise. The database might struggle to quickly fetch unread notifications if the table has millions of rows.

**How to solve such problems:**
1.  **Archiving:** Move notifications older than 3 months to cheaper, slower cold storage.
2.  **Indexing:** Create indexes on frequently queried columns (`student_id`, `is_read`, `created_at`).

**SQL Queries based on DB Schema and REST APIs:**
```sql
-- For GET /api/v1/notifications
SELECT * FROM notifications 
WHERE student_id = 1042 
ORDER BY created_at DESC;

-- For PUT /api/v1/notifications/:id/read
UPDATE notifications 
SET is_read = true 
WHERE id = 'some-uuid' AND student_id = 1042;
```

---

## Stage 3

**Query Analysis:**
```sql
SELECT * FROM notifications 
WHERE studentID = 1042 AND isRead = false 
ORDER BY createdAt ASC;
```

**Is this query accurate?**
It fetches unread notifications correctly, but it sorts them by `createdAt ASC` (oldest first). Usually, users want to see the newest notifications first (`DESC`). So it's logically flawed for typical UX.

**Why is this slow?**
It is slow because there are 5,000,000 rows. Without proper indexing on `studentID` and `isRead`, the database has to perform a full table scan to find the matching rows, which is very computationally expensive.

**What would you change and what would be the likely computation cost?**
I would add a composite index on `(studentID, isRead, createdAt)`. This allows the database to instantly locate the student's unread notifications and already have them sorted. The computation cost drops from O(N) (scanning all rows) to O(log N) (B-Tree index lookup), making it extremely fast.

**Is adding indexes on every column effective?**
No, this is a bad idea. While indexes speed up READ operations (SELECT), they significantly slow down WRITE operations (INSERT/UPDATE/DELETE) because the database has to update every index whenever data changes. They also consume a lot of extra disk space. We should only index columns used in `WHERE` or `ORDER BY` clauses.

**Write a query to find all students who got a placement notification in the last 7 days:**
```sql
SELECT DISTINCT studentID 
FROM notifications 
WHERE notificationType = 'Placement' 
AND createdAt >= NOW() - INTERVAL 7 DAY;
```

---

## Stage 4

**Problem:** Notifications are being fetched on each page load, overwhelming the DB.

**Solution:**
I suggest implementing a **Caching Layer (Redis)** combined with **WebSockets**.

**Strategies and Tradeoffs:**

1.  **Caching (Redis):**
    *   **How it works:** When a user logs in, we fetch their latest 20 notifications and unread count from the DB and store it in Redis. Subsequent page loads read directly from the fast Redis cache instead of querying the DB.
    *   **Tradeoff:** Cache invalidation is tricky. We have to ensure that whenever a new notification is created or read, the Redis cache is updated or cleared, which adds complexity to the code.
2.  **WebSockets (Push Model):**
    *   **How it works:** Instead of the frontend constantly polling or fetching on every route change, the frontend connects once. The backend pushes new notifications to the frontend only when they happen.
    *   **Tradeoff:** Maintaining thousands of active WebSocket connections requires more server RAM and specialized infrastructure (like load balancers that support persistent connections).

---

## Stage 5

**Shortcomings with the pseudo-code:**
1.  **Synchronous & Blocking:** It calls `send_email` sequentially. If sending one email takes 1 second, notifying 50,000 students will take over 13 hours.
2.  **No Error Handling:** If `send_email` fails on the 200th student, the loop crashes. The remaining 49,800 students will never get notified, and there is no tracking of who got it and who didn't.

**What now?**
Since it failed midway, we have to manually check the database to see who got the notification and write a custom script to resume the loop from student 201. This is a nightmare to manage.

**How to redesign to be reliable and fast:**
We should use a **Message Queue** (like RabbitMQ or AWS SQS) and background worker processes.

**Should DB save and email happen together?**
No. Saving to the DB is very fast, but sending an email is a slow external network call that can fail. They should be decoupled. The main thread should only save to the DB and push a job to the queue. Background workers will then pick up the jobs and send the emails. If an email fails, the worker can simply retry that specific job without crashing the whole system.

**Revised Pseudocode:**
```python
function notify_all(student_ids, message):
    # Fast: Bulk insert to database in one query
    bulk_save_to_db(student_ids, message)
    
    # Fast: Push jobs to a message queue for background processing
    for student_id in student_ids:
        message_queue.enqueue('send_notification_job', student_id, message)

# This runs asynchronously in separate background worker servers
function process_send_notification_job(student_id, message):
    try:
        # Calls Email API
        send_email(student_id, message)
        
        # Pushes to app via WebSockets
        push_to_app(student_id, message)
    except Exception as error:
        # If email fails, the queue automatically retries it later
        log_error(student_id, error)
        message_queue.retry_later()
```

---

## Stage 6

**Approach for Priority Inbox**

To implement the Priority Inbox, I wrote a Node.js script (`stage6.js`) that fetches the notifications from the provided evaluation API endpoint. 

I defined a weight dictionary where Placement = 3, Result = 2, and Event = 1. To calculate the final score of a notification, I add the base weight to a tiny fractional value derived from the timestamp (e.g., `timestamp_ms / 10000000000000`). This ensures that if two notifications have the same weight (e.g., two Placements), the newer one gets a slightly higher decimal score and is ranked above the older one. 

After scoring all fetched notifications, I sort the array in descending order based on this score and slice the top 10 elements. To strictly comply with the rule of avoiding built-in loggers like `console.log`, I utilized the provided `Logging Middleware` to output the final Top 10 list.

**How to maintain the top 10 efficiently?**
If new notifications keep coming in, sorting the whole list every time is inefficient. Instead, we can maintain a **Min-Heap (Priority Queue)** of size 10 in memory. 
When a new notification arrives:
1. We calculate its score.
2. If the heap has less than 10 items, we insert it.
3. If it has 10 items, we compare the new score to the minimum score in the heap (the root). If the new score is higher, we remove the root and insert the new notification. 
This keeps the time complexity to O(log k) where k=10, meaning it runs in constant O(1) time regardless of how many millions of notifications come in.
