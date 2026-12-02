import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { pino, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { Env } from '../config/env.js';

/** One pretty line per message in development, JSON elsewhere. */
export function createLogger(env: Pick<Env, 'NODE_ENV' | 'LOG_LEVEL'>): Logger {
  return pino({
    level: env.LOG_LEVEL || (env.NODE_ENV === 'production' ? 'info' : 'debug'),
    transport:
      env.NODE_ENV === 'development'
        ? {
            target: 'pino-pretty',
            options: { singleLine: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
          }
        : undefined,
    base: undefined,
  });
}

/** Request logs: one line per request with its id (`x-request-id`, echoed back), never headers, cookies or bodies. */
export function httpLogger(logger: Logger) {
  return pinoHttp<Request, Response>({
    logger,
    genReqId: (req, res) => {
      const incoming = req.headers['x-request-id'];
      const id = typeof incoming === 'string' && incoming ? incoming : randomUUID();
      res.setHeader('x-request-id', id);
      return id;
    },
    customLogLevel: (req, res, error) => {
      if (res.statusCode >= 500 || error) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return req.method === 'GET' ? 'debug' : 'info';
    },
    customSuccessMessage: (req, res, ms) =>
      `${req.method} ${req.originalUrl} → ${res.statusCode} in ${Math.round(ms)} ms`,
    customErrorMessage: (req, res) => `${req.method} ${req.originalUrl} → ${res.statusCode}`,
    serializers: {
      req: (req: { id: string }) => ({ id: req.id }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
  });
}
