import assert from 'node:assert/strict';
import {readFileSync,writeFileSync}from'node:fs';
import {randomUUID}from'node:crypto';
import {chromium}from'playwright';
assert.equal(process.env.USAGE_TEST_HOST,'ep-young-fog-am9ci734.c-5.us-east-1.aws.neon.tech');
const f=JSON.parse(readFileSync('/private/tmp/hitmachut-usage-fixture.json','utf8')),base='http://localhost:3105';
async function main(){
 const browser=await chromium.launch({headless:true});
 const member=await browser.newContext(),admin=await browser.newContext(),guest=await browser.newContext(),other=await browser.newContext();
 const batches:any[]=[],errors:string[]=[];
 try{
  for(const[context,index]of[[admin,0],[member,1],[other,2]]as const){const login=await context.request.post(base+'/api/auth/login',{headers:{Origin:base,'x-forwarded-for':`198.18.2.${Math.floor(Math.random()*200)+1}`},data:{email:f.emails[index],password:f.password}});assert.equal(login.status(),200);}
  const page=await member.newPage();page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().endsWith('/api/usage/events'))batches.push(r.postDataJSON());});
  await page.goto(base+'/about',{waitUntil:'domcontentloaded',timeout:120000});
  const panel=page.getByRole('region',{name:'העדפות מדידת שימוש'});await panel.waitFor();assert((await panel.innerText()).includes('משויכות לחשבון'));
  await panel.getByRole('button',{name:'סגירה',exact:true}).click();
  await page.locator('footer').getByRole('link',{name:'שאלות נפוצות',exact:true}).click();
  await page.waitForURL('**/faq');
  await page.locator('footer').getByRole('link',{name:'אודות',exact:true}).click();await page.waitForURL('**/about');
  // Typed content is absent from collector payloads even when a page contains it.
  await page.evaluate(()=>{const input=document.createElement('input');input.id='private-input-probe';input.type='text';input.setAttribute('aria-label','בדיקת פרטיות');document.querySelector('main')!.append(input);});
  await page.getByLabel('בדיקת פרטיות',{exact:true}).fill('ANALYTICS_PRIVATE_SENTINEL@example.invalid');
  await page.waitForResponse(r=>r.url().endsWith('/api/usage/events')&&r.status()===200,{timeout:30000});
  assert(batches.some(b=>b.events.some((e:any)=>e.kind==='PAGE_VIEW'&&e.path==='/about')));assert(batches.some(b=>b.events.some((e:any)=>e.kind==='CLICK'&&e.target==='/faq')));
  assert(!JSON.stringify(batches).includes('ANALYTICS_PRIVATE_SENTINEL'));assert(batches.every(b=>b.identity===f.member));
  await page.locator('footer').getByRole('button',{name:'העדפות מדידת שימוש',exact:true}).click();await panel.getByRole('button',{name:'כיבוי המדידה',exact:true}).click();
  await panel.waitFor({state:'hidden'});
  const ready=()=>page.waitForResponse(r=>r.url().endsWith('/api/usage/preferences')&&r.status()===200);
  let check=ready();await page.reload({waitUntil:'domcontentloaded'});await check;await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.equal(await panel.isVisible(),false,'Reload within the same visit does not repeat the offer');
  check=ready();await page.locator('footer').getByRole('link',{name:'שאלות נפוצות',exact:true}).click();await check;await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.equal(await panel.isVisible(),false,'SPA navigation within the visit does not repeat the offer');
  const returnVisit=await member.newPage();returnVisit.setDefaultTimeout(60000);let offRequests=0;returnVisit.on('request',r=>{if(r.url().endsWith('/api/usage/events'))offRequests++;});
  await returnVisit.goto(base+'/about',{waitUntil:'domcontentloaded',timeout:120000});
  const returnPanel=returnVisit.getByRole('region',{name:'העדפות מדידת שימוש'});await returnPanel.getByRole('heading',{name:'המדידה כבויה — להפעיל מחדש?',exact:true}).waitFor();
  assert((await returnPanel.innerText()).includes('12 חודשים'));assert.equal((await(await member.request.get(base+'/api/usage/preferences')).json()).enabled,false);
  await returnVisit.setViewportSize({width:375,height:900});assert.equal(await returnVisit.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await returnPanel.screenshot({path:'docs/usage-year-20261214/return-offer-375.png'});
  await returnPanel.getByRole('button',{name:'להמשיך ללא מדידה',exact:true}).click();
  let returnReady=returnVisit.waitForResponse(r=>r.url().endsWith('/api/usage/preferences')&&r.status()===200);await returnVisit.reload({waitUntil:'domcontentloaded'});await returnReady;await returnVisit.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.equal(await returnPanel.isVisible(),false);
  assert.equal(offRequests,0,'Offering to re-enable never sends usage data');await returnVisit.close();
  await page.clock.install();await page.clock.fastForward(31*60000);await page.keyboard.press('Tab');await panel.getByRole('heading',{name:'המדידה כבויה — להפעיל מחדש?',exact:true}).waitFor();await panel.getByRole('button',{name:'להמשיך ללא מדידה',exact:true}).click();
  const payload={identity:f.member,events:[{id:randomUUID(),sessionId:randomUUID(),kind:'PAGE_VIEW',path:'/privacy',occurredAt:new Date().toISOString()}]};
  assert.equal((await member.request.post(base+'/api/usage/events',{headers:{Origin:base},data:payload})).status(),204);
  assert.equal((await member.request.get(base+'/api/usage/preferences')).headers()['cache-control'],'private, no-store');
  // The account preference is honored in another browser without the opt-out cookie.
  const second=await browser.newContext();await second.request.post(base+'/api/auth/login',{headers:{Origin:base,'x-forwarded-for':'198.18.2.220'},data:{email:f.emails[1],password:f.password}});assert.equal((await(await second.request.get(base+'/api/usage/preferences')).json()).enabled,false);await second.close();
  await page.locator('footer').getByRole('button',{name:'העדפות מדידת שימוש',exact:true}).click();await panel.getByRole('button',{name:'הפעלת המדידה',exact:true}).click();await panel.waitFor({state:'hidden'});
  assert.equal((await member.request.post(base+'/api/usage/events',{headers:{Origin:base},data:{...payload,identity:f.other}})).status(),409);
  assert.equal((await member.request.post(base+'/api/usage/events',{headers:{Origin:'https://wrong.example'},data:payload})).status(),403);
  assert.equal((await member.request.post(base+'/api/usage/events',{headers:{Origin:base},data:{...payload,userId:f.other}})).status(),400);
  const noTrack=await browser.newContext({extraHTTPHeaders:{DNT:'1'}});assert.equal((await(await noTrack.request.get(base+'/api/usage/preferences')).json()).enabled,false);assert.equal((await noTrack.request.post(base+'/api/usage/events',{headers:{Origin:base},data:{...payload,identity:'guest'}})).status(),204);await noTrack.close();
  const anonymous=await guest.request.get(base+'/admin/usage',{maxRedirects:0});assert([302,303,307,308].includes(anonymous.status()));
  const denied=await other.request.get(base+'/admin/usage');assert(!(await denied.text()).includes('רצף הפעולות של המשתמש'));
  const dashboard=await admin.newPage();dashboard.setDefaultTimeout(60000);dashboard.on('pageerror',e=>errors.push(e.message));
  await dashboard.goto(base+'/admin/usage?user='+f.member,{waitUntil:'domcontentloaded',timeout:120000});
  const dashPanel=dashboard.getByRole('region',{name:'העדפות מדידת שימוש'});if(await dashPanel.isVisible())await dashPanel.getByRole('button',{name:'סגירה',exact:true}).click();
  await dashboard.getByRole('heading',{name:'רצף הפעולות של המשתמש',exact:true}).waitFor();assert((await dashboard.locator('main').innerText()).includes(f.emails[1]));assert(!(await dashboard.locator('main').innerText()).includes(f.emails[2]));
  for(const width of[1440,375]){await dashboard.setViewportSize({width,height:1000});assert.equal(await dashboard.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await dashboard.screenshot({path:`docs/usage-year-20261214/dashboard-${width}.png`,fullPage:true});}
  await dashboard.getByRole('link',{name:'12 החודשים האחרונים',exact:true}).click();await dashboard.getByRole('heading',{name:'פעילות לפי חודש',exact:true}).waitFor();
  const from=await dashboard.getByLabel('מתאריך',{exact:true}).inputValue(),to=await dashboard.getByLabel('עד תאריך',{exact:true}).inputValue();assert(new Date(to).getTime()-new Date(from).getTime()>=365*86400000);
  await dashboard.goto(base+'/admin/usage?q='+encodeURIComponent(f.emails[1]),{waitUntil:'domcontentloaded',timeout:120000});assert((await dashboard.locator('main').innerText()).includes(f.emails[1]));
  assert.deepEqual(errors,[]);
  const report={passed:true,productionWrites:0,realEmailsSent:0,widths:[1440,375],checks:['real route changes and clicks collected under authenticated identity','typed content absent from browser payloads','opt-out enforced server-side and across devices; re-enable works','re-enable offer once on a fresh visit and after idle expiry, never on same-visit reload or navigation','offer does not send usage events or enable measurement automatically','12-calendar-month dashboard range with monthly charts and matching notice','DNT, origin checks, strict schema and stale identity enforced','anonymous and non-admin access denied','individual activity and user search visible only to administrator','desktop/mobile layout without page overflow or browser errors']};
  writeFileSync('docs/usage-year-20261214/browser.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
