// หลังบ้าน/Google ไม่ตอบ (คำขอค้าง): หน้าห้องพักต้องไม่ค้าง "กำลังโหลด…" ตลอดไป — ครบเวลาแล้วแจ้งข้อความ ปลดล็อกปุ่มรีเฟรช และลองใหม่ได้
//   ข้อมูลเป็นข้อมูลจำลองที่ดักคำขอเท่านั้น · ตั้งเวลาหมดเวลาให้สั้นด้วย window.__ACC_NET_MS (ตัวจริง 45–60 วินาที)
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');
const { goto } = require('./acc-nav');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const perms = ['SearchData', 'ManageAccommodation', 'EditAccommodation', 'AccommodationFlow', 'AccommodationExpenses', 'AccommodationStatusNote', 'AccommodationPayments'];
const ROOMS = [{ no: 1, project: 'อาคารทดสอบ', unit: 'U1', status: 'ทำสัญญาแล้ว', rent: 100000, type: '2 ห้องนอน 2 ห้องน้ำ', end: '1/1/2570', employees: 1, review: [], companies: [], internet: [] }];
let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

test('คำขอค้าง: หน้าภาพรวมแจ้งหมดเวลา+ลองใหม่ · ปุ่มรีเฟรชหัวหน้าไม่ถูกล็อก · แท็บค่าใช้จ่ายไม่ค้าง skeleton · ลองใหม่แล้วโหลดสำเร็จ', { skip }, async () => {
    const { browser, origin } = await env();
    const s = await newSession(browser, { width: 1280, height: 800 });
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    let healthy = false, hung = 0;
    await s.context.addInitScript(() => { window.__ACC_NET_MS = 1500; });
    await s.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: Object.fromEntries(perms.map(p => [p, true])), csrfToken: 't' });
        const slow = ['/api/accommodation-rooms/overview', '/api/accommodation-rooms/expenses', '/api/accommodation-sheet'].includes(url.pathname);
        if (slow && !healthy) { hung++; return; }   // ไม่ตอบเลย = หลังบ้านค้าง
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: ROOMS, counts: { employeesOnWork: 1 }, issues: [], unmatched: [], employeeDirectory: [] });
        if (url.pathname === '/api/accommodation-sheet') return json({ success: true, fetchedAt: new Date().toISOString(), rows: [], companies: [] });
        return json({ success: true });
    });
    try {
        await s.page.goto(origin + '/accommodation.html');
        await s.page.waitForSelector('.dx-hub-card');
        await goto(s.page, 'overview');
        // 1) ภาพรวม: ครบเวลาแล้วต้องมีข้อความ + ปุ่มลองใหม่ (ไม่ค้าง skeleton)
        await s.page.locator('.dx-fail').waitFor({ timeout: 10000 });
        assert.match(await s.page.locator('.dx-fail').textContent(), /โหลดช้าเกิน/);
        assert.equal(await s.page.locator('#dash .sk').count(), 0);
        // 2) หัวหน้า: ปุ่มรีเฟรชต้องกลับมากดได้ (เดิมถูกล็อกตลอดไป) และมีข้อความบอก
        await s.page.waitForFunction(() => !document.getElementById('asRefresh').disabled, null, { timeout: 10000 });
        assert.match(await s.page.locator('#asUpdated').textContent(), /โหลดไม่สำเร็จ.*โหลดช้าเกิน|โหลดช้าเกิน/);
        // 3) แท็บค่าใช้จ่าย: ไม่ค้างเป็น skeleton ตลอดไป — ต้องมีข้อความผิดพลาด + ปุ่มลองใหม่
        await goto(s.page, 'exp');
        await s.page.locator('#roomExpenses .rx-error').waitFor({ timeout: 10000 });
        assert.match(await s.page.locator('#roomExpenses .rx-error').textContent(), /โหลดช้าเกิน/);
        assert.ok(await s.page.locator('#roomExpenses [data-rx-reload]').count() >= 1);
        assert.ok(hung >= 3, 'ต้องเคยมีคำขอที่ค้างจริง ' + hung);
        // 4) หลังบ้านกลับมา: ลองใหม่ที่ภาพรวมแล้วโหลดสำเร็จ
        healthy = true;
        await goto(s.page, 'overview');
        await s.page.locator('[data-retry]').click();
        await s.page.locator('.dx-todo-item').first().waitFor({ state: 'attached', timeout: 10000 });
        assert.equal(await s.page.locator('.dx-fail').count(), 0);
        // คำขอที่ถูกยกเลิกตามเวลาเป็นเหตุการณ์ที่คาดไว้ — ไม่ใช่ error ของโค้ดหน้าเว็บ
        assert.deepEqual(s.problems.filter(p => !/net::ERR_ABORTED|aborted|TimeoutError|status of 4\d\d|status of 5\d\d/i.test(p)), []);
    } finally { await s.context.close(); }
});
