/** W19 navigation adapter, based on qualified W19-05 candidate.
 * Explicit opt-in; no legacy fallback for a known split. */
export let W19_UI_ENABLED=false;
export function setIdentityMode(mode){W19_UI_ENABLED=mode==='ready';}
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const hash=/^[0-9a-f]{64}$/;
const exactText=(value,max=250)=>typeof value==='string'&&value.trim()&&value.length<=max&&!/[\u0000-\u001f]/.test(value);
const validId=value=>typeof value==='string'&&uuid.test(value);
function check(ok,code){if(!ok)throw Error(code);}
export function targetForRow(row){
 check(row&&exactText(row.name),'invalid_artist_row');
 if(!Object.hasOwn(row,'master_artist_id')){check(!Object.hasOwn(row,'catalog_key')&&!Object.hasOwn(row,'identity_pending'),'partial_identity');return {kind:'legacy',name:row.name};}
 check(exactText(row.catalog_key)&&exactText(row.qualifier,100),'invalid_split_row');
 if(row.master_artist_id===null){check(row.identity_pending===true,'invalid_pending_row');return {kind:'split',name:row.name,catalog_key:row.catalog_key,master_artist_id:'unconfirmed',qualifier:row.qualifier};}
 check(validId(row.master_artist_id)&&row.identity_pending!==true,'invalid_identity');
 return {kind:'split',name:row.name,catalog_key:row.catalog_key,master_artist_id:row.master_artist_id,qualifier:row.qualifier};
}
export function selectionKey(target){return target.kind==='legacy'?JSON.stringify(['legacy',target.name]):JSON.stringify(['split',target.catalog_key,target.master_artist_id]);}
export function displayLabel(target){return target.kind==='legacy'?target.name:target.name+' · '+target.qualifier;}
export function legacyProfileAllowed(target){return target.kind==='legacy';}
export function readHistory(value){
 if(value?.kind==='legacy')return targetForRow({name:value.name});
 check(value?.kind==='split','invalid_history');
 return targetForRow({name:value.name,catalog_key:value.catalog_key,master_artist_id:value.master_artist_id==='unconfirmed'?null:value.master_artist_id,qualifier:value.qualifier,identity_pending:value.master_artist_id==='unconfirmed'});
}
export function restoreIdentity(value,name,view){
 if(value==null)return null;
 const t=readHistory(value);
 check(t.kind==='split'&&t.name===name&&view==='library','invalid_identity_history');
 return t;
}
export function createIdentityNavigation({get,enabled=false}){
 check(typeof get==='function','catalog_get_required');
 const fetch=(params,signal)=>get('/v2/albums?'+new URLSearchParams(params),{signal});
 const active=()=>typeof enabled==='function'?enabled()===true:enabled===true;
 const requireEnabled=()=>check(active(),'w19_not_enabled');
 async function directory(target,signal){
  requireEnabled();const raw=await fetch({w19:'directory',...(target.kind==='split'?{catalog_key:target.catalog_key}:{artist:target.name})},signal);
  if(raw?.state==='LEGACY_UNSPLIT'){check(target.kind==='legacy','split_scope_changed');return {kind:'legacy',name:target.name};}
  check(raw?.state==='SPLIT'&&exactText(raw.name)&&raw.name===target.name&&exactText(raw.catalog_key)&&hash.test(raw.token||'')&&Array.isArray(raw.groups),'invalid_directory');
  const options=raw.groups.filter(r=>r.count>0).map(r=>targetForRow({...r,catalog_key:raw.catalog_key}));
  if(raw.unconfirmed?.count>0)options.push(targetForRow({name:raw.name,catalog_key:raw.catalog_key,master_artist_id:null,identity_pending:true,qualifier:'미확정'}));
  check(new Set(options.map(selectionKey)).size===options.length,'duplicate_identity');
  const info=new Map(raw.groups.map(r=>[r.master_artist_id,r]));info.set('unconfirmed',raw.unconfirmed);
  return {kind:'choices',options,token:raw.token,info};
 }
 async function list(filters={},signal){
  requireEnabled();const params={w19:'index'};for(const k of ['page','q','letter','artist'])if(filters[k]!==undefined&&filters[k]!=='')params[k]=String(filters[k]);
  const raw=await fetch(params,signal);check(raw?.view==='artists'&&Array.isArray(raw.items)&&Number.isSafeInteger(raw.total)&&Number.isSafeInteger(raw.pages),'invalid_artist_index');
  const items=raw.items.map(row=>({...row,identityTarget:targetForRow(row)}));
  check(new Set(items.map(r=>selectionKey(r.identityTarget))).size===items.length,'duplicate_identity');
  return {...raw,items};
 }
 async function fromName(name,signal){const target=targetForRow({name});if(!active())return target;return directory(target,signal);}
 async function fromAlbum(id,name,signal){
  const legacy=targetForRow({name});if(!active())return legacy;check(validId(id),'invalid_album');
  const r=await fetch({w19:'resolve',album_id:id},signal);
  if(r?.state==='LEGACY_UNSPLIT')return legacy;
  if(r?.state==='IDENTITY_REVIEW_REQUIRED')return {kind:'review',name,album_id:id};
  check(r?.state==='SPLIT_IDENTITY'&&r.identity?.name===name&&validId(r.identity.master_artist_id),'invalid_album_identity');
  return targetForRow({...r.identity,catalog_key:r.catalog_key});
 }
 async function albums(input,filters={},signal){
  const target=readHistory(input);check(target.kind==='split','split_required');requireEnabled();
  const d=await directory(target,signal);check(d.kind==='choices'&&d.options.some(t=>selectionKey(t)===selectionKey(target)),'identity_scope_changed');
  const selected=d.options.find(t=>selectionKey(t)===selectionKey(target));
  check(selected.qualifier===target.qualifier,'identity_label_changed');
  const params={w19:'albums',catalog_key:target.catalog_key,master_artist_id:target.master_artist_id,token:d.token};
  for(const k of ['page','sort','group','category','q','genre','format'])if(filters[k]!==undefined&&filters[k]!=='')params[k]=String(filters[k]);
  const r=await fetch(params,signal);
  const id=target.master_artist_id==='unconfirmed'?null:target.master_artist_id;
  check(r?.state==='SPLIT_ALBUMS'&&r.catalog_key===target.catalog_key&&r.token===d.token&&Array.isArray(r.items)&&(id===null?r.identity===null:r.identity?.master_artist_id===id&&r.identity.name===target.name),'invalid_album_scope');
  for(const row of r.items){check(row.master_artist_id===id&&validId(row.id)&&row.artist===target.name,'foreign_album');for(const child of row.work_members||[])check(child.master_artist_id===id&&validId(child.id)&&child.artist===target.name,'foreign_work_member');}
  const info=d.info.get(target.master_artist_id);
  check(info&&Number.isSafeInteger(info.count)&&info.count===r.identity_holdings_total,'invalid_identity_count');
  return {...r,identityInfo:{name:target.name,count:info.count,genre:typeof info.genre==='string'?info.genre:'',category_counts:r.category_counts,category_unmapped_count:r.category_unmapped_count}};
 }
 return {list,fromName,fromAlbum,albums};
}
