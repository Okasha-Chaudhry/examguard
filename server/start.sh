#!/bin/sh
# Create tables + demo accounts (skipped when they exist), then start the API
node dist/seed.js || echo "Seed failed, starting the server anyway"
exec node dist/main.js
