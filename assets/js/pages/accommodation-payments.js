// จัดการรายงานทุกขั้นตอน (บิลที่พัก): ① ตั้งเบิก (PDF แยกตามบริษัท + ยืนยันตั้งเบิกพร้อมหลักฐาน) → ② รับเงิน (หลักฐาน + จัดก้อนตามจุดจ่าย) → ③ จ่าย + นำส่งหลักฐาน (ใบเสร็จ + ส่งแชท)
// ทำทีละหลายบิลจากหน้านี้ได้เลย (ไม่ต้องเข้าทีละบ้าน) · เงื่อนไขของแต่ละขั้น (วันที่ + รูปหลักฐาน + ติ๊กยืนยัน) ยังบังคับที่หลังบ้านเหมือนเดิม
// ทุกบิลย้อนกลับไปตั้งเบิกใหม่ได้ตลอด (ไม่ต้องโหลด PDF ซ้ำ) · สี: เขียว = ขั้นที่กำลังทำ · เหลือง = ขั้นที่ทำเสร็จแล้ว
(() => {
    const API = `${window.APP_CONFIG.API_BASE_URL}/api`;
    const PAY = '/accommodation-rooms/payments';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = n => Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const METHODS = { super: 'ซุปเปอร์มาเก็ต', condo: 'นิติบุคคล / นิติอาคาร', bank: 'ธนาคาร', other: 'อื่นๆ (ระบุหมายเหตุ)' };
    const STATUS = { requested: 'ตั้งเบิกแล้ว — รอรับเงิน', received: 'รับเงินแล้ว — รอจ่าย/นำส่ง', done: 'เสร็จสมบูรณ์' };
    const STEP = ['ตามบิล', 'ได้รับบิล+ลงเว็บ', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่าย+ส่งหลักฐานครบ'];
    const CIRC = ['①', '②', '③', '④', '⑤'];
    const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    const now = new Date(Date.now() + 7 * 3600 * 1000);
    const todayDmy = () => { const d = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10).split('-'); return `${d[2]}/${d[1]}/${d[0]}`; };
    const state = { tab: 'request', airOpen: false, airRows: [], pastOpen: false, pastMonth: '', pastQ: '', pastAll: [], cands: [], batches: [], itemRecords: {}, sel: new Set(), rows: new Map(), picks: new Set(), period: `${THAI_MONTHS[now.getUTCMonth()]} ${now.getUTCFullYear()}`, round: 'T.1', notes: '', payDate: '', batchId: '', dates: {}, recvIn: {}, bundle: {}, seenRq: new Set(), filter: 'all', q: '', busy: false, msg: '', bad: false, edits: new Map(), drafted: new Set(), topTouched: false };
    const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || '') ?? d; } catch { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ไม่มี storage */ } };
    // ---- บันทึกร่างอัตโนมัติ: ทุกครั้งที่พิมพ์/เลือก เก็บลงเครื่องทันทีและส่งขึ้นหลังบ้าน (accommodation-pay-sync.js) ให้ทุกเครื่องเห็นเหมือนกัน · สร้างชุดตั้งเบิกแล้วจึงล้างร่าง
    const DRAFT_KEY = 'pmDraft:v1', DRAFT_FIELDS = ['desc', 'company', 'amount', 'method', 'fee', 'place', 'bank', 'acctNo', 'acctName'];
    let draftTimer = null, draftDirty = false, sync = null;   // เขียนร่างเฉพาะเมื่อแท็บนี้แก้อะไรจริง (กันแท็บอื่นที่ไม่ได้แก้ไปเขียนทับ/ลบร่างของแท็บที่กำลังกรอก)
    const loadedDraft = (() => { const d = lsGet(DRAFT_KEY, null); return d && Date.now() - Number(d.at || 0) < 14 * 864e5 ? d : null; })();
    if (loadedDraft) {
        for (const [k, v] of Object.entries(loadedDraft.rows || {})) state.edits.set(k, v);
        (loadedDraft.sel || []).forEach(k => state.sel.add(k));
        if (loadedDraft.top) { Object.assign(state, loadedDraft.top); state.topTouched = true; }
        state.airOpen = !!loadedDraft.air; state.pastOpen = !!loadedDraft.past; state.pastMonth = loadedDraft.pastMonth || '';
    }
    function flushDraft() {
        clearTimeout(draftTimer); draftTimer = null;
        if (!draftDirty) return;
        draftDirty = false;
        const rows = Object.fromEntries([...state.edits.entries()].filter(([, v]) => v && Object.keys(v).length));
        const top = state.topTouched ? { period: state.period, round: state.round, payDate: state.payDate, notes: state.notes } : null;
        const base = sync ? sync.base() : loadedDraft?.base || null;
        if (!Object.keys(rows).length && !state.sel.size && !(top && (top.payDate || top.notes)) && !(base && sync?.has(base))) { try { localStorage.removeItem(DRAFT_KEY); } catch { /* ไม่มี storage */ } return; }
        lsSet(DRAFT_KEY, { at: Date.now(), top, sel: [...state.sel], rows, air: state.airOpen, past: state.pastOpen, pastMonth: state.pastMonth, base });
        sync?.soon();
    }
    const saveDraft = () => { draftDirty = true; clearTimeout(draftTimer); draftTimer = setTimeout(flushDraft, 200); };
    const commitDraft = () => { draftDirty = true; flushDraft(); };   // บันทึกทันที (ติ๊ก/เปิดปิดแผง/ปุ่มเลือกช่องทาง ฯลฯ)
    const noteEdit = (key, f, v) => { const e = state.edits.get(key) || {}; e[f] = v; state.edits.set(key, e); draftDirty = true; };
    function putRow(key, row) {   // ใส่รายการในตาราง + คืนค่าที่เคยพิมพ์ค้างไว้ (ถ้ามี)
        const d = state.edits.get(key);
        if (d && !state.drafted.has(key)) { state.drafted.add(key); Object.assign(row, d); }
        if (row.company) row.company = String(row.company).trim().toUpperCase();
        if (row.amount !== '' && row.amount != null) row.amount = roundUp(row.amount);   // ทุกยอดที่ขึ้นในตารางตั้งเบิกปัดขึ้นเป็นจำนวนเต็ม (รวมร่างเก่าที่ค้างเป็นทศนิยม)
        state.rows.set(key, row);
    }
    // ---- ข้อมูลช่องทางจ่ายที่เคยบันทึกของบ้านเดียวกัน (ให้กดเลือกแทนการกรอกใหม่ทุกรายการ)
    const sigOf = p => p.method === 'bank' ? `b|${p.bank}|${p.acctNo}|${p.acctName}` : p.method === 'condo' ? `c|${p.place}` : p.method === 'other' ? `o|${p.place}` : 's';
    function profilesOf(no) {
        const seen = new Map();
        const add = p => {
            if (!p || String(p.no) !== String(no)) return;
            if (p.method === 'bank' && !(String(p.bank || '').trim() && String(p.acctNo || '').trim() && String(p.acctName || '').trim())) return;
            if (p.method === 'condo' && !String(p.place || '').trim()) return;
            if (p.method === 'other' && !String(p.place || '').trim()) return;
            const m = p.method === 'bank' || p.method === 'condo' || p.method === 'other' ? p.method : 'super';
            const prof = { method: m, bank: p.bank || '', acctNo: p.acctNo || '', acctName: p.acctName || '', place: p.place || '', fee: p.fee ?? '', company: p.company || '' };
            if (!seen.has(sigOf(prof))) seen.set(sigOf(prof), prof);
        };
        [...state.batches].reverse().forEach(b => b.items.slice().reverse().forEach(add));   // ชุดล่าสุดก่อน
        state.rows.forEach(add);
        return [...seen.values()];
    }
    const profLabel = p => p.method === 'bank' ? `🏦 ${p.bank} · ${p.acctNo} · ${p.acctName}` : p.method === 'condo' ? `🏢 นิติ ${p.place}` : p.method === 'other' ? `📝 อื่นๆ ${p.place}` : '🛒 ซุปเปอร์มาเก็ต';

    document.head.insertAdjacentHTML('beforeend', `<style>
        .pm-dialog { width: min(1320px, 98vw); max-height: 96dvh; border: 0; border-radius: 16px; padding: 0; box-shadow: 0 24px 70px rgba(16,24,40,.3); }
        .pm-dialog::backdrop { background: rgba(16,24,40,.55); }
        .pm-wrap { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; padding: 16px 18px 18px; max-height: 96dvh; overflow: auto; font-size: 14px; }
        .pm-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; } .pm-top h2 { margin: 0; font-size: 20px; }
        .pm-tabs { display: flex; gap: 8px; flex-wrap: wrap; }
        .pm-tabs button { flex: 1 1 220px; border: 2px solid #d0d5dd; background: #fff; border-radius: 12px; padding: 10px 14px; font: inherit; font-weight: 700; cursor: pointer; text-align: left; }
        .pm-tabs button small { display: block; font-weight: 400; color: #667085; }
        .pm-tabs button.is-done { border-color: #facc15; background: #fef9c3; color: #713f12; }
        .pm-tabs button.is-on { border-color: #16a34a; background: #dcfce7; color: #14532d; box-shadow: 0 0 0 3px rgba(22,163,74,.2); }
        .pm-tabs button.is-on small { color: #166534; }
        .pm-card { border: 1px solid #e1e7ea; border-radius: 12px; padding: 12px 14px; background: #fff; }
        .pm-grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
        .pm-wrap label { display: grid; gap: 3px; font-size: 12.5px; color: #475467; font-weight: 600; }
        .pm-wrap input, .pm-wrap select, .pm-wrap textarea { font: inherit; font-size: 13.5px; padding: 6px 8px; border: 1px solid #d0d5dd; border-radius: 8px; min-width: 0; box-sizing: border-box; width: 100%; }
        .pm-wrap input[type=checkbox] { width: 18px; height: 18px; padding: 0; }
        .pm-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
        .pm-table th { background: #f4b26b; padding: 6px 6px; border: 1px solid #c9954f; font-size: 12.5px; text-align: center; position: sticky; top: 0; }
        .pm-table td { border: 1px solid #e1e7ea; padding: 4px 5px; vertical-align: top; } .pm-table td.n { text-align: right; white-space: nowrap; }
        .pm-table tr.co td { background: #fde6c8; font-weight: 700; } .pm-table tr.mo td { background: #dbeafe; color: #1e3a8a; font-weight: 700; border-top: 2px solid #60a5fa; } .pm-table tr.mo.is-past td { background: #fef3c7; color: #78350f; border-top-color: #f59e0b; } .pm-table tr.sub td { background: #fff3e0; font-weight: 700; text-align: right; } .pm-table tr.grand td { background: #f4b26b; font-weight: 800; text-align: right; }
        .pm-table input, .pm-table select { padding: 4px 6px; font-size: 12.5px; } .pm-bankbox { display: grid; gap: 4px; }
        .pm-btn { border: 1px solid #d0d5dd; background: #fff; border-radius: 10px; padding: 8px 14px; font: inherit; font-weight: 700; cursor: pointer; }
        .pm-btn.primary { background: #16a34a; color: #fff; border-color: #16a34a; } .pm-btn.air { background: #2563eb; color: #fff; border-color: #2563eb; } .pm-btn.warn { background: #fff7ed; border-color: #fdba74; color: #9a3412; } .pm-btn.sm { padding: 3px 9px; font-size: 12px; border-radius: 8px; } .pm-btn:disabled { opacity: .45; cursor: not-allowed; }
        .pm-msg { font-size: 13px; color: #087f74; min-height: 18px; } .pm-msg.bad { color: #b42318; font-weight: 700; }
        .pm-chips { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; } .pm-chip { border: 1px solid #d0d5dd; background: #fff; border-radius: 999px; padding: 5px 12px; cursor: pointer; font: inherit; font-size: 13px; } .pm-chip.is-on { background: #16a34a; color: #fff; border-color: #16a34a; }
        .pm-kpis { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); } .pm-kpi { border: 1px solid #e1e7ea; border-top: 4px solid #16a34a; border-radius: 12px; padding: 8px 12px; background: #fff; } .pm-kpi span { font-size: 12px; color: #667085; display: block; } .pm-kpi b { font-size: 20px; }
        .pm-groups { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); }
        .pm-group { border: 2px solid #e1e7ea; border-radius: 12px; padding: 10px 12px; background: #fff; display: grid; gap: 6px; align-content: start; } .pm-group.is-paid { border-color: #facc15; background: #fefce8; }
        .pm-sec { border: 2px solid #cbd5e1; border-radius: 14px; padding: 10px 12px; background: #f8fafc; display: grid; gap: 10px; margin-bottom: 12px; } .pm-sec > h3 { margin: 0; font-size: 17px; display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; } .pm-sec > h3 b, .pm-sub > h5 b { margin-left: auto; white-space: nowrap; } .pm-sec small { color: #64748b; font-weight: 400; white-space: nowrap; }
        .pm-sub { display: grid; gap: 8px; } .pm-sub > h5 { margin: 0; font-size: 15px; display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
        .pm-group h4 { margin: 0; font-size: 15px; } .pm-group .tot { font-size: 20px; font-weight: 800; }
        .pm-check { display: flex !important; align-items: center; gap: 8px; font-size: 13.5px !important; color: #18212f !important; } .pm-check small { color: #667085; font-weight: 400; }
        .pm-note { font-size: 12.5px; color: #667085; } .pm-warn { background: #fff4d6; border: 1px solid #f2cf93; color: #9a5b00; border-radius: 10px; padding: 8px 12px; font-size: 13px; }
        .pm-item { display: grid; grid-template-columns: auto 1fr auto; gap: 6px 8px; align-items: center; padding: 5px 0; border-top: 1px dashed #e4e7ec; font-size: 12.5px; }
        .pm-item:first-of-type { border-top: 0; } .pm-item .sub { grid-column: 2 / -1; display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
        .pm-s { display: inline-block; border-radius: 999px; padding: 1px 8px; font-size: 11px; font-weight: 700; background: #fee4e2; color: #b42318; } .pm-s.s1, .pm-s.s2, .pm-s.s3 { background: #ffe6c7; color: #b54708; } .pm-s.s4 { background: #fef9c3; color: #713f12; }
        .pm-thumbs { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; } .pm-th { width: 44px; height: 44px; border: 1px solid #d0d5dd; border-radius: 8px; overflow: hidden; background: #f2f4f7; cursor: zoom-in; padding: 0; display: grid; place-items: center; font-size: 11px; position: relative; }
        .pm-th img { width: 100%; height: 100%; object-fit: cover; } .pm-th .x { position: absolute; top: -1px; right: -1px; background: #b42318; color: #fff; border-radius: 0 8px 0 8px; width: 16px; height: 16px; font-size: 10px; line-height: 16px; text-align: center; }
        .pm-up { display: inline-block; border: 1px dashed #98a2b3; border-radius: 8px; padding: 3px 10px; cursor: pointer; font-size: 12px; font-weight: 700; color: #475467; background: #fff; }
        .pm-ev { border: 2px solid #86efac; background: #f0fdf4; border-radius: 12px; padding: 10px 12px; display: grid; gap: 8px; }
        .pm-viewer { width: min(1200px, 96vw); height: 92vh; border: 0; border-radius: 12px; padding: 0; background: #101828; } .pm-viewer::backdrop { background: rgba(0,0,0,.7); } .pm-viewer .bar { display: flex; justify-content: flex-end; padding: 6px 10px; } .pm-viewer .body { height: calc(92vh - 46px); display: grid; place-items: center; overflow: auto; } .pm-viewer img { max-width: 100%; max-height: 100%; } .pm-viewer iframe { width: 100%; height: 100%; border: 0; background: #fff; }
        /* ปุ่มเลือกช่องทางจ่ายที่เคยบันทึกของบ้านเดียวกัน */
        .pm-prof { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin-top: 4px; }
        .pm-prof small { color: #667085; font-size: 11.5px; width: 100%; }
        .pm-prof .pm-btn { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: #eff6ff; border-color: #93c5fd; color: #1e3a8a; }
        @media (max-width: 760px) { .pm-table { min-width: 980px; } .pm-scroll { overflow-x: auto; } .pm-groups { grid-template-columns: 1fr; } }
    </style>`);
    // ปุ่มเปิดอยู่ที่หน้า "ค่าน้ำ ค่าไฟ ค่าแก๊ส ค่าอื่นๆ (สาธารณูปโภค)" (ชื่อ "ตั้งเบิกตามรอบ" · วาดโดย accommodation-rounds.js ด้วย data-pm-launch)
    const dialog = document.createElement('dialog'); dialog.className = 'pm-dialog'; document.body.append(dialog);
    const viewer = document.createElement('dialog'); viewer.className = 'pm-viewer'; document.body.append(viewer);

    // ---------------------------------------------------------------- เรียก API
    async function ensureCsrf() {
        if (window.getCsrfToken && window.getCsrfToken()) return;
        const response = await window.authFetch(`${API}/session`, { cache: 'no-store' });
        const data = await response.json().catch(() => ({}));
        if (data.csrfToken) sessionStorage.setItem('csrfToken', data.csrfToken);
    }
    async function request(path, options) {
        if (options?.method && options.method !== 'GET') await ensureCsrf();
        const response = await window.authFetch(`${API}${path}`, { cache: 'no-store', ...(options || {}), headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } });
        if (options?.blob && response.ok) return response.blob();
        const data = await response.json().catch(() => ({}));
        if (response.status === 403) throw new Error('บัญชีนี้ไม่มีสิทธิ์ในส่วนนี้ (ต้องมีสิทธิ์ "จัดการรายงานตั้งเบิก / รับเงิน / นำส่งหลักฐาน")');
        if (response.status === 404) throw new Error('เครื่องหลังบ้านยังไม่ได้อัปเดต — รอ 1–2 นาทีแล้วลองใหม่');
        if (!response.ok || data.success === false) throw new Error(data.message || 'ทำรายการไม่สำเร็จ');
        return data;
    }
    function applyOverview(data) {
        if (data.candidates) state.cands = data.candidates;
        if (data.batches) state.batches = data.batches;
        if (data.itemRecords) state.itemRecords = data.itemRecords;
        for (const c of state.cands) if (!state.rows.has(c.key)) putRow(c.key, { ...c, fee: c.fee || (c.method === 'super' ? 30 : 0) });
        for (const b of state.batches) if (b.status !== 'cancelled') for (const i of b.items) { state.edits.delete(i.key); state.sel.delete(i.key); }   // บิลที่อยู่ในชุดตั้งเบิกแล้ว ไม่ต้องเก็บร่างอีก
        // ชุดที่รอยืนยันตั้งเบิก: ติ๊กเลือกทุกบิลให้ก่อน (เอาออกได้) — ทำครั้งเดียวต่อบิล
        for (const b of state.batches) for (const i of b.items) if (idxOf(i.key) < 2 && !state.seenRq.has(i.key)) { state.seenRq.add(i.key); state.picks.add('rq|' + i.key); }
        if (!state.batchId || !state.batches.some(b => b.id === state.batchId)) state.batchId = (state.batches.find(b => b.status !== 'done') || state.batches[0] || {}).id || '';
    }
    async function load() { applyOverview(await request(`${PAY}`)); }
    // ทำงาน + แสดงข้อความ + วาดใหม่ (กันกดซ้ำ)
    async function act(label, fn) {
        if (state.busy) return;
        state.busy = true; state.msg = label + '…'; state.bad = false; render();
        try { const m = await fn(); state.msg = m || ''; } catch (error) { state.msg = error.message; state.bad = true; }
        state.busy = false; render();
    }

    // ---------------------------------------------------------------- ตัวช่วยข้อมูล
    const pastShown = () => { if (!state.pastOpen) return []; const have = new Set(state.cands.map(c => c.key)); return state.pastAll.filter(c => !have.has(c.key) && (state.sel.has(c.key) || (c.period === state.pastMonth && (!state.pastQ.trim() || c.building.toLowerCase().includes(state.pastQ.trim().toLowerCase()))))); };   // บิลที่กลายเป็นรายการปกติ (ขั้น ②) แล้วไม่แสดงซ้ำ   // เดือนที่เลือก + บิลเดือนอื่นที่ติ๊กไว้แล้ว (ไม่หายตอนสลับเดือน)
    const listNow = () => [...(state.airOpen ? state.airRows : []), ...pastShown(), ...state.cands];   // ค่าล้างแอร์ (ถ้าเปิดอยู่) อยู่บนสุดของตารางเดียวกัน ติ๊กรวมในชุดเดียวกับค่าน้ำไฟได้
    const AIR_GROUP = '❄ ค่าล้างแอร์ (รอบที่ครบกำหนดภายใน 30 วัน)';
    const groupOfRow = r => (r.cat === 'aircon_pay' ? AIR_GROUP : (r.company || '').trim().toUpperCase() || 'ไม่ระบุบริษัท');
    const rowsNow = () => listNow().map(c => state.rows.get(c.key)).filter(Boolean);
    const batchOf = () => state.batches.find(b => b.id === state.batchId);
    const rec = key => state.itemRecords[key] || null;
    const idxOf = key => (rec(key) ? rec(key).idx : -1);
    const numIn = v => Number(String(v ?? '').replace(/,/g, '')) || 0;
    // ยอดบิลในตารางตั้งเบิกปัดขึ้นเป็นจำนวนเต็มเสมอ ไม่ว่าทศนิยมเท่าไร (30,986.33 → 30,987 · 799.49 → 800) · ว่าง/0 คงเดิม · ตัดเฉพาะเศษลอยตัว (2479.9999999999 → 2480)
    const roundUp = v => { const n = numIn(v); return n ? Math.ceil(Math.round(n * 1e6) / 1e6) : v; };   // พิมพ์ -2,379.04 (มีจุลภาค) ได้
    const itemTotal = i => numIn(i.amount) + (i.method === 'super' ? numIn(i.fee) : 0);
    const sum = list => list.reduce((n, i) => n + itemTotal(i), 0);
    const groupKey = i => i.method === 'bank' ? `ธนาคาร|${i.bank}|${i.acctNo}|${i.acctName}` : i.method === 'condo' ? `นิติ|${i.place || i.building}` : i.method === 'other' ? `อื่นๆ|${i.place || ''}` : 'ซุปเปอร์มาเก็ต';
    const groupTitle = i => i.method === 'bank' ? `🏦 ${i.bank || '(ไม่ระบุธนาคาร)'}` : i.method === 'condo' ? `🏢 นิติอาคาร ${i.place || ''}`.trim() : i.method === 'other' ? `📝 อื่นๆ ${i.place || ''}`.trim() : '🛒 ซุปเปอร์มาเก็ต';
    function groupsOf(batch) {
        const map = new Map();
        for (const i of batch.items) { const k = groupKey(i); const g = map.get(k) || { key: k, method: i.method, title: groupTitle(i), bank: i.bank, acctNo: i.acctNo, acctName: i.acctName, items: [] }; g.items.push(i); map.set(k, g); }
        const order = { super: 0, condo: 1, bank: 2, other: 3 };
        return [...map.values()].sort((a, b) => order[a.method] - order[b.method] || a.title.localeCompare(b.title));
    }
    function stageState(b) {
        if (!b || !b.items.length) return { request: '', receive: '', deliver: '' };
        const min = Math.min(...b.items.map(i => idxOf(i.key)));
        return { request: min >= 2 ? 'done' : '', receive: min >= 3 ? 'done' : '', deliver: min >= 4 ? 'done' : '' };
    }
    const stepChip = key => { const i = idxOf(key); return `<span class="pm-s s${Math.max(i, 0)}">${CIRC[Math.max(i, 0)]} ${esc(STEP[Math.max(i, 0)])}</span>`; };
    const filesOf = (keys, step) => { const seen = new Map(); for (const k of keys) for (const f of rec(k)?.files || []) if (f.step === step && !seen.has(f.id)) seen.set(f.id, f); return [...seen.values()]; };

    // ---------------------------------------------------------------- ไฟล์/รูป: ย่อรูป · แสดงรูปย่อ · ขยาย
    const fileUrls = new Map();
    async function fileUrl(id) {
        if (fileUrls.has(id)) return fileUrls.get(id);
        const response = await window.authFetch(`${API}/accommodation-rooms/expenses/file/${encodeURIComponent(id)}`, { cache: 'force-cache' });
        if (!response.ok) throw new Error('เปิดไฟล์ไม่ได้');
        const url = URL.createObjectURL(await response.blob()); fileUrls.set(id, url); return url;
    }
    const thumbs = (files, rmKind = '', rmStep = 0) => files.map(f => `<span style="position:relative"><button type="button" class="pm-th" data-pm-view="${esc(f.id)}" data-mime="${esc(f.mime)}" title="${esc(f.name || '')} ${esc(f.at || '')}">${f.mime === 'application/pdf' ? '📄 PDF' : `<img alt="" data-pm-src="${esc(f.id)}">`}</button>${rmKind ? `<button type="button" class="pm-th x" data-pm-rm="${rmKind}" data-rm-id="${esc(f.id)}" data-rm-step="${rmStep}" title="เอาไฟล์นี้ออก" style="width:16px;height:16px;padding:0;border:0">✕</button>` : ''}</span>`).join('') || '<span class="pm-note">ยังไม่มีไฟล์</span>';
    function hydrate() { dialog.querySelectorAll('img[data-pm-src]').forEach(img => { const id = img.dataset.pmSrc; fileUrl(id).then(u => { img.src = u; }).catch(() => { img.replaceWith('⚠'); }); img.removeAttribute('data-pm-src'); }); }
    async function openViewer(id, mime) {
        viewer.innerHTML = '<div class="bar"><button type="button" class="pm-btn sm" data-pm-vclose>✕ ปิด</button></div><div class="body" style="color:#fff">กำลังโหลด…</div>'; viewer.showModal();
        try { const u = await fileUrl(id); viewer.querySelector('.body').innerHTML = mime === 'application/pdf' ? `<iframe src="${u}#view=FitH"></iframe>` : `<img src="${u}" alt="หลักฐาน">`; }
        catch (error) { viewer.querySelector('.body').textContent = error.message; }
    }
    viewer.addEventListener('click', e => { if (e.target === viewer || e.target.closest('[data-pm-vclose]')) viewer.close(); });
    function toDataUrl(file) {
        return new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onerror = () => reject(new Error('อ่านไฟล์ไม่ได้'));
            r.onload = () => {
                if (file.type === 'application/pdf') return resolve(r.result);
                if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return reject(new Error('รองรับเฉพาะรูป JPG / PNG / WEBP หรือ PDF'));
                const img = new Image();
                img.onerror = () => reject(new Error('เปิดรูปไม่ได้'));
                img.onload = () => { const s = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); resolve(c.toDataURL('image/jpeg', 0.85)); };
                img.src = r.result;
            };
            r.readAsDataURL(file);
        });
    }
    async function uploadEvidence(files, keys, step) {
        if (!keys.length) throw new Error('ยังไม่ได้เลือกบิล');
        let ok = 0;
        for (const file of files) {
            const dataUrl = await toDataUrl(file);
            const res = await request(`${PAY}/evidence`, { method: 'POST', body: JSON.stringify({ batchId: state.batchId, keys, step, name: file.name, dataUrl }) });
            applyOverview(res); ok++;
            if (res.failed?.length) throw new Error('แนบไม่ครบบางบิล: ' + res.failed.slice(0, 2).join(' · '));
        }
        return `แนบหลักฐานแล้ว ${ok} ไฟล์ (${keys.length} บิล)`;
    }
    async function removeEvidence(fileId, step) {
        const b = batchOf(); if (!b) return;
        const keys = b.items.map(i => i.key).filter(k => (rec(k)?.files || []).some(f => f.id === fileId && f.step === step));
        for (const k of keys) { const [no, cat, period] = k.split('|'); await request('/accommodation-rooms/expenses/files', { method: 'DELETE', body: JSON.stringify({ no: Number(no), cat, period, id: fileId }) }); }
        await load();
    }

    // ---------------------------------------------------------------- แท็บ ① ตั้งเบิก
    // ปุ่มเลือกช่องทางจ่ายที่เคยบันทึกของบ้านนี้ — กดแล้วใส่ให้ทุกรายการของบ้านเดียวกันในตาราง (ไม่ต้องกรอกซ้ำทีละหัวข้อ)
    function profHtml(r) {
        const list = profilesOf(r.no); if (!list.length) return '';
        const cur = sigOf(r), mine = list.filter(p => sigOf(p) !== cur);   // ซ่อนตัวที่ใช้อยู่แล้ว
        if (!mine.length) return '';
        return `<div class="pm-prof"><small>ใช้ที่เคยบันทึกของบ้านนี้:</small>${mine.map(p => `<button type="button" class="pm-btn sm" data-pm-prof="${esc(r.key)}" data-prof="${esc(JSON.stringify(p))}" title="${esc(profLabel(p))} — ใส่ให้ทุกรายการของบ้านนี้">${esc(profLabel(p))}</button>`).join('')}</div>`;
    }
    function requestHtml() {
        const air = state.airOpen, rows = rowsNow(), co = new Map();
        for (const r of rows) { const k = groupOfRow(r); (co.get(k) || co.set(k, []).get(k)).push(r); }
        const picked = rows.filter(r => state.sel.has(r.key));
        const mOf = r => (r.cat === 'aircon_pay' ? '' : String(r.period || '').slice(0, 7));
        const multiMonth = new Set(rows.map(mOf)).size > 1;   // ทั้งตารางมีบิลหลายเดือน → ทุกกลุ่มบริษัทมีแถวคั่นเดือน
        const body = [...co.entries()].map(([name, list]) => {
            const chosen = list.filter(r => state.sel.has(r.key));
            // แยกบิลตามเดือนด้วยแถวคั่น (เดือนล่าสุดก่อน) — เห็นทันทีว่าแต่ละบิลเป็นของเดือนไหน · มีเดือนเดียวไม่ต้องคั่น
            if (multiMonth) list.sort((a, b) => (mOf(a) === '' ? 1 : 0) - (mOf(b) === '' ? 1 : 0) || mOf(b).localeCompare(mOf(a)));
            const moLabel = m => `${THAI_MON[Number(m.slice(5, 7)) - 1]} ${Number(m.slice(0, 4)) + 543}`;
            let lastM = null;
            const moRow = r => { const m = mOf(r); if (!multiMonth || m === lastM) return ''; lastM = m; if (!m) return `<tr class="mo"><td colspan="6">❄ ค่าล้างแอร์</td></tr>`; const n = list.filter(x => mOf(x) === m).length, late = list.find(x => mOf(x) === m)?.past; return `<tr class="mo${late ? ' is-past' : ''}"><td colspan="6">📅 บิลเดือน ${esc(moLabel(m))} <small style="font-weight:400">· ${n} รายการ${late ? ' · ยังไม่ได้ลงเว็บ (เพิ่มจากเดือนก่อน)' : ' · ลงเว็บแล้ว'}</small></td></tr>`; };
            return `<tr class="co"><td colspan="6">${esc(name)} <small style="font-weight:400">· ${list.length} รายการ</small>${name === AIR_GROUP ? '' : state.coGrp === name ? ` <input data-pm-cogrpin="${esc(name)}" list="pmCoList" placeholder="บริษัทใหม่ของทั้งกลุ่ม (กด Enter)" style="margin-left:10px;width:240px">` : ` <button type="button" class="pm-btn" data-pm-cogrp="${esc(name)}" style="margin-left:10px;padding:2px 8px;font-size:12px" title="เปลี่ยนบริษัทให้ทุกรายการในกลุ่มนี้พร้อมกัน">✎ เปลี่ยนบริษัททั้งกลุ่ม</button>`}</td></tr>` + list.map(r => moRow(r) + `<tr data-key="${esc(r.key)}">
                <td><input type="checkbox" data-pm-sel ${state.sel.has(r.key) ? 'checked' : ''}></td>
                <td><input data-f="desc" value="${esc(r.desc)}"><small class="pm-note">${esc(r.building)}${r.hint ? ` · ${esc(r.hint)}` : ''}${r.files ? ` · 📷 ${r.files}` : ''}</small>${(state.coEdit === r.key || !String(r.company || '').trim()) ? `<input data-f="company" list="pmCoList" value="${esc(r.company)}" placeholder="${String(r.company || '').trim() ? 'บริษัท — เลือกหรือพิมพ์ใหม่' : '⚠ ยังไม่มีบริษัท — เลือกหรือพิมพ์ เช่น EC 365'}" style="margin-top:4px;${String(r.company || '').trim() ? '' : 'border-color:#d97706'}">` : `<button type="button" class="pm-btn" data-pm-co="${esc(r.key)}" style="margin-top:4px;padding:2px 8px;font-size:12px" title="เปลี่ยนบริษัทของรายการนี้">🏢 ${esc(String(r.company).trim().toUpperCase())} ✎ เปลี่ยน</button>`}</td>
                <td><input data-f="amount" inputmode="decimal" value="${esc(r.amount)}" style="width:110px;text-align:right"></td>
                <td><select data-f="method">${Object.entries(METHODS).map(([k, v]) => `<option value="${k}" ${r.method === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
                <td>${r.method === 'bank' ? `<div class="pm-bankbox"><input data-f="bank" value="${esc(r.bank)}" placeholder="ธนาคารอะไร"><input data-f="acctNo" value="${esc(r.acctNo)}" placeholder="หมายเลขบัญชี"><input data-f="acctName" value="${esc(r.acctName)}" placeholder="ชื่อบัญชี"></div>`
                    : r.method === 'other' ? `<input data-f="place" value="${esc(r.place)}" maxlength="100" placeholder="หมายเหตุ (เช่น จ่ายที่ไหน / จ่ายอย่างไร)">`
                    : r.method === 'condo' ? `<input data-f="place" value="${esc(r.place)}" placeholder="ชื่อนิติอาคาร / สถานที่จ่าย">`
                    : `<label>ค่าธรรมเนียมเคาน์เตอร์ (LKR)<input data-f="fee" inputmode="decimal" value="${esc(r.fee)}" style="width:90px"></label>`}${profHtml(r)}</td>
                <td class="n rowtot">${num(itemTotal(r))}</td></tr>`).join('') + `<tr class="sub" data-co="${esc(name)}"><td colspan="5">รวม ${esc(name)} (ที่เลือก ${chosen.length})</td><td class="n subtot">${num(sum(chosen))}</td></tr>`;
        }).join('');
        const pending = state.batches.filter(b => b.status !== 'done' && b.items.some(i => idxOf(i.key) < 2));
        const pd = state.pastOpen ? window.AccExpenseData?.() : null, nPast = pastShown().filter(c => c.period === state.pastMonth).length;
        const pastNote = !state.pastOpen ? '' : !pd?.pastBills ? '<div class="pm-warn">ยังโหลดข้อมูลหน้าค่าใช้จ่ายไม่เสร็จ — ปิดกล่องนี้แล้วรอให้หน้าค่าใช้จ่ายโหลดเสร็จ จากนั้นเปิดใหม่</div>'
            : !pd.pastMonths.length ? '<div class="pm-warn">ไม่มีเดือนก่อนที่มีข้อมูลบิลให้เลือก</div>'
            : `<div class="pm-note" style="margin-bottom:6px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">🗓 บิลเดือนก่อนที่ยังไม่ได้ลงเว็บ — <label style="display:inline-flex;gap:4px;align-items:center">เดือน <select data-pm-pastmonth>${pd.pastMonths.map(m => `<option value="${m}" ${m === state.pastMonth ? 'selected' : ''}>${esc(pd.monthLabel(m))}</option>`).join('')}</select></label> <input type="search" data-pm-pastq value="${esc(state.pastQ)}" placeholder="🔎 ค้นหาชื่อบ้าน/ยูนิต" style="min-width:170px"> · ${nPast ? nPast + ' บิล อยู่ในตารางด้านล่าง (มีคำว่า "ยังไม่ได้ลงเว็บ" ใต้ชื่อ) — ติ๊กบ้านที่ต้องการ ใส่ยอดและบริษัท ระบบจะบันทึกว่าได้รับบิลแล้วให้ตอนสร้างชุด (ติ๊กไว้แล้วสลับเดือนได้ ไม่หาย)' : 'ไม่มีบิลค้างในเดือนนี้ (หรืออยู่ในชุดตั้งเบิกแล้ว)'}</div>`;
        const airNote = !air ? '' : !window.AccExpenseData ? '<div class="pm-warn">ยังโหลดข้อมูลรอบล้างแอร์ไม่เสร็จ — ปิดกล่องนี้แล้วรอให้หน้าค่าใช้จ่ายโหลดเสร็จ จากนั้นเปิดใหม่</div>' : state.airRows.length ? '<div class="pm-note" style="margin-bottom:6px">❄ รายการค่าล้างแอร์อยู่บนสุดของตาราง — แสดงเฉพาะรอบที่ครบกำหนดภายใน 30 วันข้างหน้า (และรอบที่เลยกำหนดไม่เกิน 3 เดือนที่ยังไม่ได้ตั้งเบิก) · ใส่ยอดและบริษัท แล้วติ๊กเลือก</div>' : '<div class="pm-warn">ไม่มีรอบล้างแอร์ที่ต้องตั้งเบิก — ไม่มีรอบที่ครบกำหนดภายใน 30 วันข้างหน้า (หรือตั้งเบิกครบแล้ว)</div>';
        return `<div class="pm-card"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-bottom:8px"><h3 style="margin:0">เลือกบิลที่ได้รับแล้วมาตั้งเบิก <small style="font-weight:400;color:#667085">— บิลที่ส่งกลับมาจากขั้นถัดไปจะอยู่ในรายการนี้ด้วย</small></h3>
            <span style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="pm-btn primary" data-pm-fill ${state.busy ? 'disabled' : ''} title="เติมบริษัท · จ่ายอย่างไร · ธนาคาร/เลขบัญชี/ชื่อบัญชี ให้ตามที่เคยตั้งเบิกรอบก่อนของแต่ละบ้าน (ติ๊กบางรายการไว้ = เติมเฉพาะที่ติ๊ก · ไม่ติ๊ก = เติมทั้งตาราง) — ตรวจแล้วค่อยกดตั้งเบิกเอง">✨ เติมช่องจ่ายตามรอบก่อน</button><button type="button" class="pm-btn" data-pm-past aria-expanded="${state.pastOpen}" ${state.busy ? 'disabled' : ''} title="เลือกบิลค่าน้ำ/ไฟของเดือนก่อนที่ยังไม่ได้ลงเว็บ มาตั้งเบิกพร้อมรอบนี้">🗓 ${state.pastOpen ? 'ซ่อนบิลเดือนก่อน' : 'เพิ่มบิลเดือนก่อน'}</button><button type="button" class="pm-btn air" data-pm-air aria-expanded="${air}" ${state.busy ? 'disabled' : ''} title="แสดงรอบล้างแอร์ที่ครบกำหนดภายใน 30 วันในตารางนี้ ให้ติ๊กตั้งเบิก">❄ ${air ? 'ซ่อนรายการค่าล้างแอร์' : 'ตั้งเบิกค่าล้างแอร์'}</button></span></div>`
        + `
        ${pastNote}${airNote}
        <datalist id="pmCoList">${[...new Set(rows.filter(r => r.cat !== 'aircon_pay' || String(r.company || '').trim()).map(r => String(r.company || '').trim().toUpperCase()).filter(Boolean))].map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist>
        <div class="pm-grid">
            <label>ประจำเดือน<input data-pm-top="period" value="${esc(state.period)}"></label>
            <label>รอบ<input data-pm-top="round" value="${esc(state.round)}"></label>
            <label>Payment Date (ใส่ทุกแถวในใบ)<input data-pm-top="payDate" value="${esc(state.payDate)}" placeholder="${esc(payHint().box)}"></label></div>
        <div class="pm-note" data-pm-round>${esc(payHint().note)}</div>
        ${rows.length ? `<div class="pm-scroll"><table class="pm-table"><thead><tr><th style="width:34px"><input type="checkbox" data-pm-all ${picked.length === rows.length ? 'checked' : ''}></th><th>รายการ / ที่พัก</th><th>ยอดตามบิล (LKR)</th><th>จ่ายอย่างไร</th><th>รายละเอียดการจ่าย</th><th>ยอดรวม (LKR)</th></tr></thead><tbody>${body}
            <tr class="grand"><td colspan="5">Grand Total — เลือก ${picked.length} จาก ${rows.length} รายการ</td><td class="n" id="pmGrand">${num(sum(picked))}</td></tr></tbody></table></div>`
            : '<div class="pm-warn">ยังไม่มีบิลที่รอตั้งเบิก — ทำขั้น ② ได้รับบิลและลงเว็บ (วันที่ + รูปบิล + ยอดเงิน) ในแท็บค่าใช้จ่ายและรอบกำหนดก่อน หรือส่งบิลกลับมาจากชุดที่ตั้งเบิกแล้ว (ด้านล่าง)</div>'}
        ${rows.length && picked.length < rows.length ? (() => { const rest = rows.filter(r => !state.sel.has(r.key)); return `<div class="pm-warn" style="margin-top:8px;border-color:#f59e0b;background:#fffbeb;color:#92400e"><b>⚠ ยังไม่ได้ติ๊กเลือก ${rest.length} จาก ${rows.length} รายการ</b> (ยอดรวมรวมค่าธรรมเนียม ${num(sum(rest))} LKR) — ใบตั้งเบิก PDF และรูปบิลจะ<b>ไม่รวม</b>รายการเหล่านี้: ${rest.slice(0, 6).map(r => esc(`${r.building} ${r.desc} (${num(roundUp(r.amount))})`)).join(' · ')}${rest.length > 6 ? ` · และอีก ${rest.length - 6} รายการ` : ''}<div style="margin-top:6px"><button type="button" class="pm-btn primary" data-pm-selrest>☑ เลือกรายการที่เหลือทั้งหมด</button></div></div>`; })() : ''}
        <label style="margin-top:8px">หมายเหตุด้านล่างใบ (บรรทัดละ 1 ข้อ — แสดงตัวอักษรสีแดงใต้ตาราง)<textarea data-pm-top="notes" rows="2" style="overflow:hidden;resize:none;min-height:52px">${esc(state.notes)}</textarea></label>
        <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="pm-btn primary" data-pm-create ${picked.length && !state.busy ? '' : 'disabled'} title="บันทึกเป็นชุดตั้งเบิก (ไม่โหลดไฟล์) — ใช้กรณีตั้งเบิกไปแล้วและมาลงข้อมูลย้อนหลัง">📄 สร้างชุดตั้งเบิก</button>
            <button type="button" class="pm-btn" data-pm-dlsel ${picked.length && !state.busy ? '' : 'disabled'} title="โหลด PDF จากรายการที่เลือก โดยยังไม่สร้างชุด">⬇ ดาวน์โหลด PDF</button>
            <button type="button" class="pm-btn" data-pm-bills ${picked.length && !state.busy ? '' : 'disabled'} title="รวมรูปบิลของรายการที่เลือกเป็น PDF ไฟล์เดียว แยกตามบริษัท · บิลเดียวหลายรายการนับ 1 รูป · มีสรุปจำนวนบิล/รายการ/ยอดแต่ละหมวด">🖼 ดาวน์โหลดรูปบิล</button></div>
        <p class="pm-msg ${state.bad ? 'bad' : ''}" role="status" data-pm-msg-bottom>${esc(state.msg)}</p>${state.dlAsk ? `<div class="pm-warn" style="background:#eef6ff;border-color:#93c5fd;color:#1e3a5f"><b>โหลด PDF แบบไหน?</b> (ทั้งสองแบบออกมาเป็น 1 หน้า)<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px"><button type="button" class="pm-btn primary" data-pm-dlmode="company">🏢 แยกตามบริษัท (มียอดรวมแต่ละบริษัท)</button><button type="button" class="pm-btn primary" data-pm-dlmode="all">📄 รวมยอดทั้งหมด (ยอดรวมเดียว)</button><button type="button" class="pm-btn" data-pm-dlmode="">ยกเลิก</button></div></div>` : ''}</div>
        ${pending.map(b => confirmRequestHtml(b)).join('')}`;
    }
    // ยืนยันตั้งเบิก: หลักฐานแคปหน้าแชท + วันที่ → ทุกบิลที่เลือกเลื่อนเป็น "ตั้งเบิกแล้ว"
    function confirmRequestHtml(b) {
        const todo = b.items.filter(i => idxOf(i.key) < 2), picks = todo.filter(i => state.picks.has('rq|' + i.key));
        const ev = filesOf(picks.map(i => i.key), 2);
        return `<div class="pm-ev" data-batch="${esc(b.id)}"><h3 style="margin:0">📨 ยืนยันตั้งเบิก — ${esc(b.label || b.period)} <small style="font-weight:400;color:#166534">(${todo.length} บิลรอยืนยัน)</small></h3>
            <div class="pm-note">เลือกบิลที่ตั้งเบิกจริง → แนบรูปแคปหน้าแชทตั้งเบิก 1 ไฟล์ใช้กับทุกบิลที่เลือกได้ → ใส่วันที่ → ยืนยัน (บิลไหนยังไม่ได้ตั้งเบิก ติ๊กออกแล้วส่งกลับได้)</div>
            ${todo.map(i => `<div class="pm-item"><input type="checkbox" data-pm-pick="rq|${esc(i.key)}" ${state.picks.has('rq|' + i.key) ? 'checked' : ''}><span><b>${esc(i.building)}</b> — ${esc(i.desc)} · LKR ${num(itemTotal(i))}</span>${stepChip(i.key)}</div>`).join('')}
            <div class="pm-grid"><label>วันที่ตั้งเบิก<input data-pm-ev-date="rq-${esc(b.id)}" value="${esc(state.dates['rq-' + b.id] ?? todayDmy())}"></label>
                <div><div class="pm-thumbs">${thumbs(ev, 'ev', 2)}</div><label class="pm-up" style="margin-top:4px">＋ แนบรูปแคปหน้าแชทตั้งเบิก<input type="file" hidden accept="image/*,application/pdf" multiple data-pm-evup="2" data-batch="${esc(b.id)}" data-scope="rq"></label></div></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="pm-btn primary" data-pm-advance="request" data-batch="${esc(b.id)}" ${picks.length && ev.length && !state.busy ? '' : 'disabled'}>✔ ยืนยันตั้งเบิก ${picks.length} บิล</button>
                <button type="button" class="pm-btn warn" data-pm-return="rq" data-batch="${esc(b.id)}" ${picks.length && !state.busy ? '' : 'disabled'}>↩ ส่ง ${picks.length} บิลที่เลือกกลับไปเลือกใหม่</button></div></div>`;
    }
    function payHint() {   // วันเริ่มตั้งเบิก + วันนัดรับของรอบที่เลือก (ค่าที่ใบ PDF จะพิมพ์เมื่อเว้นช่อง Payment Date ว่าง)
        const s = window.AccRounds?.schedule(state.period, state.round);
        return s ? { box: `เว้นว่าง = ${s.pay}`, note: `รอบ T.${s.n}: เริ่มตั้งเบิกวันที่ ${s.start} · วันนัดรับเงิน ${s.pay} (ใบตั้งเบิกใช้วันนี้เป็นกำหนดจ่าย ถ้าไม่กรอก Payment Date)` }
            : { box: 'วัน/เดือน/ปี (ไม่บังคับ)', note: 'กรอกรอบเป็น T.1 / T.2 / T.3 และประจำเดือน เพื่อให้ใบตั้งเบิกใส่กำหนดจ่ายให้' };
    }
    function paintPay() {
        const hint = payHint(), box = dialog.querySelector('[data-pm-top="payDate"]'), note = dialog.querySelector('[data-pm-round]');
        if (box) box.placeholder = hint.box; if (note) note.textContent = hint.note;
    }
    function readTop(root) { root.querySelectorAll('[data-pm-top]').forEach(el => { if (state[el.dataset.pmTop] !== el.value) state.topTouched = true; state[el.dataset.pmTop] = el.value; }); saveDraft(); }
    function validatePicked(picked) {
        for (const r of picked) {
            if (!numIn(r.amount)) return `รายการ "${r.desc} ${r.building}" ยังไม่มียอด`;
            if (!String(r.company || '').trim()) return `รายการ "${r.desc} ${r.building}" ยังไม่ระบุบริษัท`;
            if (r.method === 'other' && !String(r.place || '').trim()) return `รายการ "${r.desc} ${r.building}" เลือกจ่ายแบบอื่นๆ ต้องกรอกหมายเหตุ`;
            if (r.method === 'bank' && !(r.bank?.trim() && r.acctNo?.trim() && r.acctName?.trim())) return `รายการ "${r.desc} ${r.building}" จ่ายผ่านธนาคาร ต้องระบุธนาคาร / หมายเลขบัญชี / ชื่อบัญชี`;
        }
        return '';
    }
    async function downloadPdf(batch, mode) {
        const items = batch.items.map(i => ({ ...i, payDate: i.payDate || state.payDate || '' }));
        const blob = await request('/room-inspection/pdf', { method: 'POST', body: JSON.stringify({ kind: 'payment-request', data: { period: batch.period, round: batch.round, items, notes: batch.notes, mode: mode === 'all' ? 'all' : 'company' } }), blob: true });
        const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `ตั้งเบิกค่าน้ำไฟ ${batch.period} ${batch.round}.pdf`.replace(/[\\/:*?"<>|]/g, '-') });
        document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }
    // รอบล้างแอร์ที่ครบกำหนดภายใน 30 วัน (จากข้อมูลหน้าค่าใช้จ่าย) ที่ยังไม่อยู่ในชุดตั้งเบิกใด — ค่าเริ่มต้นบริษัท/วิธีจ่ายจำจากชุดก่อนหน้าของยูนิตเดียวกัน
    function loadAir() {
        const data = window.AccExpenseData?.();
        if (!data || !window.AccAir) { state.airRows = []; return; }
        const used = new Set(state.batches.flatMap(b => b.items.map(i => i.key)));
        const past = no => state.batches.flatMap(b => b.items).find(i => i.no === no && i.cat === 'aircon_pay') || state.batches.flatMap(b => b.items).find(i => i.no === no) || {};
        state.airRows = window.AccAir.candidates(data.units, data.ctx, data.today, used);
        for (const c of state.airRows) {
            c.hint = `ครบกำหนด ${window.AccAir.dmy(c.due)} (${c.days < 0 ? 'เลยกำหนด ' + -c.days + ' วัน' : c.days === 0 ? 'วันนี้' : 'อีก ' + c.days + ' วัน'}) · ${c.washed ? 'ล้างแล้ว' + (c.washDate ? ' ' + c.washDate : '') : 'ยังไม่ได้ล้าง'}`;
            if (state.rows.has(c.key)) { Object.assign(state.rows.get(c.key), { hint: c.hint }); continue; }
            const p = past(c.no), method = p.method || 'super';
            putRow(c.key, { ...c, company: p.company || '', amount: '', method, fee: method === 'super' ? (p.fee ?? 30) : 0, place: p.place || '', bank: p.bank || '', acctNo: p.acctNo || '', acctName: p.acctName || '', files: 0 });
        }
    }
    // บิลน้ำ/ไฟของเดือนก่อนที่ยังไม่ได้ลงเว็บ (ขั้น ②) — ผู้ใช้ติ๊กเลือกเองว่าบ้านไหนจะตั้งเบิกพร้อมกัน ใส่ยอด/บริษัทในตาราง ระบบบันทึกขั้น ② ให้ตอนสร้างชุด
    const THAI_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    function loadPast() {
        const data = window.AccExpenseData?.();
        if (!data?.pastBills) { state.pastAll = []; return; }
        if (!state.pastMonth || !data.pastMonths.includes(state.pastMonth)) state.pastMonth = data.pastMonths[data.pastMonths.length - 1] || '';
        const used = new Set(state.batches.filter(b => b.status !== 'cancelled').flatMap(b => b.items.map(i => i.key)));
        const all = state.batches.flatMap(b => b.items);
        const out = [];
        for (const m of data.pastMonths) for (const b of data.pastBills(m)) {
            const key = `${b.no}|${b.cat}|${b.period}`; if (used.has(key) || state.cands.some(x => x.key === key)) continue;
            const [y, mo] = b.period.split('-').map(Number), pv = mo === 1 ? [y - 1, 12] : [y, mo - 1];
            const p = all.find(i => i.no === b.no && i.cat === b.cat) || all.find(i => i.no === b.no) || {}, method = p.method || 'super';
            const c = { key, no: b.no, cat: b.cat, period: b.period, desc: `${b.cat === 'water' ? 'ค่าน้ำ' : 'ค่าไฟ'} ${THAI_MON[pv[1] - 1]} ${pv[0]}`, building: `${b.project} ${b.unit}`.trim(), hint: `บิลเดือน ${data.monthLabel(b.period)} · ยังไม่ได้ลงเว็บ`, past: true };
            out.push(c);
            if (state.rows.has(key)) { Object.assign(state.rows.get(key), { hint: c.hint }); continue; }
            putRow(key, { ...c, company: p.company || '', amount: b.amount || '', method, fee: method === 'super' ? (p.fee ?? 30) : 0, place: p.place || '', bank: p.bank || '', acctNo: p.acctNo || '', acctName: p.acctName || '', files: 0 });
        }
        state.pastAll = out;
    }
    async function createBatch() {
        const picked = rowsNow().filter(r => state.sel.has(r.key));
        const bad = validatePicked(picked); if (bad) { state.msg = bad; state.bad = true; return render(); }
        await act('กำลังบันทึกชุดตั้งเบิก', async () => {
            const saved = await request(`${PAY}/batches`, { method: 'PUT', body: JSON.stringify({ status: 'requested', period: state.period, round: state.round, label: `${state.period} ${state.round}`, requestedAt: todayDmy(),
                notes: state.notes.split('\n').map(x => x.trim()).filter(Boolean), items: picked.map(r => ({ ...r, amount: roundUp(r.amount), payDate: state.payDate })) }) });
            picked.forEach(r => { state.sel.delete(r.key); state.edits.delete(r.key); }); state.sel.clear(); state.rows.clear(); state.drafted.clear(); state.topTouched = false; state.payDate = ''; state.notes = ''; commitDraft(); applyOverview(saved); state.batchId = saved.batch.id; if (state.airOpen) loadAir(); if (state.pastOpen) loadPast();
            return `สร้างชุดตั้งเบิกแล้ว (${saved.batch.items.length} รายการ) — แนบหลักฐานแล้วกด "ยืนยันตั้งเบิก" ด้านล่าง (ต้องการไฟล์ใบตั้งเบิก กด "โหลด PDF ตั้งเบิกอีกครั้ง")`;
        });
    }
    // ดาวน์โหลด PDF จากรายการที่เลือก โดยไม่สร้างชุด (ไม่บันทึกอะไรลงชีต)
    async function downloadSelected(mode) {
        const picked = rowsNow().filter(r => state.sel.has(r.key));
        const bad = validatePicked(picked); if (bad) { state.msg = bad; state.bad = true; return render(); }
        await act('กำลังสร้าง PDF', async () => {
            await downloadPdf({ period: state.period, round: state.round, notes: state.notes.split('\n').map(x => x.trim()).filter(Boolean), items: picked.map(r => ({ ...r, amount: roundUp(r.amount), payDate: state.payDate })) }, mode);
            return 'ดาวน์โหลด PDF แล้ว (ยังไม่ได้สร้างชุดตั้งเบิก — ถ้าจะบันทึกให้กด "สร้างชุดตั้งเบิก")';
        });
    }

    // ---------------------------------------------------------------- ตัวเลือกชุด / ย้อนกลับ
    function batchPicker() {
        if (!state.batches.length) return '<div class="pm-warn">ยังไม่มีชุดตั้งเบิก — เริ่มที่แท็บ ① ตั้งเบิก</div>';
        const b = batchOf();
        return `<div class="pm-grid"><label>ชุดตั้งเบิก<select data-pm-batch>${state.batches.map(x => `<option value="${esc(x.id)}" ${x.id === state.batchId ? 'selected' : ''}>${esc(x.label || x.period)} · ${x.items.length} รายการ · ${esc(STATUS[x.status] || x.status)}</option>`).join('')}</select></label>
            <div class="pm-kpi"><span>ยอดตั้งเบิกรวม</span><b>LKR ${num(sum(b.items))}</b></div></div>`;
    }
    const pickBar = (scope, b) => { const n = b.items.filter(i => state.picks.has(scope + '|' + i.key)).length; return `<div class="pm-chips"><button type="button" class="pm-btn sm" data-pm-pickall="${scope}">เลือกทั้งหมด</button><button type="button" class="pm-btn sm" data-pm-pickclear="${scope}">ล้าง</button>
        <button type="button" class="pm-btn sm warn" data-pm-return="${scope}" data-batch="${esc(b.id)}" ${n && !state.busy ? '' : 'disabled'}>↩ ส่ง ${n} บิลที่เลือกกลับไปตั้งเบิกใหม่</button><span class="pm-note">ไม่ต้องโหลด PDF ซ้ำ — บิลกลับไปอยู่ในรายการเลือกตั้งเบิก</span></div>`; };
    const itemRow = (i, scope, extra = '') => `<div class="pm-item"><input type="checkbox" data-pm-pick="${scope}|${esc(i.key)}" ${state.picks.has(scope + '|' + i.key) ? 'checked' : ''}><span><b>${esc(i.building)}</b> — ${esc(i.desc)} · <b>${num(itemTotal(i))}</b></span>${stepChip(i.key)}${extra}</div>`;

    // แท็บ ② แสดงเป็น "ช่องใหญ่ต่อประเภท" (ซุปเปอร์มาเก็ต / นิติบุคคล / ธนาคาร / อื่นๆ) → ในช่องธนาคารแยกต่อธนาคาร → ในแต่ละธนาคารเป็นก้อนต่อเลขบัญชี (ก้อน/คีย์จ่ายเงินเดิมไม่เปลี่ยน)
    const SEC = { super: ['🛒', 'ซุปเปอร์มาเก็ต'], condo: ['🏢', 'นิติบุคคล'], bank: ['🏦', 'ธนาคาร'], other: ['📝', 'อื่นๆ'] };
    function groupCard(b, g, received) {
        const p = b.paid?.[g.key] || {};
        const title = g.method === 'bank' ? `เลขบัญชี ${g.acctNo || '-'}` : g.title;
        return `<div class="pm-group ${p.at ? 'is-paid' : ''}"><h4>${esc(title)}</h4>
            ${g.method === 'bank' ? `<div class="pm-note">${esc(g.acctName)}</div>` : ''}
            <div class="tot">LKR ${num(sum(g.items))}</div><div class="pm-note">${g.items.length} รายการ · ${esc([...new Set(g.items.map(i => i.company))].join(', '))}</div>
            ${g.items.map(i => itemRow(i, 'rc')).join('')}
            <label class="pm-check"><input type="checkbox" data-pm-paid="${esc(g.key)}" ${p.at ? 'checked' : ''} ${received ? '' : 'disabled'}><span>จ่ายก้อนนี้แล้ว ${p.at ? `<small>· ${esc(p.at)}</small>` : (received ? '' : '<small>(ต้องบันทึกรับเงินก่อน)</small>')}</span></label></div>`;
    }
    function sectionsHtml(b, shown, received) {
        return Object.keys(SEC).map(m => {
            const gs = shown.filter(g => g.method === m); if (!gs.length) return '';
            const [ico, name] = SEC[m], total = sum(gs.flatMap(g => g.items));
            let body;
            if (m === 'bank') {
                const byBank = new Map(); gs.forEach(g => { const k = (g.bank || '').trim() || '(ไม่ระบุธนาคาร)'; byBank.set(k, [...(byBank.get(k) || []), g]); });
                body = [...byBank].map(([bank, list]) => `<div class="pm-sub" data-pm-bank="${esc(bank)}"><h5>🏦 ${esc(bank)} <small>${list.length} บัญชี</small> <b>LKR ${num(sum(list.flatMap(g => g.items)))}</b></h5><div class="pm-groups">${list.map(g => groupCard(b, g, received)).join('')}</div></div>`).join('');
            } else body = `<div class="pm-groups">${gs.map(g => groupCard(b, g, received)).join('')}</div>`;
            return `<section class="pm-sec" data-pm-sec="${m}"><h3>${ico} ${name} <small>${gs.length} ก้อน</small> <b>LKR ${num(total)}</b></h3>${body}</section>`;
        }).join('');
    }
    // ---------------------------------------------------------------- แท็บ ② รับเงิน
    function receiveHtml() {
        const b = batchOf(); if (!b) return batchPicker();
        const total = sum(b.items), groups = groupsOf(b), received = b.status !== 'requested';
        const notReq = b.items.filter(i => idxOf(i.key) < 2), toRecv = b.items.filter(i => idxOf(i.key) === 2);
        const ev = filesOf(toRecv.map(i => i.key), 3);
        const q = state.q.trim().toLowerCase();
        const banks = [...new Set(b.items.filter(i => i.method === 'bank').map(i => i.bank || '(ไม่ระบุ)'))];
        const shown = groups.filter(g => (state.filter === 'all' || state.filter === g.method || state.filter === 'b:' + (g.bank || '(ไม่ระบุ)')) && (!q || (g.title + ' ' + g.items.map(i => i.building + ' ' + i.desc + ' ' + i.company).join(' ') + ' ' + g.acctNo + ' ' + g.acctName).toLowerCase().includes(q)));
        const byM = m => sum(b.items.filter(i => i.method === m));
        const paidTotal = sum(groups.filter(g => b.paid?.[g.key]?.at).flatMap(g => g.items));
        const chip = (k, l) => `<button type="button" class="pm-chip ${state.filter === k ? 'is-on' : ''}" data-pm-filter="${esc(k)}">${esc(l)}</button>`;
        return `${batchPicker()}
        ${notReq.length ? `<div class="pm-warn">มี ${notReq.length} บิลในชุดนี้ยังไม่ได้ "ยืนยันตั้งเบิก" (แท็บ ① ด้านล่าง) — ต้องยืนยันตั้งเบิกก่อนจึงแนบหลักฐานและรับเงินได้ <button type="button" class="pm-btn sm" data-pm-tab="request">ไปแท็บ ① ยืนยันตั้งเบิก →</button></div>` : ''}
        <div class="pm-ev"><h3 style="margin:0">💵 บันทึกการรับเงิน — ${toRecv.length} บิลรอรับเงิน</h3>
            <div class="pm-grid"><label>วันที่ได้รับเงิน<input data-pm-recv="date" value="${esc(state.recvIn[b.id]?.date ?? (b.receivedAt || todayDmy()))}"></label>
            <label>ยอดเงินที่ได้รับจริง (LKR)<input data-pm-recv="amount" inputmode="decimal" value="${esc(state.recvIn[b.id]?.amount ?? (b.receivedAmount || total))}"></label>
            <div class="pm-kpi"><span>ส่วนต่างจากยอดตั้งเบิก</span><b id="pmDiff">${num((b.receivedAmount || total) - total)}</b></div></div>
            <div><div class="pm-thumbs">${thumbs(ev, 'ev', 3)}</div><label class="pm-up" style="margin-top:4px">＋ แนบรูปหลักฐานรับเงิน (แคปหน้าแชท)<input type="file" hidden accept="image/*,application/pdf" multiple data-pm-evup="3" data-batch="${esc(b.id)}" data-scope="rc"></label> <span class="pm-note">ไฟล์เดียวใช้กับทุกบิลที่รอรับเงินในชุดนี้</span></div>
            <div><button type="button" class="pm-btn primary" data-pm-receive ${toRecv.length && ev.length && !state.busy ? '' : 'disabled'}>✔ บันทึกว่าได้รับเงินแล้ว (${toRecv.length} บิล)</button></div></div>
        <div class="pm-kpis"><div class="pm-kpi"><span>🛒 ซุปเปอร์มาเก็ต</span><b>${num(byM('super'))}</b></div><div class="pm-kpi"><span>🏢 นิติบุคคล</span><b>${num(byM('condo'))}</b></div><div class="pm-kpi"><span>🏦 ธนาคาร</span><b>${num(byM('bank'))}</b></div><div class="pm-kpi"><span>📝 อื่นๆ</span><b>${num(byM('other'))}</b></div><div class="pm-kpi"><span>จ่ายแล้ว / ทั้งหมด</span><b>${num(paidTotal)} / ${num(total)}</b></div></div>
        <div class="pm-chips">${chip('all', `ทั้งหมด ${groups.length} ก้อน`)}${chip('super', 'ซุปเปอร์มาเก็ต')}${chip('condo', 'นิติบุคคล')}${chip('bank', 'ธนาคารทั้งหมด')}${chip('other', 'อื่นๆ')}${banks.map(x => chip('b:' + x, x)).join('')}
            <input data-pm-q placeholder="ค้นหาที่พัก / ธนาคาร / บริษัท…" value="${esc(state.q)}" style="max-width:260px"></div>
        ${pickBar('rc', b)}
        ${shown.length ? sectionsHtml(b, shown, received) : '<div class="pm-note">ไม่พบก้อนที่ตรงกับตัวกรอง</div>'}`;
    }

    // ---------------------------------------------------------------- แท็บ ③ จ่าย + นำส่งหลักฐาน
    const CHANNELS = [['telegram', 'Telegram — กลุ่ม SL ตั้งเบิก (ให้บัญชีดู)', 'sl'], ['whatsapp', 'WhatsApp — กลุ่มเจ้าของบ้าน', 'owner']];
    const chatUrls = () => lsGet('pmChatUrls', {});
    function messageFor(b, g, channel) {
        const lines = g.items.map(i => `• ${i.building} — ${i.desc} — LKR ${num(itemTotal(i))}`).join('\n');
        const where = g.method === 'bank' ? `โอน/ฝากเข้า ${g.bank} ${g.acctNo} (${g.acctName})` : g.method === 'condo' ? `ชำระที่นิติอาคาร ${g.items[0].place || ''}` : g.method === 'other' ? `ชำระแบบอื่นๆ: ${g.items[0].place || '-'}` : 'ชำระเงินสดที่ซุปเปอร์มาเก็ต';
        const paid = b.paid?.[g.key]?.at || todayDmy();
        return channel === 'whatsapp' ? `แจ้งหลักฐานการชำระค่าสาธารณูปโภค (${paid})\n${lines}\nรวม LKR ${num(sum(g.items))}\n${where}\nขอบคุณครับ/ค่ะ`
            : `หลักฐานการจ่ายบิล — ${b.label || b.period} (${paid})\n${lines}\nรวม LKR ${num(sum(g.items))} · ${where}`;
    }
    async function firstReceiptBlob(g) { const f = g.items.flatMap(i => rec(i.key)?.files || []).find(x => x.step === 4 && x.mime !== 'application/pdf'); if (!f) return null; const r = await window.authFetch(`${API}/accommodation-rooms/expenses/file/${encodeURIComponent(f.id)}`); return r.ok ? r.blob() : null; }
    async function toPng(blob) { if (blob.type === 'image/png') return blob; const bmp = await createImageBitmap(blob); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0); return new Promise(res => c.toBlob(res, 'image/png')); }
    function deliverHtml() {
        const b = batchOf(); if (!b) return batchPicker();
        const groups = groupsOf(b), urls = chatUrls();
        const complete = g => g.items.every(i => idxOf(i.key) >= 4);
        const done = groups.filter(complete).length;
        return `${batchPicker()}
        <div class="pm-kpis"><div class="pm-kpi"><span>จ่าย+ส่งหลักฐานครบ</span><b>${done} / ${groups.length} ก้อน</b></div>
            <div class="pm-kpi"><span>ลิงก์ห้องแชท (เก็บในเครื่องนี้)</span><div class="pm-chips"><button type="button" class="pm-btn sm" data-pm-seturl="telegram">${urls.telegram ? '✓' : '＋'} Telegram</button><button type="button" class="pm-btn sm" data-pm-seturl="whatsapp">${urls.whatsapp ? '✓' : '＋'} WhatsApp</button></div></div></div>
        ${b.status === 'requested' ? '<div class="pm-warn">ยังไม่ได้บันทึกการรับเงิน (แท็บ ② รับเงิน) — ต้องรับเงินและจ่ายก่อนจึงนำส่งหลักฐานได้</div>' : ''}
        ${pickBar('dl', b)}
        <div class="pm-groups">${groups.map(g => { const paid = !!b.paid?.[g.key]?.at, d = b.deliver?.[g.key] || {}, keys = g.items.map(i => i.key);
            const missing = [!paid ? 'ติ๊ก "จ่ายก้อนนี้แล้ว" (แท็บ ②)' : '', ...g.items.filter(i => !(rec(i.key)?.files || []).some(f => f.step === 4)).map(i => `ใบเสร็จของ ${i.building}`), ...CHANNELS.filter(([k]) => !d[k]).map(([, l]) => `ส่ง ${l}`), ...g.items.filter(i => idxOf(i.key) < 3).map(i => `${i.building} ยังไม่ผ่านขั้นรับเงิน`)].filter(Boolean);
            return `<div class="pm-group ${complete(g) ? 'is-paid' : ''}" data-gk="${esc(g.key)}"><h4>${esc(g.title)} ${complete(g) ? '✓' : ''}</h4>
            <div class="tot">LKR ${num(sum(g.items))}</div>
            ${g.items.map(i => itemRow(i, 'dl', `<div class="sub"><div class="pm-thumbs">${thumbs((rec(i.key)?.files || []).filter(f => f.step === 4), 'rc', 4)}</div><label class="pm-up">＋ ใบเสร็จ<input type="file" hidden accept="image/*,application/pdf" multiple data-pm-evup="4" data-batch="${esc(b.id)}" data-scope="item" data-key="${esc(i.key)}"></label></div>`)).join('')}
            <label class="pm-up" style="justify-self:start">＋ แนบใบเสร็จใบเดียวให้ทุกบิลในก้อน<input type="file" hidden accept="image/*,application/pdf" multiple data-pm-evup="4" data-batch="${esc(b.id)}" data-scope="group" data-gk="${esc(g.key)}"></label>
            ${CHANNELS.map(([k, l]) => `<div class="pm-item" style="grid-template-columns:1fr auto"><span><b>${esc(l)}</b> ${d[k] ? `<small>· ส่งแล้ว ${esc(d[k])}</small>` : ''}</span>
                <span class="pm-chips"><button type="button" class="pm-btn sm" data-pm-copy="msg" data-gk="${esc(g.key)}" data-ch="${k}">📋 ข้อความ</button><button type="button" class="pm-btn sm" data-pm-copy="img" data-gk="${esc(g.key)}" data-ch="${k}">🖼 รูป</button>
                <button type="button" class="pm-btn sm" data-pm-open data-gk="${esc(g.key)}" data-ch="${k}">↗ เปิดแชท</button>${navigator.canShare ? `<button type="button" class="pm-btn sm" data-pm-share data-gk="${esc(g.key)}" data-ch="${k}">📤 แชร์</button>` : ''}
                <label class="pm-check" style="margin:0"><input type="checkbox" data-pm-deliver="${esc(g.key)}|${k}" ${d[k] ? 'checked' : ''} ${paid ? '' : 'disabled'}> ส่งแล้ว</label></span></div>`).join('')}
            <button type="button" class="pm-btn primary" data-pm-advance="paid" data-gk="${esc(g.key)}" data-batch="${esc(b.id)}" ${missing.length || complete(g) || state.busy ? 'disabled' : ''}>${complete(g) ? '✓ ก้อนนี้ครบแล้ว' : '✔ ยืนยันจ่าย + ส่งหลักฐานครบ (' + keys.length + ' บิล)'}</button>
            ${!complete(g) && missing.length ? `<div class="pm-note" style="color:#b42318">ยังขาด: ${missing.map(esc).join(' · ')}</div>` : ''}</div>`; }).join('')}</div>`;
    }

    // ช่องหมายเหตุขยายตามข้อความ (ยาวแค่ไหนก็ใหญ่ตาม ไม่มีแถบเลื่อน)
    function fitNotes() { dialog.querySelectorAll('textarea[data-pm-top="notes"]').forEach(el => { el.style.height = 'auto'; el.style.height = Math.max(el.scrollHeight + 2, 52) + 'px'; }); }
    function render() {
        const b = batchOf(), st = stageState(b);
        const tabs = [['request', '① ตั้งเบิก', 'เลือกบิล · วิธีจ่าย · PDF · ยืนยันตั้งเบิก', st.request], ['receive', '② รับเงิน', 'หลักฐานรับเงิน · จัดก้อนตามจุดจ่าย', st.receive], ['deliver', '③ จ่าย + นำส่งหลักฐาน', 'ใบเสร็จ · Telegram · WhatsApp', st.deliver]];
        const body = state.tab === 'request' ? requestHtml() : state.tab === 'receive' ? receiveHtml() : deliverHtml();
        const keep = dialog.querySelector('.pm-wrap')?.scrollTop || 0;
        dialog.innerHTML = `<div class="pm-wrap"><div class="pm-top"><h2>จัดการรายงานทุกขั้นตอน — บิลที่พักพนักงาน</h2><button type="button" class="pm-btn" data-pm-close>ปิด</button></div>
            <div class="pm-tabs">${tabs.map(([k, t, s, done]) => `<button type="button" data-pm-tab="${k}" class="${state.tab === k ? 'is-on' : done ? 'is-done' : ''}">${t}${done ? ' ✓' : ''}<small>${s}</small></button>`).join('')}</div>
            <div class="pm-note">🟢 เขียว = ขั้นที่กำลังทำ · 🟡 เหลือง = ทำเสร็จแล้ว (ชุดที่เลือกอยู่) · <span data-pm-sync>${esc(sync?.status() || '')}</span></div>
            <p class="pm-msg ${state.bad ? 'bad' : ''}" role="status">${esc(state.msg)}</p>${body}</div>`;
        dialog.querySelector('.pm-wrap').scrollTop = keep;
        hydrate();
        fitNotes(); requestAnimationFrame(fitNotes);
    }

    // ---------------------------------------------------------------- ซิงก์ร่างกับหลังบ้าน (ทุกเครื่องเห็นเหมือนกัน)
    function collectDraft() {
        const rows = Object.fromEntries([...state.edits.entries()].filter(([, v]) => v && Object.keys(v).length).map(([k, v]) => [k, { ...v }]));
        const top = state.topTouched ? { period: state.period, round: state.round, payDate: state.payDate, notes: state.notes } : {};
        if (state.airOpen) top.air = true;
        if (state.pastOpen) { top.past = true; top.pastMonth = state.pastMonth; }
        return { rows, sel: Object.fromEntries([...state.sel].map(k => [k, true])), top };
    }
    function applyDraft(d) {   // ใส่ค่าจากกลางลงหน้าจอ: สร้างแถวใหม่จากรายการจริง + ร่าง
        state.edits = new Map(Object.entries(d.rows).map(([k, v]) => [k, { ...v }]));
        state.sel = new Set(Object.keys(d.sel));
        const { air, past, pastMonth, ...top } = d.top;
        if (Object.keys(top).length) { Object.assign(state, top); state.topTouched = true; }
        else if (state.topTouched) { state.payDate = ''; state.notes = ''; state.topTouched = false; }
        state.airOpen = !!air; state.pastOpen = !!past; if (past) state.pastMonth = pastMonth || '';
        rebuildRows();
    }
    function rebuildRows() {
        state.rows.clear(); state.drafted.clear(); applyOverview({});
        if (state.airOpen) loadAir(); if (state.pastOpen) loadPast();
        draftDirty = true; flushDraft();
    }
    sync = window.AccPaySync.create({
        dialog, request, path: `${PAY}/draft`, base: loadedDraft?.base || null, collect: collectDraft, apply: applyDraft,
        reload: async () => { await load(); rebuildRows(); },
        redraw: () => { if (state.tab === 'request') render(); },
        busy: () => state.busy,
        persist: () => { draftDirty = true; flushDraft(); }
    });

    // ---------------------------------------------------------------- เหตุการณ์
    const keysIn = (scope, b) => b.items.filter(i => state.picks.has(scope + '|' + i.key) && (scope !== 'rq' || idxOf(i.key) < 2)).map(i => i.key);   // ติ๊ก 'rq' ที่ค้างของบิลที่ยืนยันตั้งเบิกไปแล้วไม่นับ
    dialog.addEventListener('click', async event => {
        const t = event.target, b = batchOf();
        if (t.closest('[data-pm-close]') || t === dialog) return dialog.close();
        const view = t.closest('[data-pm-view]'); if (view && !t.closest('[data-pm-rm]')) return openViewer(view.dataset.pmView, view.dataset.mime);
        const tab = t.closest('[data-pm-tab]'); if (tab) { readTop(dialog); state.tab = tab.dataset.pmTab; state.msg = ''; state.bad = false; return render(); }
        const f = t.closest('[data-pm-filter]'); if (f) { state.filter = f.dataset.pmFilter; return render(); }
        const prof = t.closest('[data-pm-prof]');
        if (prof) {
            readTop(dialog);
            const base = state.rows.get(prof.dataset.pmProf); let p; try { p = JSON.parse(prof.dataset.prof); } catch { return; }
            if (!base || !p) return;
            const same = rowsNow().filter(x => String(x.no) === String(base.no));
            for (const x of same) {
                const set = { method: p.method, bank: p.method === 'bank' ? p.bank : '', acctNo: p.method === 'bank' ? p.acctNo : '', acctName: p.method === 'bank' ? p.acctName : '', place: (p.method === 'condo' || p.method === 'other') ? p.place : '', fee: p.method === 'super' ? (x.fee !== '' && x.fee != null && Number.isFinite(Number(x.fee)) ? Number(x.fee) : (p.fee !== '' && p.fee != null && Number.isFinite(Number(p.fee)) ? Number(p.fee) : 30)) : 0 };
                if (!String(x.company || '').trim() && p.company) set.company = String(p.company).trim().toUpperCase();
                Object.assign(x, set); Object.entries(set).forEach(([k, v]) => noteEdit(x.key, k, v));
            }
            state.msg = `ใช้ ${profLabel(p)} กับ ${same.length} รายการของบ้านนี้แล้ว`; state.bad = false; commitDraft(); return render();
        }
        if (t.closest('[data-pm-fill]') && !state.busy) {   // เติมช่องทางจ่าย/บริษัทตามประวัติรอบก่อน (หลังบ้านส่งมาในช่อง sug) — บิลที่ไม่มีประวัติเว้นไว้ ไม่เดา
            readTop(dialog);
            const all = rowsNow(), chosen = all.filter(x => state.sel.has(x.key)), targets = chosen.length ? chosen : all;
            let done = 0, none = 0, keep = 0;
            for (const x of targets) {
                const p = x.sug; if (!p) { none++; continue; }
                const set = { method: p.method, bank: p.method === 'bank' ? p.bank : '', acctNo: p.method === 'bank' ? p.acctNo : '', acctName: p.method === 'bank' ? p.acctName : '', place: (p.method === 'condo' || p.method === 'other') ? p.place : '' };
                set.fee = p.method === 'super' ? (x.fee !== '' && x.fee != null && Number.isFinite(Number(x.fee)) && Number(x.fee) > 0 ? Number(x.fee) : Number(p.fee) || 30) : 0;
                if (!String(x.company || '').trim() && p.company) set.company = String(p.company).trim().toUpperCase();
                if (Object.keys(set).every(k => String(x[k] ?? '') === String(set[k] ?? ''))) { keep++; continue; }
                Object.assign(x, set); Object.entries(set).forEach(([k, v]) => noteEdit(x.key, k, v)); done++;
            }
            state.msg = `เติมตามรอบก่อนให้ ${done} รายการ${keep ? ` · ตรงกับที่เติมไว้แล้ว ${keep}` : ''}${none ? ` · ไม่มีประวัติ ${none} รายการ (เว้นไว้ ให้เลือกเอง)` : ''} — ตรวจก่อนกดตั้งเบิก`; state.bad = false; commitDraft(); return render();
        }
        const airBtn = t.closest('[data-pm-air]');
        if (airBtn && !state.busy) { readTop(dialog); state.airOpen = !state.airOpen; state.msg = ''; state.bad = false; if (state.airOpen) loadAir(); commitDraft(); return render(); }
        const pastBtn = t.closest('[data-pm-past]');
        if (pastBtn && !state.busy) { readTop(dialog); state.pastOpen = !state.pastOpen; state.msg = ''; state.bad = false; if (state.pastOpen) loadPast(); commitDraft(); return render(); }
        if (t.closest('[data-pm-create]')) { readTop(dialog); return createBatch(); }
        if (t.closest('[data-pm-dlsel]')) { readTop(dialog); const picked = rowsNow().filter(r => state.sel.has(r.key)); const bad = validatePicked(picked); if (bad) { state.msg = bad; state.bad = true; state.dlAsk = false; return render(); } state.dlAsk = true; state.msg = ''; state.bad = false; return render(); }
        if (t.closest('[data-pm-bills]') && !state.busy) {
            readTop(dialog);
            const picked = rowsNow().filter(r => state.sel.has(r.key));
            if (!picked.length) { state.msg = 'ยังไม่ได้เลือกรายการ'; state.bad = true; return render(); }
            return act('กำลังรวมรูปบิลเป็น PDF (อาจใช้เวลาสักครู่ตามจำนวนรูป)', async () => {
                const items = picked.map(r => ({ key: r.key, cat: r.cat, company: r.company, building: r.building, desc: r.desc, amount: roundUp(r.amount), fee: r.method === 'super' ? Number(r.fee) || 0 : 0 }));
                const blob = await request(`${PAY}/bills-pdf`, { method: 'POST', body: JSON.stringify({ period: state.period, round: state.round, items }), blob: true });
                const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `รูปบิลตั้งเบิก ${state.period} ${state.round}.pdf`.replace(/[\\/:*?"<>|]/g, '-') });
                document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 10000);
                return 'ดาวน์โหลดรูปบิลแล้ว — แยกตามบริษัท บิลไม่ซ้ำ พร้อมสรุปยอดแต่ละหมวด';
            });
        }
        const coBtn = t.closest('[data-pm-co]');
        if (coBtn && !state.busy) { readTop(dialog); state.coEdit = coBtn.dataset.pmCo; state.coGrp = ''; render(); dialog.querySelector(`tr[data-key="${CSS.escape(state.coEdit)}"] [data-f="company"]`)?.focus(); return; }
        const coGrp = t.closest('[data-pm-cogrp]');
        if (coGrp && !state.busy) { readTop(dialog); state.coGrp = coGrp.dataset.pmCogrp; state.coEdit = null; render(); dialog.querySelector('[data-pm-cogrpin]')?.focus(); return; }
        if (t.closest('[data-pm-selrest]') && !state.busy) { readTop(dialog); listNow().forEach(c => state.sel.add(c.key)); commitDraft(); return render(); }
        const dlm = t.closest('[data-pm-dlmode]');
        if (dlm && !state.busy) { const m = dlm.dataset.pmDlmode; state.dlAsk = false; if (!m) return render(); return downloadSelected(m); }
        const pa = t.closest('[data-pm-pickall]'); if (pa && b) { const sc = pa.dataset.pmPickall; (sc === 'rq' ? [] : b.items).forEach(i => state.picks.add(sc + '|' + i.key)); return render(); }
        const pc = t.closest('[data-pm-pickclear]'); if (pc && b) { const sc = pc.dataset.pmPickclear; b.items.forEach(i => state.picks.delete(sc + '|' + i.key)); return render(); }
        const ret = t.closest('[data-pm-return]');
        if (ret) {
            const bb = state.batches.find(x => x.id === (ret.dataset.batch || state.batchId)), sc = ret.dataset.pmReturn, keys = keysIn(sc, bb);
            if (!keys.length || !window.confirm(`ส่ง ${keys.length} บิลกลับไปรายการเลือกตั้งเบิกใหม่?\n(ไม่ต้องโหลด PDF ซ้ำ · หลักฐานที่แนบไว้ยังอยู่ · บิลจะกลับเป็นขั้น ② ได้รับบิลและลงเว็บแล้ว)`)) return;
            return act('กำลังส่งบิลกลับ', async () => { const res = await request(`${PAY}/return`, { method: 'POST', body: JSON.stringify({ batchId: bb.id, keys }) }); keys.forEach(k => ['rq', 'rc', 'dl'].forEach(s => state.picks.delete(s + '|' + k))); applyOverview(res); state.tab = 'request'; return `ส่ง ${res.returned} บิลกลับไปตั้งเบิกแล้ว${res.cancelled ? ' (ชุดนี้ว่างเปล่า ปิดชุดให้)' : ''}${res.failed?.length ? ' · บางบิลย้อนไม่สำเร็จ: ' + res.failed.join(' · ') : ''}`; });
        }
        const adv = t.closest('[data-pm-advance]');
        if (adv) {
            const bb = state.batches.find(x => x.id === (adv.dataset.batch || state.batchId)), stage = adv.dataset.pmAdvance;
            if (stage === 'request') {
                const keys = keysIn('rq', bb), date = dialog.querySelector(`[data-pm-ev-date="rq-${bb.id}"]`)?.value.trim();
                if (!/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(date || '')) { state.msg = 'กรอกวันที่ตั้งเบิกเป็น วัน/เดือน/ปี'; state.bad = true; return render(); }
                if (!keys.length) { state.msg = 'ยังไม่ได้เลือกบิลที่จะยืนยันตั้งเบิก'; state.bad = true; return render(); }
                return act('กำลังยืนยันตั้งเบิก', () => advanceFlow(bb, 'request', keys, date, [], 'ยืนยันตั้งเบิก'));
            }
            const g = groupsOf(bb).find(x => x.key === adv.dataset.gk); if (!g) return;
            return act('กำลังยืนยันจ่ายและส่งหลักฐาน', async () => { const msg = await advanceFlow(bb, 'paid', g.items.map(i => i.key), bb.paid?.[g.key]?.at || todayDmy(), ['sl', 'owner'], 'ยืนยันจ่าย+ส่งหลักฐาน'); await maybeFinish(bb.id); return msg; });
        }
        if (t.closest('[data-pm-receive]') && b) {
            const date = dialog.querySelector('[data-pm-recv=date]').value.trim(), amount = Number(String(dialog.querySelector('[data-pm-recv=amount]').value).replace(/,/g, ''));
            if (!/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(date)) { state.msg = 'กรอกวันที่ได้รับเงินเป็น วัน/เดือน/ปี'; state.bad = true; return render(); }
            if (!amount) { state.msg = 'กรอกยอดเงินที่ได้รับจริง'; state.bad = true; return render(); }
            return act('กำลังบันทึกการรับเงิน', async () => {
                const saved = await request(`${PAY}/batches`, { method: 'PUT', body: JSON.stringify({ ...b, receivedAt: date, receivedAmount: amount, status: b.status === 'requested' ? 'received' : b.status }) }); applyOverview(saved);
                return advanceFlow(batchOf(), 'received', b.items.filter(i => idxOf(i.key) === 2).map(i => i.key), date, [], 'บันทึกรับเงิน');
            });
        }
        const rm = t.closest('[data-pm-rm]');
        if (rm && b) {
            if (!window.confirm(rm.dataset.pmRm === 'rc' ? 'เอาใบเสร็จนี้ออก? (ไฟล์ยังเก็บใน Drive)' : 'เอาไฟล์นี้ออกจากทุกบิลที่ผูกไว้? (ไฟล์ยังเก็บใน Drive)')) return;
            return act('กำลังเอาไฟล์ออก', async () => { await removeEvidence(rm.dataset.rmId, Number(rm.dataset.rmStep)); return 'เอาไฟล์ออกแล้ว'; });
        }
        const su = t.closest('[data-pm-seturl]'); if (su) { const k = su.dataset.pmSeturl, cur = chatUrls(); const v = window.prompt(`วางลิงก์ห้องแชท ${k === 'telegram' ? 'Telegram (เช่น https://t.me/ชื่อกลุ่ม หรือ https://web.telegram.org/...)' : 'WhatsApp (เช่น https://web.whatsapp.com/ หรือ https://chat.whatsapp.com/...)'}`, cur[k] || ''); if (v !== null) { if (v.trim() && !/^https?:\/\//i.test(v.trim())) { state.msg = 'ลิงก์ต้องขึ้นต้นด้วย https://'; state.bad = true; return render(); } lsSet('pmChatUrls', { ...cur, [k]: v.trim() }); render(); } return; }
        const cp = t.closest('[data-pm-copy]');
        if (cp && b) {
            const g = groupsOf(b).find(x => x.key === cp.dataset.gk), ch = cp.dataset.ch;
            try {
                if (cp.dataset.pmCopy === 'msg') { await navigator.clipboard.writeText(messageFor(b, g, ch)); state.msg = 'คัดลอกข้อความแล้ว — ไปวางในแชท'; }
                else { const blob = await firstReceiptBlob(g); if (!blob) throw new Error('ยังไม่มีรูปใบเสร็จ (PDF คัดลอกเป็นรูปไม่ได้ — ใช้ปุ่ม แชร์ หรือดาวน์โหลดไปแนบเอง)'); await navigator.clipboard.write([new ClipboardItem({ 'image/png': await toPng(blob) })]); state.msg = 'คัดลอกรูปใบเสร็จแล้ว — กด Ctrl+V ในช่องแชท'; }
                state.bad = false;
            } catch (error) { state.msg = 'คัดลอกไม่ได้: ' + error.message; state.bad = true; }
            return render();
        }
        const op = t.closest('[data-pm-open]');
        if (op && b) { const ch = op.dataset.ch, url = chatUrls()[ch]; if (!url) { state.msg = `ยังไม่ได้ตั้งลิงก์ห้องแชท ${ch} — กดปุ่ม "＋ ${ch === 'telegram' ? 'Telegram' : 'WhatsApp'}" ด้านบนก่อน`; state.bad = true; return render(); } if (!/^https?:\/\//i.test(url)) { state.msg = 'ลิงก์ห้องแชทต้องขึ้นต้นด้วย https:// เท่านั้น — กดปุ่มตั้งลิงก์ใหม่'; state.bad = true; return render(); } window.open(url, '_blank', 'noopener'); state.msg = 'เปิดห้องแชทแล้ว — วางข้อความ/รูป กดส่งเอง แล้วกลับมาติ๊ก "ส่งแล้ว"'; state.bad = false; return render(); }
        const sh = t.closest('[data-pm-share]');
        if (sh && b) {
            const g = groupsOf(b).find(x => x.key === sh.dataset.gk), ch = sh.dataset.ch;
            try {
                const files = []; for (const i of g.items) for (const f of (rec(i.key)?.files || []).filter(x => x.step === 4).slice(0, 3)) { const r = await window.authFetch(`${API}/accommodation-rooms/expenses/file/${encodeURIComponent(f.id)}`); if (r.ok) { const bl = await r.blob(); files.push(new File([bl], f.name || 'receipt', { type: bl.type })); } }
                const payload = { text: messageFor(b, g, ch), ...(files.length && navigator.canShare({ files }) ? { files } : {}) };
                await navigator.share(payload);
                // แชร์สำเร็จ (ผู้ใช้เลือกแอปและกดส่งในหน้าแชร์) → ติ๊ก "ส่งแล้ว" ให้ · แก้/ยกเลิกได้ที่ช่องติ๊ก
                return patchBatch(bb => { bb.deliver = bb.deliver || {}; bb.deliver[g.key] = bb.deliver[g.key] || {}; bb.deliver[g.key][ch] = todayDmy(); }, 'บันทึกว่าส่งแล้วจากการแชร์ (ถ้าไม่ได้ส่งจริง ให้เอาติ๊กออก)');
            } catch (error) { if (error?.name !== 'AbortError') { state.msg = 'แชร์ไม่ได้: ' + error.message; state.bad = true; render(); } }
        }
    });
    async function advanceFlow(b, stage, keys, date, checks, label) {
        const res = await request(`${PAY}/advance`, { method: 'POST', body: JSON.stringify({ batchId: b.id, stage, keys, date, checks }) });
        applyOverview(res);
        const ok = res.results.filter(r => r.ok).length, bad = res.results.filter(r => r.error);
        if (bad.length) { state.bad = true; return `${label}สำเร็จ ${ok} บิล · ไม่สำเร็จ ${bad.length}: ${bad.slice(0, 3).map(r => r.key.split('|')[0] + ' — ' + r.error).join(' | ')}`; }
        return `${label}แล้ว ${ok} บิล`;
    }
    async function maybeFinish(id) { const b = state.batches.find(x => x.id === id); if (b && b.status !== 'done' && b.items.every(i => idxOf(i.key) >= 4)) { const saved = await request(`${PAY}/batches`, { method: 'PUT', body: JSON.stringify({ ...b, status: 'done' }) }); applyOverview(saved); } }
    function patchBatch(fn, okMsg) {
        const b = structuredClone(batchOf()); fn(b);
        return act('กำลังบันทึก', async () => { const saved = await request(`${PAY}/batches`, { method: 'PUT', body: JSON.stringify(b) }); applyOverview(saved); return okMsg || ''; });
    }
    function recalcTotals() {
        dialog.querySelectorAll('tr[data-key]').forEach(tr => { const x = state.rows.get(tr.dataset.key); tr.querySelector('.rowtot').textContent = num(itemTotal(x)); });
        dialog.querySelectorAll('tr.sub').forEach(tr => { const list = rowsNow().filter(x => groupOfRow(x) === tr.dataset.co && state.sel.has(x.key)); tr.querySelector('.subtot').textContent = num(sum(list)); });
        const g = dialog.querySelector('#pmGrand'); if (g) g.textContent = num(sum(rowsNow().filter(x => state.sel.has(x.key))));
    }
    dialog.addEventListener('change', async event => {
        const t = event.target, b = batchOf();
        if (t.matches('[data-pm-batch]')) { state.batchId = t.value; return render(); }
        if (t.matches('[data-pm-all]')) { readTop(dialog); listNow().forEach(c => t.checked ? state.sel.add(c.key) : state.sel.delete(c.key)); commitDraft(); return render(); }
        if (t.matches('[data-pm-pick]')) { t.checked ? state.picks.add(t.dataset.pmPick) : state.picks.delete(t.dataset.pmPick); return render(); }
        if (t.matches('[data-pm-evup]')) {
            const files = [...t.files]; t.value = ''; if (!files.length || !b) return;
            const bb = state.batches.find(x => x.id === t.dataset.batch) || b, sc = t.dataset.scope, step = Number(t.dataset.pmEvup);
            const keys = sc === 'rq' ? bb.items.filter(i => state.picks.has('rq|' + i.key) && idxOf(i.key) < 2).map(i => i.key)
                : sc === 'rc' ? bb.items.filter(i => idxOf(i.key) === 2).map(i => i.key)
                    : sc === 'item' ? [t.dataset.key] : (groupsOf(bb).find(g => g.key === t.dataset.gk)?.items.map(i => i.key) || []);
            if (!keys.length && sc === 'rc') { state.msg = 'ยังแนบหลักฐานรับเงินไม่ได้ — ไม่มีบิลที่ "ยืนยันตั้งเบิก" แล้วในชุดนี้ (ตอนนี้ ' + bb.items.filter(i => idxOf(i.key) < 2).length + ' บิลยังอยู่ขั้นก่อนตั้งเบิก) · ไปที่แท็บ ① ตั้งเบิก → แนบหลักฐาน + กรอกวันที่ → กด "ยืนยันตั้งเบิก" ก่อน แล้วกลับมาแท็บนี้'; state.bad = true; return render(); }
            return act('กำลังอัปโหลด', () => uploadEvidence(files, keys, step));
        }
        if (t.matches('[data-pm-cogrpin]')) {
            readTop(dialog);
            const val = t.value.trim().toUpperCase(), from = t.dataset.pmCogrpin; state.coGrp = '';
            if (val) rowsNow().filter(r => groupOfRow(r) === from).forEach(r => { r.company = val; noteEdit(r.key, 'company', val); });
            flushDraft(); return render();
        }
        const row = t.closest('tr[data-key]');
        if (row) {
            readTop(dialog);
            const r = state.rows.get(row.dataset.key);
            if (t.matches('[data-pm-sel]')) { t.checked ? state.sel.add(r.key) : state.sel.delete(r.key); commitDraft(); return render(); }
            const f = t.dataset.f; if (!f) return;
            r[f] = f === 'amount' ? roundUp(t.value) : f === 'company' ? t.value.trim().toUpperCase() : t.value;
            if (f === 'amount' && String(r[f]) !== t.value) t.value = r[f];   // พิมพ์ทศนิยมแล้วออกจากช่อง → ปัดขึ้นให้ทันที
            noteEdit(r.key, f, r[f]);
            if (f === 'company') state.coEdit = null;
            if (f === 'method' && t.value === 'super' && !Number(r.fee)) { r.fee = 30; noteEdit(r.key, 'fee', 30); }
            flushDraft();
            if (f === 'method' || f === 'company') return render();
            recalcTotals();
            return;
        }
        if (t.matches('[data-pm-top]')) { readTop(dialog); return; }
        if (t.matches('[data-pm-pastmonth]')) { readTop(dialog); state.pastMonth = t.value; return render(); }
        if (t.matches('[data-pm-paid]') && b) { const k = t.dataset.pmPaid, on = t.checked; return patchBatch(bb => { bb.paid = bb.paid || {}; if (on) bb.paid[k] = { at: todayDmy(), by: '' }; else delete bb.paid[k]; if (!on) { delete (bb.deliver || {})[k]; if (bb.status === 'done') bb.status = 'received'; } }); }
        if (t.matches('[data-pm-deliver]') && b) { const [k, ch] = t.dataset.pmDeliver.split('|'), on = t.checked; return patchBatch(bb => { bb.deliver = bb.deliver || {}; bb.deliver[k] = bb.deliver[k] || {}; bb.deliver[k][ch] = on ? todayDmy() : ''; if (!on && bb.status === 'done') bb.status = 'received'; }); }
    });
    dialog.addEventListener('input', event => {
        const t = event.target;
        const rowEl = t.closest('tr[data-key]');   // พิมพ์ในแถว: เก็บค่าเข้าตารางและร่างทันที (ไม่ต้องรอออกจากช่อง)
        if (rowEl && t.dataset.f && t.dataset.f !== 'method') { const r = state.rows.get(rowEl.dataset.key); if (r) { r[t.dataset.f] = t.value; noteEdit(r.key, t.dataset.f, t.value); saveDraft(); recalcTotals(); } return; }
        if (t.matches('[data-pm-top]')) { state[t.dataset.pmTop] = t.value; state.topTouched = true; if (t.dataset.pmTop === 'notes') fitNotes(); paintPay(); saveDraft(); return; }
        if (t.matches('[data-pm-q]')) { state.q = t.value; const pos = t.selectionStart; render(); const q = dialog.querySelector('[data-pm-q]'); q.focus(); q.setSelectionRange(pos, pos); return; }
        if (t.matches('[data-pm-pastq]')) { readTop(dialog); state.pastQ = t.value; const pos = t.selectionStart; render(); const q = dialog.querySelector('[data-pm-pastq]'); q.focus(); q.setSelectionRange(pos, pos); return; }
        if (t.matches('[data-pm-ev-date]')) { state.dates[t.dataset.pmEvDate] = t.value; return; }
        if (t.matches('[data-pm-recv]')) { const bq = batchOf(); if (bq) state.recvIn[bq.id] = { ...(state.recvIn[bq.id] || {}), [t.dataset.pmRecv]: t.value }; const b = bq, a = Number(String(dialog.querySelector('[data-pm-recv=amount]').value).replace(/,/g, '')) || 0; const d = dialog.querySelector('#pmDiff'); if (d && b) d.textContent = num(a - sum(b.items)); }
    });
    dialog.addEventListener('close', () => { flushDraft(); window.dispatchEvent(new CustomEvent('pm-changed')); });
    window.addEventListener('pagehide', flushDraft);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushDraft(); });   // ปิดกล่อง → หน้าค่าใช้จ่ายโหลดข้อมูล/รอบตั้งเบิกใหม่
    document.addEventListener('click', async event => {
        if (!event.target.closest('[data-pm-launch]') || dialog.open) return;
        // เปิดครั้งใหม่: เริ่มที่รายการค่าน้ำค่าไฟ · งวด = เดือนนี้ · รอบ = รอบตั้งเบิกที่จะถึง (ถ้ารู้)
        const dr = lsGet(DRAFT_KEY, null) || {};   // เปิดกลับมา: คืนสิ่งที่ค้างไว้ (บิลเดือนก่อน/ล้างแอร์ที่เปิดไว้)
        state.airOpen = !!dr.air; state.pastOpen = !!dr.past; state.pastAll = []; state.pastMonth = dr.pastMonth || ''; state.pastQ = ''; state.tab = 'request';
        const today = window.AccExpenseData?.().today || new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10), next = window.AccRounds?.info(today.slice(0, 7), today).next;
        if (!state.topTouched) { state.period = `${THAI_MONTHS[Number(today.slice(5, 7)) - 1]} ${today.slice(0, 4)}`; if (next) state.round = next.label; }
        state.msg = 'กำลังโหลด…'; state.bad = false; render(); dialog.showModal();
        try {
            await load(); if (state.airOpen) loadAir(); if (state.pastOpen) loadPast(); await sync.now(); state.msg = ''; } catch (error) { state.msg = error.message; state.bad = true; }
        render();
    });
})();
