import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { normaliseLearningRecord } from '../worker/src/index.js';

const future = () => new Date(Date.now() + 60000).toISOString();

function fakeDB({ record = null, certificates = [], onWrite } = {}) {
  return {
    prepare(sql) {
      return {
        args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          if (sql.includes('FROM sessions')) {
            return { session_id: 1, member_id: 21, is_admin: 0, expires_at: future(), gworld_id: 'GW-TEST', full_name: 'Test Learner', phone: '08050000000', email: null, status: 'ACTIVE', created_at: future() };
          }
          if (sql.includes('FROM learner_records')) return record;
          if (sql.includes('FROM learner_certificates')) return certificates[0] || null;
          return null;
        },
        async all() { return { results: sql.includes('FROM learner_certificates') ? certificates : [] }; },
        async run() { onWrite?.(sql, this.args); return { meta: { last_row_id: 1 } }; }
      };
    }
  };
}

const authed = (path, init = {}) => new Request(`https://example.test${path}`, {
  ...init,
  headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json', ...(init.headers || {}) }
});

test('the learning record requires a signed-in member', async () => {
  const response = await worker.fetch(new Request('https://example.test/api/learning/state'), { DB: fakeDB() });
  assert.equal(response.status, 401);
});

test('the learning record is returned per member and defaults to an empty record', async () => {
  const response = await worker.fetch(authed('/api/learning/state'), { DB: fakeDB() });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.record, normaliseLearningRecord({}));
});

test('an unsaved or corrupt stored record never breaks the workspace', async () => {
  const response = await worker.fetch(authed('/api/learning/state'), { DB: fakeDB({ record: { payload: 'not json' } }) });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).record, normaliseLearningRecord({}));
});

test('progress is written against the authenticated member only', async () => {
  let written;
  const DB = fakeDB({ onWrite: (sql, args) => { if (sql.includes('learner_records')) written = args; } });
  const response = await worker.fetch(
    authed('/api/learning/state', { method: 'PUT', body: JSON.stringify({ record: { completed: ['data-0'], quizBest: 80, memberId: 999 } }) }),
    { DB }
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
  assert.equal(written[0], 21, 'member id comes from the session, not the payload');
  const stored = JSON.parse(written[1]);
  assert.deepEqual(stored.completed, ['data-0']);
  assert.equal(stored.quizBest, 80);
  assert.equal(stored.memberId, undefined);
});

test('oversized or malformed records are rejected', async () => {
  const bulkyAnswers = {};
  for (let index = 0; index < 4000; index += 1) bulkyAnswers[`lesson-${index}`] = 'x'.repeat(400);
  const tooBig = await worker.fetch(
    authed('/api/learning/state', { method: 'PUT', body: JSON.stringify({ record: { lessonAnswers: bulkyAnswers } }) }),
    { DB: fakeDB() }
  );
  assert.equal(tooBig.status, 413);
  for (const body of ['null', '[]', '"text"', '{}']) {
    const response = await worker.fetch(authed('/api/learning/state', { method: 'PUT', body }), { DB: fakeDB() });
    assert.equal(response.status, 400);
  }
});

test('normaliseLearningRecord keeps a bounded, typed record', () => {
  const record = normaliseLearningRecord({
    completed: ['data-0', 'data-1', 5, null],
    quizBest: 'not a number',
    weeklyHours: 700,
    certificateName: 'x'.repeat(200),
    lessonAnswers: { 'data-0-0': 'answer', bad: { nested: true } },
    certificates: {},
  });
  assert.deepEqual(record.completed, ['data-0', 'data-1']);
  assert.equal(record.quizBest, 0);
  assert.equal(record.weeklyHours, 80);
  assert.equal(record.certificateName.length, 90);
  assert.deepEqual(record.lessonAnswers, { 'data-0-0': 'answer' });
  assert.equal(normaliseLearningRecord(null), null);
  assert.equal(normaliseLearningRecord([]), null);
});

test('certificates are issued once, server-side, and then returned from the register', async () => {
  let inserted;
  const DB = fakeDB({ onWrite: (sql, args) => { if (sql.includes('INSERT INTO learner_certificates')) inserted = args; } });
  const response = await worker.fetch(
    authed('/api/learning/certificate', { method: 'POST', body: JSON.stringify({ pathway: 'data', pathwayName: 'Data Analytics', name: 'Ada Learner' }) }),
    { DB }
  );
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.match(body.certificate.id, /^GW-DATA-\d{4}-[0-9A-F]{6}$/);
  assert.equal(inserted[0], 21);
  assert.equal(inserted[1], 'data');
  assert.equal(inserted[4], body.certificate.id);

  const existing = await worker.fetch(
    authed('/api/learning/certificate', { method: 'POST', body: JSON.stringify({ pathway: 'data', pathwayName: 'Data Analytics', name: 'Ada Learner' }) }),
    { DB: fakeDB({ certificates: [{ pathway: 'data', pathway_name: 'Data Analytics', learner_name: 'Ada Learner', certificate_id: 'GW-DATA-2027-ABCDEF', issued_at: future() }] }) }
  );
  assert.equal(existing.status, 200);
  assert.equal((await existing.json()).certificate.id, 'GW-DATA-2027-ABCDEF');
});

test('certificate requests need a pathway and learner name', async () => {
  for (const body of [{}, { pathway: 'data' }, { name: 'Ada' }, { pathway: '', pathwayName: '', name: '' }]) {
    const response = await worker.fetch(authed('/api/learning/certificate', { method: 'POST', body: JSON.stringify(body) }), { DB: fakeDB() });
    assert.equal(response.status, 400);
  }
});

test('the certificate register is scoped to the signed-in member', async () => {
  const response = await worker.fetch(authed('/api/learning/certificates'), {
    DB: fakeDB({ certificates: [{ pathway: 'finance', pathway_name: 'Financial Analysis', learner_name: 'Ada', certificate_id: 'GW-FIN-2027-AAAAAA', issued_at: future() }] })
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.certificates.length, 1);
  assert.equal(body.certificates[0].certificate_id, 'GW-FIN-2027-AAAAAA');
});
