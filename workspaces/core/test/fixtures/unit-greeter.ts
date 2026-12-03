import { Fqn, Inject, Injectable, OnBootstrap, OnShutdown, token } from '@leyyo/core';

/** What the hooks of the fixture classes did, in order. */
export const greeterLog: string[] = [];

/** Greeting text, provided by the unit's setup. */
export const GREETING = token<string>('unit-test.greeter.Greeting');

/** A class of a lazily loaded unit, with hooks. */
@Fqn('unit-test.greeter.Greeter')
@Injectable()
export class Greeter {
  @Inject(GREETING)
  accessor greeting!: string;

  /** Records the bootstrap. */
  @OnBootstrap()
  start(): void {
    greeterLog.push(`bootstrap ${this.greeting}`);
  }

  /** Records the shutdown. */
  @OnShutdown()
  stop(): void {
    greeterLog.push('shutdown greeter');
  }
}
