import test from 'node:test';
import assert from 'node:assert/strict';
import {W19_UI_ENABLED,createIdentityNavigation,targetForRow,restoreIdentity} from '../dist/artist-identity-navigation.js';
import {navigationSnapshot} from '../dist/navigation-history.js';
const a='6f646aec-0cd1-5c92-be8d-97aec3f77e9e',b='12345678-1234-4234-8234-123456789abc',album='241faf34-e422-4621-bac3-22f6a51052d9',token='a'.repeat(64);
const row=(id,qualifier,count,genre)=>({name:'John Williams',master_artist_id:id,catalog_key:'john williams',qualifier,count,genre});
const g=row(a,'Classical Guitarist',8,'Classical'),f=row(b,'Film Composer',3,'Score');
const scope=targetForRow(g);
test('OFF makes no request and legacy history shape unchanged',async()=>{
 assert.equal(W19_UI_ENABLED,false);
 const nav=createIdentityNavigation({get:()=>{throw Error('unexpected network')}});
 assert.deepEqual(await nav.fromName('John Williams'),{kind:'legacy',name:'John Williams'});
 assert.equal(Object.hasOwn(navigationSnapshot({view:'library',artist:'John Williams'}),'artistIdentity'),false);
});
test('history stores exact identity and rejects mismatched artist or view',()=>{
 const state=navigationSnapshot({view:'library',artist:scope.name,artistIdentity:scope,artistGroup:'work'});
 assert.deepEqual(state.artistIdentity,scope);assert.equal(state.artistGroup,'work');
 assert.throws(()=>restoreIdentity(scope,'Other','library'));
 assert.throws(()=>restoreIdentity(scope,scope.name,'home'));
});
test('directory counts and genre stay scoped even under filtered album response',async()=>{
 const requests=[];
 const nav=createIdentityNavigation({enabled:true,get:async url=>{
  const p=new URL(url,'https://fixture.invalid').searchParams;requests.push(p);
  if(p.get('w19')==='directory')return {state:'SPLIT',name:g.name,catalog_key:g.catalog_key,token,groups:[g,f],unconfirmed:{count:0}};
  return {state:'SPLIT_ALBUMS',catalog_key:g.catalog_key,token,identity:g,items:[{id:album,artist:g.name,master_artist_id:a}],identity_holdings_total:8,total:1,category_counts:{Studio:8},category_unmapped_count:0};
 }});
 const res=await nav.albums(scope,{category:'Studio',sort:'recent',group:'work',page:2});
 assert.equal(res.identityInfo.count,8);assert.equal(res.identityInfo.genre,'Classical');assert.equal(res.total,1);
 assert.equal(requests[1].get('master_artist_id'),a);assert.equal(requests[1].get('page'),'2');assert.equal(requests[1].get('category'),'Studio');
});
test('duplicate identity rows are rejected before rendering',async()=>{
 const nav=createIdentityNavigation({enabled:true,get:async()=>({view:'artists',items:[g,g],total:2,pages:1})});
 await assert.rejects(nav.list(),/duplicate_identity/);
});
test('changed qualifier refuses stale history target before album fetch',async()=>{
 let calls=0;const nav=createIdentityNavigation({enabled:true,get:async()=>{calls++;return {state:'SPLIT',name:g.name,catalog_key:g.catalog_key,token,groups:[{...g,qualifier:'New label'},f],unconfirmed:{count:0}}}});
 await assert.rejects(nav.albums(scope),/identity_label_changed/);assert.equal(calls,1);
});
