import test from 'node:test';
import assert from 'node:assert/strict';
import {relationshipPhotoMasterId,relationshipPhotoRequest,normalizeRelated} from '../dist/artist-relationship-links.js';
import {normalizeMembers} from '../dist/artist-members.js';
const id='12345678-1234-4234-8234-123456789abc';
const target={name:'Ric Grech',master_artist_id:id};
test('Master photo set and clear carry exact saved UUID',()=>{
 for(const kind of ['members','related_artists'])for(const file of [{},null]){
  const body=relationshipPhotoRequest(kind,target,file,true);
  assert.deepEqual(body,{action:file?'relationship_photo_set':'relationship_photo_clear',relationship_kind:kind,relationship_name:target.name,master_artist_id:id});
 }
});
test('missing, invalid and linked IDs cannot produce Master writes',()=>{
 for(const row of [{name:'Ric Grech'},{...target,master_artist_id:'invalid'},{...target,catalog_target:{name:'Ric Grech',key:'ric'}}]){
  assert.equal(relationshipPhotoMasterId(row),null);
  assert.throws(()=>relationshipPhotoRequest('members',row,{},true));
 }
});
test('legacy mode keeps legacy request shape',()=>{
 assert.deepEqual(relationshipPhotoRequest('members',{name:'Ric Grech'},null,false),{action:'relationship_photo_clear',relationship_kind:'members',relationship_name:'Ric Grech'});
});
test('ordinary relationship drafts never persist public photo UUID or paths',()=>{
 const row={...target,photo_thumb:'images/'+'a'.repeat(24)+'-thumb.webp'};
 assert.deepEqual(normalizeRelated([{...row,label:'member'}]),[{name:target.name,label:'member'}]);
 assert.deepEqual(normalizeMembers([{...row,roles:'Bass',status:'final',periods:[]}]),[{name:target.name,roles:'Bass',status:'final',periods:[]}]);
});
