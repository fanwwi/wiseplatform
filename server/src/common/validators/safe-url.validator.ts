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

function isPrivateOrLocalHostname(rawHostname: string): boolean {
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // IPv6 loopback, unspecified, ULA (fc00::/7), link-local (fe80::/10), IPv4-mapped (::ffff:...)
  if (host.includes(':')) {
    if (host === '::1' || host === '::' || host === '0:0:0:0:0:0:0:1') return true;
    if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe8') || host.startsWith('fe9') || host.startsWith('fea') || host.startsWith('feb')) {
      return true;
    }
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice('::ffff:'.length);
      if (isPrivateOrLocalHostname(mapped)) return true;
    }
    return false;
  }

  // IPv4 literal check (WHATWG URL already normalizes octal/decimal/hex IPv4 to dotted-quad)
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  // Reject single-label hostnames (e.g. "intranet", "redis") or trailing-dot hostnames
  if (!host.includes('.') || host.endsWith('.')) {
    return true;
  }

  return false;
}

export function isSafeHttpsUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.length > 2000 ||
    /[\s\u0000-\u001F\u007F\\]/.test(trimmed) ||
    !/^https:\/\//i.test(trimmed) ||
    /^https:\/\/[^/?#]*@/i.test(trimmed)
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      return false;
    }
    if (isPrivateOrLocalHostname(parsed.hostname)) {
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
  return isSafeHttpsUrl(value) || isSafeRelativeAppHref(value);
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

export function IsSafeHttpsUrl(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isSafeHttpsUrl',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid https:// URL without embedded credentials.`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          return isSafeHttpsUrl(value);
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} must be a valid https:// URL without embedded credentials.`;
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
        message: `${propertyName} must be a valid public https:// URL or safe internal asset path.`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          return isSafePhotoUrl(value);
        },
        defaultMessage(args: ValidationArguments) {
          return `${args.property} must be a valid public https:// URL or safe internal asset path.`;
        },
      },
    });
  };
}
