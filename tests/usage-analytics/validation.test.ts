import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { normalizeUsagePath, normalizeUsageTarget, usageBatchSchema, usageRetentionCutoff } from '../../src/lib/usage-analytics';
import { usageDateRange, usageChartData } from '../../src/server/usage-analytics/dashboard';
import { usageNoticeDecision, USAGE_VISIT_IDLE_MS } from '../../src/lib/usage-notice';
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
  assert.equal(usageDateRange({months:'12'},now).from,'2025-12-15');
});
test('12 calendar month retention handles leap years and preserves time',()=>{
  assert.equal(usageRetentionCutoff(new Date('2028-02-29T12:34:56Z')).toISOString(),'2027-02-28T12:34:56.000Z');
  assert.equal(usageRetentionCutoff(new Date('2027-03-01T23:30:00Z')).toISOString(),'2026-03-01T23:30:00.000Z');
});
test('long-range charts combine days without changing totals',()=>{
  const data=[{day:'2026-01-01',views:2,clicks:3},{day:'2026-01-02',views:1,clicks:4},{day:'2026-12-01',views:5,clicks:1}];
  assert.deepEqual(usageChartData(data,'2026-01-01','2026-12-14'),{monthly:true,rows:[{day:'2026-01',views:3,clicks:7},{day:'2026-12',views:5,clicks:1}]});
  assert.equal(usageChartData(data,'2026-12-01','2026-12-14').monthly,false);
});
test('opt-out is reoffered once per new visit without re-enabling tracking',()=>{
  const state={identity:'account',enabled:false,privacySignal:false},time=10000000;
  const first=usageNoticeDecision(state,true,null,time);assert(first.show);assert.equal(state.enabled,false);
  const next=usageNoticeDecision(state,true,first.visit,time+60000);assert(!next.show);
  assert(!usageNoticeDecision(state,true,next.visit,time+120000).show);
  assert(usageNoticeDecision(state,true,next.visit,time+60000+USAGE_VISIT_IDLE_MS).show);
  assert(usageNoticeDecision({...state,identity:'another'},true,next.visit,time+120000).show);
  assert(!usageNoticeDecision({...state,enabled:true},true,null,time).show);
  assert(!usageNoticeDecision({...state,privacySignal:true},true,null,time).show);
  assert(usageNoticeDecision({...state,privacySignal:true},false,null,time).show,'Updated privacy notice still appears once');
});
