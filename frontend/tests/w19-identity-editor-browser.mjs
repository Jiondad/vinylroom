import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const server=createServer(async(req,res)=>{
 try{
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="host"></div>');return;}
  if(req.url!=='/artist-identity-editor.js')throw Error('path');
  res.setHeader('Content-Type','text/javascript');res.end(await readFile('dist'+req.url));
 }catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true});
try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:900}});
  page.on('dialog',d=>d.accept());
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(async()=>{
   const {mountIdentityEditor}=await import('/artist-identity-editor.js');
   const a='6f646aec-0cd1-5c92-be8d-97aec3f77e9e',x='241faf34-e422-4621-bac3-22f6a51052d9',y='60efc545-ac2b-4011-84b4-3cb8d7b2576b';
   const name='John Williams',key='john williams',token='a'.repeat(64);
   window.posts=[];window.saved=0;
   window.state={name,key,token,legacy_owner:a,identities:[],assignments:[],albums:[{id:x,name,key,title:'Guitar'},{id:y,name,key,title:'Harry Potter'}],candidates:[{id:a,name,kind:'unknown',has_photo:false,has_introduction:false,relationship_count:0}],writable:true};
   window.mount=(target=null,writable=true)=>{
    window.editor?.dispose();
    window.editor=mountIdentityEditor(document.querySelector('#host'),{name,target,allowed:()=>true,onSaved:()=>window.saved++,request:async(path,options)=>{
     const u=new URL(path,location.origin);assertScope(u,options);
     if(!options.body){
      if(u.pathname.endsWith('identity-split-preview'))return {...window.state,writable};
      return {state:'W19_PROFILE',...target,introduction:'',artist_kind:'unknown',photo_available:false,members:[],related_artists:[],token,writable};
     }
     window.posts.push(JSON.stringify(options.body));
     if(window.posts.length===1)throw Error('simulated transport loss');
     if(u.pathname.endsWith('identity-split-apply')){
      const body=options.body;
      window.state={...window.state,identities:body.identities.map(i=>[i.id,i.qualifier,name,0]),assignments:Object.entries(body.assignments),operation_id:body.operation_id};
      return window.state;
     }
     return {state:'W19_PROFILE',...target,introduction:options.body.value,artist_kind:'unknown',photo_available:false,members:[],related_artists:[],token,writable:true,operation_id:options.body.operation_id};
    }});
   };
   function assertScope(u,o){if(!o.admin)throw Error('OWNER required');if(o.body&&u.searchParams.get('catalog_key')!==key)throw Error('exact key required');}
   window.mount();
  });
  await page.getByRole('button',{name:'신규 아티스트 추가'}).click();
  await page.getByPlaceholder('구분명',{exact:true}).nth(0).fill('Classical Guitarist');
  await page.getByPlaceholder('구분명',{exact:true}).nth(1).fill('Film Composer');
  await page.getByLabel('Guitar 배정',{exact:true}).selectOption({label:'Classical Guitarist'});
  await page.getByLabel('Harry Potter 배정',{exact:true}).selectOption({label:'Film Composer'});
  await page.getByRole('button',{name:'분리 저장',exact:true}).click();
  await page.getByRole('status').filter({hasText:'저장 결과 확인 필요'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'분리 저장',exact:true}).isDisabled(),true);
  await page.getByRole('button',{name:'동일 요청 재시도'}).click();
  await page.getByRole('status').filter({hasText:'저장 완료'}).waitFor();
  const evidence=await page.evaluate(()=>({posts:window.posts,saved:window.saved}));
  assert.equal(evidence.posts.length,2);assert.equal(evidence.posts[0],evidence.posts[1]);assert.equal(evidence.saved,1);
  await page.evaluate(()=>window.mount(null,false));
  await page.getByRole('button',{name:'분리 저장',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'분리 저장',exact:true}).isDisabled(),true);
  await page.evaluate(()=>{const r=window.state.identities[1];window.mount({name:window.state.name,catalog_key:window.state.key,master_artist_id:r[0],qualifier:r[1]});});
  await page.getByLabel('소개',{exact:true}).fill('Independent composer');
  await page.getByRole('button',{name:'소개 저장'}).click();
  await page.getByRole('status').filter({hasText:'저장 완료'}).waitFor();
  assert.equal(await page.getByLabel('소개',{exact:true}).inputValue(),'Independent composer');
  assert.equal(JSON.parse(await page.evaluate(()=>window.posts.at(-1))).action,'introduction');
  console.log('W19 editor isolated browser PASS',width);
  await page.close();
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
