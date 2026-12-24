// ค่าอื่นๆ ขั้น ① (ตามบิลกับเจ้าของบ้าน): แนบรูปบิลได้ (ไม่บังคับ) — เก็บเป็นรูปบิลของขั้น ② ไม่ต้องแนบซ้ำ
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานครบ'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const unit = { no: 1, project: 'บ้านเอ', unit: '1/1', status: 'ทำสัญญาแล้ว', rent: 1000, end: '31/10/2027', rentCycle: { months: 0, start: '' }, airCycle: { months: 0, start: '' }, rentSched: null, airSched: { found: false, items: [] }, nets: [], contracts: [] };
const cats = Object.fromEntries(['water', 'electric', 'gas', 'gas_recv', 'other', 'other2', 'other3', 'other4', 'other5', 'rent_adv', 'aircon', 'notice'].map(k => [k, { label: k === 'water' ? 'ค่าน้ำ' : k === 'electric' ? 'ค่าไฟ' : /^other/.test(k) ? 'ค่าอื่นๆ' : k, kind: 'month', flow: ['water', 'electric', 'other', 'other2', 'other3', 'other4', 'other5'].includes(k), states: [...STEPS, 'ไม่มีรายการ'] }]));
const reqs = STEPS.map((n, i) => ({ date: i > 0, dateLabel: 'วันที่', photo: i > 0, photoLabel: 'รูปบิลที่ได้รับ', checks: [] }));

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size) {
    const { browser, origin } = await env();
    const s = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    const flow = [];   // หลังบ้านจำลองจำรายการไว้ เหมือนของจริง
    s.calls = [];
    await s.context.route(`${API_ORIGIN}/**`, async route => {
        const req = route.request(), url = new URL(req.url()), method = req.method();
        if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = (body, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: { SearchData: true, ManageAccommodation: true, EditAccommodation: true, AccommodationExpenses: true, AccommodationPayments: true }, csrfToken: 't' });
        if (url.pathname.startsWith('/api/accommodation-rooms/expenses/file/')) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/png' }, body: PNG });
        if (url.pathname === '/api/accommodation-rooms/expenses' && method === 'GET') return json({ success: true, month: '2026-12', today: '2026-12-25', units: [unit], records: [], flow, flowSteps: STEPS, flowReq: reqs, history: { rows: [], unreadable: 0 }, cats });
        if (url.pathname === '/api/accommodation-rooms/expenses' && method === 'PUT') {
            const b = JSON.parse(req.postData()); s.calls.push({ save: b });
            if (s.slowSave) await new Promise(r => setTimeout(r, s.slowSave));
            if (b.kind === 'other' && !b.note) return json({ success: false, message: 'ค่าอื่นๆ ต้องลงหมายเหตุว่าเป็นค่าอะไร' }, 400);
            const old = flow.find(r => r.cat === b.cat && r.period === b.period);
            if (old) Object.assign(old, b); else flow.push({ ...b, no: Number(b.no), by: 'admin', at: '25/12/2569', files: [], hist: [] });
            return json({ success: true });
        }
        if (url.pathname === '/api/accommodation-rooms/expenses/files' && method === 'POST') {
            const b = JSON.parse(req.postData()); s.calls.push({ upload: { cat: b.cat, step: b.step } });
            const rec = flow.find(r => r.cat === b.cat && r.period === b.period);
            const files = [{ id: 'idNEW1234567', name: 'bill.png', mime: 'image/png', at: '25/12/2569', by: 'admin', step: Number(b.step) }];
            if (rec) rec.files = files;
            return json({ success: true, files });
        }
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: [], counts: {}, issues: [], unmatched: [], employeeDirectory: [] });
        return json({ success: true });
    });
    await s.page.goto(origin + '/accommodation.html?page=exp');
    await s.page.locator('[data-sub-open="rx-util"]').click();
    await s.page.locator('[data-rx-cell]').first().waitFor();
    return s;
}
// ช่องค่าอื่นๆ คือคอลัมน์สุดท้ายของตาราง
const openOther = async page => { await page.locator('.rx-t-util tbody tr td:last-child [data-rx-cell]').first().click(); const f = page.locator('.rx-dialog form[data-rx-form="flow"]'); await f.waitFor(); return f; };
const png = { name: 'bill.png', mimeType: 'image/png', buffer: PNG };

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`ค่าอื่นๆ ขั้น ① (${name}): แนบรูปบิลได้ · บันทึกประเภท/หมายเหตุตามที่เลือก · รูปเป็นของขั้น ②`, { skip }, async () => {
        const s = await open(size);
        try {
            const { page } = s;
            const form = await openOther(page);
            assert.equal(await form.locator('[data-rx-upload]').count(), 1, 'มีปุ่มแนบรูปที่ขั้น ①');
            assert.equal(await form.locator('[data-rx-confirm]').isEnabled(), true, 'รูปไม่บังคับ กดยืนยันได้เลย');
            await form.locator('input[name=kind][value=other]').check();
            await form.locator('input[name=note]').fill('ค่าส่วนกลาง');
            await form.locator('[data-rx-upload]').setInputFiles(png);
            await page.waitForFunction(() => document.querySelector('.rx-dialog [data-rx-dialog-thumbs] .rx-thumb img')?.src?.startsWith('blob:'), null, { timeout: 8000 });
            const save = s.calls.find(c => c.save).save;
            assert.equal(save.kind, 'other', 'ไม่ถูกบันทึกเป็นค่าเน็ตเอง');
            assert.equal(save.note, 'ค่าส่วนกลาง');
            assert.equal(save.status, STEPS[0]);
            assert.deepEqual(s.calls.find(c => c.upload).upload, { cat: 'other', step: '1' });
            // เรียงบนลงล่างในกล่อง: วันที่ → แนบรูปบิล → จำนวนเงิน → หมายเหตุ ไม่ซ้อนกัน และกล่องไม่ล้นแนวนอน
            const boxes = [];
            for (const sel of ['.rx-date', '.rx-gate .rx-files', 'label:has(input[name=amount])', 'label:has(input[name=note])']) boxes.push(await form.locator(sel).boundingBox());
            boxes.slice(1).forEach((b, i) => assert.ok(b.y >= boxes[i].y + boxes[i].height - 1, `ส่วนที่ ${i + 2} ซ้อนกับส่วนก่อนหน้า`));
            assert.ok(await page.locator('.rx-dialog').evaluate(d => d.scrollWidth - d.clientWidth) <= 2, 'กล่องไม่ล้นแนวนอน');
        } finally { await s.context.close(); }
    });
}

test('ค่าอื่นๆ: เปิดซ้ำหลังแนบที่ขั้น ① → ขั้น ② มีรูปแล้ว · แก้ไขขั้น ① ก็เห็นรูปเดิม', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page } = s;
        const form = await openOther(page);
        await form.locator('[data-rx-upload]').setInputFiles(png);
        await page.locator('.rx-dialog [data-rx-dialog-thumbs] .rx-thumb').waitFor();
        await form.locator('[data-rx-close]').click();
        const next = await openOther(page);
        assert.equal(await next.getAttribute('data-step'), '1');
        assert.equal(await next.locator('[data-rx-dialog-thumbs] .rx-thumb').count(), 1, 'ไม่ต้องแนบซ้ำ');
        await next.locator('[data-rx-editstep="0"]').click();
        const edit = page.locator('.rx-dialog form[data-rx-form="stepedit"]');
        await edit.waitFor();
        assert.equal(await edit.locator('[data-rx-dialog-thumbs] .rx-thumb').count(), 1);
    } finally { await s.context.close(); }
});

test('ค่าอื่นๆ ขั้น ①: ระหว่างบันทึกก่อนแนบรูป ปุ่มถูกล็อก กดซ้ำไม่ได้ · ข้อมูลในช่องยังส่งครบ', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page } = s; s.slowSave = 1500;
        const form = await openOther(page);
        await form.locator('input[name=kind][value=other]').check();
        await form.locator('input[name=note]').fill('ค่าส่วนกลาง');
        await form.locator('[data-rx-upload]').setInputFiles(png);
        await page.locator('.rx-dialog .rx-wait').waitFor();
        for (const sel of ['[data-rx-confirm]', '[data-rx-close]', '[data-rx-upload]']) assert.equal(await form.locator(sel).isDisabled(), true, sel);
        await page.locator('.rx-dialog [data-rx-dialog-thumbs] .rx-thumb').waitFor({ timeout: 8000 });
        assert.equal(s.calls.filter(c => c.save).length, 1);
        assert.equal(s.calls.find(c => c.save).save.note, 'ค่าส่วนกลาง');
        assert.equal(await form.locator('[data-rx-confirm]').isEnabled(), true);
    } finally { await s.context.close(); }
});

test('ค่าอื่นๆ ขั้น ①: ยังไม่ลงหมายเหตุ → ไม่อัปโหลด และบอกให้ลงหมายเหตุ', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page } = s;
        const form = await openOther(page);
        await form.locator('input[name=kind][value=other]').check();
        await form.locator('[data-rx-upload]').setInputFiles(png);
        await page.waitForFunction(() => /ต้องลงหมายเหตุ/.test(document.querySelector('.rx-dialog .rx-msg')?.textContent || ''), null, { timeout: 5000 });
        assert.equal(s.calls.filter(c => c.upload).length, 0);
    } finally { await s.context.close(); }
});

test('ค่าน้ำ ขั้น ①: เหมือนเดิม ไม่มีช่องแนบรูป', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        await s.page.locator('.rx-t-util tbody tr td:nth-child(4) [data-rx-cell]').first().click();
        const form = s.page.locator('.rx-dialog form[data-rx-form="flow"]');
        await form.waitFor();
        assert.equal(await form.locator('[data-rx-upload]').count(), 0);
    } finally { await s.context.close(); }
});
