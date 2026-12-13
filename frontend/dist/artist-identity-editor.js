/** W19 explicit editor. No direct fetch, no legacy writes. Host supplies existing
 * OWNER request and lifecycle. An uncertain POST is retried only with exact body. */
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const sha=/^[0-9a-f]{64}$/;
const id=v=>typeof v==='string'&&uuid.test(v);
const check=(ok,message)=>{if(!ok)throw Error(message);};
const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const btn=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
function option(value,label){const o=el('option',label);o.value=value;return o;}
const label=(title,control)=>{const l=el('label',title);l.append(control);return l;};
const url=(op,params)=>'/v2/artist-profiles/'+op+'?'+new URLSearchParams(params);
const selector=t=>({catalog_key:t.catalog_key,master_artist_id:t.master_artist_id});
export function splitRequest(state,identities,assignments,operation_id){
 check(sha.test(state.token)&&id(operation_id),'분리 요청 정보를 확인하세요.');
 check(identities.length>=2&&identities.length<=30,'아티스트를 2~30명 지정하세요.');
 const labels=new Set(),ids=new Set();
 for(const i of identities){
  const normalized=i.qualifier.trim().normalize('NFC').toLowerCase();
  check(id(i.id)&&typeof i.create==='boolean'&&normalized&&i.qualifier.length<=100&&!ids.has(i.id)&&!labels.has(normalized),'구분명과 아티스트를 확인하세요.');
  labels.add(normalized);ids.add(i.id);
 }
 check(ids.has(state.legacy_owner)||state.identities.length>0,'기존 Master를 보존해야 합니다.');
 check(state.identities.every(i=>identities.some(x=>x.id===i[0]&&x.create===false&&x.qualifier===i[1])),'기존 신원과 구분명을 유지하세요.');
 check(state.albums.length===Object.keys(assignments).length&&state.albums.every(a=>Object.hasOwn(assignments,a.id)&&(assignments[a.id]===null||ids.has(assignments[a.id]))),'모든 앨범을 지정하거나 미확정으로 선택하세요.');
 return {operation_id,token:state.token,identities:identities.map(i=>({id:i.id,create:i.create,qualifier:i.qualifier.trim()})),assignments:{...assignments}};
}
export function validatePreview(p,name,key){
 check(p?.name===name&&typeof p.key==='string'&&p.key&&(!key||p.key===key)&&sha.test(p.token)&&id(p.legacy_owner)&&Array.isArray(p.identities)&&Array.isArray(p.assignments)&&Array.isArray(p.albums)&&Array.isArray(p.candidates),'분리 조회 범위를 확인할 수 없습니다.');
 check(p.albums.length>0&&p.albums.length<=500&&p.albums.every(a=>id(a.id)&&a.name===name&&a.key===p.key)&&new Set(p.albums.map(a=>a.id)).size===p.albums.length,'앨범 범위가 변경되었습니다.');
 check(p.identities.every(i=>Array.isArray(i)&&id(i[0])&&typeof i[1]==='string'&&i[2]===name&&i[3]===0),'기존 신원 확인이 필요합니다.');
 return p;
}
export function validateProfile(p,t,privateRead=false){
 check(p?.state==='W19_PROFILE'&&p.name===t.name&&p.catalog_key===t.catalog_key&&p.master_artist_id===t.master_artist_id&&p.qualifier===t.qualifier&&typeof p.introduction==='string'&&typeof p.photo_available==='boolean'&&['unknown','person','group'].includes(p.artist_kind)&&Array.isArray(p.members)&&Array.isArray(p.related_artists)&&(!privateRead||sha.test(p.token)),'독립 프로필 응답을 확인하세요.');
 return p;
}
export function initialSplitAssignments(p,identities,writable){
 const assigned=Object.fromEntries(p.assignments),assignments={};
 for(const a of p.albums){
  if(Object.hasOwn(assigned,a.id)){
   if(assigned[a.id]===null||identities.some(x=>x.id===assigned[a.id]))assignments[a.id]=assigned[a.id];
  }else if(writable&&p.identities.length===0)assignments[a.id]=p.legacy_owner;
 }
 return assignments;
}
export function mountIdentityEditor(host,{name,target=null,request,allowed,onSaved=()=>{}}){
 const root=el('section');root.className='w19-editor';const tabs=el('div');tabs.className='artist-editor-tabs';const content=el('div'),message=el('p');message.setAttribute('role','status');root.append(tabs,content,message);host.replaceChildren(root);
 let disposed=false,busy=false,pending=null,version=0,mode='',state=null,splitDirty=false,profileDirty=false;
 const controller=new AbortController();
 const live=()=>!disposed&&root.isConnected&&allowed();
 function verify(){check(live(),'관리자 권한 또는 편집 화면을 확인하세요.');}
 function locked(){return busy||pending!==null;}
 function lock(on){
  busy=on;for(const n of root.querySelectorAll('button,input,select,textarea'))n.disabled=on||n.dataset.fixed==='1'||(pending!==null&&n.dataset.retry!=='1')||(n.dataset.retry==='1'&&!pending);
 }
 function note(s){if(live())message.textContent=s;}
 async function get(op,params){verify();const r=await request(url(op,params),{admin:true,signal:controller.signal});verify();return r;}
 // Do not abort a POST during a normal close; if session is lost, no new request is sent.
 async function send(path,body,accept){
  verify();if(busy)return;check(!pending,'이전 저장 요청의 결과를 먼저 확인하세요.');
  pending={path,body:JSON.stringify(body),accept};await replay();
 }
 async function replay(){
  if(!pending||busy)return;verify();const operation=pending;lock(true);note('저장 중…');
  try{
   const body=JSON.parse(operation.body);
   const r=await request(operation.path,{admin:true,body});
   verify();check(r?.operation_id===body.operation_id,'저장 응답 확인 실패');
   // The same body is kept until the response passes identity validation.
   await operation.accept(r);pending=null;
   note('저장 완료');
  }catch(error){if(live())note('저장 결과 확인 필요: '+error.message+' · 동일 요청 재시도 또는 닫기 후 재조회');}
  finally{if(live())lock(false);}
 }
 const retry=btn('동일 요청 재시도',()=>void replay().catch(e=>note(e.message)));retry.dataset.retry='1';root.append(retry);
 const tab=(text,which)=>btn(text,()=>void open(which));
 tabs.append(tab('앨범 분리','split'));if(target&&id(target.master_artist_id))tabs.prepend(tab('독립 프로필','profile'));
 async function open(which){
  if(!live()||locked())return;
  if((splitDirty||profileDirty)&&!window.confirm('저장하지 않은 변경을 취소하고 조회할까요?'))return;
  const v=++version;mode=which;splitDirty=profileDirty=false;content.replaceChildren(el('p','조회 중…'));note('');
  lock(true);
  try{
   if(which==='split'){
    const p=await get('identity-split-preview',target?{catalog_key:target.catalog_key}:{artist:name});
    if(v===version){state=validatePreview(p,name,target?.catalog_key);drawSplit(state);}
   }else{
    const p=validateProfile(await get('identity-profile',selector(target)),target,true);
    if(v===version){state=p;drawProfile(p);}
   }
  }catch(e){if(v===version&&live()){content.replaceChildren();note(e.message);}}
  finally{if(v===version&&live())lock(false);}
 }
 function drawSplit(p){
  const identities=p.identities.map(([id,qualifier])=>({id,qualifier,create:false,fixed:true}));
  if(!identities.length)identities.push({id:p.legacy_owner,qualifier:'',create:false,fixed:true,first:true});
  const edit=el('div'),heading=el('p','정식 이름은 유지하며, 각 앨범을 명시적으로 배정합니다. 기존 프로필과 음원은 삭제하지 않습니다.');
  const owner=p.candidates.find(c=>c.id===p.legacy_owner);
  const blocked=!p.identities.length&&(!owner||owner.has_introduction||owner.has_photo||owner.relationship_count||owner.kind!=='unknown');
  const writable=p.writable===true&&!blocked;
  const assignments=initialSplitAssignments(p,identities,writable);
  if(writable&&!p.identities.length)heading.textContent+=' 최초 분리는 기존 아티스트에 기본 배정됩니다. 분리할 앨범만 변경하세요. 저장 전에는 초안입니다.';
  const displayQualifier=i=>i.qualifier||(i.first?'기존 아티스트':'구분명 미입력');
  if(blocked)heading.textContent+=' 기존 프로필 소유자 확인이 필요하여 첫 분리 저장은 보류됩니다.';
  function render(){
   edit.replaceChildren(heading);
   const groups=el('fieldset');groups.append(el('legend','아티스트 구분'));
   for(const item of identities){
    const row=el('div');row.className='w19-editor-row';
    const input=el('input');input.value=item.qualifier;input.maxLength=100;input.placeholder='구분명';input.setAttribute('aria-label','구분명 '+item.id);
    if(item.fixed&&!item.first)input.dataset.fixed='1';
    input.oninput=()=>{item.qualifier=input.value;splitDirty=true;for(const o of edit.querySelectorAll('select[data-w19-album] option'))if(o.value===item.id)o.textContent=displayQualifier(item);counts();};
    row.append(el('small',item.create?'신규 UUID':item.id===p.legacy_owner?'기존 Master 유지':'기존 신원'),input);
    if(!item.fixed)row.append(btn('초안에서 제외',()=>{identities.splice(identities.indexOf(item),1);for(const k of Object.keys(assignments))if(assignments[k]===item.id)delete assignments[k];splitDirty=true;render();}));
    groups.append(row);
   }
   groups.append(btn('신규 아티스트 추가',()=>{if(identities.length>=30)return;identities.push({id:crypto.randomUUID(),qualifier:'',create:true});splitDirty=true;render();}));
   const available=p.candidates.filter(c=>!identities.some(i=>i.id===c.id)&&c.kind==='unknown'&&!c.has_introduction&&!c.has_photo&&!c.relationship_count);
   if(available.length){const select=el('select');select.append(option('','기존 Master 선택'),...available.map(c=>option(c.id,c.name+' · '+c.id)));groups.append(select,btn('기존 Master 추가',()=>{if(!select.value||identities.length>=30)return;identities.push({id:select.value,qualifier:'',create:false});splitDirty=true;render();}));}
   const albums=el('fieldset');albums.append(el('legend','앨범별 배정 · '+p.albums.length+'장'));
   const count=el('p');function counts(){count.textContent=identities.map(i=>displayQualifier(i)+' '+Object.values(assignments).filter(v=>v===i.id).length+'장').join(' · ')+' · 미확정 '+Object.values(assignments).filter(v=>v===null).length+'장 · 미선택 '+(p.albums.length-Object.keys(assignments).length)+'장';}albums.append(count);
   for(const a of p.albums){
    const row=el('div');row.className='w19-editor-row';const title=el('span',a.title||a.id),detail=el('small',[a.genre,a.path].filter(Boolean).join(' · '));title.append(detail);
    const select=el('select');select.dataset.w19Album=a.id;select.setAttribute('aria-label',(a.title||a.id)+' 배정');select.append(option('','선택 필요'),option('pending','미확정'),...identities.map(i=>option(i.id,displayQualifier(i))));
    select.value=Object.hasOwn(assignments,a.id)?assignments[a.id]??'pending':'';
    select.onchange=()=>{if(!select.value)delete assignments[a.id];else assignments[a.id]=select.value==='pending'?null:select.value;splitDirty=true;counts();};
    row.append(title,select);albums.append(row);
   }counts();
   const save=btn('분리 저장',()=>{try{
    const body=splitRequest(p,identities,assignments,crypto.randomUUID());
    if(!window.confirm('현재 앨범 '+p.albums.length+'장의 배정을 저장할까요?\n'+count.textContent))return;
    void send(url('identity-split-apply',{catalog_key:p.key}),body,r=>{validatePreview(r,name,p.key);splitDirty=false;state=r;drawSplit(r);onSaved('split',r);}).catch(e=>note(e.message));
   }catch(e){note(e.message);}});
   if(!writable)save.dataset.fixed='1';
   edit.append(groups);
   // Historical assignments are only a draft; the ordinary CAS save stays authoritative.
   const history=Array.isArray(p.assignment_history)?p.assignment_history.filter(v=>id(v.operation_id)&&v.assignments&&typeof v.assignments==='object'&&!Array.isArray(v.assignments)):[];
   if(history.length){
    const recovery=el('fieldset');recovery.append(el('legend','이전 앨범 배정 불러오기'));
    const versions=el('select');versions.setAttribute('aria-label','이전 앨범 배정 버전');
    versions.append(option('','이력 선택'),...history.map((v,i)=>option(v.operation_id,'이전 배정 '+(i+1)+' · '+v.operation_id.slice(0,8))));
    const choices=el('div');let picked=new Map(),values=new Map();
    const refresh=()=>{
     choices.replaceChildren();picked=new Map();values=new Map();
     const v=history.find(x=>x.operation_id===versions.value);if(!v)return;
     for(const a of p.albums){
      if(!Object.hasOwn(v.assignments,a.id))continue;
      const dest=v.assignments[a.id],identity=identities.find(x=>x.id===dest&&!x.create);
      if(dest!==null&&!identity)continue;
      if(Object.hasOwn(assignments,a.id)&&assignments[a.id]===dest)continue;
      const box=el('input');box.type='checkbox';picked.set(a.id,box);values.set(a.id,dest);
      choices.append(label((a.title||a.id)+' → '+(identity?.qualifier||'미확정'),box));
     }
     if(!picked.size)choices.append(el('p','현재 초안과 다른 복원 가능 배정이 없습니다.'));
    };
    versions.onchange=refresh;
    recovery.append(versions,choices,btn('선택 배정을 초안에 반영',()=>{
     const selected=[...picked].filter(([,box])=>box.checked);
     if(!selected.length){note('복원할 앨범을 선택하세요.');return;}
     for(const [aid] of selected)assignments[aid]=values.get(aid);
     splitDirty=true;render();note('선택한 배정을 초안에 반영했습니다. 분리 저장 전에는 운영 데이터가 변경되지 않습니다.');
    }));
    edit.append(recovery);
   }
   edit.append(albums,save);
   // Read-only preview is non-editable, except the separate navigation buttons.
   if(!writable)for(const n of edit.querySelectorAll('button,input,select'))n.dataset.fixed='1';
   lock(false);
  }
  content.replaceChildren(edit);render();
 }
 function drawProfile(p){
  const panel=el('div'),kind=el('select');for(const [v,n] of [['unknown','미확인'],['person','솔로'],['group','그룹']])kind.append(option(v,n));kind.value=p.artist_kind;
  const intro=el('textarea');intro.rows=5;intro.maxLength=20000;intro.value=p.introduction;
  const save=(action,value)=>{try{if(profileDirty&&!window.confirm('선택한 항목만 저장합니다. 다른 미저장 변경사항은 재조회됩니다. 계속할까요?'))return;void send(url('identity-profile-apply',selector(target)),{operation_id:crypto.randomUUID(),token:p.token,action,value},r=>{state=validateProfile(r,target,true);profileDirty=false;drawProfile(state);onSaved('profile',state);}).catch(e=>note(e.message));}catch(e){note(e.message);}};
  intro.oninput=kind.onchange=()=>{profileDirty=true;};
  panel.append(el('p',p.name+' · '+p.qualifier),label('소개',intro),btn('소개 저장',()=>save('introduction',intro.value)),label('유형',kind),btn('유형 저장',()=>save('artist_kind',kind.value)));
  const file=el('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';file.setAttribute('aria-label','독립 사진 선택');file.onchange=()=>{profileDirty=true;};
  panel.append(el('p',p.photo_available?'사진 등록됨':'사진 없음'),file,btn('사진 저장',async()=>{
   if(locked())return;try{
    const picked=file.files?.[0];check(picked&&['image/jpeg','image/png','image/webp'].includes(picked.type)&&picked.size>0&&picked.size<=25000000,'JPEG·PNG·WebP 25MB 이하를 선택하세요.');
    lock(true);const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(picked);});verify();lock(false);save('photo_set',data);
   }catch(e){if(live()){lock(false);note(e.message);}}
  }),btn('사진 연결 해제',()=>{if(window.confirm('사진 연결만 해제하고 원본은 보존할까요?'))save('photo_clear',null);}));
  for(const relation of ['related_artists',...(p.artist_kind==='group'?['members']:[])]){
   const field=el('fieldset');field.append(el('legend',relation==='members'?'그룹 멤버':'관련 아티스트'));
   const rows=p[relation].map(r=>({...r,target_id:r.master_artist_id})),list=el('div'),q=el('input'),results=el('select');
   q.placeholder='Master 아티스트 검색';q.setAttribute('aria-label',relation+' 검색');results.append(option('','검색 결과 선택'));
   let found=[];
   function draw(){
    list.replaceChildren();for(const row of rows){
     const wrap=el('div');wrap.className='w19-editor-row';wrap.append(el('span',row.name+' · '+row.target_id));
     const input=el('input');input.maxLength=150;input.value=relation==='members'?row.roles||'':row.label||'';input.setAttribute('aria-label',relation==='members'?'담당 파트':'관계 구분');input.oninput=()=>{row[relation==='members'?'roles':'label']=input.value;profileDirty=true;};wrap.append(input);
     if(relation==='members'){
      const status=el('select');status.append(option('current','현재'),option('former','이전'),option('final','최종'));status.value=row.status;status.onchange=()=>{row.status=status.value;profileDirty=true;};
      const periods=el('input');periods.value=(row.periods||[]).map(x=>x.begin+'-'+x.end).join(',');periods.placeholder='1980-1985,1990-';periods.setAttribute('aria-label','활동 기간');
      periods.onchange=()=>{row.periods=periods.value.trim()?periods.value.split(',').map(s=>{const [begin='',end='']=s.trim().split('-');return {begin,end};}):[];profileDirty=true;};wrap.append(status,periods);
     }
     wrap.append(btn('연결 제외',()=>{rows.splice(rows.indexOf(row),1);profileDirty=true;draw();}));list.append(wrap);
    }
   }
   field.append(list,q,btn('검색',async()=>{if(locked())return;try{lock(true);const r=await get('identity-target-search',{...selector(target),q:q.value.trim()});check(Array.isArray(r.items),'검색 응답 오류');found=r.items.filter(x=>id(x.id)&&typeof x.name==='string');results.replaceChildren(option('','선택'),...found.map(x=>option(x.id,x.name+' · '+x.id)));}catch(e){note(e.message);}finally{if(live())lock(false);}}),results,btn('연결 추가',()=>{const r=found.find(x=>x.id===results.value);if(!r||rows.some(x=>x.target_id===r.id))return;rows.push({name:r.name,target_id:r.id,roles:'',status:'current',periods:[],label:''});profileDirty=true;draw();}),btn('관계 저장',()=>save(relation,rows.map(r=>relation==='members'?{target_id:r.target_id,roles:r.roles,status:r.status,periods:r.periods}:{target_id:r.target_id,label:r.label}))));
   panel.append(field);draw();
  }
  // W19 selective restore: only the server-provided, same-UUID event summaries.
  const history=Array.isArray(p.restore_history)?p.restore_history.filter(v=>Number.isSafeInteger(v.seq)&&v.seq>0):[];
  if(history.length){
   const recovery=el('fieldset');recovery.append(el('legend','이전 프로필 선택 복원'));
   const versions=el('select');versions.setAttribute('aria-label','복원할 프로필 버전');
   versions.append(option('','이전 버전 선택'),...history.map(v=>option(String(v.seq),'#'+v.seq+' · '+(v.introduction_excerpt||'소개 없음')+' · '+(v.photo_available?'사진 있음':'사진 없음')+' · 멤버 '+v.members_count+' · 관련 '+v.related_count)));
   recovery.append(versions);
   const fields=new Map();
   for(const [key,name] of [['introduction','소개'],['artist_kind','유형'],['members','멤버'],['related_artists','관련 아티스트'],['photo','사진']]){
    const box=el('input');box.type='checkbox';fields.set(key,box);recovery.append(label(name,box));
   }
   recovery.append(btn('선택 복원',()=>{
    if(locked())return;
    const seq=Number(versions.value),selected=[...fields].filter(([,box])=>box.checked).map(([key])=>key);
    if(!history.some(v=>v.seq===seq)||!selected.length){note('이전 버전과 복원할 항목을 선택하세요.');return;}
    if(window.confirm('선택한 항목만 이전 버전으로 복원합니다. 현재 이력과 앨범 배정은 보존됩니다.'))save('restore_fields',{seq,fields:selected});
   }));
   panel.append(recovery);
  }
  content.replaceChildren(panel);
  if(p.writable!==true)for(const n of panel.querySelectorAll('button,input,select,textarea'))n.dataset.fixed='1';
  lock(false);
 }
 void open(target&&id(target.master_artist_id)?'profile':'split');
 return {canClose:()=>!busy&&(!(pending||splitDirty||profileDirty)||window.confirm('저장 결과 또는 변경사항을 다시 조회해야 할 수 있습니다. 닫을까요?')),dispose:()=>{disposed=true;controller.abort();root.remove();}};
}
