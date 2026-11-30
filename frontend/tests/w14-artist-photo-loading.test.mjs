import test from 'node:test';
import assert from 'node:assert/strict';
import {NAS_URL} from '../dist/config.js';
import {loadArtistProfiles,invalidateArtistProfiles,previousArtistProfile,profileFor} from '../dist/artist-image-core.js';
const url=NAS_URL+'/v2/public/artist-profiles/profiles.json';
globalThis.window={location:new URL('https://example.test/')};
const entry={thumb:'images/'+'a'.repeat(24)+'-thumb.webp',full:'images/'+'a'.repeat(24)+'-full.webp'};
const ok=(profiles)=>({ok:true,json:async()=>({schema:1,profiles})});
test('transient failure retries and shares one in-flight request',async()=>{
 invalidateArtistProfiles(url);let calls=0;
 globalThis.fetch=async()=>{if(++calls===1)throw Error('offline');return ok({'10CM':entry});};
 const [a,b]=await Promise.all([loadArtistProfiles(url),loadArtistProfiles(url)]);
 assert.equal(calls,2);assert.equal(a,b);assert.ok(profileFor(a,'10CM'));
});
test('failed request is not cached and next request recovers',async()=>{
 invalidateArtistProfiles(url);let calls=0;
 globalThis.fetch=async()=>{calls++;return {ok:false,status:503};};
 await assert.rejects(loadArtistProfiles(url));assert.equal(calls,3);
 globalThis.fetch=async()=>{calls++;return ok({'2PM':entry});};
 assert.ok(profileFor(await loadArtistProfiles(url),'2PM'));assert.equal(calls,4);
});
test('authoritative removal cannot fall back to a static photograph',async()=>{
 invalidateArtistProfiles(url);globalThis.fetch=async()=>ok({'100%':entry});
 assert.ok(profileFor(await loadArtistProfiles(url),'100%'));
 invalidateArtistProfiles(url);globalThis.fetch=async()=>ok({});
 assert.equal(profileFor(await loadArtistProfiles(url),'100%'),null);
 assert.equal(await previousArtistProfile('100%'),null);
});
test('untrusted manifest origin is rejected before network request',async()=>{
 globalThis.fetch=async()=>{throw Error('unexpected_network');};
 await assert.rejects(loadArtistProfiles('https://untrusted.test/profiles.json'),/trusted_origin/);
});
