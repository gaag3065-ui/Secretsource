// พอร์ทัล: รีเฟรช/เปิดจากที่อยู่เว็บ (#/บริการ/งาน) แล้วอยู่หน้างานเดิมทุกงาน · กลับหน้าหลักแล้วรีเฟรชต้องอยู่หน้าหลัก
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, edgePath } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';

test('พอร์ทัล: รีเฟรชแล้วอยู่หน้าประกันเดิม · ปิดงานแล้วรีเฟรชอยู่หน้าหลัก', { skip }, async () => {
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    const { server, origin } = await startStaticServer();
    try {
        const { context, page, problems } = await newSession(browser, { width: 1440, height: 900 });
        await mockApi(context, origin, { as: 'ADMIN' });
        const opened = async () => {
            await page.locator('#workspaceView').waitFor({ state: 'visible', timeout: 8000 });
            assert.match(await page.locator('#workspaceFrame').getAttribute('src'), /search\.html.*#all/);
        };
        await page.goto(origin + '/portal.html#/insurance/insurance-all');   // เปิดจากที่อยู่ที่บันทึกไว้
        await opened();
        await page.reload();
        await opened();
        await page.keyboard.press('Escape');
        await page.locator('#workspaceView').waitFor({ state: 'hidden' });
        await page.reload();
        await page.locator('[data-service-id="insurance"]:visible').first().waitFor();
        await page.waitForTimeout(800);
        assert.equal(await page.locator('#workspaceView').isVisible(), false);
        await page.goto(origin + '/portal.html#/nothing/nowhere');   // ที่อยู่ไม่รู้จัก = หน้าหลัก ไม่พัง
        await page.locator('[data-service-id="insurance"]:visible').first().waitFor();
        assert.equal(await page.locator('#workspaceView').isVisible(), false);
        assert.deepEqual(problems, []);
    } finally { await browser.close(); server.close(); }
});
