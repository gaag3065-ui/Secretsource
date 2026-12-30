// ห้องเช่าใหม่: ปุ่มเพิ่ม → เลือกรายงาน → ผัง 6 ขั้น → ใส่วันที่/แนบหลักฐาน → เอาออก · ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');
const fs = require('fs'), os = require('os'), path = require('path');
// ใช้ตัวเก็บข้อมูลจริงของหลังบ้าน (repo ข้างกัน) — เครื่องที่มีแค่หน้าเว็บจะข้าม
const STORE = path.join(__dirname, '../../../secretsource-backend/modules/room-inspection/new-rentals.js');

const EDGE = edgePath();
const skip = !EDGE ? 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง' : !fs.existsSync(STORE) ? 'ไม่พบ repo หลังบ้าน — ข้าม' : false;
const createStore = dir => require(STORE).createStore(dir);

for (const canEdit of [false]) {
    test('ไม่มีสิทธิ์แก้: ไม่มีปุ่มเพิ่ม/เอาออก/บันทึก', { skip }, async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nr-ro-'));
        const store = createStore(dir);
        const { id } = await store.record({ building: 'A', unit: '1' }, 'ga');
        await store.start(id, 'ga');
        const browser = await chromium.launch({ executablePath: EDGE, headless: true });
        const { server, origin } = await startStaticServer();
        try {
            const { context, page, problems } = await newSession(browser, { width: 1440, height: 900 });
            await mockApi(context, origin, { as: 'ADMIN' });
            await context.route(`${API_ORIGIN}/api/room-inspection/rentals**`, async route => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'content-type': 'application/json' }, body: JSON.stringify({ success: true, steps: store.STEPS, canEdit, items: await store.list() }) }));
            await page.goto(`${origin}/accommodation.html`);
            await page.click('[data-hub="sourcing"]');
            await page.click('[data-sub-open="sf-check"]');
            await page.locator('.nr-card').waitFor();
            assert.equal(await page.locator('[data-nr-add], [data-nr-remove]').count(), 0);
            await page.click('[data-nr-step="0"]');
            assert.equal(await page.locator('.nr-dialog [type="submit"], [data-nr-upload]').count(), 0);
            assert.equal(await page.locator('.nr-dialog input[name="date"]').isDisabled(), true);
            assert.deepEqual(problems, []);
        } finally { await browser.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
    });
}

for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    test(`ห้องเช่าใหม่ ครบวงจร ${size.width}px`, { skip }, async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nr-e2e-'));
        const store = createStore(dir);
        await store.record({ building: 'ตึกทดสอบชื่อยาวมากสำหรับตรวจการตัดบรรทัด', unit: '4/1', rentMonth: '400,000', rentMonthUnit: 'LKR', bookingInspectDate: '2026-12-01' }, 'ga');
        const browser = await chromium.launch({ executablePath: EDGE, headless: true });
        const { server, origin } = await startStaticServer();
        try {
            const { context, page, problems } = await newSession(browser, size);
            await mockApi(context, origin, { as: 'ADMIN' });
            const headers = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,OPTIONS', 'content-type': 'application/json' };
            await context.route(`${API_ORIGIN}/api/room-inspection/rentals**`, async route => {
                const req = route.request();
                if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
                const [, , , , id, action, n, files, file] = new URL(req.url()).pathname.split('/');
                const body = req.postDataJSON();
                const item = !id ? null : action === 'start' ? await store.start(id, 'ga') : action === 'remove' ? await store.remove(id, 'ga')
                    : file ? await store.setFile(id, n, file, body.removed, 'ga') : files ? await store.addFile(id, n, body, 'ga') : await store.setStep(id, n, body, 'ga');
                return route.fulfill({ status: 200, headers, body: JSON.stringify(item ? { success: true, item } : { success: true, steps: store.STEPS, canEdit: true, items: await store.list() }) });
            });
            await page.goto(`${origin}/accommodation.html`);
            await page.click('[data-hub="sourcing"]');
            await page.click('[data-sub-open="sf-check"]');
            await page.click('[data-nr-add]');
            await page.click('[data-nr-pick]');
            await page.locator('.nr-card').waitFor();
            assert.equal(await page.locator('.nr-chart li').count(), 6);
            assert.match(await page.locator('.nr-chart li').first().innerText(), /1 ธ\.ค\. 69/);

            await page.click('[data-nr-step="1"]');
            await page.fill('.nr-dialog input[name="date"]', '2026-12-05');
            await page.setInputFiles('[data-nr-upload]', { name: 'หลักฐาน.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
            await page.locator('[data-nr-file]').waitFor();
            assert.equal(await page.inputValue('.nr-dialog input[name="date"]'), '2026-12-05', 'วันที่ที่เลือกค้างไว้ไม่หายหลังแนบไฟล์');
            await page.click('[data-nr-file]');
            await page.locator('.nr-files li.is-gone').waitFor();
            await page.click('[data-nr-file]');
            await page.click('.nr-dialog button[type="submit"]');
            await page.locator('.nr-chart li.is-done').nth(1).waitFor();
            assert.deepEqual(await layoutProblems(page), []);

            page.once('dialog', d => d.accept());
            await page.click('[data-nr-remove]');
            await page.locator('.nr-card').waitFor({ state: 'detached' });
            await page.click('[data-nr-add]');
            await page.locator('[data-nr-pick]:has-text("กู้คืน")').click();
            await page.locator('.nr-chart li.is-done').nth(1).waitFor();
            assert.deepEqual(problems, []);
        } finally { await browser.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
    });
}
