import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  createExpressApp,
  getTrustedRole,
  isAdminUser,
  isBootstrappedAdmin,
  type AdminUserRecord,
  type ServerDeps,
  type TrustedRole,
} from './serverApp.ts';

export {
  BOOTSTRAPPED_ADMIN_EMAIL,
  createExpressApp,
  getTrustedRole,
  isAdminUser,
  isBootstrappedAdmin,
  type AdminUserRecord,
  type ServerDeps,
  type TrustedRole,
};

const __filename =
  typeof import.meta?.url === 'string' && import.meta.url
    ? fileURLToPath(import.meta.url)
    : path.resolve(process.cwd(), 'server.ts');
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = createExpressApp();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusOS server listening on http://0.0.0.0:${PORT}`);
  });
}

function isMainEntrypoint(): boolean {
  if (!process.argv[1] || typeof import.meta?.url !== 'string' || !import.meta.url) {
    return false;
  }
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === __filename;
  }
}

if (isMainEntrypoint()) {
  startServer().catch((err) => {
    console.error('Failed to start CampusOS server:', err);
    process.exit(1);
  });
}
