import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testTool } from '@leyyo/core/testing';
import {
  BaseError,
  config,
  developerTodos,
  DeveloperError,
  developerWarnings,
  logger,
  testResets,
  typeRecords,
} from '@leyyo/core';

let dir = '';
let cwd = '';

beforeEach(() => {
  cwd = process.cwd();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leyyo-todos-'));
  process.chdir(dir);
});

afterEach(async () => {
  process.chdir(cwd);
  fs.rmSync(dir, { recursive: true, force: true });
  await testResets.$testRun();
});

const local = (isLocal: boolean): void => {
  config.load({ sources: [testTool.source({ IS_LOCAL: String(isLocal) }, 'env')] });
};

describe('developer to-dos', () => {
  test('[common-t393] on a developer machine a problem is written in full and the caller goes on', () => {
    local(true);
    const cause = new BaseError('the file is gone');
    const error = new DeveloperError('test.todo.missing', 'a record is missing', {
      type: 'velo.Order',
      $sensitive: { token: 's3cret' },
      $causes: [cause],
    });
    assert.equal(developerTodos.report(error), true);
    const text = fs.readFileSync(developerTodos.path, 'utf8');
    assert.match(text, /^## \d{4}-.* leyyo\.core\.DeveloperError: a record is missing/);
    assert.match(text, /"type": "velo.Order"/);
    assert.match(text, /"token": "s3cret"/);
    assert.match(text, /```text\nDeveloperError/);
    developerTodos.report(new BaseError('a second one'));
    assert.equal(fs.readFileSync(developerTodos.path, 'utf8').split('\n## ').length, 2);
  });

  test('[common-t394] on a server nothing is written; the caller throws', () => {
    local(false);
    assert.equal(developerTodos.report(new BaseError('x')), false);
    assert.equal(fs.existsSync(developerTodos.path), false);
  });

  test('[common-t395] clear deletes the file and is fine without one; values JSON cannot write are text', () => {
    local(true);
    developerTodos.clear();
    developerTodos.report(new BaseError('big', { amount: 10n }));
    assert.match(fs.readFileSync(developerTodos.path, 'utf8'), /"amount": "10"/);
    developerTodos.clear();
    assert.equal(fs.existsSync(developerTodos.path), false);
  });

  test('[common-t396] a missing type record goes to the file once per run; the call fails all the same', () => {
    local(true);
    for (let index = 0; index < 2; index++) {
      assert.equal(
        testTool.codeOf(() => typeRecords.get('velo.todo.Missing', 'Missing')),
        'leyyo.core.types.no-record',
      );
    }
    const text = fs.readFileSync(developerTodos.path, 'utf8');
    assert.match(text, /DeveloperError: Missing has no type record/);
    assert.equal(text.split('\n## ').length, 1);
    assert.match(text, /"type": "velo.todo.Missing"/);
  });

  test('[common-t1316] the entry of a leyyo key links its page on the site', () => {
    local(true);
    developerTodos.report(new DeveloperError('leyyo.core.asl.no-context', 'x needs a context'));
    developerTodos.report(new DeveloperError('test.todo.own', 'an own key'));
    const [first = '', second = ''] = fs.readFileSync(developerTodos.path, 'utf8').split('\n## ');
    assert.match(first, /\n\nSee https:\/\/leyyo\.dev\/e-leyyo\.core\.asl\.no-context\/\n/);
    assert.ok(!second.includes('See '));
  });

  test('[common-t1825] a developer error on a log line, also as a cause, is written once with its key, where, hint and fix', () => {
    local(true);
    const log = logger.named('test.todos');
    const make = (): DeveloperError =>
      new DeveloperError('test.todo.no-provider', 'Orders has no provider', {
        where: 'src/orders.ts:3',
        hint: 'nothing provides it',
        fix: 'container.provide(Orders, { useValue: orders })',
      });
    log.error('handler failed', make());
    // A second call fails the same way: one entry.
    log.error('handler failed', make());
    log.error('handler failed', new BaseError('wrapped', { $causes: [make()] }));
    log.warn('a plain one', new BaseError('not for the developer'));
    const text = fs.readFileSync(developerTodos.path, 'utf8');
    assert.equal(text.split('\n## ').length, 1);
    assert.match(text, /DeveloperError: Orders has no provider/);
    assert.match(text, /\n- Key: `test\.todo\.no-provider`\n- Where: src\/orders\.ts:3\n/);
    assert.match(text, /\n- Hint: nothing provides it\n- Fix:\n\n```text\ncontainer\.provide/);
    assert.ok(!text.includes('not for the developer'));
  });

  test('[common-t1826] a developer warning is written with its key, hint and fix and no stack; a repeat is not', () => {
    local(true);
    for (let index = 0; index < 2; index++) {
      developerWarnings.warn('test.todo.warned', 'a setting is discouraged', {
        where: 'src/main.ts:9',
        hint: 'it works but costs',
        fix: 'remove it',
      });
    }
    const text = fs.readFileSync(developerTodos.path, 'utf8');
    assert.equal(text.split('\n## ').length, 1);
    assert.match(text, /DeveloperWarning: a setting is discouraged/);
    assert.match(
      text,
      /- Key: `test\.todo\.warned`\n- Where: src\/main\.ts:9\n- Hint: it works but costs/,
    );
    assert.ok(!text.includes('```text\nDeveloperWarning'));
  });

  test('[common-t1827] a problem found before the config is loaded waits for the start of a developer machine', () => {
    developerTodos.write(new DeveloperError('test.todo.early', 'found while importing'));
    assert.equal(fs.existsSync(developerTodos.path), false);
    local(true);
    developerTodos.clear();
    assert.match(fs.readFileSync(developerTodos.path, 'utf8'), /found while importing/);
  });

  test('[common-t1828] on a server no developer error of a log line and no warning is written', () => {
    local(false);
    logger.named('test.todos').error('failed', new DeveloperError('test.todo.server', 'x'));
    developerWarnings.warn('test.todo.server', 'y');
    assert.equal(fs.existsSync(developerTodos.path), false);
  });
});
