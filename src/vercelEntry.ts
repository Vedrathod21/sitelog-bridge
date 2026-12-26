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
      res.off('finish', done);
      res.off('close', done);
      res.off('error', onResError);
      resolve();
    };
    const onResError = (err: Error) => {
      console.error('[VERCEL RESPONSE ERROR]', err);
      done();
    };

    res.once('finish', done);
    res.once('close', done);
    res.once('error', onResError);

    try {
      (app as unknown as (
        req: IncomingMessage,
        res: ServerResponse,
        next: (err?: unknown) => void,
      ) => void)(req, res, (err?: unknown) => {
        if (err) {
          console.error('[VERCEL EXPRESS NEXT]', err);
        }
        if (!res.headersSent && !res.writableEnded) {
          res.statusCode = err ? 500 : 404;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : err ? 'Internal server error' : 'Not found',
            }),
          );
        }
        done();
      });
    } catch (err) {
      console.error('[VERCEL HANDLER]', err);
      if (!res.headersSent && !res.writableEnded) {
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
