// แบบตรวจรับห้องพัก: ช่องลงนาม "ผู้ตรวจสอบ (GA CENTER)" — อยู่ระหว่าง PD กับผู้อนุมัติ · บันทึก · ส่งเข้า PDF · โหลดกลับ · จอคอม + มือถือ
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, layoutProblems, edgePath } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

for (const [label, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800, mobile: true }]]) {
    test(`ช่องลงนาม GA CENTER (${label})`, { skip }, async () => {
        const { browser, origin } = await env();
        const { context, page, problems } = await newSession(browser, size);
        let draft = { building: 'อาคารเก่า' };
        await mockApi(context, origin, { as: 'ADMIN', extra: {
            '/api/room-inspection/draft/checklist': req => { if (req.method() === 'PUT') draft = req.postDataJSON().data; return { success: true, data: draft, savedAt: new Date().toISOString() }; },
            '/api/room-inspection/draft/photos': { success: true, data: null },
            '/api/room-inspection/pdf': { success: true }
        } });
        try {
            await page.goto(origin + '/room-inspection.html');
            const input = name => page.locator(`#riChecklist [name="${name}"]`);
            await page.waitForFunction(() => document.querySelector('[name="building"]').value === 'อาคารเก่า');
            const order = await page.locator('#riChecklist input[name^="sign."]:not([type=hidden]):not([type=date])').evaluateAll(list => list.map(el => el.name));
            assert.deepEqual(order, ['sign.bookingInspector', 'sign.checker', 'sign.gaCenter', 'sign.approver', 'sign.contractInspector']);
            assert.equal(await page.locator('[data-sig="sign.gaCenter"] [data-sig-upload]').count(), 1, 'มีปุ่มอัปโหลดลายเซ็น');

            await input('sign.gaCenter').fill('คุณ ทดสอบ');
            await input('sign.gaCenterDate').fill('2026-12-30');
            const sent = page.waitForRequest('**/api/room-inspection/pdf');
            await page.click('[data-action="pdf-checklist"]');
            const data = (await sent).postDataJSON().data;
            assert.equal(data['sign.gaCenter'], 'คุณ ทดสอบ');
            assert.equal(data['sign.gaCenterDate'], '2026-12-30');

            await page.reload();
            await page.waitForFunction(() => document.querySelector('[name="sign.gaCenter"]').value === 'คุณ ทดสอบ');
            // แถบปุ่มล่างลอยทับเนื้อหาตามปกติ จึงซ่อนไว้ตอนตรวจซ้อนทับ
            await page.locator('[data-action="clear-checklist"]').evaluate(el => { el.parentElement.style.visibility = 'hidden'; });
            assert.deepEqual(await layoutProblems(page), []);
            assert.deepEqual(problems, []);
        } finally { await context.close(); }
    });
}
