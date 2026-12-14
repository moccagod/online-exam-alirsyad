const { createHmac } = require('node:crypto');
const secret = process.env.POSTGREST_JWT_SECRET;
if (!secret || Buffer.byteLength(secret) < 32) throw new Error('JWT secret too short');
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ role: 'service_role', iat: now, exp: now + 365 * 24 * 60 * 60 })}`;
process.stdout.write(`${body}.${createHmac('sha256', secret).update(body).digest('base64url')}\n`);
