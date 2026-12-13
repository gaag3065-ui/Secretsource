// หน้านำเข้าทรัพย์สินจาก Excel → /api/assets/import/preview (อ่านอย่างเดียว) แล้ว /commit (บันทึกเฉพาะกลุ่มที่เลือก)
(() => {
    const $ = id => document.getElementById(id);
    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const CATEGORIES = {
        new: 'ของใหม่', move: 'โยกย้าย', update: 'ผู้ถือ/สถานะเปลี่ยน', assign_code: 'ได้เลขจริงแทน TMP',
        similar: 'คล้ายของเดิม', differ: 'ข้อมูลไม่ตรง', stale: 'ในระบบใหม่กว่าไฟล์', review: 'ต้องตรวจเอง', invalid: 'ลงไม่ได้', repeat: 'ซ้ำในไฟล์', duplicate: 'ซ้ำทั้งหมด (ไม่ลง)'
    };
    const WRITABLE = ['new', 'move', 'update', 'assign_code', 'similar', 'differ', 'stale'];
    const OPT_IN = { similar: 'ลงของที่คล้ายเดิมเป็นรายการใหม่', differ: 'อัปเดตข้อมูลที่ไม่ตรงตามไฟล์', stale: 'ใช้ข้อมูลในไฟล์ทับที่ใหม่กว่า' };
    const MAX_SHOWN = 500, MAX_BYTES = 4 * 1024 * 1024;
    const state = { file: null, plan: null, filter: '', include: new Set(), busy: false, allowed: false };

    function status(text, kind = '') {
        $('aiStatus').textContent = text;
        $('aiStatus').className = `ai-status${kind ? ` is-${kind}` : ''}`;
    }
    async function api(path, body) {
        const response = await window.authFetch(`${window.APP_CONFIG.API_BASE_URL}${path}`, body
            ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
        if (response.status === 404) throw new Error('เครื่องหลังบ้านยังไม่ได้อัปเดต (รอสักครู่แล้วลองใหม่)');
        if (response.status === 413) throw new Error('ไฟล์ใหญ่เกินไป กรุณาแบ่งไฟล์');
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.success === false) throw new Error(data.message || `ทำรายการไม่สำเร็จ (${response.status})`);
        return data;
    }
    const toBase64 = file => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = () => reject(new Error('อ่านไฟล์ไม่ได้'));
        reader.readAsDataURL(file);
    });

    const selected = () => (state.plan?.items || []).filter(i => state.include.has(i.category)).length;
    function controls() {
        $('aiFile').disabled = !state.allowed || state.busy;
        $('aiCreateRooms').disabled = state.busy;
        $('aiPreview').disabled = !state.allowed || state.busy || !$('aiFile').files.length;
        const count = selected();
        $('aiCommit').disabled = state.busy || !count;
        $('aiCommit').textContent = count ? `บันทึกเข้าระบบ ${count} รายการ` : 'ไม่มีรายการให้บันทึก';
    }
    function reset() {
        state.plan = null;
        $('aiResult').hidden = true;
        controls();
    }

    function renderRows() {
        const items = state.plan.items.filter(i => !state.filter || i.category === state.filter);
        $('aiRows').innerHTML = items.slice(0, MAX_SHOWN).map(i => `<tr>
            <td>${esc(i.row)}</td><td>${esc(i.code || '-')}</td><td>${esc(i.name)}</td>
            <td><span class="ai-badge ai-badge-${esc(i.category)}">${esc(CATEGORIES[i.category] || i.category)}</span></td>
            <td>${esc(i.detail)}${(i.warnings || []).map(w => `<span class="ai-warning">⚠ ${esc(w)}</span>`).join('')}</td></tr>`).join('');
        $('aiMore').textContent = items.length > MAX_SHOWN ? `แสดง ${MAX_SHOWN} จาก ${items.length} รายการ` : '';
    }
    function render() {
        const { summary } = state.plan;
        const total = state.plan.items.length;
        const chip = (key, label, count) => `<button type="button" class="ai-btn${state.filter === key ? ' is-on' : ''}" data-category="${key}">${esc(label)} ${count}</button>`;
        $('aiSummary').innerHTML = chip('', 'ทั้งหมด', total) + Object.keys(CATEGORIES).filter(k => summary[k]).map(k => chip(k, CATEGORIES[k], summary[k])).join('');
        const writable = WRITABLE.filter(k => summary[k]);
        $('aiInclude').hidden = !writable.length;
        $('aiInclude').innerHTML = '<legend>สิ่งที่จะบันทึก</legend>' + writable.map(k =>
            `<label><input type="checkbox" value="${k}"${state.include.has(k) ? ' checked' : ''}> ${esc(OPT_IN[k] || CATEGORIES[k])} (${summary[k]})</label>`).join('');
        renderRows();
        $('aiResult').hidden = false;
    }

    const payload = () => ({ fileName: state.file.name, data: state.file.data, createRooms: $('aiCreateRooms').checked });
    async function loadPlan() {
        const plan = await api('/api/assets/import/preview', payload());
        state.plan = plan;
        state.filter = '';
        state.include = new Set(['new', 'move', 'update', 'assign_code']);
        render();
        return plan;
    }
    const allDuplicate = plan => plan.items.every(i => i.category === 'duplicate');
    // ลบไฟล์ได้ก็ต่อเมื่อทุกแถวกลายเป็น "ซ้ำทั้งหมด" แล้วเท่านั้น
    const leftover = plan => plan.items.filter(i => i.category !== 'duplicate').length;

    const skipped = plan => (plan.skippedSheets?.length ? ` · ไม่ได้อ่านแผ่นงาน: ${plan.skippedSheets.join(', ')} (ยังไม่ควรลบไฟล์)` : '');

    async function work(label, task) {
        state.busy = true;
        controls();
        status(label);
        try { await task(); }
        catch (error) { status(error.message, 'error'); }
        finally { state.busy = false; controls(); }
    }

    $('aiPreview').addEventListener('click', () => work('กำลังตรวจไฟล์...', async () => {
        const file = $('aiFile').files[0];
        if (file.size > MAX_BYTES) throw new Error('ไฟล์ใหญ่เกิน 4 MB กรุณาแบ่งไฟล์ หรือลบรูปในไฟล์ออก');
        state.file = { name: file.name, data: await toBase64(file) };
        const plan = await loadPlan();
        if (!allDuplicate(plan)) status('ตรวจแล้ว ยังไม่ได้บันทึก — ดูผลด้านล่างแล้วกดบันทึก' + skipped(plan));
        else if (skipped(plan)) status('รายการที่อ่านได้มีอยู่ในระบบครบแล้ว' + skipped(plan));
        else status('ทุกรายการในไฟล์มีอยู่ในระบบครบแล้ว ไม่ต้องลง — ลบไฟล์ได้เลย', 'done');
    }));
    $('aiCommit').addEventListener('click', () => {
        const count = selected();
        if (!count || !window.confirm(`บันทึกเข้าระบบ ${count} รายการ?`)) return;
        work('กำลังบันทึก...', async () => {
            const done = await api('/api/assets/import/commit', { ...payload(), include: [...state.include], token: state.plan.token });
            const plan = await loadPlan();
            state.include = new Set();   // กันกดบันทึกซ้ำโดยไม่ได้เลือกใหม่
            render();
            const rest = leftover(plan);
            const note = rest ? ` · ยังเหลือ ${rest} รายการที่ยังไม่ลง/ต้องตรวจ (ยังไม่ควรลบไฟล์)` : skipped(plan) || ' · ข้อมูลในไฟล์ลงครบแล้ว ลบไฟล์ได้';
            status(`บันทึกแล้ว ${done.written} รายการ${note}`, 'done');
        });
    });
    $('aiSummary').addEventListener('click', event => {
        const button = event.target.closest('button[data-category]');
        if (!button) return;
        state.filter = button.dataset.category;
        render();
    });
    $('aiInclude').addEventListener('change', event => {
        const box = event.target;
        if (box.checked) state.include.add(box.value); else state.include.delete(box.value);
        controls();
    });
    $('aiFile').addEventListener('change', () => { reset(); status($('aiFile').files.length ? 'กด "ตรวจไฟล์"' : 'เลือกไฟล์ Excel'); });
    $('aiCreateRooms').addEventListener('change', () => { if (state.plan) { reset(); status('กด "ตรวจไฟล์" อีกครั้ง'); } });

    (async () => {
        try {
            const data = await api('/api/session');
            if (data.csrfToken) sessionStorage.setItem('csrfToken', data.csrfToken);
            state.allowed = Boolean(data.permissions?.CreateAssets && data.permissions?.TransferAssets);
            status(state.allowed ? 'เลือกไฟล์ Excel' : 'บัญชีนี้ไม่มีสิทธิ์นำเข้า (ต้องมีสิทธิ์เพิ่มและโยกย้ายทรัพย์สิน)', state.allowed ? '' : 'error');
        } catch (error) {
            status(`กรุณาเข้าสู่ระบบจากหน้าหลักก่อน (${error.message})`, 'error');
        }
        controls();
    })();
})();
