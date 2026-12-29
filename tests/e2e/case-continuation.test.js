// เคสรักษาต่อเนื่อง: พนักงานกดปุ่มจากเคสเดิม / เลือกตอนส่ง · GA เลือก "เคสใหม่" หรือ "ลงเคสเดิม" ตอนบันทึก
// ข้อมูลจำลองเท่านั้น · ตั้ง SHOT_DIR เพื่อบันทึกภาพหน้าจอ
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { chromium, edgePath, startStaticServer, mockApi, newSession, layoutProblems } = require('./helpers');
const ROOT = path.resolve(__dirname, '../..');
const SHOT = process.env.SHOT_DIR || '';
const shot = async (page, name) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, `${name}.png`) }); };
const CASES = [
    { caseId: '1547', date: '24/12/2026 12:30', hospital: 'King Hospital', symptoms: 'กลืนน้ำลายแล้วเจ็บคอตัวร้อน', status: 'รักษาเสร็จ รอประกันยืนยันยอดชำระ', docs: [], timeline: [], total: 0 },
    { caseId: '235', date: '1/3/2026', hospital: '-', symptoms: '-', status: 'ปิดเคส เอกสารและบัญชีครบถ้วน', docs: [], timeline: [], total: 1700 },
    { caseId: '99', date: '1/1/2026', hospital: '-', symptoms: '-', status: 'ยกเลิกเคส (ทดสอบ)', docs: [], timeline: [], total: 0 }
];
const FIELDS = [
    { name: 'treat_date', label: 'วันที่เข้ารักษา', type: 'date', required: true }, { name: 'hospital', label: 'โรงพยาบาล', type: 'text', required: true },
    { name: 'symptom', label: 'อาการป่วย', type: 'textarea', required: true }
];

async function employeePage(t, size, { continuation = true } = {}) {
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    const { server, origin } = await startStaticServer();
    t.after(async () => { await browser.close(); server.close(); });
    const s = await newSession(browser, size);
    const sent = [];
    await mockApi(s.context, origin, { extra: {
        '/api/ga-docs/public/config': { success: true, continuation, locked: false, statuses: {}, care_events: [], forms: [{ key: 'treatment', title: 'รักษาพยาบาล', short: 'รักษาพยาบาล', icon: '🚑', color: '#e11d48', description: '', fields: FIELDS }] },
        '/api/ga-docs/public/mine': () => ({ success: true, records: [] }),
        '/api/ga-docs/public/care': { success: true, summary: { size: 'S', opd: { limit: 5000, balance: 0 }, ipd: { limit: 10000, balance: 10000 }, cases: CASES } },
        '/api/ga-docs/public/tasks': { success: true, tasks: [] },
        '/api/ga-docs/public/submit': request => { sent.push(request.postDataJSON()); return { success: true, id: 50 }; },
        '/api/ga-docs/public/finalize': { success: true, record: {} }
    } });
    await s.page.goto(`${origin}/ga-docs.html`);
    await s.page.fill('#gdId', 'E1');
    await s.page.route('**/api/ga-docs/public/login', route => route.fulfill({ headers: { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true' }, contentType: 'application/json', body: JSON.stringify({ success: true, token: 't', employee: { ID: 'E1', fullname: 'สมชาย ทดสอบ', company: 'GA East', insuranceCode: 'IC1' } }) }));
    await s.page.click('#gdLoginForm button');
    await s.page.waitForSelector('[data-insurance-case="1547"]');
    const fill = async () => { await s.page.fill('#gd_treat_date', '2026-12-29'); if (!await s.page.inputValue('#gd_symptom')) { await s.page.fill('#gd_hospital', 'King'); await s.page.fill('#gd_symptom', 'เจ็บคอ'); } await s.page.click('.gd-submit'); };
    return { ...s, sent, fill };
}

for (const size of [{ width: 1400, height: 900 }, { width: 390, height: 780, mobile: true }]) {
    test(`พนักงาน ${size.width}: ปุ่มเคสต่อเนื่องที่เคส → ส่งด้วยเลขเคสเดิม ไม่ถามซ้ำ`, { skip: !edgePath() }, async t => {
        const s = await employeePage(t, size);
        await s.page.click('[data-insurance-case="1547"] summary');
        assert.equal(await s.page.locator('[data-insurance-case="99"] [data-continue-case]').count(), 0, 'เคสยกเลิกไม่มีปุ่ม');
        await shot(s.page, `continue-button-${size.width}`);
        assert.deepEqual(await layoutProblems(s.page), []);
        await s.page.click('[data-continue-case="1547"]');
        assert.match(await s.page.textContent('#gdContinueBanner'), /เคส #1547/);
        assert.equal(await s.page.inputValue('#gd_symptom'), CASES[0].symptoms);
        await s.fill();
        await s.page.waitForSelector('#gdDone:not([hidden])');
        assert.equal(s.sent[0].continue_case, '1547');
        assert.match(await s.page.textContent('#gdDoneText'), /เคสต่อเนื่องของ #1547/);
        assert.deepEqual(s.problems, []);
    });

    test(`พนักงาน ${size.width}: เปิดเรื่องปกติ → ถามเคสใหม่/อาการเดิม · ปิดหน้าต่าง = ไม่ส่ง`, { skip: !edgePath() }, async t => {
        const s = await employeePage(t, size);
        await s.page.click('[data-open="treatment"]');
        await s.fill();
        await s.page.waitForSelector('#caseChoice[open]');
        assert.equal(await s.page.locator('#caseChoice [data-choice-ok]').isDisabled(), true, 'ต้องเลือกก่อน');
        await s.page.keyboard.press('Escape');
        await s.page.waitForSelector('#caseChoice', { state: 'detached' });
        assert.equal(s.sent.length, 0);
        await s.page.click('.gd-submit');
        await s.page.check('#caseChoice [value=continue]');
        assert.equal(await s.page.locator('#caseChoice [data-choice-ok]').isDisabled(), true, 'ต้องเลือกเคส');
        assert.equal(await s.page.locator('#caseChoice [name=caseId]').count(), 2);
        await s.page.check('#caseChoice [name=caseId][value="235"]');
        await shot(s.page, `continue-popup-${size.width}`);
        assert.deepEqual(await layoutProblems(s.page, { overflow: false }).then(list => list.filter(x => /caseChoice|choice/.test(x))), []);
        await s.page.click('#caseChoice [data-choice-ok]');
        await s.page.waitForSelector('#gdDone:not([hidden])');
        assert.equal(s.sent[0].continue_case, '235');
        assert.deepEqual(s.problems, []);
    });
}

test('พนักงาน: เลือกเคสใหม่ส่ง case_choice=new · เปลี่ยนใจจากปุ่มต่อเนื่องได้ · หลังบ้านรุ่นเก่าไม่มีปุ่ม', { skip: !edgePath() }, async t => {
    const s = await employeePage(t, { width: 1400, height: 900 });
    await s.page.click('[data-insurance-case="1547"] summary');
    await s.page.click('[data-continue-case="1547"]');
    await s.page.click('[data-continue-off]');
    await s.fill();
    await s.page.check('#caseChoice [value=new]');
    await s.page.click('#caseChoice [data-choice-ok]');
    await s.page.waitForSelector('#gdDone:not([hidden])');
    assert.equal(s.sent[0].case_choice, 'new');
    assert.equal(s.sent[0].continue_case, undefined);
    const old = await employeePage(t, { width: 1400, height: 900 }, { continuation: false });
    assert.equal(await old.page.locator('[data-continue-case]').count(), 0);
});

async function gaPage(t, { intake = null, cases = CASES.slice(0, 2), status = 200 } = {}) {
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    t.after(() => browser.close());
    const s = await newSession(browser, { width: 1200, height: 800 });
    await s.page.route('http://ga.test/', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>x</title>' }));
    await s.page.goto('http://ga.test/');
    const hidden = { hiddenEmpName: 'นภัสวันต์', hiddenInsuranceId: 'IC1', hiddenCompany: 'C', hiddenSize: 'S', hiddenWorkLocation: 'SL' };
    await s.page.setContent(`<!doctype html><meta charset="utf-8"><form id="claimForm">${Object.entries(hidden).map(([id, v]) => `<input type="hidden" id="${id}" value="${v}">`).join('')}
        <input id="manualDate" value="29/12/2026"><input id="manualTime" value="09:00"><input id="caseId" value="1562"><select id="hospitalSelect"><option>King</option></select><input id="distanceInput">
        <textarea id="symptomsInput">เจ็บคอ</textarea><textarea id="notesInput"></textarea><input id="contactInput"><input type="file" id="imageUpload"><button id="submitBtn" type="submit">บันทึก</button></form>`);
    await s.page.addStyleTag({ path: path.join(ROOT, 'assets/css/case-choice.css') });
    await s.page.evaluate(([cases, status, intake]) => {
        window.APP_CONFIG = { API_BASE_URL: 'http://api.invalid' };
        window.hasPermission = () => true;
        window.saved = []; window.reserved = 0; window.linked = []; window.toasts = [];
        window.__treatmentIntake = intake;
        window.TreatmentIntake = { linkCase: (...args) => linked.push(args) };
        window.showInsuranceToast = m => toasts.push(m);
        window.authFetch = async (url, options) => {
            if (url.includes('/api/case-choices')) return new Response(JSON.stringify(status === 200 ? { success: true, cases } : { success: false }), { status });
            if (url.includes('/api/reserve-case-id')) { reserved++; return new Response(JSON.stringify({ success: true, caseId: 1562 })); }
            if (url.includes('/api/save-treatment')) { const body = JSON.parse(options.body); saved.push(body); return new Response(JSON.stringify({ success: true, finalCaseId: body.CaseIdNew, updatedRowIndex: 5 })); }
            return new Response(JSON.stringify({ success: true, nextId: 1563 }));
        };
    }, [cases, status, intake]);
    for (const script of ['assets/js/core/case-choice.js', 'assets/js/pages/case-continuation.js', 'assets/js/pages/recordtreatment.js']) await s.page.addScriptTag({ path: path.join(ROOT, script) });
    if (!intake) await s.page.setInputFiles('#imageUpload', []);
    await s.page.evaluate(() => { window.__treatmentIntake = window.__treatmentIntake || { id: 0, links: ['https://drive/x'], insuranceCode: 'IC1' }; });
    return s;
}
const savedOne = s => s.page.waitForFunction(() => saved.length === 1);
const intakeOf = extra => ({ id: 7, links: ['https://drive/x'], insuranceCode: 'IC1', ...extra });

test('GA: พนักงานแจ้งต่อเนื่อง → เลือกเคสไว้ให้ → บันทึกใต้เลขเคสเดิม ไม่จองเลขใหม่', { skip: !edgePath() }, async t => {
    const s = await gaPage(t, { intake: intakeOf({ continueCase: '1547' }) });
    await s.page.click('#submitBtn');
    await s.page.waitForSelector('#caseChoice[open]');
    assert.equal(await s.page.isChecked('#caseChoice [name=caseId][value="1547"]'), true);
    await shot(s.page, 'ga-popup');
    await s.page.click('#caseChoice [data-choice-ok]');
    await savedOne(s);
    const body = await s.page.evaluate(() => saved[0]);
    assert.deepEqual([body.CaseIdNew, body.continueCase, body.isTimelineUpdate], ['1547', true, true]);
    assert.match(body.notes, /^เคสต่อเนื่อง/);
    assert.equal(await s.page.evaluate(() => reserved), 0);
    await s.page.waitForFunction(() => linked.length === 1);
    assert.equal(await s.page.evaluate(() => linked[0][2]), true);
    assert.deepEqual(s.problems, []);
});

test('GA: เลือกเคสใหม่ได้เลขใหม่ · กดยกเลิกไม่บันทึกและฟอร์มยังอยู่', { skip: !edgePath() }, async t => {
    const s = await gaPage(t, { intake: intakeOf({}) });
    await s.page.click('#submitBtn');
    assert.equal(await s.page.locator('#caseChoice [name=caseMode]:checked').count(), 0, 'ไม่เลือกแทน GA');
    await s.page.click('#caseChoice [data-choice-cancel]');
    assert.equal(await s.page.inputValue('#symptomsInput'), 'เจ็บคอ');
    assert.equal(await s.page.locator('#submitBtn').isDisabled(), false);
    await s.page.click('#submitBtn');
    await s.page.check('#caseChoice [value=new]');
    await s.page.click('#caseChoice [data-choice-ok]');
    await savedOne(s);
    const body = await s.page.evaluate(() => saved[0]);
    assert.deepEqual([body.CaseIdNew, body.continueCase, await s.page.evaluate(() => reserved)], ['1562', undefined, 1]);
    assert.deepEqual(s.problems, []);
});

for (const [name, options] of [['ไม่เคยมีเคส', { cases: [] }], ['หลังบ้านรุ่นเก่า (404)', { status: 404 }]]) {
    test(`GA: ${name} → บันทึกเป็นเคสใหม่ทันที ไม่มีหน้าต่าง`, { skip: !edgePath() }, async t => {
        const s = await gaPage(t, { intake: intakeOf({}), ...options });
        await s.page.click('#submitBtn');
        await savedOne(s);
        assert.equal(await s.page.locator('#caseChoice').count(), 0);
        assert.equal(await s.page.evaluate(() => saved[0].CaseIdNew), '1562');
    });
}
