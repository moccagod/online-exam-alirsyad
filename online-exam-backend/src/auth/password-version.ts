import { createHmac, timingSafeEqual } from 'crypto';

export function passwordVersion(passwordHash: string): string {
  return createHmac('sha256', process.env.JWT_SECRET || 'default-secret')
    .update(passwordHash)
    .digest('hex');
}

export function matchesPasswordVersion(actual: unknown, passwordHash: string): boolean {
  if (typeof actual !== 'string' || !/^[a-f0-9]{64}$/.test(actual)) return false;
  return timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(passwordVersion(passwordHash), 'hex'));
}
