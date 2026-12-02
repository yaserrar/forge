import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import type { Params } from 'nestjs-pino';
import type { Env } from '../config/env.js';

/**
 * nestjs-pino: one pretty line per request in development, JSON elsewhere, never headers, cookies or
 * bodies. Built from the validated env (LoggerModule.forRootAsync), so .env values apply.
 */
export function loggerParams(env: Pick<Env, 'NODE_ENV' | 'LOG_LEVEL'>): Params {
  return {
    pinoHttp: {
      level: env.LOG_LEVEL || (env.NODE_ENV === 'production' ? 'info' : 'debug'),
      transport:
        env.NODE_ENV === 'development'
          ? {
              target: 'pino-pretty',
              options: { singleLine: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
            }
          : undefined,
      base: undefined,
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && incoming ? incoming : randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      customLogLevel: (req, res, error) => {
        if (res.statusCode >= 500 || (error && !(error instanceof HttpException))) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return req.method === 'GET' ? 'debug' : 'info';
      },
      customSuccessMessage: (req, res, ms) => `${req.method} ${req.url} → ${res.statusCode} in ${Math.round(ms)} ms`,
      serializers: {
        req: (req: { id: string }) => ({ id: req.id }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    },
  };
}
