const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, edgePath, startStaticServer, newSession, mockApi, API_ORIGIN, layoutProblems } = require('./helpers');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
async function setup(t, width, options = {}) {
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    const { server, origin } = await startStaticServer(), s = await newSession(browser, { width, height: 950 });
    t.after(async () => { await browser.close(); server.close(); });
    const form = { id: 7, month: '2026-12', employee_id: 'T1', fullname: 'ทดสอบรูป', company: 'CALL 365', form_type: 'ค่าฟิตเนสรายเดือน', review_status: 'approved',
        required: { slots: 30, days: 15, maxDays: 3, details: false, billSlot: 31 }, has_signature: false, images: 2, dates: 1, complete: true };
    let slots = [{ slot: 1, stamp: 123, review_flag: 'ok' }, { slot: 2, stamp: 124, review_flag: '' }, { slot: 31, stamp: 125, review_flag: '' }];
    const writes = [], prompts = []; let releases;
    await mockApi(s.context, origin, { as: 'ADMIN', extra: {
        '/api/session': {} // The explicit route below supplies the permission under test.
    } });
    const headers = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,DELETE,OPTIONS' };
    await s.context.route(`${API_ORIGIN}/**`, async route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        const json = (data, status = 200) => route.fulfill({ status, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(data) });
        if (url.pathname === '/api/session') return json({ success: true, csrfToken: 'test', user: { role: 'ADMIN' }, permissions: { ManageFitness: true, ReviewFitness: options.allowed !== false } });
        if (url.pathname.endsWith('/admin/forms')) return json({ success: true, forms: [form], months: ['2026-12'], month: '2026-12', archives: {} });
        if (url.pathname.endsWith('/admin/forms/7')) return options.refreshFail && writes.length ? json({ success: false, message: 'โหลดข้อมูลไม่ได้' }, 503) : json({ success: true, form, slots, days: [{ day: 1, date: '01/12/2026' }] });
        if (url.pathname.includes('/admin/image/')) return route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'image/png' }, body: PNG });
        if (url.pathname.endsWith('/delete-preview')) return json({ success: true, fingerprint: 'confirmed-fixture', references: 2, forms: 2 });
        if (req.method() === 'DELETE') {
            writes.push(req.postDataJSON());
            if (options.slow) await new Promise(resolve => { releases = resolve; });
            if (options.fail) return json({ success: false, message: 'Drive ไม่อนุญาตให้ลบรูป' }, 503);
            const slot = Number(url.pathname.split('/').at(-1)); slots = slots.filter(s => s.slot !== slot); form.images--; form.review_status = 'pending'; form.complete = false;
            return json({ success: true, removedReferences: 2, affectedForms: [7, 8], removedSlots: [{ formId: 7, slot }], driveTrashed: true });
        }
        return json({ success: true });
    });
    s.page.on('dialog', d => { prompts.push(d.message()); return options.cancel ? d.dismiss() : d.accept(); });
    await s.page.goto(origin + '/fitness-admin.html'); await s.page.locator('[data-open="7"]').click();
    await s.page.locator('#faDialog img[data-zoom]').first().waitFor({ state: 'visible' });
    return { ...s, writes, prompts, release: () => releases?.() };
}
async function layout(page) {
    await page.locator('.fa-page').evaluate(e => { e.style.visibility = 'hidden'; });
    try { return await layoutProblems(page); } finally { await page.locator('.fa-page').evaluate(e => { e.style.visibility = ''; }); }
}
for (const width of [1440, 390]) test(`fitness photo ${width}: large unobstructed photos, keyboard zoom, delete confirms Drive/shared references, refresh and focus`, { skip: !edgePath() }, async t => {
    const s = await setup(t, width), p = s.page;
    const img = p.locator('#faDialog .fa-day img[data-zoom]').first(), box = await img.boundingBox();
    assert.ok(box.width >= (width > 600 ? 170 : 250), JSON.stringify(box));
    assert.equal(await img.evaluate(e => getComputedStyle(e).objectFit), 'contain');
    await img.focus(); await p.keyboard.press('Enter'); assert.ok(await p.locator('#faLightbox').isVisible());
    await p.locator('[data-close-lightbox]').click();
    assert.deepEqual(await layout(p), []);
    await p.locator('[data-delete-photo="1"]').click();
    await p.waitForFunction(() => !document.querySelector('[data-delete-photo="1"]'));
    assert.equal(s.writes.length, 1); assert.equal(s.writes[0].stamp, 123); assert.equal(s.writes[0].fingerprint, 'confirmed-fixture');
    assert.match(s.prompts[0], /2 ตำแหน่ง.*2 แบบฟอร์ม/); assert.match(s.prompts[0], /Google Drive/);
    assert.match(await p.locator('#faToast').innerText(), /ถังขยะ Drive/);
    assert.equal(await p.locator('[data-delete-photo="2"]').count(), 1);
    assert.equal(await p.evaluate(() => document.activeElement.querySelector?.('[data-replace]')?.dataset.replace), '1');
    assert.deepEqual(await layout(p), []); assert.deepEqual(s.problems, []);
});
test('cancel makes no DELETE; Drive error keeps photo and restores controls', { skip: !edgePath() }, async t => {
    const a = await setup(t, 1440, { cancel: true }); await a.page.locator('[data-delete-photo="1"]').click();
    await a.page.waitForFunction(() => !document.querySelector('[data-delete-photo="1"]').disabled); assert.equal(a.writes.length, 0);
    const b = await setup(t, 1440, { fail: true }); await b.page.locator('[data-delete-photo="1"]').click();
    await b.page.waitForFunction(() => document.querySelector('#faToast').textContent.includes('ไม่อนุญาต'));
    assert.equal(await b.page.locator('[data-delete-photo="1"]').count(), 1); assert.equal(await b.page.locator('[data-delete-photo="1"]').isDisabled(), false);
});
test('slow deletion blocks double click/closing; no permission hides delete controls', { skip: !edgePath() }, async t => {
    const s = await setup(t, 1440, { slow: true }), p = s.page;
    await p.locator('[data-delete-photo="1"]').click();
    await p.waitForFunction(() => document.querySelector('[data-delete-photo="1"]').textContent.includes('กำลังลบ'));
    assert.equal(await p.locator('#faReviewNote').isDisabled(), true);
    await p.locator('[data-delete-photo="1"]').evaluate(e => e.click()); await p.keyboard.press('Escape');
    assert.equal(s.writes.length, 1); assert.ok(await p.locator('#faDialog').isVisible());
    s.release(); await p.waitForFunction(() => !document.querySelector('[data-delete-photo="1"]'));
    const denied = await setup(t, 390, { allowed: false }); assert.equal(await denied.page.locator('[data-delete-photo]').count(), 0);
});
test('successful delete with refresh failure does not restore removed image or discard unsaved review note', { skip: !edgePath() }, async t => {
    const s = await setup(t, 1440, { refreshFail: true }), p = s.page;
    await p.locator('#faReviewNote').fill('บันทึกที่กำลังพิมพ์');
    await p.locator('[data-delete-photo="1"]').click();
    await p.waitForFunction(() => document.querySelector('#faToast').textContent.includes('ลบรูปสำเร็จแล้ว'));
    assert.equal(await p.locator('[data-delete-photo="1"]').count(), 0);
    assert.equal(await p.locator('#faReviewNote').inputValue(), 'บันทึกที่กำลังพิมพ์');
    assert.equal(await p.locator('[data-delete-photo="2"]').isDisabled(), false);
});
