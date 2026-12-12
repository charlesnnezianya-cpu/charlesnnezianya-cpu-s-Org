import 'dotenv/config';
import type { IncomingMessage, ServerResponse } from 'http';
import type { Response } from 'express';
import { createApiApp } from '../server/createApiApp.ts';
import { sendSafeApiError } from '../server/errorHandler.ts';

const app = createApiApp();

function normalizeVercelApiUrl(req: IncomingMessage): void {
  const rawUrl = req.url || '/';
  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    if (parsed.searchParams.has('__apiPath')) {
      const apiPathRaw = parsed.searchParams.get('__apiPath') ?? '';
      parsed.searchParams.delete('__apiPath');
      const cleanPath = apiPathRaw.replace(/^\/+/, '');
      const nextPathname = cleanPath ? `/api/${cleanPath}` : '/api';
      const nextSearch = parsed.searchParams.toString();
      req.url = `${nextPathname}${nextSearch ? `?${nextSearch}` : ''}`;
    } else if (parsed.pathname === '/api/index' || parsed.pathname.startsWith('/api/index/')) {
      const rest = parsed.pathname.replace(/^\/api\/index\/?/, '');
      const nextPathname = rest ? `/api/${rest}` : '/api';
      const nextSearch = parsed.searchParams.toString();
      req.url = `${nextPathname}${nextSearch ? `?${nextSearch}` : ''}`;
    }
  } catch {
    // Keep original req.url if URL parsing fails
  }
}

export const config = {
  api: {
    bodyParser: false,
    externalResolver: true,
  },
};

export default function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return new Promise<void>((resolve) => {
    let settled = false;
    const finishSafely = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    const failSafely = (err: unknown) => {
      try {
        if (!res.headersSent && !res.writableEnded) {
          sendSafeApiError(res as unknown as Response, 'api.unhandled', err);
        }
      } catch {
        if (!res.headersSent && !res.writableEnded) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Something went wrong. Please try again.' }));
        }
      } finally {
        finishSafely();
      }
    };

    try {
      normalizeVercelApiUrl(req);
      res.once('finish', finishSafely);
      res.once('close', finishSafely);
      res.once('error', failSafely);
      app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1], (err?: unknown) => {
        if (err) {
          failSafely(err);
        } else {
          finishSafely();
        }
      });
    } catch (syncErr) {
      failSafely(syncErr);
    }
  });
}
