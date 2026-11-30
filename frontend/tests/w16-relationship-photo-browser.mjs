import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
const release=(await readFile('out/index.html','utf8')).match(/releases\/([^/"]+)\/entry\.js/)[1];
const server=createServer(async(req,res)=>{
 try{if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body></body></html>');return;}
 if(!req.url.startsWith('/releases/'+release+'/')||req.url.includes('..'))throw Error('path');
 res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');
 res.end(await readFile('out'+req.url));}catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const ric='12345678-1234-4234-8234-123456789abc',related='22345678-1234-4234-8234-123456789abc',newId='32345678-1234-4234-8234-123456789abc';
try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900}});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  page.on('dialog',d=>d.accept());
  await page.goto(origin);
  await page.evaluate(async ({release,ric,related,newId})=>{
   const data={artist_kind:'group',introduction:'',members:[{name:'Ric Grech',roles:'Bass, Violin',status:'final',periods:[],master_artist_id:ric},{name:'Missing UUID',roles:'',status:'final',periods:[]}],related_artists:[{name:'Related Test',label:'Band',master_artist_id:related}]};
   window.writes=[];window.stale=false;window.failReadback=false;
   window.fetch=async(url,options={})=>{
    const u=new URL(url);
    if(u.pathname.endsWith('/capabilities'))return Response.json({enabled:true,schema:1,introduction:true,members:true,artist_kind:true,relationship_links:true,relationship_photos:true,master_relationship_photos:true});
    if(u.pathname.endsWith('/candidates'))return window.failReadback?Response.json({message:'unavailable'},{status:503}):Response.json(data);
    if(!u.pathname.endsWith('/manage'))throw Error('unexpected fetch');
    const body=JSON.parse(options.body);window.writes.push(body);
    if(body.action==='members'){data.members=body.members.map(r=>({...r,master_artist_id:r.name==='Ric Grech'?ric:r.name==='New Member'?newId:undefined}));return Response.json({state:'saved'});}
    if(window.stale)return Response.json({message:'master_photo_target_changed_retry'},{status:409});
    const id=body.relationship_name==='Ric Grech'?ric:body.relationship_name==='Related Test'?related:body.relationship_name==='New Member'?newId:null;
    if(!id||body.master_artist_id!==id)return Response.json({message:'master_photo_target_changed_retry'},{status:409});
    const set=body.action==='relationship_photo_set';
    const fields={master_artist_id:id,photo_thumb:set?'images/'+'a'.repeat(24)+'-thumb.webp':null,photo_full:set?'images/'+'a'.repeat(24)+'-full.webp':null};
    Object.assign(data[body.relationship_kind].find(r=>r.name===body.relationship_name),fields);
    return Response.json(fields);
   };
   const css=document.createElement('link');css.rel='stylesheet';css.href='/releases/'+release+'/artist-experience.css';document.head.append(css);
   const {createArtistProfileManager}=await import('/releases/'+release+'/artist-profile-editor.js');
   await createArtistProfileManager({allowed:()=>true,token:async()=>'fixture',onUpdated:async()=>{}}).open({artistKey:'blind-faith',artistName:'Blind Faith'});
  },{release,ric,related,newId});
  const edit=async name=>page.locator('.artist-compact-item').filter({hasText:name}).getByRole('button',{name:'편집',exact:true}).click();
  const file={name:'fixture.jpg',mimeType:'image/jpeg',buffer:Buffer.from([255,216,255,217])};
  const upload=async()=>page.locator('.artist-editor-tab-panel:not([hidden]) .artist-compact-detail input[type=file]').setInputFiles(file);
  const result=async text=>page.locator('.artist-editor-tab-panel:not([hidden]) .artist-relation-photo-notice').filter({hasText:text}).waitFor();
  await page.getByRole('tab',{name:'유형·멤버'}).click();await edit('Ric Grech');
  await upload();await result('사진 저장 완료');
  await page.getByRole('button',{name:'사진 삭제',exact:true}).filter({visible:true}).last().click();await result('사진 삭제 완료');
  await page.evaluate(()=>window.stale=true);await upload();await result('master_photo_target_changed_retry');await page.evaluate(()=>window.stale=false);
  await edit('Missing UUID');assert.equal(await page.locator('.artist-editor-tab-panel:not([hidden]) .artist-compact-detail input[type=file]').isDisabled(),true);
  await page.getByRole('tab',{name:'관련 아티스트'}).click();await edit('Related Test');
  await upload();await result('사진 저장 완료');
  await page.getByRole('tab',{name:'유형·멤버'}).click();
  await page.getByRole('textbox',{name:'멤버 이름 검색'}).fill('New Member');
  await page.getByRole('button',{name:'직접 추가',exact:true}).click();
  await page.getByRole('button',{name:'유형·멤버 저장',exact:true}).click();
  await page.locator('.vr-ae-editor-message').filter({hasText:/^유형·멤버 저장 완료$/}).waitFor();
  await edit('New Member');await upload();await result('사진 저장 완료');
  const writes=await page.evaluate(()=>window.writes);
  assert.deepEqual(writes.map(w=>[w.action,w.master_artist_id??null]),[['relationship_photo_set',ric],['relationship_photo_clear',ric],['relationship_photo_set',ric],['relationship_photo_set',related],['members',null],['relationship_photo_set',newId]]);
  assert.ok(writes.filter(w=>w.action==='relationship_photo_set').every(w=>w.admin_upload===true&&w.image));
  assert.ok(writes.find(w=>w.action==='members').members.every(r=>!('master_artist_id' in r)));
  console.log('W16 browser integration PASS',width,release);
  await page.close();
 }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
