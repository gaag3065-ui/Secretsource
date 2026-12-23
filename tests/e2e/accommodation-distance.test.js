// ตารางภาพรวมห้อง: คอลัมน์ระยะทาง + เรียงใกล้ → ไกล (Mireka Tower / Orion City / ลำดับที่) · จอคอม + มือถือ
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');
const { goto } = require('./acc-nav');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const perms = ['SearchData', 'ManageAccommodation', 'EditAccommodation', 'AccommodationFlow', 'AccommodationExpenses', 'AccommodationStatusNote', 'AccommodationPayments'];
const room = (no, mt, or) => ({ no, project: `อาคารทดสอบ ${no}`, unit: `U${no}`, status: 'ทำสัญญาแล้ว', rent: 1000, group: 'มีพนักงาน', employees: 1, companies: [], review: [], contracts: [], signedLeases: [], mt, or });
const ROOMS = [room(1, '10.10', '2'), room(2, '', '1'), room(3, '1.8', '8.3'), room(4, '500 ม.', ''), room(5, '<b>x</b>', '3,5')];

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size, extra = {}) {
    const { browser, origin } = await env();
    const session = await newSession(browser, size), fills = [];
    let pending = extra.msPending || 0;
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    await session.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: Object.fromEntries(perms.map(p => [p, true])), csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, msPending: pending, rooms: ROOMS, counts: { total: 5 }, issues: [], unmatched: [], employeeDirectory: [] });
        if (url.pathname === '/api/accommodation-rooms/marina-distance/fill') { fills.push(1); pending = 0; return json({ success: true, written: 3 }); }
        return json({ success: true });
    });
    await session.page.goto(origin + '/accommodation.html');
    await session.page.waitForSelector('.dx-hub-card', { state: 'attached', timeout: 25000 });
    await goto(session.page, 'houses');
    await session.page.locator('[data-sub-open="houses-all"]').click();
    await session.page.locator('.ro-table tbody tr').first().waitFor({ timeout: 15000 });
    return { ...session, fills, close: () => session.context.close() };
}

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`ระยะทางในตารางภาพรวมห้อง (${name})`, { skip }, async () => {
        const s = await open(size);
        try {
            const { page } = s;
            const order = async () => (await page.locator('.ro-table tbody tr td:first-child').allTextContents()).join();
            assert.equal(await order(), '4,3,1,2,5', 'ค่าเริ่มต้น: ใกล้ Mireka Tower ก่อน · ไม่มีค่าอยู่ท้าย');
            const heads = await page.locator('.ro-table thead th').allTextContents();
            assert.equal(heads[3], 'ระยะทาง');
            const first = await page.locator('.ro-table tbody tr').first().locator('.ro-dist-cell').innerText();
            assert.match(first, /Mireka Tower\s*0\.5 กม\./);
            assert.match(first, /Orion City\s*ยังไม่ระบุ/);
            assert.equal(await page.locator('.ro-dist-cell b b').count(), 0, 'ข้อความต้องไม่ถูกตีความเป็น HTML');
            await page.selectOption('[data-ro-sort]', 'or');
            assert.equal(await order(), '2,1,5,3,4');
            await page.selectOption('[data-ro-sort]', 'no');
            assert.equal(await order(), '1,2,3,4,5');
            await page.locator('[data-ro-search]').fill('อาคาร');
            assert.equal(await page.locator('[data-ro-sort]').inputValue(), 'no', 'ค้นหาแล้วตัวเลือกเรียงต้องคงอยู่');
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true, 'ทั้งหน้าต้องไม่ล้นจอ');
            assert.deepEqual(s.problems.filter(p => !/status of 5\d\d/.test(p)), []);
        } finally { await s.close(); }
    });
}

test('ช่องค้นหาภาพรวมห้อง: ค้นเฉพาะชื่อที่พัก (ไม่ค้นยูนิต สถานะ หรือชื่อพนักงาน)', { skip }, async () => {
    ROOMS[0].employeeList = [{ name: 'สมชาย ใจดี', nick: 'ชาย' }];
    const s = await open({ width: 1440, height: 900 });
    try {
        const { page } = s;
        const box = page.locator('[data-ro-search]');
        const rows = () => page.locator('.ro-table tbody tr td:first-child').allTextContents();
        assert.equal(await box.getAttribute('placeholder'), 'ค้นหาชื่อที่พัก…');
        await box.fill('อาคารทดสอบ 3');
        assert.deepEqual(await rows(), ['3']);
        for (const text of ['U3', 'ทำสัญญาแล้ว', 'สมชาย']) {
            await box.fill(text);
            assert.equal(await page.locator('.ro-table tbody tr', { hasText: 'อาคารทดสอบ' }).count(), 0, `"${text}" ต้องไม่เจอ`);
        }
        await box.fill('');
        assert.equal((await rows()).length, 5);
        assert.deepEqual(s.problems, []);
    } finally { await s.close(); delete ROOMS[0].employeeList; }
});

test('Marina Square: แสดงในตาราง เรียงได้ และปุ่มบันทึกลงชีตถามยืนยันก่อน (จอคอม + มือถือ)', { skip }, async () => {
    const saved = ROOMS.map(r => r.ms);
    ROOMS.forEach((r, i) => { r.ms = ['7.1', '', '0', '12.5', '4.7'][i]; });
    try {
        for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 800 }]) {
            const s = await open(size, { msPending: 3 });
            try {
                const { page } = s;
                const first = () => page.locator('.ro-table tbody tr td:first-child').allTextContents();
                await page.selectOption('[data-ro-sort]', 'ms');
                assert.deepEqual(await first(), ['3', '5', '1', '4', '2']);
                assert.match(await page.locator('.ro-table tbody tr').first().locator('.ro-dist-cell').innerText(), /Marina Square\s*0 กม\./);
                const button = page.locator('[data-ro-msfill]');
                page.once('dialog', d => d.dismiss());
                await button.click();
                assert.equal(s.fills.length, 0, 'กดยกเลิก = ไม่บันทึก');
                if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ms-${size.width}.png` });
                page.once('dialog', d => d.accept());
                await button.click();
                await page.locator('[data-ro-msfill]').waitFor({ state: 'detached' });
                assert.equal(s.fills.length, 1);
                assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
                assert.deepEqual(s.problems, []);
            } finally { await s.close(); }
        }
    } finally { ROOMS.forEach((r, i) => { r.ms = saved[i]; }); }
});
