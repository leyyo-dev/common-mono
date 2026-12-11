import { defineEndpoint, defineHost, Field, Fqn, Injectable, Output, RawInput } from '@leyyo/core';

const jobsDef = defineHost({ fqn: 'handlertypestest.unit.Jobs', context: 'event' });
const Jobs = jobsDef.factory(() => jobsDef.decorate());
const runDef = defineEndpoint({ fqn: 'handlertypestest.unit.Run', context: 'event' });
const Run = runDef.factory(() => runDef.decorate());

/** A DTO whose field names a type no module defines (a stale FQN after a rename). */
export class ReportDto {
  @Field('handlertypestest.unit.Gone[]')
  lines!: unknown[];
}

/** The entry of a unit loaded while the application runs; its handler's output does not resolve. */
@Fqn('handlertypestest.unit.ReportJob')
@Jobs()
@Injectable()
export class ReportJob {
  /** Answers a report. */
  @Run()
  @RawInput()
  @Output(ReportDto)
  run(): ReportDto {
    return new ReportDto();
  }
}
