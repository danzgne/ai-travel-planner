import type { LogIds, LogLevel, LogLine, LogStore } from "../store/types.ts";

const SERVICE = "api";
const FLUSH_MS = 500;
const MAX_TEXT = 300;

/** Never a name: only ids, codes and numbers belong in `data`. This is the net for free text. */
export function scrubText(text: string) {
  return text
    .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[^\s@"'<>()]+/g, "[email]")
    .replace(/sk-ant-[\w-]+/g, "[key]")
    .replace(/Bearer\s+\S+/gi, "Bearer [token]")
    .replace(/postgres(ql)?:\/\/\S+/gi, "[database]")
    .slice(0, MAX_TEXT);
}

function scrub(value: unknown): unknown {
  if (typeof value === "string") return scrubText(value);
  if (Array.isArray(value)) return value.map(scrub);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, scrub(v)]));
  }
  return value;
}

export const errorText = (error: unknown) =>
  scrubText(error instanceof Error ? error.message : String(error));

export type LogData = Record<string, unknown>;
export type Logger = {
  log(level: LogLevel, event: string, ids?: LogIds, data?: LogData): void;
  /** Resolves once every line logged so far is in the store. */
  flush(): Promise<void>;
};

type LoggerOptions = {
  store?: LogStore;
  now: () => Date;
  write?: (line: string, level: LogLevel) => void;
};

/** For an app started without a logger of its own: errors must not vanish. */
const writeErrors = (line: string, level: LogLevel) => {
  if (level === "error") console.error("api:", line);
};

export function createLogger({ store, now, write = writeErrors }: LoggerOptions): Logger {
  let buffer: LogLine[] = [];
  let timer: NodeJS.Timeout | undefined;
  let writing = Promise.resolve();

  const print = ({ time, level, service, event, ids, data }: LogLine) =>
    write(JSON.stringify({ time, level, service, event, ...ids, ...data }), level);

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    const lines = buffer;
    buffer = [];
    if (store && lines.length > 0) {
      writing = writing
        .then(() => store.appendLogs(lines))
        .catch((error: unknown) =>
          print({
            time: now().toISOString(),
            level: "error",
            service: SERVICE,
            event: "log.store-failed",
            ids: {},
            data: { lines: lines.length, error: errorText(error) },
          }),
        );
    }
    return writing;
  }

  return {
    log(level, event, ids = {}, data = {}) {
      const line: LogLine = {
        time: now().toISOString(),
        level,
        service: SERVICE,
        event,
        ids: Object.fromEntries(Object.entries(ids).filter(([, id]) => id !== undefined)),
        data: scrub(data) as LogData,
      };
      print(line);
      buffer.push(line);
      timer ??= setTimeout(() => void flush(), FLUSH_MS).unref();
    },
    flush,
  };
}
