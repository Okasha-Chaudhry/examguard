// Starting point of the backend
require('dotenv').config({ quiet: true });
const http = require('http');
const express = require('express');
const cors = require('cors');
const { connectDB } = require('./config/db');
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
app.use('/api', require('./routes/clientRoutes'));
app.use('/api', require('./routes/proctorRoutes'));
app.use('/api', require('./routes/plagiarismRoutes'));
app.use('/api', require('./routes/assignmentRoutes'));

// Error handler: Express sends every error thrown in a controller here
app.use((err, req, res, next) => {
  let status = err.status || 500;
  let message = err.message;

  // PostgreSQL error codes, see https://www.postgresql.org/docs/current/errcodes-appendix.html
  if (err.code === '23505') { // duplicate value in a UNIQUE column
    status = 409;
    message = 'This record already exists';
  }
  if (err.code === '23502') { // NOT NULL column left empty
    status = 400;
    message = `${err.column} is required`;
  }
  if (['23514', '22P02', '22003', '22007', '22008'].includes(err.code)) {
    status = 400; // CHECK failed, or wrong type (e.g. "abc" as an id, or a bad date)
    message = 'Some of the values are not valid';
  }
  if (err.code === '23503') { // foreign key points to a row that does not exist
    status = 400;
    message = 'A linked record does not exist';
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
