// หน้า "สรุปรายตึก": สรุปตัวใหญ่ด้านบน · กล่องต่อตึก (ประเภทห้อง ค่าเช่า บิลปัจจุบันที่ตั้งเบิกแล้ว ผู้พัก) · ยกเลิกเช่า → ย้ายไปหน้า "บ้านที่ยกเลิกแล้ว" · ดาวน์โหลดรายงาน
(() => {
    const root = document.getElementById('buildingSummary');
    if (!root) return;
    const M = window.AccBuildingsModel;
    const API = `${window.APP_CONFIG.API_BASE_URL}/api`;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const num = v => Number(v || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });
    const today = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const state = { ro: null, rx: null, cancelled: null, errors: {}, canEdit: false, hrLink: false, view: 'main', open: new Set(), loading: false, at: 0, msg: '', msgBad: false, busy: false, changes: 0 };

    async function request(path, options = {}) {
        const response = await window.authFetch(API + path, { cache: 'no-store', ...options, headers: options.body ? { 'Content-Type': 'application/json' } : undefined });
        const data = await response.json().catch(() => ({}));
        if (response.status === 404 && !data.message) throw new Error('เครื่องหลังบ้านยังไม่ได้อัปเดต');
        if (!response.ok || data.success === false) throw new Error(data.message || 'ทำรายการไม่สำเร็จ');
        return data;
    }
    async function load() {
        if (state.loading) return;
        state.loading = true; const changes = state.changes; render();
        const jobs = { ro: '/accommodation-rooms/overview', rx: '/accommodation-rooms/expenses', cancelled: '/accommodation-rooms/cancelled', session: '/session' };
        const keys = Object.keys(jobs), results = await Promise.allSettled(keys.map(k => request(jobs[k])));
        state.errors = {};
        results.forEach((r, i) => {
            const k = keys[i];
            if (r.status === 'rejected') { state.errors[k] = r.reason.message; return; }
            if (k === 'session') {
                const admin = r.value.user?.role === 'ADMIN';
                state.canEdit = !!(r.value.permissions?.EditAccommodation || admin);
                state.hrLink = !!(r.value.permissions?.ManageAccommodation || admin);   // สิทธิ์สรุปรายตึกอย่างเดียวไม่มีทางเข้าหน้า HR
            }
            else if (k !== 'cancelled') state[k] = r.value;
            else if (changes === state.changes) state.cancelled = r.value.units || [];   // ยกเลิก/กู้คืนระหว่างโหลด = ผลโหลดเก่ากว่า ไม่เอามาทับ
        });
        state.loading = false; state.at = Date.now(); render();
    }
    const model = () => state.ro && state.cancelled ? M.build(state.ro, state.errors.rx ? null : state.rx, state.cancelled) : null;

    const billRows = bills => M.BILLS.filter(([type, , always]) => always || bills[type]).map(([type, label]) => {
        const b = bills[type];
        if (state.errors.rx || !state.rx) return `<li data-bill="${type}"><span>${label}</span><em>โหลดบิลไม่สำเร็จ</em></li>`;
        if (!b) return `<li data-bill="${type}"><span>${label}</span><em>ยังไม่มีบิลมา</em></li>`;
        const names = [...new Set(b.names)].join(', ');
        return `<li data-bill="${type}"><span>${label}<small>${esc(M.periodText(b))}${names ? ' · ' + esc(names) : ''}</small></span><b>${num(b.amount)}</b></li>`;
    }).join('');

    const person = e => `<li><b>${esc(e.employeeId || e.centralId || '-')} · ${esc(e.name || e.englishName || '-')}</b><small>${esc([e.nickname, e.company].filter(Boolean).join(' · '))}</small></li>`;
    const pendingPerson = e => person(e).replace('</li>', `<small>ลงไว้ว่า: ${esc([e.building, e.floor, e.room].filter(Boolean).join(' · '))}</small></li>`);
    const badge = u => u.status !== 'ทำสัญญาแล้ว' ? ['is-wait', u.status] : u.people.length ? ['is-ok', `มีผู้พัก ${u.people.length} คน`] : u.pending.length ? ['is-wait', 'รอตรวจ'] : ['is-vacant', 'ว่าง'];
    const peopleHtml = u => `${u.people.length ? `<ul class="bs-people">${u.people.map(person).join('')}</ul>` : u.pending.length ? '' : '<p class="bs-none">HR ยังไม่จัดพนักงานลง</p>'}
        ${u.pending.length ? `<p class="bs-warn">อาจอยู่ห้องนี้ ${u.pending.length} คน — ยูนิตใน DataBase ไม่ตรงกับทะเบียน${state.hrLink ? ' (แก้ได้ที่ <a href="hr-housing.html" target="_blank" rel="noopener">หน้า HR ที่พักพนักงาน</a>)' : ''}</p><ul class="bs-people" data-pending>${u.pending.map(pendingPerson).join('')}</ul>` : ''}`;
    const sumHtml = (bills, total, label) => Object.keys(bills).length && !state.errors.rx && state.rx ? `<div class="bs-sum"><span>${label}</span><b>${num(total)}</b></div>` : '';
    // ตึกที่มียูนิตเดียว: กล่องด้านบนบอกค่าเช่า/บิลครบแล้ว ในรายชื่อจึงเหลือแค่เลขห้องกับพนักงาน · หลายยูนิต: แยกยอดของแต่ละยูนิตให้ดู
    const unitHtml = (u, multi) => `<article class="bs-unit" data-unit="${esc(u.key)}">
        <header><b>ห้อง ${esc(u.unit || '-')}</b>${multi ? `<span class="bs-badge ${badge(u)[0]}">${esc(badge(u)[1])}</span>` : ''}</header>
        ${multi ? `<p>${esc(u.type || 'ไม่ระบุประเภทห้อง')} · ค่าเช่า ${u.rent ? 'LKR ' + num(u.rent) + ' / เดือน' : 'ไม่ระบุ'}</p>` : ''}
        ${peopleHtml(u)}
        ${multi ? `<h4>บิลของยูนิตนี้ (LKR)</h4><ul class="bs-bills">${billRows(u.bills)}</ul>${sumHtml(u.bills, M.billTotal(u.bills), 'รวมยูนิตนี้')}` : ''}</article>`;

    const cardHtml = b => {
        const open = state.open.has(b.key), multi = b.units.length > 1, all = multi ? 'รวมทุกยูนิต' : '';
        return `<article class="bs-card" data-building="${esc(b.key)}">
            <header><h3>${esc(b.name)}</h3>${state.canEdit ? `<button type="button" class="bs-btn sm danger" data-bs-cancel="${esc(b.key)}">ยกเลิกเช่า</button>` : ''}</header>
            <div class="bs-types">${b.types.map(([t, n]) => `<span>${esc(t)} × ${n}</span>`).join('')}</div>
            <dl class="bs-counts"><div><dt>ยูนิต</dt><dd>${b.units.length}</dd></div><div><dt>พนักงาน</dt><dd>${b.employees}</dd></div><div><dt>ห้องว่าง</dt><dd>${b.vacant}</dd></div></dl>
            ${b.review ? `<p class="bs-warn" data-review>รอตรวจ ${b.review} ยูนิต — มีพนักงานลงชื่อที่พักนี้แต่ยูนิตไม่ตรง (ไม่นับเป็นห้องว่าง)</p>` : ''}
            ${b.units.length > b.contracted ? `<p class="bs-note">ยังไม่ทำสัญญา ${b.units.length - b.contracted} ยูนิต</p>` : ''}
            <div class="bs-rent"><span>ค่าเช่าต่อเดือน${all ? ` (${all})` : ''}</span><b>${b.contracted ? 'LKR ' + num(b.rent) : !multi && b.units[0].rent ? 'LKR ' + num(b.units[0].rent) : '-'}</b></div>
            ${!multi && !b.contracted ? `<p class="bs-note">สถานะ: ${esc(b.units[0].status || '-')}</p>` : ''}
            <h4>บิลปัจจุบันที่ตั้งเบิกแล้ว (LKR)${all ? ` · ${all}` : ''}</h4><ul class="bs-bills">${billRows(b.bills)}</ul>
            ${sumHtml(b.bills, b.total, all || 'รวม')}
            <button type="button" class="bs-btn sm" data-bs-toggle="${esc(b.key)}" aria-expanded="${open}">${open ? '▲ ซ่อนรายชื่อ' : multi ? '▼ ดูรายชื่อพนักงานและยอดแต่ละยูนิต' : '▼ ดูรายชื่อพนักงาน'}</button>
            ${open ? `<div class="bs-units">${b.units.map(u => unitHtml(u, multi)).join('')}</div>` : ''}</article>`;
    };

    const cancelledHtml = m => `<div class="bs-bar"><button type="button" class="bs-btn" data-bs-view="main">← กลับสรุปรายตึก</button><h2>บ้านที่ยกเลิกไปแล้ว (${m.cancelled.length})</h2></div>
        <div class="bs-grid">${m.cancelled.map(c => `<article class="bs-card is-gone" data-gone="${esc(c.id)}"><header><h3>${esc(c.project)} · ห้อง ${esc(c.unit || '-')}</h3>${c.source === 'manual' && state.canEdit ? `<button type="button" class="bs-btn sm" data-bs-restore="${esc(c.id)}" ${state.busy ? 'disabled' : ''}>↩ กู้คืน</button>` : ''}</header>
            <p>${esc(c.type || 'ไม่ระบุประเภทห้อง')} · ค่าเช่าเดิม ${c.rent ? 'LKR ' + num(c.rent) : 'ไม่ระบุ'}</p>
            <p>สัญญา ${esc(c.start || '-')} – ${esc(c.end || '-')}</p>
            <p>${c.date ? `ยกเลิกวันที่ <b>${esc(c.date.split('-').reverse().join('/'))}</b>${c.by ? ' · โดย ' + esc(c.by) : ''}` : ''}</p>
            ${c.note ? `<p class="bs-note">${esc(c.note)}</p>` : ''}
            ${c.employees.length ? `<p class="bs-warn">ยังมีพนักงานลงห้องนี้ใน DataBase ${c.employees.length} คน — ตรวจและแก้ที่ไฟล์ DataBase</p><ul class="bs-people">${c.employees.map(person).join('')}</ul>` : ''}</article>`).join('') || '<p class="bs-none">ยังไม่มีบ้านที่ยกเลิก</p>'}</div>`;

    function mainHtml(m) {
        const t = m.totals;
        return `<div class="bs-tiles">
                <div class="bs-tile" data-tile="buildings"><span>ตึกทั้งหมด</span><b>${num(t.buildings)}</b><small>ทำสัญญาแล้ว ${num(t.contractedBuildings)} ตึก · ${num(t.units)} ยูนิต</small></div>
                <div class="bs-tile" data-tile="employees"><span>จำนวนพนักงานทั้งหมด</span><b>${num(t.employees)}</b><small>ในตึกตามทะเบียน · on work ทั้งบริษัท ${num(t.onWork)} คน (ไม่ได้อยู่ห้องในทะเบียน ${num(t.outside)})</small></div>
                <div class="bs-tile" data-tile="vacant"><span>ห้องว่าง</span><b>${num(t.vacant)}</b><small>จากยูนิตที่ทำสัญญาแล้ว ${num(t.contracted)} · ไม่มีพนักงานใน DataBase${t.review ? ` · อีก ${num(t.review)} ยูนิตรอตรวจชื่อ/ยูนิต` : ''}</small></div>
            </div>
            <div class="bs-bar">
                <button type="button" class="bs-btn primary" data-bs-download ${state.errors.rx || !state.rx ? 'disabled' : ''}>⬇ ดาวน์โหลดรายงาน (Excel)</button>
                <button type="button" class="bs-btn" data-bs-reload ${state.loading ? 'disabled' : ''}>${state.loading ? 'กำลังโหลด…' : '↻ รีเฟรช'}</button>
                <button type="button" class="bs-btn sm" data-bs-view="cancelled">บ้านที่ยกเลิกแล้ว (${m.cancelled.length})</button>
            </div>
            <div class="bs-grid">${m.buildings.map(cardHtml).join('') || '<p class="bs-none">ยังไม่มีตึกในทะเบียน</p>'}</div>`;
    }
    function render() {
        const m = model();
        const problems = [state.ro?.stale && `ทะเบียนอาจไม่ล่าสุด (${state.ro.staleReason || 'โหลดใหม่ไม่สำเร็จ'})`, state.errors.ro && `ทะเบียนห้องพัก: ${state.errors.ro}`, state.errors.cancelled && `รายการยกเลิกเช่า: ${state.errors.cancelled}`, state.errors.rx && `บิลค่าใช้จ่าย: ${state.errors.rx}`].filter(Boolean);
        root.innerHTML = `${problems.length ? `<div class="bs-alert" role="alert">โหลดไม่ครบ — ${esc(problems.join(' · '))} <button type="button" class="bs-btn sm" data-bs-reload>ลองใหม่</button></div>` : ''}
            ${state.msg ? `<div class="${state.msgBad ? 'bs-alert' : 'bs-msg'}" role="status">${esc(state.msg)}</div>` : ''}
            ${m ? (state.view === 'cancelled' ? cancelledHtml(m) : mainHtml(m)) : state.loading ? '<p class="bs-none">กำลังโหลดข้อมูลตึก…</p>' : ''}`;
    }

    // ---------------------------------------------------------------- ยกเลิกเช่า / กู้คืน
    const dialog = document.createElement('dialog');
    dialog.className = 'bs-dialog';
    document.body.append(dialog);
    function askCancel(key) {
        const b = model()?.buildings.find(x => x.key === key); if (!b) return;
        dialog.innerHTML = `<form method="dialog"><h3>ยกเลิกเช่า — ${esc(b.name)}</h3><p>เลือกยูนิตที่ยกเลิก ระบบจะย้ายไปหน้า "บ้านที่ยกเลิกแล้ว" (กู้คืนได้ · ไม่แก้ทะเบียนในชีต)</p>
            <div class="bs-checks">${b.units.map((u, i) => `<label><input type="checkbox" name="unit" value="${i}" checked> ห้อง ${esc(u.unit || '-')}${u.people.length ? ` <em>ยังมีพนักงาน ${u.people.length} คน</em>` : u.pending.length ? ` <em>อาจมีพนักงาน ${u.pending.length} คน (รอตรวจ)</em>` : ''}</label>`).join('')}</div>
            <label>วันที่ยกเลิกเช่า<input type="date" name="date" value="${today()}" required></label>
            <label>หมายเหตุ<textarea name="note" rows="2" maxlength="500"></textarea></label>
            <p class="bs-warn" data-bs-error hidden></p>
            <div class="bs-bar"><button type="button" class="bs-btn danger" data-bs-confirm>ยืนยันยกเลิกเช่า</button><button type="button" class="bs-btn" data-bs-close>ปิด</button></div></form>`;
        dialog.querySelector('[data-bs-close]').onclick = () => dialog.close();
        dialog.querySelector('form').onsubmit = e => e.preventDefault();
        dialog.querySelector('[data-bs-confirm]').onclick = async e => {
            const form = dialog.querySelector('form'), button = e.currentTarget, error = dialog.querySelector('[data-bs-error]');
            const units = [...form.querySelectorAll('[name="unit"]:checked')].map(x => b.units[+x.value]);
            const fail = message => { error.textContent = message; error.hidden = false; button.disabled = false; };
            if (!units.length) return fail('เลือกยูนิตอย่างน้อย 1 ยูนิต');
            if (!form.elements.date.value) return fail('ระบุวันที่ยกเลิกเช่า');
            button.disabled = true;
            try {
                const data = await request('/accommodation-rooms/cancelled', { method: 'PUT', body: JSON.stringify({ units: units.map(u => ({ no: u.no, project: u.project, unit: u.unit, type: u.type, rent: u.rent, start: u.start, end: u.end, agent: u.agent })), date: form.elements.date.value, note: form.elements.note.value }) });
                state.cancelled = data.units; state.changes++; state.msgBad = false; state.msg = `ย้าย ${b.name} ${units.length} ยูนิต ไป "บ้านที่ยกเลิกแล้ว"`; dialog.close(); render();
            } catch (err) { fail(err.message); }
        };
        dialog.showModal();
    }
    async function restore(key) {
        if (state.busy || !window.confirm('กู้คืนยูนิตนี้กลับไปหน้าสรุปรายตึก?')) return;
        state.busy = true; render();
        try { state.cancelled = (await request('/accommodation-rooms/cancelled', { method: 'DELETE', body: JSON.stringify({ keys: [key] }) })).units; state.changes++; state.msgBad = false; state.msg = 'กู้คืนแล้ว'; }
        catch (error) { state.msgBad = true; state.msg = 'กู้คืนไม่สำเร็จ: ' + error.message; }
        state.busy = false; render();
    }

    const shell = () => document.querySelector('.accommodation-shell');
    root.addEventListener('click', event => {
        const t = event.target.closest('button'); if (!t) return;
        const d = t.dataset;
        if (d.bsToggle !== undefined) { state.open.has(d.bsToggle) ? state.open.delete(d.bsToggle) : state.open.add(d.bsToggle); return render(); }
        if (d.bsView) { state.view = d.bsView; state.msg = ''; return render(); }
        if (d.bsCancel !== undefined) return askCancel(d.bsCancel);
        if (d.bsRestore !== undefined) return restore(d.bsRestore);
        if ('bsReload' in d) { state.msg = ''; return load(); }
        if ('bsDownload' in d) { const m = model(); if (m) window.AccBuildingsReport.download(m, today()); return; }
    });
    if (shell()) shell().hidden = true;   // รายการตึกแบบเดิมเลิกใช้บนหน้านี้แล้ว
    // โหลดเมื่อผู้ใช้เปิดหน้านี้ (ข้อมูลเก่ากว่า 1 นาทีโหลดใหม่)
    new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting) && Date.now() - state.at > 60 * 1000) load(); }).observe(root);
})();
