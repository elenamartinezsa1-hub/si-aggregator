(function(){
  'use strict';
  // 数据分片版：META 为轻量索引（reports 元数据 + days 清单），items 按期放在 data/<date>.js
  const META = window.SI_META || {reports:[],days:[],chunk_cap:10000,v:''};
  const CFG = window.SI_CONFIG || {};
  const CHUNKS = window.SI_CHUNKS = window.SI_CHUNKS || {};
  const REPORTS = META.reports || [];
  const DAYS = META.days || [];                    // [{date,file,count}] 新在前
  const CAP = META.chunk_cap || 10000;             // 聚合/搜索按需加载的条目上限
  const PAGE = 200;                                // 每次渲染条目数，滚动追加
  const V = META.v || '';
  const state = { mode:'date', key:'', q:'', comments:{}, cmtExpanded:new Set(), loaded:new Set(), brand:'si', lang:'bi' };

  // ---- 产品线 B：Politico Live（独立命名空间，与 SI 完全隔离）----
  const PMETA = window.POL_META || {reports:[],days:[],chunk_cap:10000,v:''};
  const PCHUNKS = window.POL_CHUNKS = window.POL_CHUNKS || {};
  const PDAYS = PMETA.days || [];
  const pdates = PDAYS.map(d=>d.date);
  const PV = PMETA.v || '';
  const pstate = { loaded:new Set() };  // POL 分片加载状态（与 SI 的 state.loaded 隔离）
  try{ state.lang = localStorage.getItem('si_lang') || 'bi'; }catch(e){}

  // ---- 产品线 C：选题雷达（独立命名空间，与 SI/POL 完全隔离；一期一个分片，整期对象）----
  const RMETA = window.RADAR_META || {issues:[],chunk_cap:10000,v:''};
  const RCHUNKS = window.RADAR_CHUNKS = window.RADAR_CHUNKS || {};
  const RDAYS = RMETA.issues || [];                // [{date,file,count,signals,cn,plans,suggest,edition,headline}] 新在前
  const rdates = RDAYS.map(d=>d.date);
  const RV = RMETA.v || '';
  const rstate = { loaded:new Set() };

  const $ = s => document.querySelector(s);
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const reportByDate = d => REPORTS.find(r=>r.date===d);
  const dates = DAYS.map(d=>d.date);
  const totalItems = DAYS.reduce((s,d)=>s+(d.count||0),0);
  const CN = ['一','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五'];
  const allSections = [...new Set(REPORTS.reduce((a,r)=>a.concat((r.sections||[]).map(s=>s.name)),[]))];
  const allSubs = [...new Set(REPORTS.reduce((a,r)=>a.concat((r.sections||[]).reduce((b,s)=>b.concat((s.subs||[]).map(x=>x.name)),[])),[]).filter(Boolean))];
  state.key = dates[0] || '';

  // 当前产品上下文的便捷判定
  const isPol = () => state.brand === 'pol';
  const isRadar = () => state.brand === 'radar';

  // ---------- 分片按需加载 ----------
  function chunkURL(date){
    const d = DAYS.find(x=>x.date===date);
    const file = d ? d.file : ('data/'+date+'.js');
    return file + (V?('?v='+V):'');
  }
  function loadChunk(date){
    return new Promise((resolve,reject)=>{
      if(!date || !DAYS.some(d=>d.date===date)) return resolve();
      if(state.loaded.has(date) && CHUNKS[date]) return resolve();
      const s=document.createElement('script');
      s.src=chunkURL(date);
      s.onload=()=>{ state.loaded.add(date); resolve(); };
      s.onerror=()=>reject(new Error('分片加载失败: '+date));
      document.head.appendChild(s);
    });
  }
  function loadedItems(){
    let arr=[];
    for(const d of dates) if(state.loaded.has(d) && CHUNKS[d]) arr=arr.concat(CHUNKS[d]);
    return arr;
  }
  // 聚合/搜索：按时间从新到旧加载分片，直到累计条数 >= CAP 或全部加载完
  async function ensureAgg(){
    let n=loadedItems().length;
    for(const d of dates){
      if(n>=CAP) break;
      if(!state.loaded.has(d)){
        try{ await loadChunk(d); }catch(e){ console.warn(e); }
        n=loadedItems().length;
      }
    }
  }

  // ---------- Politico 分片按需加载（独立状态/变量）----------
  function pChunkURL(date){
    const d = PDAYS.find(x=>x.date===date);
    const file = d ? d.file : ('pol-data/'+date+'.js');
    return file + (PV?('?v='+PV):'');
  }
  function pLoadChunk(date){
    return new Promise((resolve,reject)=>{
      if(!date || !PDAYS.some(d=>d.date===date)) return resolve();
      if(pstate.loaded.has(date) && PCHUNKS[date]) return resolve();
      const s=document.createElement('script');
      s.src=pChunkURL(date);
      s.onload=()=>{ pstate.loaded.add(date); resolve(); };
      s.onerror=()=>reject(new Error('Politico 分片加载失败: '+date));
      document.head.appendChild(s);
    });
  }
  function pLoadedItems(){
    let arr=[];
    for(const d of pdates) if(pstate.loaded.has(d) && PCHUNKS[d]) arr=arr.concat(PCHUNKS[d]);
    return arr;
  }
  async function pEnsureAgg(){
    for(const d of pdates){ if(!pstate.loaded.has(d)){ try{ await pLoadChunk(d); }catch(e){ console.warn(e); } } }
  }

  // ---------- 选题雷达分片按需加载（独立状态/变量）----------
  function rChunkURL(date){
    const d = RDAYS.find(x=>x.date===date);
    const file = d ? d.file : ('radar-data/'+date+'.js');
    return file + (RV?('?v='+RV):'');
  }
  function rLoadChunk(date){
    return new Promise((resolve,reject)=>{
      if(!date || !RDAYS.some(d=>d.date===date)) return resolve();
      if(rstate.loaded.has(date) && RCHUNKS[date]) return resolve();
      const s=document.createElement('script');
      s.src=rChunkURL(date);
      s.onload=()=>{ rstate.loaded.add(date); resolve(); };
      s.onerror=()=>reject(new Error('选题雷达分片加载失败: '+date));
      document.head.appendChild(s);
    });
  }
  async function rEnsureAgg(){
    for(const d of rdates){ if(!rstate.loaded.has(d)){ try{ await rLoadChunk(d); }catch(e){ console.warn(e); } } }
  }
  function rLoadedIssues(){
    return rdates.filter(d=>rstate.loaded.has(d) && RCHUNKS[d]).map(d=>RCHUNKS[d]);
  }

  // ---------- 匹配 / 高亮 ----------
  function matchItem(i){
    if(!state.q) return true;
    const hay=[i.title,i.body,i.source_name,i.badge,i.section,i.subsection,i.item_no,i.date].join(' ').toLowerCase();
    return hay.includes(state.q);
  }
  function hl(text){
    const s=esc(text);
    if(!state.q) return s;
    let q;
    try{ q=esc(state.q).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }catch(e){ return s; }
    try{ return s.replace(new RegExp('('+q+')','gi'),'<mark class="hl">$1</mark>'); }
    catch(e){ return s; }
  }
  // Politico 双语匹配 / 高亮（用 state.q 同一搜索框，字段含中英）
  function pMatch(i){
    if(!state.q) return true;
    const hay=[i.title_zh,i.title_en,(i.body_zh||[]).join(' '),(i.body_en||[]).join(' '),
               (i.authors||[]).join(' '),i.time_et,i.date].join(' ').toLowerCase();
    return hay.includes(state.q);
  }
  function pHighlight(text){
    const s=esc(text);
    if(!state.q) return s;
    let q;
    try{ q=esc(state.q).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }catch(e){ return s; }
    try{ return s.replace(new RegExp('('+q+')','gi'),'<mark class="hl">$1</mark>'); }
    catch(e){ return s; }
  }

  // ---------- 工具条 ----------
  function renderToolbar(){
    const sel=$('#sel');
    const modeBox=$('#modeBox');
    const langSwitch=$('#langSwitch');
    if(isPol()){
      // POL：只有「按日期」一种模式，隐藏板块/栏目按钮，显示语言切换
      modeBox.innerHTML='<button class="on" data-mode="date">按日期</button>';
      langSwitch.hidden=false;
      langSwitch.querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.lang===state.lang));
      sel.innerHTML='<option value="">全部日期</option>'+pdates.map(d=>`<option value="${d}" ${state.key===d?'selected':''}>${d}</option>`).join('');
      $('#q').placeholder='搜索国会直播：标题 / 正文 / 作者…';
      $('#hint').textContent = '按日查看直播流 · 右下角按钮切换中 / 中英 / 英';
    }else if(isRadar()){
      // 雷达：只有「按日期」一种模式；无语言按钮
      modeBox.innerHTML='<button class="on" data-mode="date">按日期</button>';
      langSwitch.hidden=true;
      sel.innerHTML='<option value="">最新一期</option>'+rdates.map(d=>`<option value="${d}" ${state.key===d?'selected':''}>${d}</option>`).join('');
      $('#q').placeholder='搜索选题雷达：标题 / 关键词 / 监测面…';
      $('#hint').textContent = '按日期查看 · 美方信号 × 国内关注点 × 交叉策划';
    }else{
      modeBox.innerHTML='<button class="on" data-mode="date">按日期</button><button data-mode="section">按板块</button><button data-mode="subsection">按栏目</button>';
      langSwitch.hidden=true;
      if(state.mode==='date'){
        sel.innerHTML='<option value="">全部日期</option>'+dates.map(d=>`<option value="${d}" ${state.key===d?'selected':''}>${d}</option>`).join('');
      }else if(state.mode==='section'){
        sel.innerHTML='<option value="">全部板块</option>'+allSections.map(s=>`<option value="${esc(s)}" ${state.key===s?'selected':''}>${esc(s)}</option>`).join('');
      }else{
        sel.innerHTML='<option value="">全部栏目</option>'+allSubs.map(s=>`<option value="${esc(s)}" ${state.key===s?'selected':''}>${esc(s)}</option>`).join('');
      }
      $('#q').placeholder='全局搜索：标题 / 正文 / 信源 / 板块…';
      $('#hint').textContent = state.mode==='date' ? '默认显示最新一期完整报告' : '跨日期聚合 · 点条目评论可匿名留言';
    }
  }
  async function prepareView(){
    if(isRadar()){
      try{
        if(state.q) await rEnsureAgg();
        else if(state.mode==='date' && state.key) await rLoadChunk(state.key);
        else await rLoadChunk(rdates[0]);
      }catch(e){ console.warn(e); }
      return;
    }
    if(isPol()){
      if(state.q) await pEnsureAgg();
      else if(state.mode==='date' && state.key) await pLoadChunk(state.key);
      else await pEnsureAgg();
      return;
    }
    if(state.q) await ensureAgg();
    else if(state.mode==='date' && state.key && reportByDate(state.key)) await loadChunk(state.key);
    else await ensureAgg();
  }
  // 事件委托：mode 按钮每次 renderToolbar 会重建，故绑在容器上
  $('#modeBox').addEventListener('click',async e=>{
    const b=e.target.closest('button[data-mode]');
    if(!b) return;
    $('#modeBox').querySelectorAll('button').forEach(x=>x.classList.remove('on'));
    b.classList.add('on');
    state.mode=b.dataset.mode;
    state.key = state.mode==='date' ? (isRadar()?(rdates[0]||''):(isPol()?pdates[0]:dates[0])) : '';
    $('#hint').textContent='数据加载中…';
    await prepareView();
    renderToolbar(); render();
    window.scrollTo({top:0,behavior:'smooth'});
  });
  $('#langSwitch').addEventListener('click',async e=>{
    const b=e.target.closest('button[data-lang]');
    if(!b) return;
    state.lang=b.dataset.lang;
    try{ localStorage.setItem('si_lang',state.lang); }catch(e){}
    $('#langSwitch').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));
    render();
  });
  $('#sel').addEventListener('change',async e=>{ state.key=e.target.value; $('#hint').textContent='数据加载中…'; await prepareView(); render(); });
  let qt;
  $('#q').addEventListener('input',e=>{
    clearTimeout(qt);
    qt=setTimeout(async()=>{ state.q=e.target.value.trim().toLowerCase(); $('#hint').textContent='数据加载中…'; await prepareView(); render(); },200);
  });

  // ---------- 分页渲染：section 骨架完整建立，items 按页填入其内部容器 ----------
  // 关键：section / sub-head / items 必须构成完整闭合的 DOM 子树。
  // 旧实现把 <section> 开标签与 items 拆成独立片段逐个 insertAdjacentHTML，
  // 浏览器会自动闭合开标签，导致 items/sub-head 溢出成 section 的兄弟节点，
  // .section 的 padding/背景/边框失效 —— 表现为行间距错乱、板块标题与正文糊在一起。
  let fillQueue=[], fillIdx=0, shown=0, total=0;
  function resetContent(){
    $('#cover').innerHTML=''; $('#sidebar').innerHTML=''; $('#content').innerHTML='';
    fillQueue=[]; fillIdx=0; shown=0; total=0;
  }
  function updateHint(){
    if(isRadar()){
      if(state.q) $('#hint').textContent=`雷达搜索 · 命中 ${total} 条 · 已加载 ${rstate.loaded.size}/${rdates.length} 期`;
      else $('#hint').textContent='按日期查看 · 美方信号 × 国内关注点 × 交叉策划';
      return;
    }
    if(isPol()){
      if(state.q) $('#hint').textContent=`直播搜索 · ${shown}/${total} 条显示 · 已加载 ${pLoadedItems().length} 条`;
      else $('#hint').textContent=`国会直播 · ${shown}/${total} 条`;
      return;
    }
    if(state.q) $('#hint').textContent=`全局搜索 · ${shown}/${total} 条显示 · 已加载 ${loadedItems().length} 条`;
    else if(state.mode==='date' && state.key) $('#hint').textContent='默认显示最新一期完整报告';
    else $('#hint').textContent=`聚合视图 · ${shown}/${total} 条显示 · 已加载 ${loadedItems().length} 条`;
  }
  function appendBatch(){
    let count=0;
    while(fillIdx<fillQueue.length && count<PAGE){
      const job=fillQueue[fillIdx++];
      job.box.insertAdjacentHTML('beforeend', job.html);
      if(job.n){ count+=job.n; shown+=job.n; }
    }
    paintPreviews();
    updateHint();
  }
  let scrollBusy=false;
  window.addEventListener('scroll',()=>{
    if(scrollBusy || fillIdx>=fillQueue.length) return;
    if(window.innerHeight+window.scrollY < document.documentElement.scrollHeight-600) return;
    scrollBusy=true;
    // 用 setTimeout 而非 rAF：后台标签页/隐藏 iframe 里 rAF 会被暂停，setTimeout 仍执行
    setTimeout(()=>{ appendBatch(); scrollBusy=false; },16);
  },{passive:true});

  // ---------- 封面 / 目录 / 总览 ----------
  function coverHTML(r){
    if(!r) return `<div class="eyebrow">Situation Awareness · Aggregator</div>
      <h1>态势感知聚合站</h1>
      <div class="sub">按日期 / 板块 / 栏目多维重组每日态势感知</div>
      <div class="meta"><div>条目<b>${totalItems}</b></div><div>日期<b>${dates.length}</b></div><div>板块<b>${allSections.length}</b></div><div>栏目<b>${allSubs.length}</b></div></div>`;
    const meta=(r.cover_meta&&r.cover_meta.length?r.cover_meta:[{k:'报告期',v:r.date}]).map(m=>`<div>${esc(m.k)}<b>${esc(m.v)}</b></div>`).join('');
    return `<div class="eyebrow">${esc(r.eyebrow||'Situation Awareness Report · OSINT')}</div>
      <h1>态势感知报告</h1>
      <div class="sub">${esc(r.sub||'')}</div>
      ${r.stamp?`<div class="stamp">${esc(r.stamp)}</div>`:''}
      <div class="meta">${meta}</div>`;
  }
  function sidebarHTML(toc){
    return `<h3>目录</h3>${toc}<div class="toc-foot">信源均为公开来源一手页面；点击条目下方「评论」可匿名留言，访客无法删除。</div>`;
  }
  function reportTOC(r){
    let toc=`<a href="#overview" class="toc-item"><span class="toc-no">◈</span>态势总览<span class="toc-count">摘要</span></a>`;
    (r.sections||[]).forEach(s=>{ toc+=`<a href="#sec-${s.no}" class="toc-item"><span class="toc-no">${String(s.no).padStart(2,'0')}</span>${esc(s.name)}<span class="toc-count">${s.count||''}</span></a>`; });
    toc+=`<a href="#sources" class="toc-item"><span class="toc-no">◈</span>附录·本期实用信源<span class="toc-count">${(r.sources||[]).length}</span></a>`;
    return toc;
  }
  function summaryHTML(r, lead){
    const metrics=((r&&r.metrics)||[]).map(m=>{
      const mm=String(m.v).match(/^([\d.]+)(.*)$/);
      const v=mm?`${mm[1]}<small>${esc(mm[2])}</small>`:esc(m.v);
      return `<div class="metric"><div class="v">${v}</div><div class="k">${esc(m.k)}</div></div>`;
    }).join('');
    return `<div class="summary" id="overview"><h2>态势总览</h2><p class="lead">${esc(lead||'')}</p><div class="metrics">${metrics}</div>${(r&&r.keylines)?`<div class="keylines">${r.keylines}</div>`:''}</div>`;
  }

  // ---------- 条目 ----------
  function itemHTML(i, showDate){
    const cls=i.badge_class||'';
    const dateTag=showDate?`<span class="item-date">${esc(i.date)}</span>`:'';
    const cnt=(state.comments[i.id]||[]).length;
    const has=cnt>0;
    return `<article class="item" data-id="${i.id}">
      <div class="item-head"><span class="item-no">${esc(i.item_no)}</span><h4>${hl(i.title)}</h4></div>
      <div class="item-body"><p>${hl(i.body)}</p></div>
      <div class="item-foot">
        <div class="source"><span class="badge ${cls}">${esc(i.badge)}</span><span class="src-name">${hl(i.source_name)}</span>${dateTag}</div>
        <div style="display:flex;align-items:center;gap:14px">
          ${i.source_url?`<a class="src-link" href="${esc(i.source_url)}" target="_blank" rel="noopener">原文链接 ↗</a>`:''}
          <button class="cmt-toggle" data-id="${i.id}">${has?`评论 (${cnt})`:'评论'} ▾</button>
        </div>
      </div>
      <div class="cmt-area${has?' on preview':''}" id="cmt-${i.id}">
        <div class="cmt-preview" id="prev-${i.id}"></div>
        <div class="cmt-list" id="list-${i.id}"></div>
        <div class="cmt-form">
          <input type="text" class="c-author" placeholder="昵称" maxlength="40">
          <textarea class="c-body" placeholder="写下你的评论…" maxlength="2000"></textarea>
          <div class="cmt-form-foot">
            <span class="cmt-count" data-for="${i.id}">0 / 2000</span>
            <button class="c-submit" data-id="${i.id}">发表评论</button>
          </div>
        </div>
      </div>
    </article>`;
  }
  // 一次性插入完整闭合的 html 块（summary / sources / empty），不参与分页。
  function pushRaw(html){ if(html) $('#content').insertAdjacentHTML('beforeend', html); }
  // 建立完整闭合的 section 骨架（含 sec-head + sec-note），返回其内部 items 容器引用。
  // 后续 sub-head 与条目都填入该容器，保证 section 不被浏览器提前闭合，版式层级与原始报告一致。
  function addSection(id, headHtml){
    const wrap=document.createElement('div');
    wrap.innerHTML=`<section id="${id}" class="section">${headHtml}<div class="items"></div></section>`;
    const sec=wrap.firstElementChild;
    $('#content').appendChild(sec);
    return sec.querySelector('.items');
  }
  // 登记一段非条目 html（sub-head，n=0 不占分页计数）填入指定 items 容器。
  function queueFill(box, html){ fillQueue.push({box, html, n:0}); }
  // 把条目按页登记进填充队列，目标是某个 section 内部的 items 容器。
  function queueItems(box, arr, showDate){
    for(let p=0;p<arr.length;p+=PAGE){
      const slice=arr.slice(p,p+PAGE);
      fillQueue.push({box, html:slice.map(i=>itemHTML(i,showDate)).join(''), n:slice.length});
    }
  }
  function sourcesHTML(r){
    if(!r.sources||!r.sources.length) return '';
    const byGroup={};
    r.sources.forEach(s=>{(byGroup[s.group]=byGroup[s.group]||[]).push(s);});
    let h=`<section id="sources" class="section">
      <div class="sec-head"><div class="sec-title-wrap"><span class="sec-bar lv-info"></span><h2>附录：本期实用信源</h2></div><span class="level-pill lv-info">展示</span></div>
      <p class="sec-note">下列为本期报告实际引用的原始信源，按类型分组，标注各自的引用条数。</p>`;
    Object.keys(byGroup).forEach(g=>{
      h+=`<div class="dir-group"><h3><span class="badge ${byGroup[g][0].badge_class}">${esc(g.split(' ')[0])}</span> ${esc(g)}</h3>
        <table class="dir-table"><thead><tr><th>信源</th><th>域名</th><th>引用</th></tr></thead><tbody>
        ${byGroup[g].map(s=>`<tr><td class="d-name">${esc(s.name)}</td><td class="d-dom">${esc(s.domain)}</td><td>${esc(s.use)}</td></tr>`).join('')}
        </tbody></table></div>`;
    });
    return h+`</section>`;
  }

  // ---------- 单期报告视图（版式与原报告一致）----------
  function buildDateReport(r){
    const items=loadedItems().filter(i=>i.date===r.date);
    resetContent();
    $('#cover').innerHTML=coverHTML(r);
    $('#sidebar').innerHTML=sidebarHTML(reportTOC(r));
    pushRaw(summaryHTML(r, r.lead));
    (r.sections||[]).forEach(s=>{
      const secItems=items.filter(i=>i.section===s.name);
      const bar=s.bar_class||s.level_class||'lv-info';
      const head=`<div class="sec-head"><div class="sec-title-wrap"><span class="sec-bar ${bar}"></span><h2>${CN[s.no-1]||s.no}、${esc(s.name)}</h2></div>
        ${s.level?`<span class="level-pill ${s.level_class}">${esc(s.level)}</span>`:''}</div>
        ${s.note?`<p class="sec-note">${esc(s.note)}</p>`:''}`;
      const box=addSection('sec-'+s.no, head);
      const covered=new Set();
      (s.subs||[]).forEach(sub=>{
        const subItems=secItems.filter(i=>i.subsection===sub.name);
        subItems.forEach(i=>covered.add(i.id));
        if(!subItems.length) return;
        queueFill(box, `<div class="sub-head"><span class="sub-no">${sub.no}</span><h3>${esc(sub.name)}</h3><span class="sub-count">${subItems.length} 条</span></div>`);
        queueItems(box, subItems, false);
      });
      const rest=secItems.filter(i=>!covered.has(i.id));
      if(rest.length) queueItems(box, rest, false);
    });
    total=items.length;
    const su=sourcesHTML(r); if(su) pushRaw(su);
    appendBatch();
  }

  // ---------- 分组排序 ----------
  function groupKeySort(groups){
    return (a,b)=>{
      const da=(groups[a]||[]).reduce((m,i)=>i.date>m?i.date:m,'');
      const db=(groups[b]||[]).reduce((m,i)=>i.date>m?i.date:m,'');
      if(da!==db) return da<db?1:-1;
      return groups[b].length-groups[a].length;
    };
  }
  function subKeySort(subMap){
    return (a,b)=>{
      const da=(subMap[a]||[]).reduce((m,i)=>i.date>m?i.date:m,'');
      const db=(subMap[b]||[]).reduce((m,i)=>i.date>m?i.date:m,'');
      if(da!==db) return da<db?1:-1;
      return (subMap[a][0].subsection_no||0)-(subMap[b][0].subsection_no||0);
    };
  }
  function byDateDesc(a,b){ return a.date===b.date?0:(a.date<b.date?1:-1); }

  // ---------- 聚合视图（全部日期 / 板块 / 栏目）----------
  function buildAgg(){
    let list=loadedItems().slice();
    if(state.key) list=list.filter(i=>(state.mode==='section'?i.section:i.subsection)===state.key);
    if(state.q) list=list.filter(i=>[i.title,i.body,i.source_name,i.section,i.subsection].join(' ').toLowerCase().includes(state.q));
    const groups={};
    list.forEach(i=>{const k=state.mode==='section'?i.section:i.subsection;(groups[k]=groups[k]||[]).push(i);});
    const keys=Object.keys(groups).sort(groupKeySort(groups));
    resetContent();
    $('#cover').innerHTML=coverHTML(null);
    let toc=`<a href="#overview" class="toc-item"><span class="toc-no">◈</span>${state.mode==='section'?'板块':'栏目'}聚合<span class="toc-count">${list.length}</span></a>`;
    pushRaw(`<div class="summary"><h2>${state.mode==='section'?'板块':'栏目'}聚合${state.key?` · ${esc(state.key)}`:''}</h2>
      <p class="lead">跨 ${state.loaded.size} 期报告 · 共 ${list.length} 条条目${state.q?` · 搜索「${esc(state.q)}」`:''}</p></div>`);
    total=list.length;
    if(!list.length){ $('#sidebar').innerHTML=sidebarHTML(toc); pushRaw(`<div class="empty">没有匹配的条目</div>`); appendBatch(); return; }
    keys.forEach((k,gi)=>{
      const arr=groups[k];
      toc+=`<a href="#g-${gi}" class="toc-item"><span class="toc-no">${String(gi+1).padStart(2,'0')}</span>${esc(k)}<span class="toc-count">${arr.length}</span></a>`;
      const head=`<div class="sec-head"><div class="sec-title-wrap"><span class="sec-bar lv-info"></span><h2>${esc(k)}</h2></div><span class="level-pill lv-info">${arr.length} 条</span></div>`;
      const box=addSection('g-'+gi, head);
      if(state.mode==='section'){
        const subMap={};
        arr.forEach(i=>{const sk=i.subsection||'其他';(subMap[sk]=subMap[sk]||[]).push(i);});
        Object.keys(subMap).sort(subKeySort(subMap)).forEach(sk=>{
          queueFill(box, `<div class="sub-head"><span class="sub-no">${subMap[sk][0].subsection_no||'◈'}</span><h3>${esc(sk)}</h3><span class="sub-count">${subMap[sk].length} 条</span></div>`);
          queueItems(box, subMap[sk].sort(byDateDesc), true);
        });
      } else {
        queueItems(box, arr.sort(byDateDesc), true);
      }
    });
    $('#sidebar').innerHTML=sidebarHTML(toc);
    appendBatch();
  }

  // ---------- 全局搜索结果 ----------
  function buildSearch(){
    const list=loadedItems().filter(matchItem).sort(byDateDesc);
    const groups={};
    list.forEach(i=>{const k=i.section||'其他';(groups[k]=groups[k]||[]).push(i);});
    const keys=Object.keys(groups).sort(groupKeySort(groups));
    resetContent();
    $('#cover').innerHTML=coverHTML(null);
    let toc=`<a href="#overview" class="toc-item"><span class="toc-no">◈</span>搜索结果<span class="toc-count">${list.length}</span></a>`;
    pushRaw(`<div class="summary"><h2>搜索结果</h2>
      <p class="lead">关键词「${esc(state.q)}」· 命中 <b>${list.length}</b> 条 · 跨 ${new Set(list.map(i=>i.date)).size} 期报告</p></div>`);
    total=list.length;
    if(!list.length){ $('#sidebar').innerHTML=sidebarHTML(toc); pushRaw(`<div class="empty">没有匹配的条目，换个关键词试试</div>`); appendBatch(); return; }
    keys.forEach((k,gi)=>{
      const arr=groups[k];
      toc+=`<a href="#g-${gi}" class="toc-item"><span class="toc-no">${String(gi+1).padStart(2,'0')}</span>${esc(k)}<span class="toc-count">${arr.length}</span></a>`;
      const head=`<div class="sec-head"><div class="sec-title-wrap"><span class="sec-bar lv-info"></span><h2>${esc(k)}</h2></div><span class="level-pill lv-info">${arr.length} 条</span></div>`;
      const box=addSection('g-'+gi, head);
      queueItems(box, arr, true);
    });
    $('#sidebar').innerHTML=sidebarHTML(toc);
    appendBatch();
  }

  // ==================== Politico Live 视图（独立渲染，与 SI 完全隔离）====================
  function pDayMeta(date){ return PDAYS.find(d=>d.date===date) || {}; }
  function pCoverHTML(){
    return `<div class="eyebrow">POLITICO LIVE · 美国国会直播</div>
      <h1>美国国会滚动直播</h1>
      <div class="sub">官方直播流逐条双语还原 · ${pdates.length} 个日期 / ${PDAYS.reduce((s,d)=>s+(d.count||0),0)} 条更新</div>
      <div class="meta"><div>覆盖日期<b>${pdates.length}</b></div><div>直播条目<b>${PDAYS.reduce((s,d)=>s+(d.count||0),0)}</b></div><div>语言<b>中 / 中英 / 英</b></div><div>来源<b>POLITICO</b></div></div>`;
  }
  function pSidebarHTML(toc){
    return `<h3>目录</h3>${toc}<div class="toc-foot">美国国会直播，双语仅限条目标题与正文；点条目下方「评论」可匿名留言，与态势感知评论相互隔离。</div>`;
  }
  // 单条 POL 直播条目：结构兼容现有评论组件（data-id / cmt-toggle / cmt-area）
  function pItemHTML(i){
    const cnt=(state.comments[i.id]||[]).length, has=cnt>0;
    const zh=(i.body_zh||[]).map(p=>`<p>${pHighlight(p)}</p>`).join('');
    const en=(i.body_en||[]).map(p=>`<p>${pHighlight(p)}</p>`).join('');
    let title, body;
    if(state.lang==='cn'){ title=pHighlight(i.title_zh); body=zh; }
    else if(state.lang==='en'){ title=pHighlight(i.title_en); body=en; }
    else{ title=`${pHighlight(i.title_zh)} <span class="pol-en">/ ${pHighlight(i.title_en)}</span>`;
          body=zh + (en?`<div class="pol-en-block">${en}</div>`:''); }
    const authors=(i.authors||[]).length?`<span class="pol-authors">${esc((i.authors||[]).join('、'))}</span>`:'';
    return `<article class="item" data-id="${esc(i.id)}">
      <div class="item-head"><span class="item-no">${String(i.item_no||'').padStart(2,'0')}</span>
        <h4><span class="pol-time">${esc(i.time_et||'')}</span>${i.rel?`<span class="pol-rel">${esc(i.rel)}</span> `:''}${title}</h4></div>
      ${i.image?`<img class="pol-img" src="${esc(i.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:''}
      <div class="item-body">${body}</div>
      <div class="item-foot">
        <div class="source">${authors}</div>
        <div style="display:flex;align-items:center;gap:14px">
          ${i.url?`<a class="src-link" href="${esc(i.url)}" target="_blank" rel="noopener">原文链接 ↗</a>`:''}
          <button class="cmt-toggle" data-id="${esc(i.id)}">${has?`评论 (${cnt})`:'评论'} ▾</button>
        </div>
      </div>
      <div class="cmt-area${has?' on preview':''}" id="cmt-${esc(i.id)}">
        <div class="cmt-preview" id="prev-${esc(i.id)}"></div>
        <div class="cmt-list" id="list-${esc(i.id)}"></div>
        <div class="cmt-form">
          <input type="text" class="c-author" placeholder="昵称" maxlength="40">
          <textarea class="c-body" placeholder="写下你的评论…" maxlength="2000"></textarea>
          <div class="cmt-form-foot">
            <span class="cmt-count" data-for="${esc(i.id)}">0 / 2000</span>
            <button class="c-submit" data-id="${esc(i.id)}">发表评论</button>
          </div>
        </div>
      </div>
    </article>`;
  }
  function buildPolDate(date){
    const meta=pDayMeta(date);
    const list=pLoadedItems().filter(i=>i.date===date);
    resetContent();
    $('#cover').innerHTML=pCoverHTML();
    let toc=`<a href="#overview" class="toc-item"><span class="toc-no">◈</span>直播总览<span class="toc-count">${list.length} 条</span></a>`;
    toc+=`<a href="#pol-stream" class="toc-item"><span class="toc-no">01</span>当日直播流<span class="toc-count">${list.length}</span></a>`;
    $('#sidebar').innerHTML=pSidebarHTML(toc);
    pushRaw(`<div class="summary" id="overview"><h2>${esc(date)} · 直播总览</h2>
      <p class="lead">美国国会滚动直播 · 当日 ${list.length} 条更新${meta.date_modified?` · 最后更新 ${esc(meta.date_modified)}`:''}</p>
      <div class="pol-metrics">
        <div class="metric"><div class="v">${list.length}<small> 条</small></div><div class="k">当日更新</div></div>
        <div class="metric"><div class="v">${(meta.authors||[]).length}<small> 人</small></div><div class="k">记者团队</div></div>
        <div class="metric"><div class="v">POLITICO</div><div class="k">原始来源</div></div>
      </div></div>`);
    const head=`<div class="sec-head"><div class="sec-title-wrap"><span class="sec-bar lv-high"></span><h2>当日直播流</h2></div><span class="level-pill lv-high">${list.length} 条</span></div>`;
    const box=addSection('pol-stream', head);
    queueItemsPol(box, list);
    total=list.length;
    appendBatch();
  }
  function queueItemsPol(box, arr){
    for(let p=0;p<arr.length;p+=PAGE){
      const slice=arr.slice(p,p+PAGE);
      fillQueue.push({box, html:slice.map(i=>pItemHTML(i)).join(''), n:slice.length});
    }
  }
  function buildPolSearch(){
    const list=pLoadedItems().filter(pMatch).sort(byDateDesc);
    resetContent();
    $('#cover').innerHTML=pCoverHTML();
    let toc=`<a href="#overview" class="toc-item"><span class="toc-no">◈</span>搜索结果<span class="toc-count">${list.length}</span></a>`;
    $('#sidebar').innerHTML=pSidebarHTML(toc);
    pushRaw(`<div class="summary" id="overview"><h2>搜索结果</h2>
      <p class="lead">关键词「${esc(state.q)}」· 命中 <b>${list.length}</b> 条 · 跨 ${new Set(list.map(i=>i.date)).size} 个日期</p></div>`);
    total=list.length;
    if(!list.length){ pushRaw(`<div class="empty">没有匹配的条目，换个关键词试试</div>`); appendBatch(); return; }
    const head=`<div class="sec-head"><div class="sec-title-wrap"><span class="sec-bar lv-high"></span><h2>命中条目</h2></div><span class="level-pill lv-high">${list.length} 条</span></div>`;
    const box=addSection('pol-hits', head);
    queueItemsPol(box, list);
    appendBatch();
  }

  // ==================== 选题雷达视图（独立渲染，与 SI/POL 隔离；无评论）====================
  function rCoverHTML(){
    const sum=k=>RDAYS.reduce((s,d)=>s+(d[k]||0),0);
    return `<div class="eyebrow">TOPIC RADAR · 选题雷达</div>
      <h1>选题雷达</h1>
      <div class="sub">美方方向选题信号 × 国内领导关注点 × 交叉策划</div>
      <div class="meta"><div>期数<b>${rdates.length}</b></div><div>候选信号<b>${sum('signals')}</b></div><div>国内关注点<b>${sum('cn')}</b></div><div>交叉策划<b>${sum('plans')}</b></div></div>`;
  }
  function rSidebarHTML(toc){
    return `<h3>目录</h3>${toc}<div class="toc-foot">每日选题底稿：美方信号取自态势感知与 Politico Live，国内关注点取自官方源；判断与取舍由负责人定夺。</div>`;
  }
  function rTags(arr){ return `<div class="r-tags">${arr.filter(Boolean).join('')}</div>`; }
  function rSignalCard(s){
    const prio=s.priority||'中';
    const pcls=prio==='高'?'r-prio-high':(prio==='低'?'r-prio-low':'r-prio-mid');
    const tags=rTags([
      `<span class="r-tag ${pcls}">优先级 ${esc(prio)}</span>`,
      s.theme?`<span class="r-tag">${hl(s.theme)}</span>`:'',
      s.dup?`<span class="r-tag">${hl(s.dup)}</span>`:'',
      s.status?`<span class="r-tag">${hl(s.status)}</span>`:''
    ]);
    const anchors=(s.anchors||[]).map(a=>`<div class="r-anchor">
        <div class="r-a-head"><span class="r-a-date">${esc(a.date||'')}</span><span>${hl(a.src||'')}</span>${a.url?`<a href="${esc(a.url)}" target="_blank" rel="noopener">原文 ↗</a>`:''}</div>
        <p>${hl(a.text||'')}</p></div>`).join('');
    const T5=[['principle','法理/原则立纲'],['reframe','价值重框'],['mechanism','机制挂靠'],['neutral','中性立场'],['window','触发窗口']];
    const t5=s.test5?`<div class="r-test5">${T5.map(([k,n])=>`<span class="r-t5${s.test5[k]?' on':''}">${n}</span>`).join('')}</div>`:'';
    return `<article class="item" id="${esc(s.id)}" data-id="${esc(s.id)}">
      <div class="item-head"><span class="item-no">${esc(s.id)}</span><h4>${hl(s.title||'')}</h4></div>
      ${tags}
      <div class="item-body">
        <p class="r-angle"><b>看点</b>${hl(s.angle||'')}</p>
        <div class="r-sub">事实锚点</div>${anchors}
        ${s.signal?`<p class="r-meta"><b>时点</b>${hl(s.signal)}</p>`:''}
        ${s.window?`<p class="r-meta"><b>窗口</b>${hl(s.window)}</p>`:''}
        ${s.verify?`<p class="r-meta"><b>待验证</b>${hl(s.verify)}</p>`:''}
        <p class="r-meta"><b>查重</b>${hl(s.dup||'')}${s.dup_ref?' · 参照：'+hl(s.dup_ref):''}${s.dup_diff?' · 差异：'+hl(s.dup_diff):''}</p>
        ${t5}
      </div>
    </article>`;
  }
  function rCnCard(c){
    const core=String(c.level||'').indexOf('核心')>=0;
    const lvTag=core?`<span class="r-tag r-core">核心 · 总书记</span>`:(c.level?`<span class="r-tag">${esc(c.level)}</span>`:'');
    return `<article class="item" id="${esc(c.id)}" data-id="${esc(c.id)}">
      <div class="item-head"><span class="item-no">${esc(c.id)}</span><h4>${hl(c.title||'')}</h4></div>
      ${rTags([lvTag, c.type?`<span class="r-tag">${esc(c.type)}</span>`:'', c.date?`<span class="r-tag">${esc(c.date)}</span>`:''])}
      <div class="item-body">
        <p class="r-angle"><b>关注点</b>${hl(c.focus||'')}</p>
        ${c.link_theme?`<p class="r-meta"><b>对接</b>${hl(c.link_theme)}</p>`:''}
      </div>
      <div class="item-foot">
        <div class="source"><span class="src-name">${hl(c.src||'')}</span></div>
        <div>${c.url?`<a class="src-link" href="${esc(c.url)}" target="_blank" rel="noopener">原文链接 ↗</a>`:''}</div>
      </div>
    </article>`;
  }
  function rPlanCard(p){
    const st=p.status||'';
    const scls=st==='建议上报'?'r-suggest':(st==='备选'?'r-alt':'r-watch');
    const tags=rTags([
      p.form?`<span class="r-tag r-form">${esc(p.form)}</span>`:'',
      st?`<span class="r-tag ${scls}">${esc(st)}</span>`:'',
      p.priority?`<span class="r-tag">优先级 ${esc(p.priority)}</span>`:''
    ]);
    const kv=(k,v,cls)=>`<div class="r-k">${k}</div><div class="r-v ${cls||''}">${hl(v||'')}</div>`;
    const refs=[...(p.signals||[]),...(p.cn||[])].map(x=>`<span class="r-ref">${esc(x)}</span>`).join('');
    return `<article class="item plan-item" id="${esc(p.id)}" data-id="${esc(p.id)}">
      <div class="item-head"><span class="item-no">${esc(p.id)}</span><h4>${hl(p.title||'')}</h4></div>
      ${tags}
      <div class="item-body">
        <div class="r-kv">
          ${kv('交错逻辑', p.logic)}
          ${kv('判断落点', p.thesis, 'thesis')}
          ${kv('时机窗口', p.window)}
          ${p.risk?kv('风险提示', p.risk, 'risk'):''}
          ${kv('待补证据', p.todo)}
          ${kv('查重', p.dup)}
        </div>
        ${refs?`<div class="r-refs"><span class="r-sub" style="margin:0">挂接</span>${refs}</div>`:''}
      </div>
    </article>`;
  }
  function rSecHead(title, count, note){
    return `<div class="sec-head"><div class="sec-title-wrap"><span class="sec-bar lv-info"></span><h2>${esc(title)}</h2></div><span class="level-pill lv-info">${count} 条</span></div>${note?`<p class="sec-note">${esc(note)}</p>`:''}`;
  }
  function buildRadarIssue(date){
    const it=RCHUNKS[date];
    if(!it) return;
    resetContent();
    $('#cover').innerHTML=rCoverHTML();
    const sig=it.signals||[], cn=it.cn||[], plans=it.plans||[], cal=it.calendar||[];
    const nSuggest=plans.filter(p=>p.status==='建议上报').length;
    let toc=`<a href="#overview" class="toc-item"><span class="toc-no">◈</span>今日判断<span class="toc-count">摘要</span></a>`;
    toc+=`<a href="#r-signals" class="toc-item"><span class="toc-no">01</span>美方方向 · 选题信号<span class="toc-count">${sig.length}</span></a>`;
    toc+=`<a href="#r-cn" class="toc-item"><span class="toc-no">02</span>国内关注点<span class="toc-count">${cn.length}</span></a>`;
    toc+=`<a href="#r-plans" class="toc-item"><span class="toc-no">03</span>交叉策划<span class="toc-count">${plans.length}</span></a>`;
    toc+=`<a href="#r-cal" class="toc-item"><span class="toc-no">04</span>窗口日历<span class="toc-count">${cal.length}</span></a>`;
    $('#sidebar').innerHTML=rSidebarHTML(toc);
    const w=it.window||{};
    pushRaw(`<div class="summary" id="overview">
      <h2>${hl(it.headline||'今日判断')}</h2>
      <p class="lead">${hl(it.take||'')}</p>
      <div class="metrics">
        <div class="metric"><div class="v">${sig.length}<small> 条</small></div><div class="k">美方方向 · 候选信号</div></div>
        <div class="metric"><div class="v">${cn.length}<small> 条</small></div><div class="k">国内关注点</div></div>
        <div class="metric"><div class="v">${plans.length}<small> 条</small></div><div class="k">交叉策划</div></div>
        <div class="metric"><div class="v">${nSuggest}<small> 条</small></div><div class="k">建议上报</div></div>
      </div>
      <p class="r-src">数据窗口：美方 ${esc(w.us||'—')} ｜ 国内 ${esc(w.cn||'—')} ｜ 第 ${esc(it.edition||1)} 期 · ${esc(it.weekday||'')} ${esc(it.date||date)}</p>
    </div>`);
    const sec1=addSection('r-signals', rSecHead('一、美方方向 · 选题信号', sig.length, '从当日态势感知 13 板块与 Politico Live 挑出的异动；每条注明监测面、查重与事实锚点，标题为判断式拟题。'));
    queueFill(sec1, sig.map(rSignalCard).join(''));
    const sec2=addSection('r-cn', rSecHead('二、国内关注点 · 领导关注', cn.length, '按优先级排列：核心·总书记 > 中央 > 部门 > 机制与数据；只收能与美方监测面对接的条目。'));
    queueFill(sec2, cn.map(rCnCard).join(''));
    const sec3=addSection('r-plans', rSecHead('三、交叉策划 · 内参选题建议', plans.length, '每条至少挂 1 条美方信号 + 1 条国内关注点；形态分 主动谋报 / 命题快反 / 数据驱动 / 风险提示；是否上报由负责人定夺。'));
    queueFill(sec3, plans.map(rPlanCard).join(''));
    const sec4=addSection('r-cal', rSecHead('四、窗口日历 · 未来 30 天机制节点', cal.length, ''));
    if(cal.length){
      const rows=cal.map(c=>`<tr class="${c.level==='high'?'hi':''}"><td>${esc(c.date||'')}</td><td>${hl(c.label||'')}</td><td class="r-cal-note">${hl(c.note||'')}</td></tr>`).join('');
      queueFill(sec4, `<table class="r-cal"><thead><tr><th>日期</th><th>节点</th><th>说明</th></tr></thead><tbody>${rows}</tbody></table>`);
    }else{
      queueFill(sec4, `<div class="empty" style="padding:20px">暂无节点</div>`);
    }
    total=sig.length+cn.length+plans.length;
    appendBatch();
  }
  function rHit(x, fields){
    const hay=fields.map(f=>Array.isArray(x[f])?(x[f]||[]).join(' '):(x[f]||'')).join(' ').toLowerCase();
    const an=(x.anchors||[]).map(a=>[a.text,a.src].join(' ')).join(' ').toLowerCase();
    return (hay+' '+an).includes(state.q);
  }
  function buildRadarSearch(){
    const issues=rLoadedIssues();
    const sigH=[], cnH=[], planH=[];
    issues.forEach(it=>{
      (it.signals||[]).filter(x=>rHit(x,['id','title','angle','theme','themes','signal','verify','status','dup'])).forEach(x=>sigH.push(x));
      (it.cn||[]).filter(x=>rHit(x,['id','title','focus','link_theme','src','type','tags'])).forEach(x=>cnH.push(x));
      (it.plans||[]).filter(x=>rHit(x,['id','title','logic','thesis','window','risk','todo','form','status','dup','signals','cn'])).forEach(x=>planH.push(x));
    });
    resetContent();
    $('#cover').innerHTML=rCoverHTML();
    const n=sigH.length+cnH.length+planH.length;
    let toc=`<a href="#overview" class="toc-item"><span class="toc-no">◈</span>搜索结果<span class="toc-count">${n}</span></a>`;
    if(sigH.length) toc+=`<a href="#rs" class="toc-item"><span class="toc-no">01</span>候选信号<span class="toc-count">${sigH.length}</span></a>`;
    if(cnH.length) toc+=`<a href="#rc" class="toc-item"><span class="toc-no">02</span>国内关注点<span class="toc-count">${cnH.length}</span></a>`;
    if(planH.length) toc+=`<a href="#rp" class="toc-item"><span class="toc-no">03</span>交叉策划<span class="toc-count">${planH.length}</span></a>`;
    $('#sidebar').innerHTML=rSidebarHTML(toc);
    pushRaw(`<div class="summary" id="overview"><h2>搜索结果</h2>
      <p class="lead">关键词「${esc(state.q)}」· 命中 <b>${n}</b> 条 · 已加载 ${issues.length} 期</p></div>`);
    total=n;
    if(!n){ pushRaw(`<div class="empty">没有匹配的条目，换个关键词试试</div>`); appendBatch(); return; }
    if(sigH.length){ const b=addSection('rs', rSecHead('候选信号 · 命中', sigH.length, '')); queueFill(b, sigH.map(rSignalCard).join('')); }
    if(cnH.length){ const b=addSection('rc', rSecHead('国内关注点 · 命中', cnH.length, '')); queueFill(b, cnH.map(rCnCard).join('')); }
    if(planH.length){ const b=addSection('rp', rSecHead('交叉策划 · 命中', planH.length, '')); queueFill(b, planH.map(rPlanCard).join('')); }
    appendBatch();
  }

  function render(){
    if(isRadar()){
      if(state.q){ buildRadarSearch(); return; }
      const key=state.key || rdates[0];
      if(key && RCHUNKS[key]){ buildRadarIssue(key); return; }
      resetContent(); $('#cover').innerHTML=rCoverHTML(); $('#sidebar').innerHTML=rSidebarHTML('');
      pushRaw(`<div class="empty">暂无选题雷达数据</div>`); appendBatch();
      return;
    }
    if(isPol()){
      if(state.q){ buildPolSearch(); return; }
      const key=state.key || pdates[0];
      if(key){ buildPolDate(key); return; }
      // 无数据兜底
      resetContent(); $('#cover').innerHTML=pCoverHTML(); $('#sidebar').innerHTML=pSidebarHTML('');
      pushRaw(`<div class="empty">暂无 POLITICO 直播数据</div>`); appendBatch();
      return;
    }
    if(state.q){ buildSearch(); return; }
    if(state.mode==='date' && state.key){
      const r=reportByDate(state.key);
      if(r){ buildDateReport(r); return; }
    }
    buildAgg();
  }

  // ---------- 评论（事件委托，兼容滚动追加的 DOM）----------
  function localGet(id){try{return JSON.parse(localStorage.getItem('si_cmt_'+id)||'[]')}catch(e){return[]}}
  function localSet(id,v){localStorage.setItem('si_cmt_'+id,JSON.stringify(v))}
  function fmtCmtTime(v){
    if(!v)return '';
    const d=new Date(v);
    return isNaN(d)?esc(String(v)):d.toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  }
  function renderComments(id,arr){
    const el=document.getElementById('list-'+id);
    if(!el)return;
    if(!arr||!arr.length){el.innerHTML='<div class="cmt-empty">暂无评论，来说两句</div>';return;}
    const rows=arr.slice().reverse().map((c,idx)=>{
      const key=String(c.id||'')+'-'+idx;
      const exp=state.cmtExpanded.has(key)?' expanded':'';
      return `<div class="cmt" data-key="${key}">
        <div class="cmt-head"><span class="cmt-author" title="${esc(c.author||'匿名')}">${esc(c.author||'匿名')}</span><span class="cmt-time">${fmtCmtTime(c.created_at)}</span></div>
        <div class="cmt-body${exp}">${esc(c.body)}</div>
        <button class="cmt-more" type="button" data-key="${key}" ${exp?'':'style="display:none"'}>展开全文 ▾</button>
      </div>`;
    }).join('');
    el.innerHTML=`<div class="cmt-summary"><span>共 ${arr.length} 条 · 最新在前</span></div>`+rows;
    el.querySelectorAll('.cmt').forEach(box=>{
      const body=box.querySelector('.cmt-body');
      const btn=box.querySelector('.cmt-more');
      if(body.scrollHeight>body.clientHeight+2||body.classList.contains('expanded'))btn.style.display='';
    });
  }
  function renderPreview(id,arr){
    const el=document.getElementById('prev-'+id);
    if(!el)return;
    if(!arr||!arr.length){el.innerHTML='';return;}
    const latest=arr.slice().reverse().slice(0,3);
    const rows=latest.map(c=>`<div class="cmt-pv"><span class="cmt-pv-author">${esc(c.author||'匿名')}</span><span class="cmt-pv-body">${esc(String(c.body||'').replace(/\s+/g,' '))}</span><span class="cmt-pv-time">${fmtCmtTime(c.created_at)}</span></div>`).join('');
    const more=arr.length>3?`<div class="cmt-pv-more">共 ${arr.length} 条，点击「评论」查看全部 ▾</div>`:'';
    el.innerHTML=rows+more;
  }
  function paintPreviews(){ Object.keys(state.comments).forEach(id=>renderPreview(id,state.comments[id])); }
  document.addEventListener('input',e=>{
    const t=e.target;
    if(!t.classList||!t.classList.contains('c-body'))return;
    const cnt=t.closest('.cmt-form').querySelector('.cmt-count');
    if(!cnt)return;
    cnt.textContent=t.value.length+' / 2000';
    cnt.classList.toggle('warn',t.value.length>1800);
  });
  document.addEventListener('click',async e=>{
    const t=e.target;
    const more=t.closest('.cmt-more');
    if(more){
      const body=more.closest('.cmt').querySelector('.cmt-body');
      const exp=body.classList.toggle('expanded');
      more.textContent=exp?'收起 ▴':'展开全文 ▾';
      if(exp)state.cmtExpanded.add(more.dataset.key);else state.cmtExpanded.delete(more.dataset.key);
      return;
    }
    const pv=t.closest('.cmt-pv');
    if(pv){
      const area=pv.closest('.cmt-area');
      const id=area&&area.id.startsWith('cmt-')?area.id.slice(4):'';
      const tg=id&&document.querySelector(`.cmt-toggle[data-id="${id}"]`);
      if(tg)tg.click();
      return;
    }
    const tg=t.closest('.cmt-toggle');
    if(tg){
      const id=tg.dataset.id;
      const area=document.getElementById('cmt-'+id);
      if(!area)return;
      const arr=state.comments[id]||[];
      if(area.classList.contains('full')){
        area.classList.remove('full');
        if(arr.length){area.classList.add('preview');renderPreview(id,arr);tg.textContent=`评论 (${arr.length}) ▾`;}
        else{area.classList.remove('on');tg.textContent='评论 ▾';}
      }else{
        area.classList.add('on','full');area.classList.remove('preview');
        tg.textContent='收起 ▴';renderComments(id,arr);
      }
      return;
    }
    const sub=t.closest('.c-submit');
    if(sub){ await submit(sub.dataset.id,sub); return; }
  });
  async function submit(id,btn){
    const item=document.querySelector(`.item[data-id="${id}"]`);
    if(!item)return;
    const author=item.querySelector('.c-author').value.trim()||'匿名';
    const body=item.querySelector('.c-body').value.trim();
    if(!body){alert('评论内容不能为空');return;}
    btn.disabled=true;btn.textContent='提交中…';
    const now=new Date().toLocaleString('zh-CN');
    try{
      let rec;
      if(CFG.supabaseUrl&&CFG.supabaseKey){
        const res=await fetch(CFG.supabaseUrl+'/rest/v1/'+CFG.tableName,{
          method:'POST',
          headers:{'apikey':CFG.supabaseKey,'Authorization':'Bearer '+CFG.supabaseKey,'Content-Type':'application/json','Prefer':'return=representation'},
          body:JSON.stringify({item_id:id,author:author,body:body})
        });
        if(!res.ok)throw new Error('HTTP '+res.status);
        const rows=await res.json();
        rec=rows[0]||{item_id:id,author:author,body:body,created_at:now};
      }else{
        rec={item_id:id,author:author,body:body,created_at:now};
        const arr=localGet(id);arr.push(rec);localSet(id,arr);
      }
      state.comments[id]=state.comments[id]||[];
      state.comments[id].push(rec);
      item.querySelector('.c-body').value='';
      const cntEl=item.querySelector('.cmt-count');
      if(cntEl){cntEl.textContent='0 / 2000';cntEl.classList.remove('warn');}
      renderComments(id,state.comments[id]);
      renderPreview(id,state.comments[id]);
      const list=document.getElementById('list-'+id);
      if(list)list.scrollTop=0;
      const area=document.getElementById('cmt-'+id);
      const tg=document.querySelector(`.cmt-toggle[data-id="${id}"]`);
      if(tg)tg.textContent=area&&area.classList.contains('full')?'收起 ▴':`评论 (${state.comments[id].length}) ▾`;
    }catch(e){alert('评论提交失败：'+e.message);}
    finally{btn.disabled=false;btn.textContent='发表评论';}
  }
  async function initComments(){
    if(!CFG.supabaseUrl||!CFG.supabaseKey){
      loadedItems().forEach(i=>{state.comments[i.id]=localGet(i.id)});
      paintPreviews();
      return;
    }
    try{
      const res=await fetch(CFG.supabaseUrl+'/rest/v1/'+CFG.tableName+'?select=*',{
        headers:{'apikey':CFG.supabaseKey,'Authorization':'Bearer '+CFG.supabaseKey}
      });
      if(!res.ok)throw new Error('HTTP '+res.status);
      const rows=await res.json();
      rows.forEach(r=>{const k=r.item_id||r.id;(state.comments[k]=state.comments[k]||[]).push(r);});
      paintPreviews();
    }catch(e){console.warn('评论加载失败',e);}
  }

  // ---------- 产品切换 ----------
  async function prepareBrand(){
    if(isRadar()){
      try{ await rLoadChunk(state.key || rdates[0]); }catch(e){ console.warn(e); }
    }else if(isPol()){
      try{ await pLoadChunk(state.key || pdates[0]); }catch(e){ console.warn(e); }
    }else{
      try{ await loadChunk(dates[0]); }catch(e){ console.warn(e); }
    }
  }
  function applyBrandChrome(){
    document.body.dataset.brand=state.brand;
    document.querySelectorAll('.brand-tabs .bt').forEach(b=>b.classList.toggle('on', b.dataset.brand===state.brand));
    if(isRadar()){
      $('#brandTag').textContent = 'TOPIC RADAR · 每日选题雷达';
      $('#foot').textContent = '选题雷达 · 每日选题底稿（美方信号 × 国内关注点 × 交叉策划）· 判断与取舍由负责人定夺';
    }else if(isPol()){
      $('#brandTag').textContent = '美国国会直播 · 双语逐条还原';
      $('#foot').textContent = '美国国会直播 · 数据源：POLITICO 官方直播流 · 双语复原 · 评论匿名开放，与态势感知隔离';
    }else{
      $('#brandTag').textContent = 'SITUATION AWARENESS · 每日态势报告聚合';
      $('#foot').textContent = '态势感知聚合站 · 数据源：每日态势感知报告 · 评论匿名开放，访客无法删除';
    }
  }
  document.querySelector('.brand-tabs').addEventListener('click',async e=>{
    const b=e.target.closest('button[data-brand]');
    if(!b || b.dataset.brand===state.brand) return;
    state.brand=b.dataset.brand;
    state.q=''; $('#q').value='';
    state.mode='date';
    state.key = isRadar() ? (rdates[0]||'') : (isPol() ? (pdates[0]||'') : (dates[0]||''));
    applyBrandChrome();
    $('#hint').textContent='数据加载中…';
    await prepareBrand();
    renderToolbar(); render();
    window.scrollTo({top:0,behavior:'smooth'});
  });

  // ---------- 启动：默认态势感知，首屏只加载最新一期，不等评论 ----------
  applyBrandChrome();
  renderToolbar();
  (async()=>{
    await prepareBrand();
    render();
    initComments();  // 评论后台加载，paintPreviews 回填，两产品共用（pol_ 前缀隔离），不阻塞首屏
  })();
})();
