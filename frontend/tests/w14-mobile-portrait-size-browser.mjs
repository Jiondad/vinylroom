import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
const release=(await readFile('out/index.html','utf8')).match(/releases\/([^/"]+)\/entry\.js/)[1];
const server=createServer(async(req,res)=>{
 try{
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="vr-ds-v2"><main style="margin:0;padding:12px"><section class="artist-home"><div class="artist-profile"><div class="artist-portrait-column"><div class="artist-portrait"></div></div><div class="artist-intro"><h1>Derek And The Dominos</h1><p class="artist-main-genre">Rock</p><p class="artist-summary">Introduction across both columns.</p><p class="artist-holdings">소장 앨범 10장</p></div></div></section></main></body></html>');return;}
  if(!req.url.startsWith('/releases/'+release+'/')||req.url.includes('..'))throw Error('path');
  res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');let bytes;try{bytes=await readFile('out'+req.url);}catch(error){if(!req.url.endsWith('.css'))throw error;bytes=await readFile('out/'+req.url.split('/').pop());}res.end(bytes);
 }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
try{
 for(const width of [360,390,1280])for(const reverse of [false,true]){
  const page=await browser.newPage({viewport:{width,height:900}});
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());if(u.origin===origin)return route.continue();
   if(u.pathname.endsWith('-thumb.webp'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="24"><rect width="32" height="24" fill="red"/></svg>'});
   return route.abort();
  });
  await page.goto(origin);
  await page.evaluate(async({release,reverse})=>{
   const css=['style.css','theme.css','design-v2-tokens.css','design-v2.css',...(reverse?['artist-experience.css','artist-home.css']:['artist-home.css','artist-experience.css'])];
   for(const name of css)await new Promise((resolve,reject)=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/releases/'+release+'/'+name;link.onload=resolve;link.onerror=()=>reject(Error('stylesheet missing: '+name));document.head.append(link);});
   const {NAS_URL}=await import('/releases/'+release+'/config.js');
   const {mountArtistHomeImage}=await import('/releases/'+release+'/artist-image-core.js');
   window.fetch=async()=>Response.json({schema:1,profiles:{Derek:{thumb:'images/'+'a'.repeat(24)+'-thumb.webp',full:'images/'+'a'.repeat(24)+'-full.webp',full_dimensions:[800,600]}}});
   window.opened=0;window.edited=0;
   await mountArtistHomeImage({target:document.querySelector('.artist-portrait'),artistKey:'Derek',artistName:'Derek And The Dominos',manifestUrl:NAS_URL+'/v2/public/artist-profiles/profiles.json',assetBaseUrl:NAS_URL+'/v2/public/artist-profiles/',isAdmin:()=>true,onManage:()=>window.edited++,openViewer:()=>window.opened++});
  },{release,reverse});
  const data=await page.evaluate(()=>{
   const q=s=>document.querySelector(s),rect=s=>{const b=q(s).getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}};
   return {slot:rect('.artist-portrait'),photo:rect('.vr-ae-home-photo'),button:rect('.vr-ae-home-trigger'),title:rect('.artist-intro h1'),summary:rect('.artist-summary'),column:rect('.artist-portrait-column'),fit:getComputedStyle(q('.vr-ae-home-photo')).objectFit,natural:q('.vr-ae-home-photo').naturalWidth,state:q('.artist-portrait').dataset.photoState};
  });
  assert.equal(data.state,'ready');assert.equal(data.natural,32);
  assert.ok(Math.abs(data.photo.w-data.slot.w)<2,JSON.stringify(data));
  assert.ok(Math.abs(data.photo.h-data.slot.h)<2,JSON.stringify(data));
  if(width<=600){assert.ok(data.photo.w>100&&data.photo.h>=129,JSON.stringify(data));assert.equal(data.fit,'contain');assert.ok(data.title.x>=data.column.x+data.column.w);assert.ok(data.summary.y>=data.column.y+data.column.h-1);assert.ok(data.summary.w>data.column.w);}
  else{assert.equal(data.fit,'cover');assert.ok(Math.abs(data.photo.w-320)<2&&Math.abs(data.photo.h-320*2/3)<2,JSON.stringify(data));}
  await page.locator('.vr-ae-home-trigger').click();await page.locator('.vr-ae-manage').click();assert.deepEqual(await page.evaluate(()=>[window.opened,window.edited]),[1,1]);
  console.log('W14 mobile portrait geometry PASS',width,reverse,JSON.stringify(data));
  await page.close();
 }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
