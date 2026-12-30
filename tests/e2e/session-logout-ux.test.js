// ปุ่มออกจากระบบต้องอ่านออก · เซสชันหมดอายุในกรอบงานต้องพาไปหน้าล็อกอินเต็มจอ · ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const light = rgb => { const [r, g, b] = rgb.match(/\d+/g).map(Number); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

test('พอร์ทัล: ปุ่มออกจากระบบอ่านออก · หมดอายุแล้วหน้าล็อกอินไม่ซ้อนในกรอบ', { skip }, async () => {
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    const { server, origin } = await startStaticServer();
    try {
        const { context, page, problems } = await newSession(browser, { width: 1440, height: 900 });
        await mockApi(context, origin, { as: 'ADMIN' });
        await page.goto(origin + '/portal.html#/insurance/insurance-all');
        const colors = await page.locator('#logoutButton').evaluate(e => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
        assert.ok(Math.abs(light(colors[0]) - light(colors[1])) > 120, `สีตัวหนังสือกับพื้นต่างกันพอ: ${colors.join(' บน ')}`);
        await page.locator('#workspaceView').waitFor({ state: 'visible' });
        await context.route(`${API_ORIGIN}/**`, route => route.fulfill({ status: 401, headers: { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'content-type': 'application/json' }, body: '{"success":false}' }));
        await page.evaluate(() => { const f = document.createElement('iframe'); f.src = 'index.html'; document.body.append(f); });
        await page.waitForURL(/\/index\.html$/);
        assert.equal(await page.locator('#username').isVisible(), true);
        assert.deepEqual(problems, []);
    } finally { await browser.close(); server.close(); }
});
