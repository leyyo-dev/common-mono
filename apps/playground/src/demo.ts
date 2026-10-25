import { Clamp, Component, getComponentInfo, getTracedMembers, Trace } from '@leyyo/core';
import type { TraceEntry } from '@leyyo/core';

const traceLog: TraceEntry[] = [];

@Component('playground.speaker')
class Speaker {
  @Clamp(0, 10)
  accessor volume = 5;

  @Trace(traceLog)
  say(text: string): string {
    return `${text} (volume ${String(this.volume)})`;
  }
}

/** Runs the decorator demo and returns the output lines. */
export function runDemo(greeting: string, volume: number): string[] {
  const speaker = new Speaker();
  speaker.volume = volume;
  return [
    speaker.say(greeting),
    `component: ${getComponentInfo(Speaker)?.name ?? '-'}`,
    `traced members: ${getTracedMembers(Speaker).join(', ')}`,
    `trace log: ${JSON.stringify(traceLog)}`,
  ];
}
