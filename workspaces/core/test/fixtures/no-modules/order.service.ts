// Site card no-modules: two services that import each other, with no module around them.
import { Inject, Injectable } from '@leyyo/core';
import { PaymentService } from './payment.service.ts';

// leyyo-sample-start: common#2
@Injectable()
export class OrderService {
  @Inject(PaymentService)
  accessor payments!: PaymentService;
}
// leyyo-sample-end
