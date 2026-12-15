'use strict';
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const local=location.hostname==='127.0.0.1' && location.port==='48721';
const pages=['技能图鉴','智能体','版本同步','最近变化'],levels=['','入门','进阶','维护'];
const fmt=n=>n?new Date(typeof n==='number'?n*1000:n).toLocaleString('zh-CN',{timeZone:'Asia/Manila',hour12:false}):'未核实';
const opts=(el,map)=>{const last=el.value;el.innerHTML=Object.entries(map).map(([k,v])=>`<option value="${esc(k)}">${esc(v)}</option>`).join('');if(last in map)el.value=last};
let keyID="",db=null,items=[],key=null,seq=0,page=0,category='',cards=false,limit=40,epoch=0,current='',message='',loading=false;
const filters=['host','compare','scope','type','level','task','sort'];
const sample=()=>{
 const hosts={a:{name:'蓝鲸助手'},b:{name:'云雀助手'}};
 const skills=['文稿速查','演示排版','插画预览','知识库整理','定期摘要','目录校验'].map((title,i)=>({title,name:'example-'+(i+1),category:['语言与写作','办公与演示','设计与网页'][i%3],desc:'这是虚构的示例条目，展示查阅、过滤与版本对照。',central:i<4,task:title,level:1+i%3,id:'example'+i,status:i===1?'update_available':'current',versions:['1.0.0']}));
 return {format:'skill-catalog/v1',demo:true,hosts,skills,changes:[],warnings:[],sources:{example1:{tag:'v1.1.0',release:'v1.1.0'}},registrations:skills.flatMap((v,i)=>(i===0?['a','b']:[i%2?'a':'b']).map(host=>({skill:v.id,host,enabled:true,kind:i===4?'插件':'个人',version:'1.0.0'})))};
};
function status(v){
 if(!v.central)return ['未收录','grey'];
 if(v.blocked||v.status==='conflict')return ['同步阻塞','bad'];
 if(v.pending)return ['分发中','warn'];
 if(v.status==='update_available')return ['可更新','warn'];
 if(v.status==='diverged')return ['版本分歧','bad'];
 if(v.status==='local_ahead')return ['本机领先','warn'];
 if(v.status!=='current')return [v.status==='untracked'?'未追踪':'待核实','grey'];
 if([v.src.checked,v.src.writerChecked].some(t=>t && Date.now()/1000-t>21600))return ['核查过期','grey'];
 if(v.adapted)return ['个人适配',''];
 if(v.sameVersionDiff)return ['同版异包','warn'];
 return ['已核对',''];
}
const chip=v=>`<span class="chip ${status(v)[1]}">${status(v)[0]}</span>`;
const names=v=>[...new Set(v.regs.map(r=>db.hosts[r.host]?.name))];
const versions=v=>v.versions?.join(' / ')||(!v.central?[...new Set(v.regs.map(r=>r.version).filter(Boolean))].join(' / '):'')||'未声明';
const active=(id,flag)=>$(id).classList.toggle('active',flag);
function reset(){
 filters.forEach(k=>$(k).selectedIndex=0);$('query').value='';category='';limit=40;
}
function setPage(i,clear=true){
 page=i;if(clear)reset();
 if(i===2&&clear)$('scope').value='central';
 $('heading').textContent=['找一个技能','查看智能体','版本与同步','最近变化'][i];
 $('sub').textContent=db.demo?'示例数据 · 非真实清单':'SKILLS ATLAS　/　'+(local?'本机目录':'加密快照');
 $('nav').innerHTML=pages.map((n,j)=>`<button class="${i===j?'active':''}" data-page="${j}">${n}</button>`).join('');
 $('history').hidden=i!==3;$('browser').hidden=i===3;
 $('history').innerHTML='';
 if(i===3){
  let day='';
  for(let change of db.changes){
   const stamp=fmt(change.at),d=stamp.split(' ')[0];
   if(d!==day){day=d;$('history').insertAdjacentHTML('beforeend',`<h3>${d}</h3>`)}
   const found=items.find(v=>v.id===change.id);
   $('history').insertAdjacentHTML('beforeend',`<div class="item"><small>${stamp.slice(-8)}</small>　<span class="chip">${esc(change.kind)}</span> <button ${found?'data-id="'+esc(change.id)+'"':'disabled'}>${esc(found?.title||change.name)}</button> ${esc(change.name)}</div>`);
  }
  if(!day)$('history').innerHTML='<div class="empty">已建立首份快照，后续变更将在这里显示。</div>';
 }
 render()
}
function mount(data){
 if(data.format!=='skill-catalog/v1'||!Array.isArray(data.skills)||!Array.isArray(data.registrations))throw Error();
 const first=!db;db=data;const by=new Map();
 for(const row of data.registrations){if(!by.has(row.skill))by.set(row.skill,[]);by.get(row.skill).push(row)}
 items=db.skills.map(v=>{
  const regs=by.get(v.id)||[],src=db.sources[v.id]||{};
  let search=[v.name,v.title,v.task,v.desc,v.category,...(v.aliases||[]),src.repo,src.upstream,...regs.flatMap(r=>[r.alias,r.source,db.hosts[r.host]?.name])].join(' ').toLowerCase();
  return {...v,regs,src,search};
 });
 $('mode').textContent=data.demo?'虚构示例':local?'仅限本机':'已解锁';
 $('gate').hidden=true;$('atlas').hidden=false;$('lock').hidden=false;$('refresh').hidden=!!db.demo;
 const hosts=Object.entries(db.hosts).sort((a,b)=>a[1].name.localeCompare(b[1].name));
 opts($('host'),{'':'全部智能体',...Object.fromEntries(hosts.map(([k,v])=>[k,v.name]))});
 opts($('compare'),{'':'不作对比',...Object.fromEntries(hosts.flatMap(([k,v])=>[['+'+k,'也有 · '+v.name],['-'+k,'排除 · '+v.name]]))});
 opts($('scope'),{'':'全部技能',central:'中央库',extra:'未收录',personal:'未收录 · 非内置',unique:'仅一端登记',disabled:'已停用',excluded:'策略排除',updates:'可更新',review:'待核实',conflict:'冲突或阻塞',diff:'适配或异包'});
 opts($('type'),{'':'全部来源',...Object.fromEntries([...new Set(db.registrations.map(r=>r.kind))].sort().map(k=>[k,k]))});
 opts($('level'),{'':'全部层级','L1':'L1 入门','L2':'L2 进阶','L3':'L3 维护'});
 opts($('sort'),{'':'综合排序',alpha:'按名称',count:'按覆盖端数',recent:'按最近变更'});
 setPage(first?0:page,first);
 const id=location.hash.slice(1);if(id)show(id);
}
function render(){
 const stats=[['中央库',items.filter(v=>v.central).length,'central'],['未收录',items.filter(v=>!v.central).length,'extra'],['智能体',Object.keys(db.hosts).length,'hosts'],['可更新',items.filter(v=>v.status==='update_available').length,'updates'],['冲突或阻塞',items.filter(v=>status(v)[1]==='bad').length,'conflict']];
 $('stats').innerHTML=page===3?'':stats.map(([n,val,k])=>`<button data-stat="${k}"><span>${n}　↗</span><strong>${val}</strong></button>`).join('');
 $('hosts').innerHTML=page!==1?'':Object.entries(db.hosts).sort((a,b)=>a[1].name.localeCompare(b[1].name)).map(([k,v])=>{
  const has=items.filter(i=>i.regs.some(r=>r.host===k)),c=has.filter(i=>i.central).length;
  const disabled=has.filter(i=>i.regs.some(r=>r.host===k&&(r.retired||r.enabled===false))).length;
  const hint=v.partial?'读取不完整':v.retired?'停用 · 只读':has.length?'只读盘点':'未发现技能';
  return `<button data-host="${esc(k)}" class="${$('host').value===k?'active':''}"><b>${esc(v.name)} · ${has.length}</b><small>已收录 ${c}　其余 ${has.length-c}</small><small>${hint}${disabled?' · 停用 '+disabled:''}</small></button>`;
 }).join('');
 const life=db.stale_after&&Date.now()>Date.parse(db.stale_after);
 $('status').textContent=[message,...db.warnings,life?'索引快照已过期，请参考独立扫描时间。':'',Object.values(db.hosts).some(v=>v.partial)?'部分来源不完整，已标注缓存。':''].filter(Boolean).join('　');
 $('times').textContent=db.demo?'仅展示交互示例，未读取实际清单。':`马尼拉时间　·　目录生成 ${fmt(db.snapshot_at)}　·　监控扫描 ${fmt(db.scan_at)}　·　中央快照 #${db.generation}　${fmt(db.observed_at)}　·　${local?'回环接口':'发布 '+fmt(seq)}　·　上游最近核查 ${fmt(Math.max(...Object.values(db.sources).map(s=>s.checked||0),0))}　·　登记不代表当前会话可调用`;
 if(page===3)return;
 const values=[...new Set(items.filter(v=>!category||v.category===category).map(v=>v.task))].sort((a,b)=>a.localeCompare(b,'zh'));
 opts($('task'),{'':'全部任务',...Object.fromEntries(values.map(v=>[v,v]))});
 let facets=[...new Set(items.map(v=>v.category))].sort((a,b)=>a.localeCompare(b,'zh'));
 $('cats').innerHTML=['',...facets].map(v=>`<button class="${category===v?'active':''}" data-category="${esc(v)}">${esc(v||'全部领域')} <span>${items.filter(i=>!v||i.category===v).length}</span></button>`).join('');
 const [host,other,scope,type,level,task,sort]=filters.map(k=>$(k).value);
 const q=$('query').value.trim().toLowerCase();
 const words=q.replace(/帮我|请|把|将|做成|转成|转换为|转换成|转(?=\s|ppt|pdf)|生成一个|我要|想要|如何|转为|制作/g,' ').split(/[\s，。]+/).filter(Boolean);
 const recent=new Map(db.changes.slice().reverse().map(c=>[c.id,c.at]));
 const result=items.filter(v=>{
  const rs=v.regs.filter(r=>(!host||r.host===host)&&(!type||r.kind===type));
  if((host||type)&&!rs.length)return false;
  if(other&&(v.regs.some(r=>r.host===other.slice(1))!==(other[0]==='+')))return false;
  if(level&&'L'+v.level!==level||task&&task!==v.task)return false;
  const scopeOK={central:v.central,extra:!v.central,personal:!v.central&&rs.some(r=>r.kind!=='内置'),unique:names(v).length===1,disabled:rs.some(r=>r.enabled===false||r.retired),excluded:rs.some(r=>r.excluded),updates:v.status==='update_available',review:v.central&&status(v)[1]==='grey',conflict:status(v)[1]==='bad',diff:v.sameVersionDiff||v.adapted};
  if(scope&&!scopeOK[scope])return false;
  v.score=v.central?3:0;v.reason='';
  for(let term of words){
   let group=({网页:['网页','html','网站'],演示:['演示','ppt'],演示文稿:['演示文稿','ppt','幻灯片'],ppt:['ppt','幻灯片','演示文稿'],邮件:['邮件','邮箱','mail'],翻译:['翻译','双语']})[term];
   const tokens=Array.isArray(group)?group:[term];
   const t=tokens.find(w=>v.search.includes(w));
   if(!t&&!v.search.includes(q))return false;
   v.score+=v.name===term?60:v.name.toLowerCase().includes(term)?15:v.title.toLowerCase().includes(t)?12:2;
   v.reason=t?'匹配 '+t:'匹配完整名称';
  }
  return true;
 }).sort((a,b)=>(sort==='count'?names(b).length-names(a).length:sort==='recent'?(recent.get(b.id)||0)-(recent.get(a.id)||0):sort==='alpha'?0:b.score-a.score||Number(b.central)-Number(a.central))||a.title.localeCompare(b.title,'zh'));
 $('count').textContent=`${result.length} 项技能 · ${result.reduce((sum,r)=>sum+r.regs.filter(t=>(!host||t.host===host)&&(!type||type===t.kind)).length,0)} 条登记`;
 active('cards',cards);active('list',!cards);
 $('rows').className=cards?'grid':'table';
 const ver=page===2;
 $('rows').innerHTML=!result.length?'<div class="empty">没有符合条件的技能。试试清空筛选或换个关键词。</div>':(cards?'':`<div class="labels"><span>技能 / 原名</span><span>${ver?'GitHub 发布':'领域 / 层级'}</span><span>${ver?'跟踪来源':'智能体'}</span><span>版本</span><span>状态</span></div>`)+result.slice(0,limit).map(v=>{
  const hostnames=names(v),primary=hostnames.slice(0,2).join(' · ')+(hostnames.length>2?' +'+(hostnames.length-2):'');
  const head=`<span><b>${esc(v.title)}</b><small>${v.title!==v.name?esc(v.name):esc(v.task)} ${esc(v.reason)}</small></span>`;
  if(cards)return `<button class="card" data-id="${esc(v.id)}">${head}<p>${esc(v.desc)}</p><small>${esc(primary)} · L${esc(v.level)} ${esc(v.category)}</small>${chip(v)}</button>`;
  return `<button class="row" data-id="${esc(v.id)}">${head}<span>${ver?esc(v.src.release||'无正式版依据'):esc(v.category)+'<small>L'+esc(v.level)+' · '+esc(v.task)+'</small>'}</span><span>${esc(ver?v.src.tag||v.src.revision||'未核实':primary||'仅中央库')}</span><span>${esc(versions(v))}</span><span>${chip(v)}</span></button>`;
 }).join('');
 $('more').hidden=limit>=result.length;
}
function link(repo,suffix,label){
 return /^[\w.-]+\/[\w.-]+$/.test(repo)?`<a href="https://github.com/${esc(repo)}${suffix}" target="_blank" rel="noreferrer noopener">${esc(label||repo)} ↗</a>`:'未核实';
}
function show(id){
 const v=items.find(i=>i.id===id);if(!v){$('detail').close();return}
 current=id;history.replaceState(null,'','#'+id);
 const s=v.src;
 const related=items.filter(t=>t!==v&&(t.name===v.name||t.task===v.task&&v.task!=='专项工具'||t.category===v.category)).sort((a,b)=>Number(b.name===v.name)-Number(a.name===v.name)||Number(b.task===v.task)-Number(a.task===v.task)).slice(0,4);
 const flag=x=>x===true?'是':x===false?'否':'未知';
 const prompt=v.ask||'请用 '+v.name+' 帮我完成「'+v.title+'」，先说明需要哪些输入和预期结果。';
 $('detail').querySelector('article').innerHTML=`${chip(v)}　<span class="muted">L${esc(v.level)} ${esc(levels[v.level])} / ${esc(v.category)} / ${esc(v.task)}</span>
 <h2>${esc(v.title)}</h2><p class="muted">${esc(v.name)}　·　${v.central?'已收录':'宿主额外技能'}</p>
 <h3>能做什么</h3><p>${esc(v.desc)}</p><p class="muted">${esc(v.boundary||'仅用于匹配当前任务。执行前核对权限与输入，不能从已安装推断可调用。')}</p>
 ${v.io?'<p>'+esc(v.io)+'</p>':''}
 <h3>可以这样问</h3><div class="sample">${esc(prompt)}</div><button id="copy">复制问法</button>
 <h3>宿主登记 · ${v.regs.length}</h3>${v.regs.map(r=>`<div class="item"><b>${esc(db.hosts[r.host].name)}</b>　${esc(r.source)}　${esc(r.kind)}<br>入口 ${esc(r.alias||v.name)} · 技能 ${esc(r.version||'未声明')} ${r.plugin?'· 插件 '+esc(r.plugin):''} ${esc(r.variant)}<br><small>启用 ${flag(r.enabled)} · 用户调用 ${flag(r.user)} · 模型调用 ${flag(r.invoke)} · 会话可见性未知</small><br><small>${[r.excluded?'策略排除':'',r.retired?'宿主停用':'',r.cached?'沿用上次登记':'',r.differs?'安装入口与库存不同':''].filter(Boolean).join(' · ')}</small></div>`).join('')||'没有实际宿主登记'}
 ${v.central?`<h3>版本与来源</h3><p>中央选定版本　${esc(versions(v))} ${v.sameVersionDiff?' · 同版内容不同':''} ${v.adapted?' · 存在适配':''}</p>
 <p>维护仓库　${link(s.repo,'')}　${s.release?link(s.repo,'/releases/tag/'+encodeURIComponent(s.release),s.release):'无正式版依据'}</p>
 <p>跟踪来源　${link(s.upstream,'')}　${esc(s.tag||s.branch||'')} ${esc(s.revision)} ${esc(s.subpath)}</p>
 <p class="muted">上游核查 ${fmt(s.checked)} · 写库核查 ${fmt(s.writerChecked)} ${s.writerError?' · 查询失败':''}</p>
 <p>最近分发 ${fmt(v.distributed)} ${v.pr?link(s.repo,'/pull/'+Number(v.pr),'PR #'+Number(v.pr)):''} ${v.pending?'等待分发':''} ${v.blocked?' · 已阻塞':''}</p>`:'<h3>收录情况</h3><p>仅在宿主发现。可能是插件、内置或未获准收录的技能，详见上方登记。</p>'}
 ${v.parent?'<button data-id="'+esc(v.parent)+'">查看父技能</button>':''}
 <h3>相关技能</h3>${related.map(t=>`<div class="item"><button data-id="${esc(t.id)}">${esc(t.title)}</button>　${esc(t.desc.slice(0,75))}</div>`).join('')||'暂无'}`;
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(prompt);$('copy').textContent='已复制'}catch{$('copy').textContent='请手动选取文字'}};
 if(!$('detail').open)$('detail').showModal();$('detail').scrollTop=0;
}
$('detail').onclose=()=>{current='';history.replaceState(null,'',location.pathname)};
$('close').onclick=()=>$('detail').close();
document.addEventListener('click',event=>{
 const button=event.target.closest('button');if(!button)return;
 const d=button.dataset;
 if(d.page!==undefined)setPage(+d.page);
 if(d.id)show(d.id);
 if(d.category!==undefined){category=d.category;$('task').value='';limit=40;render()}
 if(d.host){reset();$('host').value=d.host;render()}
 if(d.stat){setPage(d.stat==='hosts'?1:d.stat==='updates'||d.stat==='conflict'?2:0);if(d.stat!=='hosts'){$('scope').value=d.stat;render()}}
});
$('more').onclick=()=>{limit+=40;render()};
$('reset').onclick=()=>{reset();render()};
$('list').onclick=()=>{cards=false;render()};$('cards').onclick=()=>{cards=true;render()};
$('query').oninput=()=>{limit=40;render()};
filters.forEach(id=>$(id).onchange=()=>{limit=40;render()});
document.addEventListener('keydown',e=>{if(db&&e.key==='/'&&!$('detail').open&&document.activeElement!==$('query')){e.preventDefault();setPage(page===3?0:page,false);$('query').focus()}});
$('lock').onclick=()=>{epoch++;key=null;seq=0;db=null;items=[];$('key').value='';location.replace(location.pathname)};
$('demo').onclick=()=>{epoch++;message='';mount(sample());$('lock').textContent='退出示例'};
async function refresh(manual){
 if(loading||db?.demo)return;
 loading=true;const session=epoch;
 try{
  const resp=await fetch('catalog.enc',{cache:'no-store',credentials:'omit',headers:local?{'X-Atlas':'reader'}:{}});
  if(!resp.ok)throw Error('fetch');
  let data=await resp.json();
  {
   if(data.format!=='skills-atlas/1'||!Number.isSafeInteger(data.seq)||data.seq<Math.max(seq,Number(localStorage.getItem(keyID)||0)))throw Error('format');
   const raw=Uint8Array.from(atob(data.payload),c=>c.charCodeAt(0));
   const text=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12),additionalData:new TextEncoder().encode(data.format+'/'+data.seq)},key,raw.slice(12));
   if(session!==epoch)return;
   const accept=()=>{
     if(session!==epoch||data.seq<Math.max(seq,Number(localStorage.getItem(keyID)||0)))throw Error('rollback');
     seq=data.seq;data=JSON.parse(new TextDecoder().decode(text));localStorage.setItem(keyID,String(seq));
   };
   if(navigator.locks)await navigator.locks.request(keyID,accept);else accept();
  }
  if(session!==epoch)return;
  message=manual?'已读取最新可用快照。':'';
  if(db&&db.snapshot_at===data.snapshot_at&&!manual){render();return}
  mount(data);
 }catch(err){
  if(session!==epoch)return;
  if(!db){key=null;$('error').textContent=err.message==='fetch'?'暂时无法读取快照，请稍后重试。':'无法解锁，请核对密钥或等待有效快照。'}
  else{message='更新失败，正在显示上次成功的快照。';render()}
 }finally{loading=false}
}
$('open').onclick=async()=>{
 if(loading)return;
 const hex=$('key').value.trim();$('key').value='';
 if(!/^[a-f0-9]{64}$/i.test(hex)){$('error').textContent='请输入 64 位十六进制密钥。';return}
 const raw=Uint8Array.from(hex.match(/../g),c=>parseInt(c,16));
 keyID='atlas.seq.'+location.pathname+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)).slice(0,12)).join('.');
 key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 await refresh(false)
};
$('key').onkeydown=e=>{if(e.key==='Enter')$('open').click()};
$('refresh').onclick=()=>refresh(true);
if(local)$('mode').textContent='本机加密目录';
setInterval(()=>{if(!document.hidden&&db&&!db.demo)refresh(false)},60000);
window.addEventListener('pagehide',()=>{key=null;epoch++;if(db&&!db.demo){document.body.replaceChildren()}});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
