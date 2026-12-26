import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { pool } from './db/pool.js';
import { env } from './config/env.js';
import { alumniRouter } from './modules/alumni/alumni.routes.js';
import { submissionsRouter } from './modules/submissions/submissions.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { mapsRouter } from './modules/public/maps.routes.js';
import { publicRouter } from './modules/public/public.routes.js';
import { publicPosts } from './modules/public/posts.routes.js';
import { publicExtras } from './modules/public/extras.routes.js';
import { fileURLToPath } from 'node:url';
import { publicFeatures } from './modules/public/features.routes.js';
import { notFound, errorHandler } from './middleware/errors.js';
export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ referrerPolicy: { policy: 'strict-origin-when-cross-origin' }, contentSecurityPolicy: { directives: { imgSrc: ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org'] } } }));
app.use(cors({ origin:env.CLIENT_URL, credentials:true }));
app.use(express.json({limit:'1mb'}));
app.use('/api', rateLimit({windowMs:15*60*1000,limit:1500,standardHeaders:true,legacyHeaders:false}));
// CSRF defence in depth (cookie is also SameSite=Strict): refuse writes sent from another origin.
const origin = new URL(env.CLIENT_URL).origin;
// Writes must come from this site's own scripts: a custom header (which other sites cannot add without our CORS approval),
// a matching Origin when the browser sends one, and no cross-site fetch metadata.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const bad = (req.headers.origin && req.headers.origin !== origin) || req.get('sec-fetch-site') === 'cross-site' || req.get('x-requested-with') !== 'fetch';
  return bad ? res.status(403).json({ message: 'Request blocked.' }) : next();
});
app.get('/api/v1/health',(_req,res)=>pool.query('SELECT 1').then(()=>res.json({success:true,service:'juit-beyond-api'}),()=>res.status(503).json({success:false,service:'juit-beyond-api'})));
app.use('/api/v1/public/alumni',alumniRouter);
app.use('/api/v1/public/submissions',submissionsRouter);
app.use('/api/v1/admin', adminRouter);
app.use('/api/v1/public', mapsRouter);
app.use('/api/v1/public', publicRouter);
app.use('/api/v1/public/posts', publicPosts);
app.use('/api/v1/public', publicExtras);
app.use('/api/v1/public', publicFeatures);
const dist = fileURLToPath(new URL('../../client/dist', import.meta.url));
app.use(express.static(dist));
app.get(/^(?!\/api).*/, (_req, res, next) => res.sendFile('index.html', { root: dist }, (e) => e && next()));
app.use(notFound);
app.use(errorHandler);
