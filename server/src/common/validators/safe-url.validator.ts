import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

export function isSafeHttpUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2000 || /[\s\u0000-\u001F\u007F]/.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isSafeRelativeAppHref(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 300) return false;
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) return false;
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
  return /^\/[a-zA-Z0-9/_=?&.%-]*$/.test(trimmed);
}

export function isSafePhotoUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return isSafeHttpUrl(value) || isSafeRelativeAppHref(value);
}

export function IsSafeHttpUrl(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isSafeHttpUrl',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid http:// or https:// URL.`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          return isSafeHttpUrl(value);
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} must be a valid http:// or https:// URL without embedded credentials.`;
        },
      },
    });
  };
}

export function IsSafeRelativeHref(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isSafeRelativeHref',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a safe internal application path starting with "/".`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          return isSafeRelativeAppHref(value);
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} must be a safe internal application path starting with "/".`;
        },
      },
    });
  };
}

export function IsSafePhotoUrl(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isSafePhotoUrl',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid http(s) URL or safe internal asset path.`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          return isSafePhotoUrl(value);
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} must be a valid http(s) URL or safe internal asset path.`;
        },
      },
    });
  };
}
