// ค่าเช่าล่วงหน้า / ล้างแอร์ ต้องแสดงตามงวดจริงในไฟล์ทะเบียน (แท็บ "สัญญาเช่า" / "ตารางล้างแอร์") ไม่ใช่รอบสมมติ — ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const month = states => ({ label: 'x', kind: 'month', states });
const CATS = {
    water: month(['a']), electric: month(['a']), other: month(['a']), gas: month(['จ่ายแล้ว', 'ยังไม่จ่าย']), gas_recv: month(['รับแล้ว', 'ยังไม่รับ']),
    rent_adv: { label: 'รอบจ่ายค่าเช่าล่วงหน้า', kind: 'cycle', states: ['จ่ายแล้ว', 'ยังไม่จ่าย'] }, aircon: { label: 'รอบล้างแอร์', kind: 'cycle', states: ['ทำแล้ว', 'ยังไม่ทำ'] },
    notice: { label: 'แจ้งยกเลิก', kind: 'cycle', states: ['แจ้งแล้ว', 'ยังไม่แจ้ง'] }
};
const item = (n, date, done) => ({ n, date, done, status: done ? 'ชำระแล้ว' : '' });
const unit = (no, rentSched, extra = {}) => ({ no, project: `อาคารทดสอบชื่อยาวมาก Residencies Number ${no}`, unit: `U${no}`, status: 'ทำสัญญาแล้ว', rent: 400000, end: '31/10/2027', rentCycle: { months: 0, start: '' }, airCycle: { months: 0, start: '' }, rentSched, airSched: { found: false, items: [] }, nets: [], contracts: [], ...extra });
const sched = (items, extra = {}) => ({ found: true, end: '31/10/2027', rent: 400000, items, ...extra });
const UNITS = [
    unit(1, sched([item(1, '01/11/2026', true), item(2, '01/03/2027', false)])),
    unit(2, sched([item(1, '16/06/2026', true), item(2, '16/10/2026', false), item(3, '01/12/2026', false)], { rent: 350000 })),
    unit(3, sched([item(1, '24/12/2026', false)])),
    unit(4, sched([item(1, '01/11/2026', true)])),
    unit(5, { found: false, items: [] }),
    unit(6, sched([])),
    unit(7, null, { airSched: null }),
    unit(8, sched([item(1, '01/10/2026', false)])),
    unit(9, sched([item(1, '01/11/2026', true)], { unreadable: 1 }))
];
const PAYLOAD = { success: true, month: '2026-12', today: '2026-12-14', units: UNITS, records: [{ no: 8, cat: 'rent_adv', period: '2026-10-01', status: 'จ่ายแล้ว', by: 'a', at: 'b' }], flow: [], flowSteps: ['1', '2', '3', '4', '5'], flowReq: [], cats: CATS };

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`รอบจ่ายค่าเช่าล่วงหน้าตรงกับงวดในไฟล์ (${name})`, { skip }, async () => {
        const { browser, origin } = await env();
        const s = await newSession(browser, size);
        const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
        await s.context.route(`${API_ORIGIN}/**`, route => {
            const url = new URL(route.request().url());
            if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
            const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
            if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: { SearchData: true, ManageAccommodation: true, EditAccommodation: true, AccommodationExpenses: true }, csrfToken: 't' });
            if (url.pathname === '/api/accommodation-rooms/expenses') return json(PAYLOAD);
            if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: [], counts: {}, issues: [], unmatched: [], employeeDirectory: [] });
            return json({ success: true });
        });
        try {
            const { page } = s;
            await page.goto(origin + '/accommodation.html?page=exp');
            const tile = page.locator('#roomExpenses [data-sub-open="rx-rent"]');
            await tile.waitFor();
            const badges = await tile.textContent();
            assert.match(badges, /เลยกำหนด 1/);
            assert.match(badges, /ใกล้ถึง 1/);
            assert.match(badges, /ไม่มีข้อมูล\/ต้องตรวจงวด 4/);
            await tile.click();
            const rows = page.locator('.rx-page[data-box="rx-rent"] tbody tr');
            await rows.first().waitFor();
            const text = async i => (await rows.nth(i).textContent()).replace(/\s+/g, ' ');
            assert.match(await text(0), /✓ จ่ายแล้ว.*งวดที่ 1.*ถัดไป 01\/03\/2027/);
            assert.match(await text(1), /⚠ แท็บสัญญาเช่า 350,000.*เลยกำหนด 59 วัน.*งวดที่ 2 · 16\/10\/2026.*ค้าง 2 งวด/);
            assert.match(await text(2), /อีก 10 วัน.*งวดที่ 1 · 24\/12\/2026/);
            assert.match(await text(3), /✓ จ่ายแล้วครบทุกงวด/);
            assert.match(await text(4), /ไม่มีข้อมูลงวด.*ยังไม่มียูนิตนี้ในแท็บ "สัญญาเช่า"/);
            assert.match(await text(5), /ยังไม่ลงวันที่งวด/);
            assert.match(await text(6), /อ่านตารางงวดไม่ได้/);
            assert.match(await text(7), /จ่ายแล้วครบทุกงวด/);
            assert.match(await text(8), /ตรวจวันที่งวด.*อ่านไม่ได้ 1 ช่อง/);
            assert.doesNotMatch(await text(8), /ครบทุกงวด/);
            assert.doesNotMatch(await rows.allTextContents().then(a => a.join()), /01\/10\/2026 · ยังไม่จ่าย/);
            assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
            if (process.env.UX_SHOTS) await page.screenshot({ path: `${process.env.UX_SHOTS}/sched-${size.width}.png` });
            await rows.nth(1).locator('button.rx-chip').click();
            assert.match(await page.locator('.rx-dialog h3').textContent(), /รอบ 16\/10\/2026/);
            assert.deepEqual(s.problems, []);
        } finally { await s.context.close(); }
    });
}
