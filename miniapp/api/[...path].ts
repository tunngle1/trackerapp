import type { IncomingMessage, ServerResponse } from 'node:http';

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<unknown>;
let handler: Handler | undefined;

export default async function entry(req: IncomingMessage, res: ServerResponse) {
  try {
    // @ts-ignore — server.bundle.mjs is produced by the `build` script (esbuild server/handler.ts)
    handler ??= (await import('./server.bundle.mjs')).default as Handler;
    return await handler(req, res);
  } catch (error) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ code: 'API_UNAVAILABLE', message: 'Серверное API пока недоступно.' }));
    console.error('api_init_failure', error instanceof Error ? error.message : error);
  }
}
