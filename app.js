(function(){
  const DATA = window.SI_DATA || {items:[],reports:[]};
  const CFG = window.SI_CONFIG || {};
  const ITEMS = DATA.items || [];
  const REPORTS = DATA.reports || [];
  const state = { mode:'date', key:'', q:'', comments:{}, cmtExpanded:new Set() };

  const $ = s => document.querySelector(s);
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const reportByDate = d => REPORTS.find(r=>r.date===d);
  const dates = [...new Set(REPORTS.map(r=>r.date))].sort().reverse();

  // ---------- 搜索：统一匹配 + 关键词高亮 ----------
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
  const allSections = [...new Set(ITEMS.map(i=>i.section))];
  const allSubs = [...new Set(ITEMS.map(i=>i.subsection).filter(Boolean))];
  const latest = dates[0] || '';
  const CN = ['一','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五'];

  state.key = latest;

  // ---------- 工具条 ----------
  document.querySelectorAll('.mode button').forEach(b=>b.addEventListener('click',()=>{
    document.querySelectorAll('.mode button').forEach(x=>x.classList.remove('on'));
    b.classList.add('on');
    state.mode=b.dataset.mode;
    state.key = state.mode==='date'?latest:'';
    renderToolbar(); render();
    window.scrollTo({top:0,behavior:'smooth'});
  }));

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

  $('#sel').addEventListener('change',e=>{state.key=e.target.value;render();});
  let qt;
  $('#q').addEventListener('input',e=>{
    clearTimeout(qt);
    qt=setTimeout(()=>{state.q=e.target.value.trim().toLowerCase();render();},200);
  });

  // ---------- 封面 ----------
  function coverHTML(r){
    if(!r) return `<div class="eyebrow">Situation Awareness · Aggregator</div>
      <h1>态势感知聚合站</h1>
      <div class="sub">按日期 / 板块 / 栏目多维重组每日态势感知</div>
      <div class="meta"><div>条目<b>${ITEMS.length}</b></div><div>日期<b>${dates.length}</b></div><div>板块<b>${allSections.length}</b></div><div>栏目<b>${allSubs.length}</b></div></div>`;
    const meta=(r.cover_meta&&r.cover_meta.length?r.cover_meta:[{k:'报告期',v:r.date}]).map(m=>`<div>${esc(m.k)}<b>${esc(m.v)}</b></div>`).join('');
    return `<div class="eyebrow">${esc(r.eyebrow||'Situation Awareness Report · OSINT')}</div>
      <h1>态势感知报告</h1>
      <div class="sub">${esc(r.sub||'')}</div>
      ${r.stamp?`<div class="stamp">${esc(r.stamp)}</div>`:''}
      <div class="meta">${meta}</div>`;
  }

  // ---------- 侧边栏目录 ----------
  function sidebarHTML(toc){
    return `<h3>目录</h3>${toc}
      <div class="toc-foot">信源均为公开来源一手页面；点击条目下方「评论」可匿名留言，访客无法删除。</div>`;
  }

  function reportTOC(r){
    let toc=`<a href="#overview" class="toc-item"><span class="toc-no">◈</span>态势总览<span class="toc-count">摘要</span></a>`;
    (r.sections||[]).forEach(s=>{
      toc+=`<a href="#sec-${s.no}" class="toc-item"><span class="toc-no">${String(s.no).padStart(2,'0')}</span>${esc(s.name)}<span class="toc-count">${s.count||''}</span></a>`;
    });
    toc+=`<a href="#sources" class="toc-item"><span class="toc-no">◈</span>附录·本期实用信源<span class="toc-count">${(r.sources||[]).length}</span></a>`;
    return toc;
  }

  // ---------- 态势总览 ----------
  function summaryHTML(r){
    if(!r) return '';
    const metrics=(r.metrics||[]).map(m=>{
      const mm=String(m.v).match(/^([\d.]+)(.*)$/);
      const v=mm?`${mm[1]}<small>${esc(mm[2])}</small>`:esc(m.v);
      return `<div class="metric"><div class="v">${v}</div><div class="k">${esc(m.k)}</div></div>`;
    }).join('');
    return `<div class="summary" id="overview">
      <h2>态势总览</h2>
      <p class="lead">${esc(r.lead||'')}</p>
      <div class="metrics">${metrics}</div>
      ${r.keylines?`<div class="keylines">${r.keylines}</div>`:''}
    </div>`;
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

  // ---------- 单期报告正文 ----------
  function reportBody(r){
    const items=ITEMS.filter(i=>i.date===r.date);
    let h=summaryHTML(r);
    (r.sections||[]).forEach(s=>{
      const secItems=items.filter(i=>i.section===s.name);
      const bar=s.bar_class||s.level_class||'lv-info';
      h+=`<section id="sec-${s.no}" class="section">
        <div class="sec-head"><div class="sec-title-wrap"><span class="sec-bar ${bar}"></span><h2>${CN[s.no-1]||s.no}、${esc(s.name)}</h2></div>
        ${s.level?`<span class="level-pill ${s.level_class}">${esc(s.level)}</span>`:''}</div>
        ${s.note?`<p class="sec-note">${esc(s.note)}</p>`:''}
        <div class="items">`;
      const covered=new Set();
      (s.subs||[]).forEach(sub=>{
        const subItems=secItems.filter(i=>i.subsection===sub.name);
        subItems.forEach(i=>covered.add(i.id));
        if(!subItems.length) return;
        h+=`<div class="sub-head"><span class="sub-no">${sub.no}</span><h3>${esc(sub.name)}</h3><span class="sub-count">${subItems.length} 条</span></div>`;
        subItems.forEach(i=>{h+=itemHTML(i,false);});
      });
      secItems.filter(i=>!covered.has(i.id)).forEach(i=>{h+=itemHTML(i,false);});
      h+=`</div></section>`;
    });
    if(r.sources&&r.sources.length){
      const byGroup={};
      r.sources.forEach(s=>{(byGroup[s.group]=byGroup[s.group]||[]).push(s);});
      h+=`<section id="sources" class="section">
        <div class="sec-head"><div class="sec-title-wrap"><span class="sec-bar lv-info"></span><h2>附录：本期实用信源</h2></div><span class="level-pill lv-info">展示</span></div>
        <p class="sec-note">下列为本期报告实际引用的原始信源，按类型分组，标注各自的引用条数。</p>`;
      Object.keys(byGroup).forEach(g=>{
        h+=`<div class="dir-group"><h3><span class="badge ${byGroup[g][0].badge_class}">${esc(g.split(' ')[0])}</span> ${esc(g)}</h3>
          <table class="dir-table"><thead><tr><th>信源</th><th>域名</th><th>引用</th></tr></thead><tbody>
          ${byGroup[g].map(s=>`<tr><td class="d-name">${esc(s.name)}</td><td class="d-dom">${esc(s.domain)}</td><td>${esc(s.use)}</td></tr>`).join('')}
          </tbody></table></div>`;
      });
      h+=`</section>`;
    }
    return h;
  }

  // 分组排序：按组内最新条目的日期倒序（新在前），日期相同按条目数多者优先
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

  // ---------- 聚合正文 ----------
  let grpIdx=0;
  function aggBody(){
    let list=ITEMS.slice();
    if(state.key) list=list.filter(i=>(state.mode==='section'?i.section:i.subsection)===state.key);
    if(state.q) list=list.filter(i=>[i.title,i.body,i.source_name,i.section,i.subsection].join(' ').toLowerCase().includes(state.q));

    const groups={};
    list.forEach(i=>{const k=state.mode==='section'?i.section:i.subsection;(groups[k]=groups[k]||[]).push(i);});
    const keys=Object.keys(groups).sort(groupKeySort(groups));

    let h=`<div class="summary"><h2>${state.mode==='section'?'板块':'栏目'}聚合${state.key?` · ${esc(state.key)}`:''}</h2>
      <p class="lead">跨 ${dates.length} 期报告 · 共 ${list.length} 条条目${state.q?` · 搜索「${esc(state.q)}」`:''}</p></div>`;
    if(!list.length) return h+`<div class="empty">没有匹配的条目</div>`;
    grpIdx=0;
    keys.forEach(k=>{
      const arr=groups[k];
      h+=`<section id="g-${grpIdx}" class="section">
        <div class="sec-head"><div class="sec-title-wrap"><span class="sec-bar lv-info"></span><h2>${esc(k)}</h2></div><span class="level-pill lv-info">${arr.length} 条</span></div>`;
      if(state.mode==='section'){
        const subMap={};
        arr.forEach(i=>{const sk=i.subsection||'其他';(subMap[sk]=subMap[sk]||[]).push(i);});
        Object.keys(subMap).sort(subKeySort(subMap)).forEach(sk=>{
          h+=`<div class="sub-head"><span class="sub-no">${subMap[sk][0].subsection_no||'◈'}</span><h3>${esc(sk)}</h3><span class="sub-count">${subMap[sk].length} 条</span></div>`;
          subMap[sk].sort((a,b)=>a.date<b.date?1:-1).forEach(i=>{h+=itemHTML(i,true);});
        });
      }else{
        arr.sort((a,b)=>a.date<b.date?1:-1).forEach(i=>{h+=itemHTML(i,true);});
      }
      h+=`</section>`;
      grpIdx++;
    });
    return h;
  }

  function aggTOC(){
    let list=ITEMS.slice();
    if(state.key) list=list.filter(i=>(state.mode==='section'?i.section:i.subsection)===state.key);
    if(state.q) list=list.filter(i=>[i.title,i.body,i.source_name,i.section,i.subsection].join(' ').toLowerCase().includes(state.q));
    const groups={};
    list.forEach(i=>{const k=state.mode==='section'?i.section:i.subsection;(groups[k]=groups[k]||[]).push(i);});
    const keys=Object.keys(groups).sort(groupKeySort(groups));
    let toc=`<a href="#overview" class="toc-item"><span class="toc-no">◈</span>聚合概览<span class="toc-count">${list.length}</span></a>`;
    keys.forEach((k,idx)=>{toc+=`<a href="#g-${idx}" class="toc-item"><span class="toc-no">${String(idx+1).padStart(2,'0')}</span>${esc(k)}<span class="toc-count">${groups[k].length}</span></a>`;});
    return toc;
  }

  // ---------- 全局搜索结果 ----------
  function searchList(){
    return ITEMS.filter(matchItem).sort((a,b)=>a.date===b.date?0:(a.date<b.date?1:-1));
  }
  function searchBody(list){
    let h=`<div class="summary"><h2>搜索结果</h2>
      <p class="lead">关键词「${esc(state.q)}」· 命中 <b>${list.length}</b> 条 · 跨 ${new Set(list.map(i=>i.date)).size} 期报告</p></div>`;
    if(!list.length) return h+`<div class="empty">没有匹配的条目，换个关键词试试</div>`;
    const groups={};
    list.forEach(i=>{const k=i.section||'其他';(groups[k]=groups[k]||[]).push(i);});
    const keys=Object.keys(groups).sort(groupKeySort(groups));
    let toc=`<a href="#overview" class="toc-item"><span class="toc-no">◈</span>搜索结果<span class="toc-count">${list.length}</span></a>`;
    let gi=0;
    keys.forEach(k=>{
      const arr=groups[k];
      h+=`<section id="g-${gi}" class="section">
        <div class="sec-head"><div class="sec-title-wrap"><span class="sec-bar lv-info"></span><h2>${esc(k)}</h2></div><span class="level-pill lv-info">${arr.length} 条</span></div><div class="items">`;
      arr.forEach(i=>{h+=itemHTML(i,true);});
      h+=`</div></section>`;
      toc+=`<a href="#g-${gi}" class="toc-item"><span class="toc-no">${String(gi+1).padStart(2,'0')}</span>${esc(k)}<span class="toc-count">${arr.length}</span></a>`;
      gi++;
    });
    $('#sidebar').innerHTML=sidebarHTML(toc);
    return h;
  }

  // ---------- 主渲染 ----------
  function render(){
    if(state.q){
      // 全局搜索：跨所有日期/板块/栏目检索，独立于当前视图
      $('#cover').innerHTML=coverHTML(null);
      $('#content').innerHTML=searchBody(searchList());
      $('#hint').textContent=`全局搜索 · ${searchList().length} 条命中`;
      bindComments();
      return;
    }
    renderToolbar();
    if(state.mode==='date'){
      if(state.key){
        const r=reportByDate(state.key);
        if(r){
          $('#cover').innerHTML=coverHTML(r);
          $('#sidebar').innerHTML=sidebarHTML(reportTOC(r));
          $('#content').innerHTML=reportBody(r);
        }else{
          $('#cover').innerHTML=coverHTML(null);
          $('#sidebar').innerHTML=sidebarHTML(aggTOC());
          $('#content').innerHTML=aggBody();
        }
      }else{
        $('#cover').innerHTML=coverHTML(null);
        $('#sidebar').innerHTML=sidebarHTML(aggTOC());
        $('#content').innerHTML=aggBody();
      }
    }else{
      $('#cover').innerHTML=coverHTML(null);
      $('#sidebar').innerHTML=sidebarHTML(aggTOC());
      $('#content').innerHTML=aggBody();
    }
    bindComments();
  }

  // ---------- 评论 ----------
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
    // 最新在前（社区惯例）；用数据库 id 或数组序号做稳定 key，记忆展开状态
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
    // 只有真正溢出的长评论才显示"展开全文"，短评论不显示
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
  function loadComments(id){renderComments(id,state.comments[id]||[]);}
  function bindComments(){
    document.querySelectorAll('.cmt-toggle').forEach(b=>b.addEventListener('click',()=>{
      const id=b.dataset.id;
      const area=document.getElementById('cmt-'+id);
      const arr=state.comments[id]||[];
      if(area.classList.contains('full')){
        area.classList.remove('full');
        if(arr.length){
          area.classList.add('preview');
          renderPreview(id,arr);
          b.textContent=`评论 (${arr.length}) ▾`;
        }else{
          area.classList.remove('on');
          b.textContent='评论 ▾';
        }
        return;
      }
      area.classList.add('on','full');
      area.classList.remove('preview');
      b.textContent='收起 ▴';
      loadComments(id);
    }));
    Object.keys(state.comments).forEach(id=>renderPreview(id,state.comments[id]));
    document.querySelectorAll('.c-submit').forEach(b=>b.addEventListener('click',()=>submit(b.dataset.id,b)));
    // 输入字数实时提示，接近上限变色
    document.querySelectorAll('.c-body').forEach(t=>{
      const cnt=t.closest('.cmt-form').querySelector('.cmt-count');
      if(!cnt)return;
      const upd=()=>{cnt.textContent=t.value.length+' / 2000';cnt.classList.toggle('warn',t.value.length>1800);};
      t.addEventListener('input',upd);upd();
    });
  }
  // 展开/收起：事件委托绑一次，重渲染后依然有效
  document.addEventListener('click',e=>{
    const pv=e.target.closest('.cmt-pv');
    if(pv){
      const area=pv.closest('.cmt-area');
      const id=area&&area.id.startsWith('cmt-')?area.id.slice(4):'';
      const tg=id&&document.querySelector(`.cmt-toggle[data-id="${id}"]`);
      if(tg)tg.click();
      return;
    }
    const b=e.target.closest('.cmt-more');
    if(!b)return;
    const body=b.closest('.cmt').querySelector('.cmt-body');
    const exp=body.classList.toggle('expanded');
    b.textContent=exp?'收起 ▴':'展开全文 ▾';
    if(exp)state.cmtExpanded.add(b.dataset.key);else state.cmtExpanded.delete(b.dataset.key);
  });
  async function submit(id,btn){
    const item=document.querySelector(`.item[data-id="${id}"]`);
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
      if(list)list.scrollTop=0; // 最新在前，提交后回到顶部
      const area=document.getElementById('cmt-'+id);
      const tg=document.querySelector(`.cmt-toggle[data-id="${id}"]`);
      if(tg)tg.textContent=area&&area.classList.contains('full')?'收起 ▴':`评论 (${state.comments[id].length}) ▾`;
    }catch(e){alert('评论提交失败：'+e.message);}
    finally{btn.disabled=false;btn.textContent='发表评论';}
  }
  async function initComments(){
    if(!CFG.supabaseUrl||!CFG.supabaseKey){
      ITEMS.forEach(i=>{state.comments[i.id]=localGet(i.id)});
      return;
    }
    try{
      const res=await fetch(CFG.supabaseUrl+'/rest/v1/'+CFG.tableName+'?select=*',{
        headers:{'apikey':CFG.supabaseKey,'Authorization':'Bearer '+CFG.supabaseKey}
      });
      if(!res.ok)throw new Error('HTTP '+res.status);
      const rows=await res.json();
      rows.forEach(r=>{const k=r.item_id||r.id;(state.comments[k]=state.comments[k]||[]).push(r);});
    }catch(e){console.warn('评论加载失败',e);}
  }

  renderToolbar();
  // 首屏先渲染报告数据，不等待评论接口；移动端评论接口慢/被拦时也能立刻看到内容。
  render();
  initComments().then(render);
})();
