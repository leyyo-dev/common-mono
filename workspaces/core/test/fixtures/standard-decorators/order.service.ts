// Site card standard-decorators: a service taking another one with inject().
import { inject, Injectable } from '@leyyo/core';
// leyyo-sample-start: common#10
import { BranchService } from './branch.service.ts';
@Injectable()
export class OrderService {
  readonly branches = inject(BranchService);
}
// leyyo-sample-end
