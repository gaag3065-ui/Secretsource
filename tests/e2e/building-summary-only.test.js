// สิทธิ์ "ดูเฉพาะสรุปรายตึก": กดการ์ดห้องพักแล้วเจอแค่หน้าสรุป · หน้าอื่นเข้าไม่ได้ · ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, layoutProblems, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const ROOM = { no: 1, project: 'Summer 64', unit: '4/7', status: 'ทำสัญญาแล้ว', type: '2 ห้องนอน', rent: 100, review: [{ kind: 'unit', name: 'คนรอตรวจ' }] };

async function open(context, origin, calls) {
    const headers = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    await context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), path = new URL(req.url()).pathname;
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        calls.push(`${req.method()} ${path}`);
        let body = { success: true };
        if (path === '/api/session') body = { success: true, user: { username: 'v', name: 'ผู้เข้าชม', role: 'OBSERVER' }, permissions: { ViewBuildingSummary: true }, csrfToken: 't' };
        if (path === '/api/accommodation-rooms/overview') body = { success: true, rooms: [ROOM], employeeDirectory: [] };
        if (path === '/api/accommodation-rooms/expenses') body = { success: true, month: '2026-12', flowSteps: ['a', 'b', 'c'], records: [], flow: [], gas: [] };
        if (path === '/api/accommodation-rooms/cancelled') body = { success: true, units: [] };
        return route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    });
}

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800, mobile: true }]]) {
    test(`สรุปรายตึกอย่างเดียว (${name})`, { skip }, async () => {
        const browser = await chromium.launch({ executablePath: EDGE, headless: true });
        const { server, origin } = await startStaticServer();
        try {
            const { context, page, problems } = await newSession(browser, size);
            const calls = [];
            await open(context, origin, calls);
            await page.goto(origin + '/portal.html');
            await page.locator('[data-service-id="accommodation"]:not(.first-menu-item):visible').first().click();   // มือถือมีรายการซ้ำในเมนูที่พับอยู่
            await page.locator('#workspaceView').waitFor({ state: 'visible' });
            assert.match(await page.locator('#workspaceFrame').getAttribute('src'), /building-summary\.html/);
            const frame = page.frameLocator('#workspaceFrame');
            await frame.locator('.bs-tile').first().waitFor();
            assert.equal(await frame.locator('[data-bs-download]').isEnabled(), true);
            assert.equal(await frame.locator('[data-bs-cancel]').count(), 0);
            await frame.locator('[data-bs-toggle]').first().click();
            assert.equal(await frame.locator('a[href="hr-housing.html"]').count(), 0);
            const [download] = await Promise.all([page.waitForEvent('download'), frame.locator('[data-bs-download]').click()]);
            assert.match(download.suggestedFilename(), /\.xlsx$/);
            assert.deepEqual(calls.filter(c => !c.startsWith('GET ')), []);
            await page.goto(origin + '/building-summary.html');
            await page.locator('.bs-tile').first().waitFor();
            assert.deepEqual(await layoutProblems(page), []);
            await page.goto(origin + '/portal.html#/accommodation/room-search');
            await page.locator('[data-service-id="accommodation"]:not(.first-menu-item):visible').first().waitFor();
            await page.waitForTimeout(800);
            assert.equal(await page.locator('#workspaceView').isVisible(), false);
            assert.deepEqual(problems, []);
        } finally { await browser.close(); server.close(); }
    });
}
