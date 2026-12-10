(function(){
  const DATA = window.SI_DATA || {items:[]};
  const CFG = window.SI_CONFIG || {};
  const ITEMS = DATA.items || [];
  const state = { mode:'date', date:'', section:'', subsection:'', q:'', comments:{} };

  const $ = s => document.querySelector(s);
  const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const uniq = a => [...new Set(a.filter(Boolean))];
  const dates = uniq(ITEMS.map(i=>i.date)).sort().reverse();
  const sections = uniq(ITEMS.map(i=>i.section)).sort((a,b)=>(ITEMS.find(x=>x.section===a).section_no||0)-(ITEMS.find(x=>x.section===b).section_no||0));
  const subsections = uniq(ITEMS.map(i=>i.subsection)).sort();

  $('#stats').textContent = `${ITEMS.length} 条条目 · ${dates.length} 天 · ${sections.length} 个板块 · ${subsections.length} 个栏目`;

  // tabs
  document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>{
    document.querySelectorAll('.tab').forEach(x=>x.classList.remove('on'));
    t.classList.add('on');
    state.mode = t.dataset.mode;
    state.date=''; state.section=''; state.subsection='';
    renderFilters(); render();
  }));

  function renderFilters(){
    const f = $('#filters');
    let h='';
    if(state.mode==='date'){
      h=`<label>日期</label><select id="sel"><option value="">全部日期</option>${dates.map(d=>`<option value="${d}" ${state.date===d?'selected':''}>${d}</option>`).join('')}</select>`;
    }else if(state.mode==='section'){
      h=`<label>板块</label><select id="sel"><option value="">全部板块</option>${sections.map((s,i)=>`<option value="${esc(s)}" ${state.section===s?'selected':''}>${i+1}. ${esc(s)}</option>`).join('')}</select>`;
    }else{
      h=`<label>栏目</label><select id="sel"><option value="">全部栏目</option>${subsections.map(s=>`<option value="${esc(s)}" ${state.subsection===s?'selected':''}>${esc(s)}</option>`).join('')}</select>`;
    }
    h+=`<div class="search"><input type="text" id="q" placeholder="搜索标题、正文、信源…" value="${esc(state.q)}"></div>`;
    f.innerHTML=h;
    $('#sel').addEventListener('change',e=>{
      if(state.mode==='date') state.date=e.target.value;
      else if(state.mode==='section') state.section=e.target.value;
      else state.subsection=e.target.value;
      render();
    });
    let timer;
    $('#q').addEventListener('input',e=>{
      clearTimeout(timer);
      timer=setTimeout(()=>{state.q=e.target.value.trim().toLowerCase();render();},200);
    });
    f.classList.add('on');
  }

  function filtered(){
    let list=ITEMS;
    if(state.mode==='date'&&state.date) list=list.filter(i=>i.date===state.date);
    if(state.mode==='section'&&state.section) list=list.filter(i=>i.section===state.section);
    if(state.mode==='subsection'&&state.subsection) list=list.filter(i=>i.subsection===state.subsection);
    if(state.q) list=list.filter(i=>[i.title,i.body,i.source_name,i.section,i.subsection].join(' ').toLowerCase().includes(state.q));
    return list;
  }

  function levelClass(l){
    if(/高/.test(l||''))return 'high';
    if(/中/.test(l||''))return 'mid';
    if(/低/.test(l||''))return 'low';
    return '';
  }

  function groupKey(i){
    if(state.mode==='date')return i.date;
    if(state.mode==='section')return i.section;
    return i.subsection;
  }

  function render(){
    const list=filtered();
    $('#summary').innerHTML=`当前显示 <b>${list.length}</b> 条条目`+(state.q?` · 搜索「${esc(state.q)}」`:'');
    const c=$('#content');
    if(!list.length){c.innerHTML='<div class="empty">没有匹配的条目</div>';return;}
    const groups={};
    list.forEach(i=>{const k=groupKey(i);(groups[k]=groups[k]||[]).push(i);});
    const keys=Object.keys(groups).sort();
    let h='';
    keys.forEach(k=>{
      const arr=groups[k];
      h+=`<div class="group"><div class="group-hd"><h2>${esc(k)}</h2><span class="cnt">${arr.length} 条</span></div>`;
      const subs={};
      arr.forEach(i=>{const sk=i.subsection||'其他';(subs[sk]=subs[sk]||[]).push(i);});
      Object.keys(subs).sort((a,b)=>(subs[a][0].subsection_no||0)-(subs[b][0].subsection_no||0)).forEach(sk=>{
        if(state.mode!=='subsection') h+=`<div class="sub-hd">${esc(sk)}</div>`;
        subs[sk].forEach(i=>{h+=itemHTML(i);});
      });
      h+='</div>';
    });
    c.innerHTML=h;
    bindComments();
  }

  function itemHTML(i){
    const lv=i.level?`<span class="badge ${levelClass(i.level)}">${esc(i.level)}</span>`:'';
    const cmtCount=(state.comments[i.id]||[]).length;
    return `<article class="item" data-id="${i.id}">
      <div class="item-top">
        <span class="item-no">${esc(i.item_no)}</span>
        ${lv}
        <span class="badge">${esc(i.date)}</span>
        <span class="src-tag">${esc(i.section)}</span>
      </div>
      <div class="item-title">${esc(i.title)}</div>
      <div class="item-body">${esc(i.body)}</div>
      <div class="src">
        <span class="src-tag">${esc(i.badge)}</span>
        <span>${esc(i.source_name)}</span>
        ${i.source_url?`<a href="${esc(i.source_url)}" target="_blank" rel="noopener">查看原文 ↗</a>`:''}
        <button class="cmt-toggle" data-id="${i.id}">评论 ${cmtCount?`(${cmtCount})`:''} ▾</button>
      </div>
      <div class="cmt-area" id="cmt-${i.id}">
        <div class="cmt-list" id="list-${i.id}"></div>
        <div class="cmt-form">
          <input type="text" class="c-author" placeholder="昵称" maxlength="40">
          <textarea class="c-body" placeholder="写下你的评论…" maxlength="2000"></textarea>
          <button class="c-submit" data-id="${i.id}">发表评论</button>
        </div>
      </div>
    </article>`;
  }

  function localGet(id){try{return JSON.parse(localStorage.getItem('si_cmt_'+id)||'[]')}catch(e){return[]}}
  function localSet(id,v){localStorage.setItem('si_cmt_'+id,JSON.stringify(v))}

  function loadComments(id){
    const arr = state.comments[id] || [];
    renderComments(id,arr);
  }
  function renderComments(id,arr){
    const el=document.getElementById('list-'+id);
    if(!el)return;
    el.innerHTML=arr.map(c=>`<div class="cmt"><div class="cmt-head"><span class="cmt-author">${esc(c.author)}</span><span>${esc(c.created_at||'')}</span></div><div class="cmt-body">${esc(c.body)}</div></div>`).join('')||'<div style="font-size:13px;color:var(--muted)">暂无评论，来说两句</div>';
  }

  function bindComments(){
    document.querySelectorAll('.cmt-toggle').forEach(b=>b.addEventListener('click',()=>{
      const id=b.dataset.id;
      const area=document.getElementById('cmt-'+id);
      area.classList.toggle('on');
      if(area.classList.contains('on')) loadComments(id);
    }));
    document.querySelectorAll('.c-submit').forEach(b=>b.addEventListener('click',()=>submit(b.dataset.id,b)));
  }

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
      renderComments(id,state.comments[id]);
      const tg=document.querySelector(`.cmt-toggle[data-id="${id}"]`);
      if(tg)tg.textContent=`评论 (${state.comments[id].length}) ▾`;
    }catch(e){
      alert('评论提交失败：'+e.message);
    }finally{btn.disabled=false;btn.textContent='发表评论';}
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

  renderFilters();
  initComments().then(render);
})();
