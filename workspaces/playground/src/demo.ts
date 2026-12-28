import {
  Container,
  Inject,
  Injectable,
  Lifecycle,
  OnBootstrap,
  OnShutdown,
  Registry,
  token,
} from '@leyyo/core';
import { FQN } from './leyyo/namespace.ts';

/** Greeting text, provided from the environment. */
const GREETING = token<string>(FQN.of('Greeting'));
/** Volume level, provided by an async factory (as a remote config value would be). */
const VOLUME = token<number>(FQN.of('Volume'));

/** Collects what the demo prints. */
@Injectable()
class Output {
  readonly lines: string[] = [];
}

/** Speaks the greeting; joins the lifecycle to show the hook order. */
@Injectable()
class Speaker {
  @Inject(GREETING)
  accessor greeting!: string;
  @Inject(VOLUME)
  accessor volume!: number;
  @Inject(Output)
  accessor output!: Output;

  /** Runs at bootstrap. */
  @OnBootstrap()
  warmUp(): void {
    this.output.lines.push('bootstrap: speaker');
  }

  /** Runs at shutdown. */
  @OnShutdown()
  close(): void {
    this.output.lines.push('shutdown: speaker');
  }

  /** The greeting at the current volume. */
  say(): string {
    return `${this.greeting} (volume ${String(this.volume)})`;
  }
}

/** Runs the DI and lifecycle demo and returns the output lines. */
export async function runDemo(greeting: string, volume: number): Promise<string[]> {
  const container = new Container({ classes: [Output, Speaker] });
  container.provide(GREETING, { useValue: greeting });
  container.provide(VOLUME, {
    useFactory: () => Promise.resolve(Math.min(10, Math.max(0, volume))),
  });
  // A registry of its own, so that the demo does not lock the process-wide one.
  const lifecycle = new Lifecycle({ container, registry: new Registry() });
  await lifecycle.start();
  const output = container.get(Output);
  output.lines.push(container.get(Speaker).say(), `state: ${lifecycle.state}`);
  await lifecycle.stop();
  output.lines.push(`state: ${lifecycle.state}`);
  return output.lines;
}
