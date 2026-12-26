import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { testMatch } from '@leyyo/core/testing';

const here = dirname(fileURLToPath(import.meta.url));

/** The errors tsc gives for `text`, a file of this folder compiled with the workspace's options. */
function diagnosticsOf(text: string): { code: number; line: string }[] {
  const parsed = ts.getParsedCommandLineOfConfigFile(
    join(here, '..', 'tsconfig.json'),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined },
  );
  assert.ok(parsed !== undefined);
  const file = join(here, 'decorator-targets.virtual.ts');
  const options: ts.CompilerOptions = {
    ...parsed.options,
    noEmit: true,
    skipLibCheck: true,
    noUnusedLocals: false,
  };
  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version, ...rest) =>
    name === file
      ? ts.createSourceFile(name, text, version)
      : getSourceFile(name, version, ...rest);
  const fileExists = host.fileExists.bind(host);
  host.fileExists = (name) => name === file || fileExists(name);
  const program = ts.createProgram([file], options, host);
  const source = program.getSourceFile(file);
  assert.ok(source !== undefined);
  return [
    ...program.getSyntacticDiagnostics(source),
    ...program.getSemanticDiagnostics(source),
  ].map((d) => ({
    code: d.code,
    line: (text.split('\n')[source.getLineAndCharacterOfPosition(d.start ?? 0).line] ?? '').trim(),
  }));
}

describe('decorators typed by their targets (nvl-1015)', () => {
  test('[common-t2135] tsc refuses the standard decorators on a wrong target and takes them on their own', () => {
    const found = diagnosticsOf(`
import { Dto, Field, Infer, Inject, Injectable, Input, OnBootstrap, Strict } from '@leyyo/core';

@Injectable()
export class Clock {}

@Dto()
@Strict()
export class OrderDto {
  @Field('string') id = '';
}

export class Orders {
  @Inject(Clock) accessor clock!: Clock;
  @Input(OrderDto) save(order: OrderDto): OrderDto { return order; }
  @OnBootstrap() open(): void {}
}

@OnBootstrap() export class OnClass {}
@Field('string') export class FieldOnClass {}
export class Wrong {
  @Injectable() run(): void {}
  @Infer() name = '';
  @Inject(Clock) plain: Clock | undefined;
}
`);
    testMatch.same(found, [
      { code: 1238, line: '@OnBootstrap() export class OnClass {}' },
      { code: 1238, line: "@Field('string') export class FieldOnClass {}" },
      { code: 1241, line: '@Injectable() run(): void {}' },
      { code: 1240, line: "@Infer() name = '';" },
      { code: 1240, line: '@Inject(Clock) plain: Clock | undefined;' },
      // An accessor decorator on a plain field is refused by its kind too.
      { code: 1270, line: '@Inject(Clock) plain: Clock | undefined;' },
    ]);
  });

  test('[common-t2136] a definition of the application is typed by its targets; one given as a wide list takes every target', () => {
    const found = diagnosticsOf(`
import { registry, type DecoratorTarget } from '@leyyo/core';

const auditedDef = registry.define({ fqn: 'test.targets.Audited', targets: ['method'] });
const taggedDef = registry.define<{ tag: string }, 'class' | 'field'>({
  fqn: 'test.targets.Tagged',
  targets: ['class', 'field'],
});
const anywhere: readonly DecoratorTarget[] = ['method'];
const looseDef = registry.define({ fqn: 'test.targets.Loose', targets: anywhere });
const methodsOnly = registry
  .define({ fqn: 'test.targets.Both', targets: ['class', 'method'] })
  .alias({ fqn: 'test.targets.MethodsOnly', targets: ['method'] });

@taggedDef.decorate({ tag: 'a' })
@looseDef.decorate()
export class Orders {
  @auditedDef.decorate() save(): void {}
  @methodsOnly.decorate() close(): void {}
  @taggedDef.decorate({ tag: 'b' }) note = '';
}

@auditedDef.decorate() export class AuditedClass {}
@methodsOnly.decorate() export class AliasOnClass {}
export class Wrong {
  @taggedDef.decorate({ tag: 'c' }) run(): void {}
}
`);
    testMatch.same(found, [
      { code: 1238, line: '@auditedDef.decorate() export class AuditedClass {}' },
      { code: 1238, line: '@methodsOnly.decorate() export class AliasOnClass {}' },
      { code: 1241, line: "@taggedDef.decorate({ tag: 'c' }) run(): void {}" },
    ]);
  });

  test('[common-t2137] a validator is a field decorator unless its spec lists the class; a pipe is one always', () => {
    const found = diagnosticsOf(`
import { definePipe, defineValidator, Field } from '@leyyo/core';

const NotBlank = defineValidator({ fqn: 'test.targets.NotBlank', message: 'Blank', check: () => undefined });
const HasAny = defineValidator<readonly string[], 'field' | 'class'>({
  fqn: 'test.targets.HasAny',
  targets: ['field', 'class'],
  message: 'Needs one of {{keys}}',
  check: () => undefined,
});
const Upper = definePipe({
  fqn: 'test.targets.Upper',
  mode: 'beforeValidate',
  transform: (value) => value,
});

@HasAny(['email', 'phone'])
export class Contact {
  @Field('string') @NotBlank() @Upper() email = '';
  @Field('string[]') @NotBlank.items() phones: string[] = [];
}

@NotBlank() export class BlankClass {}
@Upper() export class UpperClass {}
`);
    testMatch.same(found, [
      { code: 1238, line: '@NotBlank() export class BlankClass {}' },
      { code: 1238, line: '@Upper() export class UpperClass {}' },
    ]);
  });

  test('[common-t2253] onDecorate and replace get the context of the targets of their spec: a method decorator reads `static` without a check of `kind`, and a check of another kind does not compile', () => {
    const found = diagnosticsOf(`
import { registry } from '@leyyo/core';

export const Timed = registry.define({
  fqn: 'test.targets.Timed',
  targets: ['method'],
  onDecorate(_options, context) {
    if (context.static || context.private) {
      return;
    }
    context.addInitializer(() => undefined);
  },
  replace: (_options, value, context) => (String(context.name).length > 0 ? value : undefined),
});

export const Either = registry.define({
  fqn: 'test.targets.Either',
  targets: ['field', 'accessor'],
  onDecorate(_options, context) {
    const isField = context.kind === 'field';
    if (context.kind === 'class') {
      return;
    }
    void isField;
  },
});
`);
    testMatch.same(found, [{ code: 2367, line: "if (context.kind === 'class') {" }]);
  });

  test('[common-t2261] a host of defineHost is a class decorator and an endpoint of defineEndpoint a method one, aliases too: on the wrong target they do not compile (nvl-1039)', () => {
    const found = diagnosticsOf(`
import { defineEndpoint, defineHost } from '@leyyo/core';

const hostDef = defineHost<{ path: string } | undefined>({ fqn: 'test.targets.Desk', context: 'test' });
const routeDef = defineEndpoint<{ path: string }>({ fqn: 'test.targets.Route', context: 'test' });
const postDef = routeDef.alias({ fqn: 'test.targets.Post' });

@hostDef.decorate(undefined)
export class Desk {
  @routeDef.decorate({ path: '/a' }) a(): void {}
  @postDef.decorate({ path: '/b' }) b(): void {}
}

@postDef.decorate({ path: '/c' }) export class PostOnClass {}
export class HostOnMethod {
  @hostDef.decorate(undefined) run(): void {}
}
`);
    testMatch.same(found, [
      { code: 1238, line: "@postDef.decorate({ path: '/c' }) export class PostOnClass {}" },
      { code: 1241, line: '@hostDef.decorate(undefined) run(): void {}' },
    ]);
  });
});
