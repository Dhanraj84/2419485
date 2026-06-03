import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { 
  Bell, 
  Send, 
  Clock, 
  CheckCircle, 
  XCircle, 
  AlertCircle,
  Activity,
  Terminal,
  RefreshCw,
  Mail,
  MessageSquare,
  Smartphone
} from 'lucide-react';
import './index.css';

const API_BASE = 'http://localhost:3000/api';

function App() {
  const [stats, setStats] = useState({ total: 0, sent: 0, failed: 0, scheduled: 0, typeBreakdown: {} });
  const [notifications, setNotifications] = useState([]);
  const [logs, setLogs] = useState([]);
  
  // Composer state
  const [composeType, setComposeType] = useState('email');
  const [composeRecipient, setComposeRecipient] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeContent, setComposeContent] = useState('');
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduleTime, setScheduleTime] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const [toast, setToast] = useState(null);
  
  const logsEndRef = useRef(null);

  const fetchStats = async () => {
    try {
      const res = await axios.get(`${API_BASE}/stats`);
      if (res.data.success) setStats(res.data.data);
    } catch (e) {
      console.error("Failed to fetch stats", e);
    }
  };

  const fetchNotifications = async () => {
    try {
      const res = await axios.get(`${API_BASE}/notifications`);
      if (res.data.success) setNotifications(res.data.data);
    } catch (e) {
      console.error("Failed to fetch notifications", e);
    }
  };

  const fetchLogs = async () => {
    try {
      const res = await axios.get(`${API_BASE}/logs`);
      if (res.data.success) {
        setLogs(res.data.data);
        if (logsEndRef.current) {
          logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
        }
      }
    } catch (e) {
      console.error("Failed to fetch logs", e);
    }
  };

  const loadAllData = () => {
    fetchStats();
    fetchNotifications();
    fetchLogs();
  };

  useEffect(() => {
    loadAllData();
    const interval = setInterval(loadAllData, 5000); // Poll every 5s
    return () => clearInterval(interval);
  }, []);

  const showToast = (message) => {
    setToast(message);
    setTimeout(() => setToast(null), 3000);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const payload = {
        type: composeType,
        recipient: composeRecipient,
        content: composeContent,
      };
      if (composeType === 'email') payload.subject = composeSubject;
      if (isScheduled && scheduleTime) {
        payload.scheduleTime = new Date(scheduleTime).toISOString();
      }

      await axios.post(`${API_BASE}/notifications`, payload);
      showToast(isScheduled ? 'Notification Scheduled' : 'Notification Dispatched');
      
      setComposeRecipient('');
      setComposeSubject('');
      setComposeContent('');
      loadAllData();
    } catch (err) {
      const msg = err.response?.data?.error || err.message;
      alert(`Failed to send: ${msg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusBadge = (status) => {
    switch(status) {
      case 'sent': return <span className="badge badge-success"><CheckCircle size={12} style={{marginRight: 4, display: 'inline'}} /> Sent</span>;
      case 'failed': return <span className="badge badge-error"><XCircle size={12} style={{marginRight: 4, display: 'inline'}} /> Failed</span>;
      case 'scheduled': return <span className="badge badge-info"><Clock size={12} style={{marginRight: 4, display: 'inline'}} /> Scheduled</span>;
      default: return <span className="badge badge-warning">Pending</span>;
    }
  };

  const getTypeIcon = (type) => {
    switch(type) {
      case 'email': return <Mail size={16} />;
      case 'sms': return <MessageSquare size={16} />;
      case 'push': return <Smartphone size={16} />;
      default: return <Bell size={16} />;
    }
  }

  return (
    <div className="app-container">
      <header className="header">
        <h1><Activity color="var(--accent-primary)" /> AffordMed Notification System</h1>
        <button className="btn btn-primary" onClick={loadAllData} style={{padding: '0.5rem 1rem'}}>
          <RefreshCw size={16} /> Refresh
        </button>
      </header>

      <main className="main-content">
        {/* Left Sidebar - Composer */}
        <div className="sidebar">
          <div className="card">
            <h2 className="card-title"><Send size={20} color="var(--accent-primary)" /> Compose Notification</h2>
            <form onSubmit={handleSend}>
              <div className="form-group">
                <label className="form-label">Type</label>
                <select className="form-control" value={composeType} onChange={(e) => setComposeType(e.target.value)}>
                  <option value="email">Email</option>
                  <option value="sms">SMS</option>
                  <option value="push">Push Notification</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Recipient</label>
                <input 
                  type="text" 
                  className="form-control" 
                  placeholder={composeType === 'email' ? 'user@example.com' : composeType === 'sms' ? '+15550000' : 'Device Token'}
                  value={composeRecipient}
                  onChange={(e) => setComposeRecipient(e.target.value)}
                  required
                />
              </div>

              {composeType === 'email' && (
                <div className="form-group">
                  <label className="form-label">Subject</label>
                  <input 
                    type="text" 
                    className="form-control" 
                    placeholder="Enter subject"
                    value={composeSubject}
                    onChange={(e) => setComposeSubject(e.target.value)}
                    required
                  />
                </div>
              )}

              <div className="form-group">
                <label className="form-label">Message Content</label>
                <textarea 
                  className="form-control" 
                  placeholder="Enter the notification content here..."
                  value={composeContent}
                  onChange={(e) => setComposeContent(e.target.value)}
                  required
                />
              </div>

              <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                <input 
                  type="checkbox" 
                  id="schedule" 
                  checked={isScheduled} 
                  onChange={(e) => setIsScheduled(e.target.checked)} 
                  style={{ width: '1rem', height: '1rem' }}
                />
                <label htmlFor="schedule" className="form-label" style={{ marginBottom: 0 }}>Schedule for later</label>
              </div>

              {isScheduled && (
                <div className="form-group">
                  <label className="form-label">Schedule Time</label>
                  <input 
                    type="datetime-local" 
                    className="form-control"
                    value={scheduleTime}
                    onChange={(e) => setScheduleTime(e.target.value)}
                    required={isScheduled}
                  />
                </div>
              )}

              <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={isSubmitting}>
                {isSubmitting ? <span className="spinner"><RefreshCw size={18} /></span> : <Send size={18} />}
                {isScheduled ? 'Schedule Dispatch' : 'Send Immediately'}
              </button>
            </form>
          </div>
        </div>

        {/* Right Content - Stats, History, Logs */}
        <div className="dashboard-grid">
          
          {/* Stats */}
          <div className="stats-grid">
            <div className="stat-card">
              <span className="stat-label">Total Notifications</span>
              <span className="stat-value">{stats.total || 0}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Success Rate</span>
              <span className="stat-value" style={{ color: 'var(--accent-success)' }}>{stats.successRate || 0}%</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Failed</span>
              <span className="stat-value" style={{ color: 'var(--accent-error)' }}>{stats.failed || 0}</span>
            </div>
            <div className="stat-card">
              <span className="stat-label">Scheduled</span>
              <span className="stat-value" style={{ color: 'var(--accent-info)' }}>{stats.scheduled || 0}</span>
            </div>
          </div>

          {/* History */}
          <div className="card">
            <h2 className="card-title"><Clock size={20} color="var(--accent-primary)" /> Recent Dispatches</h2>
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Recipient</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Log ID</th>
                  </tr>
                </thead>
                <tbody>
                  {notifications.slice(0, 5).map(n => (
                    <tr key={n.id}>
                      <td style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingTop: '1.25rem', paddingBottom: '1.25rem' }}>
                        {getTypeIcon(n.type)}
                        <span style={{ textTransform: 'capitalize' }}>{n.type}</span>
                      </td>
                      <td>{n.recipient}</td>
                      <td>{new Date(n.createdAt).toLocaleString()}</td>
                      <td>{getStatusBadge(n.status)}</td>
                      <td>
                        {n.logID ? (
                          <span style={{ fontFamily: 'monospace', fontSize: '0.75rem', background: 'rgba(255,255,255,0.05)', padding: '2px 6px', borderRadius: '4px' }}>
                            {n.logID.split('-')[0]}...
                          </span>
                        ) : '-'}
                      </td>
                    </tr>
                  ))}
                  {notifications.length === 0 && (
                    <tr><td colSpan="5" style={{ textAlign: 'center', padding: '2rem' }}>No notifications found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Live Logs */}
          <div className="card">
            <h2 className="card-title"><Terminal size={20} color="var(--accent-primary)" /> System Logs (Live)</h2>
            <div className="terminal">
              {[...logs].reverse().map((log, i) => (
                <div key={i} className="terminal-line">
                  <span className="log-time">[{new Date(log.timestamp).toLocaleTimeString()}]</span>{' '}
                  <span className={`log-level-${log.level.toLowerCase()}`}>[{log.level.toUpperCase()}]</span>{' '}
                  <span className="log-package">[{log.package}]</span>{' '}
                  <span>{log.message}</span>
                  {log.logID && <span style={{ color: '#10b981', marginLeft: '0.5rem' }}>(Transmitted)</span>}
                  {log.error && <span style={{ color: '#ef4444', marginLeft: '0.5rem' }}>(Error: {log.error})</span>}
                </div>
              ))}
              {logs.length === 0 && <div className="terminal-line" style={{ color: '#666' }}>Waiting for logs...</div>}
              <div ref={logsEndRef} />
            </div>
          </div>
        </div>
      </main>
      
      {toast && (
        <div className="toast">
          <CheckCircle size={20} color="var(--accent-success)" /> {toast}
        </div>
      )}
    </div>
  );
}

export default App;
