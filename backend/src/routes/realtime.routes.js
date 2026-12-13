import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { addSseClient } from '../services/realtime.js';

const router = Router();

router.get('/events', authenticate, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  addSseClient(res, req.user);
});

export default router;
