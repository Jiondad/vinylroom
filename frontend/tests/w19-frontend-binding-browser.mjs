import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
const release=(await readFile('out/index.html','utf8')).match(/releases\/([^/"]+)\/entry\.js/)[1];
const server=createServer(async(req,res)=>{
 try{
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main><div id="artists"><div data-artist-gallery-tools></div><div data-artist-gallery-list></div></div><div id="home"></div></main></body></html>');return;}
  if(!req.url.startsWith('/releases/'+release+'/')||req.url.includes('..'))throw Error('path');
  res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');
  res.end(await readFile('out'+req.url));
 }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:900}});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(origin);
  await page.evaluate(async release=>{
   const a='6f646aec-0cd1-5c92-be8d-97aec3f77e9e',b='12345678-1234-4234-8234-123456789abc';
   const root='/releases/'+release+'/';
   const {targetForRow}=await import(root+'artist-identity-navigation.js');
   const {mountArtistGallery}=await import(root+'artist-gallery-integration.js');
   const {mountArtistHome}=await import(root+'artist-home.js');
   const row=(master_artist_id,qualifier,count,genre)=>({name:'John Williams',catalog_key:'john williams',master_artist_id,qualifier,count,genre});
   const rows=[row(a,'Classical Guitarist',8,'Classical'),row(b,'Film Composer',3,'Score')].map(r=>({...r,identityTarget:targetForRow(r)}));
   window.profileReads=0;window.manifestReads=0;window.opened=[];
   window.fetch=async url=>{
    if(String(url).includes('profiles.json')){window.manifestReads++;return Response.json({schema:1,profiles:{'John Williams':{thumb:'images/'+'a'.repeat(24)+'-thumb.webp',full:'images/'+'a'.repeat(24)+'-full.webp'}}});}
    if(String(url).includes('/profile?')){window.profileReads++;return Response.json({name:'John Williams',introduction:'LEGACY PROFILE MUST NOT LEAK'});}
    throw Error('unexpected request');
   };
   const open=async t=>{
    window.opened.push(t.master_artist_id);
    const r=rows.find(x=>x.master_artist_id===t.master_artist_id);
    await mountArtistHome(document.querySelector('#home'),{name:r.name,identityContext:t,total:r.count,loadArtistInfo:async()=>r});
   };
   const gallery=mountArtistGallery(document.querySelector('#artists'),rows,open,null);
   await gallery.setView('grid');
  },release);
  await page.locator('.vr-ae-card').nth(0).locator('.vr-ae-card-name').click();
  await page.locator('#home .artist-main-genre').filter({hasText:'Classical'}).waitFor();
  assert.equal(await page.locator('#home .artist-holdings').textContent(),'소장 앨범 8장');
  assert.equal(await page.locator('#home .w19-qualifier').textContent(),'Classical Guitarist');
  await page.locator('.vr-ae-card').nth(1).locator('.vr-ae-card-name').click();
  await page.locator('#home .artist-main-genre').filter({hasText:'Score'}).waitFor();
  assert.equal(await page.locator('#home .artist-holdings').textContent(),'소장 앨범 3장');
  assert.equal(await page.locator('#home .w19-qualifier').textContent(),'Film Composer');
  assert.equal(await page.locator('#home .vr-ae-manage').count(),0);
  assert.equal(await page.locator('#home .artist-summary').count(),0);
  assert.equal(await page.locator('.vr-ae-card img').count(),0);
  assert.deepEqual(await page.evaluate(()=>window.opened),['6f646aec-0cd1-5c92-be8d-97aec3f77e9e','12345678-1234-4234-8234-123456789abc']);
  assert.equal(await page.evaluate(()=>window.profileReads),0);
  assert.ok(await page.evaluate(()=>window.manifestReads)>0);
  console.log('W19 isolated production components PASS',width);
  await page.close();
 }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
