import {mountMasterIdentity} from './artist-master-identity.js';
import {mountTagEditor} from './tag-editor-host.js?v=20261127-rename-fullwidth-v2';
import {aiOperationStatus,renderAiOperationStatus,renderAutofillProgress,renderUnifiedClassification} from './ai-operation-status.js';
import {attachReviewToAdminPanel} from './admin-ai-review-panel.js';
import {REVIEW_ENDPOINT} from './admin-ai-review-report.js';
import {mountProposalReview} from './ai-proposal-review.js';
/** Vinyl Room preview administrator center. No automatic writes or Gemini requests. */
import {NAS_URL,DEFAULT_SUPABASE_URL,DEFAULT_SUPABASE_KEY} from './config.js';
import {catalogSummary,displayCount,memberCounts,selectMembers,splitMembersByRole,validateMemberProfile} from './admin-summary.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function classifyAiApiError(error){
 const raw=error?.status??error?.response?.status??error?.statusCode;
 const status=raw==null?null:Number(raw);
 if(Number.isInteger(status)){
  if(status===400)return {state:'요청 오류',detail:'HTTP 400'};
  if(status===401)return {state:'인증 필요',detail:'HTTP 401'};
  if(status===403)return {state:'접근 거부',detail:'HTTP 403'};
  if(status===404)return {state:'미지원',detail:'HTTP 404'};
  if(status===503)return {state:'서버 오류',detail:'HTTP 503 · 일시적 서비스 오류'};
  if(status>=500)return {state:'서버 오류',detail:'HTTP '+status};
  if(status>=400)return {state:'요청 실패',detail:'HTTP '+status};
 }
 const message=String(error?.message||'');
 if(error?.name==='TypeError'||/failed to fetch|networkerror|load failed|network request failed/i.test(message))return {state:'네트워크 연결 실패',detail:'HTTP 응답을 받지 못했습니다.'};
 return {state:'원인 미확정',detail:'요청 결과를 확인할 수 없습니다.'};
}
export function listResultCount(data){
 if(Array.isArray(data))return {known:true,count:data.length};
 if(!data||typeof data!=='object')return {known:false,count:null};
 for(const key of ['items','results','albums','proposals'])if(Array.isArray(data[key]))return {known:true,count:data[key].length};
 return {known:false,count:null};
}

export function summaryResponseState(data){
 if(!data||typeof data!=='object'||Array.isArray(data))return 'invalid';
 return Object.keys(data).length?'received':'empty';
}
const ADMIN_VIEW_KEY='vinyl-admin-refresh-view-v1';
const TAG_VIEW_KEY='vinyl-tag-editor-refresh-view-v1';
export function tagEditorRefreshRequested(){try{return sessionStorage.getItem(ADMIN_VIEW_KEY)==='tag-editor';}catch{return false;}}
function refreshAlbumSnapshot(){try{const v=JSON.parse(sessionStorage.getItem(TAG_VIEW_KEY)||'null');return v?.album&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v.album.id)&&typeof v.album.relative_path==='string'?v.album:null;}catch{return null;}}
let dismissCurrent=null;
export function closeAdminCenter(){dismissCurrent?.();}
export function mountAdminCenter({canManage,getAccessToken,openMembers,openIndexing,openPlaybackDiagnostics,openIdentitySplit,api,letters=[],toast=()=>{},initialTagAlbum=null}={}){
 if(!canManage?.())throw Error('승인된 관리자만 이용할 수 있습니다.');
 dismissCurrent?.();
 let identityPanel=null,overviewPanel=null;
 const page=document.createElement('section');page.id='vinyl-admin-center';page.className='vinyl-admin-page';if(initialTagAlbum?.id)page.classList.add('vr-tag-editor-from-album');
 page.setAttribute('aria-label','Vinyl Room Admin');
 page.innerHTML=`<div class="vr-admin-inner"><header class="vr-admin-header"><div class="vr-admin-heading"><button type="button" data-close aria-label="관리자센터 닫고 이전 화면으로 돌아가기">← 돌아가기</button><div><p>VINYL ROOM / ADMIN</p><h1>Admin</h1></div></div></header>
 <nav class="vr-admin-tabs" aria-label="관리자 메뉴">
  <button type="button" data-tab="members" aria-current="page"><strong>회원 관리</strong><small>승인 · 권한 · 접속 통계</small></button>
  <button type="button" data-tab="analysis" aria-current="false"><strong>앨범 분석</strong><small>현황 · AI 제안 검토</small></button>
  <button type="button" data-tab="operations" aria-current="false"><strong>AI 운영</strong><small>작업 · 한도</small></button>
  <button type="button" data-tab="indexing" aria-current="false"><strong>색인 관리</strong><small>수동 색인 · 실행 이력</small></button>
  <button type="button" data-tab="catalog" aria-current="false"><strong>앨범 통계 관리</strong><small>소장 현황 · 변화 추이</small></button>
  <button type="button" data-tab="tag-editor" aria-current="false"><strong>Tag Editor</strong><small>NAS 태그 조회 · 변환 미리보기</small></button>
  <button type="button" data-tab="master-identity" aria-current="false"><strong>신원 연결</strong><small>미확정 아티스트 확인</small></button>
  <button type="button" data-tab="identity-overview" aria-current="false"><strong>동명이인 관리</strong><small>분리 그룹 · 미배정 앨범</small></button>
 </nav>
 <section data-pane="identity-overview" hidden><div data-identity-overview></div></section>
 <section data-pane="master-identity" hidden><div data-master-identity></div></section>
 <p class="vr-admin-status" role="status" aria-live="polite"></p>
 <section data-pane="tag-editor" hidden><div data-tag-editor></div></section>
 <section data-pane="members">
  <div class="vr-admin-section-head"><div><h2>회원 관리</h2><p>가입 승인, 계정 상태 및 권한과 접속 활동을 관리합니다.</p></div><button data-action="members">회원 승인·권한 관리 ↗</button></div>
  <div class="vr-admin-section-head"><h3>회원 접속 기록</h3><button data-action="stats">기록 연결 확인</button></div>
  <div data-access-result><p>최근 7일·30일 활동 회원과 회원별 마지막 활동 기록을 표시합니다. 별도 DB 설치 이전에는 통계 수집을 시작하지 않습니다.</p></div>
 </section>
 <section data-pane="analysis" hidden>
  <div class="vr-admin-section-head"><div><h2>앨범 분석 관리</h2><p>AI 분석 현황부터 분류 제안, 검토 이력, 연동 상태까지 순서대로 확인합니다. 조회만으로 분석·승인·적용이 실행되지 않습니다.</p></div></div>
  <nav class="vr-ai-section-nav" aria-label="AI 관리 목차" style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 20px">
   <a href="#vr-ai-overview" data-ai-jump="vr-ai-overview">01 현황</a>
   <a href="#vr-ai-review" data-ai-jump="vr-ai-review">02 AI 앨범 분류 관리</a>
   <a href="#vr-ai-connection" data-ai-jump="vr-ai-connection">03 API 연동</a>
   <a href="#vr-ai-index" data-ai-jump="vr-ai-index">04 색인·정합성</a>
  </nav>
  <section id="vr-ai-overview" class="vr-admin-caution" aria-label="AI 분석 현황">
   <div class="vr-admin-section-head"><div><h3>01 · AI 분석 현황</h3><p>기존 NAS가 제공하는 분석 대상, 작업 상태 및 호출 한도를 조회합니다. 수치는 서버 응답만 표시합니다.</p></div><button type="button" data-action="ai-summary">현황 조회</button></div>
   <p><button type="button" data-action="ai-operations">기존 분석 작업·한도 관리</button></p><div data-ai-summary-result role="status" aria-live="polite"><p>아직 조회하지 않았습니다.</p></div>
  </section>
  <section id="vr-ai-review" class="vr-admin-caution" aria-label="AI 분류 제안 및 검토">
   <div class="vr-admin-section-head"><div><h3>02 · AI 앨범 분류 관리</h3><p>앨범별 현재값·AI 후보·신뢰도 근거를 확인합니다. 초안 저장은 NAS 연결 확인 후 사용할 수 있습니다. 확정·Catalog 반영은 차단됩니다.</p></div><button type="button" data-action="ai">AI 앨범 분류 관리 열기</button></div>
   <div data-ai-review-result aria-live="polite"><p>제안·검토 조회를 누르면 NAS의 실제 AI 제안을 불러옵니다.</p></div>
   <details><summary>Pilot 참고 보고서</summary><div data-ai-pilot-report></div></details>
  </section>
  <section id="vr-ai-connection" class="vr-admin-caution" aria-label="AI 연동 및 API 상태">
   <div class="vr-admin-section-head"><div><h3>03 · AI 연동·API 상태</h3><p>기본 NAS 조회, 분류 결과, 검토 API 및 전달 상태를 점검합니다. 인증 정보와 원본 응답은 표시하지 않습니다.</p></div><button type="button" data-action="ai-api">연결 상태 조회</button></div>
   <div data-ai-api-status role="status" aria-live="polite"><p>아직 조회하지 않았습니다.</p></div>
  </section>
  <section id="vr-ai-index" class="vr-admin-caution" aria-label="색인 및 데이터 정합성">
   <div class="vr-admin-section-head"><div><h3>04 · 색인·정합성</h3><p>기존 NAS 파일 색인은 AI 분류와 별개로 관리합니다. 정합성 자동 검토는 준비 단계입니다.</p></div></div>
   <div class="vr-admin-cards">
    <article><small>INDEX</small><h3>수동 색인</h3><p>변경분 색인, 진행 상태 및 로그를 기존 화면에서 확인합니다.</p><button type="button" data-action="indexing">기존 색인 관리 열기 ↗</button></article>
    <article><small>QUALITY</small><h3>정합성 점검</h3><p>앨범명·날짜·판본·멀티 CD 오류 후보의 별도 검토 기능입니다.</p><button type="button" disabled>기능 준비 중</button></article>
   </div>
   <button type="button" data-action="catalog">기존 카탈로그 상태 조회</button>
   <p><button type="button" data-action="playback-diagnostics">재생 진단 로그 · Chrome 잠금화면</button></p>
  </section>
 </section>
 <section data-pane="operations" hidden><div class="vr-admin-section-head"><div><h2>AI 운영</h2><p>분석 대기열·호출 한도를 확인하고 필요한 작업만 실행합니다.</p></div></div><div data-ai-operations-inline></div></section>
 <section data-pane="indexing" hidden><div class="vr-admin-section-head"><div><h2>수동 색인</h2><p>대상 폴더와 색인 방식을 선택한 뒤 직접 실행합니다.</p></div></div><div data-indexing-inline></div><div data-indexing-support></div></section>
 <section data-pane="catalog" hidden>
  <div class="vr-admin-section-head"><div><h2>앨범 통계 관리</h2><p>NAS 카탈로그의 실제 집계만 표시합니다.</p></div><button data-action="catalog">새로고침</button></div>
  <div data-catalog-result><p>아직 통계를 조회하지 않았습니다.</p></div>
  <p class="vr-admin-caution">장르별·연대별 집계는 조회 API가 확인된 이후에 제공합니다. 추정 통계는 표시하지 않습니다.</p>
 </section></div>`;

 // AI_VIEW_COMPACT_20261106: simplify presentation only; existing API actions stay intact.
 const analysisPane=page.querySelector('[data-pane="analysis"]');
 analysisPane.querySelector('.vr-ai-section-nav')?.remove();
 const analysisHead=analysisPane.querySelector(':scope > .vr-admin-section-head');
 analysisHead.querySelector('h2').textContent='자동 음반 분류';
 analysisHead.querySelector('p').textContent='MusicBrainz · Discogs · Gemini — 자동 보완을 한곳에서 관리합니다.';
 page.querySelector('[data-tab="analysis"] strong').textContent='자동 분류';
 page.querySelector('[data-tab="analysis"] small').textContent='운영 현황 · 필수 예외';
 page.querySelector('[data-tab="operations"]').remove();
 analysisHead.insertAdjacentHTML('beforeend','<button type="button" data-action="unified-settings">고급 설정</button>');
 const overviewHead=analysisPane.querySelector('#vr-ai-overview .vr-admin-section-head');
 overviewHead.querySelector('h3').textContent='운영 현황';
 overviewHead.querySelector('p').remove();
 overviewHead.querySelector('[data-action="ai-summary"]').textContent='새로고침';
 const reviewHead=analysisPane.querySelector('#vr-ai-review .vr-admin-section-head');
 reviewHead.querySelector('h3').textContent='필수 관리자 확인';
 reviewHead.querySelector('p').textContent='정말 판단이 필요한 항목만 처리하는 영역입니다. 통합 예외 목록은 아직 연결되지 않았습니다.';
 reviewHead.querySelector('[data-action="ai"]').textContent='검토 화면 열기';
 // Keep the analysis tab focused: summary and review only.
 const operationsPane=page.querySelector('[data-pane="operations"]');
 const support=page.createElement?.('section')||document.createElement('section');
 support.className='vr-ai-operations-links';
 support.innerHTML='<h3>API 연결</h3>';
 support.append(analysisPane.querySelector('#vr-ai-connection'));
 operationsPane.append(support);
 operationsPane.querySelector('.vr-admin-section-head').insertAdjacentHTML('beforeend','<button type="button" data-action="unified-overview">← 자동 분류</button>');
 const indexSection=analysisPane.querySelector('#vr-ai-index');
 const indexSupport=page.querySelector('[data-indexing-support]');
 if(indexSection){
  indexSection.querySelector('[data-action="indexing"]')?.closest('article')?.remove();
  indexSection.querySelector('.vr-admin-section-head h3').textContent='연결 및 진단';
  indexSupport.append(indexSection);
 }
 const legacyOperations=analysisPane.querySelector('#vr-ai-overview [data-action="ai-operations"]');
 legacyOperations?.closest('p')?.remove();
 const report=analysisPane.querySelector('#vr-ai-review details');
 if(report)report.hidden=true;
 reviewHead.querySelector('[data-action="ai"]').remove();
 const reviewHost=analysisPane.querySelector('#vr-ai-review [data-ai-review-result]');
 const legacyReview=document.createElement('details');legacyReview.className='vr-unified-legacy';legacyReview.innerHTML='<summary>기존 제안·검토 이력 (필요할 때만)</summary><p>기존 제안 전체는 필수 예외 목록이 아닙니다.</p><button type="button" data-action="ai">기존 검토 화면 불러오기</button>';reviewHost.replaceWith(legacyReview);legacyReview.append(reviewHost);reviewHost.firstElementChild.textContent='아직 조회하지 않았습니다.';

 // VINYLROOM_ADMIN_UX_V2: compact page, actual read-only member snapshot, no writes.
 const mode='<div class="vr-preview-mode"><strong>회원 관리</strong><span>관리자와 일반 회원을 구분하여 조회합니다. 승인·권한 관리는 기존 회원관리 화면을 사용합니다.</span></div>';
 page.querySelector('.vr-admin-header').insertAdjacentHTML('afterend',mode);
 page.querySelector('[data-pane="members"] .vr-admin-section-head h2').textContent='회원 현황';
 page.querySelector('[data-pane="members"] .vr-admin-section-head p').textContent='승인 대기자·회원 상태와 접속 기록을 한곳에서 확인합니다.';
 const adminSection='<section class="vr-admin-account-section"><div class="vr-admin-section-head"><h3>관리자 계정</h3><small>일반 회원과 분리 · 권한 및 정보 수정 제한</small></div><div data-admin-accounts class="vr-admin-account-list"><p class="vr-preview-member-empty">관리자 계정을 확인하는 중…</p></div></section>';
 const memberStats='<div class="vr-preview-member-stats" aria-label="회원 상태 요약"><div><span>일반 회원</span><strong data-member-count="all">—</strong></div><div><span>승인 대기</span><strong data-member-count="pending">—</strong></div><div><span>승인 회원</span><strong data-member-count="approved">—</strong></div><div><span>이용 제한</span><strong data-member-count="limited">—</strong></div></div>';
 const memberListing='<div class="vr-preview-member-list"><div class="vr-preview-member-head"><h3>일반 회원 목록</h3><div><input type="search" data-member-search aria-label="회원 검색" placeholder="회원 검색" autocomplete="off"> <select data-member-filter aria-label="회원 상태 필터"><option value="all">전체 상태</option><option value="pending">승인 대기</option><option value="approved">승인</option><option value="limited">이용 제한</option></select> <select data-member-sort aria-label="회원 정렬"><option value="recent">신청일 최신순</option><option value="name">이름순</option><option value="status">상태별</option></select></div></div><div data-member-table class="vr-preview-member-scroll"><p class="vr-preview-member-empty">회원 현황을 조회하는 중…</p></div><div class="vr-preview-member-footer"><span data-member-showing>조회 중</span><button type="button" data-action="members">기존 회원 승인·권한 관리 ↗</button></div></div>';
 const header=page.querySelector('[data-pane="members"] .vr-admin-section-head');
 header.insertAdjacentHTML('afterend',adminSection+memberStats+memberListing);
 const oldManage=page.querySelector('[data-action="members"]');
 if(oldManage){oldManage.textContent='회원 승인·권한 관리 ↗';}
  document.body.append(page);document.body.classList.add('vinyl-admin-page-open');
 let tagEditor=null;
 let closed=false,version=0,accountRevision=0,disposeProposals=null,disposePilotReport=null,summaryRequest=null,summaryTimer=null,summarySeen=false,summaryLive=false,operationsPanel=null,indexingPanelInstance=null,indexingRequest=null;const controller=new AbortController(),q=s=>page.querySelector(s);
 function notice(msg){if(!closed)q('.vr-admin-status').textContent=String(msg??'');}
 function close(){if(closed)return;overviewPanel?.dispose();overviewPanel=null;identityPanel?.dispose();identityPanel=null;try{sessionStorage.removeItem(ADMIN_VIEW_KEY);sessionStorage.removeItem(TAG_VIEW_KEY);}catch{}tagEditor?.dispose();tagEditor=null;closed=true;indexingPanelInstance?.dispose();indexingPanelInstance=null;operationsPanel?.close();clearTimeout(summaryTimer);document.removeEventListener('visibilitychange',onSummaryVisibility);disposePilotReport?.();disposePilotReport=null;version++;controller.abort();disposeProposals?.();editor?.close();editor?.remove();editor=null;page.remove();document.body.classList.remove('vinyl-admin-page-open');window.removeEventListener('vinyl-account-change',onAccount);window.removeEventListener('vinyl-approval-change',onAccount);window.removeEventListener('keydown',onKey);document.removeEventListener('click',onSidebar,true);if(dismissCurrent===close)dismissCurrent=null;}
 function onAccount(){
  accountRevision++;
  if(!canManage()){
   q('[data-tab="master-identity"]').hidden=true;q('[data-pane="master-identity"]').hidden=true;
   q('[data-tab="identity-overview"]').hidden=true;q('[data-pane="identity-overview"]').hidden=true;overviewPanel?.dispose();overviewPanel=null;
   identityPanel?.dispose();identityPanel=null;
   tagEditor?.dispose();tagEditor=null;
   notice('관리자 인증을 확인해 주세요. 검토 화면은 유지되며 권한 확인 전 저장은 차단됩니다.');
   return;
  }
  q('[data-tab="master-identity"]').hidden=false;
  q('[data-tab="identity-overview"]').hidden=false;
  if(!overviewPanel&&q('[data-tab="identity-overview"]').getAttribute('aria-current')==='page'){q('[data-pane="identity-overview"]').hidden=false;overviewPanel=mountIdentityOverview({container:q('[data-identity-overview]'),api,canManage:()=>!closed&&canManage(),openIdentitySplit});}
  // Token refresh or a routine account notification must not remove an active editor.
  if(!tagEditor&&q('[data-tab="tag-editor"]')?.getAttribute('aria-current')==='page'){
   tagEditor=mountTagEditor({container:q('[data-tag-editor]'),api,canManage:()=>!closed&&canManage(),initialAlbum:initialTagAlbum});
   notice('');
  }
 }
 function onKey(e){if(e.key==='Escape'&&page.isConnected){e.preventDefault();close();}}
 function onSidebar(e){if(e.target.closest('.sidebar #nav button, .sidebar .brand'))close();}
 function check(){if(!canManage()){notice('관리자 인증을 확인해 주세요. 검토 화면은 유지됩니다.');throw Error('관리자 인증 확인 전 요청할 수 없습니다.');}}
 function tab(t){check();if(t!=='identity-overview'){overviewPanel?.dispose();overviewPanel=null;}if(t==='identity-overview'&&!overviewPanel)overviewPanel=mountIdentityOverview({container:q('[data-identity-overview]'),api,canManage:()=>!closed&&canManage(),openIdentitySplit});page.classList.toggle('vr-master-identity-active',t==='master-identity');if(t!=='master-identity'){identityPanel?.dispose();identityPanel=null;}if(t==='master-identity'&&!identityPanel)identityPanel=mountMasterIdentity({container:q('[data-master-identity]'),canManage:()=>!closed&&canManage(),getAccessToken,base:NAS_URL+'/v2/artist-profiles/'});try{if(t==='tag-editor')sessionStorage.setItem(ADMIN_VIEW_KEY,'tag-editor');else{sessionStorage.removeItem(ADMIN_VIEW_KEY);sessionStorage.removeItem(TAG_VIEW_KEY);}}catch{}if(t!=='tag-editor'){tagEditor?.dispose();tagEditor=null;}if(t==='tag-editor'&&!tagEditor)tagEditor=mountTagEditor({container:q('[data-tag-editor]'),api,canManage:()=>!closed&&canManage(),initialAlbum:initialTagAlbum||refreshAlbumSnapshot()});clearTimeout(summaryTimer);if(t!=='analysis'){disposePilotReport?.();disposePilotReport=null;}if(t!=='operations'){operationsPanel?.close();operationsPanel=null;}if(t!=='indexing'){indexingPanelInstance?.dispose();indexingPanelInstance=null;}q('.vr-preview-mode').hidden=t!=='members';for(const el of page.querySelectorAll('[data-pane]'))el.hidden=el.dataset.pane!==t;for(const b of page.querySelectorAll('[data-tab]'))b.setAttribute('aria-current',String((b.dataset.tab===t||(t==='operations'&&b.dataset.tab==='analysis'))?'page':'false'));notice('');if(t==='analysis'&&!summarySeen)void readAiSummary();else if(t==='analysis'&&summaryLive)void readAiSummary();if(t==='operations'&&!operationsPanel)void openInlineOperations().catch(error=>notice(error?.message||'AI 작업 상태를 조회하지 못했습니다.'));if(t==='indexing'&&!indexingPanelInstance)void openInlineIndexing().catch(error=>notice(error?.message||'색인 관리 화면을 불러오지 못했습니다.'));if(t==='catalog')void catalog().catch(error=>{if(!closed)notice(error?.message||'카탈로그 상태를 조회하지 못했습니다.');});}
 function openPilotReport(){
  check();if(disposePilotReport)return;
  disposePilotReport=attachReviewToAdminPanel({adminRoot:q('[data-ai-pilot-report]'),isAdminVerified:true,
   getAccessToken:async()=>{check();const token=await getAccessToken();check();return token;},
   fetcher:async(path,options)=>{check();if(path!==REVIEW_ENDPOINT||options.method!=='GET')throw Error('HOLD: unexpected review request');const response=await fetch(NAS_URL+path,options);check();return response;}
  });
 }
 async function catalog(){
  const seq=++version,host=q('[data-catalog-result]');
  host.textContent='NAS 카탈로그 상태를 조회하는 중…';
  try{
   const data=await api('/v2/state');check();
   if(closed||seq!==version)return;
   const summary=catalogSummary(data);
   host.innerHTML=`<div class="vr-admin-metrics"><div><span>앨범</span><strong>${summary.albums}</strong></div><div><span>아티스트</span><strong>${summary.artists}</strong></div><div><span>트랙</span><strong>${summary.tracks}</strong></div></div>
   <div class="vr-admin-readonly-details"><div><span>카탈로그 준비</span><strong>${summary.ready}</strong></div><div><span>현재 색인</span><strong>${summary.indexing}</strong></div><div><span>마지막 색인</span><strong>${esc(summary.lastScan)}</strong></div><div><span>다음 정기 색인</span><strong>${esc(summary.nextScan)}</strong></div></div>
   <p class="vr-admin-readonly-note">공용 NAS의 기존 상태 조회 결과입니다. 이 화면에서는 색인이나 데이터 수정을 실행하지 않습니다.</p>`;
  }catch(error){
   if(!closed&&seq===version)host.textContent='상태를 불러오지 못했습니다. 새로고침을 눌러 다시 확인하세요.';
   throw error;
  }
 }
 async function access(){const seq=++version;const host=q('[data-access-result]');host.textContent='접속 통계 확인 중…';
  const token=await getAccessToken();check();
  const response=await fetch(DEFAULT_SUPABASE_URL+'/rest/v1/rpc/vinyl_admin_member_access_stats',{
   method:'POST',headers:{apikey:DEFAULT_SUPABASE_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:'{}',signal:controller.signal,credentials:'omit',redirect:'error'});
  if(closed||seq!==version)return;
  if(response.status===404){host.textContent='접속 기록 저장 기능은 아직 설치되지 않았습니다. 회원 기록은 소급 생성되지 않습니다.';return;}
  if(!response.ok)throw Error('접속 통계 조회 실패 (HTTP '+response.status+')');
  const d=await response.json();
  if(!d||!Array.isArray(d.daily)||!Array.isArray(d.members))throw Error('통계 응답 형식이 올바르지 않습니다.');
  const safe=n=>Number.isSafeInteger(n)&&n>=0?n:0;
  host.innerHTML=`<div class="vr-admin-metrics"><div><span>최근 7일 활동 회원</span><strong>${safe(d.summary?.active_7d)}</strong></div><div><span>최근 30일 활동 회원</span><strong>${safe(d.summary?.active_30d)}</strong></div><div><span>최근 30일 활동 구간</span><strong>${safe(d.summary?.activity_slots_30d)}</strong></div></div><p>회원별 최근 접속</p><div style="overflow:auto"><table><thead><tr><th>회원</th><th>최근 활동</th><th>30일 활동 일수</th></tr></thead><tbody>${d.members.slice(0,200).map(x=>`<tr><td>${esc(x.name||'—')}</td><td>${esc(x.last_seen||'기록 없음')}</td><td>${safe(x.active_days)}</td></tr>`).join('')}</tbody></table></div><p>IP·위치·재생 기록은 수집하지 않습니다.</p>`;
 }

 const count=displayCount;
 const statusLabels={pending:'승인 대기',approved:'승인',rejected:'거절',suspended:'이용 정지'};
 let previewMembers=[],adminAccounts=[],memberQuery='',memberFilter='all',memberSort='recent',membersReady=false,editor=null;
 function drawAdmins(){
  const host=q('[data-admin-accounts]');
  if(!adminAccounts.length){host.innerHTML='<p class="vr-preview-member-empty">등록된 관리자 계정을 확인하지 못했습니다.</p>';return;}
  host.innerHTML=adminAccounts.map(m=>'<div class="vr-admin-account-row"><div><strong>'+esc(m.full_name||m.nickname||'관리자')+'</strong><small>'+esc(m.email||'—')+'</small></div><span class="vr-admin-protected-role">관리자 · 보호 계정</span></div>').join('');
 }
 async function editMember(userId){
  check();
  const member=previewMembers.find(m=>m.user_id===userId&&m.role==='member');
  if(!member)throw Error('수정할 일반 회원을 찾지 못했습니다.');
  if(editor){editor.close();editor.remove();editor=null;}
  const dlg=document.createElement('dialog');dlg.className='vr-member-editor';
  dlg.innerHTML='<form data-profile-form><header><div><small>VINYL ROOM / MEMBER</small><h3>회원정보 수정</h3></div><button type="button" data-cancel aria-label="닫기">×</button></header><div class="vr-member-edit-fields"><label>이름<input name="full_name" required maxlength="80" autocomplete="off" value="'+esc(member.full_name||'')+'"></label><label>닉네임<input name="nickname" maxlength="60" autocomplete="off" value="'+esc(member.nickname||'')+'"></label><label>이메일 · 변경 불가<input type="email" value="'+esc(member.email||'')+'" readonly aria-readonly="true"></label></div><p>이름과 닉네임만 수정합니다. 이메일·비밀번호·회원 상태·관리자 권한은 변경하지 않습니다.</p><p data-edit-message role="status"></p><footer><button type="button" data-cancel>취소</button><button type="submit" data-save>변경 내용 저장</button></footer></form>';
  page.append(dlg);editor=dlg;
  const dismiss=()=>{if(dlg.open)dlg.close();else dlg.remove();};
  dlg.querySelectorAll('[data-cancel]').forEach(btn=>btn.onclick=dismiss);
  dlg.addEventListener('cancel',event=>{if(dlg.querySelector('[data-save]').disabled)event.preventDefault();});
  dlg.addEventListener('close',()=>{dlg.remove();if(editor===dlg)editor=null;},{once:true});
  dlg.querySelector('form').onsubmit=async event=>{
   event.preventDefault();const form=event.currentTarget,save=form.querySelector('[data-save]'),message=form.querySelector('[data-edit-message]');
   if(save.disabled||!form.reportValidity())return;
   let profile;
   try{profile=validateMemberProfile(new FormData(form).get('full_name'),new FormData(form).get('nickname'));}
   catch(error){message.textContent=error.message;return;}
   if(profile.full_name===member.full_name&&profile.nickname===(member.nickname||null)){message.textContent='변경된 항목이 없습니다.';return;}
   save.disabled=true;dlg.querySelectorAll('[data-cancel]').forEach(button=>button.disabled=true);message.textContent='회원정보를 저장하는 중…';
   try{
    check();const token=await getAccessToken();check();
    const response=await fetch(DEFAULT_SUPABASE_URL+'/rest/v1/rpc/vinyl_admin_update_member_profile',{
     method:'POST',headers:{apikey:DEFAULT_SUPABASE_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},
     body:JSON.stringify({target_user_id:member.user_id,new_full_name:profile.full_name,new_nickname:profile.nickname,expected_full_name:member.full_name,expected_nickname:member.nickname||null}),
     signal:controller.signal,credentials:'omit',redirect:'error'
    });
    const updated=await response.json().catch(()=>null);
    if(!response.ok)throw Error(updated?.message||'회원정보 저장에 실패했습니다. 권한 또는 서버 설정을 확인하세요.');
    if(!updated||updated.user_id!==member.user_id||updated.full_name!==profile.full_name||(updated.nickname??null)!==profile.nickname)throw Error('저장 응답이 올바르지 않습니다. 회원 목록을 새로고침해 확인하세요.');
    dismiss();notice('회원 이름·닉네임을 저장했습니다.');window.dispatchEvent(new Event('vinyl-members-change'));
    const reloaded=await loadPreviewMembers();if(reloaded===false)notice('회원정보는 저장됐지만 목록 재조회에 실패했습니다. 새로고침해 확인하세요.');
   }catch(error){if(!closed&&dlg.isConnected)message.textContent=error?.message||'수정하지 못했습니다.';}
   finally{if(save.isConnected)save.disabled=false;dlg.querySelectorAll('[data-cancel]').forEach(button=>button.disabled=false);}
  };
  dlg.showModal();dlg.querySelector('[name="full_name"]').focus();
 }
 function drawPreviewMembers(){
  const filtered=selectMembers(previewMembers,{query:memberQuery,filter:memberFilter,sort:memberSort});
  const host=q('[data-member-table]');
  q('[data-member-showing]').textContent=count(Math.min(filtered.length,200))+'명 표시 · 검색 결과 '+count(filtered.length)+'명 / 조회 '+count(previewMembers.length)+'명'+(previewMembers.length===1000?' (조회 상한 1,000명)':'');
  if(!filtered.length){host.innerHTML='<p class="vr-preview-member-empty">조건에 맞는 회원이 없습니다.</p>';return;}
  host.innerHTML='<table><thead><tr><th>이름</th><th>이메일</th><th>상태</th><th>신청일</th><th>관리</th></tr></thead><tbody>'+filtered.slice(0,200).map(m=>{
   const known=Object.prototype.hasOwnProperty.call(statusLabels,m.status)?m.status:'unknown';
   return '<tr><td>'+esc(m.full_name||m.nickname||'이름 없음')+(m.full_name&&m.nickname&&m.nickname!==m.full_name?'<small class="vr-member-nickname">'+esc(m.nickname)+'</small>':'')+'</td><td>'+esc(m.email||'—')+'</td><td><span class="vr-status" data-status="'+known+'">'+esc(statusLabels[known]||'확인 필요')+'</span></td><td>'+esc(String(m.requested_at||'').slice(0,10)||'—')+'</td><td><button type="button" class="vr-member-edit-btn" data-edit-member="'+esc(m.user_id)+'" aria-label="'+esc(m.full_name||m.nickname||'회원')+' 정보 수정">수정</button></td></tr>';
  }).join('')+'</tbody></table>';
 }
 async function loadPreviewMembers(){
  try{
   check();const token=await getAccessToken();check();
   const response=await fetch(DEFAULT_SUPABASE_URL+'/rest/v1/vinyl_members?select=user_id,role,full_name,nickname,email,status,requested_at&order=requested_at.desc&limit=1000',{
    headers:{apikey:DEFAULT_SUPABASE_KEY,Authorization:'Bearer '+token},signal:controller.signal,credentials:'omit',redirect:'error'});
   if(!response.ok)throw Error('회원 정보 조회 오류 (HTTP '+response.status+')');
   const data=await response.json();check();if(closed||!Array.isArray(data))return;
   const partitions=splitMembersByRole(data);adminAccounts=partitions.admins;previewMembers=partitions.members;membersReady=true;
   drawAdmins();
   const counts=memberCounts(previewMembers);
   for(const [key,val] of Object.entries(counts))q('[data-member-count="'+key+'"]').textContent=count(val);
   drawPreviewMembers();return true;
  }catch(e){if(!closed&&e.name!=='AbortError'){q('[data-member-table]').innerHTML='<p class="vr-preview-member-empty">회원 현황을 불러오지 못했습니다. 계정 상태를 확인한 뒤 새로고침해 주세요.</p>';q('[data-admin-accounts]').innerHTML='<p class="vr-preview-member-empty">관리자 정보를 불러오지 못했습니다.</p>';}return false;}
 }

 function onSummaryVisibility(){if(!document.hidden&&!closed&&!q('[data-pane="analysis"]').hidden&&summaryLive)void readAiSummary();}
 document.addEventListener('visibilitychange',onSummaryVisibility);
 function readAiSummary(){
  check();if(summaryRequest)return summaryRequest;clearTimeout(summaryTimer);
  const host=q('[data-ai-summary-result]'),identity=accountRevision;host.setAttribute('aria-busy','true');
  if(!summarySeen)host.textContent='AI 분석 현황 조회 중… (읽기 전용)';
  summaryRequest=(async()=>{try{
   const data=await api('/v2/ai-classification/summary',{admin:true,signal:controller.signal});check();
   if(closed||identity!==accountRevision)return;
   const state=summaryResponseState(data);if(state==='invalid')throw Error('AI 현황 응답 형식이 확인되지 않았습니다.');
   summarySeen=true;summaryLive=data.unified_classification?.version===1||aiOperationStatus(data).running||data.autofill_progress?.version===1;
   const openDetails=new Set(Array.from(host.querySelectorAll('details[data-vr-summary-detail][open]'),el=>el.dataset.vrSummaryDetail));
   host.innerHTML=state==='empty'?'<p>정상 응답 · 반환된 집계 항목이 없습니다. 0건으로 간주하지 않습니다.</p>':renderUnifiedClassification(data);
   for(const el of host.querySelectorAll('details[data-vr-summary-detail]'))el.open=openDetails.has(el.dataset.vrSummaryDetail);
   if(summaryLive&&!q('[data-pane="analysis"]').hidden&&!document.hidden)summaryTimer=setTimeout(()=>void readAiSummary(),aiOperationStatus(data).running||data.autofill_progress?.state==='refreshing'?15000:60000);
  }catch(error){
   if(closed||error?.name==='AbortError'||identity!==accountRevision)return;
   summaryLive=false;const status=classifyAiApiError(error);
   // Keep the last successful snapshot visibly marked as stale after a refresh failure.
   const msg='분석 현황 · '+status.state+' ('+status.detail+').';
   if(summarySeen){let warning=host.querySelector('[data-ai-refresh-error]');if(!warning){warning=document.createElement('p');warning.dataset.aiRefreshError='';host.prepend(warning);}warning.textContent=msg+' 이전 조회 결과입니다.';}else host.textContent=msg;
  }finally{host.removeAttribute('aria-busy');summaryRequest=null;}})();return summaryRequest;
 }
 async function checkAiApis(){
  const host=q('[data-ai-api-status]');check();
  host.textContent='AI API 응답 확인 중…';
  const endpoints=[
   ['일반 NAS 공개 조회','/v2/public/albums',false],
   ['분류 결과','/v2/ai-classification/results',true],
   ['관리자 검토','/v2/ai-classification/corrections',true],
   ['전달 상태','/v2/ai-classification/corrections/delivery-status',true]
  ];
  const rows=[];
  for(const [name,path,admin] of endpoints){
   try{
    check();const start=performance.now();
    const data=await api(path,{admin,signal:controller.signal});
    check();
    const seconds=((performance.now()-start)/1000).toFixed(1);
    const result=listResultCount(data);
    rows.push({name,state:result.known?(result.count===0?'결과 없음':'정상'):'응답 정상',detail:(result.known?result.count.toLocaleString('ko-KR')+'건 · 서버 목록 응답':'응답 수신 · 목록 건수 미확인')+' · '+seconds+'초'});
   }catch(error){
    if(closed||error?.name==='AbortError')return;
    const status=classifyAiApiError(error);rows.push({name,state:status.state,detail:status.detail});
   }
  }
  if(closed)return;
  const diagnosis='API마다 응답을 따로 표시합니다. 한 경로의 실패만으로 AI 전체 장애를 단정하지 않으며, 결과 없음은 서버가 빈 목록을 명시한 경우에만 표시합니다.';
  host.innerHTML='<p class="vr-admin-caution">'+esc(diagnosis)+'</p><div class="vr-preview-member-list"><table><thead><tr><th>API</th><th>연결 상태</th><th>조회 결과</th></tr></thead><tbody>'+
   rows.map(row=>'<tr><td>'+esc(row.name)+'</td><td>'+esc(row.state)+'</td><td>'+esc(row.detail)+'</td></tr>').join('')+
   '</tbody></table></div><p class="vr-admin-caution">조회 시점의 결과이며, Gemini API 직접 호출이나 AI 작업 실행 여부를 뜻하지 않습니다.</p>';
 }
 async function openInlineIndexing(){
  check();
  if(indexingPanelInstance||indexingRequest)return indexingRequest;
  indexingRequest=(async()=>{
   const {indexingPanel,mountIndexing}=await import('./indexing-ui.js');
   check();
   if(closed||q('[data-pane="indexing"]').hidden)return;
   const host=q('[data-indexing-inline]');
   host.className='vr-inline-index';
   host.innerHTML=indexingPanel();
   indexingPanelInstance=mountIndexing({dialog:host,api,
    canManage:()=>!closed&&canManage()&&!q('[data-pane="indexing"]').hidden,
    letters,toast});
  })();
  try{await indexingRequest;}finally{indexingRequest=null;}
 }
 async function openInlineOperations(){
  check();
  if(operationsPanel)return;
  const {openAiClassification}=await import('./ai-classification.js');
  check();
  if(closed||q('[data-pane="operations"]').hidden)return;
  operationsPanel=await openAiClassification({
   api:(path,opts={})=>{check();return api(path,{...opts,admin:true});},
   canManage:()=>!closed&&canManage(),operationsOnly:true,
   container:q('[data-ai-operations-inline]')
  });
 }
 async function readAiReview(){
  check();if(disposeProposals)return;
  disposeProposals=mountProposalReview({container:q('[data-ai-review-result]'),api,canManage:()=>!closed&&canManage()});
 }
 page.querySelector('[data-member-table]').addEventListener('click',event=>{const btn=event.target.closest('[data-edit-member]');if(!btn)return;void editMember(btn.dataset.editMember).catch(error=>notice(error.message));});
 page.querySelector('[data-member-search]').addEventListener('input',e=>{memberQuery=e.target.value.trim().toLowerCase();if(membersReady)drawPreviewMembers();});
 page.querySelector('[data-member-filter]').addEventListener('change',e=>{memberFilter=e.target.value;if(membersReady)drawPreviewMembers();});
 page.querySelector('[data-member-sort]').addEventListener('change',e=>{memberSort=e.target.value;if(membersReady)drawPreviewMembers();});
 page.querySelectorAll('[data-ai-jump]').forEach(link=>link.addEventListener('click',event=>{
  event.preventDefault();
  check();
  const target=page.querySelector('#'+link.dataset.aiJump);
  if(target&&!target.closest('[data-pane]').hidden)target.scrollIntoView({behavior:'smooth',block:'start'});
 }));
 page.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>tab(b.dataset.tab)));
 q('[data-close]').onclick=close;
 page.addEventListener('click',async e=>{
  const btn=e.target.closest('[data-action]');if(!btn||btn.disabled)return;
  btn.disabled=true;
  try{check();if(btn.dataset.action==='members')await openMembers();else if(btn.dataset.action==='indexing')await openIndexing();else if(btn.dataset.action==='stats')await access();else if(btn.dataset.action==='ai')await readAiReview();else if(btn.dataset.action==='unified-settings')tab('operations');else if(btn.dataset.action==='unified-overview')tab('analysis');else if(btn.dataset.action==='ai-operations')await openInlineOperations();else if(btn.dataset.action==='ai-summary')await readAiSummary();else if(btn.dataset.action==='ai-api')await checkAiApis();else if(btn.dataset.action==='catalog')await catalog();else if(btn.dataset.action==='playback-diagnostics')openPlaybackDiagnostics?.();}
  catch(err){if(!closed)notice(err?.message||'요청을 완료하지 못했습니다.');}
  finally{if(btn.isConnected)btn.disabled=false;}
 });
 window.addEventListener('vinyl-account-change',onAccount);
 window.addEventListener('vinyl-approval-change',onAccount);
 window.addEventListener('keydown',onKey);
 document.addEventListener('click',onSidebar,true);
 dismissCurrent=close;
 if(initialTagAlbum?.id||tagEditorRefreshRequested()){
  tab('tag-editor');
  if(initialTagAlbum?.id&&window.matchMedia('(max-width:740px)').matches)requestAnimationFrame(()=>{if(!closed&&page.classList.contains('vr-tag-editor-active'))window.scrollTo({top:0,left:0,behavior:'instant'});});
 }
 else void loadPreviewMembers();
 return {close,tab};
}


// W20-D2: OWNER-only overview; all writes remain in the existing W19 editor.
export function mountIdentityOverview({container,api,canManage,openIdentitySplit}){
 const node=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=String(txt);return e;};
 const button=(txt,fn)=>{const b=node('button',txt);b.type='button';b.onclick=fn;return b;};
 const natural=n=>Number.isSafeInteger(n)&&n>=0;
 const text=v=>typeof v==='string'&&v.length>0;
 const reasons={unassigned:'미배정',explicit_unconfirmed:'관리자 지정 미확정',protected_history:'이전 배정 보호',invalid_target:'배정 대상 확인 필요'};
 let disposed=false,serial=0,controller=null,page=1,albumPage=1,key=null,generation=null,busy=false;
 const live=()=>!disposed&&container.isConnected&&canManage();
 const head=node('div');head.className='vr-admin-section-head';const title=node('div');title.append(node('h2','동명이인 관리'),node('p','분리 그룹과 미배정 앨범을 조회하고 기존 분리 편집기로 이동합니다.'));head.append(title,button('새로고침',()=>void load()));
 const status=node('p');status.setAttribute('role','status');const body=node('div');const workerHost=node('section');workerHost.className='vr-admin-caution';container.replaceChildren(head,status,body,workerHost);
 const workerPanel=mountIdentityWorkerStatus({container:workerHost,api,canManage:live});
 const enrollmentHost=node('section');enrollmentHost.className='vr-admin-caution';container.append(enrollmentHost);const enrollmentPanel=mountIdentityEnrollment({container:enrollmentHost,api,canManage:live});
 function validateGroup(g){
  if(!g||!text(g.key)||!text(g.name)||!['ready','review_required'].includes(g.state))throw Error('그룹 응답 형식 오류');
  if(g.state==='ready'&&(![g.total,g.assigned,g.pending].every(natural)||g.total!==g.assigned+g.pending||!Array.isArray(g.identities)||g.identities.some(i=>!text(i.artist_id)||!text(i.qualifier)||!natural(i.albums))||g.identities.reduce((n,i)=>n+i.albums,0)!==g.assigned||!g.reasons||Object.keys(reasons).some(k=>!natural(g.reasons[k]))||Object.keys(reasons).reduce((n,k)=>n+g.reasons[k],0)!==g.pending))throw Error('배정 집계 응답 형식 오류');
  return g;
 }
 function validate(d){
  if(d?.state!=='W20_ADMIN_OVERVIEW'||!text(d.generation)||!natural(d.group_count)||!natural(d.stale_group_count)||d.page!==page||d.page_size!==20||!Array.isArray(d.groups)||d.groups.length>20)throw Error('동명이인 조회 응답 형식 오류');
  d.groups.forEach(validateGroup);
  if(key){const g=validateGroup(d.detail);if(g.key!==key)throw Error('그룹 조회 범위 변경');if(g.state==='ready'&&(g.album_page!==albumPage||g.album_page_size!==50||!Array.isArray(g.albums)||g.albums.length>50||g.albums.some(a=>!text(a.album_id)||!Object.hasOwn(reasons,a.reason))))throw Error('앨범 조회 응답 형식 오류');}
  return d;
 }
 function nav(current,last,go){const n=node('div');n.className='vr-admin-section-head';const prev=button('이전',()=>go(current-1)),next=button('다음',()=>go(current+1));prev.disabled=current<=1;next.disabled=current>=last||current>=10000;n.append(prev,node('span',`${current} / ${last} 페이지`),next);n.hidden=current===1&&last===1;return n;}
 function metric(host,label,value){const item=node('div');item.append(node('span',label),node('strong',value));host.append(item);}
 function draw(d){
  body.replaceChildren();enrollmentPanel.setGroup(key?d.detail:null,d.generation);const metrics=node('div');metrics.className='vr-admin-metrics';metric(metrics,'분리 그룹',d.group_count);metric(metrics,'과거 세대 그룹',d.stale_group_count);body.append(metrics);
  if(d.stale_group_count)body.append(node('p','과거 세대 그룹은 현재 배정 대상에서 제외됩니다.'));
  if(!d.groups.length)body.append(node('p','현재 페이지에 분리 그룹이 없습니다.'));
  for(const g of d.groups){
   const card=node('article');card.className='vr-admin-caution';const h=node('div');h.className='vr-admin-section-head';h.append(node('h3',g.name));
   if(g.state==='ready')h.append(button('상세 조회',()=>{key=g.key;albumPage=1;void load();}));card.append(h);
   if(g.state!=='ready')card.append(node('p','신원 상태 확인 필요 · 배정 편집 보류'));
   else{card.append(node('p',`전체 ${g.total}장 · 확정 ${g.assigned}장 · 확인 필요 ${g.pending}장`));const line=node('div');line.className='vr-w20-identity-line';for(const i of g.identities)line.append(node('span',`${i.qualifier} · ${i.albums}장`));card.append(line);}
   body.append(card);
  }
  body.append(nav(page,Math.max(1,Math.ceil(d.group_count/20)),n=>{page=n;key=null;albumPage=1;void load();}));
  if(!key)return;
  const g=d.detail,section=node('section');section.className='vr-admin-caution';const h=node('div');h.className='vr-admin-section-head';h.append(node('h3',g.name+' · 배정 관리'),button('상세 닫기',()=>{key=null;albumPage=1;void load();}));section.append(h);
  if(g.state!=='ready'){section.append(node('p','신원 상태 확인 필요'));body.append(section);return;}
  const totals=node('div');totals.className='vr-admin-metrics';for(const [k,label] of Object.entries(reasons))metric(totals,label,g.reasons[k]);section.append(totals);
  const edit=button('앨범 배정 편집',async()=>{if(!live()||busy)return;edit.disabled=true;try{await openIdentitySplit({name:g.name,key:g.key,generation:d.generation,stillCurrent:()=>live()&&!busy&&key===g.key&&generation===d.generation});}catch(e){if(live())status.textContent=e.message||'편집기 진입 실패';}finally{if(live())edit.disabled=false;}});edit.disabled=typeof openIdentitySplit!=='function';section.append(edit);
  if(!g.albums.length)section.append(node('p','이 페이지에 확인할 앨범이 없습니다.'));
  for(const a of g.albums){const row=node('div');row.className='vr-admin-section-head';const label=node('div');label.append(node('strong',a.title||a.album_id),node('p',[a.genre,reasons[a.reason]].filter(Boolean).join(' · ')));row.append(label);section.append(row);}
  section.append(nav(albumPage,Math.max(1,Math.ceil(g.pending/50)),n=>{albumPage=n;void load();}));body.append(section);
 }
 async function load(){
  if(!live())return;const seq=++serial;controller?.abort();const req=new AbortController();controller=req;busy=true;enrollmentPanel.setGroup(null,null);body.replaceChildren();status.textContent='조회 중…';const timer=setTimeout(()=>req.abort(),20000);
  try{const query=new URLSearchParams({page:String(page)});if(key){query.set('catalog_key',key);query.set('album_page',String(albumPage));}const d=await api('/v2/artist-profiles/identity-overview?'+query,{admin:true,signal:req.signal});if(!live()||seq!==serial)return;validate(d);if(generation&&generation!==d.generation&&key){generation=d.generation;key=null;albumPage=1;page=1;return void load();}generation=d.generation;draw(d);status.textContent='';}
  catch(e){if(live()&&seq===serial)status.textContent='동명이인 조회 실패: '+(e.name==='AbortError'?'응답 시간 초과':e.message||'연결 확인 필요')+' · 새로고침으로 재조회하세요.';}
  finally{clearTimeout(timer);if(seq===serial)busy=false;}
 }
 void load();return {dispose(){disposed=true;serial++;controller?.abort();workerPanel.dispose();enrollmentPanel.dispose();container.replaceChildren();}};
}

// W20-D3: bridge status and queued controls only; raw evidence stays on NAS host.
export function mountIdentityWorkerStatus({container,api,canManage}){
 const node=(t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=String(s);return e;};
 const btn=(s,fn)=>{const b=node('button',s);b.type='button';b.onclick=fn;return b;};
 const validHex=(s,n)=>typeof s==='string'&&s.length===n&&/^[0-9a-f]+$/.test(s);
 const natural=n=>Number.isSafeInteger(n)&&n>=0;
 let dead=false,seq=0,controller=null,busy=false;
 const live=()=>!dead&&container.isConnected&&canManage();
 const head=node('div');head.className='vr-admin-section-head';head.append(node('h3','외부 ID 자동 배정 운영'),btn('규칙 상태 새로고침',()=>void load()));
 const status=node('p');status.setAttribute('role','status');const content=node('div');container.replaceChildren(head,status,content);
 function validate(d){
  if(d?.state!=='W20_ADMIN_WORKER_SNAPSHOT'||!natural(d.generated_at)||typeof d.stale!=='boolean'||!Array.isArray(d.groups)||d.groups.length>32||!Array.isArray(d.recent)||d.recent.length>20||!d.last||![d.last.assigned,d.last.provider_calls].every(x=>x===null||natural(x)))throw Error('예약 상태 응답 오류');
  for(const g of d.groups){if(!validHex(g.group_ref,64)||!validHex(g.revision,32)||typeof g.key!=='string'||typeof g.paused!=='boolean'||!['ready','paused','hold','unknown'].includes(g.status)||!Array.isArray(g.rules)||g.rules.length>4||![g.pending,g.due,g.deferred].every(x=>x===null||natural(x))||g.rules.some(r=>typeof r.source!=='string'||typeof r.qualifier!=='string'||typeof r.provider_artist_id!=='string'||!natural(r.seed_count)))throw Error('규칙 응답 오류');}
  return d;
 }
 async function requestControl(g,b){
  if(!live()||busy)return;
  const action=g.paused?'resume':'pause';
  if(!window.confirm(action==='pause'?'이 그룹의 외부 ID 자동 배정을 중지 요청할까요?':'기존 승인 규칙의 외부 ID 자동 배정을 재개 요청할까요?'))return;
  busy=true;b.disabled=true;
  try{const r=await api('/v2/artist-profiles/identity-worker-control',{admin:true,body:{group_ref:g.group_ref,revision:g.revision,action}});if(!live())return;if(r?.state!=='W20_CONTROL_QUEUED'||!validHex(r.operation_id,32))throw Error('요청 결과 확인 필요');status.textContent='요청 접수 · 다음 예약 실행 시 반영됩니다. 새로고침하여 반영 여부를 확인하세요.';for(const x of content.querySelectorAll('button'))x.disabled=true;}
  catch(e){if(live())status.textContent='요청 결과 확인 필요: '+(e.message||'상태 새로고침');}
  finally{busy=false;}
 }
 function draw(d){
  content.replaceChildren();content.append(node('p','최근 예약 상태: '+new Date(d.generated_at*1000).toLocaleString('ko-KR')+' · '+d.last.state+' · 외부 호출 '+(d.last.provider_calls??'미확인')+'회 · 실제 배정 '+(d.last.assigned??'미확인')+'장'));
  if(d.stale)content.append(node('p','2시간 이상 상태가 갱신되지 않았거나 시각이 불일치합니다. 제어는 차단됩니다.'));
  if(!d.groups.length)content.append(node('p','등록된 외부 ID 규칙이 없습니다.'));
  const labels={ready:'실행 가능',paused:'중지',hold:'보류',unknown:'상태 미확인'};
  for(const g of d.groups){const card=node('article');card.className='vr-admin-caution vr-w20-worker-group';card.append(node('h4',g.key+' · '+labels[g.status]));if(['cross','musicbrainz','discogs'].includes(g.route))card.append(node('p',({cross:'교차 확인 · 활성화 계약 등록',musicbrainz:'MusicBrainz 단독 · 활성화 계약 등록',discogs:'Discogs 단독'})[g.route]));
   for(const r of g.rules)card.append(node('p',r.qualifier+' · '+r.source+' ID '+r.provider_artist_id+' · 근거 '+r.seed_count+'장'));
   card.append(node('p',g.pending===null?'대기 집계 없음':`최근 실행 전 미배정 ${g.pending}장 · 처리 가능 ${g.due}장 · 재시도 보류 ${g.deferred}장`));
   const b=btn(g.paused?'자동 배정 재개 요청':'자동 배정 중지 요청',()=>void requestControl(g,b));b.disabled=d.stale;card.append(b);content.append(card);
  }
  const history=node('details');history.append(node('summary','최근 처리 및 제어 이력 (최대 20건)'));
  if(!d.recent.length)history.append(node('p','기록 없음'));
  for(const e of d.recent){if(!natural(e.at)||![e.provider_calls,e.assigned].every(x=>x===null||natural(x)))continue;history.append(node('p',new Date(e.at*1000).toLocaleString('ko-KR')+' · '+String(e.state)+' · 호출 '+(e.provider_calls??'미확인')+'회 · 배정 '+(e.assigned??'미확인')+'장'));for(const c of e.controls||[])history.append(node('small','제어: '+String(c.result)));}
  content.append(history,node('p','중지·재개는 외부 ID 규칙 그룹에만 적용됩니다. 폴더 자동 배정과 기존 배정은 변경하지 않습니다.'));
 }
 async function load(){if(!live()||busy)return;const n=++seq;controller?.abort();controller=new AbortController();const signal=controller.signal;content.replaceChildren();status.textContent='규칙 상태 조회 중…';try{const d=validate(await api('/v2/artist-profiles/identity-worker-status',{admin:true,signal}));if(!live()||n!==seq)return;draw(d);status.textContent='';}catch(e){if(live()&&n===seq)status.textContent='규칙 상태 조회 실패 · '+(e.message||'연결 확인 필요');}}
 void load();return {dispose(){dead=true;seq++;controller?.abort();container.replaceChildren();}};
}

// E3: separate evidence collection and explicit queued approval.
export function mountIdentityEnrollment({container,api,canManage}){
 const node=(t,s)=>{const e=document.createElement(t);if(s!==undefined)e.textContent=String(s);return e;};
 const button=(s,fn)=>{const b=node('button',s);b.type='button';b.onclick=fn;return b;};
 const details=node('details');details.append(node('summary','신규 외부 ID 규칙 · 증거 수집'));const form=node('div'),msg=node('p'),result=node('div');msg.setAttribute('role','status');details.append(form,msg,result);container.replaceChildren(details);
 let scope=null,dead=false,seq=0,ctl=null,posting=false,statusBusy=false,ready=false;
 const live=()=>!dead&&container.isConnected&&canManage();
 const safeId=x=>typeof x==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
 const natural=x=>Number.isSafeInteger(x)&&x>=0;
 const statusBtn=button('수집 결과 조회',()=>void readStatus());
 const submit=button('Discogs 조회 요청',()=>void request());submit.disabled=true;
 const who=node('select');who.setAttribute('aria-label','내부 신원');const picks=node('div');let selected=new Set();
 const source=node('select');source.setAttribute('aria-label','신뢰 출처');for(const [v,label] of [['discogs','Discogs'],['musicbrainz','MusicBrainz · 검토 전용']]){const o=node('option',label);o.value=v;source.append(o);}
 source.onchange=()=>{seq++;ctl?.abort();selected.clear();picks.replaceChildren();result.replaceChildren();msg.textContent='';ready=false;submit.textContent=source.value==='musicbrainz'?'MusicBrainz 조회 요청':'Discogs 조회 요청';enable();};
 const mb=()=>source.value==='musicbrainz';
 function enable(){submit.disabled=!live()||posting||!ready||!scope||selected.size!==2;}
 function setGroup(g,generation){seq++;ctl?.abort();scope=g?.state==='ready'&&safeId(generation)?{g,generation}:null;who.replaceChildren();picks.replaceChildren();selected.clear();ready=false;result.replaceChildren();form.replaceChildren();
  if(!scope){form.append(node('p','분리 그룹에서 상세 조회를 선택하세요.'),source,statusBtn);enable();return;}
  const empty=node('option','내부 신원 선택');empty.value='';who.append(empty);
  for(const i of g.identities){if(!safeId(i.artist_id))continue;const o=node('option',i.qualifier+' · '+i.albums+'장');o.value=i.artist_id;who.append(o);}
  const line=node('div');line.className='vr-admin-section-head';line.append(source,who,button('대표 앨범 조회',()=>void readSeeds()),statusBtn);form.append(line,picks,submit);enable();
 }
 who.onchange=()=>{seq++;ctl?.abort();selected.clear();picks.replaceChildren();result.replaceChildren();ready=false;enable();};
 async function readSeeds(){if(!live()||posting||!scope||!safeId(who.value))return;const id=who.value,g=scope.g,gen=scope.generation;const n=++seq;ctl?.abort();ctl=new AbortController();selected.clear();ready=false;picks.replaceChildren();enable();msg.textContent='대표 앨범 조회 중…';
  try{const d=await api('/v2/artist-profiles/identity-enrollment-seeds?'+new URLSearchParams({generation:gen,key:g.key,artist_id:id}),{admin:true,signal:ctl.signal});if(!live()||n!==seq)return;if(d?.state!=='W20_ENROLLMENT_SEEDS'||d.generation!==gen||d.key!==g.key||d.artist_id!==id||!Array.isArray(d.seeds)||d.seeds.length>500||d.seeds.some(a=>!safeId(a.id)||typeof a.title!=='string'||!natural(a.track_count)))throw Error('대표 앨범 응답 오류');
   const hint=node('p','관리자 확정 앨범 중 2장을 선택하세요. (10곡 이상)');picks.append(hint);for(const a of d.seeds){const label=node('label');label.style.display='flex';label.style.alignItems='center';label.style.gap='6px';const c=node('input');c.type='checkbox';c.onchange=()=>{if(c.checked&&selected.size===2){c.checked=false;return;}if(c.checked)selected.add(a.id);else selected.delete(a.id);enable();};label.append(c,node('span',a.title+' · '+a.track_count+'곡'));picks.append(label);}ready=true;msg.textContent=d.seeds.length<2?'적격 대표 앨범이 2장 미만입니다.':'';enable();
  }catch(e){if(live()&&n===seq)msg.textContent='대표 앨범 조회 실패 · '+(e.message||'연결 확인');}
 }
 async function request(){if(!live()||posting||!ready||!scope||selected.size!==2||!safeId(who.value))return;if(!window.confirm('선택한 대표 앨범 2장의 '+(mb()?'MusicBrainz':'Discogs')+' 증거 조회를 요청할까요? 규칙은 자동 승인되지 않습니다.'))return;
  posting=true;enable();const isMB=mb(),n=seq;const body={generation:scope.generation,key:scope.g.key,artist_id:who.value,seed_ids:[...selected],[isMB?'confirm_musicbrainz_lookup':'confirm_discogs_lookup']:true};
  try{const d=await api('/v2/artist-profiles/'+(isMB?'identity-mb-review-request':'identity-enrollment-request'),{admin:true,body});if(!live()||n!==seq)return;if(d?.state!==(isMB?'W20_MB_REVIEW_QUEUED':'W20_ENROLLMENT_QUEUED')||!(/^[0-9a-f]{32}$/).test(d.operation_id))throw Error('접수 결과 확인 필요');msg.textContent='요청 접수 · 기존 자동 배정 우선, 예약 실행 후 수집 결과를 조회하세요.';ready=false;}
  catch(e){if(live())msg.textContent='요청 결과 확인 필요 · '+(e.message||'수집 결과 조회');}
  finally{posting=false;enable();}
 }
 async function approve(d,b){if(!live()||posting||statusBusy||b.disabled)return;
  if(!window.confirm('검토한 '+d.qualifier+' · Discogs ID '+d.provider_artist_id+' 규칙을 승인 요청할까요? 기존 앨범 배정은 변경하지 않습니다.'))return;
  posting=true;b.disabled=true;enable();
  try{const r=await api('/v2/artist-profiles/identity-enrollment-approve',{admin:true,body:{candidate_operation_id:d.operation_id,review_sha256:d.review_sha256,provider_artist_id:d.provider_artist_id,confirm_approval:true}});if(!live())return;if(r?.state!=='W20_ENROLLMENT_APPROVAL_QUEUED'||!(/^[0-9a-f]{32}$/).test(r.operation_id))throw Error('승인 접수 결과 확인 필요');msg.textContent='승인 요청 접수 · 예약 실행 후 결과 조회';}
  catch(e){if(live())msg.textContent='승인 결과 확인 필요 · '+(e.message||'수집 결과 조회');}
  finally{posting=false;enable();}
 }
 async function approveMB(d,b){if(!live()||posting||statusBusy||b.disabled||!mb())return;
  if(!window.confirm('MusicBrainz 신원 근거를 검토 승인할까요? 자동 배정은 활성화되지 않습니다.'))return;
  const n=seq,j=d.job;posting=true;b.disabled=true;enable();
  try{const r=await api('/v2/artist-profiles/identity-mb-review-approve',{admin:true,body:{candidate_operation_id:j.operation_id,review_sha256:d.review_sha256,provider_artist_id:j.review.provider_artist_id,confirm_preview_approval:true}});if(!live()||n!==seq)return;if(r?.state!=='W20_MB_REVIEW_QUEUED'||r.active!==false||!(/^[0-9a-f]{32}$/).test(r.operation_id))throw Error('승인 접수 확인 필요');msg.textContent='검토 승인 요청 접수 · 자동 배정 비활성';}
  catch(e){if(live()&&n===seq)msg.textContent='검토 승인 결과 확인 필요 · '+(e.message||'수집 결과 조회');}finally{posting=false;enable();}
 }
 function drawMB(d){
  if(d?.state!=='W20_MB_REVIEW_SNAPSHOT'||d.active!==false||typeof d.stale!=='boolean'||typeof d.queued!=='boolean')throw Error('MusicBrainz 검토 응답 오류');
  result.append(node('p','MusicBrainz · 증거 검토 (검토 승인만으로 자동 배정되지 않음)'));
  if(d.stale)result.append(node('p','예약 상태가 오래됐습니다. 요청은 차단됩니다.'));
  if(d.queued)result.append(node('p','검토 요청 대기 중'));
  if(d.event==='request_hold')result.append(node('p','최근 요청 보류 · 상태와 입력을 확인하세요.'));
  const j=d.job;if(!j){result.append(node('p','아직 수집 결과가 없습니다.'));return;}
  if(j.active!==false||j.assignment_submitted!==false||!['collecting','review','hold','preview_approved'].includes(j.state)||!natural(j.collected)||j.collected>2||!Array.isArray(j.tries)||j.tries.length!==2||!j.tries.every(natural))throw Error('검토 상태 응답 오류');
  result.append(node('p',String(j.scope?.key||'')+' · '+({collecting:'수집 진행',review:'검토 대기',hold:'보류',preview_approved:'검토 승인 완료'}[j.state])+' · '+j.collected+'/2장 · 시도 '+j.tries.join(' / ')));
  if(j.state==='collecting'&&Number.isFinite(j.next_due))result.append(node('p','다음 가능 시각: '+new Date(j.next_due*1000).toLocaleString('ko-KR')));
  if(j.reason)result.append(node('p','보류 사유: '+String(j.reason)));
  if(j.state==='review'||j.state==='preview_approved'){
   const r=j.review;if(!r||r.source!=='musicbrainz'||!safeId(r.provider_artist_id)||!Array.isArray(r.seed_proofs)||r.seed_proofs.length!==2)throw Error('MusicBrainz 근거 응답 오류');
   result.append(node('h4',String(r.qualifier)),node('p','Artist MBID '+r.provider_artist_id));
   for(const p of r.seed_proofs)result.append(node('p',String(p.source_title)+' · '+String(p.source_year)+' · '+String(p.track_match?.ordered_matches)+' / '+String(p.track_match?.catalog_count)+'곡 순서 일치'),node('p','Release Group '+String(p.group_id)));
   if(j.state==='review'){const b=button('MusicBrainz 검토 승인 요청',()=>void approveMB(d,b));b.disabled=d.stale||d.queued||!(/^[0-9a-f]{64}$/).test(d.review_sha256||'')||!(/^[0-9a-f]{32}$/).test(j.operation_id||'')||!scope||j.scope?.generation!==scope.generation||j.scope?.key!==scope.g.key||j.scope?.artist_id!==who.value;result.append(b);if(b.disabled)result.append(node('p','현재 그룹·신원 선택 및 후보 유효기간을 확인하세요.'));}
  }
 }
 async function readStatus(){if(!live()||statusBusy||posting)return;statusBusy=true;statusBtn.disabled=true;const n=seq,isMB=mb();try{const d=await api('/v2/artist-profiles/'+(isMB?'identity-mb-review-status':'identity-enrollment-status'),{admin:true});if(!live()||n!==seq)return;result.replaceChildren();if(isMB){drawMB(d);return;}if(d.queued)result.append(node('p','증거 수집 요청 대기 중'));if(d.approval_queued)result.append(node('p','승인 요청 대기 중'));
   if(d.state==='W20_ENROLLMENT_IDLE')result.append(node('p','아직 수집 결과가 없습니다.'));
   else if(d.state==='W20_ENROLLMENT_PROCESSING')result.append(node('p','증거 수집 중 · 승인되지 않음'));
   else if(d.state==='W20_ENROLLMENT_APPROVING')result.append(node('p','승인 검증 중 · 등록 결과 미확인'));
   else if(d.state==='W20_ENROLLMENT_APPROVED'&&d.active===true)result.append(node('p','규칙 등록 완료 · '+String(d.qualifier)+' · Discogs ID '+String(d.provider_artist_id)+' · 실행 상태는 규칙 상태에서 확인하세요.'));
   else if(d.state==='W20_ENROLLMENT_APPROVAL_HOLD')result.append(node('p','승인 보류 · 규칙 등록 여부 확인 필요 · '+String(d.reason||'확인 필요')));
   else if(d.state==='W20_ENROLLMENT_HOLD')result.append(node('p','보류 · '+String(d.reason||'확인 필요')));
   else if(d.state==='W20_ENROLLMENT_REVIEW'&&d.active===false&&Array.isArray(d.review)&&d.review.length===2){result.append(node('h4',String(d.key)+' · '+String(d.qualifier)),node('p','Discogs ID '+String(d.provider_artist_id)+' · 검토 후보 (미승인)'));for(const a of d.review)result.append(node('p',String(a.title)+' ↔ '+String(a.source_title)+' · Master '+String(a.master_id)+' · '+String(a.track_match?.ordered_matches)+' / '+String(a.track_match?.catalog_count)+'곡 순서 일치 · 공통 '+String(a.track_match?.common_matches)+'곡 / 외부 '+String(a.track_match?.source_count)+'곡 · '+String(a.source_year)+' · '+String(a.source_credit)));const approveBtn=button('검토한 규칙 승인 요청',()=>void approve(d,approveBtn));approveBtn.disabled=d.queued!==false||d.approval_queued!==false||!(/^[0-9a-f]{64}$/).test(d.review_sha256||'')||!(/^[0-9a-f]{32}$/).test(d.operation_id||'')||!(/^[1-9][0-9]{0,19}$/).test(d.provider_artist_id||'');result.append(approveBtn);if(approveBtn.disabled)result.append(node('p','다른 요청이 대기 중이거나 후보가 만료되었습니다.'));}
   else throw Error('수집 상태 응답 오류');
  }catch(e){if(live())msg.textContent='수집 상태 확인 실패 · '+(e.message||'연결 확인');}finally{statusBusy=false;if(live())statusBtn.disabled=false;}}
 setGroup(null,null);return {setGroup,dispose(){dead=true;seq++;ctl?.abort();container.replaceChildren();}};
}
