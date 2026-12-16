// รอบล้างแอร์: (1) ประวัติย้อนหลัง 3 เดือนในกล่อง "รอบล้างแอร์" (ล้างแล้วหรือยัง/ล้างวันไหน/จ่ายแล้วหรือยัง)
// (2) รายการให้ติ๊กตั้งเบิกค่าล้างแอร์ — เฉพาะรอบที่ครบกำหนดภายใน 30 วันข้างหน้า (รอบเลยกำหนดไม่เกิน 3 เดือนที่ยังไม่ตั้งเบิกก็แสดง กันตกหล่น)
// รายการตั้งเบิกเก็บเป็นหมวด aircon_pay (งวด = วันครบกำหนดของรอบ) แยกจากหมวด aircon เดิม (ทำแล้ว/ยังไม่ทำ) ที่ใช้บอกว่าล้างจริงหรือยัง
(() => {
    const DAY = 86400000;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const parseDmy = text => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(text || '').trim()); if (!m) return null; const y = +m[3] > 2400 ? +m[3] - 543 : +m[3]; const d = new Date(Date.UTC(y, +m[2] - 1, +m[1])); return d.getUTCMonth() === +m[2] - 1 ? d : null; };
    const parseIso = text => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null; };
    const iso = d => d.toISOString().slice(0, 10);
    const dmy = d => `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
    const back3 = today => { const t = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 3, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(today.getUTCDate(), last)); return t; };

    // ctx = { rec(no, cat, period), doneWord, steps: [ชื่อขั้นตอน...] } → รอบทั้งหมดของยูนิต เรียงตามวันครบกำหนด
    function items(u, ctx) {
        return (u.airSched?.items || []).map(x => {
            const due = parseDmy(x.date); if (!due) return null;
            const key = iso(due), wash = ctx.rec(u.no, 'aircon', key), pay = ctx.rec(u.no, 'aircon_pay', key);
            return { u, n: x.n, due, iso: key, washed: wash ? wash.status === ctx.doneWord : !!x.done, washDate: wash?.date || '', payIdx: pay ? ctx.steps.indexOf(pay.status) : -1 };
        }).filter(Boolean).sort((a, b) => a.due - b.due);
    }
    const payTag = i => i.payIdx >= 4 ? ['is-ok', '✓ จ่ายแล้ว'] : i.payIdx >= 3 ? ['is-warn', 'รับเงินแล้ว — รอจ่าย'] : i.payIdx === 2 ? ['is-warn', 'ตั้งเบิกแล้ว — รอรับเงิน'] : i.payIdx >= 0 ? ['is-warn', 'อยู่ระหว่างเตรียมตั้งเบิก'] : ['is-bad', 'ยังไม่ตั้งเบิก'];
    // ประวัติย้อนหลัง 3 เดือนนับจากวันนี้ (รอบที่ครบกำหนดแล้ว) — รอบเก่ากว่านั้นไม่แสดง
    function historyHtml(list, todayText) {
        const today = parseIso(todayText); if (!today) return '';
        const from = back3(today);
        const past = list.filter(i => i.due <= today && i.due >= from);
        if (!past.length) return '<p class="ah-none">ไม่มีรอบล้างแอร์ใน 3 เดือนที่ผ่านมา</p>';
        return `<ul class="ah-list" aria-label="ประวัติล้างแอร์ย้อนหลัง 3 เดือน">${past.map(i => {
            const [tone, text] = payTag(i);
            const wash = i.washed ? `<span class="ah-tag is-ok">✓ ล้างแล้ว${i.washDate ? ' ' + esc(i.washDate) : ' (ตามตารางงวด)'}</span>` : '<span class="ah-tag is-bad">ยังไม่ได้ล้าง</span>';
            return `<li><time datetime="${i.iso}">กำหนด ${dmy(i.due)}</time>${wash}<span class="ah-tag ${tone}">${esc(text)}</span></li>`;
        }).join('')}</ul>`;
    }
    // รายการให้ติ๊กตั้งเบิก: ครบกำหนดภายใน 30 วันข้างหน้า (หรือเลยกำหนดไม่เกิน 3 เดือน) และยังไม่เคยอยู่ในชุดตั้งเบิก (รวมรายการที่ถูกส่งกลับ/ชุดถูกยกเลิก — ค้างที่ขั้น ② แต่ไม่อยู่ในชุดใด)
    function candidates(units, ctx, todayText, usedKeys) {
        const today = parseIso(todayText); if (!today) return [];
        const from = back3(today), to = new Date(today.getTime() + 30 * DAY);
        return units.flatMap(u => items(u, ctx)).filter(i => i.due >= from && i.due <= to && i.payIdx <= 1 && !usedKeys.has(`${i.u.no}|aircon_pay|${i.iso}`))
            .map(i => ({ key: `${i.u.no}|aircon_pay|${i.iso}`, no: i.u.no, cat: 'aircon_pay', period: i.iso, desc: `ค่าล้างแอร์ รอบ ${dmy(i.due)}`, building: `${i.u.project} ${i.u.unit}`.trim(), due: i.due, days: Math.round((i.due - today) / DAY), washed: i.washed, washDate: i.washDate }))
            .sort((a, b) => a.due - b.due || a.no - b.no);
    }
    window.AccAir = { items, historyHtml, candidates, dmy };
})();
