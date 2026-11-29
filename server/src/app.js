const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const env = require('./config/env');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/error');

const app = express();
app.set('trust proxy', 1); // Render runs behind one proxy
app.use(helmet());
app.use(cors({ origin: env.clientUrl, credentials: true }));
app.use('/api/attempts/:id/snapshots', express.json({ limit: '2mb' }));
app.use(express.json({ limit: '200kb' }));
app.use(cookieParser());
app.use('/api', routes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;
