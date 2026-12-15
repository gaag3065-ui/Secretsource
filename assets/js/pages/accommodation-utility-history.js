// ประวัติค่าน้ำ/ค่าไฟรายเดือน — แสดงตามแถวในแท็บ "บันทึกค่าน้ำค่าไฟ" ของไฟล์ทะเบียน (อ่านอย่างเดียว)
// accommodation-expenses.js เรียก html(history) ตอนวาดหน้า · ตัวกรอง (ปี/ประเภท/ค้นหา) จำไว้ในไฟล์นี้ ไม่หายเมื่อหน้าวาดใหม่
(() => {
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    // มีเศษสตางค์ → แสดง 2 ตำแหน่งเหมือนในไฟล์
    const money = n => { const v = Math.round(n * 100) / 100; return v.toLocaleString('th-TH', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 }); };
    const state = { year: 0, type: '', q: '' };
    let data = null;

    const uniq = list => [...new Set(list)];
    const years = () => uniq(data.rows.map(r => r.year)).sort((a, b) => b - a);
    const types = () => uniq(data.rows.map(r => r.type)).sort((a, b) => (b === 'ค่าไฟ') - (a === 'ค่าไฟ') || a.localeCompare(b, 'th'));
    const norm = v => String(v ?? '').toLocaleLowerCase('th').replace(/\s+/g, '');

    // 12 ช่องเดือนของกลุ่มแถว: ไม่มีแถว = – · มีแถวแต่ช่องเงินว่าง = ว่าง · อ่านเป็นตัวเลขไม่ได้ = ตรวจ
    function monthGrid(rows) {
        return `<div class="uh-grid">${MONTHS.map((name, i) => {
            const list = rows.filter(r => r.month === i + 1);
            const paid = list.filter(r => r.amount !== null);
            const bad = list.some(r => r.bad);
            const sum = paid.reduce((n, r) => n + r.amount, 0);
            const text = bad ? '⚠ ตรวจ' : !list.length ? '–' : !paid.length ? 'ว่าง' : money(sum);
            const tone = bad ? 'is-bad' : sum ? 'is-paid' : 'is-none';
            return `<div class="uh-month ${tone}"><small>${name}</small> <b>${esc(text)}</b></div>`;
        }).join('')}</div>`;
    }
    const total = rows => rows.reduce((n, r) => n + (r.amount || 0), 0);

    function body() {
        const rows = data.rows.filter(r => r.year === state.year && r.type === state.type
            && (!state.q || norm(`${r.project} ${r.unit} ${r.company}`).includes(norm(state.q))));
        if (!rows.length) return '<p class="rx-empty">ไม่พบรายการตามที่เลือก</p>';
        const groups = new Map();
        for (const r of rows) { const k = `${r.project}\n${r.unit}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
        const units = [...groups.values()].sort((a, b) => a[0].project.localeCompare(b[0].project) || a[0].unit.localeCompare(b[0].unit, undefined, { numeric: true }));
        const badCount = rows.filter(r => r.bad).length;
        const badNote = badCount ? `<p class="uh-warn">⚠ มี ${badCount} ช่องจำนวนเงินที่อ่านเป็นตัวเลขไม่ได้ จึงไม่ได้รวมในยอด (เดือนที่ขึ้น "ตรวจ")</p>` : '';
        const companies = list => uniq(list.map(r => r.company).filter(Boolean)).join(', ');
        return badNote + `<section class="uh-sum" aria-label="ยอดรวมทุกยูนิต">
                <p class="uh-total">รวม${esc(state.type)} ปี ${state.year + 543}${state.q ? ' (ตามที่ค้นหา)' : ''} <b>${money(total(rows))} LKR</b> <small>${units.length} ยูนิต</small></p>
                ${monthGrid(rows)}</section>`
            + units.map(list => `<article class="uh-unit"><header><span><b>${esc(list[0].project)}</b> <small>${esc(list[0].unit)}${companies(list) ? ' · ' + esc(companies(list)) : ''}</small></span><strong>${money(total(list))}</strong></header>${monthGrid(list)}</article>`).join('');
    }

    const wrap = inner => `<div class="uh" data-uh>${inner}</div>`;
    function html(history) {
        data = history || null;
        if (history === undefined) return wrap('<p class="rx-empty rx-error">เครื่องหลังบ้านยังไม่ได้อัปเดต จึงยังไม่มีข้อมูลประวัติ — รอสักครู่แล้วรีเฟรชหน้า</p>');
        if (!history) return wrap('<p class="rx-empty rx-error">อ่านแท็บ "บันทึกค่าน้ำค่าไฟ" ไม่ได้ — ตรวจชื่อแท็บและหัวคอลัมน์ในไฟล์ทะเบียน</p>');
        const warn = history.unreadable ? `<p class="uh-warn">⚠ มี ${history.unreadable} แถวในแท็บที่อ่านเดือน ประเภท หรือยูนิตไม่ได้ จึงไม่ได้รวมในยอด</p>` : '';
        if (!history.rows.length) return wrap(warn + '<p class="rx-empty">ยังไม่มีรายการในแท็บ "บันทึกค่าน้ำค่าไฟ"</p>');
        if (!years().includes(state.year)) state.year = years()[0];
        if (!types().includes(state.type)) state.type = types()[0];
        const option = (value, label, on) => `<option value="${esc(value)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
        return wrap(`<div class="uh-filters">
                <label>ปี<select data-uh-year>${years().map(y => option(y, y + 543, y === state.year)).join('')}</select></label>
                <label>ประเภท<select data-uh-type>${types().map(t => option(t, t, t === state.type)).join('')}</select></label>
                <label class="uh-search">ค้นหา<input type="search" data-uh-q value="${esc(state.q)}" placeholder="ที่พัก / ยูนิต / บริษัท" autocomplete="off"></label></div>
            ${warn}<p class="uh-note">หน่วย LKR · เดือนตามคอลัมน์ "เดือน" ในแท็บ · 0 = ลงยอด 0 · ว่าง = ยังไม่ลงยอด · – = ไม่มีแถว</p>
            <div data-uh-body>${body()}</div>`);
    }

    // ป้ายบนการ์ด: เดือนล่าสุดที่มียอดมากกว่า 0
    function latest(history) {
        const paid = (history?.rows || []).filter(r => r.amount > 0);
        if (!paid.length) return '';
        const last = Math.max(...paid.map(r => r.year * 12 + r.month - 1));
        return `ล่าสุด ${MONTHS[last % 12]} ${Math.floor(last / 12) + 543}`;
    }

    function refresh(event) {
        const el = event.target;
        const host = el.closest?.('[data-uh]');
        if (!host || !data) return;
        if (el.matches('[data-uh-year]')) state.year = Number(el.value);
        else if (el.matches('[data-uh-type]')) state.type = el.value;
        else if (el.matches('[data-uh-q]')) state.q = el.value.trim();
        else return;
        host.querySelector('[data-uh-body]').innerHTML = body();
    }
    document.addEventListener('input', refresh);
    document.addEventListener('change', refresh);

    window.AccUtilityHistory = { html, latest };
})();
