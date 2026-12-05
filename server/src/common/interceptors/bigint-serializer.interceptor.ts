import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

function normalizeResponseValue(value: unknown): unknown {
  if (typeof value === 'bigint') {
    const asNumber = Number(value);
    return Number.isSafeInteger(asNumber) ? asNumber : value.toString();
  }
  if (value instanceof Date || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(normalizeResponseValue);
  }
  if (typeof value === 'object') {
    // Handle Prisma Decimal objects cleanly
    if (
      'toNumber' in (value as Record<string, unknown>) &&
      typeof (value as { toNumber?: unknown }).toNumber === 'function' &&
      (value as { constructor?: { name?: string } }).constructor?.name === 'Decimal'
    ) {
      return (value as { toNumber: () => number }).toNumber();
    }

    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      result[key] = normalizeResponseValue(entry);
    }
    return result;
  }
  return value;
}

@Injectable()
export class BigIntSerializerInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => normalizeResponseValue(data)));
  }
}
