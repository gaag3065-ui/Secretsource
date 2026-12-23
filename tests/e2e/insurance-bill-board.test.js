// กระดาน "พนักงานส่งบิลแล้ว — รอปิดเคส": กดปุ่มบนกระดานแล้วเลื่อนไปที่รายการเคส · ตัวเลือกสถานะต้องไม่หายตอนระบบอัปเดตเอง
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { chromium, edgePath, newSession, layoutProblems } = require('./helpers');
const ROOT = path.resolve(__dirname, '../..');
const WAIT_DOCS = 'ผู้ป่วยสำรองจ่าย รอนำส่งเอกสารเคลม';
const bill = { id: 401, type: 'medical', status: 'pending', case_id: '1536', fullname: 'พนักงาน ทดสอบ', company: 'CALL 365', insurance_code: 'IC0262028', files: [],
    fields: { treat_type: 'OPD (ผู้ป่วยนอก)', amount: '1500', pay: 'เงินสด' }, close_readiness: { ready: true, missing: [] } };

async function open(t, width, { history = true } = {}) {
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    t.after(() => browser.close());
    const s = await newSession(browser, { width, height: 800 });
    await s.page.clock.install();
    await s.page.route('http://bill.test/', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>x</title>' }));
    await s.page.goto('http://bill.test/');   // ต้องมี origin จริง (localStorage)
    await s.page.setContent(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body>
        <form id="claimForm"></form><select id="ocStatusSelect"><option>${WAIT_DOCS}</option></select>
        <input id="caseSearchInput"><input id="hiddenInsuranceId" type="hidden">
        <div id="table-box-placeholder"><div class="insurance-panel-shell"><h2>ประวัติการรักษา</h2>
        <div style="height:1400px"></div><table><tbody id="tableBodyResult"></tbody></table><table><tbody id="hcBody"></tbody></table><div style="height:900px"></div></div></div></body></html>`);
    for (const css of ['responsive.css', 'history-compact.css']) await s.page.addStyleTag({ path: path.join(ROOT, 'assets/css', css) });
    await s.page.evaluate(([bill, history]) => {
        window.APP_CONFIG = { API_BASE_URL: 'http://test.invalid' };
        window.records = [bill]; window.saved = []; window.toasts = [];
        window.showInsuranceToast = message => toasts.push(message);
        window.authFetch = async (url, options) => {
            if (options?.method === 'PUT') { saved.push(JSON.parse(options.body)); records = []; return new Response(JSON.stringify({ success: true, copied: 0 })); }
            return new Response(JSON.stringify({ success: true, records }));
        };
        const draw = () => { document.getElementById('hcBody').innerHTML = '<tr class="hc-row" data-case="1536"><td>#1536</td></tr><tr class="hc-flags-row" hidden><td></td></tr>'; };
        window.performCaseSearch = () => {
            document.getElementById('hiddenInsuranceId').value = 'IC0262028';
            document.getElementById('tableBodyResult').innerHTML = '<tr><td>ผลค้นหา</td></tr>';
            if (history) draw();
            document.dispatchEvent(new CustomEvent('hc:rendered'));
        };
    }, [bill, history]);
    await s.page.addScriptTag({ path: path.join(ROOT, 'assets/js/pages/treatment-intake.js') });
    await s.page.waitForSelector('#billBoard [data-bill-close]');
    return s;
}
const poll = async s => { await s.page.clock.runFor(15100); await s.page.waitForTimeout(100); };
const inView = (s, selector) => s.page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return r.top >= 0 && r.top < window.innerHeight; }, selector);

for (const width of [1900, 390]) test(`กระดานบิล ${width}: กด "สามารถปิดเคสได้" → เลื่อนลงไปที่รายการเคส กล่องยุบชั่วคราว และเรียกกลับได้`, { skip: !edgePath() }, async t => {
    const s = await open(t, width);
    await s.page.click('#billBoard [data-bill-close]');
    await s.page.clock.runFor(1500);
    await s.page.waitForSelector('#billBoard [data-board-restore]');
    assert.equal(await s.page.locator('#intakeCloseDialog').count(), 0, 'ปุ่มบนกระดานพาไปที่รายการ ยังไม่เปิดหน้าต่างปิดเคส');
    assert.equal(await s.page.locator('#billBoard .bill-item').count(), 0);
    await s.page.waitForTimeout(900);
    assert.equal(await inView(s, '.bill-flag[data-bill="401"]'), true, 'ต้องเลื่อนมาเห็นรายการของเคส');
    await poll(s);
    assert.equal(await s.page.locator('#billBoard .bill-item').count(), 0, 'อัปเดตอัตโนมัติแล้วกล่องยังยุบอยู่');
    assert.deepEqual(await layoutProblems(s.page), []);
    await s.page.click('.bill-flag [data-bill-close]');
    assert.equal(await s.page.locator('#intakeCloseDialog').count(), 1, 'ปุ่มเดียวกันในรายการด้านล่างเปิดหน้าต่างปิดเคส');
    await s.page.click('#intakeCloseDialog [data-close-cancel]');
    await s.page.click('#billBoard [data-board-restore]');
    assert.equal(await s.page.locator('#billBoard .bill-item').count(), 1);
    assert.deepEqual(s.problems, []);
});

test('กระดานบิล: ไม่พบเคสในประวัติ → กล่องต้องไม่ยุบ และแจ้งเตือน', { skip: !edgePath() }, async t => {
    const s = await open(t, 1900, { history: false });
    await s.page.click('#billBoard [data-bill-close]');
    for (let i = 0; i < 12; i++) { await s.page.clock.runFor(1000); await s.page.waitForTimeout(20); }
    assert.equal(await s.page.locator('#billBoard .bill-item').count(), 1);
    assert.match((await s.page.evaluate(() => toasts)).join(' '), /ไม่พบเคส #1536/);
});

test('ตัวเลือกสถานะ: ค้างไว้นานๆ ไม่หาย ไม่รีเซ็ตค่า และบันทึกได้ค่าที่เลือก', { skip: !edgePath() }, async t => {
    const s = await open(t, 1900);
    await s.page.evaluate(() => performCaseSearch());
    await s.page.click('.bill-flag [data-bill-status]');
    await s.page.selectOption('[data-bill-select]', WAIT_DOCS);
    await s.page.evaluate(() => { window.openPop = document.querySelector('.bill-status-pop'); });
    await poll(s); await poll(s);
    assert.equal(await s.page.locator('.bill-status-pop').count(), 1);
    assert.equal(await s.page.evaluate(() => openPop.isConnected), true, 'ต้องเป็นกล่องเดิม (รายการเลือกที่กางอยู่จะไม่หุบ)');
    assert.equal(await s.page.locator('[data-bill-select]').inputValue(), WAIT_DOCS);
    assert.equal(await s.page.locator('.bill-flag').count(), 1, 'ป้ายบิลไม่ซ้ำ');
    // ประวัติถูกวาดใหม่ทั้งตาราง → เปิดตัวเลือกคืนให้พร้อมค่าเดิม
    await s.page.evaluate(() => performCaseSearch());
    assert.equal(await s.page.locator('[data-bill-select]').inputValue(), WAIT_DOCS);
    // ข้อมูลบิลเปลี่ยน → ป้ายอัปเดตยอดใหม่ แต่ตัวเลือกยังอยู่
    await s.page.evaluate(() => { records = [{ ...records[0], fields: { ...records[0].fields, amount: '1800' } }]; });
    await poll(s);
    assert.match(await s.page.locator('.bill-flag').innerText(), /1,800/);
    assert.equal(await s.page.locator('[data-bill-select]').inputValue(), WAIT_DOCS);
    await s.page.click('[data-bill-go]');
    await s.page.waitForFunction(() => saved.length === 1);
    assert.equal(await s.page.evaluate(() => saved[0].status_text), WAIT_DOCS);
    await s.page.waitForFunction(() => !document.querySelector('.bill-status-pop'));
    assert.deepEqual(s.problems, []);
});

test('ตัวเลือกสถานะ: กดยกเลิกแล้วต้องไม่เด้งกลับมาเองตอนอัปเดต', { skip: !edgePath() }, async t => {
    const s = await open(t, 1900);
    await s.page.evaluate(() => performCaseSearch());
    await s.page.click('.bill-flag [data-bill-status]');
    await s.page.click('[data-bill-cancel]');
    await poll(s);
    await s.page.evaluate(() => performCaseSearch());
    assert.equal(await s.page.locator('.bill-status-pop').count(), 0);
});

test('หน้าต่างปิดเคส: กดยืนยันแล้วต้องบันทึกจริง พร้อมยอดอนุมัติ (ครั้งเดียว)', { skip: !edgePath() }, async t => {
    const s = await open(t, 1900);
    await s.page.evaluate(() => performCaseSearch());
    await s.page.click('.bill-flag [data-bill-close]');
    await s.page.click('#intakeCloseDialog [data-close-go]');
    await s.page.waitForFunction(() => saved.length === 1, null, { timeout: 3000 });
    assert.equal(await s.page.evaluate(() => saved[0].status_text), 'ปิดเคส เอกสารและบัญชีครบถ้วน');
    assert.equal(await s.page.evaluate(() => Number(saved[0].approved_amount)), 1500);
    assert.deepEqual(s.problems, []);
});

test('สองบิลในเคสเดียว: เปิดตัวเลือกได้ทีละอัน อันที่ใช้อยู่ไม่ถูกสร้างใหม่ และลำดับป้ายไม่สลับ', { skip: !edgePath() }, async t => {
    const s = await open(t, 1900);
    await s.page.evaluate(() => { records = [records[0], { ...records[0], id: 402 }]; });
    await poll(s);
    await s.page.evaluate(() => performCaseSearch());
    await s.page.click('.bill-flag[data-bill="401"] [data-bill-status]');
    await s.page.click('.bill-flag[data-bill="402"] [data-bill-status]');
    assert.equal(await s.page.locator('.bill-status-pop').count(), 1);
    await s.page.evaluate(() => { window.openPop = document.querySelector('.bill-status-pop'); });
    await poll(s);
    assert.equal(await s.page.evaluate(() => openPop.isConnected), true);
    assert.deepEqual(await s.page.locator('.bill-flag').evaluateAll(nodes => nodes.map(n => n.dataset.bill)), ['401', '402']);
});

test('กระดานบิล: เคสอยู่หลังปุ่ม "แสดงเพิ่ม" → กดขยายให้เองแล้วพาไปที่เคส', { skip: !edgePath() }, async t => {
    const s = await open(t, 1900, { history: false });
    await s.page.evaluate(() => {
        document.getElementById('hcBody').closest('table').insertAdjacentHTML('afterend', '<button type="button" data-hc-more>แสดงเพิ่ม</button>');
        document.querySelector('[data-hc-more]').onclick = () => {
            document.getElementById('hcBody').innerHTML = '<tr class="hc-row" data-case="1536"><td>#1536</td></tr><tr class="hc-flags-row" hidden><td></td></tr>';
            document.dispatchEvent(new CustomEvent('hc:rendered'));
        };
    });
    await s.page.click('#billBoard [data-bill-close]');
    for (let i = 0; i < 4; i++) { await s.page.clock.runFor(500); await s.page.waitForTimeout(30); }
    await s.page.waitForSelector('#billBoard [data-board-restore]', { timeout: 3000 });
    assert.equal(await s.page.locator('.bill-flag[data-bill="401"]').count(), 1);
});

for (const width of [1440, 390]) test(`หน้าต่างปิดเคส ${width}: ช่องเหตุผลซ่อนเมื่อยอดเท่าที่ขอ · ปุ่มยกเลิกสีต่างจากปุ่มยืนยัน · ตัวเลือกสถานะเลื่อนมาเห็นปุ่มบันทึก`, { skip: !edgePath() }, async t => {
    const s = await open(t, width);
    await s.page.evaluate(() => { performCaseSearch(); document.querySelector('.bill-flag').scrollIntoView({ block: 'end' }); });
    await s.page.click('.bill-flag [data-bill-status]');
    assert.equal(await inView(s, '[data-bill-go]'), true, 'ต้องเห็นปุ่มบันทึกโดยไม่ต้องเลื่อนเอง');
    await s.page.click('.bill-flag [data-bill-close]');
    const reason = s.page.locator('#intakeCloseDialog [data-reason-wrap]');
    assert.equal(await reason.isVisible(), false);
    await s.page.fill('#intakeCloseDialog [data-approved]', '1000');
    assert.equal(await reason.isVisible(), true);
    const color = sel => s.page.locator(sel).evaluate(n => getComputedStyle(n).backgroundColor);
    assert.notEqual(await color('#intakeCloseDialog [data-close-cancel]'), await color('#intakeCloseDialog [data-close-go]'));
    assert.deepEqual(s.problems, []);
});
