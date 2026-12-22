import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

function isPrismaDecimal(value: unknown): value is { toNumber: () => number } {
  if (!value || typeof value !== 'object') return false;
  if (Prisma.Decimal.isDecimal(value)) return true;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.toNumber === 'function' &&
    typeof obj.s === 'number' &&
    typeof obj.e === 'number' &&
    Array.isArray(obj.d)
  );
}

function normalizeResponseValue(
  value: unknown,
  seen = new WeakSet<object>(),
): unknown {
  if (typeof value === 'bigint') {
    const asNumber = Number(value);
    return Number.isSafeInteger(asNumber) ? asNumber : value.toString();
  }
  if (
    value === null ||
    value === undefined ||
    value instanceof Date ||
    value instanceof StreamableFile ||
    Buffer.isBuffer(value)
  ) {
    return value;
  }
  if (isPrismaDecimal(value)) {
    return value.toNumber();
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) return undefined;
    seen.add(value);
    try {
      return value.map((item) => normalizeResponseValue(item, seen));
    } finally {
      seen.delete(value);
    }
  }
  if (typeof value === 'object') {
    if (seen.has(value as object)) {
      return undefined;
    }
    seen.add(value as object);
    try {
      const result: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        result[key] = normalizeResponseValue(entry, seen);
      }
      return result;
    } finally {
      seen.delete(value as object);
    }
  }
  return value;
}

@Injectable()
export class BigIntSerializerInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => normalizeResponseValue(data)));
  }
}
