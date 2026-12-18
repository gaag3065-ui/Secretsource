// สรุปยอดบิลต่อยูนิต: คอลัมน์ "ยอดบิลที่ลงแล้ว" (ขั้น ② ขึ้นไป) และ "ยอดที่ตั้งเบิกแล้ว" (ขั้น ③ ขึ้นไป) · บิลที่ยังตามอยู่ไม่นับ · ติดลบได้
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานครบ'];
const unit = (no, project) => ({ no, project, unit: `${no}/1`, status: 'ทำสัญญาแล้ว', rent: 1000, end: '31/10/2027', rentCycle: { months: 0, start: '' }, airCycle: { months: 0, start: '' }, rentSched: null, airSched: { found: false, items: [] }, nets: [], contracts: [] });
const rec = (no, cat, status, amount = '') => ({ no, cat, period: '2026-12', status, amount, date: '18/12/2026', note: '', by: 'admin', at: '18/12/2569', files: [], hist: [] });
const FLOW = [
    rec(1, 'water', STEPS[1], '1,250'),          // ลงแล้ว ยังไม่ตั้งเบิก
    rec(1, 'electric', STEPS[4], '3000'),       // ผ่านตั้งเบิกและจ่ายแล้ว
    rec(1, 'other', STEPS[0], '999'),           // ยังตามบิล → ไม่นับ
    rec(1, 'other2', STEPS[2], '500.5'),        // ค่าอื่นๆ รายการที่ 2 ตั้งเบิกแล้ว
];
const RECORDS = [{ ...rec(2, 'gas', 'ยังไม่จ่าย', '-2379.04') }];
const cats = Object.fromEntries(['water', 'electric', 'gas', 'gas_recv', 'other', 'other2', 'other3', 'other4', 'other5', 'rent_adv', 'aircon', 'notice'].map(k => [k, { label: k, kind: 'month', flow: ['water', 'electric', 'other', 'other2', 'other3', 'other4', 'other5'].includes(k), states: k === 'gas' ? ['จ่ายแล้ว', 'ยังไม่จ่าย', 'ไม่มีรายการ'] : [...STEPS, 'ไม่มีรายการ'] }]));
const reqs = STEPS.map((n, i) => ({ date: i > 0, dateLabel: 'วันที่', photo: false, photoLabel: 'รูป', checks: [] }));
const EXPENSES = { success: true, month: '2026-12', today: '2026-12-18', units: [unit(1, 'บ้านเอ'), unit(2, 'บ้านบี'), unit(3, 'บ้านซี')], records: RECORDS, flow: FLOW, flowSteps: STEPS, flowReq: reqs, history: { rows: [], unreadable: 0 }, cats };

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size) {
    const { browser, origin } = await env();
    const s = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    await s.context.route(`${API_ORIGIN}/**`, async route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: { SearchData: true, ManageAccommodation: true, EditAccommodation: true, AccommodationExpenses: true, AccommodationPayments: true }, csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/expenses') return json(EXPENSES);
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: [], counts: {}, issues: [], unmatched: [], employeeDirectory: [] });
        return json({ success: true });
    });
    await s.page.goto(origin + '/accommodation.html?page=exp');
    await s.page.locator('[data-sub-open="rx-util"]').click();
    await s.page.locator('[data-rx-cell]').first().waitFor();
    return s;
}

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`สรุปยอดบิลต่อยูนิต (${name}): ลงแล้ว / ตั้งเบิกแล้ว · ไม่นับบิลที่ยังตามอยู่ · ติดลบได้ · ตัวเลขใหญ่ชัด`, { skip }, async () => {
        const s = await open(size);
        try {
            const { page } = s;
            const rows = await page.$$eval('.rx-t-util tbody tr:not(.rx-detail)', trs => trs.map(tr => ({
                logged: tr.querySelector('.rx-tot.is-logged')?.innerText.replace(/\s+/g, ' ').trim(),
                claimed: (tr.querySelector('.rx-tot.is-claimed') || tr.querySelector('.rx-tot.is-blank'))?.innerText.replace(/\s+/g, ' ').trim(),
                blank: !!tr.querySelector('.rx-tot.is-blank'),
                size: parseFloat(getComputedStyle(tr.querySelector('.rx-tot b')).fontSize),
            })));
            assert.equal(rows.length, 3);
            // ยูนิต 1: ลงแล้ว = 1250 + 3000 + 500.5 = 4,750.5 (3 บิล, ไม่รวมค่าอื่นๆ ที่ยังตามบิล) · ตั้งเบิกแล้ว = 3000 + 500.5 = 3,500.5 (2 บิล)
            assert.match(rows[0].logged, /^4,751 .*3 บิล/);   // ปัดเศษขึ้นเสมอ (4,750.5 → 4,751)
            assert.match(rows[0].claimed, /3,500\.5.*2 บิล/);
            // ยูนิต 2: ค่าแก๊สติดลบที่ยังไม่จ่าย → ลงแล้วเป็นลบ · ยังไม่มีบิลตั้งเบิก
            assert.match(rows[1].logged, /^-2,379 .*1 บิล/);   // ปัดขึ้น: -2,379.04 → -2,379
            assert.ok(rows[1].blank && rows[1].claimed === '', 'ยังไม่มีการตั้งเบิก → ช่องว่างเปล่า');
            // ยูนิต 3: ยังไม่มีอะไร
            assert.match(rows[2].logged, /–/);
            assert.ok(rows[2].blank && rows[2].claimed === '');
            // ยอดในช่องบิลอยู่บนสุดของกล่อง ตัวใหญ่ · ไม่มีซ้ำในบรรทัดย่อย
            const chip = await page.evaluate(() => { const c = [...document.querySelectorAll('button.rx-chip')].find(b => b.querySelector('.rx-amt')); const a = c.querySelector('.rx-amt'), r = c.getBoundingClientRect(); return { first: c.firstElementChild === a, top: a.getBoundingClientRect().top - r.top, size: parseFloat(getComputedStyle(a).fontSize), sub: c.innerText }; });
            assert.ok(chip.first && chip.top < 12 && chip.size >= 16, JSON.stringify(chip));
            assert.ok(await page.locator('.rx-amt.is-neg').count() >= 1, 'ยอดติดลบเป็นสีแดง');
            if (size.width >= 1100) {   // หัวตารางตรึงใต้แถบหัวหน้าเมื่อเลื่อน
                await page.evaluate(() => { const sp = document.createElement('div'); sp.style.height = '3000px'; document.querySelector('.rx-wrap').after(sp); document.querySelector('main.page-main').scrollTop = 500; });
                await page.waitForTimeout(150);
                const pos = await page.evaluate(() => ({ th: document.querySelector('.rx-t-util thead th').getBoundingClientRect().top, bar: document.querySelector('.dx-pagebar').getBoundingClientRect().bottom }));
                const anc = await page.evaluate(() => { const out = []; for (let e = document.querySelector('.rx-t-util').parentElement; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') out.push(e.tagName + '.' + e.className + ' ' + cs.overflowX + '/' + cs.overflowY + ' sh=' + e.scrollHeight + ' ch=' + e.clientHeight + ' st=' + e.scrollTop); } return out; });
                assert.ok(Math.abs(pos.th - pos.bar) <= 3, 'หัวตารางตรึงใต้แถบ ' + JSON.stringify(pos) + JSON.stringify(anc));
            }
            assert.ok(rows[0].size >= 16, `ตัวเลขต้องใหญ่ชัด (${rows[0].size}px)`);
            const over = await page.evaluate(() => { const w = document.querySelector('.rx-t-util').closest('.rx-wrap'); return { sw: w.scrollWidth, cw: w.clientWidth }; });
            assert.ok(over.sw >= over.cw);   // มือถือเลื่อนแนวนอนในกรอบตารางได้
            const pageOver = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
            assert.ok(pageOver <= 2, 'หน้าไม่ล้นแนวนอน');
        } finally { await s.context.close(); }
    });
}
