import { describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { Field, Fqn, Input, InputFor } from '@leyyo/core';
import { testMatch } from '@leyyo/core/testing';
import {
  Body,
  contract,
  Header,
  HttpApi,
  httpMediaType,
  inputShapes,
  Patch,
  Path,
  Query,
  routesOf,
  sourcesOf,
} from '@leyyo/common-http';

const JSON_PATCH = 'application/json-patch+json';

class MergeDto {
  @Field('string')
  id!: string;
  @Field('string')
  name?: string;
}

@Fqn('inputforhttptest.OperationDto')
class OperationDto {
  @Field('string')
  op!: string;
  @Field('string')
  path!: string;
}

/** A JSON Patch with the id, the revision and the precondition beside the operations. */
class JsonPatchDto {
  @Path()
  @Field('string')
  id!: string;
  @Query()
  @Field('integer')
  revision?: number;
  @Header('If-Match')
  @Field('string')
  ifMatch?: string;
  @Body({ whole: true })
  @Field('inputforhttptest.OperationDto[]')
  operations!: OperationDto[];
}

@HttpApi('/records')
class RecordApi {
  @Patch('/:id')
  @Input(MergeDto)
  @InputFor(JSON_PATCH, JsonPatchDto)
  @InputFor('application/x-operations+json', 'inputforhttptest.OperationDto[]')
  patch(input: MergeDto | JsonPatchDto | OperationDto[]): Promise<void> {
    return contract(input);
  }
}

describe('input types by media type (common-1987)', () => {
  test('[common-t2001] a route lists its @InputFor types; each media type has the input shape of its own type', () => {
    const [route] = routesOf(RecordApi);
    assert.ok(route !== undefined);
    testMatch.same([...route.inputFor.keys()], [JSON_PATCH, 'application/x-operations+json']);
    assert.equal(route.inputFor.get(JSON_PATCH)?.inputClass, JsonPatchDto);
    // An array has no class: its input is the body as it is.
    const operations = route.inputFor.get('application/x-operations+json');
    assert.equal(operations?.inputClass, undefined);
    assert.equal(operations?.input.kind, 'array');
    const by = (mediaType?: string) => {
      const shape = inputShapes.of(route, 'body', mediaType);
      return {
        kind: shape.kind,
        name: shape.name,
        sources: shape.sources.map((s) => [s.field, s.source, s.key, s.isWhole === true]),
      };
    };
    testMatch.same(by(), {
      kind: 'fields',
      name: 'MergeDto',
      sources: [
        ['id', 'path', 'id', false],
        ['name', 'body', 'name', false],
      ],
    });
    // A media type without a type of its own takes the main type.
    testMatch.same(by('application/merge-patch+json'), by());
    testMatch.same(by(JSON_PATCH), {
      kind: 'fields',
      name: 'JsonPatchDto',
      sources: [
        ['id', 'path', 'id', false],
        ['revision', 'query', 'revision', false],
        ['ifMatch', 'header', 'if-match', false],
        ['operations', 'body', 'operations', true],
      ],
    });
    testMatch.same(by('application/x-operations+json'), {
      kind: 'value',
      name: undefined,
      sources: [],
    });
  });

  test('[common-t2002] a whole-body field refuses another field of the body, also one that goes there by the method', () => {
    class BothDto {
      @Body({ whole: true })
      @Field('string[]')
      tags!: string[];
      @Field('string')
      note?: string;
    }
    @HttpApi('/both')
    class BothApi {
      @Patch()
      @Input(BothDto)
      patch(input: BothDto): Promise<void> {
        return contract(input);
      }
    }
    const [route] = routesOf(BothApi);
    assert.ok(route !== undefined);
    assert.throws(
      () => sourcesOf(route, BothDto),
      testMatch.error({ code: 'leyyo.http.whole-body-conflict' }),
    );
  });

  test('[common-t2003] the media type of a Content-Type is its type and subtype in lower case, without parameters', () => {
    assert.equal(
      httpMediaType.baseOf('Application/JSON-Patch+JSON; charset=utf-8'),
      'application/json-patch+json',
    );
    assert.equal(httpMediaType.baseOf(' application/json '), 'application/json');
    assert.equal(httpMediaType.baseOf(''), undefined);
    assert.equal(httpMediaType.baseOf('; charset=utf-8'), undefined);
    assert.equal(httpMediaType.baseOf(undefined), undefined);
  });
});
