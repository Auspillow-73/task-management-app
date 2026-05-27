const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const WebSocket = require('ws');
const http = require('http');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production';

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Database setup
const db = new sqlite3.Database('./tasks.db');

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    status TEXT DEFAULT 'pending',
    priority TEXT DEFAULT 'medium',
    due_date TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  )`);
});

// Auth Middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ error: 'Access denied. No token provided.' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token.' });
    req.user = user;
    next();
  });
};

// WebSocket clients management
const clients = new Map();

wss.on('connection', (ws, req) => {
  const clientId = uuidv4();
  clients.set(clientId, { ws, userId: null });

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      if (data.type === 'auth' && data.token) {
        jwt.verify(data.token, JWT_SECRET, (err, user) => {
          if (!err) {
            clients.get(clientId).userId = user.userId;
          }
        });
      }
    } catch (e) {
      console.error('WebSocket message error:', e);
    }
  });

  ws.on('close', () => {
    clients.delete(clientId);
  });
});

// Broadcast to specific user
const broadcastToUser = (userId, data) => {
  clients.forEach((client) => {
    if (client.userId === userId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify(data));
    }
  });
};

// ==================== AUTH ROUTES ====================

// Register
app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userId = uuidv4();

    db.run(
      'INSERT INTO users (id, username, email, password) VALUES (?, ?, ?, ?)',
      [userId, username, email, hashedPassword],
      function(err) {
        if (err) {
          if (err.message.includes('UNIQUE constraint failed')) {
            return res.status(409).json({ error: 'Username or email already exists' });
          }
          return res.status(500).json({ error: 'Database error' });
        }

        const token = jwt.sign({ userId, username }, JWT_SECRET, { expiresIn: '24h' });
        res.status(201).json({ 
          message: 'User registered successfully',
          token,
          user: { id: userId, username, email }
        });
      }
    );
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Login
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }

  db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign({ userId: user.id, username: user.username }, JWT_SECRET, { expiresIn: '24h' });
    res.json({
      message: 'Login successful',
      token,
      user: { id: user.id, username: user.username, email: user.email }
    });
  });
});

// Get current user
app.get('/api/auth/me', authenticateToken, (req, res) => {
  db.get('SELECT id, username, email, created_at FROM users WHERE id = ?', [req.user.userId], (err, user) => {
    if (err || !user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  });
});

// ==================== TASK ROUTES ====================

// Get all tasks (with optional filtering)
app.get('/api/tasks', authenticateToken, (req, res) => {
  const { status, priority, search } = req.query;
  let query = 'SELECT * FROM tasks WHERE user_id = ?';
  const params = [req.user.userId];

  if (status) {
    query += ' AND status = ?';
    params.push(status);
  }
  if (priority) {
    query += ' AND priority = ?';
    params.push(priority);
  }
  if (search) {
    query += ' AND (title LIKE ? OR description LIKE ?)';
    params.push(`%${search}%`, `%${search}%`);
  }

  query += ' ORDER BY created_at DESC';

  db.all(query, params, (err, tasks) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    res.json(tasks);
  });
});

// Get single task
app.get('/api/tasks/:id', authenticateToken, (req, res) => {
  db.get('SELECT * FROM tasks WHERE id = ? AND user_id = ?', [req.params.id, req.user.userId], (err, task) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json(task);
  });
});

// Create task
app.post('/api/tasks', authenticateToken, (req, res) => {
  const { title, description, status, priority, due_date } = req.body;

  if (!title) {
    return res.status(400).json({ error: 'Title is required' });
  }

  const taskId = uuidv4();
  const now = new Date().toISOString();

  db.run(
    `INSERT INTO tasks (id, user_id, title, description, status, priority, due_date, created_at, updated_at) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [taskId, req.user.userId, title, description || '', status || 'pending', priority || 'medium', due_date || null, now, now],
    function(err) {
      if (err) return res.status(500).json({ error: 'Database error' });

      db.get('SELECT * FROM tasks WHERE id = ?', [taskId], (err, task) => {
        if (err) return res.status(500).json({ error: 'Database error' });

        broadcastToUser(req.user.userId, { type: 'TASK_CREATED', task });
        res.status(201).json(task);
      });
    }
  );
});

// Update task
app.put('/api/tasks/:id', authenticateToken, (req, res) => {
  const { title, description, status, priority, due_date } = req.body;
  const now = new Date().toISOString();

  db.get('SELECT * FROM tasks WHERE id = ? AND user_id = ?', [req.params.id, req.user.userId], (err, existing) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (!existing) return res.status(404).json({ error: 'Task not found' });

    db.run(
      `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, due_date = ?, updated_at = ? 
       WHERE id = ? AND user_id = ?`,
      [
        title || existing.title,
        description !== undefined ? description : existing.description,
        status || existing.status,
        priority || existing.priority,
        due_date !== undefined ? due_date : existing.due_date,
        now,
        req.params.id,
        req.user.userId
      ],
      function(err) {
        if (err) return res.status(500).json({ error: 'Database error' });

        db.get('SELECT * FROM tasks WHERE id = ?', [req.params.id], (err, task) => {
          broadcastToUser(req.user.userId, { type: 'TASK_UPDATED', task });
          res.json(task);
        });
      }
    );
  });
});

// Delete task
app.delete('/api/tasks/:id', authenticateToken, (req, res) => {
  db.run('DELETE FROM tasks WHERE id = ? AND user_id = ?', [req.params.id, req.user.userId], function(err) {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (this.changes === 0) return res.status(404).json({ error: 'Task not found' });

    broadcastToUser(req.user.userId, { type: 'TASK_DELETED', taskId: req.params.id });
    res.json({ message: 'Task deleted successfully' });
  });
});

// Task statistics
app.get('/api/tasks/stats/summary', authenticateToken, (req, res) => {
  db.all(
    `SELECT status, COUNT(*) as count FROM tasks WHERE user_id = ? GROUP BY status`,
    [req.user.userId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });

      const stats = { total: 0, pending: 0, in_progress: 0, completed: 0, overdue: 0 };
      rows.forEach(row => {
        stats[row.status] = row.count;
        stats.total += row.count;
      });

      // Count overdue tasks
      const today = new Date().toISOString().split('T')[0];
      db.get(
        `SELECT COUNT(*) as count FROM tasks WHERE user_id = ? AND due_date < ? AND status != 'completed'`,
        [req.user.userId, today],
        (err, row) => {
          if (!err && row) stats.overdue = row.count;
          res.json(stats);
        }
      );
    }
  );
});

// ==================== FRONTEND ROUTE ====================
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Error handling
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

server.listen(PORT, () => {
  console.log(`🚀 Task Management Server running on http://localhost:${PORT}`);
  console.log(`📱 Open your browser and navigate to the URL above`);
});

module.exports = { app, server };
