// แจ้งเหตุการณ์ระหว่างเคส: พนักงาน (ga-docs.html) แจ้ง → เห็นคำตอบ · GA (treatment-intake.js) ตอบกลับโดยข้อความที่พิมพ์ไม่หายตอนรีเฟรช
// ตั้ง SHOT_DIR เพื่อบันทึกภาพหน้าจอไว้ตรวจด้วยตา
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { chromium, edgePath, startStaticServer, mockApi, newSession, layoutProblems } = require('./helpers');
const ROOT = path.resolve(__dirname, '../..');
const SHOT = process.env.SHOT_DIR || '';
const shot = async (page, name) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, `${name}.png`), fullPage: true }); };
// หัวเว็บเป็น sticky: ตรวจเลย์เอาต์จากบนสุดของหน้า ไม่ให้นับหัวเว็บที่ลอยทับตอนเลื่อนเป็นการซ้อนทับ
const top = page => page.evaluate(() => window.scrollTo(0, 0));

const EVENTS = [
    { key: 'admitted', label: 'ต้องนอนโรงพยาบาล (IPD)', urgent: true, hint: 'แจ้งทันที บอกชื่อโรงพยาบาลและห้อง' },
    { key: 'change_plan', label: 'เลื่อนวัน หรือเปลี่ยนโรงพยาบาล', hint: 'บอกวัน เวลา และโรงพยาบาลใหม่' },
    { key: 'other', label: 'เรื่องอื่น', needMessage: true, hint: 'พิมพ์เรื่องที่ต้องการให้ GA ช่วย' }
];
const record = () => ({ id: 7, type: 'treatment', type_title: 'รักษาพยาบาล', status: 'received', stage_label: 'เปิดเคสแล้ว / รอเข้ารับการรักษา', case_id: '1456', case_label: '1456', submitted_at: '2026-12-24T09:00:00+07:00', files: [], fields: { treat_date: '2026-12-25', treat_time: '09:00', hospital: 'King Hospital', symptom: 'ปวดท้อง' } });

async function employeePage(t, size, { events = EVENTS, fail = false } = {}) {
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    const { server, origin } = await startStaticServer();
    t.after(async () => { await browser.close(); server.close(); });
    const s = await newSession(browser, size);
    const state = { record: record(), fail, sent: [] };
    await mockApi(s.context, origin, { extra: {
        '/api/ga-docs/public/config': { success: true, locked: false, statuses: {}, care_events: events, forms: [{ key: 'treatment', title: 'รักษาพยาบาล', short: 'รักษาพยาบาล', icon: '🚑', color: '#e11d48', description: '', fields: [] }] },
        '/api/ga-docs/public/mine': () => ({ success: true, records: [state.record] }),
        '/api/ga-docs/public/care': { success: true, summary: { size: 'M', opd: { limit: 30000, balance: 28000 }, ipd: { limit: 500000, balance: 500000 }, cases: [] } },
        '/api/ga-docs/public/tasks': { success: true, tasks: [] },
        '/api/ga-docs/public/report': request => {
            if (state.fail) return { success: false, message: 'คุณแจ้งหัวข้อนี้ไปแล้ว รอ GA ตอบกลับ' };
            const body = request.postDataJSON();
            state.sent.push(body);
            state.record = { ...state.record, fields: { ...state.record.fields, __reports: [{ id: 'a1', event: body.event, label: EVENTS.find(e => e.key === body.event).label, message: body.message, at: '2026-12-24T10:00:00+07:00' }] } };
            return { success: true, record: state.record };
        }
    } });
    await s.page.goto(`${origin}/ga-docs.html`);
    await s.page.fill('#gdId', 'E1');
    await s.page.route('**/api/ga-docs/public/login', route => route.fulfill({ headers: { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true' }, contentType: 'application/json', body: JSON.stringify({ success: true, token: 't', employee: { ID: 'E1', fullname: 'สมชาย ทดสอบ', company: 'GA East', insuranceCode: 'IC1' } }) }));
    await s.page.click('#gdLoginForm button');
    await s.page.waitForSelector('#gdMine .gd-item');
    return { ...s, state };
}

for (const [name, size] of [['mobile', { width: 390, height: 800, mobile: true }], ['desktop', { width: 1280, height: 800 }]]) {
    test(`พนักงาน ${name}: เลือกหัวข้อ → เห็นคำแนะนำ → ส่ง → รอตอบ → เห็นคำตอบ`, { skip: !edgePath() }, async t => {
        const s = await employeePage(t, size);
        const wrap = s.page.locator('#gdMine [data-report-wrap="7"]');
        await wrap.locator('[data-report-open]').click();
        await wrap.locator('[data-report-send]').click();
        assert.match(await wrap.locator('[data-report-msg]').textContent(), /เลือกหัวข้อ/);
        await wrap.locator('[data-report-event]').selectOption('change_plan');
        assert.match(await wrap.locator('[data-report-hint]').textContent(), /โรงพยาบาลใหม่/);
        await wrap.locator('[data-report-text]').fill('เลื่อนเป็นวันศุกร์ เวลา 14.00 น. '.repeat(8));
        await top(s.page); await shot(s.page, `emp-${name}-form`);
        assert.deepEqual(await layoutProblems(s.page), []);
        await wrap.locator('[data-report-send]').click();
        await s.page.waitForSelector('#gdMine .gd-report-item');
        await s.page.evaluate(() => window.scrollTo(0, 0));
        assert.equal(s.state.sent.length, 1);
        assert.match(await wrap.textContent(), /ส่งให้ GA แล้ว[\s\S]*รอ GA ตอบกลับ/);
        await top(s.page); await shot(s.page, `emp-${name}-waiting`);
        s.state.record.fields.__reports[0] = { ...s.state.record.fields.__reports[0], reply: 'แจ้งประกันวันใหม่ให้แล้ว', replied_by: 'ใบเฟิร์น' };
        await s.page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await s.page.waitForSelector('#gdMine .gd-report-item.is-answered');
        assert.match(await wrap.textContent(), /ใบเฟิร์น: แจ้งประกันวันใหม่ให้แล้ว/);
        await top(s.page); await shot(s.page, `emp-${name}-answered`);
        assert.deepEqual(await layoutProblems(s.page), []);
        assert.deepEqual(s.problems, []);
    });
}

test('พนักงาน: ส่งไม่สำเร็จ → ข้อความที่พิมพ์ยังอยู่ กดส่งใหม่ได้ · รีเฟรชอัตโนมัติไม่ปิดฟอร์ม', { skip: !edgePath() }, async t => {
    const s = await employeePage(t, { width: 390, height: 800, mobile: true }, { fail: true });
    const wrap = s.page.locator('#gdMine [data-report-wrap="7"]');
    await wrap.locator('[data-report-open]').click();
    await wrap.locator('[data-report-event]').selectOption('other');
    await wrap.locator('[data-report-text]').fill('ขอสอบถาม');
    await wrap.locator('[data-report-send]').click();
    await s.page.waitForSelector('#gdMine [data-report-msg].is-bad');
    assert.equal(await wrap.locator('[data-report-send]').isEnabled(), true);
    s.state.record.admin_note = 'ข้อความใหม่จาก GA';
    await s.page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await s.page.waitForTimeout(400);
    assert.equal(await wrap.locator('[data-report-text]').inputValue(), 'ขอสอบถาม');
    await shot(s.page, 'emp-mobile-error');
});

test('พนักงาน: หลังบ้านรุ่นเก่า (ไม่ส่ง care_events) → ไม่มีปุ่มแจ้ง', { skip: !edgePath() }, async t => {
    const s = await employeePage(t, { width: 1280, height: 800 }, { events: null });
    assert.equal(await s.page.locator('[data-report-open]').count(), 0);
});

for (const width of [1900, 390]) test(`GA ${width}: เห็นเรื่องแจ้ง → พิมพ์คำตอบ รีเฟรชแล้วไม่หาย → ตอบ → เรื่องหายจากรายการ`, { skip: !edgePath() }, async t => {
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    t.after(() => browser.close());
    const s = await newSession(browser, { width, height: 800 });
    await s.page.clock.install();
    await s.page.route('http://intake.test/', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>x</title>' }));
    await s.page.goto('http://intake.test/');
    await s.page.setContent('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body><form id="claimForm"></form></body></html>');
    await s.page.addStyleTag({ path: path.join(ROOT, 'assets/css/responsive.css') });
    const item = { ...record(), fullname: 'สมชาย ทดสอบ', company: 'GA East', insurance_code: 'IC1', fields: { ...record().fields, line_id: 'somchai', __reports: [{ id: 'a1', event: 'admitted', label: 'ต้องนอนโรงพยาบาล (IPD)', urgent: true, message: 'หมอให้นอน รพ. ห้อง 402 <b>x</b>', at: '2026-12-24T10:00:00+07:00' }] } };
    await s.page.evaluate(record => {
        window.APP_CONFIG = { API_BASE_URL: 'http://test.invalid' };
        window.records = [record]; window.saved = [];
        window.authFetch = async (url, options) => {
            if (options?.method === 'PUT') { saved.push({ url, body: JSON.parse(options.body) }); records[0].fields.__reports[0].reply = 'ok'; return new Response(JSON.stringify({ success: true })); }
            return new Response(JSON.stringify({ success: true, records }));
        };
    }, item);
    await s.page.addScriptTag({ path: path.join(ROOT, 'assets/js/pages/treatment-intake.js') });
    await s.page.waitForSelector('#intakeReports [data-report-reply]');   // เรื่องด่วนเปิดแผงให้เอง
    assert.equal(await s.page.locator('#intakeFabBadge').textContent(), '1');
    assert.equal(await s.page.locator('#intakeReports b b').count(), 0, 'ข้อความพนักงานต้องไม่กลายเป็น HTML');
    await s.page.fill('[data-report-reply]', 'แจ้งประกันแล้ว');
    {
        await s.page.evaluate(() => records.push({ id: 99, type: 'treatment', status: 'pending', fullname: 'อีกคน', fields: {}, files: [] }));
        await s.page.clock.runFor(15100); await s.page.waitForTimeout(150);
    }
    assert.equal(await s.page.locator('[data-report-reply]').inputValue(), 'แจ้งประกันแล้ว');
    await s.page.waitForTimeout(500);
    await shot(s.page, `ga-${width}`);
    await s.page.click('[data-report-answer]');
    await s.page.waitForSelector('[data-report-answer]', { state: 'detached' });
    const [sent] = await s.page.evaluate(() => saved);
    assert.match(sent.url, /records\/7\/reports\/a1$/);
    assert.equal(sent.body.reply, 'แจ้งประกันแล้ว');
    assert.deepEqual(s.problems, []);
});

for (const width of [1900, 390]) test(`GA ${width}: เรื่องแจ้งจำนวนมาก → รายการเคสยังเห็นได้ เลื่อนถึงคำตอบสุดท้าย และโฟกัสไม่หลุดตอนมีเรื่องใหม่`, { skip: !edgePath() }, async t => {
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    t.after(() => browser.close());
    const s = await newSession(browser, { width, height: 800 });
    await s.page.clock.install();
    await s.page.route('http://intake.test/', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>x</title>' }));
    await s.page.goto('http://intake.test/');
    await s.page.setContent('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body><form id="claimForm"></form></body></html>');
    await s.page.addStyleTag({ path: path.join(ROOT, 'assets/css/responsive.css') });
    await s.page.evaluate(base => {
        const make = i => ({ ...base, id: i, fullname: 'พนักงาน ' + i, fields: { __reports: [{ id: 'r' + i, label: 'เรื่องอื่น', urgent: true, message: 'รายละเอียด '.repeat(6), at: '2026-12-24T10:00:00+07:00' }] } });
        window.APP_CONFIG = { API_BASE_URL: 'http://test.invalid' };
        window.records = Array.from({ length: 10 }, (_, i) => make(i + 1));
        window.addOne = () => records.push(make(50));
        window.authFetch = async () => new Response(JSON.stringify({ success: true, records }));
    }, record());
    await s.page.addScriptTag({ path: path.join(ROOT, 'assets/js/pages/treatment-intake.js') });
    await s.page.waitForSelector('[data-report-reply="r10"]');
    await s.page.waitForTimeout(500);
    assert.ok(await s.page.evaluate(() => document.getElementById('intakeList').clientHeight) >= 100, 'รายการเคสต้องยังมองเห็น');
    await s.page.locator('[data-report-reply="r10"]').fill('ตอบ');
    await s.page.evaluate(() => { const el = document.querySelector('[data-report-reply="r10"]'); el.focus(); el.setSelectionRange(1, 1); addOne(); });
    await s.page.clock.runFor(15100); await s.page.waitForSelector('[data-report-reply="r50"]');
    assert.deepEqual(await s.page.evaluate(() => [document.activeElement.dataset.reportReply, document.activeElement.selectionStart, document.activeElement.value]), ['r10', 1, 'ตอบ']);
    assert.ok(await s.page.evaluate(() => document.querySelector('.intake-panel-head').getBoundingClientRect().top) >= 0, 'หัวแผง (ปุ่มปิด) ต้องไม่ล้นขอบบนจอ');
    await shot(s.page, `ga-many-${width}`);
});

test('พนักงาน: บิลถูกยกเลิก → เรื่องที่เคยแจ้งและคำตอบยังดูได้ แต่แจ้งเพิ่มไม่ได้', { skip: !edgePath() }, async t => {
    const s = await employeePage(t, { width: 390, height: 800, mobile: true });
    s.state.record = { ...s.state.record, status: 'cancelled', fields: { ...s.state.record.fields, __reports: [{ id: 'a1', label: 'เรื่องอื่น', message: 'x', at: '2026-12-24T10:00:00+07:00', reply: 'รับทราบ', replied_by: 'GA' }] } };
    await s.page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await s.page.waitForSelector('#gdMine .gd-report-item', { state: 'attached' });
    assert.equal(await s.page.locator('#gdMine [data-report-open]').count(), 0);
});


for (const width of [1900, 390]) test(`GA ${width}: รายการเคสยาวมาก + เรื่องแจ้ง 1 เรื่อง → ช่องตอบและปุ่มตอบต้องเห็นครบ`, { skip: !edgePath() }, async t => {
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    t.after(() => browser.close());
    const s = await newSession(browser, { width, height: 800 });
    await s.page.route('http://intake.test/', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>x</title>' }));
    await s.page.goto('http://intake.test/');
    await s.page.setContent('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body><form id="claimForm"></form></body></html>');
    await s.page.addStyleTag({ path: path.join(ROOT, 'assets/css/responsive.css') });
    await s.page.evaluate(base => {
        window.APP_CONFIG = { API_BASE_URL: 'http://test.invalid' };
        const records = Array.from({ length: 40 }, (_, i) => ({ ...base, id: i + 1, case_id: '', status: 'pending', fields: {} }));
        records[0].fields = { __reports: [{ id: 'r1', label: 'เรื่องอื่น', urgent: true, message: 'ทดสอบ', at: '2026-12-24T10:00:00+07:00' }] };
        window.authFetch = async () => new Response(JSON.stringify({ success: true, records }));
    }, record());
    await s.page.addScriptTag({ path: path.join(ROOT, 'assets/js/pages/treatment-intake.js') });
    await s.page.waitForSelector('[data-report-reply="r1"]');
    await s.page.waitForTimeout(500);
    const hidden = await s.page.evaluate(() => {
        const box = document.getElementById('intakeReports').getBoundingClientRect();
        return ['[data-report-reply]', '[data-report-answer]'].filter(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return r.top < box.top || r.bottom > box.bottom + 1; });
    });
    assert.deepEqual(hidden, []);
});
