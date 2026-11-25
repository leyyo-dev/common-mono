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
});
