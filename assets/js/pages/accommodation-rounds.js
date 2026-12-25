// รอบตั้งเบิกค่าน้ำ ค่าไฟ ค่าเน็ต ค่าอื่นๆ (3 รอบ/เดือน) — ใช้กับหน้า "ค่าน้ำ ค่าไฟ ค่าแก๊ส ค่าอื่นๆ (สาธารณูปโภค)"
// รอบ 1 = วันที่ 7–13 · รอบ 2 = วันที่ 19–25 · รอบ 3 = วันที่ 25–1 (ข้ามเดือน) · ตามตารางรอบการตั้งเบิกของ GA SL Center
// "รอบที่จะถึง" = รอบแรกของเดือนที่ยังไม่มีชุดตั้งเบิก และยังไม่สิ้นสุดตามวันนี้ (รอบ 3 ถือว่าเปิดถึงสิ้นเดือน) · ครบ 3 รอบ = "ตั้งเบิกครบทุกบิล"
// ชุดตั้งเบิกอ่านจาก GET /api/accommodation-rooms/payments (ต้องมีสิทธิ์) — อ่านไม่ได้ = ไม่แสดงรอบ แต่ยังแสดงรายการคงค้างตามปกติ
(() => {
    const TH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    // start = วันเริ่มตั้งเบิก · pay/later = วันนัดรับเงินสด (later 1 = เดือนถัดไป) · ต้องตรงกับ payment_request.py ของหลังบ้าน
    const ROUNDS = [{ n: 1, to: 13, dates: '7–13', start: 7, pay: 13, later: 0 }, { n: 2, to: 25, dates: '19–25', start: 19, pay: 25, later: 0 }, { n: 3, to: 31, dates: '25–1', start: 25, pay: 1, later: 1 }];
    const UTIL = ['water', 'electric', 'other', 'other2', 'other3', 'other4', 'other5'];
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    let batches = null;   // null = อ่านไม่ได้ (ไม่มีสิทธิ์ / หลังบ้านเก่า)
    let signature = null;   // ค่าเริ่มต้นต้องไม่เท่าลายเซ็นของ "ไม่มีชุดเลย" (สตริงว่าง) ไม่งั้นครั้งแรกจะไม่วาดป้ายใหม่

    const monthOf = text => {
        const m = /^(\S+)\s+(\d{4})$/.exec(String(text || '').trim()), i = m ? TH.indexOf(m[1]) : -1;
        if (i < 0) return '';
        const y = Number(m[2]) > 2400 ? Number(m[2]) - 543 : Number(m[2]);
        return `${y}-${String(i + 1).padStart(2, '0')}`;
    };
    const roundOf = text => { const m = /T\.?\s*([123])(?!\d)/i.exec(String(text || '')); return m ? Number(m[1]) : 0; };
    // { n, start, pay:'วว/ดด/ปปปป' } ของเดือน+รอบ · อ่านไม่ได้ = null
    function schedule(period, round) {
        const month = monthOf(period), r = ROUNDS[roundOf(round) - 1];
        if (!month || !r) return null;
        const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + r.later, r.pay)).toISOString().slice(0, 10).split('-');
        return { n: r.n, start: r.start, pay: `${d[2]}/${d[1]}/${d[0]}` };
    }
    const isUtil = b => (b.items || []).some(i => UTIL.includes(i.cat));   // ชุดที่มีแต่ค่าล้างแอร์ไม่นับเป็นรอบตั้งเบิกบิลสาธารณูปโภค

    async function refresh() {
        let next = null;
        try {
            const response = await window.authFetch(`${window.APP_CONFIG.API_BASE_URL}/api/accommodation-rooms/payments`, { cache: 'no-store' });
            const data = response.ok ? await response.json().catch(() => null) : null;
            next = data && data.success !== false && Array.isArray(data.batches) ? data.batches : null;
        } catch { next = null; }
        const sig = next ? next.map(b => `${b.id}:${b.period}:${b.round}:${(b.items || []).length}`).join('|') : 'x';
        const changed = sig !== signature;
        batches = next; signature = sig;
        return changed;
    }
    // รอบที่ตั้งเบิกแล้วของเดือน (YYYY-MM)
    const doneOf = month => new Set((batches || []).filter(b => b.status !== 'cancelled' && isUtil(b) && monthOf(b.period) === month).map(b => roundOf(b.round || b.label)).filter(Boolean));
    // { known, done:Set, complete, next:{n,label,dates}|null } — next มีเฉพาะเดือนปัจจุบัน
    function info(month, today) {
        if (!batches) return { known: false, done: new Set(), complete: false, next: null };
        const done = doneOf(month), day = Number(String(today).slice(8, 10)), isCurrent = String(today).slice(0, 7) === month;
        const complete = [1, 2, 3].every(n => done.has(n));
        const pick = isCurrent ? ROUNDS.find(r => !done.has(r.n) && r.to >= day) : null;
        return { known: true, done, complete, next: pick ? { n: pick.n, label: `T.${pick.n}`, dates: pick.dates } : null };
    }
    // ป้ายของกล่องเดือน: เดือนนี้ = รอบที่จะถึง · ครบ 3 รอบและไม่มีค้าง = ตั้งเบิกครบทุกบิล · มีค้าง = มีรายการคงค้าง N รายการ
    function badges(month, today, outstanding) {
        const i = info(month, today), out = [];
        if (i.known && i.complete && !outstanding) out.push('<span class="rd-tag is-ok">✓ ตั้งเบิกครบทุกบิล</span>');
        else if (i.next) out.push(`<span class="rd-tag is-round" title="รอบ ${i.next.n} ตั้งเบิกวันที่ ${i.next.dates} ของเดือน">รอบตั้งเบิก ${esc(i.next.label)}</span>`);
        if (outstanding) out.push(`<span class="rd-tag is-bad">มีรายการคงค้าง ${outstanding} รายการ</span>`);
        return out.join('');
    }
    // ปุ่มเด่นข้างชื่อหน้า (วางใน #dxBarExtra ของ accommodation-dashboard.js)
    function paintBar(month, today, outstanding) {
        const host = document.getElementById('dxBarExtra');
        if (!host) return;
        const i = info(month, today);
        const note = i.known && i.complete && !outstanding ? 'ตั้งเบิกครบทุกบิล' : i.next ? `รอบตั้งเบิก ${i.next.label}` : outstanding ? `คงค้าง ${outstanding} รายการ` : '';
        host.innerHTML = `<button type="button" class="rd-open" data-pm-launch aria-haspopup="dialog"><span aria-hidden="true">🧾</span><b>ตั้งเบิกตามรอบ</b>${note ? `<em>${esc(note)}</em>` : ''}</button><button type="button" class="imp-open" data-imp-launch aria-haspopup="dialog">📥 นำเข้าบิลจากโฟลเดอร์</button>`;
    }
    window.AccRounds = { refresh, info, badges, paintBar, monthOf, roundOf, schedule };
})();
