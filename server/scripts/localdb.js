// Runs a real MongoDB server on this machine without installing it. Data persists between runs.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { MongoMemoryServer } = require('mongodb-memory-server');

(async () => {
  // Kept outside the project folder so cloud-sync tools (e.g. OneDrive) cannot lock database files
  const dbPath = path.join(os.homedir(), '.examguard-db');
  fs.mkdirSync(dbPath, { recursive: true });
  const db = await MongoMemoryServer.create({ instance: { port: 27017, dbPath, storageEngine: 'wiredTiger' } });
  console.log(`Local MongoDB running at ${db.getUri()}`);
  console.log(`Data folder: ${dbPath}   (Ctrl+C to stop)`);
  process.on('SIGINT', async () => {
    await db.stop({ doCleanup: false });
    process.exit(0);
  });
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
