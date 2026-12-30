// หน้า "ห้องพักพนักงาน" แบบหน้าโถง: เปิดมาเห็นกล่องโล่งๆ 4 กล่อง (ค่าใช้จ่าย · บ้านพัก · จัดหาบ้านพักใหม่ · ภาพรวม)
// กดกล่องไหนจะเจอการ์ดรายการย่อยของกล่องนั้น กดการ์ดแล้วเปิดเป็นหน้าเต็ม · มีปุ่มกลับ (และปุ่มย้อนกลับของเบราว์เซอร์/มือถือใช้ได้)
(() => {
    const layout = document.querySelector('.accommodation-layout');
    const head = document.querySelector('.as-head');
    if (!layout || !head) return;
    const $ = id => document.getElementById(id);
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const num = v => Number(v || 0).toLocaleString('th-TH');
    const compact = v => v >= 1e6 ? (v / 1e6).toLocaleString('th-TH', { maximumFractionDigits: 2 }) + ' ล้าน' : num(v);
    const PER_BED = 2;   // 1 ห้องนอน = 2 คน
    const STATUS_LIST = ['ทำสัญญาแล้ว', 'รอทำสัญญา', 'วางจองแล้ว', 'ตั้งเบิกแล้ว รอรับเงินวางจอง', 'ไม่มีการวางจอง', 'ได้รับเงินแล้ว รอวางจอง', 'จัดทำรายการ รอตั้งเบิกค่ามัดจำ', 'รอเข้าตรวจสอบก่อนวางมัดจำ', 'รอเข้าตรวจสอบก่อนเซ็นสัญญา'];
    const bedsOf = r => Number((/(\d+)\s*ห้องนอน/.exec(r.type || '') || [])[1] || 0);
    const bathsOf = r => Number((/(\d+)\s*ห้องน้ำ/.exec(r.type || '') || [])[1] || 0);
    const parseDmy = text => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(text || '').trim()); if (!m) return null; const y = +m[3] > 2400 ? +m[3] - 543 : +m[3]; return new Date(Date.UTC(y, +m[2] - 1, +m[1])); };
    const state = { ro: window.__roData || null, rx: window.__rxStats || null, tab: 'hub', sub: '', error: window.__roData ? '' : window.__roError || '' };

    // ---------------------------------------------------------------- โครงหน้า: หัวเรื่อง → หน้าโถง (4 กล่อง) หรือหน้าของกล่องที่เลือก
    const slim = head; slim.classList.add('dx-slim');
    const dash = document.createElement('section');
    dash.id = 'dash'; dash.className = 'dx'; dash.setAttribute('aria-label', 'สรุปภาพรวมห้องพัก');
    slim.after(dash);
    const wrap = document.createElement('section');
    wrap.className = 'dx-tabs-wrap';
    wrap.innerHTML = '<div class="dx-hub" id="dxHub" aria-label="เลือกงาน"></div><div class="dx-pagebar" id="dxBar" hidden><button type="button" class="dx-back" data-back>← กลับหน้าโถง</button><h2 class="dx-bar-title" id="dxBarTitle" tabindex="-1"></h2><span class="dx-bar-extra" id="dxBarExtra"></span></div><div class="dx-panes"></div>';
    dash.after(wrap);
    const AB = window.AccBox;
    const stages = window.AccFlowStages;   // ช่วงงานของการจัดหาบ้านพัก (accommodation-flow.js)
    // การ์ดรายการย่อยของแต่ละกล่อง: [id, ไอคอน, ชื่อ, คำอธิบาย] · ค่าใช้จ่ายสร้างการ์ดเองใน accommodation-expenses.js
    const SUBS = {
        houses: [
            ['houses-all', '🏘️', 'ภาพรวมห้องพักทั้งหมด', 'ทะเบียนห้องและผู้พักของทุกยูนิต'],
            ['houses-lease', '📄', 'สัญญาเช่า (รายปี)', 'วันหมดสัญญา · แจ้งยกเลิกล่วงหน้า 3 เดือน'],
            ['houses-people', '👥', 'พนักงานและผู้พัก', 'ค้นหาพนักงาน · ตรวจกับส่วนกลางและอินเทอร์เน็ต'],
            ['houses-buildings', '🏢', 'สรุปรายตึก', 'ห้องว่าง · ค่าเช่า · บิล · ผู้พักของแต่ละตึก']
        ],
        sourcing: stages.list.map(s => [s.id, s.icon, s.label, s.desc]),
        overview: [
            ['ov-kpi', '🔢', 'ตัวเลขสำคัญ', 'ยูนิต · ห้อง · ค่าเช่า · ผู้พัก'],
            ['ov-todo', '📝', 'งานที่ต้องติดตาม', 'รายการค้าง กดเพื่อไปจัดการ'],
            ['ov-status', '📈', 'สถานะและค่าใช้จ่าย', 'สถานะยูนิต · สัญญาใกล้หมด · ค่าใช้จ่ายเดือนนี้']
        ]
    };
    const menuOf = key => {
        const box = document.createElement('section');
        box.className = 'rx dx-menubox';
        box.innerHTML = `<div class="dx-menu" data-count="${SUBS[key].length}" aria-label="เลือกรายการ">${SUBS[key].map(([id, icon, label, desc]) => `<button type="button" class="rx-tile" data-sub-open="${id}"><span class="rx-tile-ico" aria-hidden="true">${icon}</span><b>${esc(label)}</b><small>${esc(desc)}</small><span class="rx-tile-badges"></span></button>`).join('')}</div>`;
        return box;
    };
    const subPage = (id, label, nodes, sheet = false) => {
        const page = document.createElement('section');
        page.className = `dx-subpage${sheet ? ' dx-sheet' : ''}`;
        page.dataset.box = id; page.setAttribute('aria-label', label);
        page.append(...nodes.filter(Boolean));
        return page;
    };
    const housesNodes = () => [
        menuOf('houses'),
        subPage('houses-all', 'ภาพรวมห้องพักทั้งหมด', [$('roomOverview')]),
        subPage('houses-lease', 'สัญญาเช่า (รายปี)', [$('roomLease')]),
        subPage('houses-people', 'พนักงานและผู้พัก', [$('asStats'), head.querySelector('.as-filters'), head.querySelector('.as-toolbar'), $('asResults'), $('roomChecks')], true),
        subPage('houses-buildings', 'สรุปรายตึก', [$('buildingSummary'), document.querySelector('.accommodation-shell')], true)
    ];
    // ลำดับ = ลำดับกล่องบนหน้าโถง
    const TABS = [
        { key: 'exp', icon: '💳', label: 'ค่าใช้จ่าย', desc: 'น้ำ ไฟ แก๊ส ค่าอื่นๆ · ค่าเช่าล่วงหน้า · รอบล้างแอร์', nodes: () => [$('roomExpenses')] },
        { key: 'houses', icon: '🏠', label: 'บ้านพัก', desc: 'ภาพรวมห้องพัก · สัญญาเช่ารายปี · พนักงานและผู้พัก', nodes: housesNodes },
        { key: 'sourcing', icon: '🧭', label: 'จัดหาบ้านพักใหม่', desc: 'ติดตามขั้นตอนที่พักใหม่', nodes: () => [menuOf('sourcing'), subPage('sf', 'ติดตามขั้นตอน', [$('accommodationFlow'), $('newRentals')])] },
        { key: 'overview', icon: '📊', label: 'ภาพรวม', desc: 'ตัวเลขสำคัญ · งานที่ต้องติดตาม', nodes: () => [menuOf('overview'), dash] }
    ];
    // ชื่อหน้ารุ่นก่อน (ใช้กับลิงก์ ?page=) → ไปยังกล่องใหม่ที่ตรงกัน (พนักงานและผู้พักเป็นกล่องในหน้าบ้านพัก)
    const LEGACY_KEY = { units: 'houses', ledger: 'sourcing', checks: 'houses', people: 'houses' };
    const hub = $('dxHub'), bar = $('dxBar'), barTitle = $('dxBarTitle'), panes = wrap.querySelector('.dx-panes');
    hub.innerHTML = TABS.map(t => `<button type="button" class="dx-hub-card" data-hub="${t.key}"><span class="dx-hub-ico" aria-hidden="true">${t.icon}</span><b>${esc(t.label)}</b><small>${esc(t.desc)}</small><span class="dx-hub-badges"></span></button>`).join('');
    for (const t of TABS) {
        const pane = document.createElement('div');
        pane.className = 'dx-pane'; pane.dataset.pane = t.key; pane.hidden = true; pane.id = `dxPane-${t.key}`;
        pane.setAttribute('role', 'region'); pane.setAttribute('aria-label', t.label);
        t.nodes().filter(Boolean).forEach(n => pane.appendChild(n));
        panes.appendChild(pane);
    }
    // key: 'hub' = หน้าโถง · มิฉะนั้นคือหน้าของกล่องนั้น · scroll: เริ่มที่ต้นหน้า · focus: ย้ายโฟกัส (ตอนกดด้วยแป้นพิมพ์/ลิงก์ในหน้า/กลับ)
    const VIEW_KEY = 'accView';   // หน้าล่าสุด — ใช้เฉพาะตอนผู้ใช้กดรีเฟรช
    // รีเฟรชหน้านี้เอง หรือพอร์ทัลบอกว่ากำลังคืนหน้าหลังรีเฟรช (__accRestore ใช้ได้ครั้งเดียว) · เข้าจากเมนูตามปกติ = ไม่ใช่
    const reloaded = () => {
        try {
            if (window.parent === window) return performance.getEntriesByType('navigation')[0]?.type === 'reload';
            const restore = window.parent.__accRestore === true;
            window.parent.__accRestore = false;
            return restore;
        } catch { return false; }
    };
    // sub: หน้าของรายการย่อย (การ์ดที่กด) · ไม่มี = หน้าการ์ดของกล่องนั้น
    const subTitle = (key, sub) => {
        if (!sub) return '';
        if (key === 'exp') return window.AccExpensePages?.[sub] || '';
        return SUBS[key]?.find(s => s[0] === sub)?.[2] || '';
    };
    const labelOf = key => TABS.find(t => t.key === key).label;
    function show(key, scroll, focus, sub) {
        key = LEGACY_KEY[key] || key;
        if (key !== 'hub' && !TABS.some(t => t.key === key)) key = 'hub';
        const from = state.tab, fromSub = state.sub;
        state.tab = key;
        const title = subTitle(key, sub);
        state.sub = title ? sub : '';
        try { sessionStorage.setItem(VIEW_KEY, JSON.stringify({ dx: key, sub: state.sub })); } catch { /* จำไม่ได้ก็แค่กลับหน้าโถงตอนรีเฟรช */ }
        if (state.sub) layout.dataset.sub = state.sub; else delete layout.dataset.sub;
        bar.querySelector('[data-back]').textContent = state.sub ? `← กลับ${labelOf(key)}` : '← กลับหน้าโถง';
        if (key === 'sourcing' && state.sub) window.dispatchEvent(new CustomEvent('fl-stage', { detail: state.sub }));
        layout.dataset.view = key === 'hub' ? 'hub' : 'page';   // หน้าโถงซ่อนแถบปุ่มเครื่องมือด้านบนให้โล่ง (CSS)
        hub.hidden = key !== 'hub';
        bar.hidden = key === 'hub';
        panes.querySelectorAll('.dx-pane').forEach(p => { p.hidden = p.dataset.pane !== key; });
        if (key !== 'hub') barTitle.textContent = title || labelOf(key);
        if (scroll) wrap.scrollIntoView({ block: 'start' });
        const tile = !state.sub && fromSub && from === key ? panes.querySelector(`[data-sub-open="${fromSub}"]`) : null;   // กลับจากหน้าย่อย → โฟกัสการ์ดเดิม
        if (focus) (key === 'hub' ? hub.querySelector(`[data-hub="${from}"]`) || hub.querySelector('[data-hub]') : tile || barTitle)?.focus({ preventScroll: !scroll });
    }
    // ประวัติเบราว์เซอร์ (ไม่เปลี่ยนที่อยู่หน้า จึงไม่ชนกับเส้นทางของพอร์ทัล): เข้ากล่อง = เพิ่ม 1 รายการ · ปุ่มย้อนกลับของเบราว์เซอร์/มือถือ = กลับหน้าโถง
    const stateOf = () => { try { return history.state && history.state.dx; } catch { return null; } };
    let pending = null;   // ปลายทางที่รอไปต่อ หลังถอยออกจากหน้าย่อยเดิม
    function enter(key, focus = true, sub = '') {
        // ข้ามจากหน้าย่อยไปที่อื่น: ถอยกลับไปหน้าการ์ดก่อน แล้วค่อยแทนที่ — ปุ่มกลับจะได้ตรงกับข้อความบนปุ่มเสมอ
        try {
            if (history.state?.sub) { const waiting = pending; pending = [key, focus, sub]; if (!waiting) history.back(); return; }
        } catch { pending = null; }
        try {
            stateOf() && stateOf() !== 'hub' ? history.replaceState({ dx: key }, '') : history.pushState({ dx: key }, '');
            if (sub) history.pushState({ dx: key, sub }, '');   // ย้อนกลับจากหน้าย่อยจะเจอหน้าการ์ดก่อน แล้วค่อยถึงหน้าโถง
        } catch { /* ไม่มีประวัติก็ใช้ปุ่มในหน้าได้ */ }
        show(key, true, focus, sub);
    }
    function openSub(sub) {
        const key = state.tab;
        try { history.pushState({ dx: key, sub }, ''); } catch { /* ไม่มีประวัติก็ใช้ปุ่มในหน้าได้ */ }
        show(key, true, true, sub);
    }
    function back() {
        if (stateOf() && stateOf() !== 'hub') { try { history.back(); return; } catch { /* ใช้ทางสำรอง */ } }
        show(state.sub ? state.tab : 'hub', true, true);
    }
    window.addEventListener('popstate', () => {
        if (pending) { const next = pending; pending = null; enter(...next); return; }
        show(stateOf() && stateOf() !== 'hub' ? stateOf() : 'hub', true, true, history.state?.sub);
    });
    panes.addEventListener('click', e => { const tile = e.target.closest('[data-sub-open]'); if (tile) openSub(tile.dataset.subOpen); });
    hub.addEventListener('click', e => { const card = e.target.closest('[data-hub]'); if (card) enter(card.dataset.hub); });
    bar.addEventListener('click', e => { if (e.target.closest('[data-back]')) back(); });
    // หน้าแรกที่แสดง: รีเฟรช = อยู่หน้าเดิม · มิฉะนั้นตามลิงก์ ?page=… · ไม่มี = หน้าโถง (ใส่หน้าโถงไว้ในประวัติก่อน ให้ปุ่มย้อนกลับกลับมาที่โถง)
    const kept = history.state;
    if (kept?.dx) show(kept.dx, false, false, kept.sub);   // ประวัติของรายการนี้ยังอยู่ (รีเฟรช) — ไม่แตะประวัติ
    else {
        let first = 'hub', sub = '', saved = null;
        try { saved = reloaded() ? JSON.parse(sessionStorage.getItem(VIEW_KEY)) : null; } catch { /* ignore */ }
        if (saved?.dx) { first = saved.dx; sub = saved.sub || ''; }
        else try { first = new URLSearchParams(location.search).get('page') || 'hub'; } catch { /* ignore */ }
        first = LEGACY_KEY[first] || first;
        try { history.replaceState({ dx: 'hub' }, ''); } catch { /* ignore */ }
        if (TABS.some(t => t.key === first)) enter(first, false, sub); else show('hub', false);
    }

    // ---------------------------------------------------------------- สรุปบนสุด
    // ป้ายสรุปบนการ์ดหน้าโถง: n > 0 = มีเรื่องค้าง (แดง) · 0 = เรียบร้อย (เขียว)
    function badge(key, n, label) { const el = hub.querySelector(`[data-hub="${key}"] .dx-hub-badges`); if (el) el.innerHTML = n ? AB.badge(`${label} ${num(n)}`, 'bad') : AB.badge('✓ เรียบร้อย', 'ok'); }
    function render() {
        const d = state.ro;
        if (!d && state.error) { dash.innerHTML = `<article class="dx-panel dx-fail" role="alert"><h3>โหลดภาพรวมไม่สำเร็จ</h3><p>${esc(state.error)}</p><button type="button" class="dx-retry" data-retry>ลองใหม่</button></article>`; return; }
        if (!d) { dash.innerHTML = window.AccSkeleton ? window.AccSkeleton.html(3, 'กำลังโหลดภาพรวม') : '<p class="dx-empty">กำลังโหลดภาพรวม…</p>'; return; }
        const rooms = d.rooms || [];
        const contracted = rooms.filter(r => r.status === STATUS_LIST[0]);
        const beds = rooms.reduce((n, r) => n + bedsOf(r), 0), baths = rooms.reduce((n, r) => n + bathsOf(r), 0);
        const capacity = contracted.reduce((n, r) => n + bedsOf(r) * PER_BED, 0), occupants = contracted.reduce((n, r) => n + (r.employees || 0), 0);
        const buildings = new Set(rooms.map(r => String(r.project || '').toLowerCase().replace(/\s+/g, ' ').trim()).filter(Boolean));
        const rent = rooms.reduce((n, r) => n + (r.rent || 0), 0), rentC = contracted.reduce((n, r) => n + (r.rent || 0), 0);
        const pct = capacity ? Math.round(occupants / capacity * 100) : 0;
        const c = d.counts || {};
        const reviews = rooms.filter(r => (r.review || []).length).length;
        const kpi = (label, value, sub, tone = '') => `<div class="dx-kpi ${tone}"><small>${esc(label)}</small><strong>${value}</strong><span>${sub}</span></div>`;
        const kpis = [
            kpi('ยูนิตทั้งหมด', num(rooms.length), `ทำสัญญาแล้ว <b>${num(contracted.length)}</b> · ระหว่างดำเนินการ <b>${num(rooms.length - contracted.length)}</b>`),
            kpi('ห้องนอน / ห้องน้ำ', num(beds), `ห้องน้ำรวม <b>${num(baths)}</b> · รองรับ ${num(beds * PER_BED)} คน`),
            kpi('ตึก', num(buildings.size), `ค่าเช่าเฉลี่ย <b>${rooms.length ? num(Math.round(rent / rooms.length)) : 0}</b>/ยูนิต`),
            kpi('ค่าเช่า / เดือน', compact(rent), `ทำสัญญาแล้ว <b>${compact(rentC)}</b>`),
            kpi('ผู้พัก / ความจุ (ยูนิตทำสัญญาแล้ว)', `${num(occupants)}<em> / ${num(capacity)}</em>`, `อัตราเข้าพัก <b>${pct}%</b> · ที่ว่าง <b>${num(Math.max(0, capacity - occupants))}</b>`, pct >= 90 ? 'is-hot' : ''),
            kpi('พนักงาน on work', num(c.employeesOnWork), `ยังไม่ระบุที่พัก <b>${num(c.employeesWithoutRoom)}</b> · จับคู่ห้องได้ <b>${num(c.employeesMatched)}</b>`, c.employeesWithoutRoom ? 'is-warn' : '')
        ].join('');

        const s = state.rx;
        const ck = d.checks || {};
        const checkIssues = ['center', 'internet'].reduce((n, k) =>
            n + (ck[k]?.issues || []).filter(i => i.severity === 'bad' || i.severity === 'warn').length, 0);
        const expenseAlerts = s ? (s.unpaid + s.rentOver + s.airOver + s.noticeDue) : 0;
        const peopleIssues = checkIssues + (c.employeesWithoutRoom || 0);
        if (s) badge('exp', expenseAlerts, 'ต้องดำเนินการ');
        badge('houses', reviews + peopleIssues, 'ต้องตรวจ');
        const newRent = window.AccNewRent?.pending() || 0;   // ห้องเช่าใหม่ที่ยังไม่จ่ายมัดจำจอง
        const inProgress = rooms.length - contracted.length + newRent;
        const hubSourcing = hub.querySelector('[data-hub="sourcing"] .dx-hub-badges'); if (hubSourcing) hubSourcing.innerHTML = inProgress ? AB.badge(`${num(inProgress)} ยูนิตระหว่างจัดหา`, 'warn') : AB.badge('✓ เรียบร้อย', 'ok');
        AB.setBadges('houses-all', reviews ? AB.badge(`รอตรวจ ${reviews}`, 'warn') : '');
        AB.setBadges('houses-people', peopleIssues ? AB.badge(`ต้องตรวจ ${peopleIssues}`, 'bad') : AB.badge('✓ เรียบร้อย', 'ok'));
        for (const stage of stages.list) {
            const n = rooms.filter(r => r.status !== STATUS_LIST[0] && stages.of(r.status) === stage.id).length + (stage.id === 'sf-check' ? newRent : 0);
            AB.setBadges(stage.id, n ? AB.badge(`${num(n)} ยูนิต`, 'warn') : AB.badge('✓ ไม่มียูนิตค้าง', 'ok'));
        }

        // กล่องย่อย 1: สถานะยูนิต 9 ขั้น
        const byStatus = STATUS_LIST.map(st => [st, rooms.filter(r => r.status === st).length]);
        const maxSt = Math.max(1, ...byStatus.map(x => x[1]));
        const p1 = `<h3>สถานะยูนิต <small>กดเพื่อกรอง</small></h3><div class="dx-bars">${byStatus.map(([st, n]) => `<button type="button" class="dx-bar" data-status="${esc(st)}"><span>${esc(st)}</span><i style="--w:${Math.round(n / maxSt * 100)}%"></i><b>${num(n)}</b></button>`).join('')}</div>`;
        // กล่องย่อย 3: สัญญาใกล้หมด
        const now = new Date(); const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
        const upcoming = contracted.map(r => ({ r, end: parseDmy(r.end) })).filter(x => x.end && x.end >= today).sort((a, b) => a.end - b.end);
        const expiring = upcoming.slice(0, 5);
        const expiringSoon = upcoming.filter(x => Math.round((x.end - today) / 86400000) <= 90).length;
        const p3 = `<h3>สัญญาใกล้หมด <small>5 รายการถัดไป</small></h3><ul class="dx-list">${expiring.map(({ r, end }) => { const days = Math.round((end - today) / 86400000); return `<li><span><b>${esc(r.project)}</b> <em>${esc(r.unit)}</em></span><span class="dx-days ${days <= 90 ? 'is-bad' : days <= 150 ? 'is-warn' : ''}">${num(days)} วัน</span></li>`; }).join('') || '<li class="dx-empty">ไม่มีสัญญาที่ใกล้หมด</li>'}</ul>`;
        // กล่องย่อย 4: ค่าใช้จ่ายเดือนนี้
        const paidPct = s && s.total ? Math.round(s.paid / s.total * 100) : 0;
        const p4 = `<h3>ค่าใช้จ่ายเดือนนี้ <small>${s ? esc(s.monthLabel) : ''}</small></h3>${s ? `<div class="dx-meter"><i style="--w:${paidPct}%"></i></div><p class="dx-meter-t"><b>${num(s.paid)}</b> / ${num(s.total)} รายการ จ่ายแล้ว (${paidPct}%)</p>
            <div class="dx-mini">${s.cats.map(([label, paid, total]) => `<span class="${paid === total ? 'is-ok' : 'is-bad'}">${esc(label)} <b>${paid}/${total}</b></span>`).join('')}</div>` : '<p class="dx-empty">กำลังโหลด…</p>'}`;
        // งานที่ต้องติดตาม: รวมจากข้อมูลจริงที่โหลดแล้ว · กดไปหน้าที่เกี่ยวข้อง (ข้อมูลที่ยังโหลดไม่เสร็จไม่แสดงเป็น 0)
        const todos = [
            s && ['ค่าใช้จ่ายเดือนนี้ที่ยังไม่จ่าย', s.unpaid, 'exp', 'rx-util'],
            s && ['ค่าเช่าล่วงหน้าเลยกำหนด', s.rentOver, 'exp', 'rx-rent'],
            s && ['รอบล้างแอร์เลยกำหนด', s.airOver, 'exp', 'rx-air'],
            s && ['ใกล้ถึงกำหนดแจ้งยกเลิกเช่า', s.noticeDue, 'houses', 'houses-lease'],
            ['สัญญาจะหมดภายใน 90 วัน', expiringSoon, 'houses', 'houses-lease'],
            ['ยูนิตที่รอตรวจสอบข้อมูล', reviews, 'houses', 'houses-all'],
            ['ยูนิตที่ยังอยู่ระหว่างจัดหา/ทำสัญญา', rooms.length - contracted.length, 'sourcing', ''],
            ['ข้อมูลไม่ตรงกับส่วนกลาง/อินเทอร์เน็ต', checkIssues, 'houses', 'houses-people'],
            ['พนักงานที่ยังไม่ระบุที่พัก', c.employeesWithoutRoom || 0, 'houses', 'houses-people']
        ].filter(Boolean);
        const open = todos.filter(t => t[1] > 0);
        const hubOverview = hub.querySelector('[data-hub="overview"] .dx-hub-badges'); if (hubOverview) hubOverview.innerHTML = open.length ? AB.badge(`งานที่ต้องติดตาม ${num(open.length)}`, 'bad') : AB.badge('✓ ไม่มีงานค้าง', 'ok');
        const todoGrid = `<div class="dx-todo-grid">${todos.map(([label, n, page, boxId]) => `<button type="button" class="dx-todo-item ${n > 0 ? 'is-open' : 'is-clear'}" data-go="${page}"${boxId ? ` data-box="${boxId}"` : ''}><b>${num(n)}</b><span>${esc(label)}</span></button>`).join('')}</div>`;
        // หน้าย่อยของภาพรวม: ตัวเลขสำคัญ · งานที่ต้องติดตาม · สถานะยูนิต/สัญญา/ค่าใช้จ่าย
        AB.setBadges('ov-todo', open.length ? AB.badge(`${num(open.length)} เรื่อง`, 'bad') : AB.badge('✓ ไม่มีงานค้าง', 'ok'));
        const part = (id, label, body) => `<section class="dx-subpage" data-box="${id}" aria-label="${label}">${body}</section>`;
        dash.innerHTML = part('ov-kpi', 'ตัวเลขสำคัญ', `<div class="dx-kpis">${kpis}</div>`)
            + part('ov-todo', 'งานที่ต้องติดตาม', todoGrid)
            + part('ov-status', 'สถานะและค่าใช้จ่าย', `<div class="dx-panels"><article class="dx-panel">${p1}</article><article class="dx-panel">${p3}</article><article class="dx-panel" data-go="exp" data-box="rx-util" title="ดูรายละเอียดค่าใช้จ่าย">${p4}</article></div>`);
    }
    dash.addEventListener('click', e => {
        const st = e.target.closest('[data-status]');
        if (st) { enter('houses', true, 'houses-all'); setTimeout(() => document.querySelector(`#roomOverview [data-ro-filter="st:${CSS.escape(st.dataset.status)}"]`)?.click(), 50); return; }
        const retry = e.target.closest('[data-retry]');
        if (retry) { state.error = ''; render(); document.querySelector('#roomOverview [data-ro-refresh]')?.click(); return; }   // ใช้ปุ่มรีเฟรชของทะเบียนห้อง = เส้นทางโหลดเดียวกัน
        const go = e.target.closest('[data-go]');
        if (!go) return;
        enter(go.dataset.go, true, go.dataset.box || '');   // ไปหน้าของรายการนั้นเลย (ไม่ระบุ = หน้าการ์ดของกล่อง)
    });
    window.addEventListener('ro-data', e => { state.ro = e.detail; state.error = ''; render(); });
    window.addEventListener('nr-data', () => { if (state.ro) render(); });
    window.addEventListener('ro-error', e => { if (!state.ro) { state.error = e.detail?.message || 'โหลดไม่สำเร็จ'; render(); } });   // มีข้อมูลเดิมอยู่แล้ว = คงภาพเดิมไว้ ไม่ทับด้วยข้อผิดพลาด
    window.addEventListener('ro-expense-alerts', e => { state.rx = e.detail.stats || null; render(); });
    render();
})();
