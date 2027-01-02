// ช่องยอดเงิน THB 3 + LKR 3: ลำดับในฟอร์ม · เรทอัตโนมัติ · payload สร้าง/แก้เคส · ช่องเลิกใช้หายไป · ยอดรวมบาทไม่รวม LKR/ยอดเดิม · ไม่ล้นจอ
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const WAIT = 'ผู้ป่วยสำรองจ่าย รอนำส่งเอกสารเคลม';
const item = {
    CaseIdNew: '1379', targetRowNumber: 7, treatmentDateTime: '05/11/2026 14:30', statusText: WAIT, symptoms: 'ปวดหัว', workLocation: 'SL', area: 'SL', company: 'CALL 365', hospital: 'king hospital',
    employeeName: 'ทดสอบ', insuranceId: 'IC1', DentalOPD: '0', PPUsageOPD: '2,013.00', PPUsageIPD: '0', DentalUsageLkr: '0', SLKUsageOpdLkr: '20,000.00', SLKUsageIpdLkr: '0',
    SLKUsageOpdThB: '1,200.00', SLKUsageIpdThB: '0', OverLimitCreditInsThB: '0', OverLimitCreditInsLkr: '0', ExchangeRatesIns: '1', ExchangeRatesInt: '1', OtherUsage: '0',
    ClinicianReportedOutcomes: '-', DocumentsAttached: '-', notes: '-', autoDateTime: '8 พ.ย. 2569', adminName: 'GA'
};
const NEW_LABELS = ['ทำฟัน / หักวงเงิน OPD (THB)', 'OPD (THB)', 'IPD (THB)', 'ทำฟัน / หักวงเงิน OPD (LKR)', 'OPD (LKR)', 'IPD (LKR)'];
const RETIRED = /SL OPD|SL IPD|PP OPD|PP IPD|ส่วนเกินวงเงิน|เรทค่าเงินปัจจุบัน/;

async function open(browser, size) {
    const { server, origin } = await startStaticServer();
    const session = await newSession(browser, size);
    const saved = [];
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const perms = ['SearchData', 'ViewHistory', 'CreateTreatment', 'EditTreatment', 'DeleteTreatment', 'UploadFiles'];
    await session.context.route('http://127.0.0.1:43127/**', route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: Object.fromEntries(perms.map(p => [p, true])), csrfToken: 't' });
        if (url.pathname === '/api/update-treatment') { saved.push(req.postDataJSON()); return json({ success: true, message: 'ok', updatedRowIndex: 7 }); }
        return json({ success: true });
    });
    await session.page.goto(origin + '/search.html#all');
    await session.page.waitForFunction(() => typeof window.renderHistoryTable === 'function' && document.getElementById('hcRoot'), null, { timeout: 25000 });
    session.page.on('dialog', dialog => dialog.accept().catch(error => { if (!session.page.isClosed()) throw error; }));
    await session.page.evaluate(h => { window.historyDisplayMode = 'individual'; window.renderHistoryTable(h); }, [item]);
    await session.page.waitForSelector('#hcBody tr.hc-row', { state: 'visible', timeout: 8000 });
    return { ...session, server, saved };
}
const withPage = (size, run) => async () => {
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    let s;
    try { s = await open(browser, size); await run(s); assert.deepEqual(s.problems, [], 'ต้องไม่มี error ในคอนโซล'); }
    finally { await s?.context.close(); s?.server.close(); await browser.close(); }
};

for (const [name, size] of [['คอมพิวเตอร์', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 844, mobile: true }]]) {
    test(`ฟอร์มแก้ไขบน${name}: ช่องใหม่เรียง THB → LKR · เรทคำนวณเอง · บันทึกส่งช่องใหม่ ไม่ส่งช่องเลิกใช้`, { skip }, withPage(size, async ({ page, saved }) => {
        await page.evaluate(i => { window.setSlkColumnsVisibility(true); window.openFullEditItem(i, 0); }, item);   // เคส SL → ช่อง LKR เปิด
        const form = await page.evaluate(() => {
            const modal = document.getElementById('editCaseModal');
            return { labels: [...modal.querySelectorAll('label')].map(l => l.textContent.trim()), rate: document.getElementById('mdInpExchangeRatesIns').value, readOnly: document.getElementById('mdInpExchangeRatesIns').readOnly };
        });
        const at = NEW_LABELS.map(label => form.labels.indexOf(label));
        assert.ok(at.every((index, n) => index >= 0 && (!n || index === at[n - 1] + 1)), `ลำดับช่อง: ${form.labels}`);
        assert.ok(!form.labels.some(l => RETIRED.test(l)), `ยังมีช่องที่เลิกใช้: ${form.labels}`);
        assert.equal(form.rate, '9.9354');
        assert.ok(form.readOnly);
        const rate = () => page.locator('#mdInpExchangeRatesIns').inputValue();
        await page.fill('#mdInpPPUsageOPD', '0');
        assert.equal(await rate(), '', 'ไม่มีคู่ครบ = ว่าง');
        await page.fill('#mdInpDentalOPD', '151');
        await page.fill('#mdInpDentalLkr', '1507');
        assert.equal(await rate(), '9.9801');
        await page.fill('#mdInpPPUsageOPD', '2013');
        assert.equal(await rate(), '9.9354', 'คู่ OPD มาก่อนทำฟัน');
        assert.deepEqual((await layoutProblems(page, { overflow: true })).filter(p => /THB|LKR|เรท|หน้าล้น/.test(p)), []);
        await page.locator('#editCaseModal button[type="submit"]').click();
        await page.waitForFunction(() => true);
        for (let i = 0; i < 40 && !saved.length; i++) await page.waitForTimeout(100);
        const payload = saved[0];
        assert.ok(payload, 'ต้องยิงบันทึก');
        assert.deepEqual([payload.PPUsageOPD, payload.DentalOPD, payload.DentalUsageLkr, payload.SLKUsageOpdLkr, payload.ExchangeRatesIns], ['2013', '151', '1507', '20000.00', '9.9354']);
        for (const key of ['SLKUsageOpdThB', 'SLKUsageIpdThB', 'OverLimitCreditInsThB', 'OverLimitCreditInsLkr', 'ExchangeRatesInt']) assert.ok(!(key in payload), `ไม่ควรส่ง ${key}`);
    }));
}

test('ฟอร์มอัปเดตผลการรักษา (เคสใหม่/ต่อเนื่อง): กรอกยอดแล้วเรทขึ้นเอง ไม่มีช่องเลิกใช้', { skip }, withPage({ width: 1440, height: 900 }, async ({ page }) => {
    const form = await page.evaluate(() => {
        const modal = document.getElementById('outcomeUpdateModal');
        modal.style.setProperty('display', 'flex', 'important');
        document.getElementById('ocSlkFieldsWrapper').style.display = 'block';
        return [...modal.querySelectorAll('label')].map(l => l.textContent.trim());
    });
    const at = NEW_LABELS.map(label => form.indexOf(label));
    assert.ok(at.every((index, n) => index >= 0 && (!n || index === at[n - 1] + 1)), `ลำดับช่อง: ${form}`);
    assert.ok(!form.some(l => RETIRED.test(l)), `ยังมีช่องที่เลิกใช้: ${form}`);
    await page.fill('#ocInpPPUsageIPD', '200');
    await page.fill('#ocInpSlkIpdLkr', '2000');
    assert.equal(await page.locator('#ocInpRateIns').inputValue(), '10.0000');
}));

test('หน้าดูรายละเอียด: ป้ายชื่อใหม่ · รวมบาทไม่เอา LKR และยอดเดิม · หัวตารางครบ 19 คอลัมน์ตรงกับแถว', { skip }, withPage({ width: 1440, height: 900 }, async ({ page }) => {
    await page.evaluate(h => window.renderHistoryTable(h), [{ ...item, DentalOPD: '100' }]);
    await page.waitForFunction(() => /ทำฟัน/.test(document.querySelector('#hcBody .hc-col-amt')?.textContent || ''));
    await page.locator('#hcBody tr.hc-row').first().click();
    await page.waitForSelector('#hcModal .hc-money');
    const money = await page.evaluate(() => [...document.querySelectorAll('#hcModal .hc-money tr')].map(tr => `${tr.querySelector('th').textContent}=${tr.querySelector('td').textContent.trim()}`));
    assert.deepEqual(money, ['ทำฟัน / หักวงเงิน OPD (THB)=100.00 ฿', 'OPD (THB)=2,013.00 ฿', 'OPD (LKR)=20,000.00 LKR', 'ยอดเดิม OPD (ยังไม่ระบุสกุล)=1,200.00', 'รวม (บาท)=2,113.00 ฿', 'เรทค่าเงินที่ประกันคิดให้=9.9354 LKR ต่อ 1 บาท']);
    const table = await page.evaluate(() => {
        const row = document.querySelector('#tableBodyResult tr.parent-row');
        const head = document.querySelector('#tableBodyResult').closest('table').querySelectorAll('thead tr');
        const width = [...head[0].children].reduce((sum, th) => sum + th.colSpan, 0);
        return { cells: row.children.length, width, evidenceAt: [...row.children].findIndex(td => td.classList.contains('history-evidence-cell')) };
    });
    assert.deepEqual(table, { cells: 19, width: 19, evidenceAt: 14 });
}));
