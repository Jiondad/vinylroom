import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,extname,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const root=resolve('out'),html=await readFile(root+'/index.html','utf8');
const release=html.match(/releases\/(header-actions-[0-9a-f]+)\/entry\.js/)?.[1];assert.ok(release);
const rel='releases/'+release+'/';
const hashes={};
for(const name of ['admin-center.js','artist-master-identity.js','artist-master-identity.css']){
 const a=await readFile(root+'/'+rel+name),b=await readFile('dist/'+name);assert.deepEqual(a,b,name);hashes[name]=createHash('sha256').update(a).digest('hex');
}
const harness='<!doctype html><html lang="ko" data-vinyl-access="approved"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/theme.css"><link rel="stylesheet" href="/'+rel+'admin-center.css"><link rel="stylesheet" href="/'+rel+'design-v2.css"><body class="vr-ds-v2"><aside class="sidebar"><nav id="nav"></nav></aside><main></main></body></html>';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json'};
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname;if(path==='/__qa'){res.setHeader('content-type',types['.html']);res.end(harness);return;}const f=resolve(root,'.'+path);if(!f.startsWith(root+sep))throw Error('path');res.setHeader('content-type',types[extname(f)]||'application/octet-stream');res.end(await readFile(f));}catch{res.statusCode=404;res.end('not found');}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});const results=[];
await mkdir('qa-w12e-layout',{recursive:true});
try{
 for(const width of [1920,1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin+'/__qa');
  await page.evaluate(async(rel)=>{
    const mod=await import('/'+rel+'admin-center.js');
    window.fixture={items:[],writable:true,posts:0};
    window.fetch=async(url,opts={})=>{
      const p=new URL(String(url),location.href).pathname;
      if(p.endsWith('/capabilities'))return Response.json({master_identity_review:true,master_identity_write:window.fixture.writable});
      if(p.endsWith('/identity-reviews'))return Response.json({context:{profile_revision:444,catalog_token:{sequence:7360},master_token:'SYNTHETIC'},items:window.fixture.items});
      if(opts.method==='POST'){window.fixture.posts++;throw Error('POST prohibited in layout test');}
      if(p.endsWith('/vinyl_members'))return Response.json([]);
      throw Error('unexpected mocked request '+p);
    };
    window.admin=mod.mountAdminCenter({canManage:()=>true,getAccessToken:async()=>'SYNTHETIC',api:async()=>({})});
  },rel);
  const host=page.locator('#vinyl-admin-center'),inner=host.locator('.vr-admin-inner'),tab=host.locator('[data-tab="master-identity"]');
  const initial=await inner.evaluate(e=>({width:e.getBoundingClientRect().width,left:e.getBoundingClientRect().left}));
  await tab.click();
  const pane=host.locator('[data-pane="master-identity"]'),status=pane.locator('[role=status]');
  await status.getByText('확인할 미확정 연결이 없습니다.',{exact:true}).waitFor();
  await page.waitForFunction(()=>{const l=document.querySelector('[data-master-identity-style]');return l&&l.sheet;});
  assert.equal(await pane.getByText('확인할 미확정 연결이 없습니다.',{exact:true}).count(),1);
  assert.equal(await pane.getByText('0건 표시',{exact:true}).count(),0);
  assert.equal(await tab.getAttribute('aria-current'),'page');
  const bounds=await host.evaluate(e=>{const a=e.getBoundingClientRect(),i=e.querySelector('.vr-admin-inner').getBoundingClientRect(),nav=e.querySelector('.vr-admin-tabs'),p=e.querySelector('[data-pane="master-identity"]'),t=e.querySelector('[data-tab="master-identity"]');return {margin:Math.round(i.left-a.left),innerWidth:Math.round(i.width),hostWidth:Math.round(a.width),navWidth:nav.clientWidth,navScroll:nav.scrollWidth,paneWidth:p.clientWidth,paneScroll:p.scrollWidth,activeBackground:getComputedStyle(t).backgroundColor,activeBorder:getComputedStyle(t).borderTopColor};});
  assert.ok(Math.abs(bounds.margin-(width<=740?13:24))<=2,JSON.stringify(bounds));
  assert.ok(bounds.navScroll<=bounds.navWidth+2&&bounds.paneScroll<=bounds.paneWidth+2,JSON.stringify(bounds));
  assert.equal(bounds.activeBackground,'rgb(238, 229, 213)');assert.equal(bounds.activeBorder,'rgb(172, 144, 101)');
  await page.screenshot({path:'qa-w12e-layout/empty-'+width+'.png',fullPage:true});
  await page.evaluate(()=>{window.fixture.items=[{id:1,name:'Fixture Artist',catalog_key:'fixture-artist',state:'pending',active:true}];});
  await pane.getByRole('button',{name:'새로 조회'}).click();await pane.getByText('Fixture Artist',{exact:true}).waitFor();
  await status.getByText('1건 표시',{exact:true}).waitFor();
  assert.equal(await pane.getByText('확인할 미확정 연결이 없습니다.',{exact:true}).count(),0);
  await host.locator('[data-tab="members"]').click();assert.equal(await host.evaluate(e=>e.classList.contains('vr-master-identity-active')),false);
  const restored=await inner.evaluate(e=>({width:e.getBoundingClientRect().width,left:e.getBoundingClientRect().left}));
  assert.deepEqual(restored,initial,'other admin layout restored');
  assert.equal(await page.evaluate(()=>window.fixture.posts),0);assert.equal(errors.length,0,errors.join('\n'));
  results.push({width,...bounds,single_empty_message:true,nonempty_count:true,other_admin_layout_restored:true,posts:0});
  await page.close();
 }
 const receipt={state:'W12E_FINAL_LAYOUT_CI_PASS',release,hashes,results,published:false};
 await writeFile('qa-w12e-layout/result.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
}finally{await browser.close();await new Promise(r=>server.close(r));}
