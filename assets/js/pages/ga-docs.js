// ระบบจัดการองค์กร — ระบบรับ - ส่งเอกสาร GA (หน้าพนักงาน)
// เข้าสู่ระบบด้วยรหัสพนักงาน / รหัสประกัน → เลือกหัวข้อ → กรอก + แนบไฟล์ → ส่ง
// แบบฟอร์มทั้งหมดมาจากหลังบ้าน (/api/ga-docs/public/config) · ส่ง 3 ขั้น: submit → upload ทีละไฟล์ → finalize
(() => {
    const $ = id => document.getElementById(id);
    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const API = `${window.APP_CONFIG.API_BASE_URL}/api/ga-docs/public`;
    const TOKEN_KEY = 'gaDocsSession';
    const state = { config: null, session: null, form: null, files: {}, tasks: [], taskBoxes: [], task: null };
    // หัวข้อที่ยังเป็นแนวคิด (ยังไม่มีฟอร์มที่หลังบ้าน) — กดแล้วแสดงแนวคิดของระบบ
    const CONCEPTS = [
        {
            key: 'quests', icon: '📣', color: '#4f46e5', title: 'ข่าวและภารกิจจากบริษัทถึงคุณ', short: 'ข่าวและภารกิจถึงคุณ',
            description: 'งานที่บริษัทมอบหมาย และข่าวสารเฉพาะคุณ (เร็ว ๆ นี้)',
            concept: 'แสดงข่าวสารเฉพาะบุคคลนั้น ๆ ที่แสดงงาน หรือรายการที่บริษัทมอบหมายให้ทำ เป็นเหมือนการทำเควส เพื่อสะสมความร่วมมือระหว่างบริษัทกับพนักงาน มีรายละเอียดแจกแจงสำหรับแต่ละเควส และมีปุ่มสำหรับกดรับทราบว่าเห็นแล้ว',
            points: ['ข่าวสารเฉพาะบุคคล', 'งาน / รายการที่บริษัทมอบหมาย', 'ทำเป็นเควส สะสมความร่วมมือ', 'รายละเอียดแจกแจงของแต่ละเควส', 'ปุ่ม "รับทราบแล้ว"']
        }
    ];
    // กล่องที่ GA สร้างเอง (แสดงเฉพาะคนที่มีงานในกล่องนั้น)
    const customTiles = () => state.taskBoxes.map(b => ({ key: b.key, icon: b.icon || '📌', color: '#16a34a', title: b.title, short: b.title,
        description: 'งานที่ได้รับมอบหมายจาก GA', box: true, scope: b.scope || 'personal' }));
    // งานส่วนบุคคล: แสดงเฉพาะกล่องที่คนนี้มีงาน (แถบ "รายการเฉพาะคุณ") · งานหลัก: ทุกคนเห็นในเมนู
    const isPersonal = f => f.scope === 'personal';
    const personalItems = () => { const used = new Set(state.tasks.map(t => t.box)); return menuItems().filter(f => isPersonal(f) && !f.menuHidden && (f.box || used.has(f.key))); };
    // หัวข้อที่เปิดอยู่ + กล่องที่คนนี้มีงาน (กล่องที่สร้างเอง หรือหัวข้อที่ปิดไปแล้วแต่ยังมีงานค้าง)
    const menuItems = () => [...state.config.forms, ...customTiles()];
    const boxInfo = key => [...menuItems(), ...CONCEPTS].find(f => f.key === key) || { key, icon: '📌', color: '#16a34a', title: key };
    // งานที่ต้องแจ้งเตือน = ยังไม่กดรับทราบ
    const unread = () => state.tasks.filter(t => !t.acknowledged_at);

    const store = {
        get() { try { return JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null'); } catch { return null; } },
        set(value) { try { value ? sessionStorage.setItem(TOKEN_KEY, JSON.stringify(value)) : sessionStorage.removeItem(TOKEN_KEY); } catch { /* ใช้ได้เฉพาะหน้านี้ */ } }
    };

    async function call(path, body) {
        const headers = { 'Content-Type': 'application/json' };
        if (state.session?.token) headers.Authorization = `Bearer ${state.session.token}`;
        let response;
        try {
            response = await fetch(API + path, body === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(body) });
        } catch { throw new Error('เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่'); }
        const data = await response.json().catch(() => ({}));
        if (response.status === 404 && !data.message) throw new Error('ระบบยังไม่เปิดใช้งาน กรุณาแจ้ง GA');
        if (!response.ok || data.success === false) {
            if (/เซสชันหมดอายุ/.test(data.message || '')) logout();
            throw new Error(data.message || `ทำรายการไม่สำเร็จ (${response.status})`);
        }
        return data;
    }
    const msg = (node, text, kind = '') => { node.textContent = text; node.className = `gd-msg${kind ? ' is-' + kind : ''}`; };
    const show = id => ['gdLogin', 'gdHome', 'gdForm', 'gdDone'].forEach(key => { $(key).hidden = key !== id; });
    const thDate = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${m[3]}/${m[2]}/${Number(m[1]) + 543}` : ''; };
    const when = text => text ? new Date(text).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '';

    // ---------------------------------------------------------------- เข้าสู่ระบบ
    async function loadConfig() {
        if (state.config) return state.config;
        state.config = await call('/config');
        return state.config;
    }
    $('gdLoginForm').addEventListener('submit', async event => {
        event.preventDefault();
        const id = $('gdId').value.trim();
        if (!id) return msg($('gdLoginMsg'), 'กรุณากรอกรหัสพนักงาน / รหัสประกัน', 'bad');
        const button = event.target.querySelector('button');
        button.disabled = true;
        msg($('gdLoginMsg'), 'กำลังตรวจสอบ…');
        try {
            await loadConfig();
            const { employee, token } = await call('/login', { id });
            state.session = { employee, token };
            store.set(state.session);
            msg($('gdLoginMsg'), '');
            openHome();
        } catch (error) { msg($('gdLoginMsg'), error.message, 'bad'); } finally { button.disabled = false; }
    });
    function logout() {
        state.session = null;
        store.set(null);
        $('gdId').value = '';
        show('gdLogin');
    }

    // ---------------------------------------------------------------- เมนูหลัก
    function openHome() {
        const e = state.session.employee;
        $('gdName').textContent = e.fullname;
        $('gdMeta').textContent = [e.ID, e.insuranceCode, e.company].filter(Boolean).join(' · ');
        renderMenu();
        renderAlerts();
        show('gdHome');
        window.scrollTo(0, 0);
        loadMine();
        loadCaseHistory();
        loadTasks();
    }
    function renderMenu() {
        renderPersonal();
        $('gdMenu').innerHTML = menuItems().filter(f => !f.menuHidden && !isPersonal(f)).map(f => `
            <button type="button" class="gd-tile" style="--c:${esc(f.color)}" data-open="${esc(f.key)}">
                <span class="gd-count" data-badge="${esc(f.key)}" hidden></span>
                <span class="gd-tile-icon" aria-hidden="true">${esc(f.icon)}</span>
                <b>${esc(f.title)}</b>
                <small>${esc(f.description)}</small>
            </button>`).join('');
        renderBadges();
    }

    // ---------------------------------------------------------------- งานที่ GA มอบหมาย / แจ้งเตือน
    async function loadTasks() {
        try {
            const { tasks, boxes } = await call('/tasks');
            const sig = () => [...state.taskBoxes.map(b => b.key + b.scope), '|', ...new Set(state.tasks.map(t => t.box))].join();
            const before = sig();
            state.tasks = tasks;
            state.taskBoxes = boxes || [];
            if (before !== sig() && !$('gdHome').hidden) renderMenu();
            renderAlerts();
            renderBadges();
        } catch { /* หลังบ้านยังไม่อัปเดต — ไม่แสดงแจ้งเตือน */ }
    }
    // เคสรักษาที่แจ้งไว้และยังไม่ได้บันทึกค่ารักษา
    const openCareCases = () => (state.mine || []).filter(r => r.type === 'treatment' && !['billed', 'deleted', 'rejected', 'cancelled'].includes(r.status));
    function renderPersonal() {
        const list = personalItems();
        const box = $('gdPersonal');
        if (!box) return;
        box.hidden = !list.length;
        $('gdPersonalList').innerHTML = list.map(f => `
            <button type="button" class="gd-personal-item" style="--c:${esc(f.color)}" data-open="${esc(f.key)}">
                <span class="gd-personal-icon" aria-hidden="true">${esc(f.icon)}</span>
                <span class="gd-personal-body"><b>${esc(f.title)}</b><small>${esc(f.description || '')}</small></span>
                <span class="gd-count" data-badge="${esc(f.key)}" hidden></span>
            </button>`).join('');
    }
    function renderBadges() {
        const counts = new Map();
        unread().forEach(t => counts.set(t.box, (counts.get(t.box) || 0) + 1));
        const openCases = openCareCases().length;
        if (openCases) counts.set('treatment', (counts.get('treatment') || 0) + openCases);
        document.querySelectorAll('[data-badge]').forEach(node => {
            const n = counts.get(node.dataset.badge) || 0;
            node.hidden = !n;
            node.textContent = n;
        });
        const total = unread().length + gaNotes().length + needDocsList().length;
        $('gdBellCount').hidden = !total;
        $('gdBellCount').textContent = total > 99 ? '99+' : total;
    }
    // ข้อความ/สถานะจาก GA ในรายการที่ส่ง (เช่น "แจ้งประกันเรียบร้อย เข้ารักษาได้เลย") ที่ยังไม่ได้เปิดอ่าน
    const seenKey = () => `gdSeenNotes:${state.session?.employee?.ID || ''}`;
    const seenNotes = () => { try { return new Set(JSON.parse(localStorage.getItem(seenKey()) || '[]')); } catch { return new Set(); } };
    const noteId = r => `${r.id}|${r.handled_at || ''}`;
    const needDocsList = () => (state.mine || []).filter(r => ['rejected', 'partial'].includes(r.status) && r.type !== 'treatment');
    const gaNotes = () => { const seen = seenNotes(); return (state.mine || []).filter(r => r.admin_note && r.handled_at && !(r.status === 'cancelled' && r.fields?.__cancelBy === 'employee') && !['rejected', 'partial'].includes(r.status) && !(r.type === 'treatment' && r.status === 'billed') && !(r.closed_at_stage && /^เปิดเคสประกันแล้ว/.test(r.admin_note)) && !seen.has(noteId(r))); };
    function markNoteSeen(id) {
        const seen = seenNotes(); seen.add(id);
        try { localStorage.setItem(seenKey(), JSON.stringify([...seen].slice(-300))); } catch { /* ไม่เป็นไร */ }
        renderAlerts(); renderBadges();
    }
    function renderAlerts() {
        const list = unread();
        const notes = gaNotes();
        const box = $('gdAlerts');
        const needs = needDocsList();
        const total = list.length + notes.length + needs.length;
        box.classList.toggle('is-empty', !total);
        const groups = new Map();
        list.forEach(t => { if (!groups.has(t.box)) groups.set(t.box, []); groups.get(t.box).push(t); });
        box.innerHTML = `<h3>🔔 แจ้งเตือนสำหรับคุณ ${total ? `<span class="gd-count">${total}</span>` : ''}</h3>`
            + needs.map(r => `<button type="button" class="gd-alert is-need-docs" data-need-docs="${r.id}">
                    <span>⚠️</span>
                    <span><b>${esc(r.type_title)}${r.case_label ? ` · เคส #${esc(r.case_label)}` : ''} — ${r.status === 'partial' ? 'ส่งเอกสารไม่ครบ' : 'GA ขอเอกสารเพิ่ม'}</b><small>${esc([...new Set([...(r.requested_docs || []).map(d => d.label), ...(r.missing_docs || [])])].join(' · ') || r.admin_note || 'กดเพื่อดูรายการที่ต้องส่งเพิ่ม')}</small></span>
                    <span class="gd-tag is-new">ต้องส่งเพิ่ม</span>
                </button>`).join('')
            + notes.map(r => `<button type="button" class="gd-alert is-ga-note" data-ga-note="${esc(noteId(r))}">
                    <span>📣</span>
                    <span><b>${esc(r.type_title)}${r.case_id ? ` · เคส #${esc(r.case_id)}` : ''}</b><small>GA: ${esc(r.admin_note)}</small></span>
                    <span class="gd-tag is-new">ใหม่</span>
                </button>`).join('')
            + (list.length ? [...groups.entries()].map(([key, items]) => {
                const info = boxInfo(key);
                return `<button type="button" class="gd-alert" data-box="${esc(key)}">
                    <span>${esc(info.icon)}</span>
                    <span><b>${esc(items[0].box_title || info.title)}</b><small>${esc(items.map(t => t.title).join(' · '))}</small></span>
                    <span class="gd-count">${items.length}</span>
                </button>`;
            }).join('') : (notes.length || needs.length) ? '' : '<p class="gd-empty">ไม่มีงานแจ้งเตือน ✓</p>');
    }
    // หน้ารวมงานในกล่อง (กล่องที่สร้างเอง / ข่าวและภารกิจ)
    function tasksHtml(tasks) {
        tasks = [...tasks].sort((a,b) => String(b.response?.travel_date || "").localeCompare(String(a.response?.travel_date || "")) || b.id-a.id);
        return `<div class="gd-tasks">${tasks.map(t => `
            <article class="gd-task ${t.acknowledged_at ? 'is-read' : ''}">
                <header><b>${esc(t.title)}</b>
                    ${t.acknowledged_at ? '' : '<span class="gd-tag is-new">ใหม่</span>'}
                    ${t.priority && t.priority !== 'ปกติ' ? `<span class="gd-tag ${t.priority === 'ด่วน' ? 'is-urgent' : ''}">${esc(t.priority)}</span>` : ''}
                    <span class="gd-tag">${esc(t.submitted_at ? 'บันทึกเรียบร้อยแล้ว' : (Object.values(t.response || {}).some(Boolean) || (t.files || []).length) ? 'บันทึกไว้ก่อน (ยังไม่ครบ)' : t.kind_label)}</span>
                </header>
                <span class="gd-task-meta">บันทึกรายการเมื่อ ${esc(when(t.created_at))}${t.due_date ? ` · กำหนดเสร็จ ${esc(thDate(t.due_date))}` : ''}</span>
                ${t.repeatable ? `<p class="gd-travel-date">วันที่เดินทาง: ${esc((t.fields || []).filter(f => f.type === 'date' || f.type === 'select').map(f => f.type === 'date' ? thDate(t.response?.[f.id]) : t.response?.[f.id]).filter(Boolean).join(' · ') || 'ยังไม่ได้ระบุ')}</p>` : ''}
                ${t.detail ? `<p>${esc(t.detail)}</p>` : ''}
                <div class="gd-task-actions"><button type="button" class="gd-btn gd-btn-sm ${t.acknowledged_at ? 'gd-btn-primary' : 'gd-ack-go'}" data-task="${t.id}">${t.repeatable ? (t.submitted_at ? 'บันทึกเรียบร้อยแล้ว · ดูข้อมูล →' : 'เริ่มบันทึกข้อมูล →') : (t.acknowledged_at ? 'เปิดงาน →' : '✓ รับทราบและดำเนินการ →')}</button></div>
            </article>`).join('')}</div>`;
    }
    function openBox(key) {
        const info = boxInfo(key);
        const form = state.config.forms.find(f => f.key === key && f.fields);
        if (form) return openForm(key);
        const tasks = state.tasks.filter(t => t.box === key);
        state.form = null;
        $('gdForm').classList.toggle('is-travel', tasks.some(t => t.repeatable));
        $('gdFormTitle').textContent = info.short || info.title;
        $('gdFormHead').innerHTML = `<span class="gd-tile-icon" style="--c:${esc(info.color)}">${esc(info.icon)}</span><div><h2>${esc(info.title)}</h2><p>${esc(info.description || '')}</p></div>`;
        $('gdInfo').innerHTML = tasks.length ? (tasks.some(t => t.repeatable) ? `<div class="gd-travel-toolbar"><button type="button" class="gd-btn gd-btn-primary" data-task-add="${tasks.find(t => t.repeatable).id}">＋ เพิ่มเที่ยว / เพิ่มวันเดินทาง</button><p>เลือกวันที่เดินทางจริงสำหรับแต่ละเที่ยว ใบเสร็จแยกตามรายการ ไม่ใช่วันที่อัปโหลด</p></div>` : '') + tasksHtml(tasks)
            : info.concept ? `<div class="gd-concept"><h3>ยังไม่มีงานหรือข่าวถึงคุณ</h3><p>${esc(info.concept)}</p></div>` : '<p class="gd-empty">ยังไม่มีงานในหัวข้อนี้</p>';
        $('gdFields').innerHTML = '';
        $('gdFields').hidden = true;
        document.querySelector('.gd-submit').hidden = true;
        $('gdProgress').hidden = true;
        msg($('gdFormMsg'), '');
        state.view = { box: key };
        show('gdForm');
        window.scrollTo(0, 0);
    }
    // หน้างาน 1 งาน: รายละเอียด + ช่องกรอก/ช่องอัปโหลด + ปุ่มรับทราบ
    function openTask(id, editing = false) {
        const t = state.tasks.find(x => x.id === Number(id));
        if (!t) return;
        state.task = t;
        editing = Boolean(editing && t.repeatable);
        $('gdForm').classList.toggle('is-travel', Boolean(t.repeatable));
        state.taskFiles = {};
        const info = boxInfo(t.box);
        const done = Boolean(t.submitted_at) || t.status === 'done';
        const needsForm = (t.fields || []).length || (t.uploads || []).length;
        $('gdFormTitle').textContent = t.title;
        $('gdFormHead').innerHTML = `<span class="gd-tile-icon" style="--c:${esc(info.color)}">${esc(info.icon)}</span><div><h2>${esc(t.title)}</h2><p>${esc(t.box_title || info.title)} · ${esc(t.kind_label)}</p></div>`;
        const filesOf = slot => (t.files || []).filter(f => f.slot === slot);
        const answer = done && !editing ? `<div class="gd-answer"><b>✓ ส่งข้อมูลแล้วเมื่อ ${esc(when(t.submitted_at))}${t.status === 'done' ? ' · GA ตรวจสอบแล้ว' : ''}</b>
            ${(t.fields || []).map(f => `<div><small>${esc(f.label)}</small>${esc(t.response?.[f.id] || '-')}</div>`).join('')}
            ${(t.uploads || []).map(u => `<div><small>${esc(u.label)}</small>ส่งแล้ว ${filesOf(u.id).length} ไฟล์</div>`).join('')}</div>` : '';
        const form = (!done || editing) && needsForm ? `<form id="gdTaskForm" class="gd-task-form" novalidate>
            ${(t.fields || []).map(f => `<div class="gd-field"><label for="gt_${f.id}">${esc(f.label)} <span class="gd-req">*</span></label>${f.type === 'select' ? `<select id="gt_${esc(f.id)}" name="${esc(f.id)}"><option value="">— เลือกเที่ยวเดินทาง —</option>${(f.options || []).map(option => `<option value="${esc(option)}"${t.response?.[f.id] === option ? ' selected' : ''}>${esc(option)}</option>`).join('')}</select>` : `<input type="${f.type === 'date' ? 'date' : 'text'}" id="gt_${esc(f.id)}" name="${esc(f.id)}" value="${esc(t.response?.[f.id] || '')}">`}</div>`).join('')}
            ${(t.uploads || []).map(u => `<div class="gd-field" data-slot="${esc(u.id)}"><span class="gd-label">${esc(u.label)} <span class="gd-req">*</span> <small>(${u.type === 'pdf' ? 'ไฟล์ PDF' : 'รูปภาพ'})</small></span>
                ${t.repeatable ? filesOf(u.id).map(f => `<div class="gd-existing-file"><label><input type="checkbox" data-keep-file="${f.n}" checked> เก็บไฟล์ ${f.n + 1}</label><button type="button" class="gd-btn gd-btn-sm" data-task-file="${t.id}/${f.n}">เปิดดู</button><input data-file-password="${f.n}" value="${esc(f.password || '')}" placeholder="รหัส PDF (ถ้ามี)"></div>`).join('') : ''}
                ${filesOf(u.id).length ? `<small class="gd-task-meta">ส่งไว้แล้ว ${filesOf(u.id).length} ไฟล์ — แนบเพิ่มได้</small>` : ''}
                <label class="gd-pick">＋ แนบ${u.type === 'pdf' ? 'ไฟล์ PDF' : 'รูป'}<input type="file" accept="${u.type === 'pdf' ? 'application/pdf' : 'image/*'}" multiple data-task-slot="${esc(u.id)}"></label>
                <div class="gd-thumbs" data-task-thumbs="${esc(u.id)}"></div>
                ${u.type === 'pdf' ? `<input type="text" data-password="${esc(u.id)}" placeholder="รหัสเปิดไฟล์ PDF (ถ้ามี)" autocomplete="off">` : ''}
            </div>`).join('')}
            <button type="submit" class="gd-btn gd-btn-primary gd-submit-task">บันทึกข้อมูล (ส่งครบแล้ว)</button>
            ${t.repeatable || t.submitted_at ? '' : '<button type="button" class="gd-btn gd-submit-draft" data-task-draft>💾 บันทึกไว้ก่อน (ยังกรอก/แนบไม่ครบ)</button><p class="gd-task-meta">กรอกหรือแนบได้เท่าที่มีตอนนี้ แล้วกลับมาเพิ่มทีหลังได้ — เช่น รับของแล้วค่อยถ่ายรูปมาแนบ</p>'}
        </form>` : '';
        $('gdInfo').innerHTML = `<article class="gd-task ${t.acknowledged_at ? 'is-read' : ''}">
            <span class="gd-task-meta">มอบหมายเมื่อ ${esc(when(t.created_at))}${t.due_date ? ` · กำหนดเสร็จ ${esc(thDate(t.due_date))}` : ''}${t.priority && t.priority !== 'ปกติ' ? ` · ${esc(t.priority)}` : ''}</span>
            ${t.detail ? `<p>${esc(t.detail)}</p>` : ''}
            ${t.repeatable ? `<button type="button" class="gd-btn" data-box="${esc(t.box)}">← รายการเดินทางทั้งหมด</button>` : ''}${answer}${form}
            ${t.repeatable && done && !editing ? `<button type="button" class="gd-btn gd-btn-primary" data-task-edit="${t.id}">แก้ไขข้อมูลและไฟล์แนบ</button>` : ''}
            ${done && !editing ? (t.files || []).map(f => `<button type="button" class="gd-btn" data-task-file="${t.id}/${f.n}">${esc(f.label || 'ไฟล์แนบ')} ${f.n + 1} · เปิดดู</button>`).join('') : ''}
            ${state.config.forms.some(f => f.key === t.box && f.fields) ? `<button type="button" class="gd-btn gd-btn-primary" data-open-box="${esc(t.box)}">กรอกแบบฟอร์ม "${esc(info.title)}" →</button>` : ''}
            ${t.acknowledged_at ? `<p class="gd-task-meta">✓ รับทราบแล้วเมื่อ ${esc(when(t.acknowledged_at))}</p>` : ''}
        </article>`;
        $('gdFields').innerHTML = '';
        $('gdFields').hidden = true;
        document.querySelector('.gd-submit').hidden = true;
        $('gdProgress').hidden = true;
        msg($('gdFormMsg'), '');
        state.view = { task: t.id, box: t.box };
        show('gdForm');
        window.scrollTo(0, 0);
    }
    function replaceTask(task) {
        const i = state.tasks.findIndex(t => t.id === task.id);
        if (i >= 0) state.tasks[i] = task;
        else state.tasks.unshift(task);
        if (state.task?.id === task.id) state.task = task;
        renderAlerts();
        renderBadges();
    }
    // เข้างาน: งานที่ยังไม่รับทราบ → บันทึกรับทราบก่อน แล้วเปิดหน้างาน (ตัวเลขแจ้งเตือนลดลงทันที)
    async function goTask(id) {
        const t = state.tasks.find(x => x.id === Number(id));
        if (!t) return;
        if (!t.acknowledged_at) {
            try { const { task } = await call(`/tasks/${t.id}/ack`, {}); replaceTask(task); }
            catch (error) { msg($('gdFormMsg'), error.message, 'bad'); }
        }
        // งานในกล่องที่มีแบบฟอร์ม และไม่มีช่องของงานเอง → ไปกรอกแบบฟอร์มของกล่องเลย
        const boxForm = state.config.forms.some(f => f.key === t.box && f.fields);
        if (boxForm && !(t.fields || []).length && !(t.uploads || []).length) { state.view = null; return openForm(t.box); }
        openTask(t.id);
    }
    async function ackTask(button) {
        button.disabled = true;
        try {
            const { task } = await call(`/tasks/${state.task.id}/ack`, {});
            replaceTask(task);
            openTask(task.id);
            msg($('gdFormMsg'), 'รับทราบแล้ว', 'ok');
        } catch (error) { msg($('gdFormMsg'), error.message, 'bad'); button.disabled = false; }
    }
    async function submitTask(form, partial = false) {
        const t = state.task;
        const values = {};
        for (const f of t.fields || []) {
            values[f.id] = form.elements[f.id].value.trim();
            if (!partial && !values[f.id]) return msg($('gdFormMsg'), `กรุณากรอก "${f.label}"`, 'bad');
        }
        for (const u of t.uploads || []) {
            if (!partial && !(state.taskFiles[u.id] || []).length && !(t.files || []).some(f => f.slot === u.id)) return msg($('gdFormMsg'), `กรุณาแนบ "${u.label}"`, 'bad');
        }
        if (partial && !Object.values(values).some(Boolean) && !(t.uploads || []).some(u => (state.taskFiles[u.id] || []).length) && !(t.files || []).length) return msg($('gdFormMsg'), 'ยังไม่ได้กรอกหรือแนบอะไรเลย', 'bad');
        const files = [...form.querySelectorAll('[data-keep-file]')].map(input => ({ n: Number(input.dataset.keepFile), key: t.files.find(f => f.n === Number(input.dataset.keepFile))?.key, keep: input.checked, password: form.querySelector(`[data-file-password="${input.dataset.keepFile}"]`)?.value || '' }));
        const jobs = (t.uploads || []).flatMap(u => (state.taskFiles[u.id] || []).map(item => ({ slot: u.id, file: item.file, uploadKey: item.uploadKey ||= crypto.randomUUID(),
            password: form.querySelector(`[data-password="${u.id}"]`)?.value.trim() || '' })));
        const button = form.querySelector('[type=submit]'), draftButton = form.querySelector('[data-task-draft]');
        button.disabled = true; if (draftButton) draftButton.disabled = true;
        const bar = $('gdProgress');
        bar.hidden = false;
        try {
            for (let i = 0; i < jobs.length; i++) {
                msg($('gdFormMsg'), `กำลังอัปโหลดไฟล์ ${i + 1}/${jobs.length}…`);
                bar.firstElementChild.style.width = `${Math.round(i / (jobs.length + 1) * 100)}%`;
                const uploaded = await call('/upload/task', { id: t.id, slot: jobs[i].slot, password: jobs[i].password, upload_key: jobs[i].uploadKey, data: await toDataUrl(jobs[i].file) });
                if (uploaded.task) replaceTask(uploaded.task);
            }
            msg($('gdFormMsg'), partial ? 'กำลังบันทึก…' : 'กำลังส่งงาน…');
            const { task } = await call(`/tasks/${t.id}/respond`, { values, files, ...(partial ? { partial: true } : {}) });
            replaceTask(task);
            openTask(task.id);
            msg($('gdFormMsg'), partial ? 'บันทึกไว้ก่อนแล้ว ✓ กลับมากรอก/แนบส่วนที่เหลือแล้วกด "บันทึกข้อมูล (ส่งครบแล้ว)" ได้ภายหลัง' : 'บันทึกเรียบร้อยแล้ว ✓ ข้อมูลปลายทางจะอัปเดตอัตโนมัติ', 'ok');
        } catch (error) {
            msg($('gdFormMsg'), `ส่งไม่สำเร็จ: ${error.message}`, 'bad');
            button.disabled = false; if (draftButton) draftButton.disabled = false;
            bar.hidden = true;
        }
    }
    async function addTravelEntry(button) {
        button.disabled = true;
        try {
            const { task } = await call(`/tasks/${button.dataset.taskAdd}/entries`, {});
            replaceTask(task);
            openTask(task.id);
            msg($('gdFormMsg'), 'กรอกรายการเที่ยวใหม่ แล้วแนบใบเสร็จของเที่ยวนี้', 'ok');
        } catch (error) { msg($('gdFormMsg'), error.message, 'bad'); button.disabled = false; }
    }
    // สถานะที่ GA เลือกแจ้ง (หน้างานประกัน) แทนป้าย "รับเรื่องแล้ว" — ไม่ใช้ข้อความอัตโนมัติตอนเปิดเคส
    const gaStatus = r => (r.case_id && ['received', 'waiting'].includes(r.status) && r.admin_note && !/^เปิดเคสประกันแล้ว/.test(r.admin_note)) ? r.admin_note : '';
    // สรุปยอดเบิก: เติมวงเงินคงเหลือล่าสุด (OPD / IPD) ลงในการ์ดที่ปิดเคสแล้ว
    function fillSettleLimits() {
        document.querySelectorAll('[data-settle-limit]').forEach(el => {
            const info = state.limits?.[el.dataset.settleLimit];
            el.textContent = info && info.balance !== null && info.balance !== undefined ? `${money(info.balance)} บาท (จาก ${money(info.limit)})` : 'ยังไม่ทราบ — ดูที่ส่วนวงเงิน';
        });
    }
    let caseHistorySequence = 0;
    let caseHistorySignature = '';
    // เคสที่ GA เปิดตรงในหน้าประกัน (ไม่มีรายการแจ้งเข้ารักษาในระบบนี้) → พนักงานบันทึกค่ารักษาได้จากเคสนั้นเลย
    function insuranceBillButton(c) {
        const id = String(c.caseId || '');
        if (!id || /^ปิดเคส/.test(String(c.status || '').trim())) return '';
        const linked = (state.mine || []).some(r => String(r.case_id) === id && (r.type === 'medical' ? !['draft', 'deleted', 'cancelled'].includes(r.status) : r.type === 'treatment' && !['deleted', 'cancelled'].includes(r.status)));
        // เคส "ผู้ป่วยสำรองจ่าย รอนำส่งเอกสารเคลม" ต้องมีปุ่มอัปโหลดเอกสารปิดเคสเสมอ แม้เคยมีบิลผูกอยู่แล้ว
        const waiting = /ผู้ป่วยสำรองจ่าย|รอนำส่งเอกสาร/.test(String(c.status || ''));
        if (linked && !waiting) return '';
        return `<button type="button" class="gd-btn gd-btn-primary gd-btn-sm" data-bill-insurance="${esc(id)}">📤 ${waiting ? 'อัปโหลดเอกสารปิดเคส' : 'บันทึกค่ารักษา'} (เคส #${esc(id)})</button>`;
    }
    // ---------------------------------------------------------------- เคสต่อเนื่อง (ไปรักษาอาการเดิมอีกครั้ง ใช้เลขเคสเดิม)
    const cancelledCase = status => /^\s*ยกเลิกเคส/.test(String(status || ''));
    const waitingContinue = id => (state.mine || []).some(r => r.type === 'treatment' && !r.case_id && !['deleted', 'cancelled', 'rejected'].includes(r.status) && r.fields?.__continueCase === String(id));
    const unfinishedVisit = (id, status) => !/^\s*ปิดเคส/.test(String(status || '')) && (state.mine || []).some(r => r.type === 'treatment' && String(r.case_id) === String(id) && r.fields?.__continuation && !['draft', 'billed', 'deleted', 'cancelled'].includes(r.status));
    const openContinue = c => waitingContinue(c.caseId) || unfinishedVisit(c.caseId, c.status);
    const continueTag = r => r.type === 'treatment' && !r.case_id && r.fields?.__continueCase ? ` · ต่อเนื่องเคส #${esc(r.fields.__continueCase)}` : '';
    function continueButton(c) {
        const id = String(c.caseId || '');
        if (!state.config?.continuation || !/^\d+$/.test(id) || cancelledCase(c.status)) return '';
        if (waitingContinue(id)) return `<span class="gd-note">🔁 แจ้งเคสต่อเนื่องของ #${esc(id)} แล้ว รอ GA รับเรื่อง</span>`;
        if (unfinishedVisit(id, c.status)) return `<span class="gd-note">🔁 เคส #${esc(id)} กำลังรักษาต่อเนื่อง — ส่งบิลครั้งนี้ก่อน จึงเปิดครั้งถัดไปได้</span>`;
        return `<button type="button" class="gd-btn gd-btn-sm gd-continue" data-continue-case="${esc(id)}" aria-label="เคสต่อเนื่อง เปิดเคสเพื่อเข้ารักษาอีกครั้ง (เคส #${esc(id)})"><span>🔁 เคสต่อเนื่อง</span><span>เปิดเคสเพื่อเข้ารักษาอีกครั้ง</span></button>`;
    }
    function startContinue(id) {
        const c = (state.careCases || []).find(x => String(x.caseId) === String(id));
        if (!c) return;
        openForm('treatment', { continueCase: true });
        state.continueCase = String(c.caseId);
        [['hospital', c.hospital], ['symptom', c.symptoms]].forEach(([name, value]) => {
            const input = $('gdFields').querySelector(`[name="${name}"]`);
            if (input && value && value !== '-') input.value = value;
        });
        $('gdInfo').insertAdjacentHTML('afterbegin', `<div class="gd-bill-case" id="gdContinueBanner">🔁 แจ้งเข้ารักษาต่อเนื่องของ <b>เคส #${esc(c.caseId)}</b> · ${esc(c.hospital || '-')}<small>กรอกวัน เวลา และอาการครั้งนี้ แล้วกดส่งข้อมูล — GA จะแจ้งประกันอีกครั้งโดยใช้เลขเคสเดิม</small><button type="button" class="gd-btn gd-btn-sm" data-continue-off>เปลี่ยนเป็นเคสใหม่</button></div>`);
    }
    // ก่อนส่งเรื่องแจ้งเข้ารักษา → เคสใหม่หรืออาการเดิม · null = ผู้ใช้ปิดหน้าต่าง
    async function askContinuation() {
        if (state.continueCase) return { continue_case: state.continueCase };
        let cases;
        try { cases = (await call('/care')).summary?.cases || []; }
        catch { return confirm('โหลดรายการเคสเดิมไม่สำเร็จ\nส่งเป็น "เคสใหม่" เลยไหม? (กด "ยกเลิก" เพื่อลองอีกครั้ง)') ? {} : null; }
        cases = cases.filter(c => !cancelledCase(c.status) && !openContinue(c));
        if (!cases.length) return {};
        const choice = await window.askCaseChoice({
            title: 'การรักษาครั้งนี้เป็นแบบไหน',
            newText: 'เคสใหม่ ไปรักษาอาการนี้ครั้งแรก',
            continueText: 'เคสต่อเนื่องจากอาการเดิม',
            confirmText: 'ส่งข้อมูล',
            cases
        });
        if (!choice) return null;
        return choice.mode === 'continue' ? { continue_case: String(choice.caseId) } : { case_choice: 'new' };
    }
    function caseHistoryHtml(cases) {
        state.careCases = cases;
        const ordered = [...cases].sort((a, b) => Number(openContinue(b)) - Number(openContinue(a)));   // เคสที่แจ้งต่อเนื่องเด้งขึ้นบน
        return ordered.length ? ordered.map(c => `<details class="gd-home-case" data-insurance-case="${esc(c.caseId)}"><summary><b>เคส #${esc(c.caseId)}</b><span>${esc(c.status || 'รออัปเดตสถานะ')}</span></summary>
            <div class="gd-home-case-body">${insuranceBillButton(c)}${continueButton(c)}<b>${esc(c.hospital || '-')}</b><p>${esc(c.symptoms || '-')}</p><p>วันที่รักษา ${esc(c.date || '-')} · ยอดที่บันทึก ${money(c.total)} บาท</p>
            <div class="gd-care-docs">${(c.docs || []).map(d => `<button type="button" class="gd-btn gd-btn-sm" data-care-doc="${esc(c.caseId)}/${d.n}">${esc(d.label)}</button>`).join('')}</div>
            <ol class="gd-case-timeline">${(c.timeline || []).map(e => `<li><b>${esc(e.status || '-')}</b><small>บันทึกเมื่อ ${esc(e.recordedAt || '-')}</small><span>${esc(e.hospital || '-')} · ${esc(e.symptoms || '-')}</span><small>OPD ${money(e.opd)} · IPD ${money(e.ipd)} · ทำฟัน ${money(e.dental)} · วงเงินอื่นๆ ${money(e.other)} บาท</small></li>`).join('')}</ol></div></details>`).join('') : '<p class="gd-empty">ยังไม่มีเคสประกันของคุณ</p>';
    }
    async function loadCaseHistory(silent = false) {
        const box = $('gdCaseHistory'); if (!box || !state.session) return;
        const sequence = ++caseHistorySequence, token = state.session.token;
        if (!silent) { box.innerHTML = '<p class="gd-empty">กำลังโหลดประวัติเคส…</p>'; caseHistorySignature = ''; }
        try {
            const { summary } = await call('/care');
            if (sequence !== caseHistorySequence || state.session?.token !== token) return;
            if (!summary) { box.innerHTML = '<p class="gd-empty">ยังไม่พบข้อมูลประกันของคุณ กรุณาติดต่อ GA</p>'; caseHistorySignature = 'unavailable'; return; }
            const cases = summary?.cases || [];
            state.limits = { opd: summary.opd, ipd: summary.ipd, other: summary.other };
            fillSettleLimits();
            const signature = JSON.stringify(cases);
            if (silent && signature === caseHistorySignature) return;
            const opened = new Set([...box.querySelectorAll('details[open]')].map(el => el.dataset.insuranceCase));
            box.innerHTML = caseHistoryHtml(cases);
            box.querySelectorAll('details').forEach(el => { el.open = opened.has(el.dataset.insuranceCase); });
            caseHistorySignature = signature;
        } catch (error) {
            if (sequence !== caseHistorySequence || state.session?.token !== token) return;
            if (!silent || !caseHistorySignature) box.innerHTML = `<p class="gd-empty">โหลดประวัติเคสไม่สำเร็จ: ${esc(error.message)}</p>`;
        }
    }
    const mineSig = list => (list || []).map(r => [r.id, r.status, r.admin_note, r.handled_at, r.case_id, r.files.length, JSON.stringify(r.fields?.__reports || [])].join('~')).join('|');

    // ---------------------------------------------------------------- แจ้งเหตุการณ์ระหว่างเคสถึง GA (เลื่อนนัด / นอน รพ. / เอกสารช้า ฯลฯ)
    const careEvents = () => state.config?.care_events || [];   // หลังบ้านรุ่นเก่าไม่ส่งมา → ไม่แสดงปุ่ม
    function reportHtml(r) {
        if (!r || !careEvents().length || !['treatment', 'medical', 'annual'].includes(r.type)) return '';
        // ส่งบิลแล้ว รายการแจ้งเข้ารักษาเดิมถูกซ่อน → เรื่องที่เคยแจ้งไว้ต้องตามมาแสดงที่บิล
        const parent = r.type === 'medical' && (state.mine || []).find(x => x.id === Number(r.fields?.__fromTreatment));
        const reports = [...(parent?.fields?.__reports || []), ...(r.fields?.__reports || [])];
        const closed = r.status === 'cancelled';   // ยกเลิกแล้ว: ดูประวัติที่เคยแจ้งและคำตอบได้ แต่แจ้งเพิ่มไม่ได้
        if (closed && !reports.length) return '';
        return `<div class="gd-report" data-report-wrap="${r.id}">
            ${reports.map(x => `<div class="gd-report-item${x.reply ? ' is-answered' : ''}"><b>${esc(x.label)}</b>${x.message ? `<span>${esc(x.message)}</span>` : ''}<small>แจ้งเมื่อ ${esc(when(x.at))}</small>
                ${x.reply ? `<p>💬 ${esc(x.replied_by || 'GA')}: ${esc(x.reply)}</p>` : '<p class="is-wait">⏳ รอ GA ตอบกลับ</p>'}</div>`).join('')}
            ${closed ? '' : `<button type="button" class="gd-btn gd-btn-sm" data-report-open="${r.id}">💬 แจ้ง GA เรื่องเคสนี้</button>
            <div class="gd-report-form" hidden>
                <label>เกิดอะไรขึ้น<select data-report-event><option value="">— เลือกหัวข้อ —</option>${careEvents().map(e => `<option value="${esc(e.key)}">${esc(e.label)}</option>`).join('')}</select></label>
                <p class="gd-report-hint" data-report-hint hidden></p>
                <label>รายละเอียด<textarea data-report-text rows="3" maxlength="500" placeholder="เช่น วัน เวลา โรงพยาบาล ยอดเงิน"></textarea></label>
                <div class="gd-report-actions"><button type="button" class="gd-btn gd-btn-primary gd-btn-sm" data-report-send="${r.id}">ส่งให้ GA</button>
                <button type="button" class="gd-btn gd-btn-sm" data-report-close>ปิด</button></div>
                <p class="gd-msg" data-report-msg></p>
            </div>`}
        </div>`;
    }
    const reportBusy = box => [...box.querySelectorAll('.gd-report-form:not([hidden])')].length > 0;
    function careHelpHtml() {
        if (!careEvents().length) return '';
        const rows = [
            ['ฉุกเฉิน ไปโรงพยาบาลก่อนแจ้ง', 'รักษาก่อน แล้วกด "ส่งบิลย้อนหลัง" ด้านบน · ถ้ายังนอนโรงพยาบาลอยู่ ให้โทรหรือ LINE หา GA ทันที'],
            ['ไม่ได้ไปรักษาแล้ว', 'กด "ยกเลิกเคส" ที่รายการ (ได้ก่อนส่งบิลเท่านั้น)'],
            ...careEvents().filter(e => e.key !== 'other').map(e => [e.label, e.hint]),
            ['ไม่มีปุ่มของเคสในระบบ', 'เคสที่ GA เปิดให้โดยตรง ให้แจ้งทาง LINE "เจ๊แจ้งข่าว"']
        ];
        return `<section class="gd-care-section"><h3>❓ เจอสถานการณ์แบบนี้ ทำอย่างไร</h3>
            ${rows.map(([title, text]) => `<details class="gd-help"><summary>${esc(title)}</summary><p>${esc(text)}</p></details>`).join('')}
            <p class="gd-limit-foot">แจ้งเรื่องได้จากปุ่ม "💬 แจ้ง GA เรื่องเคสนี้" ที่รายการของคุณ</p></section>`;
    }
    document.addEventListener('click', async event => {
        const wrap = event.target.closest('[data-report-wrap]');
        if (!wrap) return;
        const form = wrap.querySelector('.gd-report-form'), open = wrap.querySelector('[data-report-open]');
        if (event.target.closest('[data-report-open]')) { form.hidden = false; open.hidden = true; return; }
        if (event.target.closest('[data-report-close]')) { form.hidden = true; open.hidden = false; return; }
        const send = event.target.closest('[data-report-send]');
        if (!send) return;
        const note = wrap.querySelector('[data-report-msg]');
        const picked = wrap.querySelector('[data-report-event]').value;
        if (!picked) return msg(note, 'กรุณาเลือกหัวข้อก่อน', 'bad');
        send.disabled = true;
        msg(note, 'กำลังส่ง…');
        try {
            const id = Number(send.dataset.reportSend);
            const { record } = await call('/report', { id, event: picked, message: wrap.querySelector('[data-report-text]').value.trim() });
            state.mine = (state.mine || []).map(x => x.id === record.id ? record : x);
            document.querySelectorAll(`[data-report-wrap="${id}"]`).forEach(node => {
                node.outerHTML = reportHtml(record);
            });
            document.querySelectorAll(`[data-report-wrap="${id}"]`).forEach(node => node.insertAdjacentHTML('afterbegin', '<p class="gd-msg is-ok">✓ ส่งให้ GA แล้ว คำตอบจะขึ้นตรงนี้</p>'));
        } catch (error) { msg(note, error.message, 'bad'); send.disabled = false; }
    });
    document.addEventListener('change', event => {
        const pick = event.target.closest('[data-report-event]');
        if (!pick) return;
        const hint = pick.closest('.gd-report-form').querySelector('[data-report-hint]');
        const found = careEvents().find(e => e.key === pick.value);
        msg(pick.closest('.gd-report-form').querySelector('[data-report-msg]'), '');
        hint.textContent = found ? `👉 ${found.hint}` : '';
        hint.hidden = !found;
    });
    async function loadMine(silent = false) {
        const box = $('gdMine');
        if (!silent) box.innerHTML = '<p class="gd-empty">กำลังโหลด…</p>';
        try {
            const { records } = await call('/mine');
            if (silent) {
                if (mineSig(records) === mineSig(state.mine)) return;
                if (reportBusy(box)) return;
                if ([...box.querySelectorAll('[data-more-files]')].some(i => i.files?.length) || box.querySelector('.gd-more [data-more-msg]:not(:empty)')) return;
            }
            state.mine = records;
            { const hb = $('gdCaseHistory'); if (hb && state.careCases) { const opened = new Set([...hb.querySelectorAll('details[open]')].map(el => el.dataset.insuranceCase)); hb.innerHTML = caseHistoryHtml(state.careCases); hb.querySelectorAll('details').forEach(el => { el.open = opened.has(el.dataset.insuranceCase); }); } }
            renderBadges();
            renderAlerts();
            const icon = key => state.config.forms.find(f => f.key === key)?.icon || '📄';
            // รายการแจ้งเข้ารักษาที่ส่งบิลแล้ว → ให้บิลเป็นตัวแสดงสถานะ (ไม่ให้สถานะซ้ำซ้อน/ขัดกัน)
            const billedAway = r => r.type === 'treatment' && r.status === 'billed' && records.some(m => m.type === 'medical' && Number(m.fields?.__fromTreatment) === r.id);
            const shownRecords = records.filter(r => !billedAway(r));
            const finished = r => r.closed_at_stage || ['done', 'refunded', 'cancelled'].includes(r.status);
            const itemHtml = r => {
                const slips = r.files.filter(f => f.field === 'refund_slip');
                const form = state.config.forms.find(f => f.key === r.type);
                const fileFields = (form?.fields || []).filter(f => f.type === 'files');
                // GA ขอเอกสารเพิ่ม → แนบไฟล์เพิ่มในรายการเดิม แล้วส่งกลับให้ตรวจ
                const askedFields = new Set([...(r.requested_docs || []).map(d => d.field).filter(Boolean), ...fileFields.filter(f => (r.missing_docs || []).includes(f.label)).map(f => f.name)]);
                const orderedFields = [...fileFields.filter(f => askedFields.has(f.name)), ...fileFields.filter(f => !askedFields.has(f.name))];
                const needItems = [...new Set([...(r.requested_docs || []).map(d => d.label), ...(r.missing_docs || [])])];
                const needBanner = ['rejected', 'partial'].includes(r.status) ? `<div class="gd-need-docs">⚠️ <b>${r.status === 'partial' ? 'ยังส่งเอกสารไม่ครบ — ต้องส่งเพิ่ม' : 'GA ขอเอกสารเพิ่ม — ต้องส่งเพิ่ม'}</b>${needItems.length ? `<ul>${needItems.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : (r.admin_note ? `<p>${esc(r.admin_note)}</p>` : '')}<small>เลือกหัวข้อเอกสารด้านล่าง แนบไฟล์ แล้วกด "${r.status === 'partial' ? 'ส่งเอกสารครบแล้ว — ให้ GA ตรวจ' : 'ส่งกลับให้ GA ตรวจ'}" (ใช้เคสเดิม ไม่ต้องเริ่มใหม่)</small></div>` : '';
                const settle = r.type === 'medical' && r.settlement ? `<div class="gd-settle"><b>📊 สรุปยอดเบิก</b> ขอเบิก <b>${money(r.settlement.requested)}</b> บาท · อนุมัติจริง <b>${money(r.settlement.approved)}</b> บาท${r.settlement.approved < r.settlement.requested ? ` · ส่วนต่าง <b class="gd-settle-diff">${money(r.settlement.requested - r.settlement.approved)}</b> บาท${r.settlement.reason ? ` (${esc(r.settlement.reason)})` : ''}` : ''} · วงเงิน${/^IPD/.test(String(r.fields?.treat_type || '')) ? ' IPD' : ' OPD'}คงเหลือ <b data-settle-limit="${/^IPD/.test(String(r.fields?.treat_type || '')) ? 'ipd' : 'opd'}">กำลังโหลด…</b></div>` : '';
                const more = ['rejected', 'partial'].includes(r.status) && fileFields.length ? `<div class="gd-more" data-more="${r.id}">
                    <b>＋ ส่งเอกสารเพิ่ม</b>
                    <select data-more-field>${orderedFields.map(f => `<option value="${esc(f.name)}">${esc(f.label)}${askedFields.has(f.name) ? ' (ต้องส่ง)' : ''}</option>`).join('')}</select>
                    <label class="gd-pick">＋ เลือกรูป / PDF<input type="file" accept="image/*,application/pdf" multiple data-more-files></label>
                    <small data-more-msg></small>
                    <button type="button" class="gd-btn gd-btn-primary gd-btn-sm" data-resubmit="${r.id}">${r.status === 'partial' ? 'ส่งเอกสารครบแล้ว — ให้ GA ตรวจ' : 'ส่งกลับให้ GA ตรวจ'}</button>
                </div>` : '';
                return `<div class="gd-item" data-rec="${r.id}">
                    <span class="gd-item-icon">${esc(icon(r.type))}</span>
                    <div><b>${esc(r.type_title)}${r.case_label ? ` · เคส #${esc(r.case_label)}` : ''}${continueTag(r)}</b><small>เลขที่ ${r.id} · ส่งเมื่อ ${esc(when(r.submitted_at))} · ไฟล์แนบ ${r.files.length - slips.length}</small>
                        ${needBanner}${settle}
                        ${r.admin_note && !needBanner ? `<span class="gd-note">GA: ${esc(r.admin_note)}</span>` : ''}
                        ${r.type === 'treatment' && !['billed', 'deleted', 'rejected', 'cancelled'].includes(r.status) ? (r.case_id ? `<button type="button" class="gd-btn gd-btn-primary gd-btn-sm gd-bill" data-bill-from="${r.id}">📤 รักษาเสร็จ / ส่งบิล (เคส #${esc(r.case_label || r.case_id)})</button>` : '<span class="gd-pill is-pending">รอ GA เปิดเคสก่อน จึงบันทึกค่ารักษาได้</span>') : ''}
                        ${r.type === 'treatment' && ['pending', 'received', 'waiting'].includes(r.status) ? `<button type="button" class="gd-btn gd-btn-sm gd-btn-danger" data-cancel-case="${r.id}">🚫 ยกเลิกเคส</button>` : ''}
                        ${r.type === 'medical' && (r.follow_ups || []).length ? `<span class="gd-note">🔁 เคสต่อเนื่อง: ${r.follow_ups.map(f => `#${esc(f.label)} (${f.status === 'billed' ? 'ส่งบิลแล้ว' : f.status === 'cancelled' ? 'ยกเลิก' : 'รอส่งบิลรอบนี้'})`).join(' · ')} — เคสหลักยังไม่ปิดจนนัดครั้งสุดท้ายเสร็จ</span>` : ''}
                        ${form?.single && canEditRec(r) ? `<button type="button" class="gd-btn gd-btn-sm" data-open-box="${esc(r.type)}">✏️ แก้ไข / เพิ่มรูป</button>` : ''}
                        ${slips.length ? `<span class="gd-slips">${slips.map(f => `<button type="button" class="gd-btn gd-btn-sm" data-own-file="${r.id}/${f.n}" data-mime="${esc(f.mime)}">🧾 ดูสลิปโอนเงินคืน${slips.length > 1 ? ` ${f.index}` : ''}</button>`).join('')}</span>` : ''}
                        ${more}${reportHtml(r)}</div>
                    <span class="gd-pill is-${esc(r.status)}${gaStatus(r) ? ' is-ga' : ''}">${esc(gaStatus(r) || r.stage_label || r.status_label)}</span>
                </div>`;
            };
            const activeRecords = shownRecords.filter(r => !finished(r)), doneRecords = shownRecords.filter(finished);
            const wasOpen = box.querySelector('details.gd-finished')?.open ?? doneRecords.some(r => (r.fields?.__reports || []).some(x => !x.reply));
            const afterRender = () => fillSettleLimits();
            box.innerHTML = shownRecords.length ? (activeRecords.map(itemHtml).join('') || '<p class="gd-empty">ไม่มีรายการที่กำลังดำเนินการ ✓</p>')
                + (doneRecords.length ? `<details class="gd-finished"${wasOpen ? ' open' : ''}><summary>✅ ประวัติที่เสร็จสิ้น / ยกเลิก (${doneRecords.length})</summary>${doneRecords.map(itemHtml).join('')}</details>` : '')
                : '<p class="gd-empty">ยังไม่มีรายการที่ส่ง</p>';
            afterRender();
        } catch (error) { box.innerHTML = `<p class="gd-empty">${esc(error.message)}</p>`; }
    }

    // ไฟล์ของรายการตัวเอง (สลิปโอนคืน) — ต้องส่ง token จึงดึงเป็น blob แล้วแสดงในหน้าเดียวกัน
    async function openOwnFile(ref, mime) {
        const [id, n] = ref.split('/');
        const response = await fetch(`${API}/file/${id}/${n}`, { headers: { Authorization: `Bearer ${state.session?.token || ''}` } });
        if (!response.ok) throw new Error('เปิดไฟล์ไม่ได้');
        const url = URL.createObjectURL(await response.blob());
        if (!/^image\//.test(mime)) { window.open(url, '_blank'); return; }
        const box = document.createElement('div');
        box.className = 'gd-viewer';
        box.innerHTML = `<img src="${url}" alt="สลิปโอนเงินคืน"><button type="button" aria-label="ปิด">×</button>`;
        box.addEventListener('click', event => { if (event.target.tagName !== 'IMG') box.remove(); });
        box.querySelector('img').addEventListener('click', event => event.target.classList.toggle('is-zoom'));
        document.body.append(box);
    }
    async function uploadMore(input) {
        const wrap = input.closest('[data-more]');
        const note = wrap.querySelector('[data-more-msg]');
        const files = [...input.files];
        input.disabled = true;
        try {
            // อ่านค่าก่อนเริ่มรอหลังบ้าน: ระหว่างอัปโหลดหน้ารายการอาจถูกวาดใหม่จนช่องหาย
            const id = Number(wrap.dataset.more), field = wrap.querySelector('[data-more-field]')?.value || '';
            for (let i = 0; i < files.length; i++) {
                note.textContent = `กำลังอัปโหลด ${i + 1}/${files.length}…`;
                await call('/upload/more', { id, field, data: await toDataUrl(files[i]) });
            }
            wrap.dataset.added = String(Number(wrap.dataset.added || 0) + files.length);
            note.textContent = `✓ แนบเพิ่มแล้ว ${wrap.dataset.added} ไฟล์ — กด "ส่งกลับให้ GA ตรวจ" เมื่อครบ`;
        } catch (error) { note.textContent = `แนบไม่สำเร็จ: ${error.message}`; }
        finally { input.disabled = false; input.value = ''; }
    }
    document.addEventListener('change', event => { const input = event.target.closest('[data-more-files]'); if (input && input.files.length) uploadMore(input); });
    document.addEventListener('change', event => { const pick = event.target.closest('[data-cancel-pick]'); if (pick && pick.value) pick.closest('.gd-cancel-box').querySelector('[data-cancel-text]').value = pick.value; });
    document.addEventListener('click', async event => {
        const own = event.target.closest('[data-own-file]');
        if (own) { own.disabled = true; try { await openOwnFile(own.dataset.ownFile, own.dataset.mime); } catch (error) { alert(error.message); } finally { own.disabled = false; } return; }
        const continueCase = event.target.closest('[data-continue-case]');
        if (continueCase) return startContinue(continueCase.dataset.continueCase);
        if (event.target.closest('[data-continue-off]')) { state.continueCase = null; document.getElementById('gdContinueBanner')?.remove(); return; }
        const billInsurance = event.target.closest('[data-bill-insurance]');
        if (billInsurance) {
            const c = (state.careCases || []).find(x => String(x.caseId) === billInsurance.dataset.billInsurance);
            if (!c) return;
            openForm('medical');
            state.billFrom = null;
            state.billInsurance = String(c.caseId);
            const raw = String(c.date || '').trim();
            const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(raw), iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
            const date = dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : iso ? iso[0] : '';
            const preset = { case_ref: `เคส #${c.caseId}`, treat_date: date, hospital: c.hospital && c.hospital !== '-' ? c.hospital : '', symptom: c.symptoms && c.symptoms !== '-' ? c.symptoms : '' };
            Object.entries(preset).forEach(([name, value]) => {
                const input = $('gdFields').querySelector(`[name="${name}"]:not([type=radio])`);
                if (!input || !value) return;
                input.value = value;
                if (name !== 'case_ref') { input.readOnly = true; input.closest('.gd-field')?.classList.add('is-readonly'); }
            });
            $('gdInfo').insertAdjacentHTML('afterbegin', `<div class="gd-bill-case">🩺 บันทึกค่ารักษาของ <b>เคส #${esc(c.caseId)}</b> · ${esc(c.hospital || '-')} · ${esc(raw.split(/[ ,]/)[0] || '-')}<small>บิลนี้จะผูกกับเคสนี้เท่านั้น — ถ้ารักษาคนละครั้ง ให้กดบันทึกที่เคสของครั้งนั้น</small></div>`);
            refreshVisibility();
            return;
        }
        const bill = event.target.closest('[data-bill-from]');
        if (bill) {
            const r = (state.mine || []).find(x => x.id === Number(bill.dataset.billFrom));
            if (!r) return;
            openForm('medical');
            state.billFrom = r.id;
            state.billInsurance = null;
            const set = (name, value) => {
                if (!value) return;
                const radio = $('gdFields').querySelector(`input[type=radio][name="${name}"][value="${CSS.escape(value)}"]`);
                if (radio) radio.checked = true;
                const input = $('gdFields').querySelector(`[name="${name}"]:not([type=radio])`);
                if (input) input.value = value;
            };
            set('case_ref', r.case_id ? `เคส #${r.case_id} (แจ้งเลขที่ ${r.id})` : `แจ้งเลขที่ ${r.id}`);
            // ข้อมูลจากตอนแจ้งเข้ารักษา: แสดงให้เห็นแต่แก้ไม่ได้
            // บอกให้ชัดว่ากำลังบันทึกค่ารักษาของเคสไหน
            $('gdInfo').insertAdjacentHTML('afterbegin', `<div class="gd-bill-case">🩺 บันทึกค่ารักษาของ <b>เคส #${esc(r.case_label || r.case_id || '-')}</b>${Number(r.visit_no) > 1 ? ` (เคสต่อเนื่องครั้งที่ ${esc(r.visit_no)})` : ''} · ${esc(r.fields?.hospital || '-')} · ${esc(thDate(r.fields?.treat_date || ''))}<small>บิลนี้จะผูกกับเคสนี้เท่านั้น — ถ้ารักษาคนละครั้ง ให้กดบันทึกที่เคสของครั้งนั้น</small></div>`);
            ['treat_date', 'hospital', 'symptom'].forEach(k => {
                set(k, r.fields?.[k]);
                const input = $('gdFields').querySelector(`[name="${k}"]`);
                if (k === 'treat_date' && Number(r.visit_no) > 1) return;   // เคสต่อเนื่อง: วันนัดอาจเลื่อน ให้แก้วันที่รักษาจริงได้
                if (input && input.value) { input.readOnly = true; input.closest('.gd-field').classList.add('is-readonly'); }
            });
            refreshVisibility();
            return;
        }
        const walkInBtn = event.target.closest('[data-walk-in]');
        if (walkInBtn) {
            openForm('medical');
            state.billFrom = null;
            state.billInsurance = null;
            state.walkIn = true;
            $('gdInfo').insertAdjacentHTML('afterbegin', '<div class="gd-bill-case">🏥 <b>ส่งบิลย้อนหลัง (ไม่ได้แจ้งเปิดเคสไว้ก่อน)</b><small>กรอกข้อมูลการรักษาและแนบใบเสร็จ / ใบรับรองแพทย์ — GA จะเปิดเคสและปิดเคสให้ในขั้นตอนเดียว · ถ้ายังมีเอกสารไม่ครบกดปุ่ม "บันทึกเท่าที่มี" ได้</small></div>');
            return;
        }
        const needJump = event.target.closest('[data-need-docs]');
        if (needJump) { document.querySelector(`[data-rec="${CSS.escape(needJump.dataset.needDocs)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
        const cancelOpen = event.target.closest('[data-cancel-case]');
        if (cancelOpen) {
            const host = cancelOpen.closest('.gd-item');
            if (host.querySelector('.gd-cancel-box')) return host.querySelector('.gd-cancel-box').remove();
            host.querySelector('div').insertAdjacentHTML('beforeend', `<div class="gd-cancel-box" data-cancel-box="${esc(cancelOpen.dataset.cancelCase)}">
                <b>ยกเลิกเคสนี้?</b>
                <select data-cancel-pick><option value="">— เลือกเหตุผล —</option><option>ไม่ได้ไปรักษาแล้ว</option><option>อาการดีขึ้น ไม่ต้องไปหาหมอ</option><option>แจ้งผิด / แจ้งซ้ำ</option><option>เปลี่ยนสถานพยาบาล (จะแจ้งใหม่)</option></select>
                <input type="text" data-cancel-text maxlength="300" placeholder="หรือพิมพ์เหตุผลสั้นๆ">
                <small>ยกเลิกเองได้เฉพาะก่อนส่งบิล — ยกเลิกแล้ว GA จะเห็นทันทีและปุ่มส่งบิลจะหายไป</small>
                <button type="button" class="gd-btn gd-btn-sm gd-btn-danger" data-cancel-go>ยืนยันยกเลิก</button> <button type="button" class="gd-btn gd-btn-sm" data-cancel-close>ไม่ยกเลิก</button>
                <small class="gd-cancel-msg" data-cancel-msg></small></div>`);
            return;
        }
        const cancelPick = event.target.closest('[data-cancel-pick]');
        if (cancelPick) return;
        if (event.target.closest('[data-cancel-close]')) return event.target.closest('.gd-cancel-box').remove();
        const cancelGo = event.target.closest('[data-cancel-go]');
        if (cancelGo) {
            const boxEl = cancelGo.closest('.gd-cancel-box');
            const reason = (boxEl.querySelector('[data-cancel-text]').value || boxEl.querySelector('[data-cancel-pick]').value || '').trim();
            const msgEl = boxEl.querySelector('[data-cancel-msg]');
            if (reason.length < 3) { msgEl.textContent = 'กรุณาเลือกหรือพิมพ์เหตุผลที่ยกเลิก'; return; }
            cancelGo.disabled = true;
            try { await call('/cancel', { id: Number(boxEl.dataset.cancelBox), reason }); await loadMine(); if (typeof loadCaseHistory === 'function') loadCaseHistory(true); }
            catch (error) { msgEl.textContent = error.message; cancelGo.disabled = false; }
            return;
        }
        const resubmit = event.target.closest('[data-resubmit]');
        if (resubmit) {
            const wrap = resubmit.closest('[data-more]');
            if (!Number(wrap.dataset.added || 0) && !confirm('ยังไม่ได้แนบไฟล์เพิ่ม — ส่งกลับให้ GA ตรวจเลยไหม?')) return;
            resubmit.disabled = true;
            try { await call('/resubmit', { id: Number(resubmit.dataset.resubmit) }); loadMine(); }
            catch (error) { alert(error.message); resubmit.disabled = false; }
        }
    });

    // ---------------------------------------------------------------- แบบฟอร์ม
    const money = n => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });
    function limitCard(title, sub, limit, balance, color) {
        const used = balance === null ? null : Math.max(0, limit - balance);
        const pct = limit ? Math.min(100, Math.round((used || 0) / limit * 100)) : 0;
        return `<div class="gd-limit" style="--c:${color}"><div class="gd-limit-head"><b>${title}</b><small>${sub}</small></div>
            <div class="gd-limit-nums"><div><small>วงเงินตั้งต้น</small><b>${money(limit)}</b></div><div><small>ใช้ไป</small><b>${used === null ? '-' : money(used)}</b></div><div class="is-left"><small>คงเหลือ</small><b>${balance === null ? '-' : money(balance)}</b></div></div>
            <div class="gd-limit-bar"><i style="width:${pct}%"></i></div><small class="gd-limit-note">${balance !== null && balance < 1000 ? '⚠️ วงเงินเหลือน้อย' : `ใช้ไป ${pct}%`}</small></div>`;
    }
    async function renderCare() {
        const box = document.createElement('div');
        box.className = 'gd-care';
        box.innerHTML = '<p class="gd-empty">กำลังโหลดวงเงินและประวัติการรักษา…</p>';
        $('gdInfo').prepend(box);
        const cases = openCareCases();
        const casesHtml = cases.length ? `<section class="gd-care-section"><h3>🩺 เคสที่แจ้งไว้ (${cases.length}) — รักษาเสร็จแล้วกดบันทึกค่ารักษา</h3>
            ${cases.map(r => `<div class="gd-care-case"><div><b>${esc(r.fields?.hospital || '-')}</b><small>${esc(thDate(r.fields?.treat_date || ''))} ${esc(r.fields?.treat_time || '')} · ${esc(r.fields?.symptom || '')}</small>
                <small>เลขที่ ${r.id}${r.case_id ? ` · เคสประกัน #${esc(r.case_label || r.case_id)}` : ''}${continueTag(r)} · <span class="gd-pill is-${r.case_id ? 'received' : 'pending'}">${r.case_id ? 'GA เปิดเคสแล้ว' : 'รอ GA เปิดเคส'}</span></small>${r.case_id && r.admin_note ? `<small class="gd-ga-status">📣 GA: ${esc(r.admin_note)}</small>` : ''}</div>
                ${r.case_id ? `<button type="button" class="gd-btn gd-btn-primary gd-btn-sm" data-bill-from="${r.id}">📤 บันทึกค่ารักษา (เคส #${esc(r.case_label || r.case_id)})</button>` : '<button type="button" class="gd-btn gd-btn-sm" disabled title="รอ GA เปิดเคสกับประกันก่อน">รอ GA เปิดเคส</button>'}</div>`).join('')}</section>` : '';
        let summary = null;
        try { summary = (await call('/care')).summary; } catch (error) { box.innerHTML = casesHtml + `<p class="gd-empty">${esc(error.message)}</p>`; return; }
        if (!summary) { box.innerHTML = casesHtml + '<p class="gd-empty">ยังไม่พบข้อมูลวงเงินประกันของคุณ — กรุณาติดต่อ GA</p>'; return; }
        state.careCases = summary.cases;
        const history = summary.cases.length ? summary.cases.map(c => {
            const parts = [c.opd && `OPD ${money(c.opd)}`, c.dental && `ทันตกรรม (OPD) ${money(c.dental)}`, c.ipd && `IPD ${money(c.ipd)}`, c.other && `วงเงินอื่นๆ ${money(c.other)}`].filter(Boolean);
            return `<div class="gd-care-row"><div class="gd-care-main"><b>${esc(c.hospital || '-')}</b><small>เคส #${esc(c.caseId)} · ${esc(c.symptoms || '')}</small>
                <small class="gd-care-dates"><span>แจ้งเคส ${esc(String(c.reportedAt || '-').split(/[ ,]/)[0])}</span><span>วันที่รักษา ${esc(String(c.date || '-').split(/[ ,]/)[0])}</span><span>รักษาเสร็จ ${esc(c.closedAt ? String(c.closedAt).split(/[ ,]/)[0] : '—')}</span></small>
                <small class="gd-care-status">${esc(c.status || '')}</small></div>
                <div class="gd-care-amount"><b>${c.total ? `${money(c.total)} บาท` : '—'}</b><small>${esc(parts.join(' · ') || 'ยังไม่บันทึกยอด')}</small></div>
                ${c.docs.length ? `<div class="gd-care-docs">${c.docs.map(d => `<button type="button" class="gd-btn gd-btn-sm" data-care-doc="${esc(c.caseId)}/${d.n}">${d.label === 'ใบเสร็จ' ? '🧾' : '📎'} ${esc(d.label)}</button>`).join('')}</div>` : ''}${insuranceBillButton(c)}${continueButton(c)}</div>`;
        }).join('') : '<p class="gd-empty">ยังไม่มีประวัติการรักษา</p>';
        box.innerHTML = `
            <section class="gd-care-section"><h3>💳 วงเงินค่ารักษาพยาบาลของคุณ <small>Size ${esc(summary.size || '-')}</small></h3>
                <div class="gd-limits">${limitCard('ผู้ป่วยนอก (OPD)', 'รวมทันตกรรม / ทำฟัน', summary.opd.limit, summary.opd.balance, '#2563eb')}
                ${limitCard('ผู้ป่วยใน (IPD)', 'นอนโรงพยาบาล', summary.ipd.limit, summary.ipd.balance, '#7c3aed')}
                ${summary.other ? limitCard('วงเงินอื่นๆ', 'แยกจาก OPD / IPD', summary.other.limit, summary.other.balance, '#0d9488') : ''}</div>
                <p class="gd-limit-foot">ทันตกรรม / ทำฟัน หักจากวงเงิน OPD เท่านั้น · ค่ารักษาไม่เกิน 3,000 บาท สำรองจ่ายเองแล้วเบิกคืน</p></section>
            ${casesHtml}
            <section class="gd-care-section"><h3>📋 ประวัติการรักษา (${summary.cases.length} ครั้ง)</h3>${history}</section>
            <section class="gd-care-section gd-walkin"><h3>🏥 ไปรักษามาแล้วแต่ไม่ได้แจ้งเปิดเคสไว้ (ฉุกเฉิน / ลืมแจ้ง)</h3>
                <p>ส่งบิลย้อนหลังได้เลย GA จะเปิดเคสและตรวจสอบให้ในขั้นตอนเดียว</p>
                <button type="button" class="gd-btn gd-btn-primary gd-btn-sm" data-walk-in>📤 ส่งบิลย้อนหลัง</button></section>
            ${careHelpHtml()}
            <h3 class="gd-care-open">＋ แจ้งเปิดเคสก่อนไปรักษา</h3>`;
    }
    async function openCareDoc(ref) {
        const [caseId, n] = ref.split('/');
        const response = await fetch(`${API}/care/file/${encodeURIComponent(caseId)}/${n}`, { headers: { Authorization: `Bearer ${state.session?.token || ''}` } });
        if (!response.ok) throw new Error('เปิดเอกสารไม่ได้');
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        if (!/^image\//.test(blob.type)) { window.open(url, '_blank'); return; }
        const viewer = document.createElement('div');
        viewer.className = 'gd-viewer';
        viewer.innerHTML = `<img src="${url}" alt=""><button type="button" aria-label="ปิด">×</button>`;
        viewer.addEventListener('click', event => { if (event.target.tagName !== 'IMG') viewer.remove(); });
        viewer.querySelector('img').addEventListener('click', event => event.target.classList.toggle('is-zoom'));
        document.body.append(viewer);
    }
    document.addEventListener('click', async event => {
        const doc = event.target.closest('[data-care-doc]');
        if (!doc) return;
        doc.disabled = true;
        try { await openCareDoc(doc.dataset.careDoc); } catch (error) { alert(error.message); } finally { doc.disabled = false; }
    });

    function openForm(key, options = {}) {
        const form = menuItems().find(f => f.key === key);
        if (!form) return;
        state.walkIn = false;
        state.continueCase = null;
        if (key !== 'medical') { state.billFrom = null; state.billInsurance = null; }
        if (form.link) { location.href = form.link; return; }
        if (form.concept || form.box) return openBox(key);
        document.querySelector('.gd-submit').hidden = false;
        $('gdFields').hidden = false;
        state.form = form;
        state.files = {};
        $('gdFormTitle').textContent = form.short || form.title;
        $('gdFormHead').innerHTML = `<span class="gd-tile-icon" style="--c:${esc(form.color)}">${esc(form.icon)}</span><div><h2>${esc(form.title)}</h2><p>${esc(form.description)}</p></div>`;
        $('gdInfo').innerHTML = form.info ? `<div class="gd-info">${form.info.map(i => `<div><small>${esc(i.label)}</small>${i.link ? `<a href="${esc(i.link)}" target="_blank" rel="noopener">${esc(i.value)}</a>` : esc(i.value)}</div>`).join('')}</div>` : '';
        // งานที่ GA มอบหมายในหัวข้อนี้ แสดงไว้ด้านบนของฟอร์ม
        const boxTasks = state.tasks.filter(t => t.box === key);
        if (boxTasks.length) $('gdInfo').innerHTML += `<h3 class="gd-box-tasks">งานที่ได้รับมอบหมายในหัวข้อนี้</h3>${tasksHtml(boxTasks)}`;
        // มีงานในหัวข้อนี้ที่ยังไม่กดรับทราบ → ยังกรอกไม่ได้
        const mustAck = boxTasks.some(t => !t.acknowledged_at);
        if (mustAck) $('gdInfo').innerHTML += '<p class="gd-lock-note">🔒 กรุณากด "รับทราบและดำเนินการ" ที่งานด้านบนก่อน จึงจะกรอกข้อมูลและอัปโหลดเอกสารได้</p>';
        $('gdFields').innerHTML = form.fields.map(fieldHtml).join('');
        if (key === 'treatment' && !options.continueCase) renderCare();
        $('gdFields').classList.toggle('is-locked', mustAck);
        $('gdFields').querySelectorAll('input, select, textarea, button').forEach(el => { el.disabled = mustAck; });
        document.querySelector('.gd-submit').disabled = mustAck;
        form.fields.filter(f => f.type === 'files').forEach(f => { state.files[f.name] = []; });
        refreshVisibility();
        msg($('gdFormMsg'), '');
        $('gdProgress').hidden = true;
        state.editing = null;
        document.querySelector('.gd-submit').textContent = 'ส่งข้อมูล';
        { const showPartial = key === 'medical' && !mustAck; const pb = document.querySelector('.gd-submit-partial'); if (pb) pb.hidden = !showPartial; const ph = $('gdPartialHint'); if (ph) ph.hidden = !showPartial; }
        const own = form.single ? ownSingle(key) : null;
        if (own && !mustAck) enterEdit(form, own);
        show('gdForm');
        window.scrollTo(0, 0);
    }
    function openConcept(item) {
        state.form = null;
        $('gdFormTitle').textContent = item.short || item.title;
        $('gdFormHead').innerHTML = `<span class="gd-tile-icon" style="--c:${esc(item.color)}">${esc(item.icon)}</span><div><h2>${esc(item.title)}</h2><p>${esc(item.description)}</p></div>`;
        $('gdInfo').innerHTML = `<div class="gd-concept"><span class="gd-concept-badge">เตรียมระบบ · กำลังออกแบบ</span><h3>แนวคิด</h3><p>${esc(item.concept)}</p>
            <ul>${item.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`;
        $('gdFields').innerHTML = '';
        $('gdFields').hidden = true;
        document.querySelector('.gd-submit').hidden = true;
        $('gdProgress').hidden = true;
        msg($('gdFormMsg'), '');
        show('gdForm');
        window.scrollTo(0, 0);
    }
    function fieldHtml(f) {
        const label = `${esc(f.label)}${f.required ? ' <span class="gd-req">*</span>' : ''}`;
        const id = `gd_${f.name}`;
        const attrs = `id="${id}" name="${esc(f.name)}"${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ''}`;
        let input;
        if (f.type === 'textarea') input = `<textarea ${attrs}></textarea>`;
        else if (f.type === 'select') input = `<select ${attrs}><option value="">— เลือก —</option>${f.options.map(o => `<option>${esc(o)}</option>`).join('')}</select>`;
        else if (f.type === 'radio') return `<div class="gd-field" data-field="${esc(f.name)}"><span class="gd-label">${label}</span><div class="gd-choices">${f.options.map(o => `<label class="gd-choice"><input type="radio" name="${esc(f.name)}" value="${esc(o)}">${esc(o)}</label>`).join('')}</div></div>`;
        else if (f.type === 'files') return `<div class="gd-field" data-field="${esc(f.name)}"><span class="gd-label">${label}</span>
            <label class="gd-pick">＋ แนบไฟล์ <small>(รูปหรือ PDF${(f.max || 10) > 1 ? ` · ได้ถึง ${f.max || 10} ไฟล์` : ''})</small><input type="file" accept="image/*,application/pdf" ${(f.max || 10) > 1 ? 'multiple' : ''} data-files="${esc(f.name)}"></label>
            <div class="gd-thumbs" data-thumbs="${esc(f.name)}"></div></div>`;
        else if (f.type === 'number') input = `<input type="number" inputmode="decimal" min="0" step="0.01" ${attrs}>`;
        else input = `<input type="${f.type === 'tel' ? 'tel' : f.type === 'date' ? 'date' : f.type === 'time' ? 'time' : 'text'}" ${attrs}${f.maxDate ? ` max="${esc(f.maxDate)}"` : ''}>`;
        return `<div class="gd-field" data-field="${esc(f.name)}"><label for="${id}">${label}</label>${input}</div>`;
    }
    const values = () => {
        const out = {};
        new FormData($('gdFields')).forEach((value, key) => { if (typeof value === 'string') out[key] = value.trim(); });
        return out;
    };
    const isVisible = (f, v) => !f.hidden && (!f.showIf || v[f.showIf.name] === f.showIf.value);
    function refreshVisibility() {
        const v = values();
        state.form.fields.forEach(f => { $('gdFields').querySelector(`[data-field="${f.name}"]`).hidden = !isVisible(f, v); });
    }
    // ไฟล์ของงานที่ GA มอบหมาย (ช่องอัปโหลดตามที่ GA ตั้ง)
    $('gdInfo').addEventListener('change', event => {
        const input = event.target.closest('input[data-task-slot]');
        if (!input) return;
        const slot = input.dataset.taskSlot;
        const list = state.taskFiles[slot] ||= [];
        const def = (state.task.uploads || []).find(u => u.id === slot);
        for (const file of input.files) {
            if (def.type === 'pdf' ? file.type !== 'application/pdf' : !file.type.startsWith('image/')) { msg($('gdFormMsg'), `"${def.label}" ต้องเป็น${def.type === 'pdf' ? 'ไฟล์ PDF' : 'รูปภาพ'}`, 'bad'); continue; }
            list.push({ file, url: file.type.startsWith('image/') ? URL.createObjectURL(file) : '' });
        }
        input.value = '';
        const box = $('gdInfo').querySelector(`[data-task-thumbs="${slot}"]`);
        box.replaceChildren(...list.map((item, i) => {
            const div = document.createElement('div');
            div.className = 'gd-thumb';
            if (item.url) div.append(Object.assign(document.createElement('img'), { src: item.url, alt: '' }));
            else div.textContent = `📄 ${item.file.name}`;
            const remove = Object.assign(document.createElement('button'), { type: 'button', textContent: '×', title: 'ลบไฟล์นี้' });
            remove.onclick = () => { list.splice(i, 1); input.dispatchEvent(new Event('change', { bubbles: true })); };
            div.append(remove);
            return div;
        }));
    });
    $('gdInfo').addEventListener('click', event => { const d = event.target.closest('[data-task-draft]'); if (d && state.task) { event.preventDefault(); const form = d.closest('form'); if (form) submitTask(form, true); } });
    $('gdInfo').addEventListener('submit', event => { if (event.target.id === 'gdTaskForm') { event.preventDefault(); submitTask(event.target); } });
    $('gdFields').addEventListener('change', event => {
        const input = event.target.closest('input[data-files]');
        if (!input) return refreshVisibility();
        const field = state.form.fields.find(f => f.name === input.dataset.files);
        const list = state.files[field.name];
        for (const file of input.files) {
            if (!/^image\/|^application\/pdf$/.test(file.type)) continue;
            if (list.length >= (field.max || 10)) { msg($('gdFormMsg'), `"${field.label}" แนบได้ไม่เกิน ${field.max || 10} ไฟล์`, 'bad'); break; }
            list.push({ file, url: file.type.startsWith('image/') ? URL.createObjectURL(file) : '' });
        }
        input.value = '';
        renderThumbs(field.name);
    });
    function renderThumbs(name) {
        const box = $('gdFields').querySelector(`[data-thumbs="${name}"]`);
        box.replaceChildren(...state.files[name].map((item, i) => {
            const div = document.createElement('div');
            div.className = 'gd-thumb';
            if (item.url) div.append(Object.assign(document.createElement('img'), { src: item.url, alt: '' }));
            else div.textContent = `📄 ${item.file.name}`;
            const remove = Object.assign(document.createElement('button'), { type: 'button', textContent: '×', title: 'ลบไฟล์นี้' });
            remove.onclick = () => { if (item.url) URL.revokeObjectURL(item.url); state.files[name].splice(i, 1); renderThumbs(name); };
            div.append(remove);
            return div;
        }));
    }

    // รูปย่อด้านยาวไม่เกิน 1800px (JPEG) · PDF ส่งตามเดิม (ไม่เกิน 8 MB)
    function toDataUrl(file) {
        if (file.type === 'application/pdf') {
            if (file.size > 8 * 1024 * 1024) return Promise.reject(new Error(`ไฟล์ ${file.name} ใหญ่เกิน 8 MB`));
            return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(new Error(`อ่านไฟล์ ${file.name} ไม่ได้`)); r.readAsDataURL(file); });
        }
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                const scale = Math.min(1, 1800 / Math.max(img.width, img.height));
                const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                URL.revokeObjectURL(url);
                resolve(canvas.toDataURL('image/jpeg', 0.85));
            };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`เปิดรูป ${file.name} ไม่ได้`)); };
            img.src = url;
        });
    }


    // ---------------------------------------------------------------- กล่องที่ส่งได้รายการเดียว: เปิดรายการเดิมพร้อมข้อมูล → แก้ไข / เพิ่ม-ลบรูป (ไม่สร้างรายการใหม่)
    const DEAD_STATUS = ['draft', 'deleted', 'cancelled'];
    const EDITABLE_STATUS = ['pending', 'rejected', 'approved'];
    const ownSingle = key => (state.mine || []).filter(r => r.type === key && !DEAD_STATUS.includes(r.status)).sort((a, b) => a.id - b.id)[0] || null;
    const canEditRec = r => EDITABLE_STATUS.includes(r.status) && !r.closed_at;
    async function ownBlobUrl(ref) {
        const response = await fetch(`${API}/file/${ref}`, { headers: { Authorization: `Bearer ${state.session?.token || ''}` } });
        if (!response.ok) throw new Error('เปิดไฟล์ไม่ได้');
        return URL.createObjectURL(await response.blob());
    }
    function renderExisting(form, rec) {
        const editable = canEditRec(rec);
        form.fields.filter(f => f.type === 'files').forEach(f => {
            const holder = $('gdFields').querySelector(`[data-field="${f.name}"]`);
            if (!holder) return;
            let box = holder.querySelector('.gd-existing');
            if (!box) { box = document.createElement('div'); box.className = 'gd-existing'; holder.querySelector('.gd-label').after(box); }
            const files = rec.files.filter(x => x.field === f.name);
            box.innerHTML = files.length ? `<small>ไฟล์ที่ส่งไว้แล้ว (${files.length})</small><div class="gd-thumbs">${files.map(x => `<div class="gd-thumb" data-existing-file="${rec.id}/${x.n}" data-mime="${esc(x.mime)}">${/^image\//.test(x.mime) ? '<img alt="" data-ex-img>' : '📄 PDF'}<button type="button" data-ex-open title="ดูขยาย" style="right:34px">🔍</button>${editable ? `<button type="button" data-ex-del="${x.n}" title="เอาไฟล์นี้ออก">×</button>` : ''}</div>`).join('')}</div>` : '<small class="gd-ex-none">ยังไม่มีไฟล์</small>';
            box.querySelectorAll('[data-existing-file]').forEach(div => {
                const img = div.querySelector('[data-ex-img]');
                if (img) ownBlobUrl(div.dataset.existingFile).then(url => { img.src = url; }).catch(() => { div.append('เปิดไม่ได้'); });
            });
        });
    }
    function enterEdit(form, rec) {
        state.editing = rec.id;
        state.editRec = rec;
        const editable = canEditRec(rec);
        $('gdInfo').insertAdjacentHTML('afterbegin', `<div class="gd-bill-case gd-edit-banner"><b>✏️ คุณส่งรายการนี้แล้ว (เลขที่ ${esc(rec.id)})</b> — ${editable ? 'แก้ไขข้อมูล หรือเพิ่ม/ลบรูปได้ที่นี่ ระบบจะไม่สร้างรายการใหม่' : 'ส่งต่อให้ประกัน/เสร็จสิ้นแล้ว แก้ไขไม่ได้ — ติดต่อ GA หากต้องการเปลี่ยนแปลง'}<small>สถานะตอนนี้: ${esc(gaStatus(rec) || rec.stage_label || rec.status_label)}${rec.status !== 'pending' && editable ? ' · เมื่อแก้ไขแล้ว GA จะตรวจอีกครั้ง' : ''}</small></div>`);
        Object.entries(rec.fields || {}).forEach(([name, value]) => {
            if (name.startsWith('__') || value === '' || value == null) return;
            const radio = $('gdFields').querySelector(`input[type=radio][name="${name}"][value="${CSS.escape(String(value))}"]`);
            if (radio) { radio.checked = true; return; }
            const input = $('gdFields').querySelector(`[name="${name}"]:not([type=radio])`);
            if (input) input.value = value;
        });
        renderExisting(form, rec);
        refreshVisibility();
        const submitBtn = document.querySelector('.gd-submit');
        submitBtn.textContent = '💾 บันทึกการแก้ไข';
        submitBtn.disabled = !editable;
        if (!editable) $('gdFields').querySelectorAll('input, select, textarea, button').forEach(el => { el.disabled = true; });
    }
    async function submitEdit(button) {
        const form = state.form, rec = state.editRec;
        const v = values();
        const have = f => rec.files.filter(x => x.field === f.name).length + (state.files[f.name] || []).length;
        for (const f of form.fields) {
            if (!f.required || !isVisible(f, v)) continue;
            if (f.type === 'files' ? !have(f) : !v[f.name]) return msg($('gdFormMsg'), `กรุณา${f.type === 'files' ? 'แนบ' : 'กรอก'} "${f.label}"`, 'bad');
        }
        const uploads = form.fields.filter(f => f.type === 'files' && isVisible(f, v)).flatMap(f => (state.files[f.name] || []).map(item => ({ field: f.name, file: item.file })));
        const adding = {}; uploads.forEach(u => { adding[u.field] = (adding[u.field] || 0) + 1; });
        button.disabled = true;
        const bar = $('gdProgress'); bar.hidden = false;
        const step = pct => { bar.firstElementChild.style.width = `${pct}%`; };
        try {
            msg($('gdFormMsg'), 'กำลังบันทึกการแก้ไข…'); step(10);
            await call('/update', { id: rec.id, fields: v, adding });
            for (let i = 0; i < uploads.length; i++) {
                msg($('gdFormMsg'), `กำลังอัปโหลดไฟล์ ${i + 1}/${uploads.length}…`);
                step(20 + Math.round(i / uploads.length * 75));
                await call('/upload/more', { id: rec.id, field: uploads[i].field, data: await toDataUrl(uploads[i].file) });
            }
            state.editing = null;
            loadCaseHistory(true);
            loadMine();
            $('gdDoneText').textContent = `${form.title} · เลขที่ ${rec.id} — บันทึกการแก้ไขแล้ว GA จะตรวจสอบอีกครั้งในหน้า "รายการที่ฉันส่ง"`;
            show('gdDone');
            window.scrollTo(0, 0);
        } catch (error) {
            msg($('gdFormMsg'), `บันทึกไม่สำเร็จ: ${error.message}`, 'bad');
            bar.hidden = true;
        } finally { button.disabled = false; }
    }
    document.addEventListener('click', async event => {
        const open = event.target.closest('[data-ex-open]');
        if (open) { const holder = open.closest('[data-existing-file]'); try { await openOwnFile(holder.dataset.existingFile, holder.dataset.mime); } catch (error) { alert(error.message); } return; }
        const del = event.target.closest('[data-ex-del]');
        if (del && state.editRec) {
            if (!confirm('เอาไฟล์นี้ออกจากรายการ?')) return;
            del.disabled = true;
            try {
                const { record } = await call('/upload/remove', { id: state.editRec.id, n: Number(del.dataset.exDel) });
                state.editRec = record;
                const at = (state.mine || []).findIndex(r => r.id === record.id);
                if (at >= 0) state.mine[at] = record;
                renderExisting(state.form, record);
                msg($('gdFormMsg'), '✓ เอาไฟล์ออกแล้ว', 'ok');
            } catch (error) { msg($('gdFormMsg'), error.message, 'bad'); del.disabled = false; }
        }
    });

    async function submit(button, partial = false) {
        if (state.editing) return submitEdit(button);
        const form = state.form;
        const v = values();
        // ตรวจเบื้องต้นที่หน้าเว็บ (หลังบ้านตรวจซ้ำอีกรอบ)
        for (const f of form.fields) {
            if (!f.required || !isVisible(f, v)) continue;
            if (partial && f.type === 'files') continue;   // บันทึกเท่าที่มี: ไฟล์ยังไม่ครบได้ (ข้อมูลในฟอร์มยังต้องครบ)
            if (f.type === 'files' ? !state.files[f.name].length : !v[f.name]) return msg($('gdFormMsg'), `กรุณา${f.type === 'files' ? 'แนบ' : 'กรอก'} "${f.label}"`, 'bad');
        }
        const uploads = form.fields.filter(f => f.type === 'files' && isVisible(f, v)).flatMap(f => state.files[f.name].map(item => ({ field: f.name, file: item.file })));
        if (partial && !uploads.length) return msg($('gdFormMsg'), 'กรุณาแนบไฟล์อย่างน้อย 1 ไฟล์ก่อนบันทึกเท่าที่มี', 'bad');
        if (form.atLeastOne && !uploads.length && !Object.values(v).some(Boolean)) return msg($('gdFormMsg'), 'กรุณากรอกข้อมูลอย่างน้อย 1 ช่อง', 'bad');
        button.disabled = true;
        let choice = {};
        if (form.key === 'treatment' && state.config.continuation) {
            msg($('gdFormMsg'), 'กำลังตรวจเคสเดิม…');
            choice = await askContinuation();
            msg($('gdFormMsg'), '');
            if (!choice || state.form !== form) { button.disabled = false; return; }
        }
        const bar = $('gdProgress');
        bar.hidden = false;
        const step = pct => { bar.firstElementChild.style.width = `${pct}%`; };
        try {
            msg($('gdFormMsg'), 'กำลังส่งข้อมูล…');
            step(5);
            const { id } = await call('/submit', { type: form.key, fields: v, ...choice });
            const fromCase = form.key === 'medical' ? state.billFrom : null;
            for (let i = 0; i < uploads.length; i++) {
                msg($('gdFormMsg'), `กำลังอัปโหลดไฟล์ ${i + 1}/${uploads.length}…`);
                step(10 + Math.round(i / uploads.length * 80));
                await call('/upload', { id, field: uploads[i].field, data: await toDataUrl(uploads[i].file) });
            }
            msg($('gdFormMsg'), 'กำลังยืนยันการส่ง…');
            step(95);
            const walkIn = form.key === 'medical' && !fromCase && !state.billInsurance && state.walkIn;
            await call('/finalize', { id, from_case: fromCase || undefined, from_insurance_case: form.key === 'medical' && !fromCase ? state.billInsurance || undefined : undefined, partial: partial || undefined, walk_in: walkIn || undefined });
            state.billFrom = null;
            state.billInsurance = null;
            state.walkIn = false;
            state.continueCase = null;
            loadCaseHistory(true);
            loadMine();
            $('gdDoneText').textContent = partial
                ? `${form.title} · เลขที่ ${id} — บันทึกเท่าที่มีแล้ว (สถานะ "ส่งเอกสารบางส่วน") กลับมาแนบเอกสารที่เหลือได้ที่ "รายการที่ฉันส่ง" แล้วกด "ส่งกลับให้ GA ตรวจ"`
                : `${form.title} · เลขที่ ${id}${choice.continue_case ? ` (เคสต่อเนื่องของ #${choice.continue_case})` : ''} — GA จะตรวจสอบและอัปเดตสถานะในหน้า "รายการที่ฉันส่ง"`;
            show('gdDone');
            window.scrollTo(0, 0);
        } catch (error) {
            msg($('gdFormMsg'), `ส่งไม่สำเร็จ: ${error.message}`, 'bad');
            bar.hidden = true;
            if (/ส่งซ้ำไม่ได้/.test(error.message) && form.single) { await loadMine(true).catch(() => {}); if (ownSingle(form.key)) openForm(form.key); }
        } finally { button.disabled = false; }
    }

    // ---------------------------------------------------------------- ช่องทางการติดต่อ (จอเล็ก: พับเก็บ กดเปิด/ปิด)
    function toggleContacts(open) {
        const on = open ?? !document.body.classList.contains('contacts-open');
        document.body.classList.toggle('contacts-open', on);
        $('gdContactToggle')?.setAttribute('aria-expanded', String(on));
    }
    $('gdContactToggle')?.addEventListener('click', event => { event.stopPropagation(); toggleContacts(); });
    document.addEventListener('click', async event => {
        if (document.body.classList.contains('contacts-open') && !event.target.closest('#gdContacts')) toggleContacts(false);
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') toggleContacts(false); });
    // โทรศัพท์: กดช่องทางไหน → แสดง QR Code ของช่องทางนั้น + ปุ่มเปิด LINE (คอมพิวเตอร์กดแล้วเปิด LINE ตรงเหมือนเดิม)
    const PHONE = window.matchMedia('(max-width: 760px)');
    let qrLib = null;
    const loadQr = () => qrLib ||= new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';
        s.onload = () => resolve(window.qrcode);
        s.onerror = () => { qrLib = null; reject(new Error('โหลด QR ไม่ได้')); };
        document.head.append(s);
    });
    document.addEventListener('click', async event => {
        const card = event.target.closest('.gd-contact');
        if (!card || !PHONE.matches) return;
        if (event.target.closest('[data-qr-open]')) return;   // ปุ่มเปิด LINE ในแผง QR
        event.preventDefault();
        const opened = card.nextElementSibling?.classList.contains('gd-contact-qr');
        document.querySelectorAll('.gd-contact-qr').forEach(n => n.remove());
        if (opened) return;
        const id = card.querySelector('code')?.textContent || '';
        const panel = document.createElement('div');
        panel.className = 'gd-contact-qr';
        panel.innerHTML = `<div class="gd-qr-img">กำลังสร้าง QR…</div><p>สแกนเพื่อเพิ่มเพื่อน <b>${esc(id)}</b></p><a class="gd-btn gd-btn-primary" data-qr-open href="${esc(card.href)}" target="_blank" rel="noopener">เปิด LINE ›</a>`;
        card.after(panel);
        try {
            const qrcode = await loadQr();
            const qr = qrcode(0, 'M');
            qr.addData(card.href);
            qr.make();
            panel.querySelector('.gd-qr-img').innerHTML = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
        } catch (error) { panel.querySelector('.gd-qr-img').textContent = error.message; }
    });

    // ---------------------------------------------------------------- ปุ่ม
    document.addEventListener('click', async event => {
        const gaNote = event.target.closest('[data-ga-note]');
        if (gaNote) {
            markNoteSeen(gaNote.dataset.gaNote);
            const rec = $('gdMine').querySelector(`[data-rec="${gaNote.dataset.gaNote.split('|')[0]}"]`) || $('gdMine');
            rec.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        const tile = event.target.closest('[data-open]');
        if (tile) return openForm(tile.dataset.open);
        const formButton = event.target.closest('[data-open-box]');
        if (formButton) { state.view = null; return openForm(formButton.dataset.openBox); }
        // แจ้งเตือน: มีงานใหม่งานเดียวในกล่อง → เปิดหน้างาน (ช่องกรอก/อัปโหลด) ทันที
        const alertBox = event.target.closest('[data-box]');
        if (alertBox) {
            const items = unread().filter(t => t.box === alertBox.dataset.box);
            return items.length === 1 ? goTask(items[0].id) : openBox(alertBox.dataset.box);
        }
        const editTask = event.target.closest('[data-task-edit]');
        if (editTask) return openTask(Number(editTask.dataset.taskEdit), true);
        const taskFile = event.target.closest('[data-task-file]');
        if (taskFile) {
            try {
                const response = await fetch(`${API}/tasks/${taskFile.dataset.taskFile.replace('/', '/file/')}`, { headers: { Authorization: `Bearer ${state.session?.token || ''}` } });
                if (!response.ok) throw new Error('เปิดไฟล์ไม่ได้ กรุณาลองใหม่');
                const blob = await response.blob(), url = URL.createObjectURL(blob);
                const link = document.createElement('a'); link.href = url; link.target = '_blank'; link.rel = 'noopener'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
            } catch (error) { msg($('gdFormMsg'), error.message, 'bad'); }
            return;
        }
        const addEntryButton = event.target.closest('[data-task-add]');
        if (addEntryButton) return addTravelEntry(addEntryButton);
        const taskButton = event.target.closest('[data-task]');
        if (taskButton) return goTask(taskButton.dataset.task);
        const button = event.target.closest('[data-action]');
        if (!button) return;
        const action = button.dataset.action;
        if (action === 'logout') logout();
        else if (action === 'back') {
            // จากหน้างาน → กลับไปกล่องของงานนั้น · จากกล่อง/ฟอร์ม → เมนูหลัก
            if (state.view?.task && !$('gdForm').hidden) { const box = state.view.box; state.view = null; openBox(box); }
            else { state.view = null; openHome(); }
        }
        else if (action === 'alerts') { openHome(); $('gdAlerts').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        else if (action === 'ack') ackTask(button);
        else if (action === 'reload-mine') { loadMine(); loadCaseHistory(); }
        else if (action === 'reload-cases') loadCaseHistory();
        else if (action === 'submit') submit(button);
        else if (action === 'submit-partial') submit(button, true);
    });

    // เปิดหน้าใหม่: ใช้เซสชันเดิมถ้ายังอยู่ · แจ้งถ้าระบบปิดรับ — ระหว่างนี้แสดงหน้าจอโหลด (gd-booting) แล้วค่อยเปิดหน้าที่ถูกต้องหน้าเดียว
    const booted = () => document.documentElement.classList.remove('gd-booting');
    (async () => {
        try {
            const config = await loadConfig();
            if (config.locked) msg($('gdLoginMsg'), 'ระบบปิดรับการเข้าสู่ระบบชั่วคราว', 'bad');
            const saved = store.get();
            if (saved?.token && !config.locked) { state.session = saved; openHome(); }
            booted();
            // แจ้งเตือนใหม่: ถามหลังบ้านทุก 15 วินาทีระหว่างเปิดหน้าไว้ และทันทีที่กลับมาที่หน้านี้
            const live = () => { if (!state.session) return; loadTasks(); if (!$('gdHome').hidden) { loadMine(true); loadCaseHistory(true); } };
            setInterval(() => { if (!document.hidden) live(); }, 15 * 1000);
            document.addEventListener('visibilitychange', () => { if (!document.hidden) live(); });
            window.addEventListener('focus', live);
        } catch (error) { msg($('gdLoginMsg'), error.message, 'bad'); booted(); }
    })();
})();
