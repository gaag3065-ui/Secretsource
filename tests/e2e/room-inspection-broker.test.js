// แบบตรวจรับห้องพัก: ช่อง "ชื่อนายหน้า" — บันทึก · โหลดกลับ · ส่งเข้า PDF · ล้างฟอร์ม · แบบร่างเก่า · จอคอม + มือถือ
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, layoutProblems, edgePath } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const NAME = 'คุณ Nimal <b>Perera</b> "A&B"';

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

for (const [label, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800, mobile: true }]]) {
    test(`ช่องชื่อนายหน้าในแบบตรวจรับ (${label})`, { skip }, async () => {
        const { browser, origin } = await env();
        const { context, page, problems } = await newSession(browser, size);
        let draft = { building: 'อาคารเก่า' }, pdf = null;   // แบบร่างเก่ายังไม่มีช่องนายหน้า
        await mockApi(context, origin, { as: 'ADMIN', extra: {
            '/api/room-inspection/draft/checklist': req => { if (req.method() === 'PUT') draft = req.postDataJSON().data; return { success: true, data: draft, savedAt: new Date().toISOString() }; },
            '/api/room-inspection/draft/photos': { success: true, data: { project: 'A', photos: [{ url: '/local-data/uploads/a.jpg', description: 'x' }] } },
            '/api/room-inspection/pdf': req => { pdf = req.postDataJSON(); return { success: true }; }
        } });
        try {
            await page.goto(origin + '/room-inspection.html');
            const broker = page.locator('#riChecklist [name="broker"]'), building = page.locator('#riChecklist [name="building"]');
            await page.waitForFunction(() => document.querySelector('[name="building"]').value === 'อาคารเก่า');
            assert.equal(await broker.inputValue(), '');
            assert.equal(await broker.getAttribute('maxlength'), '80');
            await broker.fill(NAME);
            await page.click('[data-action="save-checklist"]');
            await page.waitForFunction(() => document.getElementById('riToast').textContent.includes('บันทึกแล้ว'));
            assert.equal(draft.broker, NAME);
            await page.reload();
            await page.waitForFunction(() => document.querySelector('[name="building"]').value === 'อาคารเก่า');
            assert.equal(await broker.inputValue(), NAME, 'โหลดกลับมาครบ ไม่ถูกตีความเป็น HTML หรือถูกจัดรูปเป็นตัวเลข');
            const sent = page.waitForRequest(r => r.url().endsWith('/room-inspection/pdf') && r.method() === 'POST');
            await page.click('[data-action="pdf-checklist"]');
            await sent;
            assert.equal((pdf || (await sent).postDataJSON()).data.broker, NAME);
            await page.waitForFunction(() => document.getElementById('riBusy').hidden);
            // รายงานรูปภาพ (PDF และ Excel) ได้ชื่อนายหน้าจากแบบตรวจรับ
            await page.click('[data-tab="photos"]');
            for (const [action, path] of [['pdf-photos', '/room-inspection/pdf'], ['xlsx-photos', '/room-inspection/xlsx']]) {
                const report = page.waitForRequest(r => r.url().endsWith(path) && r.method() === 'POST');
                await page.click(`[data-action="${action}"]`);
                assert.equal((await report).postDataJSON().data.broker, NAME, action);
                await page.waitForFunction(() => document.getElementById('riBusy').hidden);
            }
            await page.click('[data-tab="checklist"]');
            // แถบปุ่มล่างลอยติดจอ (ของเดิม): เลื่อนช่องมากลางจอแล้วต้องกดได้จริง จากนั้นวางแถบไว้ท้ายหน้าเพื่อตรวจการซ้อนทับของช่อง
            await broker.evaluate(el => el.scrollIntoView({ block: 'center' }));
            assert.ok(await broker.evaluate(el => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el; }));
            await page.addStyleTag({ content: '.ri-bar { position: static !important; }' });
            assert.deepEqual(await layoutProblems(page), []);
            page.once('dialog', d => d.accept());
            await page.click('[data-action="clear-checklist"]');
            assert.equal(await broker.inputValue(), '');
            assert.equal(await building.inputValue(), '');
            assert.deepEqual(problems, []);
        } finally { await context.close(); }
    });
}
