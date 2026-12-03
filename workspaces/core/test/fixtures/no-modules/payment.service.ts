// Site card no-modules: imported by order.service.ts, which it imports back.
import { Inject, Injectable, lazyRef } from '@leyyo/core';
import { OrderService } from './order.service.ts';

@Injectable()
export class PaymentService {
  @Inject(lazyRef(() => OrderService))
  accessor orders!: OrderService;
}
