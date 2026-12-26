import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CaseDetail, RunDetail } from '@onboarding/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createMockProvider } from '../src/providers/mock';
import { createDatabase, createHarness, type Harness, sample } from './helpers';

let harness: Harness;
beforeAll(async () => {
  harness = createHarness(await createDatabase());
});
afterAll(() => harness.db.close());

const api = () => request(harness.app);
const create = async (name = '01-clean-approval') =>
  (await api().post('/api/cases').send(sample(name)).expect(201)).body as CaseDetail;
async function review(caseId: string, autonomyMode = 'human_approval'): Promise<RunDetail> {
  const { body } = await api().post(`/api/cases/${caseId}/runs`).send({ autonomyMode }).expect(202);
  await harness.supervisor.idle();
  return (await api().get(`/api/runs/${body.runId}`).expect(200)).body as RunDetail;
}
const decide = (runId: string, body: object) => api().post(`/api/runs/${runId}/decision`).send(body);

describe('cases', () => {
  it('lists the seeded samples', async () => {
    const { body } = await api().get('/api/cases').expect(200);
    expect(body.filter((item: { isSample: boolean }) => item.isSample)).toHaveLength(8);
  });

  it.each([
    ['real data', { synthetic: false }, 'synthetic'],
    ['an impossible date', { submittedOn: '2026-02-30' }, 'submittedOn'],
    ['a missing section', { customer: undefined }, 'customer'],
    ['an unknown field', { accountNumber: '123' }, ''],
  ])('rejects %s and names the field', async (_label, change, path) => {
    const { body } = await api().post('/api/cases').send({ ...sample('01-clean-approval'), ...change }).expect(400);
    expect(body.error.fields.map((field: { path: string }) => field.path)).toContain(path);
  });

  it('answers malformed and oversized JSON with clear errors', async () => {
    const malformed = await api().post('/api/cases').type('json').send('{"synthetic": tru').expect(400);
    expect(malformed.body.error.code).toBe('invalid_json');
    await api().post('/api/cases').send({ padding: 'x'.repeat(300_000) }).expect(413);
  });

  it('returns 404 for unknown and malformed ids', async () => {
    await api().get('/api/cases/not-a-uuid').expect(404);
    await api().get('/api/runs/00000000-0000-4000-8000-000000000000').expect(404);
    await api().get('/api/nothing-here').expect(404);
  });
});

describe('decisions', () => {
  it('records an approval, executes one action and closes the case', async () => {
    const created = await create();
    const run = await review(created.id);
    const { body } = await decide(run.id, { outcome: 'approve', reviewer: 'Test Reviewer' }).expect(200);
    expect(body).toMatchObject({ status: 'completed', decision: { authority: 'human' }, action: { type: 'OPEN_ACCOUNT' } });
    await decide(run.id, { outcome: 'approve', reviewer: 'Second Reviewer' }).expect(409);
    await api().post(`/api/cases/${created.id}/runs`).send({ autonomyMode: 'human_approval' }).expect(409);
    await api().put(`/api/cases/${created.id}`).send(sample('01-clean-approval')).expect(409);
  });

  it('lets only one of two simultaneous decisions through', async () => {
    const run = await review((await create()).id);
    const responses = await Promise.all([
      decide(run.id, { outcome: 'approve', reviewer: 'Reviewer A' }),
      decide(run.id, { outcome: 'reject', reviewer: 'Reviewer B', comment: 'I disagree with this' }),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
  });

  it('never approves a confirmed sanctions match', async () => {
    const run = await review((await create('04-sanctions-match')).id);
    await decide(run.id, { outcome: 'approve', reviewer: 'Test Reviewer', comment: 'Please let it through' }).expect(422);
  });

  it('needs a reviewer name', async () => {
    const run = await review((await create()).id);
    await decide(run.id, { outcome: 'approve', reviewer: ' ' }).expect(400);
  });
});

describe('runs', () => {
  it('allows only one review at a time for a case', async () => {
    const { id } = await create();
    // Agents that take time keep the first review open while the second request arrives.
    const slow = createHarness(harness.db, { provider: createMockProvider(200) });
    const start = () => request(slow.app).post(`/api/cases/${id}/runs`).send({ autonomyMode: 'human_approval' });
    const responses = await Promise.all([start(), start()]);
    await slow.supervisor.idle();
    expect(responses.map((response) => response.status).sort()).toEqual([202, 409]);
  });

  it('supersedes a pending recommendation when the case data changes', async () => {
    const { id } = await create('02-missing-documents');
    const first = await review(id);
    await api().put(`/api/cases/${id}`).send(sample('01-clean-approval')).expect(200);
    await decide(first.id, { outcome: 'approve', reviewer: 'Test Reviewer', comment: 'Based on old data' }).expect(409);
    const second = await review(id, 'human_on_exception');
    expect(second.status).toBe('completed');
    expect((await api().get(`/api/runs/${first.id}`)).body.status).toBe('superseded');
  });

  it('refuses fault injection when it is switched off', async () => {
    const strict = createHarness(harness.db, { allowFaults: false });
    const [first] = await strict.repository.listCases();
    await request(strict.app)
      .post(`/api/cases/${first!.id}/runs`)
      .send({ autonomyMode: 'human_approval', fault: { agentId: 'recommendation', kind: 'error', persistence: 'once' } })
      .expect(403);
  });
});

describe('metrics', () => {
  it('reports agreement between people and the AI', async () => {
    const { body } = await api().get('/api/metrics').expect(200);
    expect(body.humanDecisions).toBeGreaterThan(0);
    expect(body.agreementRate).toBeGreaterThan(0);
    expect(body.automaticApprovals).toBeGreaterThan(0);
  });
});

describe('web pages', () => {
  it('serves the UI for page addresses, but not for missing files or API routes', async () => {
    const webRoot = mkdtempSync(join(tmpdir(), 'onboarding-web-'));
    try {
      writeFileSync(join(webRoot, 'index.html'), '<title>UI</title>');
      const app = createApp({ ...harness, provider: createMockProvider(), config: { ALLOW_FAULT_INJECTION: false, AUTO_APPROVE_MIN_CONFIDENCE: 0.85 }, webRoot });
      for (const page of ['/', '/new', '/cases/123', '/cases/123/edit']) {
        expect((await request(app).get(page).expect(200)).text).toContain('UI');
      }
      await request(app).get('/assets/missing.js').expect(404);
      const { body } = await request(app).get('/api/nothing-here').expect(404);
      expect(body.error.code).toBe('not_found');
    } finally {
      rmSync(webRoot, { recursive: true });
    }
  });
});
