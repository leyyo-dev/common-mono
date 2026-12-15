import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { testMatch, testTool } from '@leyyo/core/testing';
import {
  BaseError,
  classNode,
  DeveloperError,
  contractNames,
  Field,
  generic,
  IntersectionType,
  logger,
  OmitType,
  parseInput,
  PartialType,
  PickType,
  RequiredType,
  setFqn,
  testResets,
  toNode,
  tryCast,
  TypeMismatchError,
  ValidationError,
  type RefNode,
} from '@leyyo/core';

afterEach(async () => {
  await testResets.$testRun();
});

/** The `leyyo.core.fqn.missing` warnings logged while `run` runs. */
function missingWarnings(run: () => void): readonly Readonly<Record<string, unknown>>[] {
  const lines = logger.$testCapture();
  run();
  return lines
    .filter((l) => l.error?.code === 'leyyo.core.fqn.missing')
    .map((l) => l.error?.params ?? {});
}

const refOf = (cls: abstract new (...args: never[]) => unknown): RefNode => classNode(cls);

describe('names of classes in contracts', () => {
  test('[common-t1393] a class with an FQN is named by it, without a warning', () => {
    class OrderDto {
      @Field('string')
      id!: string;
    }
    setFqn(OrderDto, 'velo.orders.OrderDto');
    const warnings = missingWarnings(() => {
      assert.equal(contractNames.nameOf(OrderDto), 'velo.orders.OrderDto');
      assert.equal(contractNames.nameOfNode(refOf(OrderDto)), 'velo.orders.OrderDto');
    });
    assert.equal(warnings.length, 0);
  });

  test('[common-t1394] a class without an FQN is named by its class name, never a counter, and warned about once', () => {
    class LineDto {
      @Field('string')
      sku!: string;
    }
    const warnings = missingWarnings(() => {
      assert.equal(contractNames.nameOf(LineDto), 'LineDto');
      assert.equal(contractNames.nameOfNode(refOf(LineDto)), 'LineDto');
      assert.equal(contractNames.nameOf(LineDto), 'LineDto');
    });
    assert.equal(warnings.length, 1);
    testMatch.like(warnings[0], {
      class: 'LineDto',
      hint: testMatch.text(/FQN/),
      fix: testMatch.text(/@Fqn\(FQN\)\nclass LineDto/),
    });
  });

  test('[common-t1395] a class named without an FQN cannot get one later (read-before-set)', () => {
    class LateDto {
      @Field('string')
      id!: string;
    }
    contractNames.nameOf(LateDto);
    assert.equal(
      testTool.codeOf(() => {
        setFqn(LateDto, 'velo.orders.LateDto');
      }),
      'leyyo.core.fqn.read-before-set',
    );
  });

  test('[common-t1396] a mapped type is named in the namespace of its base, the same for every call', () => {
    class OrderDto {
      @Field('string')
      id!: string;
      @Field('string')
      note!: string;
    }
    setFqn(OrderDto, 'velo.t1396.OrderDto');
    const first = PartialType(OrderDto);
    const second = PartialType(OrderDto);
    assert.equal(contractNames.nameOf(first), 'velo.t1396.PartialOrderDto');
    assert.equal(contractNames.nameOf(RequiredType(OrderDto)), 'velo.t1396.RequiredOrderDto');
    assert.equal(contractNames.nameOf(PickType(OrderDto, ['id'])), 'velo.t1396.PickOrderDto');
    assert.equal(contractNames.nameOf(OmitType(OrderDto, ['id'])), 'velo.t1396.OmitOrderDto');
    // Two calls of one mapping are one type in a contract.
    assert.equal(contractNames.keyOf(refOf(first)), contractNames.keyOf(refOf(second)));
    // Two picks of other fields are two.
    assert.notEqual(
      contractNames.keyOf(refOf(PickType(OrderDto, ['id']))),
      contractNames.keyOf(refOf(PickType(OrderDto, ['note']))),
    );
  });

  test('[common-t1397] an intersection takes the namespace of its first class and both names', () => {
    class OrderDto {
      @Field('string')
      id!: string;
    }
    setFqn(OrderDto, 'velo.t1397.OrderDto');
    class AuditDto {
      @Field('string')
      by!: string;
    }
    setFqn(AuditDto, 'velo.audit.AuditDto');
    const both = IntersectionType(OrderDto, AuditDto);
    assert.equal(contractNames.nameOf(both), 'velo.t1397.OrderDtoAndAuditDto');
    assert.equal(
      contractNames.labelOf(refOf(both)),
      'velo.t1397.OrderDtoAndAuditDto (IntersectionType(velo.t1397.OrderDto, velo.audit.AuditDto))',
    );
  });

  test('[common-t1398] a mapped type of a class without an FQN warns about that class', () => {
    class DraftDto {
      @Field('string')
      id!: string;
    }
    const warnings = missingWarnings(() => {
      assert.equal(contractNames.nameOf(PartialType(DraftDto)), 'PartialDraftDto');
    });
    testMatch.like(warnings, [{ class: 'DraftDto' }]);
  });

  test('[common-t1399] a derived name is read at every naming; an FQN of the class wins', () => {
    class Order {
      @Field('string')
      id!: string;
    }
    setFqn(Order, 'velo.orders.Order');
    class View {
      @Field('string')
      id!: string;
    }
    contractNames.derive(View, {
      name: (c) => `${c.nameOf(Order)}View`,
      origin: (c) => `the view of ${c.nameOf(Order)}`,
    });
    const warnings = missingWarnings(() => {
      assert.equal(contractNames.nameOfNode(refOf(View)), 'velo.orders.OrderView');
    });
    assert.equal(warnings.length, 0);
    assert.equal(
      contractNames.labelOf(refOf(View)),
      'velo.orders.OrderView (the view of velo.orders.Order)',
    );
    class Named {
      @Field('string')
      id!: string;
    }
    setFqn(Named, 'velo.orders.Named');
    contractNames.derive(Named, { name: () => 'velo.orders.Other', origin: () => 'a test' });
    assert.equal(contractNames.nameOf(Named), 'velo.orders.Named');
  });
});

describe('one name, one type per contract', () => {
  test('[common-t1400] the same type seen twice keeps its name', () => {
    class ItemDto {
      @Field('string')
      id!: string;
    }
    setFqn(ItemDto, 'velo.orders.ItemDto');
    const scope = contractNames.scope('OpenAPI');
    const node = refOf(ItemDto);
    const owner = { key: contractNames.keyOf(node), label: contractNames.labelOf(node) };
    assert.equal(scope.claim('velo.orders.ItemDto', owner), 'velo.orders.ItemDto');
    assert.equal(scope.claim('velo.orders.ItemDto', { ...owner }), 'velo.orders.ItemDto');
    assert.equal(scope.isTaken('velo.orders.ItemDto'), true);
  });

  test('[common-t1401] two classes of one name from two packages are a developer error naming both', () => {
    const fromSales = (() => {
      class CustomerDto {
        @Field('string')
        id!: string;
      }
      return CustomerDto;
    })();
    const fromBilling = (() => {
      class CustomerDto {
        @Field('string')
        id!: string;
      }
      return CustomerDto;
    })();
    const scope = contractNames.scope('OpenAPI');
    const claim = (cls: typeof fromSales, from: string): string => {
      const node = refOf(cls);
      return scope.claim(contractNames.nameOfNode(node), {
        key: contractNames.keyOf(node),
        label: contractNames.labelOf(node),
        from,
      });
    };
    assert.equal(claim(fromSales, 'SaleDto.customer'), 'CustomerDto');
    const error = testTool.errorOf(() => claim(fromBilling, 'InvoiceDto.customer'));
    testMatch.like(error, {
      code: 'leyyo.core.contract.name-clash',
      params: {
        contract: 'OpenAPI',
        name: 'CustomerDto',
        first: 'CustomerDto (a class without an FQN) (at SaleDto.customer)',
        second: 'CustomerDto (a class without an FQN) (at InvoiceDto.customer)',
        fix: testMatch.text(/@Fqn\(FQN\)/),
      },
    });
  });

  test('[common-t1402] generic instances differ by their arguments; one of a class without an FQN is named by it', () => {
    class PageDto {
      @Field('string')
      id!: string;
    }
    setFqn(PageDto, 'velo.common.PageDto');
    class OrderDto {
      @Field('string')
      id!: string;
    }
    setFqn(OrderDto, 'velo.t1402.OrderDto');
    class LineDto {
      @Field('string')
      id!: string;
    }
    const orders = generic(PageDto, OrderDto);
    const lines = generic(PageDto, LineDto);
    assert.notEqual(contractNames.keyOf(orders), contractNames.keyOf(lines));
    assert.equal(contractNames.keyOf(orders), contractNames.keyOf(generic(PageDto, OrderDto)));
    assert.equal(contractNames.labelOf(orders), 'velo.common.PageDto<velo.t1402.OrderDto>');
    assert.equal(
      contractNames.labelOf(lines),
      'velo.common.PageDto<LineDto (a class without an FQN)>',
    );
    assert.equal(contractNames.keyOf(toNode('string[]')), 'string[]');
  });
});

describe('errors on the wire', () => {
  test('[common-t1403] an error class without an FQN sent over the wire is warned about once', () => {
    class PaymentDeclinedError extends BaseError {}
    const warnings = missingWarnings(() => {
      new PaymentDeclinedError('declined').toPublicJSON();
      new PaymentDeclinedError('declined again').toPublicJSON();
    });
    testMatch.like(warnings, [{ class: 'PaymentDeclinedError' }]);
  });

  test('[common-t1404] an error class with an FQN, or a revived error of another name, is not', () => {
    class StockError extends BaseError {}
    setFqn(StockError, 'velo.orders.StockError');
    const revived = new BaseError('remote');
    Object.defineProperty(revived, 'name', { value: 'velo.remote.SomeError' });
    const warnings = missingWarnings(() => {
      assert.equal(new StockError('out').toPublicJSON().name, 'velo.orders.StockError');
      revived.toPublicJSON();
    });
    assert.equal(warnings.length, 0);
  });
});

describe('names of types in messages', () => {
  /** The validation error `run` throws. */
  function refusal(run: () => unknown): ValidationError {
    try {
      run();
    } catch (e) {
      assert.ok(e instanceof ValidationError);
      return e;
    }
    assert.fail('nothing was refused');
  }

  /** Whether a text shows the type registry's key of a class (`OrderDto$3`). */
  const hasCounter = (text: string): boolean => /[A-Za-z]\$\d/.test(text);

  test('[common-t1425] a DTO without an FQN refused at $ is named by its class name, never a counter', () => {
    class CustomerPatchDto {
      @Field('string')
      name!: string;
    }
    const warnings = missingWarnings(() => {
      const error = refusal(() => parseInput(null, CustomerPatchDto));
      assert.equal(error.params['type'], 'CustomerPatchDto');
      const item = error.items[0];
      assert.ok(item instanceof TypeMismatchError);
      assert.equal(item.message, 'Expected CustomerPatchDto at $, got null');
      assert.equal(item.params['expected'], 'CustomerPatchDto');
      assert.equal(hasCounter(JSON.stringify(error.toPublicJSON())), false);
      const checked = tryCast(null, CustomerPatchDto);
      assert.equal(checked.ok, false);
      assert.equal(checked.error.params['type'], 'CustomerPatchDto');
    });
    testMatch.like(warnings, [{ class: 'CustomerPatchDto' }]);
  });

  test('[common-t1426] a DTO without an FQN refused at a field is named by its class name', () => {
    class AddressDto {
      @Field('string')
      city!: string;
    }
    class CustomerDto {
      @Field(AddressDto)
      address!: AddressDto;
    }
    const error = refusal(() => parseInput({ address: 'Istanbul' }, CustomerDto));
    assert.equal(error.params['type'], 'CustomerDto');
    const item = error.items[0];
    assert.ok(item instanceof TypeMismatchError);
    assert.equal(item.message, 'Expected AddressDto at $.address, got string');
    assert.equal(item.params['expected'], 'AddressDto');
  });

  test("[common-t1938] a value of an optional field is refused with the field's own type, not `| undefined`", () => {
    class StationPatchDto {
      @Field('leyyo.core.Integer')
      bikes?: number;
      @Field('number | string | undefined')
      code?: number | string;
    }
    const error = refusal(() => parseInput({ bikes: 'many', code: {} }, StationPatchDto));
    testMatch.same(
      error.items.map((i) => i.message),
      [
        'Expected leyyo.core.Integer at $.bikes, got string',
        'Expected number | string at $.code, got object',
      ],
    );
  });

  test('[common-t1427] a DTO with an FQN is named by its FQN', () => {
    class InvoicePatchDto {
      @Field('string')
      number!: string;
    }
    setFqn(InvoicePatchDto, 'velo.billing.InvoicePatchDto');
    const error = refusal(() => parseInput(null, InvoicePatchDto));
    assert.equal(error.params['type'], 'velo.billing.InvoicePatchDto');
    const item = error.items[0];
    assert.ok(item instanceof TypeMismatchError);
    assert.equal(item.message, 'Expected velo.billing.InvoicePatchDto at $, got null');
  });

  test('[common-t1428] a developer error names a class without an FQN without a counter', () => {
    class NoteDto {
      @Field('string')
      text!: string;
    }
    let thrown: unknown;
    try {
      parseInput({ text: 'x' }, generic(NoteDto, 'string'));
    } catch (e) {
      thrown = e;
    }
    assert.ok(thrown instanceof DeveloperError);
    assert.equal(thrown.code, 'leyyo.core.type.arity');
    assert.equal(
      thrown.message,
      'NoteDto (a class without an FQN) takes 0 type argument(s), got 1',
    );
    assert.equal(hasCounter(JSON.stringify(thrown.params)), false);
  });
});
