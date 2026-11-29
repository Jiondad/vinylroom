/** Existing OWNER token contract; no reads or writes before verified admin mount. */
const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
export function mountMasterIdentity({container,canManage,getAccessToken,base,fetcher=fetch}){
 if(!canManage?.())throw Error('관리자 권한이 필요합니다.');
 let disposed=false,epoch=0,busy=false,controller=new AbortController(),context=null,pending=null,writable=false;
 if(!document.querySelector('[data-master-identity-style]')){const style=document.createElement('link');style.rel='stylesheet';style.href=new URL('./artist-master-identity.css',import.meta.url).href;style.dataset.masterIdentityStyle='1';document.head.append(style);}
 const panel=el('section');panel.className='vr-master-identity';panel.setAttribute('aria-label','아티스트 신원 연결');
 const head=el('div');head.className='vr-admin-section-head';head.append(el('h2','아티스트 신원 연결'));
 const refresh=el('button','새로 조회');refresh.type='button';head.append(refresh);
 const hint=el('p','동일 이름은 자동 연결하지 않습니다. 실제로 같은 아티스트인 경우에만 연결하세요.');
 const status=el('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const list=el('div');list.className='vr-master-reviews';panel.append(head,hint,status,list);container.replaceChildren(panel);
 function check(){if(disposed||!canManage()){dispose();throw Error('관리자 권한을 확인하세요.');}}
 async function request(path,body){
  check();const token=await getAccessToken();check();
  const response=await fetcher(base+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal});check();
  const data=await response.json();if(!response.ok)throw Error(data.message||data.code||'신원 연결 요청 실패');return data;
 }
 function lock(on){busy=on;for(const n of panel.querySelectorAll('button,input,select'))n.disabled=on||(n.dataset.masterDecision==='1'&&(!writable||n.dataset.masterActive!=='1'));}
 async function decide(item,decision,target){
  if(busy)return;check();if(!writable||!item.active){status.textContent='현재 연결 결정을 저장할 수 없습니다.';return;}if(decision!=='defer'&&!target){status.textContent='기존 Master 아티스트를 먼저 선택하세요.';return;}
  // Preserve the same operation/body after uncertain transport failure. No hidden
  // automatic retry and no second confirmation dialog.
  const intent=JSON.stringify([item.review_id,decision,target,context]);
  if(!pending||pending.intent!==intent)pending={intent,body:{review_id:item.review_id,decision,target_id:target||null,context,operation_id:crypto.randomUUID()}};
  lock(true);status.textContent='처리 중…';
  try{const result=await request('identity-decision',pending.body);pending=null;status.textContent=result.state==='CONFIRMED'?'동일 아티스트로 연결했습니다.':result.state==='DECLINED'?'다른 아티스트로 기록했습니다.':'미확정 상태를 유지했습니다.';await load(true);}
  catch(error){if(!disposed)status.textContent=error.message;}
  finally{if(!disposed)lock(false);}
 }
 function draw(items){
  list.replaceChildren();if(!items.length){list.append(el('p','확인할 미확정 연결이 없습니다.'));return;}
  for(const item of items){
   const card=el('article');card.className='vr-master-review';
   card.append(el('h3',item.name||item.catalog_key),el('p',(item.state==='deferred'?'미확정 유지':'신원 확인 필요')+' · '+(item.active?'보유 앨범 있음':'현재 보유 앨범 없음')));
   const key=el('small',item.catalog_key);card.append(key);
   const row=el('div');row.className='vr-master-search';const label=el('label','기존 Master 검색');
   const query=el('input');query.type='search';query.maxLength=100;query.value=item.name||'';label.append(query);
   const search=el('button','검색');search.type='button';const select=el('select');select.setAttribute('aria-label',(item.name||item.catalog_key)+' 연결할 Master');select.append(new Option('검색 후 아티스트 선택',''));
   let searchVersion=0;
   search.onclick=async()=>{const v=++searchVersion;search.disabled=true;try{const data=await request('identity-search?review_id='+item.review_id+'&q='+encodeURIComponent(query.value));if(disposed||v!==searchVersion)return;select.replaceChildren(new Option('아티스트 선택',''));for(const found of data.items){const option=new Option(found.name+' · '+(found.kind==='group'?'그룹':found.kind==='person'?'솔로':'유형 미확인')+' · '+found.id,found.id);select.append(option);}status.textContent=data.items.length?'검색 결과에서 정확한 대상을 선택하세요.':'검색 결과가 없습니다. 미확정 상태로 둘 수 있습니다.';}catch(error){if(!disposed)status.textContent=error.message;}finally{if(!disposed)search.disabled=false;}};
   row.append(label,search,select);card.append(row);
   const actions=el('div');actions.className='vr-master-actions';
   for(const [decision,title] of [['confirm','동일 아티스트 연결'],['reject','다른 아티스트'],['defer','미확정 유지']]){const b=el('button',title);b.type='button';b.dataset.masterDecision='1';b.dataset.masterActive=item.active?'1':'0';b.disabled=busy||!item.active||!writable;b.onclick=()=>void decide(item,decision,select.value);actions.append(b);}
   card.append(actions);list.append(card);
  }
 }
 async function load(keepMessage=false){
  const version=++epoch;refresh.disabled=true;
  if(!keepMessage)status.textContent='미확정 연결 조회 중…';
  try{const caps=await request('capabilities');if(!caps.master_identity_review)throw Error('NAS 신원 확인 연결이 아직 비활성화되어 있습니다.');writable=caps.master_identity_write===true;const data=await request('identity-reviews');if(disposed||version!==epoch)return;context=data.context;draw(data.items.map(x=>({...x,review_id:x.review_id??x.id})));if(!keepMessage)status.textContent=data.items.length+'건 표시'+(writable?'':' · 조회 전용: NAS 쓰기 연결 필요');}
  catch(error){if(!disposed&&version===epoch){list.replaceChildren();status.textContent=error.message;}}
  finally{if(!disposed)refresh.disabled=false;}
 }
 function dispose(){if(disposed)return;disposed=true;epoch++;controller.abort();container.replaceChildren();}
 refresh.onclick=()=>void load();void load();return {dispose,refresh:()=>load()};
}
