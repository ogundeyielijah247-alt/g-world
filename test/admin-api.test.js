import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/src/index.js';

const future = () => new Date(Date.now() + 60_000).toISOString();

function fakeDB({ admin = true } = {}) {
  const content = [];
  const payments = [];
  const writes = [];
  let nextContentId = 1;
  let nextPaymentId = 1;

  return {
    content,
    payments,
    writes,
    prepare(sql) {
      const statement = {
        args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          if (sql.includes('FROM sessions')) {
            return {
              session_id: 1,
              member_id: 21,
              is_admin: Number(admin),
              expires_at: future(),
              gworld_id: 'GW-TEST',
              full_name: 'Test Learner',
              phone: '08050000000',
              email: 'admin@example.test',
              status: 'ACTIVE',
              created_at: future(),
            };
          }
          if (sql.includes('FROM payments')) {
            const [memberId, key] = this.args;
            return payments.find(item => item.member_id === memberId && item.request_key === key) || null;
          }
          return null;
        },
        async all() {
          if (sql.includes('FROM settings')) {
            return { results: [{ key: 'payment_amount', value: '3000' }, { key: 'payment_provider', value: 'OPay' }] };
          }
          if (sql.includes('FROM managed_content')) {
            const types = this.args.filter(value => typeof value === 'string');
            const isPublic = sql.includes("status = 'PUBLISHED'");
            return {
              results: content.filter(item =>
                (!types.length || types.includes(item.content_type))
                && (!isPublic || item.status === 'PUBLISHED')
              ),
            };
          }
          return { results: [] };
        },
        async run() {
          writes.push({ sql, args: this.args });
          if (sql.includes('INSERT INTO managed_content')) {
            const [content_type, slug, title, summary, body, status] = this.args;
            const row = { id: nextContentId++, content_type, slug, title, summary, body, status };
            content.push(row);
            return { meta: { last_row_id: row.id, changes: 1 } };
          }
          if (sql.includes('UPDATE managed_content')) {
            const [slug, title, summary, body, status, , id, content_type] = this.args;
            const item = content.find(row => row.id === id && row.content_type === content_type);
            if (!item) return { meta: { changes: 0 } };
            Object.assign(item, { slug, title, summary, body, status });
            return { meta: { changes: 1 } };
          }
          if (sql.includes('INSERT INTO payments')) {
            const [member_id, amount, provider, course_title, request_key] = this.args;
            const row = { id: nextPaymentId++, member_id, amount, provider, course_title, request_key, status: 'PENDING' };
            payments.push(row);
            return { meta: { last_row_id: row.id, changes: 1 } };
          }
          return { meta: { last_row_id: 1, changes: 1 } };
        },
      };
      return statement;
    },
  };
}

const authorized = (path, init = {}) => new Request(`https://example.test${path}`, {
  ...init,
  headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json', ...(init.headers || {}) },
});

test('admin APIs require an administrator session', async () => {
  const unauthorized = await worker.fetch(
    new Request('https://example.test/api/admin/content'),
    { DB: fakeDB() }
  );
  assert.equal(unauthorized.status, 401);

  const memberOnly = await worker.fetch(
    authorized('/api/admin/content'),
    { DB: fakeDB({ admin: false }) }
  );
  assert.equal(memberOnly.status, 403);
});

test('admin information can be drafted, published, and read on the public API', async () => {
  const DB = fakeDB();
  const created = await worker.fetch(authorized('/api/admin/content', {
    method: 'POST',
    body: JSON.stringify({
      contentType: 'information',
      title: 'Financial aid update',
      slug: 'financial-aid',
      summary: 'A reviewed update.',
      body: 'Check eligibility with the provider.',
      status: 'PENDING',
    }),
  }), { DB });
  assert.equal(created.status, 201);
  const { id } = await created.json();

  const hidden = await worker.fetch(new Request('https://example.test/api/content?type=information'), { DB });
  assert.deepEqual((await hidden.json()).items, []);

  const published = await worker.fetch(authorized('/api/admin/content', {
    method: 'POST',
    body: JSON.stringify({
      id,
      contentType: 'information',
      title: 'Financial aid update',
      slug: 'financial-aid',
      summary: 'A reviewed update.',
      body: 'Check eligibility with the provider.',
      status: 'PUBLISHED',
    }),
  }), { DB });
  assert.equal(published.status, 200);

  const visible = await worker.fetch(new Request('https://example.test/api/content?type=information'), { DB });
  assert.equal(visible.status, 200);
  assert.equal((await visible.json()).items[0].title, 'Financial aid update');
});

test('retries with the same payment idempotency key do not create another pending payment', async () => {
  const DB = fakeDB();
  const submit = () => worker.fetch(authorized('/api/payment/submit', {
    method: 'POST',
    body: JSON.stringify({ course: 'Accounting', idempotencyKey: 'retry-key-00000001' }),
  }), { DB });

  const first = await submit();
  const retry = await submit();
  assert.equal(first.status, 201);
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).reused, true);
  assert.equal(DB.payments.length, 1);
});
