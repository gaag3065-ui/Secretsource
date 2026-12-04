// แก้ลายเซ็นรับรองในหน้าตรวจออกกำลังกาย: วาด/อัปโหลดรูป → บันทึก → เปิดใหม่เห็นลายเซ็นใหม่ · คอมและมือถือ
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function open(size, { signed = false, fail = false } = {}) {
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    const { server, origin } = await startStaticServer();
    const session = await newSession(browser, size);
    const form = { id: 7, month: '2026-11', form_type: 'ออกกำลังกายทั่วไป15ครั้ง', employee_id: 'T001', fullname: 'ทดสอบ ลายเซ็น', company: 'CALL 800', insurance_code: 'IC1',
        review_status: 'pending', review_note: '', reviewed_by: '', updated_at: '2026-11-16T06:00:00.000Z', completed_at: '', has_signature: signed, signature_stamp: 111,
        required: { slots: 30, days: 15, maxDays: 2, details: true }, images: 0, dates: 0, bad_images: 0, complete: false };
    const saved = [], images = [];
    await mockApi(session.context, origin, { as: 'ADMIN', extra: {
        '/api/fitness/admin/forms': () => ({ success: true, month: '2026-11', months: ['2026-11'], locked: false, links: null, archives: {}, forms: [form] }),
        '/api/fitness/admin/forms/7': () => ({ success: true, form, slots: [], days: [] })
    } });
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,PUT,OPTIONS' };
    await session.context.route(`${API_ORIGIN}/api/fitness/admin/image/**`, route => {
        images.push(new URL(route.request().url()).search);
        return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/png' }, body: PNG });
    });
    await session.context.route(`${API_ORIGIN}/api/fitness/admin/forms/7/signature`, route => {
        const req = route.request();
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = (status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (fail) return json(503, { success: false, message: 'ระบบขัดข้องทดสอบ' });
        saved.push(req.postDataJSON());
        Object.assign(form, { has_signature: true, signature_stamp: 222, signature_edited_by: 'admin', signature_edited_at: '2026-12-04T03:00:00.000Z' });
        return json(200, { success: true, signature_stamp: 222, signature_edited_by: 'admin', signature_edited_at: form.signature_edited_at, linked: 1 });
    });
    const { page } = session;
    const asked = [];
    page.on('dialog', dialog => { asked.push(dialog.message()); dialog.accept(); });
    await page.goto(origin + '/fitness-admin.html');
    const openDetail = async () => { await page.locator('#faRows [data-open="7"]').click(); await page.locator('#faDetail [data-edit-signature]').waitFor(); };
    await openDetail();
    const close = async () => { await session.context.close(); server.close(); await browser.close(); };
    return { ...session, saved, images, asked, openDetail, close };
}
const withPage = (size, options, run) => async () => {
    const s = await open(size, options);
    try { await run(s); assert.deepEqual(s.problems, [], 'ต้องไม่มี error ในคอนโซล'); } finally { await s.close(); }
};
async function draw(page) {
    const box = await page.locator('#faSignCanvas').boundingBox();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.5, { steps: 6 });
    await page.mouse.up();
}
// ตัวตรวจเลย์เอาต์นับของที่ถูกหน้าต่างบังเป็น "ซ้อนทับ" → ซ่อนฉากหลังระหว่างตรวจเฉพาะหน้าต่างแก้ลายเซ็น
async function dialogLayout(page, behind = '.fa-page, #faDialog') {
    const hide = value => page.evaluate(([q, v]) => document.querySelectorAll(q).forEach(n => { n.style.visibility = v; }), [behind, value]);
    await hide('hidden');
    try { return await layoutProblems(page); } finally { await hide(''); }
}
// จำนวนจุดหมึกของรูปที่ส่งไปบันทึก — กันกรณีส่งผืนว่าง
const inkOf = (page, dataUrl) => page.evaluate(async src => {
    const img = new Image(); img.src = src; await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n++;
    return n;
}, dataUrl);

for (const [name, size] of [['คอมพิวเตอร์', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 844, mobile: true }]]) {
    test(`ยังไม่มีลายเซ็น (${name}): วาด → บันทึก → ปิดแล้วเปิดใหม่เห็นลายเซ็นพร้อมชื่อผู้แก้`, { skip }, withPage(size, {}, async ({ page, saved, images, openDetail }) => {
        await page.locator('#faDetail [data-edit-signature]').click();
        await page.locator('#faSignDialog[open]').waitFor();
        assert.deepEqual(await dialogLayout(page), []);
        const fits = await page.locator('#faSignDialog').evaluate(d => { const r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && d.scrollWidth <= d.clientWidth + 1; });
        assert.ok(fits, 'หน้าต่างแก้ลายเซ็นต้องไม่ล้นจอ');
        assert.equal(await page.locator('#faSignCanvas').evaluate(c => getComputedStyle(c).touchAction), 'none', 'นิ้ววาดได้โดยจอไม่เลื่อน');
        await page.locator('[data-sign="save"]').click();
        assert.match(await page.locator('#faSignMessage').textContent(), /วาดลายเซ็นหรือเลือกรูปก่อน/);
        assert.equal(saved.length, 0);
        await draw(page);
        await page.locator('[data-sign="save"]').click();
        await page.locator('#faSignDialog[open]').waitFor({ state: 'detached' });
        assert.equal(saved.length, 1);
        assert.match(saved[0].image, /^data:image\/png;base64,/);
        assert.ok(await inkOf(page, saved[0].image) > 100, 'รูปที่ส่งต้องมีเส้นลายเซ็น');
        await page.locator('#faDetail img[alt="ลายเซ็น"][src^="blob:"]').waitFor();
        assert.ok(images.includes('?v=222'), `ต้องขอรูปด้วยเวลาใหม่ กันแคชเบราว์เซอร์: ${images}`);
        await page.locator('#faDetail [data-close]').click();
        await openDetail();
        await page.locator('#faDetail img[alt="ลายเซ็น"][src^="blob:"]').waitFor();
        assert.match(await page.locator('#faDetail .fa-sign-note').textContent(), /แก้ลายเซ็นโดย admin/);
        assert.deepEqual(await dialogLayout(page, '.fa-page'), []);   // หน้าตรวจรายละเอียด
    }));
}

test('มีลายเซ็นแล้ว: ล้าง/อัปโหลดรูปแทนได้ ถามยืนยันก่อนทับ', { skip }, withPage({ width: 1280, height: 800 }, { signed: true }, async ({ page, saved, asked }) => {
    await page.locator('#faDetail [data-edit-signature]').click();
    await draw(page);
    await page.locator('[data-sign="clear"]').click();
    await page.locator('[data-sign="save"]').click();
    assert.equal(saved.length, 0, 'ล้างแล้วต้องบันทึกผืนว่างไม่ได้');
    const picture = await page.evaluate(() => {
        const c = Object.assign(document.createElement('canvas'), { width: 1600, height: 400 });
        c.getContext('2d').fillRect(100, 150, 1400, 100);
        return c.toDataURL('image/png').split(',')[1];
    });
    await page.locator('#faSignFile').setInputFiles({ name: 'sign.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') });
    await page.locator('#faSignMessage', { hasText: 'ใส่รูปแล้ว' }).waitFor();
    await page.locator('[data-sign="save"]').click();
    await page.locator('#faSignDialog[open]').waitFor({ state: 'detached' });
    assert.equal(saved.length, 1);
    assert.ok(await inkOf(page, saved[0].image) > 100);
    assert.match(asked[0], /เปลี่ยนลายเซ็นของ ทดสอบ ลายเซ็น/);
}));

test('บันทึกไม่สำเร็จ: ข้อความขึ้นในหน้าต่าง เส้นที่วาดไว้ยังอยู่ กดใหม่ได้ · ยกเลิกแล้วเปิดใหม่ได้ผืนว่าง', { skip }, withPage({ width: 1280, height: 800 }, { fail: true }, async ({ page }) => {
    await page.locator('#faDetail [data-edit-signature]').click();
    await draw(page);
    await page.locator('[data-sign="save"]').click();
    await page.locator('#faSignMessage', { hasText: 'ระบบขัดข้องทดสอบ' }).waitFor();
    assert.ok(await page.locator('[data-sign="save"]').isEnabled());
    assert.ok(await inkOf(page, await page.locator('#faSignCanvas').evaluate(c => c.toDataURL())) > 100);
    await page.locator('[data-sign="cancel"]').first().click();
    await page.locator('#faDetail [data-edit-signature]').click();
    assert.equal(await inkOf(page, await page.locator('#faSignCanvas').evaluate(c => c.toDataURL())), 0);
}));

test('กดยกเลิกในหน้าต่างเลือกไฟล์: หน้าต่างลายเซ็นไม่ปิด เส้นที่วาดไว้ยังอยู่', { skip }, withPage({ width: 1280, height: 800 }, {}, async ({ page }) => {
    await page.locator('#faDetail [data-edit-signature]').click();
    await draw(page);
    // เบราว์เซอร์ส่งเหตุการณ์ cancel จากช่องเลือกไฟล์แบบลอยขึ้นมาถึง dialog
    await page.locator('#faSignFile').evaluate(input => input.dispatchEvent(new Event('cancel', { bubbles: true })));
    assert.equal(await page.locator('#faSignDialog[open]').count(), 1);
    assert.ok(await inkOf(page, await page.locator('#faSignCanvas').evaluate(c => c.toDataURL())) > 100);
    await page.keyboard.press('Escape');
    await page.locator('#faSignDialog').waitFor({ state: 'detached' });
}));
