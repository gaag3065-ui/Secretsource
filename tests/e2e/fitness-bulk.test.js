const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, edgePath, startStaticServer, newSession, mockApi, API_ORIGIN, layoutProblems } = require('./helpers');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const REASON = 'ยังไม่ได้ตรวจอีก 2 รูป';

async function setup(t, width, options = {}) {
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    const { server, origin } = await startStaticServer(), s = await newSession(browser, { width, height: 950 });
    t.after(async () => { await browser.close(); server.close(); });
    const form = { id: 7, month: '2026-12', employee_id: 'T1', fullname: 'ทดสอบรูป', company: 'CALL 365', form_type: 'ค่าฟิตเนสรายเดือน', review_status: 'approved', companion_reason: REASON,
        required: { slots: 31, days: 15, maxDays: 3, details: false, billSlot: 99 }, has_signature: false, images: 3, dates: 1, complete: true, bill_amount: '1500' };
    let slots = options.empty ? [] : [{ slot: 1, stamp: 11, review_flag: 'bad' }, { slot: 2, stamp: 12, review_flag: '' }, { slot: 99, stamp: 13, review_flag: '' }];
    const writes = [], prompts = []; let release;
    await mockApi(s.context, origin, { as: 'ADMIN', extra: { '/api/session': {} } });
    const headers = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,PUT,DELETE,OPTIONS' };
    await s.context.route(`${API_ORIGIN}/**`, async route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        const json = (data, status = 200) => route.fulfill({ status, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(data) });
        if (url.pathname === '/api/session') return json({ success: true, csrfToken: 'test', user: { role: 'ADMIN' }, permissions: { ManageFitness: true, ReviewFitness: options.allowed !== false } });
        if (url.pathname.endsWith('/admin/forms')) return json({ success: true, forms: [form], months: ['2026-12'], month: '2026-12', archives: {} });
        if (url.pathname.endsWith('/admin/forms/7')) return json({ success: true, form, slots, days: [{ day: 1, date: '01/12/2026' }] });
        if (url.pathname.includes('/admin/image/')) return route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'image/png' }, body: PNG });
        if (url.pathname.endsWith('/images-delete-preview')) return json({ success: true, fingerprint: 'fp', photos: 3, references: 5, forms: 2 });
        if (req.method() === 'PUT' && url.pathname.endsWith('/pass-all')) {
            writes.push(req.postDataJSON());
            if (options.slow) await new Promise(resolve => { release = resolve; });
            if (options.fail) return json({ success: false, message: 'บันทึกชีตไม่ได้' }, 503);
            slots = slots.map(x => (x.review_flag ? x : { ...x, review_flag: 'ok' }));
            return json({ success: true, passed: [2, 99], companion: { created: false, reason: 'มีวันที่รูปผ่านครบ 2 รูปเพียง 0 วัน (ต้องมี 15 วัน)' } });
        }
        if (req.method() === 'DELETE') {
            writes.push(req.postDataJSON());
            if (options.fail) return json({ success: false, message: 'ลบรูปไม่สำเร็จ ระบบคืนข้อมูลและไฟล์เดิมแล้ว' }, 503);
            const removedSlots = slots.map(x => ({ formId: 7, slot: x.slot })); slots = []; Object.assign(form, { review_status: 'pending', images: 0 });
            return json({ success: true, removedPhotos: 3, affectedForms: [7, 8], removedSlots, driveMissing: 0 });
        }
        return json({ success: true });
    });
    s.page.on('dialog', d => { prompts.push(d.message()); return options.cancel ? d.dismiss() : d.accept(); });
    await s.page.goto(origin + '/fitness-admin.html');
    await s.page.locator('[data-open="7"]').waitFor();
    return { ...s, writes, prompts, release: () => release?.(), open: () => s.page.locator('[data-open="7"]').click() };
}
async function layout(page) {
    await page.locator('.fa-page').evaluate(e => { e.style.visibility = 'hidden'; });
    try { return await layoutProblems(page); } finally { await page.locator('.fa-page').evaluate(e => { e.style.visibility = ''; }); }
}
const toastHas = (p, text) => p.waitForFunction(x => document.querySelector('#faToast').textContent.includes(x), text);

for (const width of [1440, 820, 390, 320]) test(`fitness bulk ${width}: reason under chip, pass all keeps rejected and drafts, delete all with confirmation`, { skip: !edgePath() }, async t => {
    const s = await setup(t, width), p = s.page;
    assert.equal(await p.locator('#faRows .fa-companion-why').innerText(), REASON);
    await s.open();
    await p.locator('[data-pass-all]').waitFor();
    assert.match(await p.locator('.fa-bulk small').innerText(), /ยังไม่ตรวจ 2 · ไม่ผ่าน 1/);
    assert.match(await p.locator('#faDialog p.fa-companion-why').innerText(), /ยังไม่ได้ตรวจอีก 2 รูป/);
    assert.deepEqual(await layout(p), []);
    await p.locator('#faReviewNote').fill('กำลังพิมพ์'); await p.locator('#faBillAmount').fill('1200');
    await p.locator('[data-pass-all]').click();
    await toastHas(p, 'ติ๊กผ่านแล้ว 2 รูป');
    assert.deepEqual(s.writes[0], { photos: [{ slot: 2, stamp: 12 }, { slot: 99, stamp: 13 }] });
    assert.match(s.prompts[0], /ไม่ผ่าน" ไว้ 1 รูป/);
    assert.equal(await p.locator('[data-pass-all]').isDisabled(), true);
    assert.equal(await p.locator('[data-flag="bad"][data-slot="1"].on-bad').count(), 1);
    assert.equal(await p.locator('#faReviewNote').inputValue(), 'กำลังพิมพ์');
    assert.equal(await p.locator('#faBillAmount').inputValue(), '1200');
    assert.match(await p.locator('#faDialog p.fa-companion-why').innerText(), /0 วัน/);
    await p.locator('[data-delete-all]').click();
    await toastHas(p, 'ลบรูปแล้ว 3 รูป');
    assert.equal(s.writes[1].seen, '1:11,2:12,99:13'); assert.equal(s.writes[1].fingerprint, 'fp');
    assert.match(s.prompts[1], /ลบรูปทั้งหมด 3 รูป/); assert.match(s.prompts[1], /อีก 1 แบบฟอร์ม/); assert.match(s.prompts[1], /ถังขยะ Google Drive/);
    assert.equal(await p.locator('[data-delete-all]').isDisabled(), true);
    assert.equal(await p.locator('#faDialog img[data-zoom]').count(), 0);
    assert.equal(await p.locator('#faReviewNote').inputValue(), 'กำลังพิมพ์');
    assert.deepEqual(await layout(p), []); assert.deepEqual(s.problems, []);
});
test('fitness bulk: cancel writes nothing; server error keeps photos and restores buttons', { skip: !edgePath() }, async t => {
    const a = await setup(t, 1440, { cancel: true }); await a.open();
    await a.page.locator('[data-pass-all]').click(); await a.page.locator('[data-delete-all]').click();
    await a.page.waitForFunction(() => !document.querySelector('[data-delete-all]').disabled);
    assert.equal(a.writes.length, 0);
    const b = await setup(t, 1440, { fail: true }); await b.open();
    await b.page.locator('[data-pass-all]').click(); await toastHas(b.page, 'บันทึกชีตไม่ได้');
    await b.page.locator('[data-delete-all]').click(); await toastHas(b.page, 'คืนข้อมูล');
    assert.equal(await b.page.locator('[data-delete-photo]').count(), 3);
    for (const selector of ['[data-pass-all]', '[data-delete-all]', '#faReviewNote']) assert.equal(await b.page.locator(selector).isDisabled(), false);
});
test('fitness bulk: busy state blocks repeat/close; empty form disables; no permission hides', { skip: !edgePath() }, async t => {
    const s = await setup(t, 1440, { slow: true }), p = s.page; await s.open();
    await p.locator('[data-pass-all]').click();
    await p.waitForFunction(() => document.querySelector('[data-pass-all]').textContent.includes('กำลังบันทึก'));
    assert.equal(await p.locator('[data-delete-all]').isDisabled(), true);
    await p.locator('[data-delete-all]').evaluate(e => e.click()); await p.keyboard.press('Escape');
    await p.mouse.click(3, 3); // พื้นหลังนอกหน้าต่าง
    assert.equal(s.writes.length, 1); assert.ok(await p.locator('#faDialog').isVisible());
    s.release(); await toastHas(p, 'ติ๊กผ่านแล้ว');
    const empty = await setup(t, 390, { empty: true }); await empty.open();
    for (const selector of ['[data-pass-all]', '[data-delete-all]']) assert.equal(await empty.page.locator(selector).isDisabled(), true);
    const denied = await setup(t, 390, { allowed: false }); await denied.open();
    await denied.page.locator('#faReviewNote').waitFor();
    assert.equal(await denied.page.locator('[data-pass-all], [data-delete-all]').count(), 0);
});
