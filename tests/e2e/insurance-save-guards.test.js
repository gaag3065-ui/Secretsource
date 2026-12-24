// กันบันทึกผิดในหน้าประกัน: หักวงเงินซ้ำ · บันทึกผิดเคส · แถวโผล่ผิดคน · ปุ่มที่บันทึกไม่ได้ · ยอด OPD หมดในรูปแบบบัญชี · ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const row = { targetRowNumber: 10, CaseIdNew: '1536', employeeName: 'พนักงาน ทดสอบ', insuranceId: 'IC0000001', company: 'CALL 365', workLocation: 'GE', hospital: 'อื่นๆ พื้นที่ GE', symptoms: 'ปวดหัว', treatmentDateTime: '20/12/2026 10:17', statusText: 'แพทย์นัดตรวจติดตาม', PPUsageOPD: '700', PPUsageIPD: '900', DentalOPD: '50', DocumentsAttached: '-' };
const EMP = { colG: 'พนักงาน ทดสอบ', colB: 'CALL 365', colC: 'IC0000001', colD: 'M', colE: 'E001', colJ: 'on work', colK: 'GE', colAV: '20000', colAW: '100000', colBA: '500', colBB: '100000', history: [row] };

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open({ role = 'ADMIN', permissions = {}, delay = {} } = {}) {
    const { browser, origin } = await env();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    const page = await context.newPage(), alerts = [], saves = [];
    page.on('dialog', d => { alerts.push(d.message()); d.accept(); });
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    await context.route(`${API_ORIGIN}/**`, async route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'u', name: 'ผู้ใช้', role }, permissions, csrfToken: 't' });
        const body = req.postData() || '';
        if (delay.search && url.pathname === '/api/search' && body.includes('IC9')) await delay.search;
        if (url.pathname === '/api/search') return json({ success: true, employees: [EMP] });
        if (url.pathname === '/api/upload-drive') { await delay.upload; return json({ success: true, fileUrl: 'https://drive.google.com/x' }); }
        if (url.pathname === '/api/save-treatment') { saves.push(JSON.parse(body)); return json({ success: true, updatedRowIndex: 99 }); }
        return json({ success: true, records: [], history: [], data: [], nextId: '1540' });
    });
    await page.goto(origin + '/search.html#all');
    await page.waitForFunction(() => typeof window.renderHistoryTable === 'function' && document.getElementById('hcRoot'), null, { timeout: 25000 });
    await page.waitForLoadState('networkidle');
    await page.fill('#keywordInput', 'ทดสอบ');
    await page.click('#searchBtn');
    await page.waitForSelector('#resultsList .employee-result-option');
    // ไม่มีสิทธิ์สร้างรายการ = ไม่มีฟอร์มเปิดเคส (ไม่มีช่อง hiddenInsuranceId)
    if (!(await page.locator('#hiddenInsuranceId').count()) || !(await page.locator('#hiddenInsuranceId').inputValue())) await page.locator('.employee-result-option').first().click();
    await page.waitForSelector('#hcBody tr.hc-row');
    return { context, page, alerts, saves };
}
const gate = () => { let release; const wait = new Promise(resolve => { release = resolve; }); return { wait, release }; };

test('ยอด OPD หมดในรูปแบบบัญชี ( - ) หรือติดลบในวงเล็บ ถือว่าหมด', { skip }, async () => {
    const s = await open();
    try {
        const result = await s.page.evaluate(() => [' - ', ' ฿ - ', '(1,200.00)', '0.00', '-', '', '500'].map(v => window.isOpdLimitExhausted(v)));
        assert.deepEqual(result, [true, true, true, true, false, false, false]);
    } finally { await s.context.close(); }
});

test('อัปเดตเคสจากค้นหาการรักษาต่อเนื่อง: ไม่คัดลอกยอดเงินเดิมมาเป็นยอดใหม่ (กันหักวงเงินซ้ำ)', { skip }, async () => {
    const s = await open();
    try {
        const values = await s.page.evaluate(item => {
            const updateRow = document.createElement('tr');
            document.body.appendChild(updateRow);
            openContinuitySearchNewEventForm({ updateRow, childRows: [], parentEventItem: item });
            return ['DentalOPD', 'PPUsageOPD', 'PPUsageIPD'].map(key => Number(updateRow.querySelector(`[data-field-key="${key}"]`)?.value || 0));
        }, row);
        assert.deepEqual(values, [0, 0, 0]);
    } finally { await s.context.close(); }
});

test('ระหว่างอัปโหลด/บันทึก ปิดป๊อปอัปหรือสลับไปเคสอื่นไม่ได้ (กันบันทึกผิดเคส)', { skip }, async () => {
    const upload = gate();
    const s = await open({ delay: { upload: upload.wait } });
    try {
        const { page } = s;
        await page.evaluate(item => window.populateOutcomeToModal(item), row);
        await page.selectOption('#ocStatusSelect', 'แพทย์นัดตรวจติดตาม');
        await page.fill('#ocInpClinician', 'ดีขึ้น');
        await page.setInputFiles('#closeCaseEvidenceFile', { name: 'a.png', mimeType: 'image/png', buffer: PNG });
        await page.click('#modalOutcomeForm button[type="submit"]');
        await page.waitForSelector('#modalOutcomeForm button[aria-busy="true"]');
        await page.evaluate(item => { window.closeOutcomeUpdateModal(); window.populateOutcomeToModal({ ...item, CaseIdNew: '9999' }); }, row);
        assert.equal(await page.locator('#outcomeUpdateModal').isVisible(), true, 'ต้องยังเปิดอยู่');
        assert.equal(await page.inputValue('#ocCaseId'), '1536', 'ต้องไม่สลับเคส');
        upload.release();
        await page.waitForSelector('#outcomeUpdateModal', { state: 'hidden' });
        assert.equal(s.saves.length, 1);
        assert.equal(s.saves[0].CaseIdNew, '1536');
    } finally { upload.release(); await s.context.close(); }
});

test('ยังตรวจยอดวงเงินไม่เสร็จ กดบันทึกไม่ได้', { skip }, async () => {
    const search = gate();
    const s = await open({ delay: { search: search.wait } });
    try {
        await s.page.evaluate(item => window.populateOutcomeToModal({ ...item, insuranceId: 'IC9' }), row);
        s.alerts.length = 0;
        assert.equal(await s.page.evaluate(() => window.IpdShareChoice.confirmed()), false);
        assert.match(s.alerts.join(), /กำลังตรวจ/);
    } finally { search.release(); await s.context.close(); }
});

test('บันทึกเคสของคนอื่นแล้ว ต้องไม่โผล่ในตารางของพนักงานที่เปิดอยู่', { skip }, async () => {
    const s = await open();
    try {
        const counts = await s.page.evaluate(item => {
            const before = window.currentIndividualHistory.length;
            window.injectNewRowToTableRealtime({ ...item, CaseIdNew: '7000', insuranceId: 'IC0000002', updatedRowIndex: 50 });
            return [before, window.currentIndividualHistory.length];
        }, row);
        assert.equal(counts[1], counts[0]);
    } finally { await s.context.close(); }
});

test('ไม่มีสิทธิ์สร้างรายการ: ไม่แสดงปุ่มอัปเดตเคส (กดแล้วบันทึกไม่ได้)', { skip }, async () => {
    const s = await open({ role: 'USER', permissions: { SearchData: true, ViewHistory: true, EditTreatment: true } });
    try {
        assert.equal(await s.page.locator('#hcBody [data-hc-update]').count(), 0);
        assert.ok(await s.page.locator('#hcBody [data-hc-edit]').count() > 0, 'ปุ่มแก้ไขยังอยู่');
    } finally { await s.context.close(); }
});
