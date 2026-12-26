import type { IncomingMessage, ServerResponse } from 'node:http';
import app from './serverApp.ts';

const globalGuards = globalThis as typeof globalThis & {
  __sitelogProcessGuardsInstalled?: boolean;
};

if (!globalGuards.__sitelogProcessGuardsInstalled) {
  globalGuards.__sitelogProcessGuardsInstalled = true;
  process.on('unhandledRejection', (reason) => {
    console.error('[VERCEL UNHANDLED REJECTION]', reason);
  });
}

export default function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    res.once('finish', done);
    res.once('close', done);

    try {
      app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
    } catch (err) {
      console.error('[VERCEL HANDLER]', err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            error: err instanceof Error ? err.message : 'Serverless function invocation failed',
          }),
        );
      }
      done();
    }
  });
}
