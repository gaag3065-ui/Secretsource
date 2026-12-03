// Expense-bearing timeline rows are snapshots for one visit, keyed by case and treatment date/time.
const treatmentAmountFields = [
    ['DentalOPD', 'ทำฟัน / หักวงเงิน OPD (THB)'], ['PPUsageOPD', 'OPD (THB)'], ['PPUsageIPD', 'IPD (THB)'],
    ['DentalUsageLkr', 'ทำฟัน / หักวงเงิน OPD (LKR)'], ['SLKUsageOpdLkr', 'OPD (LKR)'], ['SLKUsageIpdLkr', 'IPD (LKR)'],
    ['OtherUsage', 'วงเงินอื่นๆ (บาท)'],
    // ช่องเดิมที่เลิกกรอกแล้ว ยังแสดงยอดที่ค้างอยู่ให้ตรวจบิล
    ['SLKUsageOpdThB', 'ยอดเดิม OPD (ยังไม่ระบุสกุล)'], ['SLKUsageIpdThB', 'ยอดเดิม IPD (ยังไม่ระบุสกุล)'],
    ['ExchangeRatesIns', 'เรทค่าเงินที่ประกันคิดให้']
];

// สถานะล่าสุดของเคส = แถวที่เลขแถวในชีตมากที่สุด (ไม่มีเลขแถวใช้แถวสุดท้ายของอาร์เรย์) — ทุกหน้าที่แสดง "สถานะล่าสุด" ต้องใช้ตัวนี้ ห้ามหยิบแถวเก่าตอนเปิดเคสมาแสดง
function latestCaseEvent(events) {
    const list = Array.isArray(events) ? events : [];
    let best = null, bestRank = -Infinity;
    list.forEach((event, index) => {
        const n = Number(event?.targetRowNumber);
        const rank = Number.isFinite(n) ? n : index;
        if (event && rank >= bestRank) { best = event; bestRank = rank; }
    });
    return best;
}

function treatmentRoundDate(value) {
    const text = String(value || '').trim();
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(text);
    if (!m) return { time: Infinity, text: text === '-' ? '' : text, key: '' };
    const [, d, mo, y, h = '0', min = '0', sec = '0'] = m;
    const year = Number(y) > 2400 ? Number(y) - 543 : Number(y);
    const time = Date.UTC(year, Number(mo) - 1, Number(d), Number(h), Number(min), Number(sec));
    const clock = m[4] ? ` ${h.padStart(2, '0')}:${min}${Number(sec) ? ':' + sec : ''}` : '';
    return { time, text: `${Number(d)}-${Number(mo)}-${String(year + 543).slice(-2)}${clock}`, key: String(time) };
}

// ลายเซ็นยอดเงินของแถว (ใช้ตรวจว่าเป็นยอดเดียวกันหรือไม่)
// เทียบจากยอดเงินจริง (THB) · LKR เป็นยอดเปรียบเทียบ เติม/แก้ทีหลังต้องไม่กลายเป็นบิลใหม่ · แถวที่มีแต่ LKR จึงเทียบ LKR
const chargedFields = ['DentalOPD', 'PPUsageOPD', 'PPUsageIPD', 'OtherUsage'];
const oldFields = ['SLKUsageOpdThB', 'SLKUsageIpdThB'];   // ช่องเลิกใช้: แถวขั้นตอนใหม่ไม่คัดลอกมา
const lkrFields = ['DentalUsageLkr', 'SLKUsageOpdLkr', 'SLKUsageIpdLkr'];
const amountValue = value => Number(String(value ?? '').replace(/,/g, '').trim()) || 0;
const amountsOf = (event, fields) => fields.map(field => amountValue(event[field]));
const hasAmount = (event, fields) => amountsOf(event, fields).some(Boolean);
function roundAmountSignature(event) {
    const fields = [chargedFields, oldFields, lkrFields].find(group => hasAmount(event, group)) || chargedFields;
    return `${fields[0]}:${amountsOf(event, fields).join('|')}`;
}
// ช่องเดิมว่างข้างหนึ่ง = บิลเดียวกันได้ · มีทั้งสองข้างแต่ต่างกัน = คนละบิล
const oldClash = (a, b) => hasAmount(a, oldFields) && hasAmount(b, oldFields) && amountsOf(a, oldFields).join() !== amountsOf(b, oldFields).join();
const keepOld = (event, prev) => (hasAmount(event, oldFields) || !hasAmount(prev, oldFields) ? event : { ...event, ...Object.fromEntries(oldFields.map(field => [field, prev[field]])) });
const roundStatusKey = event => String(event.statusText ?? '').replace(/\s+/g, ' ').trim();

// แถวที่มียอดเงินในวัน-เวลารักษาเดียวกัน:
//  - ยอดเหมือนกัน → แถวซ้ำ (สแนปช็อตของขั้นตอนถัดไป) นับครั้งเดียว
//  - ยอดต่างกันและ "ขั้นตอนการรักษาต่างกัน" → อัปเดตความคืบหน้าของรอบเดียวกัน ใช้ยอดล่าสุด
//  - ยอดต่างกันแต่ "ขั้นตอนเดียวกัน" → เป็นบิลคนละใบในเวลาเดียวกัน นับแยกเป็นหลายยอด
function splitRoundBills(expenseEvents) {
    const bills = [];
    for (const event of expenseEvents) {
        const sig = roundAmountSignature(event), status = roundStatusKey(event);
        const same = bills.find(b => b.sig === sig && !oldClash(b.event, event));
        if (same) { same.event = keepOld(event, same.event); same.status = status; continue; }
        if (bills.some(b => b.status === status)) { bills.push({ event, sig, status }); continue; }
        if (bills.length) { bills[bills.length - 1] = { event: keepOld(event, bills[bills.length - 1].event), sig, status }; continue; }
        bills.push({ event, sig, status });
    }
    return bills;
}

function collectTreatmentRounds(events) {
    const rounds = new Map();
    const ordered = [...(events || [])].sort((a, b) => (Number(a.targetRowNumber) || 0) - (Number(b.targetRowNumber) || 0));
    ordered.forEach((event, index) => {
        const caseId = String(event.CaseIdNew ?? '').trim();
        const date = treatmentRoundDate(event.treatmentDateTime);
        // วันรักษาอ่านไม่ได้ ('-', '15.00'): แถวคัดลอกของเคสเดียวกัน (ข้อความวันเดิม + ยอดเดิม) คือรอบเดียวกัน ไม่หักวงเงินซ้ำ
        const hasCase = caseId && caseId !== '-';
        const dateKey = date.key || (hasCase ? `${String(event.treatmentDateTime ?? '').trim()}|${roundAmountSignature(event)}` : `row-${index}`);
        const key = JSON.stringify([hasCase ? caseId : `row-${index}`, dateKey]);
        const round = rounds.get(key) || { caseId, date, consent: false, expenseEvents: [] };
        round.status = event.statusText;
        round.consent ||= /(^|\n)\s*IPD_SHARE_CONSENT\|/i.test(String(event.DocumentsAttached || ''));
        const hasExpense = treatmentAmountFields.some(([field]) => !field.startsWith('Exchange') && Number(String(event[field] ?? '').replace(/,/g, '').trim()));
        if (hasExpense) round.expenseEvents.push(event);
        rounds.set(key, round);
    });
    const out = [];
    for (const round of rounds.values()) {
        const bills = splitRoundBills(round.expenseEvents);
        bills.forEach((bill, i) => out.push({ caseId: round.caseId, date: round.date, consent: round.consent, status: bill.status || round.status, expense: bill.event, part: i + 1, parts: bills.length }));
    }
    return out.sort((a, b) =>
        (a.date.time - b.date.time || 0) || (Number(a.expense.targetRowNumber) || 0) - (Number(b.expense.targetRowNumber) || 0));
}

// ยอดรวมของทั้งเคส = ผลรวมทุกรอบ/ทุกบิล (ไปหาหมอต่อเนื่องในเลขเคสเดียวกันต้องไม่ตกหล่น) · แถวคัดลอกยอดเดิมนับครั้งเดียว · ไม่รวมเรทค่าเงิน
function caseAmountTotals(events) {
    const bills = collectTreatmentRounds(events);
    const totals = { bills: bills.length };
    for (const [field] of treatmentAmountFields) {
        if (field.startsWith('Exchange')) continue;
        totals[field] = Math.round(bills.reduce((sum, bill) => sum + (Number(String(bill.expense[field] ?? '').replace(/,/g, '').trim()) || 0), 0) * 100) / 100;
    }
    return totals;
}
