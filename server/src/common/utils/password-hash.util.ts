import * as argon2 from 'argon2';

export const ARGON2ID_HASH_OPTIONS: argon2.Options & { raw?: false } = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
};

export async function hashPasswordArgon2id(plainPassword: string): Promise<string> {
  return argon2.hash(plainPassword, ARGON2ID_HASH_OPTIONS);
}

export async function verifyPasswordArgon2id(
  passwordHash: string,
  plainPassword: string,
): Promise<boolean> {
  try {
    return await argon2.verify(passwordHash, plainPassword);
  } catch {
    return false;
  }
}
