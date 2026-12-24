// ค่าใช้จ่ายรายเดือน (น้ำ/ไฟ/แก๊ส/อื่นๆ) · รอบจ่ายค่าเช่าล่วงหน้า · รอบล้างแอร์ · แจ้งยกเลิกเช่าล่วงหน้า 3 เดือน — /api/accommodation-rooms/expenses
// สีบอกสถานะทันที: เขียว = จ่าย/ทำแล้ว · แดง = ยังไม่จ่าย/เลยกำหนด · เหลือง = ใกล้ถึงกำหนด · เทา = ไม่มี/ยังไม่ถึงเวลา — มีแถบแจ้งเตือนสรุปด้านบน
(() => {
    const root = document.getElementById('roomExpenses');
    if (!root) return;
    const API = `${window.APP_CONFIG.API_BASE_URL}/api/accommodation-rooms/expenses`;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const num = v => (Number(String(v ?? '').replace(/,/g, '')) || 0).toLocaleString('th-TH');
    const state = { data: null, month: '', loading: false, cells: [], open: new Set(), serial: '', rIdx: new Map(), fIdx: new Map(), flowPeriods: new Set() };
    const leaseHost = document.getElementById('roomLease');   // ตาราง "สัญญาเช่า (รายปี)" — วางอยู่ในกล่องของหน้า "บ้านพัก" แต่ใช้ข้อมูลชุดเดียวกับหน้านี้
    let target = null;   // ช่องที่กำลังแก้ในกล่องบันทึก
    let retryLeft = 4;   // จำนวนครั้งที่ลองโหลดใหม่เองหลังพลาด
    const DAY = 86400000;
    const MONTH_CATS = ['water', 'electric', 'gas', 'gas_recv', 'other'];
    const MONTH_NAMES = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

    // ---------------------------------------------------------------- วันที่
    const parseDmy = text => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(text || '').trim()); if (!m) return null; const y = +m[3] > 2400 ? +m[3] - 543 : +m[3]; return new Date(Date.UTC(y, +m[2] - 1, +m[1])); };
    const parseIso = text => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; };
    const iso = d => d.toISOString().slice(0, 10);
    // ช่องวันที่ (วัน/เดือน/ปี) + ปุ่มปฏิทิน 📅 เลือกวันที่ได้ — พิมพ์เองก็ได้
    const dateInput = value => `<span class="rx-date"><input name="date" value="${esc(value)}" placeholder="วัน/เดือน/ปี" inputmode="numeric"><button type="button" class="rx-cal" data-rx-cal title="เลือกจากปฏิทิน" aria-label="เลือกวันที่จากปฏิทิน">📅</button><input type="date" class="rx-cal-native" tabindex="-1" aria-hidden="true" data-rx-calnative></span>`;
    const dmy = d => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
    const addMonths = (d, n) => { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d.getUTCDate(), last)); return t; };
    const daysBetween = (a, b) => Math.round((b - a) / DAY);
    const monthLabel = m => { const [y, mo] = m.split('-').map(Number); return `${MONTH_NAMES[mo - 1]} ${y + 543}`; };
    const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };

    // อ่านข้อมูล (GET) ที่เครือข่ายสะดุด/เซิร์ฟเวอร์ตอบ 5xx → ลองใหม่อัตโนมัติ 2 ครั้ง (รอ 1.5 วิ แล้ว 3 วิ) · การบันทึก (PUT/POST) ไม่ลองซ้ำเอง กันบันทึกซ้ำ
    async function request(url, options) {
        const isRead = !options?.method || String(options.method).toUpperCase() === 'GET';
        let response;
        for (let attempt = 0; ; attempt += 1) {
            try {
                response = await window.authFetch(url, { cache: 'no-store', ...(isRead ? window.AccNet?.readOptions(60 * 1000) : {}), ...(options || {}), headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) } });
                if (!(isRead && response.status >= 500 && attempt < 2)) break;
            } catch (error) {
                if (window.AccNet?.isTimeout(error)) throw window.AccNet.friendly(error, 60 * 1000);   // หมดเวลาแล้วไม่ลองซ้ำอัตโนมัติ (หลังบ้านตอบช้าอยู่แล้ว ซ้ำจะยิ่งรอนาน) — ให้ผู้ใช้เลือกลองใหม่
                if (!isRead || attempt >= 2 || /เซสชัน|CSRF/.test(String(error.message))) throw (error instanceof TypeError ? new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ (อินเทอร์เน็ตหลุดหรือเซิร์ฟเวอร์กำลังรีสตาร์ท)') : error);
            }
            await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
        }
        const data = await response.json().catch(() => ({}));
        if (response.status === 403) throw new Error('บัญชีนี้ไม่มีสิทธิ์แก้ไขข้อมูลห้องพัก');
        if (!response.ok || !data.success) throw new Error(data.message || 'ทำรายการไม่สำเร็จ');
        return data;
    }
    // opts.silent = โหลดเบื้องหลัง ไม่มีป้าย/ม่านบังหน้า (ใช้หลังบันทึก/ปิดกล่อง/รีเฟรชอัตโนมัติ) · ป้าย "กำลังโหลด" ใช้เฉพาะตอนผู้ใช้กดเปลี่ยนเดือนเอง
    async function load(opts = {}) {
        if (state.loading) { state.again = state.again ? { silent: state.again.silent && !!opts.silent } : { silent: !!opts.silent }; return; }   // กำลังโหลดอยู่ → โหลดซ้ำอีกรอบหลังเสร็จ (ไม่ทิ้งคำขอ)
        state.loading = true;
        if (!state.data) root.innerHTML = (window.AccSkeleton ? window.AccSkeleton.html(5, 'กำลังโหลดค่าใช้จ่าย') : '<p class="rx-empty">กำลังโหลด…</p>');
        if (!state.data && leaseHost) leaseHost.innerHTML = window.AccSkeleton ? window.AccSkeleton.html(3, 'กำลังโหลดสัญญาเช่า') : '<p class="rx-empty">กำลังโหลด…</p>';
        // โหลดเดือนอื่น (มีข้อมูลเดิมอยู่): ครอบหน้าด้วยข้อความ "กำลังโหลด" + หมุน ให้รู้ว่าระบบกำลังทำงาน
        let overlay = null;
        if (state.data && !opts.silent) {
            root.classList.add('is-loading');
            overlay = document.createElement('div');
            overlay.className = 'rx-loading';
            overlay.setAttribute('role', 'status');
            overlay.innerHTML = `<div><i></i><b>กำลังโหลดข้อมูล ${esc(monthLabel(state.month))}…</b><small>กรุณารอสักครู่</small></div>`;
            root.append(overlay);
            root.querySelectorAll('[data-rx-goto]').forEach(btn => btn.classList.toggle('is-selected', btn.dataset.rxGoto === state.month));
        }
        const want = state.month;   // เดือนที่ขอ — ถ้าระหว่างรอผู้ใช้กดเปลี่ยนเดือน ให้ทิ้งผลเก่า แล้วโหลดเดือนใหม่ต่อ (ไม่ดีดกลับเดือนเดิม)
        try {
            const fresh = await request(`${API}?month=${encodeURIComponent(want)}`);
            if (state.month !== want) return;
            state.data = fresh;
            buildIndex();
            state.month = state.data.month;
            render();
            retryLeft = 4;
            // รอบตั้งเบิก T.1–T.3 อ่านจากชุดตั้งเบิก (แยกจากข้อมูลค่าใช้จ่าย) — เปลี่ยนแล้ววาดป้ายใหม่
            window.AccRounds?.refresh().then(changed => { if (changed && state.data) render(); });
        } catch (error) {
            // มีข้อมูลเดิมอยู่ → คงหน้าเดิมไว้ ไม่ล้างทิ้ง แล้วแจ้งแถบเล็กๆ · ไม่มีข้อมูลเลย → แสดงข้อความ + ปุ่มลองใหม่
            const retry = `<button type="button" class="rx-btn" data-rx-reload>ลองใหม่</button>`;
            if (state.data && opts.silent) { /* โหลดเบื้องหลังไม่สำเร็จ: คงหน้าเดิมไว้ ไม่แสดงแถบรบกวน */ }
            else if (state.data) {
                root.querySelector('.rx-offline')?.remove();
                root.insertAdjacentHTML('afterbegin', `<p class="rx-offline" role="status" style="margin:0 0 8px;padding:8px 12px;border-radius:8px;background:#fff4e5;color:#9a3412;font-size:13px">โหลดข้อมูลล่าสุดไม่สำเร็จ (${esc(error.message)}) — กำลังแสดงข้อมูลเดิม · ${retry}</p>`);
            } else root.innerHTML = `<p class="rx-empty rx-error">${esc(error.message)} ${retry}</p>`;
            if (!state.data && leaseHost) leaseHost.innerHTML = `<p class="rx-empty rx-error">${esc(error.message)} ${retry}</p>`;
            if (retryLeft > 0) { retryLeft -= 1; setTimeout(() => { if (!document.hidden && !dialog.open) load({ silent: true }); }, 15000); }   // ลองใหม่เองห่างกัน 15 วิ ไม่เกิน 4 ครั้ง
        }
        finally {
            state.loading = false; root.classList.remove('is-loading'); overlay?.remove();
            if (state.again) { const next = state.again; state.again = null; load(next); }
        }
    }
    // อัปเดตหน้าทันทีหลังบันทึก (ไม่รอโหลดใหม่จากหลังบ้าน): ใส่ค่าที่เพิ่งบันทึกลงรายการในเครื่อง แล้ววาดใหม่ — แล้วค่อยโหลดจริงเบื้องหลังมาเทียบ
    function patchLocal(no, cat, period, fields) {
        if (!state.data) return;
        const listKey = state.data.cats?.[cat]?.flow ? 'flow' : 'records';
        const list = state.data[listKey] = state.data[listKey] || [];
        let rec = list.find(x => String(x.no) === String(no) && x.cat === cat && x.period === period);
        if (!rec) { rec = { no: Number(no), cat, period, status: '', amount: '', date: '', note: '', files: [], hist: [] }; list.push(rec); }
        Object.assign(rec, fields);
        buildIndex(); render();
    }

    window.addEventListener('pm-changed', () => { if (state.data) load({ silent: true }); });   // ปิดกล่อง "ตั้งเบิกตามรอบ" แล้ว → โหลดข้อมูล/รอบตั้งเบิกใหม่
    // ---------------------------------------------------------------- สถานะของแต่ละช่อง → { tone, text, sub, alert, edit:{cat,period,rec} }
    // ดัชนีค้นหาเร็ว: เดิมทุกช่องค้นรายการทั้งหมดด้วย Array.find (ยูนิต × หมวด × รายการ = ช้าลงเรื่อยๆ) → สร้าง Map ครั้งเดียวตอนโหลดข้อมูล (คงผลเดิม: ตัวที่พบก่อนชนะ)
    const rk = (no, cat, period) => `${no}|${cat}|${period}`;
    const indexOf = list => { const map = new Map(); for (const x of list || []) { const k = rk(x.no, x.cat, x.period); if (!map.has(k)) map.set(k, x); } return map; };
    function buildIndex() { state.rIdx = indexOf(state.data.records); state.fIdx = indexOf(state.data.flow); state.flowPeriods = new Set((state.data.flow || []).map(x => x.period)); }
    const recFor = (cat, period) => (state.data.records || []).find(x => x.cat === cat && x.period === period);
    const recsOf = (no, cat, period) => state.rIdx.get(rk(no, cat, period));

    // ---------------------------------------------------------------- บิลค่าน้ำ/ค่าไฟ: 8 ขั้นตอนต่อเดือน (ตามงานจริงของ GA)
    // ---- ค้นหายูนิตจากข้อมูลอินเทอร์เน็ต: คงเลขศูนย์นำหน้าและค้นบางส่วนได้
    const normSn = t => String(t ?? '').normalize('NFKC').toLocaleLowerCase('th').replace(/[\s\-_\u200b-\u200d\ufeff]/g, '');
    const snMatch = (u, q) => { const k = normSn(q); return !k || (u.nets || []).some(n => [n.account, n.contract, n.serial, n.holder].some(v => normSn(v).includes(k))); };
    const otherKind = rec => rec?.kind === 'internet' ? '🌐 อินเทอร์เน็ต' : 'อื่นๆ' + (rec?.note ? ': ' + rec.note : '');
    const netsLine = u => (u.nets || []).length ? (u.nets || []).map(n => [n.provider, n.package, n.account ? 'Account Number: ' + n.account : '', n.contract ? 'SLT / Contract Number: ' + n.contract : '', n.serial ? 'Serial Number: ' + n.serial : '', n.holder ? 'Name: ' + n.holder : ''].filter(Boolean).join(' · ')).join(' | ') : 'ยังไม่มีข้อมูลอินเทอร์เน็ตในไฟล์อินเตอร์เน็ต';
    const FLOW_CATS = ['water', 'electric', 'other'];
    // ค่าอื่นๆ ลงได้หลายรายการต่อยูนิตต่อเดือน (ค่าเน็ต/ค่าอื่นๆ อย่างละช่อง): ช่อง 2–5 = หมวด other2..other5 ทำงานเหมือน other
    const OTHER_SLOTS = ['other', 'other2', 'other3', 'other4', 'other5'], EXTRA_SLOTS = OTHER_SLOTS.slice(1);
    const isOther = c => OTHER_SLOTS.includes(c);
    const ALL_FLOW = [...FLOW_CATS, ...EXTRA_SLOTS];
    const FLOW_SHORT = ['ตามบิล', 'ได้รับบิล+ลงเว็บ', 'ตั้งเบิก', 'ได้รับเงิน', 'จ่าย+ส่งหลักฐาน'];
    const LAST = 4;
    const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧'];
    const flowSteps = () => state.data.flowSteps || [];
    // รูปหลักฐานบิล: ทุกหมวดที่มีการจ่าย/รับเงิน (ยกเว้นแจ้งยกเลิกเช่า)
    const BILL_CATS = ['water', 'electric', 'gas', 'gas_recv', 'other', 'rent_adv', 'aircon'];
    const anyRec = (no, cat, period) => state.data.cats[cat]?.flow ? flowRec(no, cat, period) : recsOf(no, cat, period);
    const flowRec = (no, cat, period) => state.fIdx.get(rk(no, cat, period));
    const stepOf = rec => !rec ? -1 : rec.status === 'ไม่มีรายการ' ? -2 : flowSteps().indexOf(rec.status);
    const periodHasData = period => state.flowPeriods.has(period);
    const dayPart = text => String(text || '').split(/[ ,]/)[0];
    function flowCell(u, cat, period) {
        const rec = flowRec(u.no, cat, period);
        const today = state.data.today, current = today.slice(0, 7), day = Number(today.slice(8, 10));
        const idx = stepOf(rec);
        const edit = { u, cat, period, rec };
        const base = { idx, rec, edit };
        if (idx === -2) return { ...base, tone: 'na', text: '–', sub: 'ไม่มีรายการ' };
        if (idx === -1) {
            if (period > current) return { ...base, tone: 'na', text: 'ยังไม่มีบิล' };
            if (period === current) return day > 5
                ? { ...base, tone: 'bad', text: 'ยังไม่เริ่ม — เลยวันที่ 5', sub: 'ต้องตั้งเบิกไม่เกินวันที่ 5', alert: cat, late: true }
                : { ...base, tone: 'bad', text: 'ยังไม่เริ่ม', sub: 'ตามบิลกับเจ้าของบ้าน (1–5)', alert: cat };
            return periodHasData(period) ? { ...base, tone: 'bad', text: 'ไม่มีข้อมูล', sub: 'เดือนนี้ผ่านไปแล้ว', alert: cat, late: true } : { ...base, tone: 'na', text: 'ยังไม่ได้บันทึก' };
        }
        const done = idx >= LAST;
        // สี: ยังไม่เริ่ม/ตามบิล = แดง · ได้รับบิล→เตรียมนำไปจ่าย (②–⑥) = ส้ม · จ่ายเรียบร้อย/บันทึกบิลแล้ว = เขียว
        let tone = done ? 'ok' : idx === 0 ? 'bad' : 'warn', late = false;
        if (!done && ((period === current && idx < 2 && day > 5) || period < current)) late = true;
        const sub = [isOther(cat) ? otherKind(rec) : '', rec.date, rec.files?.length ? `📷 ${rec.files.length}` : ''].filter(Boolean).join(' · ');
        return { ...base, amount: amtOf(rec.amount) ? rec.amount : '', tone, late, text: `${idx + 1}/${LAST + 1} ${flowSteps()[idx]}`, sub, alert: done ? '' : cat };
    }
    function monthSummary(period, units) {
        let total = 0, done = 0, billed = 0;
        for (const u of units) for (const cat of ALL_FLOW) { const rr = flowRec(u.no, cat, period); if (EXTRA_SLOTS.includes(cat) && !rr) continue; total++; const i = stepOf(rr); if (i >= LAST) done++; if (i >= 1) billed++; }   // ช่องค่าอื่นๆ เพิ่มเติม นับเฉพาะที่ลงไว้
        return { total, done, billed };
    }
    const fileUrls = new Map();
    async function fileUrl(id) {
        if (fileUrls.has(id)) return fileUrls.get(id);
        const response = await window.authFetch(`${API}/file/${encodeURIComponent(id)}`, { cache: 'force-cache' });
        if (!response.ok) throw new Error('เปิดไฟล์ไม่ได้');
        const url = URL.createObjectURL(await response.blob());
        fileUrls.set(id, url);
        return url;
    }
    // โหลดรูปย่อ (ดึงผ่าน authFetch เป็น blob) เฉพาะที่อยู่บนจอ
    function hydrateThumbs(scope) {
        (scope || root).querySelectorAll('img[data-rx-src]').forEach(img => {
            const id = img.dataset.rxSrc; img.removeAttribute('data-rx-src');
            fileUrl(id).then(url => { img.src = url; }).catch(() => { img.replaceWith(Object.assign(document.createElement('span'), { className: 'rx-thumb-err', textContent: '⚠' })); });
        });
    }
    const thumbHtml = (rec, cat, removable, step = null) => (rec?.files || []).map((f, i) => step !== null && Number(f.step) !== step ? '' : `<span class="rx-thumb-wrap"><button type="button" class="rx-thumb" data-rx-view="${esc([cat, rec.no, rec.period, i].join('|'))}" title="${esc(f.name || 'รูปบิล')} · ${esc(f.at || '')}">${f.mime === 'application/pdf' ? '<span class="rx-pdf">📄 PDF</span>' : `<img alt="" data-rx-src="${esc(f.id)}">`}</button>${removable ? `<button type="button" class="rx-thumb-del" data-rx-delfile="${esc(f.id)}" title="เอารูปนี้ออก">✕</button>` : ''}</span>`).join('');
    const histDate = (rec, step) => { const h = (rec?.hist || []).filter(x => x.s === step).pop(); return h ? dayPart(h.at) : ''; };
    function stepperHtml(c, cat) {
        const rec = c.rec, idx = c.idx;
        return `<ol class="rx-steps">${flowSteps().map((name, i) => `<li class="${i < idx ? 'is-done' : i === idx ? 'is-current' : ''}"><i>${i < idx || (i === idx && idx >= LAST) ? '✓' : i + 1}</i><b>${esc(FLOW_SHORT[i])}</b><small>${esc(histDate(rec, name))}</small></li>`).join('')}</ol>`;
    }
    function flowDetail(r, units) {
        const months = [-2, -1, 0, 1].map(n => shiftMonth(state.month, n));
        return `<tr class="rx-detail"><td colspan="8"><div class="rx-detail-box">${[...FLOW_CATS, ...EXTRA_SLOTS.filter(sl => flowRec(r.u.no, sl, state.month))].map(cat => {
            const c = r.cells[cat] || flowCell(r.u, cat, state.month), rec = c.rec, next = flowSteps()[c.idx + 1];
            const hist = months.map(m => { const cc = flowCell(r.u, cat, m); return `<button type="button" class="rx-mini is-${cc.tone}${m === state.month ? ' is-selected' : ''}" data-rx-goto="${m}" title="${esc(cc.text)}"><b>${esc(monthLabel(m))}</b><span>${cc.idx >= 0 ? CIRCLED[cc.idx] + ' ' + esc(FLOW_SHORT[cc.idx]) : esc(cc.text)}</span></button>`; }).join('');
            return `<section class="rx-flow"><header><h4>${esc(state.data.cats[cat].label)} — ${esc(monthLabel(state.month))}</h4><span class="rx-chip is-${c.tone}">${esc(c.text)}</span></header>
                ${c.idx >= -1 ? stepperHtml(c, cat) : ''}
                <p class="rx-meta">${rec ? `${rec.amount ? `จำนวนเงิน LKR ${num(rec.amount)} · ` : ''}${rec.date ? `วันที่ ${esc(rec.date)} · ` : ''}บันทึกล่าสุดโดย ${esc(rec.by || '-')} ${esc(rec.at || '')}${rec.note ? ` · หมายเหตุ: ${esc(rec.note)}` : ''}` : 'ยังไม่มีการบันทึกในเดือนนี้'}</p>
                <div class="rx-thumbs">${thumbHtml(rec, cat, false) || '<span class="rx-nophoto">ยังไม่มีรูปบิล</span>'}</div>
                <div class="rx-flow-actions"><button type="button" class="rx-btn" data-rx-cell="${(state.cells.push(c.edit), state.cells.length - 1)}">✎ ทำขั้นตอน / แนบรูป</button>${next && c.idx >= -1 && c.idx < LAST ? `<button type="button" class="rx-btn rx-primary" data-rx-next="${state.cells.length - 1}">▶ ทำขั้น ${CIRCLED[c.idx + 1]} ${esc(next)}</button>` : ''}</div>
                <div class="rx-hist"><span>ย้อนหลัง / เดือนถัดไป:</span>${hist}</div></section>`;
        }).join('')}</div></td></tr>`;
    }
    function monthCell(u, cat) {
        if (state.data.cats[cat]?.flow) return flowCell(u, cat, state.month);
        const rec = recsOf(u.no, cat, state.month);
        const current = state.data.today.slice(0, 7);
        const future = state.month > current;
        const def = state.data.cats[cat];
        const money = rec?.amount ? `LKR ${num(rec.amount)}` : '';
        if (cat === 'gas_recv') {
            const gas = recsOf(u.no, 'gas', state.month);
            if (gas?.status === 'ไม่มีรายการ' && !rec) return { tone: 'na', text: '–', edit: { u, cat, period: state.month, rec } };
        }
        if (!rec) return future ? { tone: 'na', text: '–', edit: { u, cat, period: state.month, rec } } : { tone: 'bad', text: def.states[1], alert: cat, edit: { u, cat, period: state.month, rec } };
        const done = rec.status === def.states[0];
        return { tone: rec.status === 'ไม่มีรายการ' ? 'na' : done ? 'ok' : (cat === 'gas_recv' ? 'warn' : 'bad'), text: rec.status === 'ไม่มีรายการ' ? '–' : (done ? '✓ ' : '') + rec.status, amount: money ? rec.amount : '', sub: [isOther(cat) ? otherKind(rec) : '', rec.date].filter(Boolean).join(' · '), alert: done || rec.status === 'ไม่มีรายการ' ? '' : cat, edit: { u, cat, period: state.month, rec } };
    }
    // รอบ (ค่าเช่าล่วงหน้า / ล้างแอร์): ครบกำหนดทุก N เดือนนับจากวันเริ่ม — ดูรอบล่าสุดที่ถึง (หรือใกล้ถึงภายใน 30 วัน)
    // งวดจริงจากแท็บ "สัญญาเช่า" / "ตารางล้างแอร์" ของไฟล์ทะเบียน — จ่าย/ทำแล้วเมื่อไฟล์ระบุ หรือบันทึกไว้จากหน้าเว็บ
    const SHEET_TAB = { rent_adv: 'สัญญาเช่า', aircon: 'ตารางล้างแอร์' };
    const sortKey = d => { const x = parseDmy(d); return x ? iso(x) : ''; };
    function scheduleCell(u, cat, sched) {
        const today = parseIso(state.data.today);
        const [doneWord, openWord] = state.data.cats[cat].states;
        const items = sched.items.map(x => {
            const due = parseDmy(x.date), rec = recsOf(u.no, cat, iso(due));
            return { n: x.n, due, rec, done: rec ? rec.status === doneWord : x.done };
        }).sort((a, b) => a.due - b.due);
        const open = items.filter(x => !x.done), next = open[0], paid = items.filter(x => x.done && (!next || x.due < next.due)).pop();
        const old = sched.end && sortKey(u.end) > sortKey(sched.end) ? ' · ตารางยังเป็นสัญญาเก่า (หมด ' + sched.end + ')' : '';
        const editOf = x => ({ u, cat, period: iso(x.due), rec: x.rec, due: x.due });
        // มีช่องวันที่ที่อ่านไม่ได้ → ห้ามสรุปว่าจ่าย/ทำครบ
        const bad = sched.unreadable ? ` · มีวันที่งวดอ่านไม่ได้ ${sched.unreadable} ช่อง` : '';
        const unsure = x => ({ tone: 'warn', text: 'ตรวจวันที่งวด', sub: `แท็บ "${SHEET_TAB[cat]}" มีวันที่งวดอ่านไม่ได้ ${sched.unreadable} ช่อง`, edit: x ? editOf(x) : null, alert: cat + ':check', noData: true });
        if (bad && (!next || daysBetween(today, next.due) > 30)) return unsure(next || items[items.length - 1]);
        if (!next) { const last = items[items.length - 1]; return { tone: 'ok', text: `✓ ${doneWord}ครบทุกงวด`, sub: `งวดที่ ${last.n} · ${dmy(last.due)}${old}`, edit: editOf(last) }; }
        const days = daysBetween(today, next.due), head = `งวดที่ ${next.n} · ${dmy(next.due)}`;
        const late = open.filter(x => x.due < today).length;
        if (days < 0) return { tone: 'bad', text: `เลยกำหนด ${-days} วัน`, sub: `${head} · ${openWord}${late > 1 ? ` · ค้าง ${late} งวด` : ''}${old}${bad}`, alert: cat + ':over', edit: editOf(next) };
        if (days <= 30) return { tone: 'warn', text: days === 0 ? 'ครบกำหนดวันนี้' : `อีก ${days} วัน`, sub: `${head} · ${openWord}${old}${bad}`, alert: cat + ':soon', edit: editOf(next) };
        if (paid) return { tone: 'ok', text: `✓ ${doneWord}`, sub: `งวดที่ ${paid.n} · ถัดไป ${dmy(next.due)}${old}`, edit: editOf(paid) };
        return { tone: 'na', text: `ถัดไป ${dmy(next.due)}`, sub: `งวดที่ ${next.n}${old}`, edit: editOf(next) };
    }
    function cycleCell(u, cat, cycle, sched) {
        if (sched?.items?.length) return scheduleCell(u, cat, sched);
        if (sched?.unreadable) return { tone: 'warn', text: 'ตรวจวันที่งวด', sub: `แท็บ "${SHEET_TAB[cat]}" มีวันที่งวดอ่านไม่ได้ ${sched.unreadable} ช่อง`, edit: null, alert: cat + ':check', noData: true };
        if (sched === null) return { tone: 'na', text: 'อ่านตารางงวดไม่ได้', sub: `ตรวจแท็บ "${SHEET_TAB[cat]}" ในไฟล์ทะเบียน`, edit: null, noData: true };
        if (sched && !cycle.months) return { tone: 'na', text: 'ไม่มีข้อมูลงวด', sub: sched.found ? `ยังไม่ลงวันที่งวดในแท็บ "${SHEET_TAB[cat]}"` : `ยังไม่มียูนิตนี้ในแท็บ "${SHEET_TAB[cat]}"`, edit: null, noData: true };
        const today = parseIso(state.data.today);
        const start = parseDmy(cycle.start);
        if (cat === 'rent_adv' && !parseDmy(u.end)) return { tone: 'na', text: 'ยังไม่มีข้อมูลสัญญา', sub: 'ระบุวันสัญญาในทะเบียนก่อน', edit: null, noData: true };
        if (!start || !cycle.months) return { tone: 'na', text: 'ยังไม่ตั้งรอบ', edit: null };
        let k = 0;
        while (addMonths(start, (k + 1) * cycle.months) <= new Date(today.getTime() + 30 * DAY)) k++;
        const due = addMonths(start, k * cycle.months);
        const next = addMonths(start, (k + 1) * cycle.months);
        const rec = recsOf(u.no, cat, iso(due));
        const doneWord = state.data.cats[cat].states[0];
        const edit = { u, cat, period: iso(due), rec, due };
        const head = `รอบ ${dmy(due)}`;
        if (due > new Date(today.getTime() + 30 * DAY)) return { tone: 'na', text: `ถัดไป ${dmy(due)}`, sub: `ทุก ${cycle.months} เดือน`, edit };
        if (rec && rec.status === doneWord) return { tone: 'ok', text: `✓ ${doneWord}`, sub: `${head} · ถัดไป ${dmy(next)}`, edit };
        const days = daysBetween(today, due);
        if (days < 0) return { tone: 'bad', text: `เลยกำหนด ${-days} วัน`, sub: `${head} · ${state.data.cats[cat].states[1]}`, alert: cat + ':over', edit };
        return { tone: 'warn', text: days === 0 ? 'ครบกำหนดวันนี้' : `อีก ${days} วัน`, sub: `${head} · ${state.data.cats[cat].states[1]}`, alert: cat + ':soon', edit };
    }
    // สัญญาเช่า: ต้องแจ้งยกเลิกล่วงหน้า 3 เดือนก่อนหมดสัญญา
    function noticeCell(u) {
        const today = parseIso(state.data.today);
        const end = parseDmy(u.end);
        if (!end) return { tone: 'na', text: 'ยังไม่ระบุวันที่สัญญา', sub: 'ยังไม่มีวันเริ่ม/สิ้นสุดสัญญาในทะเบียน', edit: null };
        const deadline = addMonths(end, -3);
        const rec = recsOf(u.no, 'notice', iso(end));
        const edit = { u, cat: 'notice', period: iso(end), rec, due: deadline };
        const sub = `หมดสัญญา ${dmy(end)}`;
        if (rec && rec.status === 'แจ้งแล้ว') return { tone: 'ok', text: '✓ แจ้งยกเลิกแล้ว', sub, edit };
        const nFiles = rec?.files?.length ? ` · 📄 ${rec.files.length}` : '';
        if (rec && rec.status === 'ต่อสัญญาใหม่แล้ว') return { tone: 'ok', text: '✓ ต่อสัญญาใหม่แล้ว', sub: `${sub}${nFiles} · อัปเดตวันสิ้นสุดใหม่ในทะเบียน`, edit };
        if (rec && rec.status === 'ไม่ต่อสัญญา') return { tone: 'na', text: 'ไม่ต่อสัญญา', sub, edit };
        if (today > end) return { tone: 'bad', text: 'หมดสัญญาแล้ว — ยังไม่ได้ต่อสัญญา', sub: `${sub} · กดเพื่อระบุว่าต่อสัญญาใหม่แล้วหรือยัง`, alert: 'notice:over', edit };
        const toDeadline = daysBetween(today, deadline);
        if (toDeadline <= 0) return { tone: 'bad', text: `ถึงกำหนดแจ้งยกเลิก (เหลือ ${daysBetween(today, end)} วันก่อนหมดสัญญา)`, sub: `ต้องแจ้งภายใน ${dmy(deadline)} · ${sub}`, alert: 'notice:due', edit };
        if (toDeadline <= 30) return { tone: 'warn', text: `ต้องแจ้งภายใน ${toDeadline} วัน`, sub: `${dmy(deadline)} · ${sub}`, alert: 'notice:soon', edit };
        return { tone: 'na', text: sub, sub: `แจ้งยกเลิกภายใน ${dmy(deadline)}`, edit };
    }

    // ชื่อหน้าของแต่ละรายการ (การ์ดบนหน้าค่าใช้จ่าย + หัวหน้าเมื่อกดเข้าไป)
    const PAGES = { 'rx-util': 'ค่าน้ำ ค่าไฟ ค่าแก๊ส ค่าอื่นๆ (สาธารณูปโภค)', 'rx-rent': 'ค่าเช่าล่วงหน้า', 'rx-air': 'รอบล้างแอร์', 'rx-hist': 'ประวัติค่าน้ำ ค่าไฟ (รายเดือน)' };
    window.AccExpensePages = PAGES;

    // ยอดรวมต่อยูนิต: logged = บิลที่ลงเว็บแล้ว (ขั้น ② ขึ้นไป + ค่าแก๊สที่บันทึกยอดแล้ว) · claimed = บิลที่ตั้งเบิกแล้ว (ขั้น ③ ขึ้นไป + ค่าแก๊สที่จ่ายแล้ว) · บิลที่ยังตามอยู่ไม่นับ
    let barWatch = null;
    function watchBar() {   // อัปเดตความสูงแถบเมื่อแสดง/ย่อขยาย (ข้ามตอนแถบถูกซ่อน = สูง 0)
        const bar = document.querySelector('.dx-pagebar'); if (!bar || barWatch === bar) return;
        barWatch = bar;
        const set = () => { if (bar.offsetHeight > 0) root.style.setProperty('--rx-bar-h', bar.offsetHeight + 'px'); };
        set();
        if (window.ResizeObserver) new ResizeObserver(set).observe(bar);
    }
    const amtOf = v => Number(String(v ?? '').replace(/,/g, '')) || 0;   // ยอดที่พิมพ์มีจุลภาคได้ เช่น 1,250
    function billTotals(u) {
        let logged = 0, claimed = 0, nLogged = 0, nClaimed = 0;
        for (const cat of ALL_FLOW) {
            const rr = flowRec(u.no, cat, state.month); if (!rr) continue;
            const i = stepOf(rr), amt = amtOf(rr.amount);
            if (i >= 1) { logged += amt; nLogged++; }
            if (i >= 2) { claimed += amt; nClaimed++; }
        }
        const gas = recsOf(u.no, 'gas', state.month);
        if (gas && gas.status !== 'ไม่มีรายการ' && amtOf(gas.amount)) {
            const g = amtOf(gas.amount); logged += g; nLogged++;
            if (gas.status === state.data.cats.gas.states[0]) { claimed += g; nClaimed++; }
        }
        return { logged: Math.ceil(Math.round(logged * 100) / 100) || 0, claimed: Math.round(claimed * 100) / 100, nLogged, nClaimed };
    }
    const totCell = (v, n, cls) => !n && cls === 'is-claimed' ? `<td class="rx-tot is-blank"></td>` : n ? `<td class="rx-tot ${cls}"><b class="${v < 0 ? 'is-neg' : ''}">${num(v)}</b><small>LKR · ${n} บิล</small></td>` : `<td class="rx-tot is-zero ${cls}"><b>–</b><small>ยังไม่มีบิล</small></td>`;

    // ---------------------------------------------------------------- แสดงผล
    function render() {
        const d = state.data;
        const units = d.units.filter(u => u.status === 'ทำสัญญาแล้ว');
        state.cells = [];
        const rows = units.map(u => {
            const cells = {};
            for (const cat of MONTH_CATS) cells[cat] = monthCell(u, cat);
            cells.rent_adv = cycleCell(u, 'rent_adv', u.rentCycle, u.rentSched);
            cells.aircon = cycleCell(u, 'aircon', u.airCycle, u.airSched);
            cells.notice = noticeCell(u);
            const flagged = Object.values(cells).some(c => c.alert);
            return { u, cells, flagged, tot: billTotals(u) };
        });
        // แจ้งเตือนสรุป
        const count = pred => rows.reduce((n, r) => n + Object.values(r.cells).filter(pred).length, 0);
        const labelOf = cat => d.cats[cat].label;
        const unpaid = cat => rows.filter(r => r.cells[cat].alert === cat).length;
        const alerts = [];
        const extraCells = r => EXTRA_SLOTS.filter(sl => flowRec(r.u.no, sl, state.month)).map(sl => flowCell(r.u, sl, state.month));
        const extraN = pick => rows.reduce((n, r) => n + extraCells(r).filter(pick).length, 0);
        const flowLate = FLOW_CATS.map(c => [c, rows.filter(r => r.cells[c].late).length + (c === 'other' ? extraN(x => x.late) : 0)]).filter(([, n]) => n);
        const flowOpen = FLOW_CATS.map(c => [c, rows.filter(r => r.cells[c].alert === c && !r.cells[c].late).length + (c === 'other' ? extraN(x => x.alert && !x.late) : 0)]).filter(([, n]) => n);
        if (flowLate.length) alerts.push(['bad', `บิลค่าน้ำ/ไฟ/อื่นๆ ${monthLabel(state.month)} เลยกำหนดหรือค้างขั้นตอน ${flowLate.reduce((n, [, v]) => n + v, 0)} รายการ — ${flowLate.map(([c, n]) => `${labelOf(c)} ${n}`).join(' · ')}`, 'flow']);
        if (flowOpen.length) alerts.push(['warn', `บิลค่าน้ำ/ไฟ/อื่นๆ ${monthLabel(state.month)} ที่ยังไม่ครบ 5 ขั้นตอน ${flowOpen.reduce((n, [, v]) => n + v, 0)} รายการ — ${flowOpen.map(([c, n]) => `${labelOf(c)} ${n}`).join(' · ')}`, 'flow']);
        const unpaidList = MONTH_CATS.filter(c => c !== 'gas_recv' && !FLOW_CATS.includes(c)).map(c => [c, unpaid(c)]).filter(([, n]) => n);
        if (unpaidList.length) alerts.push(['bad', `ค่าใช้จ่ายเดือน ${monthLabel(state.month)} ที่ยังไม่จ่าย ${unpaidList.reduce((n, [, v]) => n + v, 0)} รายการ — ${unpaidList.map(([c, n]) => `${labelOf(c)} ${n}`).join(' · ')}`, 'unpaid']);
        if (unpaid('gas_recv')) alerts.push(['warn', `ยังไม่ได้รับค่าแก๊สจากพนักงาน ${unpaid('gas_recv')} ยูนิต`, 'unpaid']);
        for (const [cat, name] of [['rent_adv', 'ค่าเช่าล่วงหน้า'], ['aircon', 'ล้างแอร์']]) {
            const over = rows.filter(r => r.cells[cat].alert === cat + ':over').length, soon = rows.filter(r => r.cells[cat].alert === cat + ':soon').length;
            if (over) alerts.push(['bad', `เลยกำหนด${name} ${over} ยูนิต`, 'cycle']);
            if (soon) alerts.push(['warn', `ใกล้ถึงกำหนด${name} (ภายใน 30 วัน) ${soon} ยูนิต`, 'cycle']);
        }
        const nDue = rows.filter(r => ['notice:due', 'notice:over'].includes(r.cells.notice.alert)).length, nSoon = rows.filter(r => r.cells.notice.alert === 'notice:soon').length;
        // กรอง "เฉพาะที่ต้องดำเนินการ" แยกตามกล่อง (เดิมใช้ธงรวมทุกคอลัมน์ ทำให้ยูนิตที่ค้างเรื่องอื่นโผล่ในกล่องที่ไม่เกี่ยว)
        const utilFlag = r => MONTH_CATS.some(c => r.cells[c].alert) || extraCells(r).some(x => x.alert);
        const shown = rows.filter(r => snMatch(r.u, state.serial));
        const rentShown = rows, airShown = rows, leaseShown = rows;
        const current = d.today.slice(0, 7);
        // รายการคงค้างของเดือน = บิล (ยูนิต × น้ำ/ไฟ/อื่นๆ) ที่ยังไม่ถึงขั้นตั้งเบิก (ยังไม่ตามบิล/ยังไม่มีบิล/ได้บิลแล้วแต่ยังไม่ตั้งเบิก) · ไม่นับ "ไม่มีรายการ"
        // เดือนนี้นับเสมอ · เดือนอื่นนับเมื่อมีข้อมูลของเดือนนั้นแล้ว (เดือนที่ยังไม่เคยบันทึกไม่แจ้งค้างเป็นร้อยรายการ) · เดือนนอกช่วงข้อมูลที่โหลดมา = ไม่รู้ จึงไม่แจ้ง
        const inWindow = m => m >= shiftMonth(state.month, -3) && m <= shiftMonth(state.month, 1);
        const outstandingOf = m => {
            if (!inWindow(m) || (m !== current && !periodHasData(m))) return 0;
            let n = 0;
            for (const u of units) for (const cat of ALL_FLOW) { const rr = flowRec(u.no, cat, m); if (EXTRA_SLOTS.includes(cat) && !rr) continue; const i = stepOf(rr); if (i !== -2 && i < 2) n++; }   // ช่องค่าอื่นๆ เพิ่มเติม นับเฉพาะที่ลงไว้แล้ว
            return n;
        };
        const monthStrip = [-2, -1, 0, 1].map(n => {
            const m = shiftMonth(state.month, n), sum = monthSummary(m, units), isFuture = m > current, has = periodHasData(m);
            const tag = m === current ? 'เดือนนี้' : m < current ? 'เดือนก่อน' : 'เดือนถัดไป';
            const pct = sum.total ? Math.round((isFuture ? sum.billed : sum.done) / sum.total * 100) : 0;
            const text = isFuture ? (sum.billed ? `บิลมาแล้ว ${sum.billed}/${sum.total}` : 'ยังไม่มีบิลมา') : has ? `เสร็จสิ้น ${sum.done}/${sum.total}` : 'ยังไม่ได้บันทึก';
            return `<button type="button" class="rx-mstep${m === state.month ? ' is-selected' : ''}${m === current ? ' is-current' : ''}" data-rx-goto="${m}"><small>${tag}</small><b>${esc(monthLabel(m))}</b><span class="rx-bar"><i style="width:${pct}%"></i></span><em>${esc(text)}</em>${(() => { const tags = window.AccRounds?.badges(m, d.today, outstandingOf(m)) || ''; return tags ? `<span class="rd-tags">${tags}</span>` : ''; })()}</button>`;
        }).join('');
        const amtHtml = c => c.amount ? `<strong class="rx-amt${amtOf(c.amount) < 0 ? ' is-neg' : ''}">${esc(num(c.amount))}<small>LKR</small></strong>` : '';
        const chipHtml = (c, key) => {
            if (!c.edit) return `<span class="rx-chip is-${c.tone}">${amtHtml(c)}<b>${esc(c.text)}</b>${c.sub ? `<small class="rx-why">${esc(c.sub)}</small>` : ''}</span>`;
            state.cells.push(c.edit);
            return `<button type="button" class="rx-chip is-${c.tone}" data-rx-cell="${state.cells.length - 1}" title="กดเพื่อบันทึก/แก้ไข">${amtHtml(c)}<b>${esc(c.text)}</b>${c.sub ? `<small>${esc(c.sub)}</small>` : ''}${c.edit.rec?.files?.length ? `<small class="rx-clip">📎 ${c.edit.rec.files.length}</small>` : ''}</button>`;
        };
        // ค่าอื่นๆ มากกว่า 1 รายการ: ใต้ช่องแรกแสดงรายการที่ลงเพิ่ม + ปุ่ม "เพิ่มอีกรายการ" (ค่าเน็ตหรือค่าอื่นๆ แต่ละอย่างหนึ่งรายการ)
        const extraOther = r => {
            const out = []; let freeSlot = '';
            for (const slot of EXTRA_SLOTS) {
                const rr = flowRec(r.u.no, slot, state.month);
                if (rr) out.push(chipHtml(flowCell(r.u, slot, state.month))); else if (!freeSlot) freeSlot = slot;
            }
            const first = r.cells.other;
            const canAdd = freeSlot && first && first.idx !== -1;   // ช่องแรกลงแล้วจึงเพิ่มรายการถัดไปได้
            return out.join('') + (canAdd ? `<button type="button" class="rx-btn rx-addother" data-rx-addother="${esc(r.u.no + '|' + freeSlot)}" title="ลงค่าเน็ตหรือค่าอื่นๆ เพิ่มอีกรายการของยูนิตนี้">＋ เพิ่มค่าอื่นๆ อีกรายการ</button>` : '');
        };
        const AB = window.AccBox;
        const emptyRow = (cols, text) => `<tr><td colspan="${cols}" class="rx-empty">${text}</td></tr>`;
        const unitCell = (r, withToggle) => `<td>${withToggle ? `<button type="button" class="rx-toggle" data-rx-toggle="${r.u.no}" aria-expanded="${state.open.has(r.u.no)}" title="${state.open.has(r.u.no) ? 'ย่อ' : 'ขยายดูขั้นตอนและรูปบิล'}">${state.open.has(r.u.no) ? '▾' : '▸'}</button>` : ''}<span class="rx-unit"><b>${esc(r.u.project)}</b><small>${esc(r.u.unit)} · ลำดับ ${esc(r.u.no)}</small>${r.u.company ? `<small class="rx-co" title="บริษัท (จากแท็บบันทึกค่าน้ำค่าไฟ)">${esc(r.u.company)}</small>` : ''}${withToggle && state.serial ? `<small class="rx-sn-hit">🌐 ${esc(netsLine(r.u))}</small>` : ''}</span></td>`;
        const done = '🎉 ไม่มีรายการที่ต้องดำเนินการ', none = 'ยังไม่มียูนิตที่ทำสัญญาแล้ว';
        const utilBody = `<div class="rx-mstrip" aria-label="บิลค่าน้ำ/ไฟรายเดือน">${monthStrip}</div>
            <div class="rx-wrap"><table class="rx-table rx-t-util">
                <thead><tr><th>ที่พัก / ยูนิต</th><th class="rx-th-tot" title="รวมยอดบิลที่นำมาลงเว็บแล้วของเดือนนี้ (ไม่นับบิลที่ยังตามอยู่)">ยอดบิลที่ลงแล้ว</th><th class="rx-th-tot" title="รวมยอดบิลที่ตั้งเบิกแล้ว (ขั้นตั้งเบิกขึ้นไป)">ยอดที่ตั้งเบิกแล้ว</th>${MONTH_CATS.map(c => c === 'other' ? `<th class="rx-th-sn">${esc(labelOf(c))}<label><small>ค้นหา Account Number / SLT Number / Contract Number / Serial Number / Name</small><input type="search" class="rx-sn" data-rx-serial aria-label="ค้นหา Account Number หรือ SLT Number หรือ Contract Number หรือ Serial Number หรือ Name" placeholder="🔎 พิมพ์หมายเลขหรือชื่อ" value="${esc(state.serial)}" autocomplete="off"></label>${state.serial ? `<small>พบ ${shown.length} ยูนิต</small>` : ''}</th>` : `<th>${esc(labelOf(c))}</th>`).join('')}</tr></thead>
                <tbody>${shown.map(r => { const open = state.open.has(r.u.no); return `<tr class="${utilFlag(r) ? 'is-flag' : ''}${open ? ' is-open' : ''}">${unitCell(r, true)}${totCell(r.tot.logged, r.tot.nLogged, 'is-logged')}${totCell(r.tot.claimed, r.tot.nClaimed, 'is-claimed')}${MONTH_CATS.map(c => `<td>${chipHtml(r.cells[c])}${c === 'other' ? extraOther(r) : ''}</td>`).join('')}</tr>${open ? flowDetail(r, units) : ''}`; }).join('') || emptyRow(8,rows.length ? done : none)}</tbody>
            </table></div>`;
        const rentBody = `<div class="rx-wrap"><table class="rx-table rx-t-cycle"><thead><tr><th>ที่พัก / ยูนิต</th><th>ค่าเช่า/เดือน</th><th>รอบจ่ายค่าเช่าล่วงหน้า</th></tr></thead>
                <tbody>${rentShown.map(r => `<tr class="${r.cells.rent_adv.alert ? 'is-flag' : ''}">${unitCell(r, false)}<td>${r.u.rent ? num(r.u.rent) : '-'}${r.u.rentSched?.rent && r.u.rentSched.rent !== r.u.rent ? `<small class="rx-diff">⚠ แท็บสัญญาเช่า ${num(r.u.rentSched.rent)}</small>` : ''}</td><td>${chipHtml(r.cells.rent_adv)}</td></tr>`).join('') || emptyRow(3, rows.length ? done : none)}</tbody></table></div>`;
        const airCtx = { rec: recsOf, doneWord: d.cats.aircon.states[0], steps: flowSteps() };
        // บิลน้ำ/ไฟของเดือนก่อนที่ยังไม่ถึงขั้น ② (ยังไม่ได้ลงเว็บ) — ให้กล่อง "ตั้งเบิก" เลือกเพิ่มเข้าชุดได้เอง · เฉพาะเดือนที่มีข้อมูลและอยู่ในช่วงที่โหลดมา
        const pastMonths = [-3, -2, -1].map(n => shiftMonth(current, n)).filter(m => inWindow(m) && periodHasData(m));
        const pastBills = m => units.flatMap(u => ['water', 'electric'].map(cat => ({ u, cat, rec: flowRec(u.no, cat, m), step: stepOf(flowRec(u.no, cat, m)) }))).filter(x => x.step !== -2 && x.step < 1).map(x => ({ no: x.u.no, project: x.u.project, unit: x.u.unit, cat: x.cat, period: m, amount: x.rec?.amount || '', step: x.step }));
        window.AccExpenseData = () => ({ today: d.today, units, ctx: airCtx, pastMonths, pastBills, monthLabel });   // ให้กล่อง "ตั้งเบิกค่าล้างแอร์" (accommodation-payments.js) ดึงรอบล้างแอร์ไปแสดง
        const airHistory = r => window.AccAir ? window.AccAir.historyHtml(window.AccAir.items(r.u, airCtx), d.today) : '';
        const airBody = `<div class="rx-wrap"><table class="rx-table rx-t-cycle"><thead><tr><th>ที่พัก / ยูนิต</th><th>รอบล้างแอร์</th></tr></thead>
                <tbody>${airShown.map(r => `<tr class="${r.cells.aircon.alert ? 'is-flag' : ''}">${unitCell(r, false)}<td>${chipHtml(r.cells.aircon)}${airHistory(r)}</td></tr>`).join('') || emptyRow(2, rows.length ? done : none)}</tbody></table></div>`;
        const cycleBadges = cat => { const over = rows.filter(r => r.cells[cat].alert === cat + ':over').length, soon = rows.filter(r => r.cells[cat].alert === cat + ':soon').length; const unknown = rows.filter(r => r.cells[cat].noData).length; return (over ? AB.badge(`เลยกำหนด ${over}`, 'bad') : '') + (soon ? AB.badge(`ใกล้ถึง ${soon}`, 'warn') : '') + (unknown ? AB.badge(`ไม่มีข้อมูล/ต้องตรวจงวด ${unknown}`) : '') + (!over && !soon && !unknown ? AB.badge('✓ เรียบร้อย', 'ok') : ''); };
        // หน้าค่าใช้จ่าย = การ์ด 4 ใบ กดแล้วเปิดเป็นหน้าของรายการนั้นเต็มจอ (accommodation-dashboard.js สลับหน้าให้ด้วย data-sub)
        const pages = [
            ['rx-util', '💧', 'น้ำ ไฟ แก๊ส ค่าอื่นๆ ที่ต้องจ่ายรายเดือน', '', utilBody],
            ['rx-rent', '🏷️', 'งวดตามแท็บ "สัญญาเช่า" ในไฟล์ทะเบียน', cycleBadges('rent_adv'), rentBody],
            ['rx-air', '❄️', 'งวดตาม "ตารางล้างแอร์" ในไฟล์ทะเบียน', cycleBadges('aircon'), airBody],
            ['rx-hist', '📊', 'ยอดรายยูนิตตามแท็บ "บันทึกค่าน้ำค่าไฟ" ในไฟล์ทะเบียน', window.AccUtilityHistory.latest(d.history) ? AB.badge(window.AccUtilityHistory.latest(d.history)) : '', window.AccUtilityHistory.html(d.history)]
        ];
        window.AccRounds?.paintBar(current, d.today, outstandingOf(current));
        const typing = document.activeElement?.matches?.('[data-uh-q]');   // โหลดซ้ำอัตโนมัติขณะพิมพ์ค้นประวัติ → คืนเคอร์เซอร์ให้
        root.innerHTML = `<div class="rx-menu" aria-label="เลือกรายการค่าใช้จ่าย">${pages.map(([id, icon, desc, badges]) => `<button type="button" class="rx-tile" data-sub-open="${id}"><span class="rx-tile-ico" aria-hidden="true">${icon}</span><b>${esc(PAGES[id])}</b><small>${esc(desc)}</small><span class="rx-tile-badges">${badges}</span></button>`).join('')}</div>`
            + pages.map(([id, , , , body]) => `<section class="rx-page" data-box="${id}" aria-label="${esc(PAGES[id])}">${body}</section>`).join('');
        const again = typing && root.querySelector('[data-uh-q]');
        if (again) { again.focus({ preventScroll: true }); again.setSelectionRange(again.value.length, again.value.length); }
        // สัญญาเช่า (รายปี): ตารางอยู่ในกล่องของหน้า "บ้านพัก" (ใช้ข้อมูลและกล่องบันทึกชุดเดียวกับหน้านี้ ไม่ดึงซ้ำ)
        if (leaseHost) {
            leaseHost.innerHTML = `<div class="rx-wrap"><table class="rx-table rx-t-cycle"><thead><tr><th>ที่พัก / ยูนิต</th><th>หมดสัญญา</th><th>แจ้งยกเลิกเช่าล่วงหน้า 3 เดือน</th></tr></thead>
                <tbody>${leaseShown.map(r => `<tr class="${r.cells.notice.alert ? 'is-flag' : ''}">${unitCell(r, false)}<td>${esc(r.u.end || '-')}</td><td>${chipHtml(r.cells.notice)}</td></tr>`).join('') || emptyRow(3, rows.length ? done : none)}</tbody></table></div>`;
            AB?.setBadges('houses-lease', (nDue ? AB.badge(`ถึงกำหนดแจ้ง ${nDue}`, 'bad') : '') + (nSoon ? AB.badge(`ใกล้ถึง ${nSoon}`, 'warn') : '') + (!nDue && !nSoon ? AB.badge('✓ เรียบร้อย', 'ok') : ''));
        }
        // สรุปให้หน้าภาพรวม (accommodation-dashboard.js)
        const tally = cat => { const flow = d.cats[cat].flow; const cells = rows.map(r => r.cells[cat]).filter(c => c.tone === 'ok' || c.tone === 'bad' || (flow && c.tone === 'warn')); return [d.cats[cat].label, cells.filter(c => c.tone === 'ok').length, cells.length]; };
        const cats = ['water', 'electric', 'gas', 'other'].map(tally);
        const stats = { monthLabel: monthLabel(state.month), cats, paid: cats.reduce((n, c) => n + c[1], 0), total: cats.reduce((n, c) => n + c[2], 0),
            unpaid: ['water', 'electric', 'gas', 'other'].reduce((n, c) => n + unpaid(c), 0), gasPending: unpaid('gas_recv'),
            rentOver: rows.filter(r => r.cells.rent_adv.alert === 'rent_adv:over').length, rentSoon: rows.filter(r => r.cells.rent_adv.alert === 'rent_adv:soon').length,
            airOver: rows.filter(r => r.cells.aircon.alert === 'aircon:over').length, airSoon: rows.filter(r => r.cells.aircon.alert === 'aircon:soon').length, noticeDue: nDue, noticeSoon: nSoon };
        window.__rxStats = stats;
        hydrateThumbs(root);
        watchBar();   // หัวตารางตรึงใต้แถบหัวหน้า

        window.dispatchEvent(new CustomEvent('ro-expense-alerts', { detail: { count: alerts.length, alerts: alerts.map(a => a[1]), stats } }));
    }

    // ---------------------------------------------------------------- กล่องบันทึก
    const dialog = document.createElement('dialog');
    dialog.className = 'rx-dialog';
    root.after(dialog);
    function openCell(index) {
        const c = state.cells[index];
        if (!c) return;
        target = c;
        if (state.data.cats[c.cat].flow) return openFlow(c);
        if (c.cat === 'notice' && parseIso(c.period) && parseIso(c.period) < parseIso(state.data.today)) return openRenewal(c);
        const def = state.data.cats[c.cat];
        const hasAmount = def.kind === 'month' || c.cat === 'rent_adv';
        const rec = c.rec;
        const title = def.label + ' — ' + c.u.project + ' ' + c.u.unit + ' · ' + (def.kind === 'month' ? monthLabel(c.period) : c.cat === 'notice' ? 'สัญญาหมด ' + dmy(parseIso(c.period)) : 'รอบ ' + dmy(parseIso(c.period)));
        const today = dmy(parseIso(state.data.today));
        dialog.innerHTML = `<form data-rx-form="${index}"><h3>${esc(title)}</h3>
            <label>สถานะ<select name="status">${(c.cat === 'notice' ? def.states.slice(0, 2) : def.states).map(s => `<option ${s === (rec?.status || def.states[0]) ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>
            ${isOther(c.cat) ? `<fieldset class="rx-stepopts rx-kind"><legend>ประเภทค่าใช้จ่าย</legend>
                <label class="rx-stepopt"><input type="radio" name="kind" value="internet" ${(rec?.kind || 'internet') === 'internet' ? 'checked' : ''}><span>🌐 ค่าอินเทอร์เน็ต <small>(ไม่ต้องลงหมายเหตุก็ได้)</small></span></label>
                <label class="rx-stepopt"><input type="radio" name="kind" value="other" ${rec?.kind === 'other' ? 'checked' : ''}><span>ค่าอื่นๆ <small>(ต้องลงหมายเหตุว่าเป็นค่าอะไร)</small></span></label>
                <small class="rx-nets">ข้อมูลอินเทอร์เน็ตของยูนิตนี้: ${esc(netsLine(c.u))}</small></fieldset>` : ''}
            ${hasAmount ? `<label>จำนวนเงิน (${def.flow ? 'LKR' : 'บาท'})<input name="amount" inputmode="decimal" value="${esc(rec?.amount || '')}" placeholder="เช่น 1,250"></label>` : ''}
            <label>วันที่ (วัน/เดือน/ปี)${dateInput(rec?.date || today)}</label>
            <label>หมายเหตุ<span data-rx-notehint></span><input name="note" maxlength="200" value="${esc(rec?.note || '')}"></label>
            ${BILL_CATS.includes(c.cat) ? `<details class="rx-files rx-files-fold" open><summary><b>📎 รูปหลักฐานบิลที่จ่าย<span data-rx-filecount>${(rec?.files || []).length ? ' (' + rec.files.length + ')' : ''}</span></b><span class="rx-fold-hint">กดย่อ/ขยาย</span></summary>
                <div class="rx-files-head"><small>กดรูปเพื่อดูขยาย · เลื่อนดูรูปอื่นได้</small><label class="rx-btn rx-upload">＋ แนบรูป / PDF<input type="file" accept="image/*,application/pdf" multiple hidden data-rx-upload></label></div>
                <div class="rx-thumbs" data-rx-dialog-thumbs>${thumbHtml(rec, c.cat, true) || '<span class="rx-nophoto">ยังไม่มีรูปหลักฐาน — ถ้ายังไม่เคยบันทึก ระบบจะบันทึกรายการให้ก่อนแนบรูป</span>'}</div></details>` : ''}
            <p class="rx-hint">${rec ? 'บันทึกล่าสุดโดย ' + esc(rec.by) + ' ' + esc(rec.at) : 'ยังไม่เคยบันทึก'}</p>
            <p class="rx-msg" role="status"></p>
            <div class="rx-actions"><button type="submit" class="rx-btn rx-primary">บันทึก</button><button type="button" class="rx-btn" data-rx-close>ยกเลิก</button></div></form>`;
        if (!dialog.open) dialog.showModal();
        syncKind();
        hydrateThumbs(dialog);
    }
    // ค่าอื่นๆ: เลือกประเภท → บอกว่าต้องลงหมายเหตุหรือไม่
    function syncKind() {
        const f = dialog.querySelector('.rx-kind'); if (!f) return;
        const other = dialog.querySelector('input[name=kind]:checked')?.value === 'other';
        const hint = dialog.querySelector('[data-rx-notehint]'), note = dialog.querySelector('input[name=note]');
        if (hint) hint.textContent = other ? ' * จำเป็น — ระบุว่าเป็นค่าอะไร' : ' (ไม่บังคับ)';
        if (note) note.placeholder = other ? 'เช่น ค่าซ่อมท่อ / ค่าส่วนกลาง' : '';
    }
    dialog.addEventListener('change', event => { if (event.target.name === 'kind') syncKind(); });
    dialog.addEventListener('click', event => {
        const btn = event.target.closest('[data-rx-cal]'); if (!btn) return;
        const wrap = btn.closest('.rx-date'), text = wrap.querySelector('input[name=date]'), nat = wrap.querySelector('[data-rx-calnative]');
        const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.value.trim());
        nat.value = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
        try { nat.showPicker(); } catch { nat.focus(); nat.click(); }
    });
    dialog.addEventListener('change', event => {
        const nat = event.target.closest('[data-rx-calnative]'); if (!nat || !nat.value) return;
        const [y, mo, d] = nat.value.split('-');
        nat.closest('.rx-date').querySelector('input[name=date]').value = `${d}/${mo}/${y}`;
    });

    // ---------------------------------------------------------------- สัญญาหมดแล้ว: ต่อสัญญาใหม่แล้วหรือยัง + อัปโหลดสัญญาใหม่ (PDF) + ให้ระบบอ่านข้อมูลสำคัญมาเสนอ
    const RENEW_STATES = ['ยังไม่ได้ต่อสัญญา', 'ต่อสัญญาใหม่แล้ว', 'ไม่ต่อสัญญา'];
    const CONTRACT_API = `${window.APP_CONFIG.API_BASE_URL}/api/room-inspection/contract-extract`;
    const ROOMS_API = `${window.APP_CONFIG.API_BASE_URL}/api/accommodation-rooms/rooms`;
    const pickOptions = (list, key, fmt) => { const seen = new Set(); return (list || []).filter(x => !seen.has(x[key]) && seen.add(x[key])).map(x => `<option value="${esc(x[key])}" title="${esc(x.context || '')}">${esc(fmt ? fmt(x) : x[key])}</option>`).join(''); };
    function openRenewal(c) {
        const rec = recsOf(c.u.no, 'notice', c.period);
        const status = RENEW_STATES.includes(rec?.status) ? rec.status : RENEW_STATES[0];
        const end = parseIso(c.period);
        dialog.innerHTML = `<form data-rx-form="renew" class="rx-renew"><h3>สัญญาหมดแล้ว — ${esc(c.u.project)} ${esc(c.u.unit)}</h3>
            <p class="rx-hint">สัญญาเดิมหมดเมื่อ ${end ? dmy(end) : '-'} · ค่าเช่าเดิม ${num(c.u.rent)} /เดือน</p>
            <fieldset class="rx-stepopts"><legend>ต่อสัญญาใหม่แล้วหรือยัง</legend>${RENEW_STATES.map(s => `<label class="rx-stepopt"><input type="radio" name="status" value="${esc(s)}" ${s === status ? 'checked' : ''}><span>${esc(s)}</span></label>`).join('')}</fieldset>
            <label>วันที่ตัดสินใจ/บันทึก (วัน/เดือน/ปี)${dateInput(rec?.date || todayDmy())}</label>
            <label>หมายเหตุ<input name="note" maxlength="200" value="${esc(rec?.note || '')}"></label>
            <div class="rx-gate" data-rx-renewbox ${status === 'ต่อสัญญาใหม่แล้ว' ? '' : 'hidden'}><h4>📄 สัญญาใหม่ (PDF)</h4>
                <div class="rx-files-head"><small>แนบไฟล์สัญญาใหม่แล้วกด "อ่านข้อมูลจากสัญญา" — ระบบอ่านในเครื่องหลังบ้าน (ไม่ส่งออกภายนอก) แล้วเสนอวันเริ่ม/สิ้นสุด/ค่าเช่าให้คุณตรวจก่อนบันทึก</small>
                    <label class="rx-btn rx-upload">＋ แนบสัญญาใหม่ (PDF)<input type="file" accept="application/pdf" hidden data-rx-contract></label></div>
                <div class="rx-thumbs" data-rx-dialog-thumbs>${thumbHtml(rec, 'notice', true) || '<span class="rx-nophoto">ยังไม่มีไฟล์สัญญาใหม่</span>'}</div>
                <div data-rx-extract></div></div>
            <p class="rx-hint">${rec ? 'บันทึกล่าสุดโดย ' + esc(rec.by) + ' ' + esc(rec.at) : 'ยังไม่เคยบันทึก'}</p>
            <p class="rx-msg" role="status"></p>
            <div class="rx-actions"><button type="submit" class="rx-btn rx-primary">บันทึก</button><button type="button" class="rx-btn" data-rx-close>ยกเลิก</button></div></form>`;
        if (!dialog.open) dialog.showModal();
        hydrateThumbs(dialog);
    }
    dialog.addEventListener('change', event => {
        const form = event.target.closest('form[data-rx-form=renew]'); if (!form) return;
        if (event.target.name === 'status') form.querySelector('[data-rx-renewbox]').hidden = event.target.value !== 'ต่อสัญญาใหม่แล้ว';
    });
    dialog.addEventListener('change', async event => {
        const input = event.target.closest('[data-rx-contract]'); if (!input || !target) return;
        const form = input.closest('form'), msg = form.querySelector('.rx-msg'), box = form.querySelector('[data-rx-extract]');
        const file = input.files[0]; input.value = ''; if (!file) return;
        if (file.type !== 'application/pdf') { msg.className = 'rx-msg is-bad'; msg.textContent = 'แนบได้เฉพาะไฟล์ PDF'; return; }
        try {
            msg.className = 'rx-msg'; msg.textContent = 'กำลังบันทึกสถานะและอัปโหลดสัญญา…';
            const body = Object.fromEntries([...new FormData(form).entries()].map(([k, v]) => [k, String(v).trim()]));
            await request(API, { method: 'PUT', body: JSON.stringify({ no: target.u.no, cat: 'notice', period: target.period, ...body, status: 'ต่อสัญญาใหม่แล้ว' }) });
            const dataUrl = await prepareFile(file);
            await request(`${API}/files`, { method: 'POST', body: JSON.stringify({ no: target.u.no, cat: 'notice', period: target.period, name: file.name, dataUrl }) });
            await load({ silent: true });
            const rec = recsOf(target.u.no, 'notice', target.period);
            form.querySelector('[data-rx-dialog-thumbs]').innerHTML = thumbHtml(rec, 'notice', true) || '';
            hydrateThumbs(dialog);
            msg.textContent = 'อัปโหลดแล้ว — กำลังอ่านข้อมูลจากสัญญา…';
            const info = await request(CONTRACT_API, { method: 'POST', body: JSON.stringify({ dataUrl }) });
            msg.textContent = '';
            box.innerHTML = info.error ? `<div class="rx-warn">${esc(info.error)} — กรอกวันที่/ค่าเช่าของสัญญาใหม่เองด้านล่างได้</div>${extractForm({})}`
                : `<div class="rx-hint">อ่านได้ ${info.pages} หน้า · เลือกค่าที่ถูกต้อง (เลื่อนเมาส์ที่ตัวเลือกเพื่อดูประโยคต้นฉบับ) — ระบบอ่านอัตโนมัติอาจผิดพลาด ต้องตรวจกับสัญญาทุกครั้ง</div>${extractForm(info)}`;
        } catch (error) { msg.className = 'rx-msg is-bad'; msg.textContent = error.message; }
    });
    function extractForm(info) {
        const first = k => (info[k] || [])[0]?.value || '';
        const pickRow = (label, name, key, fmt) => `<label>${label}<select data-rx-pick="${name}"><option value="">— เลือกจากสัญญา —</option>${pickOptions(info[key], 'value', fmt)}</select><input name="new_${name}" data-rx-new="${name}" value="${esc(first(key) && key !== 'rent' ? first(key) : (key === 'rent' ? first(key) : ''))}" placeholder="${name === 'rent' ? 'ค่าเช่า/เดือน (ตัวเลข)' : 'วัน/เดือน/ปี'}"></label>`;
        const ctxBox = (info.term || []).length ? `<div class="rx-hint">ระยะสัญญาที่พบ: ${[...new Set(info.term.map(t => t.months))].join(', ')} เดือน</div>` : '';
        return `${ctxBox}<div class="rx-two">${pickRow('วันเริ่มสัญญาใหม่', 'start', 'start')}${pickRow('วันสิ้นสุดสัญญาใหม่', 'end', 'end')}</div>${pickRow(`ค่าเช่าต่อเดือน${info.currency ? ' (' + info.currency + ')' : ''}`, 'rent', 'rent', x => `${num(x.value)} ${x.currency || ''}`)}
            <button type="button" class="rx-btn rx-primary" data-rx-apply>✔ อัปเดตวันเริ่ม/สิ้นสุด/ค่าเช่า ในทะเบียนห้อง</button>`;
    }
    dialog.addEventListener('change', event => {
        const pick = event.target.closest('[data-rx-pick]'); if (!pick) return;
        const field = pick.parentElement.querySelector(`[data-rx-new="${pick.dataset.rxPick}"]`); if (field && pick.value) field.value = pick.value;
    });
    dialog.addEventListener('click', async event => {
        const apply = event.target.closest('[data-rx-apply]'); if (!apply || !target) return;
        const form = apply.closest('form'), msg = form.querySelector('.rx-msg');
        const v = n => (form.querySelector(`[data-rx-new="${n}"]`)?.value || '').trim();
        const start = v('start'), end = v('end'), rent = v('rent').replace(/,/g, '');
        if (!end || !parseDmy(end)) { msg.className = 'rx-msg is-bad'; msg.textContent = 'ต้องระบุวันสิ้นสุดสัญญาใหม่เป็น วัน/เดือน/ปี'; return; }
        if (start && !parseDmy(start)) { msg.className = 'rx-msg is-bad'; msg.textContent = 'วันเริ่มสัญญาต้องเป็น วัน/เดือน/ปี'; return; }
        if (rent && !/^\d+(\.\d+)?$/.test(rent)) { msg.className = 'rx-msg is-bad'; msg.textContent = 'ค่าเช่าต้องเป็นตัวเลข'; return; }
        const old = target.u;
        if (!window.confirm(`อัปเดตทะเบียนห้อง ${old.project} ${old.unit}\nวันสิ้นสุด: ${old.end || '-'} → ${end}${start ? `\nวันเริ่ม: → ${start}` : ''}${rent ? `\nค่าเช่า/เดือน: ${num(old.rent)} → ${num(rent)}` : ''}\nยืนยัน?`)) return;
        try {
            await request(`${ROOMS_API}/${old.no}`, { method: 'PUT', body: JSON.stringify({ ...(start ? { start } : {}), end, ...(rent ? { rent } : {}) })});
            msg.className = 'rx-msg'; msg.textContent = 'อัปเดตทะเบียนห้องแล้ว'; dialog.close(); await load({ silent: true });
        } catch (error) { msg.className = 'rx-msg is-bad'; msg.textContent = error.message; }
    });

    // ---------------------------------------------------------------- กล่องบันทึกบิลค่าน้ำ/ไฟ (เลือกขั้นตอน + แนบรูปบิล)
    const todayDmy = () => dmy(parseIso(state.data.today));
    // กล่องทำขั้นตอน: แสดงเฉพาะ "ขั้นถัดไป" พร้อมเงื่อนไขที่ต้องครบ (วันที่ + รูปหลักฐาน + ติ๊กยืนยัน) — ครบแล้วปุ่มจึงกดได้ (เหมือนลดขาตั้งก่อนสตาร์ท)
    // ประวัติขั้นตอน + การแก้ไข (ใครทำ เมื่อไร)
    function histHtml(rec) {
        const list = rec?.hist || [];
        if (!list.length) return '';
        const idxOf = name => flowSteps().indexOf(name);
        return `<details class="rx-hist-log"><summary>🕘 ประวัติขั้นตอนและการแก้ไข (${list.length})</summary><ul>${list.map(h => h.e
            ? `<li class="is-edit">✎ ${esc(h.e)} <small>· ${esc(h.at || '')}${h.by ? ' · ' + esc(h.by) : ''}</small></li>`
            : `<li>${idxOf(h.s) >= 0 ? CIRCLED[idxOf(h.s)] : '•'} ${esc(h.s)} <small>${h.d ? '· วันที่ ' + esc(h.d) : ''} · ${esc(h.at || '')}${h.by ? ' · ' + esc(h.by) : ''}</small></li>`).join('')}</ul></details>`;
    }
    // ใช้บิลใบเดียวกับรายการอื่นของบ้านเดียวกัน/งวดเดียวกัน (บิลใบเดียวรวมหลายยอด เช่น น้ำ+ไฟ) — ผูกไฟล์เดิม ไม่ต้องอัปโหลดซ้ำ
    function linkChoicesHtml(c, step) {
        const mine = new Set((flowRec(c.u.no, c.cat, c.period)?.files || []).filter(f => Number(f.step ?? -1) === Number(step)).map(f => f.id));
        const opts = ALL_FLOW.filter(cat => cat !== c.cat).flatMap(cat => (flowRec(c.u.no, cat, c.period)?.files || []).filter(f => !mine.has(f.id)).map(f => ({ cat, f })));
        const seen = new Set(), uniq = opts.filter(o => !seen.has(o.f.id) && seen.add(o.f.id));
        if (!uniq.length) return '';
        return `<div class="rx-link"><b>🔗 ใช้บิลใบเดียวกับรายการอื่นของบ้านนี้</b><small>ถ้าบิลใบเดียวรวมหลายยอด ไม่ต้องอัปโหลดซ้ำ — กดเลือกใบที่ต้องการ</small><div class="rx-link-list">${uniq.map(o => `<button type="button" class="rx-btn rx-link-btn" data-rx-link="${esc([o.cat, o.f.id, step].join('|'))}"><span class="rx-link-th">${o.f.mime === 'application/pdf' ? '📄' : `<img alt="" data-rx-src="${esc(o.f.id)}">`}</span><span>ใช้บิลของ${esc(state.data.cats[o.cat].label)}<small>${esc(o.f.name || '')}</small></span></button>`).join('')}</div></div>`;
    }
    const waitHtml = text => `<div class="rx-wait" role="alert"><i class="rx-wait-spin" aria-hidden="true"></i><div><b>${esc(text)}</b><small>กรุณารอสักครู่ — อย่าปิดหน้าต่างนี้และอย่ากดปุ่มซ้ำ จนกว่าข้อความนี้จะหายไป</small></div></div>`;
    function setBusy(form, text) {
        const box = form.querySelector('.rx-msg'); const on = !!text;
        if (on && form.classList.contains('is-busy')) { const w0 = form.querySelector('.rx-wait b'); if (w0) w0.textContent = text; return; }   // เรียกซ้ำระหว่างรอ: เปลี่ยนแค่ข้อความ (ห้ามจดสถานะปุ่มซ้ำ ไม่งั้นปุ่มค้างล็อกถาวร)
        form.classList.toggle('is-busy', on);
        form.querySelectorAll('button, input, label.rx-upload').forEach(el => { if (!el.closest('.rx-wait')) { if (on) { el.dataset.wasDisabled = el.disabled ? '1' : '0'; el.disabled = true; } else if (el.dataset.wasDisabled !== undefined) { el.disabled = el.dataset.wasDisabled === '1'; delete el.dataset.wasDisabled; } } });
        let w = form.querySelector('.rx-wait');
        if (on) { if (!w) { box.insertAdjacentHTML('beforebegin', waitHtml(text)); } else w.querySelector('b').textContent = text; }
        else if (w) w.remove();
    }
    // ค่าอื่นๆ ขั้น ①: แนบรูปบิลได้เลย (ไม่บังคับ) — เก็บเป็นรูปของขั้น ② จะได้ไม่ต้องแนบซ้ำ และขึ้นในรายงานตั้งเบิก
    const earlyBillHtml = (c, rec) => `<div class="rx-files"><div class="rx-files-head"><b>📎 รูปบิล (ไม่บังคับ)</b><label class="rx-btn rx-upload">＋ แนบรูป / PDF<input type="file" accept="image/*,application/pdf" multiple hidden data-rx-upload data-step="1"></label></div>
        <small>แนบตอนนี้ได้เลย ระบบใช้เป็นรูปบิลของขั้น ${CIRCLED[1]} ไม่ต้องแนบซ้ำ</small>
        <div class="rx-thumbs" data-rx-dialog-thumbs>${thumbHtml(rec, c.cat, true, 1) || '<span class="rx-nophoto">ยังไม่มีรูปบิล</span>'}</div><div data-rx-linkbox>${linkChoicesHtml(c, 1)}</div></div>`;
    // รายการค่าอื่นๆ ที่ยังไม่เคยบันทึก: บันทึกตามประเภท/หมายเหตุที่เลือกก่อนผูกรูป (ไม่งั้นหลังบ้านสร้างเป็น "ค่าเน็ต" ให้เอง)
    async function ensureRecord(form, t, msg) {
        const flow = ['flow', 'stepedit'].includes(form.dataset.rxForm);
        if ((flow && !isOther(t.cat)) || anyRec(t.u.no, t.cat, t.period)) return true;
        const body = Object.fromEntries([...new FormData(form).entries()].map(([k, v]) => [k, String(v).trim()]));
        msg.className = 'rx-msg'; msg.textContent = '';
        setBusy(form, '⏳ กำลังบันทึกรายการก่อนแนบรูป');
        try {
            await request(API, { method: 'PUT', body: JSON.stringify({ no: t.u.no, cat: t.cat, period: t.period, ...body }) });
            await load({ silent: true });
            return true;
        } catch (error) { msg.className = 'rx-msg is-bad'; msg.textContent = 'บันทึกรายการไม่สำเร็จ: ' + error.message; return false; }
        finally { setBusy(form, ''); }
    }
    // แก้ไขขั้นที่ผ่านมาแล้ว: วันที่ของขั้น · ยอดบิล · หมายเหตุ · เพิ่ม/ลบรูปของขั้นนั้น — ไม่เปลี่ยนขั้นปัจจุบัน
    function openStepEdit(c, idx) {
        const rec = flowRec(c.u.no, c.cat, c.period), req = (state.data.flowReq || [])[idx] || {};
        const h = [...(rec?.hist || [])].reverse().find(x => x.s === flowSteps()[idx] && !x.e);
        dialog.innerHTML = `<form data-rx-form="stepedit" data-step="${idx}" class="rx-flowform"><h3>✎ แก้ไขขั้น ${CIRCLED[idx]} ${esc(flowSteps()[idx])}</h3>
            <p class="rx-hint">${esc(state.data.cats[c.cat].label)} — ${esc(c.u.project)} ${esc(c.u.unit)} · ${esc(monthLabel(c.period))} · การแก้ไขทุกครั้งถูกบันทึกในประวัติ (ใคร/เมื่อไร/แก้อะไร)</p>
            <div class="rx-gate">
                ${idx > 0 ? `<label>${esc(req.dateLabel || 'วันที่ของขั้นนี้')}${dateInput(h?.d || rec?.date || '')}</label>` : ''}
                ${idx > 0 && req.photo ? `<div class="rx-files"><div class="rx-files-head"><b>${esc(req.photoLabel || 'รูปหลักฐาน')}</b><label class="rx-btn rx-upload">＋ แนบรูป / PDF<input type="file" accept="image/*,application/pdf" multiple hidden data-rx-upload data-step="${idx}"></label></div>
                    <div class="rx-thumbs" data-rx-dialog-thumbs>${thumbHtml(rec, c.cat, true, idx) || '<span class="rx-nophoto">ไม่มีรูปของขั้นนี้</span>'}</div><div data-rx-linkbox>${linkChoicesHtml(c, idx)}</div></div>` : (idx === 0 && isOther(c.cat) ? earlyBillHtml(c, rec) : '<div data-rx-dialog-thumbs hidden></div>')}
                <label>จำนวนเงินตามบิล (LKR)<input name="amount" inputmode="decimal" value="${esc(rec?.amount || '')}"></label>
                <label>หมายเหตุ<input name="note" maxlength="200" value="${esc(rec?.note || '')}"></label>
            </div>
            ${histHtml(rec)}
            <p class="rx-msg" role="status"></p>
            <div class="rx-actions"><button type="submit" class="rx-btn rx-primary">บันทึกการแก้ไข</button><button type="button" class="rx-btn" data-rx-back>↩ กลับ</button></div></form>`;
        if (!dialog.open) dialog.showModal();
        hydrateThumbs(dialog);
    }
    dialog.addEventListener('click', event => {
        const ed = event.target.closest('[data-rx-editstep]'); if (ed && target) return openStepEdit(target, Number(ed.dataset.rxEditstep));
        if (event.target.closest('[data-rx-back]') && target) openFlow(target);
    });
    function flowGate(form) {
        const req = state.data.flowReq?.[Number(form.dataset.step)];
        const btn = form.querySelector('[data-rx-confirm]'), need = form.querySelector('[data-rx-need]');
        if (!req || !btn || form.dataset.finished === '1' || form.classList.contains('is-busy')) return;   // ระหว่างรออัปโหลด ห้ามปลดล็อกปุ่ม
        const miss = [];
        if (req.date && !/^\d{1,2}\/\d{1,2}\/\d{4}$/.test((form.querySelector('input[name=date]')?.value || '').trim())) miss.push(req.dateLabel);
        if (req.photo && !form.querySelector('[data-rx-dialog-thumbs] .rx-thumb')) miss.push(req.photoLabel);
        for (const ck of req.checks || []) if (!form.querySelector(`input[name=checks][value="${ck.key}"]`)?.checked) miss.push(ck.label);
        btn.disabled = miss.length > 0;
        if (need) need.innerHTML = miss.length ? `<b>ยังไปต่อไม่ได้ — ต้องทำก่อน:</b><ul>${miss.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : '<b class="rx-ready">✓ เงื่อนไขครบแล้ว กดยืนยันเพื่อไปขั้นถัดไป</b>';
    }
    dialog.addEventListener('input', event => { const f = event.target.closest('form[data-rx-form=flow]'); if (f) flowGate(f); });
    dialog.addEventListener('change', event => { const f = event.target.closest('form[data-rx-form=flow]'); if (f) flowGate(f); });
    // ได้รับบิลและลงเว็บแล้ว: เหลือแค่ "ตั้งเบิก" (ทำที่ปุ่มตั้งเบิกตามรอบด้านบน) → ป๊อปอัปนี้แสดงบิลใหญ่ + ย้อนกลับไปแก้ไขได้อย่างเดียว
    function openBillView(c, rec, doneList, stepper) {
        const files = rec?.files || [];
        const big = files.length ? files.map((f, i) => `<button type="button" class="rx-bigbill-btn" data-rx-view="${esc([c.cat, c.u.no, c.period, i].join('|'))}" title="กดเพื่อดูขยายเต็มจอ">${f.mime === 'application/pdf' ? '<span class="rx-pdf">📄 เปิดไฟล์ PDF บิล (กดเพื่อดู)</span>' : `<img class="rx-bigimg" alt="รูปบิล" data-rx-src="${esc(f.id)}">`}</button>`).join('') : '<span class="rx-nophoto">ไม่มีรูปบิลแนบ — กด ✎ แก้ไข ที่ขั้น ② เพื่อเพิ่ม</span>';
        const info = [rec?.amount ? `ยอดตามบิล <b>${esc(rec.amount)}</b> LKR` : '', rec?.note ? 'หมายเหตุ: ' + esc(rec.note) : ''].filter(Boolean).join(' · ');
        dialog.innerHTML = `<form data-rx-form="billview" class="rx-flowform rx-billview"><h3>${esc(state.data.cats[c.cat].label)} — ${esc(c.u.project)} ${esc(c.u.unit)} · ${esc(monthLabel(c.period))}</h3>
            ${stepper}
            <div class="rx-bigbill">${big}</div>
            ${info ? `<p class="rx-hint">${info}</p>` : ''}
            <div class="rx-pending"><b>เหลือขั้นตอนเดียว: ③ ตั้งเบิก</b><small>ตั้งเบิกที่ปุ่ม “ตั้งเบิกตามรอบ” ด้านบนของหน้านี้ (เลือกบิลพร้อมกันได้หลายบ้าน) — หน้านี้ใช้ดูบิลและย้อนกลับมาแก้ไขเท่านั้น</small></div>
            ${doneList ? `<ul class="rx-donelist">${doneList}</ul>` : ''}
            ${histHtml(rec)}
            <p class="rx-msg" role="status"></p>
            <div class="rx-actions"><button type="button" class="rx-btn" data-rx-close>ปิด</button></div>
            <details class="rx-alt"><summary>อื่นๆ — ย้อนขั้น / เดือนนี้ไม่มีบิล</summary>
                <button type="button" class="rx-btn" data-rx-alt="${esc(flowSteps()[0])}">↩ ย้อนกลับไปขั้น ${CIRCLED[0]} ${esc(FLOW_SHORT[0])}</button>
                <button type="button" class="rx-btn" data-rx-alt="ไม่มีรายการ">เดือนนี้ไม่มีบิล${esc(state.data.cats[c.cat].label)}</button></details></form>`;
        if (!dialog.open) dialog.showModal();
        hydrateThumbs(dialog);
    }
    function openFlow(c) {
        const rec = flowRec(c.u.no, c.cat, c.period);
        const label = state.data.cats[c.cat].label;
        const idx = stepOf(rec), reqs = state.data.flowReq || [];
        const finished = idx >= LAST, nextIdx = finished ? LAST : Math.max(idx + 1, 0);
        const req = reqs[nextIdx] || {};
        const doneList = flowSteps().map((name, i) => {
            if (i >= nextIdx && !finished) return '';
            const h = (rec?.hist || []).filter(x => x.s === name).pop();
            const n = (rec?.files || []).filter(f => Number(f.step) === i).length;
            return `<li>${CIRCLED[i]} ${esc(FLOW_SHORT[i])} ✓ <small>${esc(h?.d || dayPart(h?.at) || '')}${n ? ` · 📷 ${n}` : ''}${h?.ck?.length ? ' · ยืนยันแล้ว ' + h.ck.length + ' ข้อ' : ''}</small> <button type="button" class="rx-miniedit" data-rx-editstep="${i}" title="ย้อนกลับมาแก้ไขขั้นนี้ (รูป/วันที่/ยอด/หมายเหตุ) — บันทึกประวัติการแก้ไขทุกครั้ง">✎ แก้ไข</button></li>`;
        }).join('');
        const stepTitle = finished ? 'ครบทุกขั้นตอนแล้ว ✓' : `ขั้นถัดไป ${CIRCLED[nextIdx]} ${esc(flowSteps()[nextIdx])}`;
        const status = flowSteps()[nextIdx];
        if (idx === 1 && !finished && ALL_FLOW.includes(c.cat)) return openBillView(c, rec, doneList, stepperHtml({ rec, idx }, c.cat));
        dialog.innerHTML = `<form data-rx-form="flow" data-step="${nextIdx}" data-finished="${finished ? 1 : 0}" class="rx-flowform"><h3>${esc(label)} — ${esc(c.u.project)} ${esc(c.u.unit)} · ${esc(monthLabel(c.period))}</h3>
            ${stepperHtml({ rec, idx }, c.cat)}
            ${doneList ? `<ul class="rx-donelist">${doneList}</ul>` : ''}
            ${histHtml(rec)}
            <div class="rx-gate"><h4>${stepTitle}</h4>
                <input type="hidden" name="status" value="${esc(status)}">
                ${isOther(c.cat) ? `<fieldset class="rx-stepopts rx-kind"><legend>ประเภทค่าใช้จ่าย</legend>
                    <label class="rx-stepopt"><input type="radio" name="kind" value="internet" ${(rec?.kind || 'internet') === 'internet' ? 'checked' : ''}><span>🌐 ค่าอินเทอร์เน็ต <small>(ไม่ต้องลงหมายเหตุก็ได้)</small></span></label>
                    <label class="rx-stepopt"><input type="radio" name="kind" value="other" ${rec?.kind === 'other' ? 'checked' : ''}><span>ค่าอื่นๆ <small>(ต้องลงหมายเหตุว่าเป็นค่าอะไร)</small></span></label>
                    <small class="rx-nets">ข้อมูลอินเทอร์เน็ตของยูนิตนี้: ${esc(netsLine(c.u))}</small></fieldset>` : ''}
                ${finished ? `<input type="hidden" name="date" value="${esc(rec?.date || '')}">` : `<label>${esc(req.dateLabel || 'วันที่ทำขั้นตอนนี้')}${req.date ? ' <b class="rx-star">*</b>' : ''}${dateInput(req.date ? '' : todayDmy())}</label>`}
                ${!finished && req.photo ? `<div class="rx-files"><div class="rx-files-head"><b>${esc(req.photoLabel)} <span class="rx-star">*</span></b><label class="rx-btn rx-upload">＋ แนบรูป / PDF<input type="file" accept="image/*,application/pdf" multiple hidden data-rx-upload data-step="${nextIdx}"></label></div>
                    <div class="rx-thumbs" data-rx-dialog-thumbs>${thumbHtml(rec, c.cat, true, nextIdx) || '<span class="rx-nophoto">ยังไม่มีรูปของขั้นนี้ — ต้องแนบก่อนจึงไปต่อได้</span>'}</div><div data-rx-linkbox>${linkChoicesHtml(c, nextIdx)}</div></div>` : (finished ? `<div class="rx-thumbs" data-rx-dialog-thumbs>${thumbHtml(rec, c.cat, true) || '<span class="rx-nophoto">ไม่มีรูปแนบ</span>'}</div>` : (nextIdx === 0 && isOther(c.cat) ? earlyBillHtml(c, rec) : '<div data-rx-dialog-thumbs hidden></div>'))}
                ${(req.checks || []).map(ck => `<label class="rx-stepopt rx-check"><input type="checkbox" name="checks" value="${esc(ck.key)}"><span>${esc(ck.label)} <b class="rx-star">*</b></span></label>`).join('')}
                <label>จำนวนเงินตามบิล (LKR)<input name="amount" inputmode="decimal" value="${esc(rec?.amount || '')}" placeholder="เช่น 1,250"></label>
                <label>หมายเหตุ<span data-rx-notehint></span><input name="note" maxlength="200" value="${esc(rec?.note || '')}"></label>
                <div class="rx-need" data-rx-need></div></div>
            <p class="rx-hint">${rec ? 'บันทึกล่าสุดโดย ' + esc(rec.by) + ' ' + esc(rec.at) : 'ยังไม่เคยบันทึก'}</p>
            <p class="rx-msg" role="status"></p>
            <div class="rx-actions"><button type="submit" class="rx-btn rx-primary" data-rx-confirm>${finished ? 'บันทึกจำนวนเงิน/หมายเหตุ' : `✔ ยืนยัน “${esc(flowSteps()[nextIdx])}” และไปต่อ`}</button><button type="button" class="rx-btn" data-rx-close>ปิด</button></div>
            <details class="rx-alt"><summary>อื่นๆ — ย้อนขั้น / เดือนนี้ไม่มีบิล</summary>
                ${idx > 0 ? `<button type="button" class="rx-btn" data-rx-alt="${esc(flowSteps()[idx - 1])}">↩ ย้อนกลับไปขั้น ${CIRCLED[idx - 1]} ${esc(FLOW_SHORT[idx - 1])}</button>` : ''}
                <button type="button" class="rx-btn" data-rx-alt="ไม่มีรายการ">เดือนนี้ไม่มีบิล${esc(label)}</button></details></form>`;
        if (!dialog.open) dialog.showModal();
        syncKind();
        hydrateThumbs(dialog);
        const form = dialog.querySelector('form');
        if (!finished) flowGate(form);
    }
    const readAsDataUrl = file => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(new Error('อ่านไฟล์ไม่ได้')); r.readAsDataURL(file); });
    async function prepareFile(file) {
        if (file.type === 'application/pdf') return readAsDataUrl(file);
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('รองรับเฉพาะรูป JPG / PNG / WEBP หรือไฟล์ PDF (รูป HEIC ให้ถ่ายหรือบันทึกเป็น JPG ก่อน)');
        const url = URL.createObjectURL(file);
        try {
            const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('เปิดรูปนี้ไม่ได้')); i.src = url; });
            const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));   // 1600px พออ่านตัวเลขบนบิลชัด · ไฟล์เล็กลง ~half อัปโหลดเร็วขึ้น
            if (scale === 1 && file.size < 0.7e6) return readAsDataUrl(file);
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.naturalWidth * scale); canvas.height = Math.round(img.naturalHeight * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            return canvas.toDataURL('image/jpeg', 0.8);
        } finally { URL.revokeObjectURL(url); }
    }
    async function refreshDialogFiles(files) {
        const known = target && anyRec(target.u.no, target.cat, target.period);
        if (files && known) { known.files = files; load({ silent: true }); }   // มีรายการอยู่แล้ว: ใช้รายชื่อไฟล์ที่หลังบ้านส่งกลับ แสดงทันที แล้วค่อยโหลดข้อมูลทั้งหมดเบื้องหลัง (ไม่ต้องรอ)
        else await load({ silent: true });
        const form = dialog.querySelector('[data-rx-form]');
        if (!form || !target) return;
        const rec = anyRec(target.u.no, target.cat, target.period);
        const upStep = form.querySelector('[data-rx-upload]')?.dataset.step;
        const stepFilter = (form.dataset.rxForm === 'flow' || form.dataset.rxForm === 'stepedit') && upStep !== undefined ? Number(upStep) : null;
        const th = form.querySelector('[data-rx-dialog-thumbs]'); if (th) th.innerHTML = thumbHtml(rec, target.cat, true, stepFilter) || '<span class="rx-nophoto">ยังไม่มีรูปบิล</span>';
        const lb = form.querySelector('[data-rx-linkbox]'); if (lb) lb.innerHTML = linkChoicesHtml(target, stepFilter ?? 0);
        const cnt = form.querySelector('[data-rx-filecount]'); if (cnt) cnt.textContent = (rec?.files || []).length ? ' (' + rec.files.length + ')' : '';
        hydrateThumbs(dialog);
        if (form.dataset.rxForm === 'flow') flowGate(form);
    }
    dialog.addEventListener('change', async event => {
        const input = event.target.closest('[data-rx-upload]'); if (!input) return;
        const form = input.closest('form'), msg = form.querySelector('.rx-msg'), t = target;   // จำรายการที่กำลังอัปโหลดไว้ (กันปนกับรายการที่เปิดทีหลัง)
        const files = [...input.files]; input.value = '';
        let ok = 0;
        if (!files.length || !await ensureRecord(form, t, msg)) return;
        let lastFiles = null;
        for (const file of files) {
            setBusy(form, `⏳ กำลังย่อรูปและอัปโหลด ${file.name} (${ok + 1}/${files.length})`); msg.className = 'rx-msg'; msg.textContent = '';
            try {
                const dataUrl = await prepareFile(file);
                setBusy(form, `⏳ กำลังส่งขึ้นระบบ ${file.name} (${ok + 1}/${files.length})`);
                lastFiles = (await request(`${API}/files`, { method: 'POST', body: JSON.stringify({ no: t.u.no, cat: t.cat, period: t.period, name: file.name, dataUrl, step: input.dataset.step ?? '' }) })).files || null;
                ok++;
            } catch (error) { msg.className = 'rx-msg is-bad'; msg.textContent = `${file.name}: ${error.message}`; break; }
        }
        setBusy(form, '');
        if (ok) { msg.className = 'rx-msg'; msg.textContent = `✓ แนบรูปแล้ว ${ok} ไฟล์`; if (target === t) await refreshDialogFiles(lastFiles); else load({ silent: true }); }
    });
    dialog.addEventListener('click', async event => {
        const lk = event.target.closest('[data-rx-link]'); if (!lk || !target) return;
        const [fromCat, id, step] = lk.dataset.rxLink.split('|'), form = lk.closest('form'), msg = form.querySelector('.rx-msg'), t = target;
        if (!await ensureRecord(form, t, msg)) return;
        setBusy(form, '⏳ กำลังผูกบิลใบเดียวกัน');
        try {
            const res = await request(`${API}/files/link`, { method: 'POST', body: JSON.stringify({ no: t.u.no, cat: t.cat, period: t.period, fromCat, id, step: step ?? '' }) });
            setBusy(form, ''); msg.className = 'rx-msg'; msg.textContent = '✓ ใช้บิลใบเดียวกันแล้ว';
            if (target === t) await refreshDialogFiles(res.files || null); else load({ silent: true });
        } catch (error) { setBusy(form, ''); msg.className = 'rx-msg is-bad'; msg.textContent = error.message; }
    });
    dialog.addEventListener('click', async event => {
        const del = event.target.closest('[data-rx-delfile]');
        if (!del || !target) return;
        if (!window.confirm('เอารูปบิลนี้ออกจากรายการ? (ไฟล์ยังเก็บอยู่ใน Google Drive)')) return;
        const msg = dialog.querySelector('.rx-msg');
        try { await request(`${API}/files`, { method: 'DELETE', body: JSON.stringify({ no: target.u.no, cat: target.cat, period: target.period, id: del.dataset.rxDelfile }) }); await refreshDialogFiles(); }
        catch (error) { msg.className = 'rx-msg is-bad'; msg.textContent = error.message; }
    });

    // ---------------------------------------------------------------- ดูรูปบิลขยาย
    const lightbox = document.createElement('dialog');
    lightbox.className = 'rx-lightbox';
    root.after(lightbox);
    let view = null;
    async function showFile(delta) {
        const rec = anyRec(view.no, view.cat, view.period);
        const files = rec?.files || [];
        if (!files.length) return lightbox.close();
        view.i = (view.i + delta + files.length) % files.length;
        const f = files[view.i];
        lightbox.innerHTML = `<div class="rx-lb-bar"><b>${esc(state.data.cats[view.cat].label)} ${esc(monthLabel(view.period))} · ${view.i + 1}/${files.length}</b><span>${esc(f.name || '')} ${esc(f.at || '')}</span><button type="button" data-rx-lb="close" aria-label="ปิด">✕</button></div>
            <div class="rx-lb-body">${files.length > 1 ? '<button type="button" class="rx-lb-nav" data-rx-lb="-1" aria-label="รูปก่อนหน้า">‹</button>' : ''}<div class="rx-lb-stage">กำลังโหลด…</div>${files.length > 1 ? '<button type="button" class="rx-lb-nav" data-rx-lb="1" aria-label="รูปถัดไป">›</button>' : ''}</div>`;
        if (!lightbox.open) lightbox.showModal();
        const stage = lightbox.querySelector('.rx-lb-stage');
        try {
            const url = await fileUrl(f.id);
            stage.innerHTML = f.mime === 'application/pdf' ? `<iframe src="${url}#view=FitH" title="บิล PDF"></iframe>` : `<img src="${url}" alt="รูปบิล" data-rx-zoom>`;
        } catch (error) { stage.textContent = error.message; }
    }
    lightbox.addEventListener('click', event => {
        const b = event.target.closest('[data-rx-lb]');
        if (b) { b.dataset.rxLb === 'close' ? lightbox.close() : showFile(Number(b.dataset.rxLb)); return; }
        const z = event.target.closest('[data-rx-zoom]'); if (z) { z.classList.toggle('is-zoom'); return; }
        if (event.target === lightbox) lightbox.close();
    });
    lightbox.addEventListener('keydown', event => { if (event.key === 'ArrowLeft') showFile(-1); if (event.key === 'ArrowRight') showFile(1); });
    document.addEventListener('click', event => {
        const v = event.target.closest('[data-rx-view]'); if (!v || !(root.contains(v) || dialog.contains(v))) return;
        const [cat, no, period, i] = v.dataset.rxView.split('|');
        view = { cat, no: Number(no), period, i: Number(i) };
        showFile(0);
    });
    // ปุ่ม "ทำขั้นถัดไป" ในแผงขยาย → เปิดกล่องเงื่อนไขของขั้นนั้น (ไม่ข้ามเงื่อนไข)
    function advance(index) { const c = state.cells[index]; if (!c) return; target = c; openFlow(c); }
    dialog.addEventListener('click', async event => {
        const alt = event.target.closest('[data-rx-alt]'); if (!alt || !target) return;
        const status = alt.dataset.rxAlt, rec = flowRec(target.u.no, target.cat, target.period);
        if (!window.confirm(status === 'ไม่มีรายการ' ? 'ตั้งเป็น "เดือนนี้ไม่มีบิล" ?' : `ย้อนกลับไปขั้น "${status}" ? (หลักฐานที่แนบไว้ยังอยู่)`)) return;
        try { await request(API, { method: 'PUT', body: JSON.stringify({ no: target.u.no, cat: target.cat, period: target.period, status, amount: rec?.amount || '', date: rec?.date || todayDmy(), note: rec?.note || '', kind: rec?.kind || (isOther(target.cat) ? 'internet' : '') }) }); patchLocal(target.u.no, target.cat, target.period, { status, amount: rec?.amount || '', date: rec?.date || todayDmy(), note: rec?.note || '' }); dialog.close(); load({ silent: true }); }
        catch (error) { const m = dialog.querySelector('.rx-msg'); if (m) { m.textContent = error.message; m.className = 'rx-msg is-bad'; } }
    });
    dialog.addEventListener('cancel', event => { if (dialog.querySelector('.is-busy')) event.preventDefault(); });   // กำลังอัปโหลด: ห้ามปิดด้วย Esc
    dialog.addEventListener('click', event => { if (dialog.querySelector('.is-busy')) return; if (event.target === dialog || event.target.closest('[data-rx-close]')) dialog.close(); });
    dialog.addEventListener('submit', async event => {
        const form = event.target.closest('[data-rx-form]'); if (!form) return;
        event.preventDefault();
        const c = target;
        const body = Object.fromEntries([...new FormData(form).entries()].map(([k, v]) => [k, String(v).trim()]));
        if (form.dataset.rxForm === 'stepedit') {
            const btn = form.querySelector('[type=submit]'), msg = form.querySelector('.rx-msg'); btn.disabled = true;
            try {
                await request(`${API}/step-edit`, { method: 'PUT', body: JSON.stringify({ no: c.u.no, cat: c.cat, period: c.period, editStep: Number(form.dataset.step), ...(body.date !== undefined ? { date: body.date } : {}), amount: body.amount, note: body.note }) });
                patchLocal(c.u.no, c.cat, c.period, Object.fromEntries([['amount', body.amount], ['note', body.note]].filter(([, v]) => v !== undefined)));   // เห็นผลทันที (เฉพาะช่องที่ฟอร์มส่งมา)
                load({ silent: true }); const fresh = flowRec(c.u.no, c.cat, c.period); openFlow({ ...c, rec: fresh });
            } catch (error) { btn.disabled = false; msg.className = 'rx-msg is-bad'; msg.textContent = error.message; }
            return;
        }
        if (form.dataset.rxForm === 'flow') body.checks = [...form.querySelectorAll('input[name=checks]:checked')].map(x => x.value);
        const button = form.querySelector('[type=submit]'); button.disabled = true; button.textContent = 'กำลังบันทึก…';
        try {
            await request(API, { method: 'PUT', body: JSON.stringify({ no: c.u.no, cat: c.cat, period: c.period, ...body }) });
            dialog.close();
            const { checks, ...saved } = body;
            patchLocal(c.u.no, c.cat, c.period, saved);   // เห็นผลทันที ไม่รอโหลดใหม่
            load({ silent: true });
        } catch (error) { button.disabled = false; button.textContent = 'ลองอีกครั้ง'; if (form.dataset.rxForm === 'flow') flowGate(form); const m = form.querySelector('.rx-msg'); m.textContent = error.message; m.className = 'rx-msg is-bad'; }
    });

    // พิมพ์ค้นหา: หน่วง 150ms แล้วค่อยวาดตารางใหม่ (เดิมวาดทั้งตารางทุกตัวอักษร จึงสะดุดเมื่อมียูนิตมาก)
    let serialTimer = null;
    root.addEventListener('input', event => {
        const box = event.target.closest('[data-rx-serial]'); if (!box) return;
        state.serial = box.value.trim();
        clearTimeout(serialTimer);
        serialTimer = setTimeout(() => {
            render();
            const again = root.querySelector('[data-rx-serial]');
            if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
        }, 150);
    });
    function onClick(event) {
        const add = event.target.closest('[data-rx-addother]');
        if (add) { const [no, slot] = add.dataset.rxAddother.split('|'), u = state.data.units.find(x => String(x.no) === no); if (!u) return; state.cells.push({ u, cat: slot, period: state.month, rec: undefined }); return openCell(state.cells.length - 1); }
        const cell = event.target.closest('[data-rx-cell]'); if (cell) return openCell(Number(cell.dataset.rxCell));
        const goto = event.target.closest('[data-rx-goto]'); if (goto) { state.month = goto.dataset.rxGoto; load(); return; }
        const toggle = event.target.closest('[data-rx-toggle]'); if (toggle) { const no = Number(toggle.dataset.rxToggle); state.open.has(no) ? state.open.delete(no) : state.open.add(no); render(); return; }
        const nextBtn = event.target.closest('[data-rx-next]'); if (nextBtn) return advance(Number(nextBtn.dataset.rxNext));
        if (event.target.closest('[data-rx-reload]')) load();
    }
    root.addEventListener('click', onClick);
    leaseHost?.addEventListener('click', onClick);   // กล่องสัญญาเช่า (รายปี) อยู่นอก root แต่กดช่อง/ลองใหม่ได้เหมือนกัน
    load();
    setInterval(() => { if (!document.hidden && !dialog.open) load({ silent: true }); }, 5 * 60 * 1000);
})();
