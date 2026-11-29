// Starting point of the backend
require('dotenv').config({ quiet: true });
const http = require('http');
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const { setupSocket } = require('./socket');
const startAutoSubmit = require('./services/autoSubmit');

const app = express();
app.use(cors()); // allows the React frontend to call this API
app.use(express.json({ limit: '2mb' })); // webcam images are sent as JSON

// If a request has no body, use an empty object
app.use((req, res, next) => {
  req.body = req.body || {};
  next();
});

// Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/courses', require('./routes/courseRoutes'));
app.use('/api/banks', require('./routes/questionRoutes'));
app.use('/api/exams', require('./routes/examRoutes'));
app.use('/api', require('./routes/attemptRoutes'));
app.use('/api', require('./routes/reportRoutes'));

// Error handler: Express sends every error thrown in a controller here
app.use((err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message;

  if (err.name === 'ValidationError' || err.name === 'CastError') status = 400; // wrong input
  if (err.code === 11000) { // duplicate value in a unique field
    status = 409;
    message = 'This record already exists';
  }
  if (status === 500) {
    console.log(err);
    message = 'Something went wrong on the server';
  }
  res.status(status).json({ message });
});

async function start() {
  await connectDB();
  const server = http.createServer(app);
  setupSocket(server);
  startAutoSubmit();

  const port = process.env.PORT || 5000;
  server.listen(port, () => console.log(`Server running on http://localhost:${port}`));
}

start().catch((err) => {
  console.log('Server could not start:', err.message);
  process.exit(1);
});
