import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('out');
const html=await readFile(root+'/index.html','utf8');
const release=html.match(/releases\/(header-actions-[0-9a-f]+)\/entry\.js/)?.[1];
assert.ok(release,'release entry missing');
const rel='releases/'+release+'/';
const expected={'admin-center.js':'42399cf14bdce568b21dad6271a340b1a0475432fe4e2e0038c5279ace95e7a0','artist-master-identity.js':'f8a94a322d7da5bb0b59804f515c520f1581043dceb305add4d6e01958e40648','artist-master-identity.css':'0c47e928ee1d065edd6b2e7152ae3f894ad169c4d7687f764b2ae88ad93a6da5'};
for(const [name,h] of Object.entries(expected))assert.equal(createHash('sha256').update(await readFile(root+'/'+rel+name)).digest('hex'),h,name);
await readFile(root+'/'+rel+'entry.js');await readFile(root+'/artist-profiles/profiles.json');
const harness='<!doctype html><html lang="ko" data-vinyl-access="approved"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/'+rel+'admin-center.css"><body><aside class="sidebar"><nav id="nav"></nav></aside><main></main></body></html>';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json'};
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname;if(path==='/__qa'){res.setHeader('content-type',types['.html']);res.end(harness);return;}const f=resolve(root,'.'+path);if(!f.startsWith(root+sep))throw Error('path');res.setHeader('content-type',types[extname(f)]||'application/octet-stream');res.end(await readFile(f));}catch{res.statusCode=404;res.end('not found');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const results=[];
await mkdir('qa-w12e-f6',{recursive:true});
try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin+'/__qa');
  await page.evaluate(async(rel)=>{
    const mod=await import('/'+rel+'admin-center.js');
    let role=false;let blocked=false;
    try{mod.mountAdminCenter({canManage:()=>false});}catch{blocked=true;}
    if(!blocked||document.querySelector('#vinyl-admin-center'))throw Error('unauthorized mount');
    role=true;window.fixture={posts:0,items:[],writable:true};
    window.fetch=async(url,opts={})=>{
      const p=new URL(String(url),location.href).pathname;
      if(p.endsWith('/capabilities'))return Response.json({master_identity_review:true,master_identity_write:window.fixture.writable});
      if(p.endsWith('/identity-reviews'))return Response.json({context:{profile_revision:444,catalog_token:{sequence:7360},master_token:'SYNTHETIC'},items:window.fixture.items});
      if(p.endsWith('/identity-decision')){window.fixture.posts++;window.fixture.writable=false;return Response.json({state:'DEFERRED'});}
      if(p.endsWith('/vinyl_members'))return Response.json([]);
      throw Error('unexpected mocked request '+p);
    };
    window.admin=mod.mountAdminCenter({canManage:()=>role,getAccessToken:async()=>'SYNTHETIC',api:async()=>({})});
    window.revoke=()=>{role=false;window.dispatchEvent(new Event('vinyl-account-change'));};
  },rel);
  const tab=page.locator('[data-tab="master-identity"]');
  await tab.click();
  const pane=page.locator('[data-pane="master-identity"]');
  await pane.getByText('확인할 미확정 연결이 없습니다.').waitFor();
  await page.screenshot({path:'qa-w12e-f6/empty-'+width+'.png',fullPage:true});
  await page.evaluate(()=>{window.fixture.items=[{id:1,name:'Fixture Artist',catalog_key:'fixture-artist',state:'pending',active:true},{id:2,name:'Inactive Artist',catalog_key:'inactive',state:'pending',active:false}];});
  await pane.getByRole('button',{name:'새로 조회'}).click();
  await pane.getByText('Fixture Artist',{exact:true}).waitFor();
  assert.equal(await pane.locator('[data-master-decision="1"]').count(),6);
  assert.equal(await pane.locator('[data-master-decision="1"]:disabled').count(),3);
  const bounds=await pane.locator('.vr-master-identity').evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth}));
  assert.ok(bounds.width>0&&bounds.scroll<=bounds.width+2,'new panel overflow '+JSON.stringify(bounds));
  await page.screenshot({path:'qa-w12e-f6/pending-'+width+'.png',fullPage:true});
  await pane.getByRole('button',{name:'미확정 유지'}).first().click();
  await page.waitForFunction(()=>window.fixture.posts===1&&document.querySelectorAll('[data-master-decision="1"]:disabled').length===6&&!document.querySelector('.vr-master-identity button').disabled);
  await page.evaluate(()=>window.revoke());
  await tab.waitFor({state:'hidden'});await pane.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.fixture.posts),1);
  assert.equal(errors.length,0,errors.join('\n'));
  results.push({width,actual_release_modules:true,owner_denied_mount:true,empty_state:true,active_inactive_controls:true,panel_no_horizontal_overflow:true,write_gate_revocation:true,account_revocation:true,fixture_posts:1,actual_nas_posts:0});
  await page.close();
 }
 await writeFile('qa-w12e-f6/result.json',JSON.stringify({state:'W12E_F6_CI_BROWSER_PASS',release,results,published:false},null,2));
 console.log(JSON.stringify({state:'W12E_F6_CI_BROWSER_PASS',release,results,published:false}));
}finally{await browser.close();await new Promise(r=>server.close(r));}
