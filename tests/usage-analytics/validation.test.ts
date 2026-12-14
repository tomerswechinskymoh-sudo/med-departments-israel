import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { normalizeUsagePath, normalizeUsageTarget, usageBatchSchema } from '../../src/lib/usage-analytics';
import { usageDateRange } from '../../src/server/usage-analytics/dashboard';
test('private query values and token paths never become usage data',()=>{
  assert.equal(normalizeUsagePath('/reset-password?token=SECRET&email=person@example.com'),'/reset-password');
  assert.equal(normalizeUsagePath('/reviews/verify/SECRET'),'/reviews/verify/:token');
  assert.equal(normalizeUsagePath('/clinical-rotations/groups/SECRET'),'/clinical-rotations/groups/:inviteToken');
  assert.equal(normalizeUsagePath('/my-departments/import-updates/PRIVATE'),'/my-departments/import-updates/:id');
  assert.equal(normalizeUsagePath('/departments/קרדיולוגיה?departmentId=public123&specialty=abc&search=private&token=SECRET'),'/departments/קרדיולוגיה?departmentId=public123&specialty=abc');
  for(const path of ['https://evil.invalid/a','//evil.invalid','/not-a-site-route','/departments/%ZZ']) assert.equal(normalizeUsagePath(path),null);
});
test('link targets are redacted and normalization is idempotent',()=>{
  for(const [raw,expected]of [['https://external.example/path?token=SECRET','external:https://external.example'],['mailto:private@example.com','mailto'],['tel:0501234567','tel'],['https://www.hitmachut.org/login?next=SECRET','/login']]){
    assert.equal(normalizeUsageTarget(raw),expected);assert.equal(normalizeUsageTarget(expected),expected);
  }
  assert.equal(normalizeUsageTarget('javascript:alert(1)'),null);assert.equal(normalizeUsageTarget('data:text/plain,SECRET'),null);
});
test('strict batches reject account spoofing, raw text, oversized batches and arbitrary action labels',()=>{
  const event={id:randomUUID(),sessionId:randomUUID(),kind:'CLICK',path:'/',action:'button',element:'button',occurredAt:new Date().toISOString()};
  const batch={identity:'guest',events:[event]};assert(usageBatchSchema.safeParse(batch).success);
  for(const bad of [{...batch,userId:'victim'},{...batch,events:[{...event,label:'private text'}]},{...batch,events:[{...event,action:'private@example.com'}]},{...batch,events:Array(26).fill(event)}])assert(!usageBatchSchema.safeParse(bad).success);
});
test('date bounds use Israel day and cap history without accepting invalid dates',()=>{
  const now=new Date('2026-12-14T23:30:00Z');assert.equal(usageDateRange({},now).today,'2026-12-15');
  const range=usageDateRange({from:'2000-01-01',to:'2099-01-01'},now);assert.equal(range.from,range.earliest);assert.equal(range.to,range.today);
  assert.equal(usageDateRange({from:'2026-02-31',to:'invalid'},now).to,'2026-12-15');
});
