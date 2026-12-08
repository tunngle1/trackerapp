import type { IncomingMessage, ServerResponse } from 'node:http';

export default async function entry(req: IncomingMessage, res: ServerResponse) {
  try {
    const { default: handler } = await import('../server/handler');
    return await handler(req, res);
  } catch (error) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ code: 'INIT_FAILURE', message: error instanceof Error ? `${error.message} | ${error.stack ?? ''}` : String(error) }));
  }
}
