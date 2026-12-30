// ผู้สังเกตการณ์ (OBSERVER): เข้าดูห้องพัก/สรุปรายตึกได้ แต่ไม่เห็นทางเข้าหน้ากรอกตรวจรับ · ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';

async function open(context, origin, role) {
    const headers = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    await context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        const body = url.pathname === '/api/session'
            ? { success: true, user: { username: 'viewer', name: 'ผู้เข้าชม', role }, permissions: { ManageAccommodation: true }, csrfToken: 't' }
            : { success: true };
        return route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    });
}

for (const [role, allowed] of [['OBSERVER', false], ['STAFF', true]]) {
    test(`ห้องพัก (${role}): หน้าตรวจรับ${allowed ? 'ยังเข้าได้' : 'ถูกซ่อน'}`, { skip }, async () => {
        const browser = await chromium.launch({ executablePath: EDGE, headless: true });
        const { server, origin } = await startStaticServer();
        try {
            const { context, page, problems } = await newSession(browser, { width: 1440, height: 900 });
            await open(context, origin, role);
            await page.goto(origin + '/accommodation.html');
            await page.waitForSelector('.dx-hub-card', { timeout: 25000 });
            await page.waitForTimeout(500);
            for (const id of ['#asCreate', '#syncAccommodationButton']) {
                assert.equal(await page.locator(id).evaluate(e => getComputedStyle(e).display !== 'none'), allowed, id);
            }

            await page.goto(origin + '/portal.html#/accommodation/room-inspection');
            // เข้าได้ = กรอบงานเปิดขึ้น · เข้าไม่ได้ = อยู่หน้าหลักที่มีการ์ดบริการ
            await page.locator(allowed ? '#workspaceView' : '[data-service-id="accommodation"]:visible').first().waitFor();
            await page.waitForTimeout(800);
            assert.equal(await page.locator('#workspaceView').isVisible(), allowed);
            assert.deepEqual(problems, []);
        } finally { await browser.close(); server.close(); }
    });
}
