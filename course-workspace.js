// Presentation and search only. Read the existing role-scoped db; never save on render.
const courseWorkspaceState={learners:{mode:'learners',tab:'all',search:'',product:'',sort:'name',page:1},events:{tab:'upcoming',search:'',sort:'date',page:1}};
const courseWorkspaceTabs=[['all','全部'],['unassigned','未安排'],['scheduled','已安排'],['attended','已上课'],['changed','缺席／改期'],['archived','暂停／退款']];
const courseWorkspacePageSize=25;
function cwDate(value){return value?displayDateText(value):'未注明日期'}
function cwCan(key){return typeof allowedRoleOption!=='function'||allowedRoleOption(key)}
function cwOrderVisible(){return cwCan('viewOrders')}
function cwCompany(row){return row.c?.company||(cwCan('viewClients')?'未提供公司':'公司资料未开放查看')}
function cwShow(title,html){modal(title,html);const dialog=document.querySelector('#dialog');if(dialog)dialog.scrollTop=0}
function cwSearch(text,parts){
 const normalize=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
 const tokens=normalize(text).split(' ').filter(Boolean),hay=normalize(parts.flat().filter(v=>v!==undefined&&v!==null).join(' '));
 return tokens.every(t=>hay.includes(t)||(/^[+\d().-]+$/.test(t)&&t.replace(/\D/g,'').length>=4&&parts.flat().some(p=>String(p??'').replace(/\D/g,'').includes(t.replace(/\D/g,'')))));
}
function cwContext(){
 return {clients:new Map(db.clients.map(c=>[c.id,c])),products:new Map(db.products.map(p=>[p.id,p])),orders:new Map(db.orders.map(o=>[o.id,o])),events:new Map(db.events.map(e=>[e.id,e])),notes:db.learnerNotes||[]};
}
function cwCategory(l,o,schedules){
 if(l?.status==='已退款'||l?.refundStatus==='已退款'||o?.refundStatus==='已退款'||o?.delivery==='已取消'||l?.status==='暂停跟进'||o?.courseStatus==='暂停跟进'||o?.refundStatus==='申请退款')return 'archived';
 const status=l?.status||o?.courseStatus||'';
 if(status==='已上课')return 'attended';
 if(status==='缺席'||status==='已改期')return 'changed';
 return schedules.length?'scheduled':'unassigned';
}
function cwRows(context=cwContext()){
 const rows=[],linked=new Set();
 for(const l of db.learners){
  const o=context.orders.get(l.order),p=context.products.get(o?.product)||db.products.find(p=>p.name===l.sourceCourse&&!productIsService(p));
  if(o&&productIsService(p))continue;
  if(o)linked.add(o.id);
  const schedules=[...new Set([l.event,l.nextEvent].filter(Boolean))].map(id=>context.events.get(id)).filter(Boolean);
  rows.push({key:'learner:'+l.id,l,o,p,c:context.clients.get(l.client),schedules,category:cwCategory(l,o,schedules),placeholder:false});
 }
 for(const o of db.orders){
  const p=context.products.get(o.product);if(!p||productIsService(p)||linked.has(o.id))continue;
  const schedules=[...new Set([o.event,o.nextEvent].filter(Boolean))].map(id=>context.events.get(id)).filter(Boolean);
  rows.push({key:'order:'+o.id,o,p,c:context.clients.get(o.client),schedules,category:cwCategory(null,o,schedules),placeholder:true});
 }
 return rows;
}
function cwNotes(row,context=cwContext()){
 return context.notes.filter(n=>row.rows?row.o&&(n.order===row.o.id||(!n.order&&row.rows.some(r=>r.l?.id===n.learner))):row.l?n.learner===row.l.id||(!n.learner&&row.o&&n.order===row.o.id):row.o&&n.order===row.o.id).slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))||String(b.contactTime||'').localeCompare(String(a.contactTime||'')));
}
function cwName(row){return row.l?.name||row.c?.name||'未注明姓名'}
function cwCourse(row){return row.p?.name||row.l?.sourceCourse||(row.l?.order&&!row.o?'课程订单未开放查看':'课程待补充')}
function cwOwner(row){
 const ids=new Set([row.o?.id].filter(Boolean));
 const assigned=access.assignments.filter(a=>a.kind==='client'&&a.target===row.c?.id||a.kind==='order'&&ids.has(a.target)).map(a=>access.users.find(u=>u.id===a.user)?.name).filter(Boolean);
 return [...new Set(assigned)].join('、')||row.c?.owner||row.o?.salesOwner||'未分配';
}
function cwStatus(row){
 if(row.l?.refundStatus==='已退款'||row.o?.refundStatus==='已退款'||row.l?.status==='已退款')return '已退款';
 if(row.o?.refundStatus==='申请退款')return '申请退款';
 if(row.o?.delivery==='已取消')return '订单已取消';
 if(row.category==='archived')return '暂停跟进';
 if(row.category==='attended')return '已上课';
 if(row.category==='changed')return row.l?.status||row.o?.courseStatus;
 return row.category==='scheduled'?'已安排':'未安排';
}
function cwMatches(row,state=activeFilters(),search=courseWorkspaceState.learners.search,context=cwContext()){
 const o=row.o,proxy={...(o||{}),id:o?.id||row.l?.id,client:row.c?.id,product:row.p?.id,date:o?.date||'',event:row.l?row.l.event:o?.event,nextEvent:row.l?row.l.nextEvent:o?.nextEvent,courseStatus:row.category==='scheduled'?'已安排上课':row.category==='unassigned'?'还没上课':cwStatus(row)};
 if(!o){proxy.financialReview=true;proxy.sourceArea=row.l?.sourceArea;proxy.delivery='待安排';if(state.choices?.['收费档位']||state.min!==undefined&&state.min!==''||state.max!==undefined&&state.max!=='')return false;}
 // A learner's own schedule and status take precedence over their shared order.
 if(!filterRecord(proxy,'order',{...state,search:''}))return false;
 const parts=[cwName(row),row.c?.name,row.c?.company,row.c?.phone,row.c?.email,row.l?.phone,row.l?.email,cwCourse(row),o?.id,row.l?.order,row.l?.sourceArea,o?.sourceArea,cwOwner(row),...row.schedules.flatMap(e=>[e.name,e.start,cwDate(e.start),e.venue,e.teacher])];
 return cwSearch(search,parts)&&cwSearch(state.search,parts);
}
function cwGroups(rows){
 const groups=new Map();for(const row of rows){const key=row.o?'order:'+row.o.id:row.key;if(!groups.has(key))groups.set(key,{...row,rows:[],key});groups.get(key).rows.push(row)}return [...groups.values()];
}
function cwModel(){
 const context=cwContext(),s=courseWorkspaceState.learners;
 const base=cwRows(context).filter(r=>(!s.product||r.p?.id===s.product)&&cwMatches(r,activeFilters(),s.search,context));
 const units=s.mode==='orders'?cwGroups(base):base;
 const isTab=(r,tab)=>tab==='all'||(r.rows?r.rows.some(x=>x.category===tab):r.category===tab);
 const counts=Object.fromEntries(courseWorkspaceTabs.map(([tab])=>[tab,units.filter(r=>isTab(r,tab)).length]));
 const list=units.filter(r=>isTab(r,s.tab));
 const sorter=(a,b)=>{if(s.sort==='course')return cwCourse(a).localeCompare(cwCourse(b),'zh-Hans')||cwName(a).localeCompare(cwName(b),'zh-Hans');if(s.sort==='schedule'){const start=r=>{const dates=(r.rows||[r]).flatMap(x=>x.schedules.map(e=>e.start)).sort();return dates[0]||'9999'};return start(a).localeCompare(start(b))||cwName(a).localeCompare(cwName(b),'zh-Hans')}if(s.sort==='recent')return String(cwNotes(b,context)[0]?.date||'').localeCompare(String(cwNotes(a,context)[0]?.date||''))||cwName(a).localeCompare(cwName(b),'zh-Hans');return cwName(a).localeCompare(cwName(b),'zh-Hans')||a.key.localeCompare(b.key)};
 list.sort(sorter);const pages=Math.max(1,Math.ceil(list.length/courseWorkspacePageSize));s.page=Math.min(Math.max(1,s.page),pages);
 return {context,base,counts,list,pages,visible:list.slice((s.page-1)*courseWorkspacePageSize,s.page*courseWorkspacePageSize),people:base.filter(r=>r.l).length,missing:base.filter(r=>r.placeholder).length,orders:new Set(base.filter(r=>r.o).map(r=>r.o.id)).size};
}
function cwFilterChips(){
 const state=activeFilters(),chips=Object.entries(state.choices||{}).filter(([,v])=>v).map(([key,v])=>({key:'choice:'+key,text:key+'：'+v}));
 for(const [key,label] of [['search','关键词'],['from','从'],['to','至'],['min','最低 RM'],['max','最高 RM']])if(state[key]!==undefined&&state[key]!=='')chips.push({key,text:label+' '+(['from','to'].includes(key)?cwDate(state[key]):state[key])});
 return chips.length?`<div class="cw-filter-chips" aria-label="已选筛选条件">${chips.map(c=>`<button class="cw-chip" data-cw-clear="${esc(c.key)}" aria-label="移除${esc(c.text)}">${esc(c.text)} <span aria-hidden="true">×</span></button>`).join('')}<button class="link" data-clear-page-filter>清除筛选</button></div>`:'';
}
function cwPager(page,pages,total,unit){return `<div class="cw-pager"><span>共 ${total} ${unit} · 每页 ${courseWorkspacePageSize} ${unit}</span><div><button class="button small" data-cw-page="${page-1}" ${page<=1?'disabled':''}>上一页</button><span>第 ${page} / ${pages} 页</span><button class="button small" data-cw-page="${page+1}" ${page>=pages?'disabled':''}>下一页</button></div></div>`}
function cwScheduleHTML(row){
 const rows=row.rows||[row],events=[...new Map(rows.flatMap(r=>r.schedules).map(e=>[e.id,e])).values()].sort((a,b)=>a.start.localeCompare(b.start));
 return events.map(e=>`<button class="cw-schedule" data-cw-roster="${esc(e.id)}"><strong>${esc(e.name)}</strong><span>${esc(cwDate(e.start))} · ${esc(e.venue||'地点待定')}</span></button>`).join('')+(rows.some(r=>!r.schedules.length)?`<span class="cw-muted">${row.rows&&row.rows.length>1?rows.filter(r=>!r.schedules.length).length+' 位学员未安排':'尚未安排场次'}</span>`:'');
}
function cwActions(row){
 const id=row.rows?null:row.l?.id,o=row.o;
 return `<div class="cw-row-actions">${id?`<button class="button small" data-cw-learner="${esc(id)}">查看详情</button>`:o?`<button class="button small" data-cw-order="${esc(o.id)}">查看详情</button>`:''}${cwCan('editFollowups')?(id?`<button class="link" data-note="${esc(id)}">${row.c?.doNotFollowUp?'内部备注':'＋ 跟进'}</button>`:o?`<button class="link" data-order-note="${esc(o.id)}">${row.c?.doNotFollowUp?'内部备注':'＋ 跟进'}</button>`:''):''}</div>`;
}
function cwRowHTML(row,context){
 const rows=row.rows||[row],names=row.rows?rows.filter(r=>r.l).map(r=>r.l.name):[],note=cwNotes(row,context)[0],o=row.o;
 const identity=row.rows?row.c?.name:cwName(row),summary=row.rows&&names.length?names.join('、'):row.placeholder?'待补学员名单':'';
 const statuses=[...new Set(rows.map(cwStatus))];
 return `<article class="cw-record" data-cw-key="${esc(row.key)}"><div class="cw-identity"><strong>${esc(identity||'未注明姓名')}</strong><span class="cw-company">${esc(cwCompany(row))}</span>${summary?`<span class="cw-muted">${esc(summary)}</span>`:''}<span class="cw-muted">${esc(row.l?.phone||row.c?.phone||'未提供电话')}</span>${row.c?.vip?vipBadge(row.c):''}${row.c?.doNotFollowUp?contactPreferenceBadge(row.c):''}</div><div class="cw-cell"><span class="cw-mobile-label">购买课程</span><strong>${esc(cwCourse(row))}</strong><span class="cw-muted">${esc(o?.id||(row.l?.order?'订单未开放查看':'订单资料待补'))}</span><div class="cw-statuses">${statuses.map(s=>badge(s,s==='已上课'?'':s==='已安排'?'gray':'amber')).join('')}</div></div><div class="cw-cell"><span class="cw-mobile-label">课程安排</span>${cwScheduleHTML(row)}${o&&cwCan('editDelivery')?`<button class="link cw-secondary-action" data-course-progress="${esc(o.id)}">${rows.some(r=>r.schedules.length)?'调整安排':'安排上课'}</button>`:''}</div><div class="cw-cell"><span class="cw-mobile-label">最近跟进</span>${note?`<span class="cw-note" title="${esc(note.text)}">${esc(note.text)}</span><span class="cw-muted">${esc(note.date?cwDate(note.date):'历史记录 · 日期未注明')}${note.owner?' · '+esc(note.owner):''}</span>`:'<span class="cw-muted">暂无跟进记录</span>'}</div><div class="cw-cell"><span class="cw-mobile-label">负责人</span><span>${esc(cwOwner(row))}</span></div>${cwActions(row)}</article>`;
}
function cwLearnersHTML(){
 const s=courseWorkspaceState.learners,m=cwModel(),unit=s.mode==='orders'?'个订单':'条记录';
 return `<div class="cw-summary"><span><strong>${m.people}</strong> 位学员</span><span><strong>${m.orders}</strong> 个课程订单</span>${m.missing?`<span class="cw-warning">${m.missing} 个订单待补学员名单</span>`:''}<span class="cw-summary-hint">人数与订单分别统计</span></div><div class="cw-tabs" aria-label="上课情况">${courseWorkspaceTabs.map(([key,label])=>`<button data-cw-tab="${key}" aria-pressed="${s.tab===key}" class="${s.tab===key?'active':''}">${label}<span>${m.counts[key]}</span></button>`).join('')}</div><section class="panel cw-list-panel"><div class="cw-toolbar"><label class="cw-search-label"><span>查找学员与订单</span><input id="cw-search" type="search" placeholder="姓名、电话、公司、课程或订单号" value="${esc(s.search)}" autocomplete="off"></label><div class="cw-toolbar-options"><label>课程<select id="cw-product"><option value="">全部课程</option>${db.products.filter(p=>!productIsService(p)).map(p=>`<option value="${esc(p.id)}" ${s.product===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label><label>排序<select id="cw-sort">${[['name','姓名 A–Z'],['course','课程名称'],['schedule','上课日期'],['recent','最近跟进']].map(([key,label])=>`<option value="${key}" ${s.sort===key?'selected':''}>${label}</option>`).join('')}</select></label></div></div><div class="cw-list-caption"><strong>${s.mode==='orders'?'按订单查看':'按学员查看'}</strong><span>${s.mode==='orders'?'同一订单的学员合并显示；不同上课情况可出现在对应分类。':'每位学员独立显示；尚未登记学员的订单会标为待补名单。'}</span></div><div class="cw-list-head"><span>学员／公司</span><span>购买课程</span><span>课程安排</span><span>最近跟进</span><span>负责人</span><span>操作</span></div><div class="cw-records">${m.visible.map(r=>cwRowHTML(r,m.context)).join('')||`<div class="cw-empty"><strong>没有符合条件的${s.mode==='orders'?'订单':'学员'}</strong><p>试试姓名或电话号码，或清除筛选查看全部。</p><button class="button" data-cw-reset>清除查找条件</button></div>`}</div>${cwPager(s.page,m.pages,m.list.length,unit)}</section>`;
}
function cwEventStatus(e){return (e.end||e.start)<today()?'past':e.start>today()?'upcoming':'ongoing'}
function cwEventInfo(e){
 const learners=db.learners.filter(l=>l.event===e.id||l.nextEvent===e.id),orders=db.orders.filter(o=>!productIsService(product(o.product))&&(o.event===e.id||o.nextEvent===e.id)),missing=orders.filter(o=>!learners.some(l=>l.order===o.id));
 const orderIds=new Set([...orders.map(o=>o.id),...learners.map(l=>l.order).filter(id=>db.orders.some(o=>o.id===id))]);
 const contacts=db.activities.filter(a=>a.event===e.id).length+db.learnerNotes.filter(n=>n.event===e.id).length;
 return {learners,orders,missing,orderCount:orderIds.size,contacts};
}
function cwEventsModel(){
 const s=courseWorkspaceState.events,base=db.events.filter(e=>filterRecord(e,'event')&&cwSearch(s.search,[e.name,e.start,e.end,cwDate(e.start),cwDate(e.end),e.venue,e.teacher,...eventProducts(e).map(id=>product(id)?.name)]));
 const counts={all:base.length,upcoming:base.filter(e=>cwEventStatus(e)==='upcoming').length,ongoing:base.filter(e=>cwEventStatus(e)==='ongoing').length,past:base.filter(e=>cwEventStatus(e)==='past').length};
 const list=base.filter(e=>s.tab==='all'||cwEventStatus(e)===s.tab).sort((a,b)=>s.sort==='name'?a.name.localeCompare(b.name,'zh-Hans'):s.tab==='past'?b.start.localeCompare(a.start):a.start.localeCompare(b.start));
 const pages=Math.max(1,Math.ceil(list.length/courseWorkspacePageSize));s.page=Math.min(Math.max(1,s.page),pages);return {counts,list,pages,visible:list.slice((s.page-1)*courseWorkspacePageSize,s.page*courseWorkspacePageSize)};
}
function cwEventCard(e){
 const info=cwEventInfo(e),state=cwEventStatus(e),label={upcoming:'即将举办',ongoing:'进行中',past:'已结束'}[state];
 return `<article class="panel cw-event-card"><div class="cw-event-top"><span class="cw-event-day"><strong>${esc(e.start.slice(8,10))}</strong><span>${esc(e.start.slice(5,7))} 月 · ${esc(e.start.slice(0,4))}</span></span>${badge(label,state==='ongoing'?'':state==='past'?'gray':'red')}</div><h2>${esc(e.name)}</h2><div class="cw-event-facts"><p><span>日期</span><strong>${esc(cwDate(e.start))}${e.end&&e.end!==e.start?' 至 '+esc(cwDate(e.end)):''}</strong></p><p><span>地点</span><strong>${esc(e.venue||'地点待定')}</strong></p></div><div class="cw-event-count"><strong>${info.learners.length}</strong><span>位已安排学员</span><span>${info.orderCount} 个订单</span></div>${info.missing.length?`<p class="cw-warning">${info.missing.length} 个已安排订单待补名单</p>`:''}<div class="cw-event-actions"><button class="button primary" data-cw-roster="${esc(e.id)}">查看报名名单</button>${cwCan('editFollowups')?`<button class="button" data-invite="${esc(e.id)}">记录邀约</button>`:''}</div><details class="cw-event-details"><summary>时间、老师与关联产品</summary><p>时间：${esc(e.timeStart)}–${esc(e.timeEnd)}（马来西亚时间）</p><p>老师：${esc(e.teacher||'未注明')}</p><p>关联产品：${eventProducts(e).map(id=>esc(product(id)?.name||'未注明')).join('、')}</p><p>联系记录：${info.contacts} 次</p>${currentStaff.role!=='团队'?`<button class="link" data-event-edit="${esc(e.id)}">编辑活动资料</button>`:''}</details></article>`;
}
function cwEventsHTML(){
 const s=courseWorkspaceState.events,m=cwEventsModel();
 return `<div class="cw-tabs" aria-label="活动时间">${[['upcoming','来临活动'],['ongoing','进行中'],['past','历史场次'],['all','全部']].map(([key,label])=>`<button data-cw-tab="${key}" aria-pressed="${s.tab===key}" class="${s.tab===key?'active':''}">${label}<span>${m.counts[key]}</span></button>`).join('')}</div><section class="panel cw-event-search"><div class="cw-toolbar"><label class="cw-search-label"><span>查找课程活动</span><input id="cw-search" type="search" placeholder="课程名称、日期、地点或老师" value="${esc(s.search)}" autocomplete="off"></label><label>排序<select id="cw-sort"><option value="date" ${s.sort==='date'?'selected':''}>按活动日期</option><option value="name" ${s.sort==='name'?'selected':''}>按课程名称</option></select></label></div></section><div class="cw-event-grid">${m.visible.map(cwEventCard).join('')||`<section class="panel cw-empty"><strong>${s.search||countActiveFilters()?'没有符合条件的活动':s.tab==='upcoming'?'目前没有来临活动':'这个分类还没有活动'}</strong><p>可切换「全部」或「历史场次」查找其他活动。</p><button class="button" data-cw-all-events>查看全部活动</button></section>`}</div>${cwPager(s.page,m.pages,m.list.length,'场活动')}`;
}
function cwMount(){
 if(!['learners','events'].includes(view)||typeof document.getElementById!=='function')return;
 const main=document.querySelector('#main'),bar=main.querySelector('.advanced-filter-bar'),isCourse=view==='learners',s=courseWorkspaceState[view];
 const actions=`<div class="actions heading-controls"><button id="filter-toggle" class="button filter-toggle-button" type="button" aria-controls="precision-filter-panel">筛选</button>${isCourse?`<div class="cw-mode" aria-label="查看方式"><button data-cw-mode="learners" aria-pressed="${s.mode==='learners'}">按学员</button><button data-cw-mode="orders" aria-pressed="${s.mode==='orders'}">按订单</button></div>${currentStaff.role!=='团队'&&cwOrderVisible()?'<button class="button primary" data-new="order">＋ 新增订单</button>':''}`:currentStaff.role!=='团队'?'<button class="button primary" data-event-new>＋ 新增活动</button>':''}</div>`;
 main.classList.add('cw-main');main.innerHTML=`<section class="course-workspace">${heading(isCourse?'课程管理':'课程活动',isCourse?'查学员、看安排、记录每一次跟进。':'按场次管理课程，打开名单就能查看参加学员。',actions)}<div id="cw-content"></div></section>`;
 if(bar)main.querySelector('.heading').after(bar);else main.querySelector('#filter-toggle').remove();
 cwPaint();syncFilterToggle();
}
function cwPaint(){
 if(!['learners','events'].includes(view))return;const target=document.querySelector('#cw-content');if(!target)return;
 const focus=document.activeElement,id=focus?.id,selection=id==='cw-search'?focus.selectionStart:null;
 target.innerHTML=cwFilterChips()+(view==='learners'?cwLearnersHTML():cwEventsHTML());
 const result=document.querySelector('#filter-result');if(result){if(view==='learners'){const m=cwModel();result.textContent=`符合条件：${m.list.length} ${courseWorkspaceState.learners.mode==='orders'?'个订单':'条记录'} · ${m.people} 位学员`}else result.textContent=`符合条件：${cwEventsModel().list.length} 场活动`}
 if(id==='cw-search'){const input=document.querySelector('#cw-search');input?.focus();if(selection!==null)input?.setSelectionRange(selection,selection)}
}
function cwLearnerDetail(id,eventId=''){
 if(!cwCan('viewCourses'))return toast('没有查看课程权限');
 const row=cwRows().find(r=>r.l?.id===id);if(!row)return toast('此学员未开放查看');
 const notes=cwNotes(row),o=row.o,l=row.l,history=l.attendanceHistory||[];
 cwShow('学员课程详情',`<div class="modal-body cw-detail">${eventId?`<button class="link" data-cw-roster="${esc(eventId)}">← 返回报名名单</button>`:''}<div class="cw-detail-heading"><h2>${esc(l.name)}</h2><p class="cw-company">${esc(cwCompany(row))}</p><p>${esc(l.phone||row.c?.phone||'未提供电话')}${l.email?' · '+esc(l.email):''}</p>${row.c?.vip?vipBadge(row.c):''}${row.c?.doNotFollowUp?contactPreferenceBadge(row.c):''}</div><section class="cw-detail-block"><h3>${esc(cwCourse(row))}</h3>${badge(cwStatus(row),row.category==='attended'?'':'amber')}${cwScheduleHTML(row)}<div class="cw-detail-actions">${o&&cwCan('editDelivery')?`<button class="button" data-course-progress="${esc(o.id)}">${row.schedules.length?'调整课程安排':'安排上课'}</button>`:''}${cwCan('editDelivery')?`<button class="button" data-attendance="${esc(l.id)}">记录出席／改期</button>`:''}${row.c&&cwCan('viewClients')?`<button class="link" data-detail="${esc(row.c.id)}">客户档案</button>`:''}</div></section><section class="cw-detail-block"><div class="cw-section-title"><h3>跟进记录 <span>（${notes.length}）</span></h3>${cwCan('editFollowups')?`<button class="button primary small" data-note="${esc(l.id)}">${row.c?.doNotFollowUp?'＋ 内部备注':'＋ 新增跟进'}</button>`:''}</div>${notes.map(n=>`<article class="timeline"><small>${esc(n.date?cwDate(n.date):'日期未注明')} · ${esc(n.owner||'未注明记录人')}</small><strong>${esc(n.result||n.channel||'跟进记录')}</strong><p>${esc(n.text)}</p>${n.event?`<p>关联活动：${esc(eventBy(n.event)?.name||'未注明')} · ${esc(cwDate(eventBy(n.event)?.start))}</p>`:''}${n.next?`<p>下次跟进：${esc(cwDate(n.next))}</p>`:''}</article>`).join('')||'<p class="cw-muted">暂无跟进记录，每次联系都可以独立填写。</p>'}</section><details class="cw-detail-block"><summary>订单与付款资料</summary>${o&&cwOrderVisible()?`<p>订单：${esc(o.id)}</p><p>订单金额：${rm(o.total)}</p><p>付款状态：${status(o)}</p><p>已收：${rm(paid(o))} · 待收：${historicalBalanceLabel(o)}</p>${importContextHTML(o)}${admin()?`<button class="button small" data-pay="${esc(o.id)}">查看／登记收款</button>`:''}`:`<p>${l.order?'订单未开放查看，请联系获授权同事。':'尚未关联订单，收费资料请与财务核对。'}</p>`}</details><details class="cw-detail-block"><summary>出席与改期历史（${history.length}）</summary>${history.map(h=>`<article class="timeline"><strong>${esc(h.status)} · ${esc(cwDate(h.date))}</strong><p>原场次：${esc(eventBy(h.fromEvent)?.name||'未安排')}</p><p>新场次：${esc(eventBy(h.toEvent)?.name||'未安排')}</p><p>${esc(h.reason||'')} · ${esc(h.owner||'')}</p></article>`).join('')||'<p class="cw-muted">暂无出席或改期记录。</p>'}</details>${l.importBatch?`<details class="cw-detail-block"><summary>历史报名来源与原始资料</summary>${importContextHTML(l)}</details>`:''}<p class="cw-muted">服务与课后成果可在完整学员档案继续查看。</p><button class="button small" data-learner-detail="${esc(l.id)}">完整学员档案</button></div>`);
}
function cwOrderDetail(id){
 const o=db.orders.find(o=>o.id===id);if(!o||!cwOrderVisible())return toast('订单未开放查看');const rows=cwRows().filter(r=>r.o?.id===id),c=client(o.client);
 cwShow('课程订单详情',`<div class="modal-body cw-detail"><h2>${esc(c?.name)}</h2><p class="cw-company">${esc(c?.company)}</p><section class="cw-detail-block"><h3>${esc(product(o.product)?.name)}</h3><p>${esc(o.id)}</p><p>金额：${rm(o.total)} · ${status(o)}</p><p>已收：${rm(paid(o))} · 待收：${historicalBalanceLabel(o)}</p>${importContextHTML(o)}${admin()?`<button class="button small" data-pay="${esc(o.id)}">查看／登记收款</button>`:''}</section><section class="cw-detail-block"><h3>订单学员（${rows.filter(r=>r.l).length} 位）</h3>${rows.filter(r=>r.l).map(r=>`<div class="cw-roster-line"><div><strong>${esc(r.l.name)}</strong>${cwScheduleHTML(r)}</div><button class="button small" data-cw-learner="${esc(r.l.id)}">查看学员</button></div>`).join('')||'<p>尚未登记对应学员，请在客户管理补充学员并关联此订单。</p>'}${cwCan('editDelivery')?`<button class="button" data-course-progress="${esc(o.id)}">安排上课</button>`:''}</section><button class="button" data-course-followups="${esc(o.id)}">查看订单跟进记录</button></div>`);
}
let cwRosterEvent='';
function cwRosterRows(eventId,search=''){
 const e=eventBy(eventId);if(!e)return '';const info=cwEventInfo(e),rows=cwRows().filter(r=>r.l&&info.learners.some(l=>l.id===r.l.id)&&cwSearch(search,[r.l.name,r.l.phone,r.l.email,r.c?.name,r.c?.company,r.c?.phone,r.o?.id]));
 return `<p class="cw-roster-total" role="status">显示 ${rows.length} / ${info.learners.length} 位已安排学员</p>${rows.map((r,i)=>`<article class="cw-roster-line"><span class="cw-roster-no">${i+1}</span><div class="cw-roster-person"><strong>${esc(r.l.name)}</strong><span class="cw-company">${esc(cwCompany(r))}</span><span class="cw-muted">${esc(r.l.phone||r.c?.phone||'未提供电话')}</span>${badge(cwStatus(r),r.category==='attended'?'':'amber')}<span class="cw-muted">${r.o?paymentState(r.o):r.l.order?'订单未开放查看':'订单资料待补'}</span></div><button class="button small" data-cw-learner="${esc(r.l.id)}" data-cw-event="${esc(eventId)}">查看详情</button></article>`).join('')||'<div class="cw-empty">'+(search?'没有符合条件的学员。':'本场尚未选定参加学员。')+'</div>'}`;
}
function cwRoster(eventId){
 if(!cwCan('viewCourses'))return toast('没有查看课程权限');const e=eventBy(eventId);if(!e)return toast('场次未开放查看');const info=cwEventInfo(e);cwRosterEvent=eventId;
 cwShow('活动报名名单',`<div class="modal-body cw-detail"><h2>${esc(e.name)}</h2><p>${esc(cwDate(e.start))} · ${esc(e.venue||'地点待定')}</p><div class="cw-roster-stats"><strong>${info.learners.length} 位学员</strong><span>${info.orderCount} 个订单</span><span>${info.contacts} 次联系记录</span></div><label class="cw-search-label"><span>查找本场学员</span><input id="cw-roster-search" type="search" placeholder="学员姓名、电话、公司或订单号" autocomplete="off"></label><div id="cw-roster-results">${cwRosterRows(eventId)}</div>${info.missing.length?`<details class="cw-detail-block" open><summary>${info.missing.length} 个已安排订单待补名单</summary><p>订单已有场次，但尚未勾选本场参加学员；联系人不会自动计入人数。</p>${info.missing.map(o=>`<div class="cw-roster-line"><div><strong>${esc(client(o.client)?.name)}</strong><p class="cw-company">${esc(client(o.client)?.company)}</p><p>${esc(o.id)}</p></div>${cwCan('editDelivery')?`<button class="button small" data-course-progress="${esc(o.id)}">选择参加学员</button>`:''}</div>`).join('')}</details>`:''}</div>`);
}
const beforeCourseWorkspaceFilters=applyPageFilters;
applyPageFilters=function(){if(['learners','events'].includes(view)&&document.querySelector('#cw-content')){courseWorkspaceState[view].page=1;cwPaint();return}beforeCourseWorkspaceFilters()};
const beforeCourseWorkspaceRender=render;
render=function(){beforeCourseWorkspaceRender();if(['learners','events'].includes(view))cwMount();else document.querySelector('#main')?.classList.remove('cw-main')};
document.addEventListener('input',e=>{
 if(e.target.id==='cw-search'){const s=courseWorkspaceState[view];if(!s)return;s.search=e.target.value;s.page=1;cwPaint()}
 if(e.target.id==='cw-roster-search'){const target=document.querySelector('#cw-roster-results');if(target)target.innerHTML=cwRosterRows(cwRosterEvent,e.target.value)}
});
document.addEventListener('change',e=>{if(!['cw-product','cw-sort'].includes(e.target.id))return;const s=courseWorkspaceState[view];if(!s)return;s[e.target.id==='cw-product'?'product':'sort']=e.target.value;s.page=1;cwPaint()});
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(d.cwLearner){e.preventDefault();cwLearnerDetail(d.cwLearner,d.cwEvent||'');return}
 if(d.cwOrder){e.preventDefault();cwOrderDetail(d.cwOrder);return}
 if(d.cwRoster){e.preventDefault();cwRoster(d.cwRoster);return}
 const s=courseWorkspaceState[view];if(!s)return;
 if(d.cwTab){s.tab=d.cwTab;s.page=1;cwPaint()}
 if(d.cwMode&&view==='learners'){s.mode=d.cwMode;s.page=1;render()}
 if(d.cwPage){s.page=Number(d.cwPage);cwPaint();document.querySelector('.cw-list-panel,.cw-event-search')?.scrollIntoView({block:'start',behavior:'auto'})}
 if(d.cwClear){const state=activeFilters();if(d.cwClear.startsWith('choice:'))delete state.choices[d.cwClear.slice(7)];else state[d.cwClear]='';s.page=1;render()}
 if(b.hasAttribute('data-cw-reset')){s.search='';s.product='';s.tab='all';s.page=1;filterState[view]={search:'',choices:{}};query='';filter='all';render()}
 if(b.hasAttribute('data-cw-all-events')){s.tab='all';s.page=1;cwPaint()}
});
render();
