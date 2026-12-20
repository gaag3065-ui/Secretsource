// ตารางภาพรวมห้องพักทั้งหมด: คอลัมน์ "ชื่อคนเซ็นสัญญา" + "ชื่อเอเย่นต์" (จากไฟล์สัญญาเช่า) · มีค่า / ว่าง / ข้อความยาวมาก · จอคอม + มือถือ
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');
const { goto } = require('./acc-nav');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const perms = ['SearchData', 'ManageAccommodation', 'EditAccommodation', 'AccommodationFlow', 'AccommodationExpenses', 'AccommodationStatusNote', 'AccommodationPayments'];
const LONG = 'นางสาวสมหญิงนามสกุลยาวมากมายเกินปกติ ' + 'x'.repeat(60);
const room = (no, extra = {}) => ({ no, project: `อาคารทดสอบ ${no}`, unit: `Unit ${no}`, status: 'ทำสัญญาแล้ว', rent: 390000, type: '3 ห้องนอน 2 ห้องน้ำ', agent: 'ยังไม่ระบุ', end: '1/1/2569', employees: 2, companies: ['CALL 365'], review: [], contracts: [], signedLeases: [], ...extra });
const ROOMS = [room(1, { leaseSigner: 'อภิสิทธิ์ ไพศาลพันธ์', leaseAgent: "PJ & P'Andrew - Agent" }), room(2, { leaseAgent: 'H. Shazna - Agent' }), room(3), room(4, { leaseSigner: LONG, leaseAgent: LONG }), room(5, { leaseSigner: '<b>x</b>', leaseAgent: '"><img src=x>' })];

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size) {
    const { browser, origin } = await env();
    const session = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    await session.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: Object.fromEntries(perms.map(p => [p, true])), csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: ROOMS, counts: { employeesOnWork: 10, employeesWithoutRoom: 0, employeesMatched: 10 }, issues: [], unmatched: [], employeeDirectory: [] });
        return json({ success: true });
    });
    await session.page.goto(origin + '/accommodation.html');
    await session.page.waitForSelector('.dx-hub-card', { state: 'attached', timeout: 25000 });
    await goto(session.page, 'houses');
    await session.page.locator('[data-sub-open="houses-all"]').click();
    await session.page.locator('.ro-table tbody tr').first().waitFor({ timeout: 15000 });
    return { ...session, close: () => session.context.close() };
}

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`ตารางภาพรวมห้อง (${name}): มีคอลัมน์ชื่อคนเซ็น + เอเย่นต์ถัดจากอินเตอร์เน็ต · ค่าว่างขึ้น "-" · ข้อความยาวไม่ล้น · ไม่ตีความเป็น HTML · ตัวเลขไม่ตัดบรรทัด`, { skip }, async () => {
        const s = await open(size);
        try {
            const { page } = s;
            const heads = await page.locator('.ro-table thead th').allTextContents();
            const at = heads.indexOf('อินเตอร์เน็ต');
            assert.deepEqual(heads.slice(at, at + 4), ['อินเตอร์เน็ต', 'ชื่อคนเซ็นสัญญา', 'ชื่อเอเย่นต์', 'ผู้จัดหา']);
            const rows = page.locator('.ro-table tbody tr');
            assert.equal(await rows.count(), 5);
            for (let i = 0; i < 5; i++) assert.equal(await rows.nth(i).locator('td').count(), heads.length, 'จำนวนช่องต่อแถวต้องเท่าหัวตาราง');
            assert.equal(await rows.nth(0).locator('.ro-signer').textContent(), 'อภิสิทธิ์ ไพศาลพันธ์');
            assert.equal(await rows.nth(0).locator('.ro-lagent').textContent(), "PJ & P'Andrew - Agent");
            assert.equal(await rows.nth(1).locator('.ro-signer').textContent(), '-', 'ไม่มีชื่อคนเซ็น = ขึ้น -');
            assert.equal(await rows.nth(2).locator('.ro-lagent').textContent(), '-');
            assert.equal(await rows.nth(4).locator('.ro-signer b, .ro-lagent img').count(), 0, 'ข้อความต้องไม่ถูกตีความเป็น HTML');
            assert.equal(await rows.nth(4).locator('.ro-signer').textContent(), '<b>x</b>');
            // ข้อความยาวต้องอยู่ในช่อง (ตัดบรรทัด) ไม่ดันตารางจนช่องอื่นทับกัน
            const over = await rows.nth(3).locator('.ro-signer').evaluate(el => el.scrollWidth > el.clientWidth + 1);
            assert.equal(over, false, 'ข้อความยาวต้องตัดบรรทัดในช่อง');
            // ค่าเช่าและเลขลำดับต้องไม่ถูกตัดเป็นสองบรรทัด
            const rentLines = await rows.nth(0).locator('td').nth(7).evaluate(el => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; });
            assert.equal(rentLines, 1, 'ค่าเช่าต้องอยู่บรรทัดเดียว');
            assert.equal(await rows.nth(0).locator('td').nth(7).evaluate(el => getComputedStyle(el).whiteSpace), 'nowrap');
            // คอลัมน์หลักต้องไม่ถูกบีบจนเหลือไม่กี่ตัวอักษรต่อบรรทัด (ที่พัก · ประเภทห้อง · ช่วงสัญญา)
            for (const i of [1, 6, 8]) assert.ok(await rows.nth(0).locator('td').nth(i).evaluate(el => el.getBoundingClientRect().width) >= 120, `คอลัมน์ ${heads[i]} ถูกบีบแคบเกินไป`);
            // ตารางกว้างต้องเลื่อนซ้าย-ขวาในกรอบของมันเอง ไม่ทำให้ทั้งหน้าล้นจอ
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true, 'ทั้งหน้าต้องไม่ล้นจอ');
            assert.deepEqual(s.problems.filter(p => !/status of 5\d\d/.test(p)), []);
        } finally { await s.close(); }
    });
}
