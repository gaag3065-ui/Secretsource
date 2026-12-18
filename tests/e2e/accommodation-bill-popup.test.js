// ป๊อปอัปบิลค่าน้ำ/ไฟ: ขั้น ② เหลือแค่ตั้งเบิก = แสดงบิลใหญ่ (ไม่มีปุ่มทำขั้นต่อ) · ใช้บิลใบเดียวกับรายการอื่นของบ้านเดียวกัน · อัปโหลดมีข้อความให้รอ
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานครบ'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const unit = (no, project) => ({ no, project, unit: `${no}/1`, status: 'ทำสัญญาแล้ว', rent: 1000, end: '31/10/2027', rentCycle: { months: 0, start: '' }, airCycle: { months: 0, start: '' }, rentSched: null, airSched: { found: false, items: [] }, nets: [], contracts: [] });
const file = (id, step) => ({ id, name: 'bill.png', mime: 'image/png', at: '18/12/2569', by: 'admin', step });
const rec = (no, cat, status, files = [], amount = '') => ({ no, cat, period: '2026-12', status, amount, date: '18/12/2026', note: '', by: 'admin', at: '18/12/2569', files, hist: [] });
const FLOW = [rec(1, 'water', STEPS[1], [file('idWATER12345', 1)], '1250'), rec(1, 'electric', STEPS[0]), { ...rec(1, 'other', STEPS[0]), kind: 'internet' }, { ...rec(1, 'other2', STEPS[0], [], '500'), kind: 'other', note: 'ค่าซ่อมท่อ' }];
const cats = Object.fromEntries(['water', 'electric', 'gas', 'gas_recv', 'other', 'other2', 'other3', 'other4', 'other5', 'rent_adv', 'aircon', 'notice'].map(k => [k, { label: k === 'water' ? 'ค่าน้ำ' : k === 'electric' ? 'ค่าไฟ' : /^other/.test(k) ? 'ค่าอื่นๆ ' + k : k, kind: 'month', flow: ['water', 'electric', 'other', 'other2', 'other3', 'other4', 'other5'].includes(k), states: [...STEPS, 'ไม่มีรายการ'] }]));
const reqs = STEPS.map((n, i) => ({ date: i > 0, dateLabel: 'วันที่', photo: i === 1, photoLabel: 'รูปบิลที่ได้รับ', checks: [] }));
const EXPENSES = { success: true, month: '2026-12', today: '2026-12-18', units: [unit(1, 'บ้านเอ')], records: [], flow: FLOW, flowSteps: STEPS, flowReq: reqs, history: { rows: [], unreadable: 0 }, cats };

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size) {
    const { browser, origin } = await env();
    const s = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    s.calls = [];
    await s.context.route(`${API_ORIGIN}/**`, async route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: { SearchData: true, ManageAccommodation: true, EditAccommodation: true, AccommodationExpenses: true, AccommodationPayments: true }, csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/expenses') return json(EXPENSES);
        if (url.pathname.startsWith('/api/accommodation-rooms/expenses/file/')) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/png' }, body: PNG });
        if (url.pathname === '/api/accommodation-rooms/expenses/files/link') { const body = JSON.parse(req.postData()); s.calls.push({ link: body }); return json({ success: true, files: [file('idWATER12345', Number(body.step))] }); }
        if (url.pathname === '/api/accommodation-rooms/expenses/files' && req.method() === 'POST') { s.calls.push({ upload: true }); await new Promise(r => setTimeout(r, 1500)); return json({ success: true, files: [file('idNEW1234567', 0)] }); }
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: [], counts: {}, issues: [], unmatched: [], employeeDirectory: [] });
        return json({ success: true });
    });
    await s.page.goto(origin + '/accommodation.html?page=exp');
    await s.page.locator('[data-sub-open="rx-util"]').click();
    await s.page.locator('[data-rx-cell]').first().waitFor();
    return s;
}
// กดช่องของรายการที่ต้องการ (ค้นจากป้ายขั้นตอนบนปุ่ม)
const openCell = async (page, text) => { await page.locator('[data-rx-cell]', { hasText: text }).first().click(); };

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`ป๊อปอัปบิล (${name}): ขั้น ② แสดงบิลใหญ่ · เหลือตั้งเบิกอย่างเดียว · ไม่มีปุ่มทำขั้นต่อ · มีปุ่มกลับไปแก้ไข`, { skip }, async () => {
        const s = await open(size);
        try {
            const { page } = s;
            await openCell(page, 'ลงเว็บ');
            const dlg = page.locator('.rx-dialog .rx-billview');
            await dlg.waitFor();
            await page.waitForFunction(() => document.querySelector('.rx-bigimg')?.src?.startsWith('blob:'), null, { timeout: 5000 });
            assert.equal(await dlg.locator('[data-rx-confirm]').count(), 0, 'ไม่มีปุ่มยืนยันไปขั้นต่อ');
            assert.match(await dlg.innerText(), /เหลือขั้นตอนเดียว: ③ ตั้งเบิก/);
            assert.match(await dlg.innerText(), /1250/);
            assert.ok(await dlg.locator('[data-rx-editstep]').count() >= 1, 'มีปุ่มแก้ไขขั้นที่ผ่านมา');
            const box = await dlg.locator('.rx-bigimg').boundingBox();
            assert.ok(box.width > 200, `บิลต้องแสดงเป็นรูปใหญ่ (กว้าง ${box.width})`);
            const over = await page.evaluate(() => { const d = document.querySelector('.rx-dialog'); return d.scrollWidth - d.clientWidth; });
            assert.ok(over <= 2, 'กล่องไม่ล้นแนวนอน');
            await dlg.locator('[data-rx-editstep]').last().click();   // ย้อนไปแก้ไขได้
            await page.locator('form[data-rx-form="stepedit"]').waitFor();
        } finally { await s.context.close(); }
    });
}

test('ป๊อปอัปบิล: ใช้บิลใบเดียวกับรายการอื่นของบ้านเดียวกัน — ไม่อัปโหลดซ้ำ · ส่งคำขอผูกไฟล์ตรงใบที่เลือก', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page } = s;
        await openCell(page, 'ตามบิล');   // ค่าไฟ บ้านเอ ยังอยู่ขั้นแรก ไม่มีรูป
        const form = page.locator('form[data-rx-form="flow"], form[data-rx-form="stepedit"]').first();
        await form.waitFor();
        const btn = page.locator('[data-rx-link]').first();
        await btn.waitFor();
        assert.match(await btn.innerText(), /ค่าน้ำ/);
        await btn.click();
        await page.waitForFunction(() => /ใช้บิลใบเดียวกันแล้ว/.test(document.querySelector('.rx-dialog .rx-msg')?.textContent || ''), null, { timeout: 5000 });
        // หลังผูกบิลแล้ว รูปต้องแสดงเป็นรูปใหญ่ในป๊อปอัป (เหมือนหน้า "ได้รับบิลแล้ว") ไม่ใช่รูปย่อเล็กๆ
        await page.waitForFunction(() => { const i = document.querySelector('.rx-dialog [data-rx-dialog-thumbs] .rx-thumb img'); return i && i.src.startsWith('blob:'); }, null, { timeout: 5000 });
        const tb = await page.locator('.rx-dialog [data-rx-dialog-thumbs] .rx-thumb').first().boundingBox();
        assert.ok(tb.width > 250, `รูปที่ผูกแล้วต้องแสดงใหญ่ (กว้าง ${tb.width})`);
        assert.deepEqual(s.calls.map(c => c.link && { cat: c.link.cat, fromCat: c.link.fromCat, id: c.link.id }), [{ cat: 'electric', fromCat: 'water', id: 'idWATER12345' }]);
    } finally { await s.context.close(); }
});

test('ป๊อปอัปบิล: ระหว่างอัปโหลดมีข้อความ "กรุณารอ" ชัดเจน · ปุ่มถูกล็อกกันกดซ้ำ · เสร็จแล้วข้อความหาย', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page } = s;
        await openCell(page, 'ตามบิล');
        await page.locator('[data-rx-upload]').first().waitFor({ state: 'attached' });
        await page.locator('[data-rx-upload]').first().setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: PNG });
        const wait = page.locator('.rx-dialog .rx-wait');
        await wait.waitFor({ timeout: 3000 });
        assert.match(await wait.innerText(), /กรุณารอสักครู่/);
        assert.ok(await page.locator('.rx-dialog [data-rx-confirm], .rx-dialog [type=submit]').first().isDisabled(), 'ปุ่มยืนยันถูกล็อกขณะอัปโหลด');
        await wait.waitFor({ state: 'detached', timeout: 8000 });
        assert.match(await page.locator('.rx-dialog .rx-msg').innerText(), /แนบรูปแล้ว 1 ไฟล์/);
        assert.equal(s.calls.filter(c => c.upload).length, 1);
        // เสร็จแล้วทุกปุ่ม/ช่องต้องกลับมาใช้ได้ (ไม่ค้างล็อก) และอัปโหลดซ้ำได้อีกรอบ
        assert.equal(await page.locator('.rx-dialog [data-rx-upload]').first().isEnabled(), true, 'ช่องแนบรูปใช้ได้อีก');
        assert.equal(await page.locator('.rx-dialog [data-rx-close]').first().isEnabled(), true, 'ปุ่มปิดใช้ได้');
        assert.equal(await page.locator('.rx-dialog form.is-busy').count(), 0);
        await page.locator('[data-rx-upload]').first().setInputFiles({ name: 'c.png', mimeType: 'image/png', buffer: PNG });
        await page.locator('.rx-dialog .rx-wait').waitFor({ timeout: 3000 });
        await page.keyboard.press('Escape');   // ระหว่างอัปโหลดห้ามปิดด้วย Esc
        assert.equal(await page.locator('.rx-dialog').evaluate(d => d.open), true);
        await page.locator('.rx-dialog .rx-wait').waitFor({ state: 'detached', timeout: 8000 });
        assert.equal(s.calls.filter(c => c.upload).length, 2);
        assert.equal(await page.locator('.rx-dialog [data-rx-close]').first().isEnabled(), true);
    } finally { await s.context.close(); }
});

test('ค่าอื่นๆ: ลงได้มากกว่า 1 รายการต่อยูนิตต่อเดือน — แสดงรายการที่ลงเพิ่ม · มีปุ่มเพิ่มอีกรายการ · เปิดกล่องลงรายการถัดไปได้', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page } = s;
        const cell = page.locator('td', { has: page.locator('[data-rx-addother]') }).first();
        await cell.waitFor();
        assert.match(await cell.innerText(), /ค่าซ่อมท่อ/, 'แสดงรายการค่าอื่นๆ ที่ 2 ที่ลงไว้แล้ว');
        assert.match(await cell.innerText(), /อินเทอร์เน็ต/, 'แสดงรายการแรก (ค่าเน็ต)');
        await cell.locator('[data-rx-addother]').click();
        const form = page.locator('.rx-dialog form[data-rx-form="flow"]');
        await form.waitFor();
        assert.match(await page.locator('.rx-dialog h3').first().innerText(), /ค่าอื่นๆ other3/, 'ลงรายการถัดไป = ช่อง 3');
        assert.ok(await form.locator('input[name=kind]').count() >= 2, 'เลือกประเภท ค่าเน็ต/ค่าอื่นๆ ได้');
    } finally { await s.context.close(); }
});
