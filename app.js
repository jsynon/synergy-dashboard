(() => {
  'use strict';
  const state = { roster: [], events: [], bankEvents: [], accountCount: 0, accountJoinDates: {}, generatedAt: null, sortBy: 'name', sortDirection: 1, rankFilter: '', classFilter: '', accountFilter: '' };
  const $ = (id) => document.getElementById(id);
  // The bank log records gold in its base unit; gold amounts are shown as gold.
  const isGoldEvent = (event) => String(event.item || '').trim().toLowerCase() === 'copper';
  const formatGoldAmount = (amount) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format((Math.abs(Number(amount) || 0)) / 10000);

  const parseDate=(str)=>{
    if(!str)return null;
    const match=String(str).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM))?$/i);
    if(!match){const d=new Date(str);return Number.isNaN(d.getTime())?null:d;}
    let hour=Number(match[4]||0);if(match[7])hour=hour%12+(match[7].toUpperCase()==='PM'?12:0);
    return new Date(Number(match[3]),Number(match[1])-1,Number(match[2]),hour,Number(match[5]||0),Number(match[6]||0));
  };
  const asDate=(value)=>value?parseDate(value):null;
  const formatDate=(date,withTime=false)=>date?new Intl.DateTimeFormat('en-US',withTime?{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}:{month:'short',day:'numeric',year:'numeric'}).format(date):'—';
  const isSameCalendarDay=(date,reference)=>Boolean(date)&&date.getFullYear()===reference.getFullYear()&&date.getMonth()===reference.getMonth()&&date.getDate()===reference.getDate();
  const escapeHtml=(s)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const displayStatus=(m)=>{
    const lastOnlineDate=m.onlineNow&&state.generatedAt&&(!m.lastOnline||state.generatedAt>m.lastOnline)?state.generatedAt:m.lastOnline;
    if(!lastOnlineDate)return '—';
    const now=new Date();
    if(isSameCalendarDay(lastOnlineDate,now))return 'Today';
    const startOfDay=(date)=>new Date(date.getFullYear(),date.getMonth(),date.getDate());
    const days=Math.round((startOfDay(now)-startOfDay(lastOnlineDate))/86400000);
    if(days===1)return 'Yesterday';if(days>1&&days<30)return `${days} days ago`;return formatDate(lastOnlineDate);
  };

  const directoryAccountLink=(account)=>{
    const value=String(account||'').trim();
    return value?`<a class="directory-account-link" href="#account-details" aria-haspopup="dialog" aria-label="View characters for ${escapeHtml(value)}" data-account-query="${escapeHtml(value)}">${escapeHtml(value)}</a>`:'—';
  };
  const normalizeAccountKey=(account)=>String(account||'').trim().replace(/^@/,'').toLocaleLowerCase();
  function showAccountDetails(account,memberName=''){
    let value=String(account||'').trim();
    const accountKey=normalizeAccountKey(value);
    let members=state.roster.filter(member=>normalizeAccountKey(member.account)===accountKey);
    if(!members.length){
      const lookupName=String(memberName||value).trim().toLocaleLowerCase();
      const matchedMember=state.roster.find(member=>String(member.name||'').trim().toLocaleLowerCase()===lookupName&&member.account);
      if(matchedMember){
        value=String(matchedMember.account).trim();
        const matchedAccountKey=normalizeAccountKey(value);
        members=state.roster.filter(member=>normalizeAccountKey(member.account)===matchedAccountKey);
      }
    }
    members.sort((a,b)=>a.name.localeCompare(b.name));
    const key='@'+normalizeAccountKey(value);
    const joinDate=state.accountJoinDates[key]||members.map(member=>member.originalJoinDate||member.joinDate).filter(Boolean).sort()[0]||null;
    const promotionMonthsByRank={1:1,2:3,3:6,4:12};
    const accountRankOrder=Math.max(0,...members.map(member=>Number(member.rankOrder)||0));
    const joinDateValue=asDate(joinDate);
    const promotionMonths=promotionMonthsByRank[accountRankOrder];
    const promotionDue=promotionMonths&&joinDateValue?formatDate(addCalendarMonths(joinDateValue,promotionMonths)):null;
    const promotionDueLabel=promotionDue?` · Promotion due: ${promotionDue}`:'';
    $('account-dialog-title').textContent=value||'Account details';
    $('account-dialog-summary').textContent=`${members.length.toLocaleString()} ${members.length===1?'character':'characters'} · Earliest verified guild join ${formatDate(joinDateValue)}${promotionDueLabel}`;
    const historyNameAccounts=new Map();
    for(const event of state.events){
      const text=String(event.text||'');
      let at=text.indexOf('@');
      while(at!==-1){
        const handleMatch=text.slice(at+1).match(/^[A-Za-z0-9._-]+(?:#[A-Za-z0-9]+)?/);
        if(handleMatch){
          const handleKey=normalizeAccountKey(handleMatch[0]);
          const words=text.slice(0,at).split(/\s+/).filter(Boolean);
          for(let n=1;n<=Math.min(4,words.length);n++){
            const candidate=words.slice(-n).join(' ').replace(/^[^\p{L}\p{N}]+/u,'').trim().toLocaleLowerCase();
            if(!candidate)continue;
            if(!historyNameAccounts.has(candidate))historyNameAccounts.set(candidate,new Set());
            historyNameAccounts.get(candidate).add(handleKey);
          }
        }
        at=text.indexOf('@',at+1);
      }
    }
    $('account-dialog-characters').innerHTML=members.length?members.map(member=>{
      const memberName=String(member.name||'').trim().toLocaleLowerCase();
      const escapedActivityName=memberName.replace(/[.*+?^${}()|[\]\\]/g,'\$&');
      const longerNameSuffixes=[...new Set(state.roster.map(candidate=>String(candidate.name||'').trim()).filter(name=>name.length>memberName.length&&name.toLocaleLowerCase().startsWith(memberName+' ')).map(name=>name.slice(memberName.length).toLocaleLowerCase()))];
      for(const [historyName,historyAccounts] of historyNameAccounts){
        if(historyName.length>memberName.length&&historyName.startsWith(memberName+' ')&&!historyAccounts.has(normalizeAccountKey(member.account))){
          const suffix=historyName.slice(memberName.length);
          if(!longerNameSuffixes.includes(suffix))longerNameSuffixes.push(suffix);
        }
      }
      const eventMentionPattern=escapedActivityName?new RegExp('(^|[^\\p{L}\\p{N}_@])('+escapedActivityName+')(?=$|[^\\p{L}\\p{N}_])','giu'):null;
      const mentionsCharacter=text=>{
        if(!eventMentionPattern)return false;
        eventMentionPattern.lastIndex=0;
        const value=String(text||'');
        let match;
        while((match=eventMentionPattern.exec(value))){
          const afterName=value.slice(match.index+match[1].length+match[2].length).toLocaleLowerCase();
          if(longerNameSuffixes.some(suffix=>afterName.startsWith(suffix)))continue;
          return true;
        }
        return false;
      };
      const recentEvents=[];
      const seenRecentEvents=new Set();
      for(const event of state.events){
        if(!mentionsCharacter(event.text))continue;
        const canonicalText=String(event.text||'')
          .replace(/@[A-Za-z0-9._-]+(?:#[A-Za-z0-9]+)?/g,' ')
          .replace(/[^\p{L}\p{N}]+/gu,' ')
          .trim()
          .toLocaleLowerCase();
        const minute=Math.floor(event.date.getTime()/60000);
        const eventKey=canonicalText+'|'+minute;
        if(!canonicalText||seenRecentEvents.has(eventKey))continue;
        seenRecentEvents.add(eventKey);
        recentEvents.push(event);
      }
      const renderActivityRows=events=>events.map(event=>`<div class="account-linked-row"><span>${escapeHtml(event.text)}</span><time>${formatDate(asDate(event.date),true)}</time></div>`).join('');
      const renderBankRows=events=>events.map(event=>{const gold=isGoldEvent(event);const detail=gold?`${formatGoldAmount(event.amount)} gold`:`${escapeHtml(event.item||'item')} · ${new Intl.NumberFormat('en-US').format(event.amount)}`;return `<div class="account-linked-row"><span>${escapeHtml(event.action==='deposit'?'Deposited':'Withdrew')} ${detail}</span><time>${formatDate(asDate(event.date),true)}</time></div>`;}).join('');
      const memberComment=String(member.comment||'').replace(/\s*,?\s*Last online\s+\d{1,2}\/\d{1,2}\/\d{4}(?:\s+\d{1,2}:\d{2}:\d{2}\s*(?:AM|PM))?.*$/i,'').trim().replace(/[, ]+$/,'');
      const bankEvents=state.bankEvents.filter(event=>normalizeAccountKey(event.account)===normalizeAccountKey(value)&&String(event.player||'').trim().toLocaleLowerCase()===memberName);
      return `<article class="account-character-card">
      <div class="account-character-heading"><div><strong>${escapeHtml(member.name)}</strong><span class="account-character-class">${escapeHtml(member.class)}</span></div><span class="rank-tag"><i class="rank-dot rank-${member.rankOrder}"></i>${escapeHtml(member.rank)}</span></div>
      <div class="account-character-details">
        <div><small>Joined</small><span>${formatDate(member.joinDate)}</span></div>
        <div><small>Last online</small><span>${displayStatus(member)}</span></div>
      </div>
      ${memberComment?`<div class="account-character-comment"><small>Member comment</small><span>${escapeHtml(memberComment)}</span></div>`:''}
      ${recentEvents.length?`<div class="account-linked-section"><small>Recent activity · ${recentEvents.length}</small>${renderActivityRows(recentEvents.slice(0,3))}${recentEvents.length>3?`<details class="account-activity-more"><summary>Show ${recentEvents.length-3} earlier ${recentEvents.length-3===1?'event':'events'}</summary><div class="account-activity-scroll" tabindex="0">${renderActivityRows(recentEvents.slice(3))}</div></details>`:''}</div>`:''}
      ${bankEvents.length?`<div class="account-linked-section"><small>Guild bank activity · ${bankEvents.length}</small>${renderBankRows(bankEvents.slice(0,3))}${bankEvents.length>3?`<details class="account-activity-more"><summary>Show ${bankEvents.length-3} earlier ${bankEvents.length-3===1?'entry':'entries'}</summary><div class="account-activity-scroll" tabindex="0">${renderBankRows(bankEvents.slice(3))}</div></details>`:''}</div>`:''}
    </article>`;
    }).join(''):'<div class="empty-state">No characters are listed for this account.</div>';
    $('account-dialog').showModal();
  }
  function renderSnapshotStatus(){
    const dateLabel=state.generatedAt?formatDate(state.generatedAt):null;
    $('roster-generated-date').textContent=dateLabel?`Roster snapshot generated on ${dateLabel}.`:'Roster snapshot date unavailable.';
    $('data-status').textContent=state.roster.length?`Published snapshot${dateLabel?` · generated ${dateLabel}`:''}`:'No published roster snapshot found';
  }
  function addCalendarMonths(date, months){
    const year=date.getFullYear(), month=date.getMonth()+months, day=date.getDate();
    const first=new Date(year,month,1);
    const lastDay=new Date(first.getFullYear(),first.getMonth()+1,0).getDate();
    return new Date(first.getFullYear(),first.getMonth(),Math.min(day,lastDay),date.getHours(),date.getMinutes(),date.getSeconds());
  }
  function renderPromotions(){
    const rankNames={1:'Initiate',2:'Wayfarer',3:'Stalwart',4:'Veteran',5:'Elder'};
    const monthsByRank={1:1,2:3,3:6,4:12};
    const accounts=new Map();
    for(const member of state.roster){
      const key=(member.account||'').trim().toLocaleLowerCase();
      if(!key)continue;
      if(!accounts.has(key)){
        const savedDate=state.accountJoinDates[key];
        accounts.set(key,{key,account:member.account,rankOrder:0,characterCount:0,characters:[],joinDate:asDate(savedDate)||member.originalJoinDate||member.joinDate,lastOnline:null,onlineNow:false});
      }
      const account=accounts.get(key);
      account.onlineNow=account.onlineNow||Boolean(member.onlineNow);
      if(member.lastOnline&&(!account.lastOnline||member.lastOnline>account.lastOnline))account.lastOnline=member.lastOnline;
      account.rankOrder=Math.max(account.rankOrder,Number(member.rankOrder)||0);
      account.characterCount++;
      account.characters.push({name:member.name||'Unknown',class:member.class||'Unknown',rank:member.rank||'Unranked'});
      const savedDate=state.accountJoinDates[key];
      const joinDate=asDate(savedDate)||member.originalJoinDate||member.joinDate;
      if(joinDate&&(!account.joinDate||joinDate<account.joinDate))account.joinDate=joinDate;
    }
    const now=new Date();
    const startOfToday=new Date(now.getFullYear(),now.getMonth(),now.getDate());
    const endOfWindow=addCalendarMonths(startOfToday,12);
    endOfWindow.setHours(23,59,59,999);
    const milestones=[...accounts.values()].filter(account=>monthsByRank[account.rankOrder]&&account.joinDate).map(account=>{
      const eligibleDate=addCalendarMonths(account.joinDate,monthsByRank[account.rankOrder]);
      return {...account,eligibleDate};
    }).sort((a,b)=>a.eligibleDate-b.eligibleDate||a.account.localeCompare(b.account));
    const eligibleNow=milestones.filter(account=>account.eligibleDate<=now);
    const upcoming=milestones.filter(account=>account.eligibleDate<=endOfWindow);
    const promotionCount=$('promotion-count');
    promotionCount.textContent=`${eligibleNow.length} ${eligibleNow.length===1?'eligible account':'eligible accounts'}`;
    promotionCount.classList.toggle('has-alert',eligibleNow.length>0);
    promotionCount.setAttribute('aria-label', eligibleNow.length ? `${eligibleNow.length} accounts eligible for promotion now` : 'No accounts currently eligible for promotion');
    const endOfSearchWindow=addCalendarMonths(startOfToday,12);
    endOfSearchWindow.setHours(23,59,59,999);
    const searchable=milestones.filter(account=>account.eligibleDate<=endOfSearchWindow);
    const rankFilter=$('promotion-rank-filter');
    const targetRanks=[...new Set(searchable.map(account=>account.rankOrder+1))].sort((a,b)=>a-b);
    const optionsSignature=targetRanks.join(',');
    if(rankFilter.dataset.options!==optionsSignature){
      const previousSelection=rankFilter.value;
      rankFilter.innerHTML='<option value="">All ranks</option>'+targetRanks.map(rank=>'<option value="'+rank+'">'+(rankNames[rank]||'Rank '+rank)+'</option>').join('');
      rankFilter.dataset.options=optionsSignature;
      if(targetRanks.some(rank=>String(rank)===previousSelection))rankFilter.value=previousSelection;
    }
    const rankSelection=rankFilter.value;
    const rankSelectionName=rankSelection?(rankNames[Number(rankSelection)]||'Rank '+rankSelection):'';
    const query=$('promotion-search').value.trim().toLocaleLowerCase();
    const matched=query?searchable.filter(account=>account.account.toLocaleLowerCase().includes(query)||account.characters.some(character=>character.name.toLocaleLowerCase().includes(query))):upcoming;
    const results=rankSelection?matched.filter(account=>account.rankOrder+1===Number(rankSelection)):matched;
    $('promotion-search-results').textContent=rankSelection
      ?results.length.toLocaleString()+' '+(results.length===1?'account':'accounts')+(query?' match · promoting to '+rankSelectionName+' · through '+formatDate(endOfSearchWindow):' promoting to '+rankSelectionName+' · eligible now or within 12 months')
      :(query?results.length.toLocaleString()+' '+(results.length===1?'account':'accounts')+' match · through '+formatDate(endOfSearchWindow):upcoming.length.toLocaleString()+' '+(upcoming.length===1?'account':'accounts')+' eligible now or within 12 months');
    $('promotion-list').innerHTML=results.length?results.map(account=>{
      const nextRank=account.rankOrder+1;
      const currentRank=rankNames[account.rankOrder]||'Rank '+account.rankOrder;
      const nextRankName=rankNames[nextRank]||'Rank '+nextRank;
      const stateLabel=account.eligibleDate<=now?'Eligible now':'Eligible '+formatDate(account.eligibleDate);
      const lastOnlineDate=account.onlineNow&&state.generatedAt&&(!account.lastOnline||state.generatedAt>account.lastOnline)?state.generatedAt:account.lastOnline;
      const lastOnlineLabel=lastOnlineDate?(isSameCalendarDay(lastOnlineDate,now)?'Today':formatDate(lastOnlineDate)):'—';
      const accountLink='<a href="#roster" class="promotion-account-link" data-account-query="'+escapeHtml(account.account)+'">'+escapeHtml(account.account)+'</a>';
      if(query){
        const characterDetails=account.characters.map(character=>'<span class="promotion-character"><b>'+escapeHtml(character.name)+'</b><small>'+escapeHtml(character.class)+' · '+escapeHtml(character.rank)+'</small></span>').join('');
        return '<div class="promotion-row promotion-row-detail"><div class="promotion-account">'+accountLink+'<span>'+account.characterCount+' '+(account.characterCount===1?'character':'characters')+'</span></div><div class="promotion-path"><span class="promotion-path-label">Promoting</span> '+currentRank+' <span aria-hidden="true">→</span> '+nextRankName+'</div><time class="promotion-date" datetime="'+account.eligibleDate.toISOString()+'">'+stateLabel+'<span class="promotion-last-online"> · Last online '+lastOnlineLabel+'</span></time><div class="promotion-characters">'+characterDetails+'</div></div>';
      }
      return '<div class="promotion-row"><div class="promotion-account">'+accountLink+'<span>'+account.characterCount+' '+(account.characterCount===1?'character':'characters')+'</span></div><div class="promotion-path">'+currentRank+' <span aria-hidden="true">→</span> '+nextRankName+'</div><time class="promotion-date" datetime="'+account.eligibleDate.toISOString()+'">'+stateLabel+'<span class="promotion-last-online"> · Last online '+lastOnlineLabel+'</span></time></div>';
    }).join(''):(rankSelection?(query?'<div class="empty-state">No promotion accounts match this search and rank through the next 12 months.</div>':'<div class="empty-state">No accounts are promoting to '+rankSelectionName+' now or within the next 12 months.</div>'):(query?'<div class="empty-state">No promotion accounts match this search through the next 12 months.</div>':'<div class="empty-state">No accounts are eligible now or reaching a promotion milestone in the next 12 months.</div>'));
  }
  function renderInactivityAlerts(){
    const limits={1:7,2:14,3:30,4:60,5:90};
    const rankNames={1:'Initiate',2:'Wayfarer',3:'Stalwart',4:'Veteran',5:'Elder'};
    const accounts=new Map();
    for(const member of state.roster){
      const key=(member.account||'').trim().toLocaleLowerCase();
      if(!key)continue;
      if(!accounts.has(key))accounts.set(key,{key,account:member.account,rankOrder:0,lastActive:null,characterCount:0,onLeave:false});
      const account=accounts.get(key);
      account.rankOrder=Math.max(account.rankOrder,Number(member.rankOrder)||0);
      account.characterCount++;
      account.onLeave=account.onLeave||member.leaveOfAbsence===true;
      // A blank last-online value means the character was online at snapshot time.
      const lastActive=member.lastOnline||state.generatedAt;
      if(lastActive&&(!account.lastActive||lastActive>account.lastActive))account.lastActive=lastActive;
    }
    const now=new Date();
    const alerts=[...accounts.values()].filter(account=>{
      if(!limits[account.rankOrder]||account.onLeave||!account.lastActive)return false;
      account.daysInactive=Math.max(0,Math.floor((now-account.lastActive)/86400000));
      account.limitDays=limits[account.rankOrder];
      return account.daysInactive>=account.limitDays;
    }).sort((a,b)=>b.daysInactive-a.daysInactive||a.account.localeCompare(b.account));
    $('inactivity-count').textContent=`${alerts.length} ${alerts.length===1?'alert':'alerts'}`;
    $('inactivity-list').innerHTML=alerts.length?alerts.map(account=>`<div class="inactivity-row">
      <div class="inactivity-details">
        <div><a href="#roster" class="inactivity-account-link" data-account-query="${escapeHtml(account.account)}">${escapeHtml(account.account)}</a><span class="inactivity-rank"> · ${rankNames[account.rankOrder]}</span></div>
        <div class="inactivity-meta">${account.daysInactive}-day limit · Last active ${formatDate(account.lastActive)}</div>
      </div>
      <strong class="inactivity-age">${account.daysInactive} ${account.daysInactive===1?'day':'days'}</strong>
    </div>`).join(''):'<div class="empty-state inactivity-empty">No accounts currently meet their inactivity threshold.</div>';
  }
  function renderDirectoryFilters(){
    const rankCounts=new Map(),classCounts=new Map(),rankOrders=new Map();
    for(const member of state.roster){
      rankCounts.set(member.rank,(rankCounts.get(member.rank)||0)+1);rankOrders.set(member.rank,member.rankOrder||0);
      classCounts.set(member.class,(classCounts.get(member.class)||0)+1);
    }
    const ranks=[...rankCounts.keys()].sort((a,b)=>(rankOrders.get(a)||0)-(rankOrders.get(b)||0)||a.localeCompare(b));
    const classes=[...classCounts.keys()].sort((a,b)=>classCounts.get(b)-classCounts.get(a)||a.localeCompare(b));
    $('rank-facets').innerHTML=[`<option value="">All (${state.roster.length})</option>`,...ranks.map(name=>`<option value="${escapeHtml(name)}">${escapeHtml(name)} (${rankCounts.get(name)})</option>`)].join('');
    $('class-facets').innerHTML=[`<option value="">All (${state.roster.length})</option>`,...classes.map(name=>`<option value="${escapeHtml(name)}">${escapeHtml(name)} (${classCounts.get(name)})</option>`)].join('');
    $('rank-facets').value=state.rankFilter;
    $('class-facets').value=state.classFilter;
  }
  function getVisibleMembers(){
    const query=$('search').value.trim().toLowerCase();
    const exactAccount=(state.accountFilter||'').trim().toLocaleLowerCase();
    const now=Date.now();
    return state.roster.filter(m=>(!exactAccount||(m.account||'').trim().toLocaleLowerCase()===exactAccount)&&(!query||`${m.name} ${m.account||''} ${m.class} ${m.rank}`.toLowerCase().includes(query))&&(!state.rankFilter||m.rank===state.rankFilter)&&(!state.classFilter||m.class===state.classFilter)).sort((a,b)=>{
      let av=a[state.sortBy],bv=b[state.sortBy];
      if(state.sortBy==='lastOnline'){if(a.onlineNow)av=now;if(b.onlineNow)bv=now;}
      if(av instanceof Date)av=av.getTime();if(bv instanceof Date)bv=bv.getTime();if(av==null)av='';if(bv==null)bv='';
      return (typeof av==='number'&&typeof bv==='number'?(av-bv):String(av).localeCompare(String(bv),undefined,{numeric:true,sensitivity:'base'}))*state.sortDirection;
    });
  }
  function renderAccountRankCheck(){
    const accounts=new Map();
    const ignoredAccounts=new Set(['@zorlonix']);
    for(const member of state.roster){
      const accountName=String(member.account||'').trim();
      const key=accountName.toLocaleLowerCase();
      if(!key||ignoredAccounts.has(key))continue;
      if(!accounts.has(key))accounts.set(key,{account:accountName,characters:[],ranks:new Set()});
      const account=accounts.get(key);
      const rank=String(member.rank||'Unranked').trim()||'Unranked';
      const rankOrder=Number(member.rankOrder)||0;
      account.ranks.add(String(rankOrder)+'|'+rank.toLocaleLowerCase());
      account.characters.push({name:String(member.name||'Unknown'),rank});
    }
    const mismatches=[...accounts.values()].filter(account=>account.ranks.size>1);
    const target=$('account-rank-check');
    if(!state.roster.length){target.innerHTML='';return;}
    if(!mismatches.length){
      target.innerHTML='<div class="account-rank-check-ok"><strong>Account rank check:</strong> All checked accounts have consistent character ranks.</div>';
      return;
    }
    target.innerHTML='<div class="account-rank-check-warning"><div class="account-rank-check-heading"><strong>Rank mismatch found in '+mismatches.length.toLocaleString()+' '+(mismatches.length===1?'account':'accounts')+'</strong><span>All characters on an account should share the same guild rank.</span></div><ul>'+mismatches.map(account=>'<li><a class="directory-account-link" href="#roster" data-account-query="'+escapeHtml(account.account)+'">'+escapeHtml(account.account)+'</a><div class="account-rank-characters">'+account.characters.map(character=>'<span><b>'+escapeHtml(character.name)+'</b><small>'+escapeHtml(character.rank)+'</small></span>').join('')+'</div></li>').join('')+'</ul></div>';
  }
  function renderRoster(){
    const rows=getVisibleMembers();
    const matchingAccounts=new Set(rows.map(m=>(m.account||'').trim().toLocaleLowerCase()).filter(Boolean)).size;
    const characterLabel=rows.length===1?'character':'characters';
    const accountLabel=matchingAccounts===1?'account':'accounts';
    $('directory-count').textContent=`${rows.length.toLocaleString()} ${characterLabel} · ${matchingAccounts.toLocaleString()} ${accountLabel} found`;
    $('table-summary').textContent=`Showing ${rows.length.toLocaleString()} of ${state.roster.length.toLocaleString()} character records`;
    $('mobile-sort').value=state.sortBy;
    $('mobile-sort-direction').textContent=state.sortDirection===1?'Ascending ↑':'Descending ↓';
    $('mobile-sort-direction').setAttribute('aria-label',state.sortDirection===1?'Sort descending':'Sort ascending');
    $('roster-body').innerHTML=rows.length?rows.map(m=>`<tr><td class="member-name">${escapeHtml(m.name)}</td><td class="account-name">${directoryAccountLink(m.account)}</td><td><span class="rank-tag"><i class="rank-dot rank-${m.rankOrder}"></i>${escapeHtml(m.rank)}</span></td><td class="class-name">${escapeHtml(m.class)}</td><td>${formatDate(m.joinDate)}</td><td title="${m.lastOnline?escapeHtml(formatDate(m.lastOnline,true)):''}">${displayStatus(m)}</td></tr>`).join(''):'<tr><td colspan="6" class="table-empty">No members match these filters.</td></tr>';
    $('mobile-roster-list').innerHTML=rows.length?rows.map(m=>`<article class="mobile-member-card">
      <header class="mobile-member-card-head">
        <div class="mobile-member-identity"><h3 class="mobile-member-name">${escapeHtml(m.name)}</h3><span class="mobile-member-class">${escapeHtml(m.class)}</span></div>
        <span class="rank-tag mobile-member-rank"><i class="rank-dot rank-${m.rankOrder}"></i>${escapeHtml(m.rank)}</span>
      </header>
      <div class="mobile-member-account"><span class="mobile-member-label">Account</span><span class="mobile-member-value">${directoryAccountLink(m.account)}</span></div>
      <div class="mobile-member-dates">
        <div><span class="mobile-member-label">Joined</span><span class="mobile-member-value">${formatDate(m.joinDate)}</span></div>
        <div><span class="mobile-member-label">Last online</span><span class="mobile-member-value mobile-member-status" title="${m.lastOnline?escapeHtml(formatDate(m.lastOnline,true)):''}">${displayStatus(m)}</span></div>
      </div>
    </article>`).join(''):'<div class="empty-state">No members match these filters.</div>';
    renderAccountRankCheck();
    document.querySelectorAll('.sort-button').forEach(b=>b.setAttribute('aria-sort',b.dataset.sort===state.sortBy?(state.sortDirection===1?'ascending':'descending'):'none'));
  }
  function activityMemberText(text){
    const members=[...state.roster].filter(member=>member.name).sort((a,b)=>b.name.length-a.name.length);
    const memberByName=new Map(members.map(member=>[member.name.toLocaleLowerCase(),member]));
    const searchableHandles=new Map();
    const names=members.map(member=>member.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
    if(!names.length)return {html:escapeHtml(text),searchText:text};
    // Linkify bare @handles in a plain-text chunk. This runs on every gap
    // between member-name links, not just when no member matched at all —
    // a message naming a current member (e.g. the officer who kicked
    // someone) used to leave every other handle in it unclickable.
    const linkifyHandles=(chunk)=>{
      const handlePattern=/@[A-Za-z0-9._-]+(?:#[A-Za-z0-9]+)?/g;
      let out='', handleCursor=0, handleMatch;
      while((handleMatch=handlePattern.exec(chunk))){
        out+=escapeHtml(chunk.slice(handleCursor,handleMatch.index));
        const handle=handleMatch[0];
        const accountQuery=handle.slice(1);
        out+=`<a class="activity-member-link" href="#account-dialog" aria-haspopup="dialog" data-member-query="${escapeHtml(accountQuery)}" data-account-query="${escapeHtml(accountQuery)}">${escapeHtml(handle)}</a>`;
        searchableHandles.set(handle.toLocaleLowerCase(),handle);
        handleCursor=handlePattern.lastIndex;
      }
      out+=escapeHtml(chunk.slice(handleCursor));
      return out;
    };
    const matcher=new RegExp('(^|[^A-Za-z0-9_])(' + names.join('|') + ')(?![A-Za-z0-9_])','gi');
    let cursor=0, html='', searchText=text, match;
    while((match=matcher.exec(text))){
      const nameStart=match.index+match[1].length;
      const nameEnd=nameStart+match[2].length;
      if(nameStart<cursor)continue;
      html+=linkifyHandles(text.slice(cursor,nameStart));
      const member=memberByName.get(match[2].toLocaleLowerCase());
      const rawMatch=text.slice(nameEnd).match(/^(?:\s+[A-Za-z])?\s*(@[A-Za-z0-9._-]+(?:#[A-Za-z0-9]+)?)/);
      const rawHandle=rawMatch?rawMatch[1]:'';
      const memberAccount=member?String(member.account||'').replace(/^@/,''):'';
      const sameAccount=Boolean(rawHandle&&memberAccount&&rawHandle.slice(1).toLocaleLowerCase()===memberAccount.toLocaleLowerCase());
      let account=(sameAccount?rawHandle:((member&&member.account)||rawHandle||''));
      if(account&&!account.startsWith('@'))account='@'+account;
      const label=match[2]+account;
      const accountQuery=String(account||'').replace(/^@/,'').trim();
      const query=member?(member.account||member.name):(accountQuery||match[2]);
      html+=`<a class="activity-member-link" href="#account-dialog" aria-haspopup="dialog" data-member-query="${escapeHtml(query)}" data-account-query="${escapeHtml(accountQuery||query)}">${escapeHtml(label)}</a>`;
      if(member&&account)searchableHandles.set(member.name.toLocaleLowerCase(),account);
      cursor=nameEnd+(sameAccount?rawMatch[0].length:0);
      matcher.lastIndex=cursor;
    }
    html+=linkifyHandles(text.slice(cursor));
    if(searchableHandles.size){
      searchText+=' '+[...searchableHandles.values()].join(' ');
    }
    return {html,searchText};
  }

  function renderRecent(){
    const label={join:'Joined',exit:'Departed',rank:'Rank changed',other:'Guild event'};
    const query=$('activity-search').value.trim().toLocaleLowerCase();
    const typeFilter=$('activity-type-filter').value;
    const periodDays=Number($('activity-period-filter').value)||0;
    const cutoff=periodDays?Date.now()-periodDays*86400000:0;
    const prepared=state.events.map(event=>({event,view:activityMemberText(event.text)}));
    const rows=prepared.filter(item=>{
      const matchesQuery=!query||item.view.searchText.toLocaleLowerCase().includes(query)||item.event.kind.toLocaleLowerCase().includes(query);
      const matchesType=!typeFilter||item.event.kind===typeFilter;
      const matchesPeriod=!cutoff||item.event.date.getTime()>=cutoff;
      return matchesQuery&&matchesType&&matchesPeriod;
    });
    const count=rows.length,total=state.events.length;
    const filtered=Boolean(query||typeFilter||periodDays);
    $('activity-results-count').textContent=filtered?`${count.toLocaleString()} of ${total.toLocaleString()} events match`:`${total.toLocaleString()} events`;
    $('recent-events').innerHTML=count?rows.map(({event,view})=>`<div class="event-row"><i class="event-dot ${event.kind}"></i><div><div class="event-copy">${view.html}</div><div class="event-type">${label[event.kind]||label.other}</div></div><time class="event-date" datetime="${event.date.toISOString()}">${formatDate(event.date,true)}</time></div>`).join(''):(filtered?'<div class="empty-state">No activity events match these filters.</div>':'<div class="empty-state">No published activity records are available.</div>');
  }
  function renderBankActivity(){
    const query=$('bank-search').value.trim().toLocaleLowerCase();
    const actionFilter=$('bank-type-filter').value;
    const periodDays=Number($('bank-period-filter').value)||0;
    const cutoff=periodDays?Date.now()-periodDays*86400000:0;
    const matches=state.bankEvents.filter(event=>[
      event.player,event.account,event.item,event.action,event.category,formatDate(event.date,true),isGoldEvent(event)?'gold':''
    ].join(' ').toLocaleLowerCase().includes(query)&&(!actionFilter||event.action===actionFilter)&&(!cutoff||event.date.getTime()>=cutoff));
    const rows=matches;
    const total=state.bankEvents.length;
    const filtered=Boolean(query||actionFilter||periodDays);
    $('bank-results-count').textContent=filtered
      ? `${matches.length.toLocaleString()} of ${total.toLocaleString()} bank entries match`
      : `${total.toLocaleString()} bank entries`;
    $('bank-events').innerHTML=rows.length?rows.map(event=>{
      const isDeposit=event.action==='deposit';
      const isGold=isGoldEvent(event);
      const quantity=isGold?formatGoldAmount(event.amount):new Intl.NumberFormat('en-US').format(Math.abs(Number(event.amount)||0));
      const sign=isDeposit?'+':'−';
      const action=isDeposit?'Deposit':'Withdrawal';
      return `<div class="bank-event-row">
        <time class="bank-event-date" datetime="${event.date.toISOString()}">${formatDate(event.date,true)}</time>
        <div class="bank-event-details">
          <div class="bank-event-member"><strong>${escapeHtml(event.player||'Unknown member')}</strong>${event.account?`<a class="bank-account-link" href="#account-dialog" aria-haspopup="dialog" data-account-query="${escapeHtml(event.account)}">${escapeHtml(event.account)}</a>`:''}</div>
          <div class="bank-event-item">${escapeHtml(isGold?'Gold':(event.item||'Unspecified item'))}</div>
          <div class="bank-event-category">${escapeHtml(event.category||'Other')}</div>
        </div>
        <span class="bank-event-action ${isDeposit?'deposit':'withdrawal'}">${action}</span>
        <strong class="bank-event-amount ${isDeposit?'deposit':'withdrawal'}">${sign}${quantity}${isGold?' gold':''}</strong>
      </div>`;
    }).join(''):(filtered?'<div class="empty-state">No bank entries match these filters.</div>':'<div class="empty-state">No published bank activity is available.</div>');
  }
  function render(){renderSnapshotStatus();renderDirectoryFilters();renderRoster();renderRecent();renderBankActivity();renderPromotions();renderInactivityAlerts();}
  function loadSnapshot(snapshot){
    if(!snapshot||!Array.isArray(snapshot.roster)||!Array.isArray(snapshot.events))throw new Error('Snapshot format is invalid.');
    state.accountJoinDates=Object.fromEntries(Object.entries(snapshot.accountJoinDates||{}).map(([account,date])=>[account.trim().toLocaleLowerCase(),date]));
    state.roster=snapshot.roster.map(m=>({...m,joinDate:asDate(m.joinDate),originalJoinDate:asDate(m.originalJoinDate)||asDate(m.joinDate),lastOnline:asDate(m.lastOnline)}));
    state.events=snapshot.events.map(e=>({...e,date:asDate(e.date)})).filter(e=>e.date).sort((a,b)=>b.date-a.date);
    state.bankEvents=(Array.isArray(snapshot.bankEvents)?snapshot.bankEvents:[]).map(e=>({...e,date:asDate(e.date)})).filter(e=>e.date).sort((a,b)=>b.date-a.date);
    state.accountCount=Number(snapshot.accountCount)||0;state.generatedAt=asDate(snapshot.generatedAt);render();
  }
  async function autoLoad(){
    try{const response=await fetch('data/snapshot.json',{cache:'no-store'});if(!response.ok)throw new Error('Snapshot not found');loadSnapshot(await response.json());}
    catch(_){$('data-status').textContent='No published snapshot found';}
  }
  $('search').addEventListener('input',()=>{state.accountFilter='';renderRoster();});
  $('activity-search').addEventListener('input',renderRecent);
  $('activity-type-filter').addEventListener('change',renderRecent);
  $('activity-period-filter').addEventListener('change',renderRecent);
  $('bank-search').addEventListener('input',renderBankActivity);
  $('bank-type-filter').addEventListener('change',renderBankActivity);
  $('bank-period-filter').addEventListener('change',renderBankActivity);
  $('promotion-search').addEventListener('input',renderPromotions);
  $('promotion-rank-filter').addEventListener('change',renderPromotions);
  $('roster').addEventListener('click',event=>{
    const link=event.target.closest('.directory-account-link');
    if(!link)return;
    event.preventDefault();
    showAccountDetails(link.dataset.accountQuery||'');
  });
  const accountDialog=$('account-dialog');
  $('close-account-dialog').addEventListener('click',()=>accountDialog.close());
    $('promotion-list').addEventListener('click',event=>{
    const link=event.target.closest('.promotion-account-link');
    if(!link)return;
    event.preventDefault();
    showAccountDetails(link.dataset.accountQuery||'');
  });
  const promotionRulesDialog=$('promotion-rules-dialog');
  $('close-promotion-rules').addEventListener('click',()=>promotionRulesDialog.close());
  const inactivityRulesDialog=$('inactivity-rules-dialog');
  $('close-inactivity-rules').addEventListener('click',()=>inactivityRulesDialog.close());
  // Dialogs dismiss on backdrop click natively via closedby="any". Safari does not
  // support closedby yet, so only there install a fallback that closes when a press
  // starts and ends outside the dialog box (a drag out of the dialog must not close it).
  if(!('closedBy' in HTMLDialogElement.prototype)){
    const pressedOutside=(event,dialog)=>{
      const rect=dialog.getBoundingClientRect();
      return event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom;
    };
    for(const dialog of document.querySelectorAll('dialog[closedby="any"]')){
      let downOutside=false;
      dialog.addEventListener('pointerdown',event=>{downOutside=pressedOutside(event,dialog);});
      dialog.addEventListener('pointerup',event=>{if(downOutside&&pressedOutside(event,dialog))dialog.close();});
    }
  }
  $('inactivity-list').addEventListener('click',event=>{
    const link=event.target.closest('.inactivity-account-link');
    if(!link)return;
    event.preventDefault();
    showAccountDetails(link.dataset.accountQuery||'');
  });
  $('recent-events').addEventListener('click',event=>{
    const link=event.target.closest('.activity-member-link');
    if(!link)return;
    event.preventDefault();
    showAccountDetails(link.dataset.accountQuery||'',link.dataset.memberQuery||'');
  });
  $('achievements')?.addEventListener('click',event=>{
    const link=event.target.closest('.activity-member-link');
    if(!link)return;
    event.preventDefault();
    showAccountDetails(link.dataset.accountQuery||'',link.dataset.memberQuery||'');
  });
  $('bank-events').addEventListener('click',event=>{
    const link=event.target.closest('.bank-account-link');
    if(!link)return;
    event.preventDefault();
    showAccountDetails(link.dataset.accountQuery||'');
  });
  document.querySelectorAll('.sort-button').forEach(b=>b.addEventListener('click',()=>{if(state.sortBy===b.dataset.sort)state.sortDirection*=-1;else{state.sortBy=b.dataset.sort;state.sortDirection=1;}renderRoster();}));
  $('mobile-sort').addEventListener('change',event=>{state.sortBy=event.target.value;state.sortDirection=1;renderRoster();});
  $('mobile-sort-direction').addEventListener('click',()=>{state.sortDirection*=-1;renderRoster();});
  $('rank-facets').addEventListener('change',event=>{state.rankFilter=event.target.value;renderRoster();});
  $('class-facets').addEventListener('change',event=>{state.classFilter=event.target.value;renderRoster();});
  $('clear-filters').addEventListener('click',()=>{$('search').value='';state.rankFilter='';state.classFilter='';state.accountFilter='';renderDirectoryFilters();renderRoster();});
  autoLoad();
})();
