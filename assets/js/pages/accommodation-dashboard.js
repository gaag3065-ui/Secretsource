// หน้าสรุปภาพรวมห้องพัก (บนสุด) + จัดตาราง/รายงานเดิมเข้าแท็บ — ดูภาพรวมในจอเดียว กดแท็บหรือกล่องเพื่อดูรายละเอียด
// ระดับ 1: แถบตัวเลข · ระดับ 2: กล่องสรุป 3 กล่อง · ระดับ 3: แท็บรายละเอียด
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
    const state = { ro: window.__roData || null, rx: window.__rxStats || null, tab: 'overview', error: '' };

    // ---------------------------------------------------------------- โครงหน้า: หัวเรื่อง → สรุป → แท็บ
    const slim = head; slim.classList.add('dx-slim');
    const dash = document.createElement('section');
    dash.id = 'dash'; dash.className = 'dx'; dash.setAttribute('aria-label', 'สรุปภาพรวมห้องพัก');
    slim.after(dash);
    const wrap = document.createElement('section');
    wrap.className = 'dx-tabs-wrap';
    wrap.innerHTML = '<div class="dx-tabs" role="tablist"></div><div class="dx-panes"></div>';
    dash.after(wrap);
    // เมนูหลัก 4 หน้า (แยกตามงาน): ภาพรวม · ค่าใช้จ่าย · บ้านพัก · จัดหาบ้านพักใหม่ — ทุกหน้าเป็นกล่องพับได้ (AccBox)
    // ส่วนเดิมทุกส่วนยังอยู่ (ย้ายเข้ากล่องที่เหมาะสม) ไม่เปลี่ยนวิธีเก็บข้อมูล
    const AB = window.AccBox;
    const housesBoxes = () => [
        // ภาพรวมห้องพักทั้งหมด + สัญญาเช่า (รายปี) อยู่กล่องเดียวกัน
        AB.wrap('houses-all', 'ภาพรวมห้องพักทั้งหมด', [$('roomOverview'), AB.wrap('houses-lease', 'สัญญาเช่า (รายปี) — แจ้งยกเลิกล่วงหน้า 3 เดือน', [$('roomLease')], { nested: true })]),
        AB.wrap('houses-people', 'พนักงานและผู้พัก', [$('asStats'), head.querySelector('.as-filters'), head.querySelector('.as-toolbar'), $('asResults'), $('roomChecks')], { open: false }),
        buildingFold()
    ];
    const TABS = [
        { key: 'overview', label: '📊 ภาพรวม', nodes: () => [dash] },
        { key: 'exp', label: '💳 ค่าใช้จ่าย', nodes: () => [$('roomExpenses')] },
        { key: 'houses', label: '🏠 บ้านพัก', nodes: housesBoxes },
        { key: 'sourcing', label: '🧭 จัดหาบ้านพักใหม่', nodes: () => [AB.wrap('sourcing-flow', 'จัดหาบ้านพักใหม่ — ติดตามขั้นตอน', [$('accommodationFlow')])] }
    ];
    // ชื่อแท็บรุ่นก่อนที่เคยบันทึกไว้ในเครื่อง → ไปยังหน้าใหม่ที่ตรงกัน (พนักงานและผู้พักเป็นกล่องในหน้าบ้านพัก)
    const LEGACY_KEY = { units: 'houses', ledger: 'sourcing', checks: 'houses', people: 'houses' };
    // การ์ดสรุปรายตึก (ส่วนเดิม) → พับเก็บไว้ในหน้า "บ้านพัก" กดเพื่อเปิด
    function buildingFold() {
        const shell = document.querySelector('.accommodation-shell');
        if (!shell) return null;
        const fold = AB.wrap('houses-buildings', 'สรุปรายตึก', [shell], { sub: 'การ์ดจำนวนชั้น / ห้อง / พนักงานของแต่ละตึก', open: false });
        fold.classList.add('dx-fold');
        return fold;
    }
    const tabBar = wrap.querySelector('.dx-tabs'), panes = wrap.querySelector('.dx-panes');
    tabBar.setAttribute('aria-label', 'เมนูงานที่พักพนักงาน');
    for (const t of TABS) {
        const pane = document.createElement('div');
        pane.className = 'dx-pane'; pane.dataset.pane = t.key; pane.hidden = true; pane.setAttribute('role', 'tabpanel');
        pane.id = `dxPane-${t.key}`; pane.setAttribute('aria-labelledby', `dxTab-${t.key}`);
        t.nodes().filter(Boolean).forEach(n => pane.appendChild(n));
        panes.appendChild(pane);
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'dx-tab'; btn.dataset.tab = t.key; btn.setAttribute('role', 'tab');
        btn.id = `dxTab-${t.key}`; btn.setAttribute('aria-controls', pane.id);
        btn.innerHTML = `<span>${esc(t.label)}</span><i class="dx-badge" hidden></i>`;
        tabBar.appendChild(btn);
    }
    // scroll: true = เริ่มที่ต้นหน้าใหม่ · focus: true = ย้ายโฟกัสมาที่เมนู (ใช้ตอนกดจากแป้นพิมพ์/ลิงก์ในหน้า)
    function show(key, scroll, focus) {
        key = LEGACY_KEY[key] || key;
        if (!TABS.some(t => t.key === key)) key = 'overview';
        state.tab = key;
        tabBar.querySelectorAll('.dx-tab').forEach(b => { const on = b.dataset.tab === key; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
        panes.querySelectorAll('.dx-pane').forEach(p => { p.hidden = p.dataset.pane !== key; });
        try { localStorage.setItem('dxTab', key); } catch { /* ignore */ }
        const on = tabBar.querySelector('.dx-tab.is-on');
        if (focus) on.focus({ preventScroll: true });
        on.scrollIntoView({ block: 'nearest', inline: 'center' });   // เมนูบนมือถือเลื่อนได้ → ให้หน้าที่เปิดอยู่เห็นเสมอ
        if (scroll) wrap.scrollIntoView({ block: 'start' });
    }
    // สลับหน้าตอนเลื่อนลงลึกแล้ว → เริ่มที่ต้นหน้าใหม่ (ไม่ค้างกลางหน้าหรือเห็นช่องว่าง)
    const scrolledPast = () => wrap.getBoundingClientRect().top < -1;
    tabBar.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab, scrolledPast()); });
    // แป้นพิมพ์: ลูกศรซ้าย/ขวา วนเมนู · Home/End ไปหน้าแรก/สุดท้าย (เปิดหน้านั้นทันที)
    tabBar.addEventListener('keydown', e => {
        const keys = TABS.map(t => t.key), at = keys.indexOf(state.tab);
        const to = e.key === 'ArrowRight' ? (at + 1) % keys.length : e.key === 'ArrowLeft' ? (at - 1 + keys.length) % keys.length : e.key === 'Home' ? 0 : e.key === 'End' ? keys.length - 1 : -1;
        if (to < 0) return;
        e.preventDefault();
        show(keys[to], false, true);
    });
    // เปิดหน้าตามลิงก์ ?page=… ก่อน ไม่มีค่อยใช้หน้าที่ใช้ล่าสุด (ไม่แก้ที่อยู่หน้า เพื่อไม่ชนกับเส้นทางของพอร์ทัล)
    let saved = 'overview';
    try { saved = new URLSearchParams(location.search).get('page') || localStorage.getItem('dxTab') || 'overview'; } catch { /* ignore */ }
    show(saved, false);
    // ฟอนต์/ภาพโหลดเสร็จแล้วความกว้างปุ่มเปลี่ยน → จัดให้หน้าที่เปิดอยู่อยู่ในช่วงที่เห็นของเมนูที่เลื่อนได้ (มือถือ) อีกครั้ง
    // (ป้ายตัวเลขบนเมนูที่โผล่ตอนข้อมูลมาถึงก็ทำให้ปุ่มกว้างขึ้นเช่นกัน — เลื่อนเฉพาะตอนหน้าที่เปิดอยู่หลุดจากช่วงที่เห็น ไม่แย่งการเลื่อนของผู้ใช้)
    function keepTabVisible() {
        const on = tabBar.querySelector('.dx-tab.is-on'); if (!on) return;
        const a = on.getBoundingClientRect(), b = tabBar.getBoundingClientRect();
        if (a.left < b.left - 1 || a.right > b.right + 1) on.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
    window.addEventListener('load', keepTabVisible, { once: true });
    document.fonts?.ready.then(keepTabVisible).catch(() => {});

    // ---------------------------------------------------------------- สรุปบนสุด
    function badge(key, n) { const el = tabBar.querySelector(`[data-tab="${key}"] .dx-badge`); if (!el) return; el.hidden = !n; el.textContent = n || ''; }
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
        badge('exp', expenseAlerts);
        badge('houses', reviews + peopleIssues);
        badge('sourcing', rooms.length - contracted.length);
        AB.setBadges('houses-all', reviews ? AB.badge(`รอตรวจ ${reviews}`, 'warn') : '');
        AB.setBadges('houses-people', peopleIssues ? AB.badge(`ต้องตรวจ ${peopleIssues}`, 'bad') : AB.badge('✓ เรียบร้อย', 'ok'));
        AB.setBadges('sourcing-flow', rooms.length - contracted.length ? AB.badge(`${rooms.length - contracted.length} ยูนิต`, 'warn') : '');
        keepTabVisible();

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
            ['ยูนิตที่ยังอยู่ระหว่างจัดหา/ทำสัญญา', rooms.length - contracted.length, 'sourcing', 'sourcing-flow'],
            ['ข้อมูลไม่ตรงกับส่วนกลาง/อินเทอร์เน็ต', checkIssues, 'houses', 'houses-people'],
            ['พนักงานที่ยังไม่ระบุที่พัก', c.employeesWithoutRoom || 0, 'houses', 'houses-people']
        ].filter(Boolean);
        const open = todos.filter(t => t[1] > 0);
        const todoGrid = `<div class="dx-todo-grid">${todos.map(([label, n, page, boxId]) => `<button type="button" class="dx-todo-item ${n > 0 ? 'is-open' : 'is-clear'}" data-go="${page}"${boxId ? ` data-box="${boxId}"` : ''}><b>${num(n)}</b><span>${esc(label)}</span></button>`).join('')}</div>`;
        // หน้าภาพรวมเป็นกล่องพับได้: ตัวเลขสำคัญ · งานที่ต้องติดตาม · สถานะยูนิต/สัญญา/ค่าใช้จ่าย
        dash.innerHTML = AB.html({ id: 'ov-kpi', title: 'ตัวเลขสำคัญ', body: `<div class="dx-kpis">${kpis}</div>` })
            + AB.html({ id: 'ov-todo', title: 'งานที่ต้องติดตาม', sub: open.length ? 'กดรายการเพื่อไปที่หน้าและกล่องที่เกี่ยวข้อง' : '', badges: open.length ? AB.badge(`${num(open.length)} เรื่อง`, 'bad') : AB.badge('✓ ไม่มีงานค้าง', 'ok'), body: todoGrid })
            + AB.html({ id: 'ov-status', title: 'สถานะยูนิต · สัญญา · ค่าใช้จ่ายเดือนนี้', body: `<div class="dx-panels"><article class="dx-panel">${p1}</article><article class="dx-panel">${p3}</article><article class="dx-panel" data-go="exp" data-box="rx-util" title="ดูรายละเอียดค่าใช้จ่าย">${p4}</article></div>` });
    }
    dash.addEventListener('click', e => {
        const st = e.target.closest('[data-status]');
        if (st) { show('houses', true); AB.open('houses-all', false); setTimeout(() => document.querySelector(`#roomOverview [data-ro-filter="st:${CSS.escape(st.dataset.status)}"]`)?.click(), 50); return; }
        const retry = e.target.closest('[data-retry]');
        if (retry) { state.error = ''; render(); document.querySelector('#roomOverview [data-ro-refresh]')?.click(); return; }   // ใช้ปุ่มรีเฟรชของทะเบียนห้อง = เส้นทางโหลดเดียวกัน
        const go = e.target.closest('[data-go]');
        if (go) { show(go.dataset.go, true, true); if (go.dataset.box) setTimeout(() => AB.open(go.dataset.box), 30); }   // เปิดกล่องปลายทางให้ด้วย (ถ้าพับไว้)
    });
    window.addEventListener('ro-data', e => { state.ro = e.detail; state.error = ''; render(); });
    window.addEventListener('ro-error', e => { if (!state.ro) { state.error = e.detail?.message || 'โหลดไม่สำเร็จ'; render(); } });   // มีข้อมูลเดิมอยู่แล้ว = คงภาพเดิมไว้ ไม่ทับด้วยข้อผิดพลาด
    window.addEventListener('ro-expense-alerts', e => { state.rx = e.detail.stats || null; render(); });
    render();
})();
