import type { LogRecord } from './record.ts';
import type { LoggedError } from './value.ts';

/**
 * A record as one readable line (plus the stack of its error on the following lines):
 * `14:03:12.345 INFO  OrderService  order created  orderId=7  tenant=t1  3ms  http#4·ab12cd34`.
 */
export function renderText(record: LogRecord): string {
  const pieces = [formatTime(record.time), record.level.toUpperCase().padEnd(5)];
  if (record.logger !== undefined) {
    pieces.push(record.logger);
  }
  pieces.push(escape(record.message));
  if (record.tags !== undefined && record.tags.length > 0) {
    pieces.push(`#${record.tags.join(' #')}`);
  }
  const fields = formatPairs(record.fields ?? {});
  if (fields !== '') {
    pieces.push(fields);
  }
  // Context values the schema picked (`mapContext`), apart from the call's fields.
  const mapped = formatPairs(flatten(record.mapped ?? {}));
  if (mapped !== '') {
    pieces.push(mapped);
  }
  if (record.durationMs !== undefined) {
    pieces.push(`${String(Math.round(record.durationMs))}ms`);
  }
  const context = record.context;
  if (context !== undefined) {
    // `http#4·ab12cd34`: the kind and id of the context, then the start of the correlation id.
    const where = `${context.kind ?? ''}${context.contextId === undefined ? '' : `#${String(context.contextId)}`}`;
    const correlation =
      context.correlationId === undefined ? '' : `·${context.correlationId.slice(0, 8)}`;
    if (where !== '' || correlation !== '') {
      pieces.push(`${where}${correlation}`);
    }
  }
  if (record.truncated === true) {
    pieces.push('truncated');
  }
  if (record.problems !== undefined && record.problems.length > 0) {
    pieces.push(`problems=${JSON.stringify(record.problems)}`);
  }
  const lines = [pieces.join('  ')];
  const error = record.error;
  if (error !== undefined) {
    lines.push(`  ${escape(headOf(error))}`);
    lines.push(...guideLines(error));
    if (error.origin !== undefined) {
      const { kind, contextId, correlationId } = error.origin;
      const flow = correlationId === undefined ? '' : ` (${correlationId})`;
      lines.push(`  created in: ${escape(`${kind ?? 'call'} #${String(contextId)}${flow}`)}`);
    }
    // The causes with their guide: a developer error wrapped by another (a config that cannot
    // load inside a lifecycle hook) keeps its fix, with the keys to set, in the text too.
    for (const cause of error.causes ?? []) {
      if (cause.alreadyLogged !== true) {
        lines.push(`  caused by: ${escape(headOf(cause))}`, ...guideLines(cause));
      }
    }
    for (const frame of stackFrames(error.stack)) {
      lines.push(`    ${frame}`);
    }
  }
  return lines.join('\n');
}

/** What the head and the guide of an error or a cause read. */
type Guided = Pick<
  LoggedError,
  'name' | 'message' | 'code' | 'group' | 'params' | 'where' | 'address' | 'fields'
>;

/**
 * `name [key, group]: message` of an error or a cause, with the safe own fields of an error that
 * is not a leyyo error after it: `(code=ECONNREFUSED syscall=connect port=5432)` (common-1747).
 */
function headOf(error: Guided): string {
  const tags = [error.code, error.group].filter((t) => t !== undefined && t !== error.name);
  const fields = Object.entries(error.fields ?? {}).map(
    ([key, value]) =>
      `${key}=${typeof value === 'string' ? value : String(JSON.stringify(value) as string | undefined)}`,
  );
  return `${error.name}${tags.length > 0 ? ` [${tags.join(', ')}]` : ''}: ${error.message}${fields.length > 0 ? ` (${fields.join(' ')})` : ''}`;
}

/**
 * The guide of a developer error under its head: where in the application's code, why (`hint`,
 * printed under the name of its param, so a reader of `error.params` finds what the log showed),
 * how to fix it (`fix`, a snippet kept on its lines) and the page of its key on the leyyo site
 * (`docs`, common-229). Only developer errors, whose texts the
 * code writes, span lines; every line is escaped on its own.
 */
function guideLines(error: Guided): string[] {
  if (error.group !== 'developer') {
    return [];
  }
  const lines: string[] = [];
  if (error.where !== undefined) {
    lines.push(`    where: ${escape(error.where)}`);
  }
  const hint = error.params?.['hint'];
  if (typeof hint === 'string' && hint !== '') {
    lines.push(`    hint:  ${escape(hint)}`);
  }
  const fix = error.params?.['fix'];
  if (typeof fix === 'string' && fix !== '') {
    const [first = '', ...rest] = fix.split('\n');
    lines.push(`    fix:   ${escape(first)}`, ...rest.map((l) => `           ${escape(l)}`));
  }
  if (error.address !== undefined) {
    lines.push(`    docs:  ${escape(error.address)}`);
  }
  return lines;
}

/**
 * Line breaks of a value as `\\n` and `\\r`, so a value never forges a line of its own (log
 * injection). Only the stack, written by the logger itself, spans several lines.
 */
function escape(text: string): string {
  return text.replaceAll('\r', '\\r').replaceAll('\n', '\\n');
}

function formatTime(time: Date): string {
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}.${pad(time.getMilliseconds(), 3)}`;
}

/** `key=value` pairs; strings as they are unless they hold spaces, everything else as JSON. */
function formatPairs(values: Readonly<Record<string, unknown>>): string {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      const text =
        typeof value === 'string' && !/\s/.test(value) && value !== ''
          ? value
          : JSON.stringify(value);
      return `${escape(key)}=${escape(text)}`;
    })
    .join(' ');
}

/** Nested objects become dotted keys: `{ labels: { tenant: 't1' } }` → `labels.tenant`. */
function flatten(value: Readonly<Record<string, unknown>>, prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    const path = prefix === '' ? key : `${prefix}.${key}`;
    if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
      Object.assign(out, flatten(item as Record<string, unknown>, path));
    } else {
      out[path] = item;
    }
  }
  return out;
}

/** The `at ...` lines of a stack, trimmed; the head line (name and message) is left out. */
function stackFrames(stack: string | undefined): string[] {
  if (stack === undefined) {
    return [];
  }
  return stack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('at ') || line.startsWith('Caused by'));
}
