const http = require('http');
const env = require('./config/env');
const connectDB = require('./config/db');
const app = require('./app');
const initSockets = require('./sockets');
const { startSweeper } = require('./services/cron');
const { useCloudinary } = require('./services/storage');

async function main() {
  await connectDB(env.mongoUri);
  const server = http.createServer(app);
  initSockets(server);
  startSweeper();
  server.listen(env.port, () => {
    console.log(`ExamGuard API running on http://localhost:${env.port}`);
    console.log(`Snapshot storage: ${useCloudinary ? 'Cloudinary' : 'local uploads/ folder'}`);
  });
}

main().catch((err) => {
  console.error('Startup failed:', err.message);
  process.exit(1);
});
