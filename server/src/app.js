import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { healthRouter } from './routes/health.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { userRouter } from './routes/user.routes.js';
import { serviceRouter } from './routes/service.routes.js';
import { incidentRouter } from './routes/incident.routes.js';
import { statsRouter } from './routes/stats.routes.js';
import { alertRouter } from './routes/alert.routes.js';
import { aiRouter } from './routes/ai.routes.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

// Builds the app without calling listen(), so tests can use it directly.
// Express 5 passes errors from async route handlers to errorHandler by itself,
// so no asyncHandler wrapper is needed.
export const app = express();

app.use(helmet());
app.use(cors({ origin: env.CLIENT_ORIGIN }));
// pinoHttp comes before express.json so requests with malformed JSON are logged too.
app.use(pinoHttp({ logger }));
app.use(express.json({ limit: '100kb' }));

app.use('/api', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/users', userRouter);
app.use('/api/services', serviceRouter);
app.use('/api/incidents', incidentRouter);
app.use('/api/stats', statsRouter);
app.use('/api/alerts', alertRouter);
app.use('/api/ai', aiRouter);

app.use(notFound);
app.use(errorHandler);
