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
  const state = { mode:'date', key:'', q:'', comments:{}, cmtExpanded:new Set(), loaded:new Set() };

  const $ = s => document.querySelector(s);
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const reportByDate = d => REPORTS.find(r=>r.date===d);
  const dates = DAYS.map(d=>d.date);
  const totalItems = DAYS.reduce((s,d)=>s+(d.count||0),0);
  const CN = ['一','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五'];
  const allSections = [...new Set(REPORTS.reduce((a,r)=>a.concat((r.sections||[]).map(s=>s.name)),[]))];
  const allSubs = [...new Set(REPORTS.reduce((a,r)=>a.concat((r.sections||[]).reduce((b,s)=>b.concat((s.subs||[]).map(x=>x.name)),[])),[]).filter(Boolean))];
  state.key = dates[0] || '';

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

  // ---------- 工具条 ----------
  function renderToolbar(){
    const sel=$('#sel');
    if(state.mode==='date'){
      sel.innerHTML='<option value="">全部日期</option>'+dates.map(d=>`<option value="${d}" ${state.key===d?'selected':''}>${d}</option>`).join('');
    }else if(state.mode==='section'){
      sel.innerHTML='<option value="">全部板块</option>'+allSections.map(s=>`<option value="${esc(s)}" ${state.key===s?'selected':''}>${esc(s)}</option>`).join('');
    }else{
      sel.innerHTML='<option value="">全部栏目</option>'+allSubs.map(s=>`<option value="${esc(s)}" ${state.key===s?'selected':''}>${esc(s)}</option>`).join('');
    }
    $('#hint').textContent = state.mode==='date' ? '默认显示最新一期完整报告' : '跨日期聚合 · 点条目评论可匿名留言';
  }
  async function prepareView(){
    if(state.q) await ensureAgg();
    else if(state.mode==='date' && state.key && reportByDate(state.key)) await loadChunk(state.key);
    else await ensureAgg();
  }
  document.querySelectorAll('.mode button').forEach(b=>b.addEventListener('click',async()=>{
    document.querySelectorAll('.mode button').forEach(x=>x.classList.remove('on'));
    b.classList.add('on');
    state.mode=b.dataset.mode;
    state.key = state.mode==='date' ? dates[0] : '';
    $('#hint').textContent='数据加载中…';
    await prepareView();
    renderToolbar(); render();
    window.scrollTo({top:0,behavior:'smooth'});
  }));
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

  function render(){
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

  // ---------- 启动：首屏只加载最新一期，不等评论 ----------
  renderToolbar();
  (async()=>{
    try{ await loadChunk(dates[0]); }catch(e){ console.warn(e); }
    render();
    initComments();  // 评论后台加载，paintPreviews 回填，不阻塞首屏
  })();
})();
