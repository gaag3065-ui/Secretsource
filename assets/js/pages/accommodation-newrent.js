// ห้องเช่าใหม่ — เลือกจากรายงานตรวจสอบบ้านเช่าที่สร้างไว้ ("เช่าที่พักใหม่") แล้วติดตามเป็นผัง Flow chart 6 ขั้น
// ข้อมูลอยู่ที่หลังบ้าน /api/room-inspection/rentals · แสดงในหน้า "ตรวจสอบและตั้งเบิกมัดจำ" (ปุ่มอยู่ในแถบตัวกรองของ accommodation-flow.js)
(() => {
    const host = document.getElementById('newRentals');
    if (!host) return;
    const API = `${window.APP_CONFIG.API_BASE_URL}/api/room-inspection/rentals`;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    // ค่าที่มีเวลา = แปลงเป็นวันตามเวลาเครื่อง · ค่าเฉพาะวันที่ (YYYY-MM-DD) = ใช้ตามตัวอักษร
    const thDate = iso => { const d = new Date(String(iso).length === 10 ? `${iso}T00:00:00` : iso); return Number.isNaN(+d) ? '-' : `${d.getDate()} ${MONTHS[d.getMonth()]} ${String(d.getFullYear() + 543).slice(2)}`; };
    const FIELDS = [['floor', 'ชั้น'], ['roomType', 'ประเภทห้อง'], ['rentMonth', 'ค่าเช่าต่อเดือน', 'rentMonthUnit'], ['booking', 'ค่าจองมัดจำ', 'bookingUnit'], ['securityDeposit', 'ค่ามัดจำประกัน', 'securityDepositUnit'], ['advanceRent', 'ค่าเช่าล่วงหน้า', 'advanceRentUnit'], ['contractTerm', 'ระยะสัญญา', 'contractTermUnit'], ['availableDate', 'เข้าพักได้วันที่'], ['capacity', 'พักได้', 'capacityUnit'], ['broker', 'นายหน้า'], ['agentFee1', 'ค่าเอเย่นต์ 1', 'agentFee1Unit'], ['agentFee2', 'ค่าเอเย่นต์ 2', 'agentFee2Unit'], ['distanceMT', 'ระยะถึง MT (กม.)'], ['distanceOR', 'ระยะถึง OR (กม.)'], ['distanceMS', 'ระยะถึง Marina Square (กม.)'], ['bookingInspectDate', 'วันที่ตรวจก่อนวางมัดจำ']];
    const state = { steps: [], items: null, canEdit: false, error: '', stage: '', filter: 'all', query: '', pick: '' };

    const nameOf = item => [item.data?.building, item.data?.unit].filter(Boolean).join(' · ห้อง ') || 'ไม่ระบุชื่อ';
    const tracked = () => (state.items || []).filter(x => x.tracking && !x.tracking.removedAt);
    const matches = (item, query) => `${item.data?.building} ${item.data?.unit} ${item.data?.broker || ''}`.toLowerCase().includes(String(query || '').trim().toLowerCase());
    window.AccNewRent = {
        count: query => tracked().filter(x => matches(x, query)).length,
        total: () => tracked().length,
        canEdit: () => state.canEdit,
        pending: () => tracked().filter(x => !x.tracking.steps[x.tracking.steps.length - 1].date).length
    };

    // ---------------------------------------------------------------- หลังบ้าน
    async function call(path = '', method = 'GET', body) {
        const response = await window.authFetch(`${API}${path}`, { method, cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.success) throw new Error(data.message || (response.status === 404 ? 'หลังบ้านยังไม่อัปเดต — รอสักครู่แล้วลองใหม่' : 'ทำรายการไม่สำเร็จ'));
        if (data.item) state.items = state.items.map(x => x.id === data.item.id ? data.item : x);
        return data;
    }
    const changed = () => { render(); window.dispatchEvent(new CustomEvent('nr-data')); };
    async function load() {
        try {
            const data = await call();
            Object.assign(state, { steps: data.steps, items: data.items, canEdit: !!data.canEdit, error: '' });
        } catch (error) { state.error = error.message; }
        changed();
    }

    // ---------------------------------------------------------------- ผัง
    function boxes(item) {
        const steps = item.tracking.steps, next = steps.findIndex(s => !s.date);
        return steps.map((s, i) => {
            const files = s.files.filter(f => !f.removedAt).length;
            return `<li class="${s.date ? 'is-done' : i === next ? 'is-next' : ''}"><button type="button" data-nr-step="${i}" data-id="${esc(item.id)}">
                <b>${i + 1}. ${esc(state.steps[i])}</b>
                <span>${s.date ? esc(thDate(s.date)) : 'ยังไม่มีวันที่'}</span>
                ${s.note ? `<small>📝 ${esc(s.note)}</small>` : ''}
                <small>${files ? `📎 ${files} หลักฐาน` : '＋ แนบหลักฐาน'}</small></button></li>`;
        }).join('');
    }
    const dataList = item => FIELDS.filter(([k]) => String(item.data?.[k] ?? '').trim())
        .map(([k, label, unit]) => `<div><dt>${esc(label)}</dt><dd>${esc(item.data[k])} ${esc(unit ? item.data[unit] || '' : '')}</dd></div>`).join('');
    function card(item) {
        const done = item.tracking.steps.filter(s => s.date).length, total = item.tracking.steps.length;
        return `<article class="nr-card" data-nr-card="${esc(item.id)}">
            <header><div><h3>${esc(nameOf(item))}</h3><span class="nr-tag">ห้องเช่าใหม่ · ${done}/${total} ขั้น</span></div>
                ${state.canEdit ? `<button type="button" class="nr-remove" data-nr-remove="${esc(item.id)}">เอาออกจากการติดตาม</button>` : ''}</header>
            <div class="nr-chart"><span class="nr-pill">เริ่ม</span><ol>${boxes(item)}</ol><span class="nr-pill is-end">${done === total ? 'ครบแล้ว ✔' : 'จ่ายมัดจำจอง'}</span></div>
            <details data-key="data-${esc(item.id)}"><summary>ข้อมูลในรายงานตรวจสอบ (อัปเดต ${esc(thDate(item.reportAt))})</summary><dl>${dataList(item)}</dl></details>
            <details data-key="history-${esc(item.id)}"><summary>ประวัติ (${item.history.length})</summary><ul class="nr-history">${[...item.history].reverse().map(h => `<li>${esc(new Date(h.at).toLocaleString('th-TH'))} · ${esc(h.by)} · ${esc(h.what)}</li>`).join('')}</ul></details>
        </article>`;
    }
    function render() {
        const list = state.filter === 'all' ? tracked().filter(x => matches(x, state.query)) : [];   // ตัวกรองสถานะเป็นของยูนิตในทะเบียน
        const opened = [...host.querySelectorAll('details[open]')].map(d => d.dataset.key);
        host.hidden = state.stage !== 'sf-check' || (!list.length && !state.error);
        host.innerHTML = `${state.error ? `<p class="nr-error">โหลดรายการห้องเช่าใหม่ไม่ได้: ${esc(state.error)} <button type="button" data-nr-retry>ลองใหม่</button></p>` : ''}${list.map(card).join('')}`;
        host.querySelectorAll('details').forEach(d => { d.open = opened.includes(d.dataset.key); });
    }

    // ---------------------------------------------------------------- หน้าต่าง
    const dialog = Object.assign(document.createElement('dialog'), { className: 'fl-dialog nr-dialog' });
    document.body.append(dialog);
    const head = (title, sub) => `<header><div><h3>${esc(title)}</h3><p>${esc(sub)}</p></div><button type="button" class="fl-x" data-nr-close aria-label="ปิด">×</button></header>`;
    const showError = message => { const el = dialog.querySelector('[data-error]'); if (el) { el.textContent = message; el.hidden = !message; } };

    function pickerRows() {
        const q = state.pick.trim().toLowerCase();
        const items = (state.items || []).filter(x => `${x.data?.building} ${x.data?.unit} ${x.data?.broker || ''}`.toLowerCase().includes(q)).sort((a, b) => String(b.reportAt).localeCompare(String(a.reportAt)));
        if (!state.items?.length) return '<p class="fl-hint">ยังไม่มีรายงานที่บันทึกไว้ — กด “เช่าที่พักใหม่” กรอกแบบตรวจรับ (ต้องมีชื่อตึกพัก) แล้วกดดาวน์โหลด PDF บ้านหลังนั้นจะมาอยู่ในรายการนี้</p>';
        if (!items.length) return '<p class="fl-hint">ไม่พบบ้านที่ค้นหา</p>';
        return items.map(x => {
            const on = x.tracking && !x.tracking.removedAt;
            return `<li><div><b>${esc(nameOf(x))}</b><small>ตรวจ ${x.data?.bookingInspectDate ? esc(thDate(x.data.bookingInspectDate)) : '-'} · รายงานล่าสุด ${esc(thDate(x.reportAt))}${x.data?.rentMonth ? ` · ค่าเช่า ${esc(x.data.rentMonth)} ${esc(x.data.rentMonthUnit || '')}` : ''}</small></div>
                ${state.canEdit ? `<button type="button" data-nr-pick="${esc(x.id)}"${on ? ' disabled' : ''}>${on ? 'เพิ่มแล้ว' : x.tracking ? 'กู้คืน' : 'เลือก'}</button>` : ''}</li>`;
        }).join('');
    }
    async function openPicker() {
        state.pick = '';
        const draw = () => {
            dialog.innerHTML = `<div class="fl-form">${head('เพิ่มห้องเช่าใหม่', 'เลือกรายงานตรวจสอบของบ้านที่จะนำมาติดตาม')}
                <input type="search" data-nr-search value="${esc(state.pick)}" placeholder="ค้นหาชื่อตึก / ยูนิต / นายหน้า…" aria-label="ค้นหา">
                <p class="fl-error" data-error hidden></p><ul class="nr-pick">${state.items ? pickerRows() : '<li>กำลังโหลด…</li>'}</ul></div>`;
        };
        draw();
        if (!dialog.open) dialog.showModal();
        await load();
        if (!dialog.open || !dialog.querySelector('[data-nr-search]')) return;
        draw();
        if (state.error) { dialog.querySelector('.nr-pick').innerHTML = ''; showError(state.error); }
    }
    function openStep(id, n) {
        const item = state.items.find(x => x.id === id), step = item?.tracking?.steps[n];
        if (!step) return;
        const lock = state.canEdit ? '' : ' disabled';
        const files = step.files.map(f => `<li class="${f.removedAt ? 'is-gone' : ''}"><button type="button" data-nr-open="${esc(f.id)}">${esc(f.name)}</button>
            ${state.canEdit ? `<button type="button" data-nr-file="${esc(f.id)}" data-removed="${f.removedAt ? '' : '1'}">${f.removedAt ? 'กู้คืน' : 'เอาออก'}</button>` : ''}</li>`).join('');
        dialog.innerHTML = `<form class="fl-form" data-nr-form data-id="${esc(id)}" data-n="${n}">${head(state.steps[n], nameOf(item))}
            <label>วันที่<input type="date" name="date" value="${esc(step.date)}"${lock}></label>
            <label>หมายเหตุ<textarea name="note" rows="2" maxlength="400"${lock}>${esc(step.note)}</textarea></label>
            <section class="fl-evidence"><h4>📎 หลักฐาน</h4><ul class="nr-files">${files || '<li><small>ยังไม่มีหลักฐาน</small></li>'}</ul>
                ${state.canEdit ? '<label class="fl-upload">＋ แนบรูป / PDF<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple hidden data-nr-upload></label>' : ''}</section>
            <p class="fl-error" data-error hidden></p>
            <footer><span></span><span><button type="button" data-nr-close>ปิด</button>${state.canEdit ? '<button type="submit" class="fl-primary">บันทึก</button>' : ''}</span></footer></form>`;
        if (!dialog.open) dialog.showModal();
    }
    async function busy(fn) {
        const controls = [...dialog.querySelectorAll('button, input, textarea')].filter(el => !el.disabled);
        controls.forEach(el => { el.disabled = true; });
        showError('');
        try { await fn(); return true; }
        catch (error) { showError(error.message); return false; }
        finally { controls.forEach(el => { el.disabled = false; }); }
    }
    const readUrl = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('อ่านไฟล์ไม่ได้')); r.readAsDataURL(file); });
    // วาดหน้าต่างขั้นใหม่โดยเก็บวันที่/หมายเหตุที่พิมพ์ค้างไว้
    function redrawStep(form) {
        const date = form.elements.date.value, note = form.elements.note.value;
        openStep(form.dataset.id, Number(form.dataset.n));
        const next = dialog.querySelector('[data-nr-form]');
        next.elements.date.value = date; next.elements.note.value = note;
    }

    dialog.addEventListener('submit', async e => {
        e.preventDefault();
        const form = e.target, f = new FormData(form);
        const body = { date: String(f.get('date') || ''), note: String(f.get('note') || '') };
        if (await busy(() => call(`/${form.dataset.id}/steps/${form.dataset.n}`, 'PUT', body))) { dialog.close(); changed(); }
    });
    dialog.addEventListener('input', e => { if (e.target.matches('[data-nr-search]')) { state.pick = e.target.value; dialog.querySelector('.nr-pick').innerHTML = pickerRows(); } });
    dialog.addEventListener('change', async e => {
        if (!e.target.matches('[data-nr-upload]')) return;
        const form = e.target.closest('form'), files = [...e.target.files];
        e.target.value = '';
        let failed = '';
        for (const file of files) {
            const ok = await busy(async () => call(`/${form.dataset.id}/steps/${form.dataset.n}/files`, 'POST', { name: file.name, dataUrl: await readUrl(file) }));
            if (!ok) { failed = dialog.querySelector('[data-error]').textContent; break; }
        }
        redrawStep(form); showError(failed); changed();
    });
    dialog.addEventListener('click', async e => {
        if (e.target === dialog || e.target.closest('[data-nr-close]')) return dialog.close();
        const pick = e.target.closest('[data-nr-pick]');
        if (pick) {
            if (await busy(() => call(`/${pick.dataset.nrPick}/start`, 'POST'))) {
                dialog.close(); window.dispatchEvent(new CustomEvent('nr-picked')); changed();
                host.querySelector(`[data-nr-card="${pick.dataset.nrPick}"]`)?.scrollIntoView({ block: 'nearest' });
            }
            return;
        }
        const form = e.target.closest('[data-nr-form]');
        if (!form) return;
        const open = e.target.closest('[data-nr-open]'), toggle = e.target.closest('[data-nr-file]');
        if (open) {
            await busy(async () => {
                const response = await window.authFetch(`${API}/${form.dataset.id}/files/${open.dataset.nrOpen}`);
                if (!response.ok) throw new Error('เปิดไฟล์ไม่ได้');
                window.open(URL.createObjectURL(await response.blob()), '_blank');
            });
        } else if (toggle) {
            if (await busy(() => call(`/${form.dataset.id}/steps/${form.dataset.n}/files/${toggle.dataset.nrFile}`, 'PUT', { removed: toggle.dataset.removed === '1' }))) { redrawStep(form); changed(); }
        }
    });
    host.addEventListener('click', async e => {
        if (e.target.closest('[data-nr-retry]')) return load();
        const step = e.target.closest('[data-nr-step]');
        if (step) return openStep(step.dataset.id, Number(step.dataset.nrStep));
        const remove = e.target.closest('[data-nr-remove]');
        if (!remove || !confirm('เอาบ้านหลังนี้ออกจากการติดตาม? (ข้อมูลและหลักฐานยังอยู่ กู้คืนได้จากปุ่ม “เพิ่มห้องเช่าใหม่”)')) return;
        remove.disabled = true;
        try { await call(`/${remove.dataset.nrRemove}/remove`, 'POST'); changed(); }
        catch (error) { remove.disabled = false; alert(error.message); }
    });
    document.addEventListener('click', e => { if (e.target.closest('[data-nr-add]')) openPicker(); });
    window.addEventListener('fl-rendered', e => { state.stage = e.detail.stage; state.filter = e.detail.filter; state.query = e.detail.query; render(); });
    load();
})();
