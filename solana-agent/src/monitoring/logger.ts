import pino from 'pino';

function createLogger(): pino.Logger {
  const level = process.env.LOG_LEVEL ?? 'info';
  const logFile = process.env.LOG_FILE;
  const isProduction = process.env.NODE_ENV === 'production';

  // Production: structured JSON (ideal for Docker log capture)
  if (isProduction) {
    if (logFile) {
      return pino({
        level,
        transport: {
          target: 'pino/file',
          options: { destination: logFile, mkdir: true },
        },
      });
    }
    // Plain JSON to stdout - Docker captures this
    return pino({ level });
  }

  // Development: pretty-printed console
  return pino({
    level,
    transport: {
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'SYS:yyyy-mm-dd HH:MM:ss',
        ignore: 'pid,hostname',
      },
    },
  });
}

export const logger = createLogger();
