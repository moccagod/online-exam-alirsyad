const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const backend = process.env.CBT_BACKEND_DIR || '/var/lib/online-exam-cbt-db/staging-backend';
const port = process.env.CBT_BACKEND_PORT || '3010';
const { Client } = require(path.join(backend, 'node_modules/pg'));
const jwt = require(path.join(backend, 'node_modules/jsonwebtoken'));
const dotenv = require(path.join(backend, 'node_modules/dotenv'));
const appEnv = dotenv.parse(fs.readFileSync(path.join(backend, '.env')));
const pgEnv = dotenv.parse(fs.readFileSync('/root/.config/online-exam-cbt-db/postgres.env'));
const db = new Client({ host: '127.0.0.1', port: 5434, user: 'postgres', password: pgEnv.POSTGRES_PASSWORD, database: 'cbt_exam' });

async function check(url, token, expected = 200) {
  const response = await fetch(`http://127.0.0.1:${port}${url}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const body = await response.text();
  if (response.status !== expected) throw new Error(`${url}: HTTP ${response.status}: ${body.slice(0, 250)}`);
  console.log(`${url}: HTTP ${response.status}`);
}

(async () => {
  await db.connect();
  try {
    for (const role of ['ADMIN', 'GURU', 'SISWA']) {
      const { rows } = await db.query("select id, userid, name, role, password, is_active from public.users where role=$1 and is_active=true and deleted_at is null limit 1", [role]);
      if (!rows.length) throw new Error(`No active ${role} account for smoke test`);
      const user = rows[0];
      const version = crypto.createHmac('sha256', appEnv.JWT_SECRET).update(user.password).digest('hex');
      const token = jwt.sign({ sub: user.id, userid: user.userid, name: user.name, role, is_active: true, password_version: version }, appEnv.JWT_SECRET, { expiresIn: '5m' });
      if (role === 'ADMIN') {
        await check('/api/users?page=1&limit=2', token);
        await check('/api/exams?page=1&limit=2', token);
        await check('/api/reports/dashboard-charts', token);
      } else if (role === 'GURU') {
        await check('/api/exams?page=1&limit=2', token);
      } else {
        await check('/api/exams/today?page=1&limit=2', token);
      }
    }
    await check('/api/users?page=1&limit=2', null, 401);
  } finally {
    await db.end();
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
