import { Router } from 'express';
import { requireLogin, requireRole, requireUser } from '../auth/middleware';
import type { GoogleSignIn } from './GoogleSignIn';

/** Google sign-in for players: admins only, even to read; the client secret is write-only. */
export function googleSignInRoutes(signIn: GoogleSignIn): Router {
  const router = Router();
  router.use('/config/google-sign-in', requireLogin, requireRole('admin'));
  router.get('/config/google-sign-in', async (req, res) => {
    res.json({ googleSignIn: await signIn.view(req) });
  });
  router.put('/config/google-sign-in', async (req, res) => {
    const body = (req.body ?? {}) as { googleSignIn?: unknown };
    res.json({ googleSignIn: await signIn.save(body.googleSignIn, requireUser(res), req) });
  });
  return router;
}
