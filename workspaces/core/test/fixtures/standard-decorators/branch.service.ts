// Site card standard-decorators: the service that order.service.ts needs.
import { Injectable } from '@leyyo/core';

@Injectable()
export class BranchService {
  readonly name = 'branches';
}
