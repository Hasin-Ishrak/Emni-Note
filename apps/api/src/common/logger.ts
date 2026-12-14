import { Injectable, type LoggerService as NestLoggerService } from '@nestjs/common';
import pino, { type Logger } from 'pino';
import { currentRequestId } from './request-context';

export const LOGGER = Symbol('LOGGER');

const REDACT_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'password',
  'passwordHash',
  'token',
  'refreshToken',
  'accessToken',
  '*.password',
  '*.token',
  '*.refreshToken',
];

/**
 * Fields the terminal (pino-pretty) does not print because the message already says
 * the same thing. They stay in JSON logs (LOG_PRETTY=false) for machines.
 */
const PRETTY_HIDDEN_FIELDS = ['pid', 'hostname', 'service', 'event', 'context', 'http'];

/** Nest boot chatter (one line per module and route) that buries the startup banner. */
const NOISY_NEST_CONTEXTS = new Set(['InstanceLoader', 'RoutesResolver', 'RouterExplorer']);

export function createLogger(options: { level: string; pretty: boolean }): Logger {
  return pino({
    level: options.level,
    base: { service: 'emni-api' },
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    mixin() {
      const requestId = currentRequestId();
      return requestId ? { requestId } : {};
    },
    transport: options.pretty
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            // One line per log: "12:00:01.123 INFO: redis:sub ready ... {fields}". Error
            // objects (err) still print their stack on the following lines.
            singleLine: true,
            translateTime: 'SYS:HH:MM:ss.l',
            ignore: PRETTY_HIDDEN_FIELDS.join(','),
            messageFormat: '{if context}[{context}] {end}{msg}',
            errorLikeObjectKeys: ['err', 'error'],
          },
        }
      : undefined,
  });
}

/** `redis://user:secret@host:6380/1` → `redis://***@host:6380/1`. Never logs a password. */
export function maskUrl(raw: string | undefined): string {
  if (!raw) return 'unset';
  try {
    const url = new URL(raw);
    const auth = url.username || url.password ? '***@' : '';
    return `${url.protocol}//${auth}${url.host}${url.pathname === '/' ? '' : url.pathname}`;
  } catch {
    return 'invalid url';
  }
}

/** First 8 characters of an id: enough to tell rows apart in a terminal. */
export function shortId(id: string | null | undefined): string {
  return id ? id.slice(0, 8) : '-';
}

/** `plural(1, 'note')` → "1 note", `plural(3, 'note')` → "3 notes". */
export function plural(count: number, noun: string): string {
  return `${count} ${count === 1 ? noun : `${noun}s`}`;
}

@Injectable()
export class PinoNestLogger implements NestLoggerService {
  constructor(private readonly logger: Logger) {}

  log(message: unknown, context?: string): void {
    if (context && NOISY_NEST_CONTEXTS.has(context)) {
      this.logger.trace({ context }, String(message));
      return;
    }
    this.logger.info({ context }, String(message));
  }

  error(message: unknown, stack?: string, context?: string): void {
    if (message instanceof Error) {
      this.logger.error({ context, err: message }, message.message);
      return;
    }
    // Shaped like an error so pino-pretty prints the stack on its own lines.
    const err = stack ? { message: String(message), stack } : undefined;
    this.logger.error({ context, err }, String(message));
  }

  warn(message: unknown, context?: string): void {
    this.logger.warn({ context }, String(message));
  }

  debug(message: unknown, context?: string): void {
    this.logger.debug({ context }, String(message));
  }

  verbose(message: unknown, context?: string): void {
    this.logger.trace({ context }, String(message));
  }

  fatal(message: unknown, context?: string): void {
    this.logger.fatal({ context }, String(message));
  }
}
