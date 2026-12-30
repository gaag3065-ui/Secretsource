// หน้าภาพรวมห้องพัก: โหลดข้อมูลล้มเหลวก่อนสคริปต์ภาพรวมทำงาน → ต้องแจ้งข้อผิดพลาดพร้อมปุ่มลองใหม่ ไม่ค้าง "กำลังโหลด"
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');
const { goto } = require('./acc-nav');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const perms = ['SearchData', 'ManageAccommodation', 'EditAccommodation', 'AccommodationFlow', 'AccommodationExpenses', 'AccommodationStatusNote', 'AccommodationPayments'];

test('ข้อผิดพลาดที่เกิดก่อนหน้าภาพรวมพร้อม ไม่หายไป', { skip }, async () => {
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    const { server, origin } = await startStaticServer();
    try {
        const { context, page } = await newSession(browser, { width: 1280, height: 800 });
        const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
        let failed;
        const overviewFailed = new Promise(resolve => { failed = resolve; });
        await context.route(`${API_ORIGIN}/**`, async route => {
            const req = route.request(), url = new URL(req.url());
            if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
            const json = (body, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
            if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: Object.fromEntries(perms.map(p => [p, true])), csrfToken: 't' });
            if (url.pathname === '/api/accommodation-rooms/overview') { await json({ success: false, message: 'ทดสอบ: เชื่อมต่อชีตไม่ได้' }, 500); return failed(); }
            return json({ success: true });
        });
        // หน่วงสคริปต์ภาพรวมจนคำขอข้อมูลล้มเหลวไปก่อนแล้ว
        await context.route('**/assets/js/pages/accommodation-dashboard.js*', async route => {
            await overviewFailed;
            await new Promise(resolve => setTimeout(resolve, 500));
            await route.continue();
        });
        await page.goto(origin + '/accommodation.html');
        await page.waitForSelector('.dx-hub-card', { state: 'attached', timeout: 25000 });
        await goto(page, 'overview');
        await page.locator('.dx-fail').waitFor({ timeout: 10000 });
        assert.match(await page.locator('.dx-fail').textContent(), /ทดสอบ: เชื่อมต่อชีตไม่ได้/);
        assert.equal(await page.locator('#dash .sk').count(), 0);
        await context.close();
    } finally { await browser.close(); server.close(); }
});
