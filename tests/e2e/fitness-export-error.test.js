// ดาวน์โหลดไม่ได้เพราะหลังบ้านปฏิเสธ (เช่น ฟิตเนสรายเดือนยังติ๊ก "ผ่าน" ไม่ครบทุกรูป): ต้องแสดงเหตุผลให้ผู้ใช้เห็น ไม่เงียบ · คอมและมือถือ
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const MESSAGE = 'ดาวน์โหลดไม่ได้ — ฟิตเนสรายเดือนต้องติ๊ก "ผ่าน" ทุกรูปก่อน: ทดสอบ ฟิตเนส (ฟิตเนสรายเดือน)';

async function run(size) {
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    const { server, origin } = await startStaticServer();
    const session = await newSession(browser, size);
    const form = { id: 9, month: '2026-12', form_type: 'ฟิตเนสรายเดือน', employee_id: 'T009', fullname: 'ทดสอบ ฟิตเนส', company: 'CALL 800', insurance_code: 'IC9',
        review_status: 'approved', review_note: '', reviewed_by: '', updated_at: '2026-12-11T06:00:00.000Z', completed_at: '', has_signature: false,
        required: { slots: 31, days: 15, maxDays: 2, details: true }, images: 33, dates: 16, bad_images: 0, complete: true };
    await mockApi(session.context, origin, { as: 'ADMIN', extra: {
        '/api/fitness/admin/forms': () => ({ success: true, month: '2026-12', months: ['2026-12'], locked: false, links: null, archives: {}, forms: [form] })
    } });
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
    let posted = 0;
    await session.context.route(`${API_ORIGIN}/api/fitness/admin/export`, route => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        posted++;
        return route.fulfill({ status: 400, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ success: false, message: MESSAGE }) });
    });
    const { page } = session;
    try {
        await page.goto(origin + '/fitness-admin.html');
        await page.locator('#faRows [data-open="9"]').waitFor();
        await page.locator('[data-action="export-pdf"]').click();
        await page.locator('#faExportDialog button[value="forms"]').click();
        await page.locator('#faToast.is-visible.is-error').waitFor();
        assert.equal(posted, 1);
        assert.equal((await page.locator('#faToast').textContent()).trim(), MESSAGE, 'ต้องบอกเหตุผลที่หลังบ้านปฏิเสธ');
        assert.equal(await page.locator('#faBusy').isHidden(), true, 'แถบกำลังสร้างไฟล์ต้องหายไป');
        assert.deepEqual(await layoutProblems(page), []);
        // 400 จากหลังบ้านเป็นเหตุการณ์ที่คาดไว้ (เบราว์เซอร์จดเป็น error ของคำขอ) — ไม่นับ; ต้องไม่มี Uncaught error จากโค้ดหน้าเว็บ
        assert.deepEqual(session.problems.filter(p => !/status of 400/.test(p)), []);
    } finally { await session.context.close(); server.close(); await browser.close(); }
}
test('ดาวน์โหลดถูกปฏิเสธ → แสดงเหตุผล (จอคอม)', { skip }, () => run({ width: 1280, height: 800 }));
test('ดาวน์โหลดถูกปฏิเสธ → แสดงเหตุผล (มือถือ)', { skip }, () => run({ width: 390, height: 800 }));
