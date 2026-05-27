# TaskFlow - Task Management Application

A full-stack task management web application built with **Node.js**, **Express**, **SQLite**, and **vanilla JavaScript**.

## Features

- **User Authentication & Authorization** - Secure JWT-based auth with bcrypt password hashing
- **Full CRUD Operations** - Create, read, update, and delete tasks
- **Real-time Updates** - WebSocket integration for live task updates across clients
- **Responsive Design** - Fully responsive for desktop, tablet, and mobile screens
- **Task Filtering & Search** - Filter by status, priority, and search by text
- **Dashboard Statistics** - Visual overview of task metrics
- **Priority Levels** - High, medium, and low priority with color coding
- **Due Dates** - Track deadlines with overdue indicators

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js, Express |
| Database | SQLite3 (file-based, zero setup) |
| Auth | JWT + bcryptjs |
| Real-time | WebSocket (ws) |
| Frontend | Vanilla HTML5, CSS3, JavaScript |
| Styling | Custom CSS with CSS variables |
| Icons | Font Awesome 6 |

## Quick Start

### Prerequisites
- Node.js (v14 or higher)
- npm

### Installation

1. **Extract the project** to your desired folder

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Start the server:**
   ```bash
   npm start
   ```

4. **Open your browser:**
   Navigate to `http://localhost:3000`

### Development Mode
```bash
npm run dev
```

## Project Structure

```
task-manager-app/
├── server.js              # Express server + WebSocket
├── package.json           # Dependencies
├── tasks.db               # SQLite database (auto-created)
├── public/
│   ├── index.html         # Main HTML
│   ├── css/
│   │   └── style.css      # Stylesheet
│   └── js/
│       └── app.js         # Frontend application
```

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user
- `GET /api/auth/me` - Get current user

### Tasks
- `GET /api/tasks` - Get all tasks (with optional ?status, ?priority, ?search)
- `GET /api/tasks/:id` - Get single task
- `POST /api/tasks` - Create task
- `PUT /api/tasks/:id` - Update task
- `DELETE /api/tasks/:id` - Delete task
- `GET /api/tasks/stats/summary` - Get task statistics

## WebSocket Events

The app uses WebSockets for real-time updates:
- `TASK_CREATED` - Broadcast when a task is created
- `TASK_UPDATED` - Broadcast when a task is updated
- `TASK_DELETED` - Broadcast when a task is deleted

## Assignment Requirements Met

- [x] User authentication & authorization (JWT + bcrypt)
- [x] CRUD operations for tasks (Full REST API)
- [x] Real-time updates (WebSocket implementation)
- [x] Responsive design (Mobile-first CSS)
- [x] Full-stack application structure
- [x] API integration
- [x] Dynamic data handling

## Environment Variables (Optional)

Create a `.env` file for production:
```
PORT=3000
JWT_SECRET=your-secret-key-here
```

## Notes for Submission

- The SQLite database is file-based and requires no external database setup
- Default JWT secret is set for development - change in production
- All passwords are hashed with bcrypt (10 rounds)
- The application is fully self-contained and portable
