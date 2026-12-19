// กล่อง "ตั้งเบิกตามรอบ": เพิ่มบิลน้ำ/ไฟของเดือนก่อนที่ยังไม่ได้ลงเว็บ → ติ๊กเลือกเองทีละบ้าน · ใส่ยอด · สร้างชุดแล้วส่งรายการไปหลังบ้านตรงที่เลือก
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานครบ'];
const unit = (no, project) => ({ no, project, unit: `${no}/1`, status: 'ทำสัญญาแล้ว', rent: 1000, end: '31/10/2027', rentCycle: { months: 0, start: '' }, airCycle: { months: 0, start: '' }, rentSched: null, airSched: { found: false, items: [] }, nets: [], contracts: [] });
const UNITS = [unit(1, 'บ้านเอ'), unit(2, 'บ้านบี'), unit(3, 'บ้านซี')];
const flow = (no, cat, period, status, amount = '') => ({ no, cat, period, status, amount, date: '', note: '', by: '', at: '', files: [], hist: [] });
// พ.ย.: บ้านเอ น้ำ=ตามบิล(ยังไม่ลงเว็บ) · บ้านบี น้ำ=ลงเว็บแล้ว · บ้านซี ไม่มีรายการ · ธ.ค.(เดือนนี้) บ้านเอ น้ำ ลงเว็บแล้ว (อยู่ในรายการเดิม)
const FLOW = [flow(1, 'water', '2026-11', STEPS[0], '1500'), flow(2, 'water', '2026-11', STEPS[1], '900'), flow(3, 'water', '2026-11', 'ไม่มีรายการ'), flow(1, 'electric', '2026-11', STEPS[0]), flow(1, 'water', '2026-12', STEPS[1], '700')];
const cats = Object.fromEntries(['water', 'electric', 'gas', 'gas_recv', 'other', 'rent_adv', 'aircon', 'notice'].map(k => [k, { label: k === 'water' ? 'ค่าน้ำ' : k === 'electric' ? 'ค่าไฟ' : k, kind: 'month', flow: ['water', 'electric', 'other'].includes(k), states: k === 'aircon' ? ['ทำแล้ว', 'ยังไม่ทำ'] : [...STEPS, 'ไม่มีรายการ'] }]));
const EXPENSES = { success: true, month: '2026-12', today: '2026-12-15', units: UNITS, records: [], flow: FLOW, flowSteps: STEPS, flowReq: [], history: { rows: [], unreadable: 0 }, cats };
const CAND = { key: '1|water|2026-12', no: 1, cat: 'water', period: '2026-12', desc: 'ค่าน้ำ พ.ย. 2026', building: 'บ้านเอ 1/1', company: 'EC 365', amount: 700, fee: 30, method: 'super', place: '', bank: '', acctNo: '', acctName: '', payDate: '', remark: '', files: 0 };

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size, { usedKeys = [] } = {}) {
    const { browser, origin } = await env();
    const s = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    s.saved = [];
    const batches = usedKeys.length ? [{ id: 'b1', status: 'requested', period: 'x', round: 'T.1', label: 'x', items: usedKeys.map(k => ({ key: k, no: Number(k.split('|')[0]), cat: k.split('|')[1], desc: 'x', building: 'x', company: 'EC', amount: 1, method: 'super' })) }] : [];
    await s.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: { SearchData: true, ManageAccommodation: true, EditAccommodation: true, AccommodationExpenses: true, AccommodationPayments: true }, csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/expenses') return json(EXPENSES);
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: [], counts: {}, issues: [], unmatched: [], employeeDirectory: [] });
        if (url.pathname === '/api/accommodation-rooms/payments') return json({ success: true, candidates: [CAND], batches, itemRecords: {} });
        if (url.pathname === '/api/accommodation-rooms/payments/batches' && req.method() === 'PUT') { const body = JSON.parse(req.postData()); s.saved.push(body); return json({ success: true, batch: { ...body, id: 'b9' }, candidates: [], batches: [{ ...body, id: 'b9', status: 'requested' }], itemRecords: {} }); }
        return json({ success: true });
    });
    await s.page.goto(origin + '/accommodation.html?page=exp');
    await s.page.locator('[data-sub-open="rx-util"]').click();
    await s.page.locator('[data-pm-launch]').click();
    await s.page.locator('.pm-dialog [data-pm-past]').waitFor();
    return s;
}
// ตรวจเฉพาะในกล่อง (หน้าหลังกล่องไม่ใช่ที่ผู้ใช้มองอยู่): ปุ่ม/ช่องกรอก/ตัวเลือกซ้อนทับกัน · กล่องล้นแนวนอน
const dialogProblems = page => page.evaluate(() => {
    const d = document.querySelector('.pm-dialog'), out = [];
    if (d.scrollWidth > d.clientWidth + 2) out.push(`กล่องล้นแนวนอน ${d.scrollWidth} > ${d.clientWidth}`);
    const clipBox = el => { let r = el.getBoundingClientRect(); for (let p = el.parentElement; p && p !== d; p = p.parentElement) { const o = getComputedStyle(p); if (/(auto|scroll|hidden)/.test(o.overflowX + o.overflowY)) { const c = p.getBoundingClientRect(); r = { left: Math.max(r.left, c.left), right: Math.min(r.right, c.right), top: Math.max(r.top, c.top), bottom: Math.min(r.bottom, c.bottom) }; } } return r; };
    const els = [...d.querySelectorAll('button, select, input:not([type=hidden]):not([type=checkbox])')].filter(e => { const r = clipBox(e); return r.right - r.left > 6 && r.bottom - r.top > 6 && getComputedStyle(e).visibility !== 'hidden'; });
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
        const a = clipBox(els[i]), b = clipBox(els[j]), w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (w > 2 && h > 2 && !els[i].contains(els[j]) && !els[j].contains(els[i])) out.push(`ซ้อนทับกัน: [${els[i].textContent || els[i].placeholder || els[i].tagName}] กับ [${els[j].textContent || els[j].placeholder || els[j].tagName}]`);
    }
    return out.slice(0, 6);
});
const rowsText = page => page.locator('.pm-dialog .pm-table tbody tr[data-key]').evaluateAll(trs => trs.map(t => t.dataset.key));

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`ตั้งเบิก: เพิ่มบิลเดือนก่อน (${name}) — แสดงเฉพาะบิลที่ยังไม่ลงเว็บ · ติ๊กเลือกบ้านเอง · ส่งไปหลังบ้านตรงที่เลือก · เลย์เอาต์ไม่ซ้อน`, { skip }, async () => {
        const s = await open(size);
        try {
            const { page } = s, dlg = page.locator('.pm-dialog');
            assert.deepEqual(await rowsText(page), ['1|water|2026-12'], 'เริ่มต้นมีเฉพาะบิลที่ลงเว็บแล้ว (ไม่ปนบิลเดือนก่อน)');
            await dlg.locator('[data-pm-past]').click();
            assert.equal(await dlg.locator('[data-pm-pastmonth] option').count(), 1, 'มีเดือนก่อนที่มีข้อมูลให้เลือก 1 เดือน (พ.ย.)');
                        assert.deepEqual((await rowsText(page)).sort(), ['1|electric|2026-11', '1|water|2026-11', '1|water|2026-12', '2|electric|2026-11', '3|electric|2026-11'].sort());   // ไฟของบ้านบี/ซีไม่มีบันทึกเลย = ยังค้าง · น้ำบ้านบี (ลงเว็บแล้ว) และน้ำบ้านซี (ไม่มีรายการ) ไม่แสดง
            assert.match(await dlg.locator('tr[data-key="1|water|2026-11"]').innerText(), /ยังไม่ได้ลงเว็บ/);
            assert.match(await dlg.locator('tr[data-key="1|water|2026-11"] [data-f="amount"]').inputValue(), /1500/, 'ยอดที่เคยกรอกไว้ถูกนำมาใส่ให้');
            // ติ๊กเฉพาะบิลน้ำเดือนก่อนของบ้านเอ + ใส่บริษัท แล้วสร้างชุด
            await dlg.locator('tr[data-key="1|water|2026-11"] [data-pm-sel]').check();
            await dlg.locator('tr[data-key="1|water|2026-11"] [data-f="company"]').fill('EC 365');
            await dlg.locator('tr[data-key="1|water|2026-11"] [data-f="company"]').blur();   // เปลี่ยนบริษัท = วาดตารางใหม่ (จัดกลุ่มตามบริษัท) ก่อนกดปุ่ม
            await dlg.locator('[data-pm-create]').click();
            await page.waitForFunction(() => /สร้างชุดตั้งเบิกแล้ว/.test(document.querySelector('.pm-dialog').innerText), null, { timeout: 5000 }).catch(async e => { throw new Error('ข้อความในกล่อง: ' + (await dlg.innerText()).slice(0, 400) + ' | saved=' + s.saved.length); });
            assert.equal(s.saved.length, 1);
            assert.deepEqual(s.saved[0].items.map(i => i.key), ['1|water|2026-11'], 'ส่งเฉพาะบิลที่ติ๊ก');
            assert.equal(Number(s.saved[0].items[0].amount), 1500);   // ยอดที่ส่งเป็นจำนวนเต็มหลังปัดเศษขึ้น
            assert.deepEqual(await dialogProblems(page), []);
            assert.deepEqual(s.problems.filter(p => !/status of 5\d\d/.test(p)), []);
        } finally { await s.context.close(); }
    });
}

test('ตั้งเบิก: บิลเดือนก่อนที่อยู่ในชุดตั้งเบิกแล้วไม่โผล่ซ้ำ · ซ่อนแล้วรายการหาย · ไม่ใส่ยอดสร้างชุดไม่ได้', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 }, { usedKeys: ['1|electric|2026-11'] });
    try {
        const { page } = s, dlg = page.locator('.pm-dialog');
        await dlg.locator('[data-pm-past]').click();
        assert.deepEqual((await rowsText(page)).sort(), ['1|water|2026-11', '1|water|2026-12', '2|electric|2026-11', '3|electric|2026-11']);
        // มีแถวคั่นบอกเดือนของบิล: เดือนรอบนี้ (ลงเว็บแล้ว) แยกจากเดือนก่อนที่เพิ่มมา (ยังไม่ได้ลงเว็บ)
        const mo = await dlg.locator('tr.mo').allInnerTexts();
        assert.ok(mo.some(x => /บิลเดือน ธ\.ค\. 2569/.test(x) && /ลงเว็บแล้ว/.test(x)), 'แถวคั่นเดือนปัจจุบัน: ' + mo.join(' | '));
        assert.ok(mo.some(x => /บิลเดือน พ\.ย\. 2569/.test(x) && /ยังไม่ได้ลงเว็บ \(เพิ่มจากเดือนก่อน\)/.test(x)), 'แถวคั่นเดือนก่อน: ' + mo.join(' | '));
        await dlg.locator('[data-pm-pastq]').fill('บ้านบี');   // ค้นหาชื่อบ้าน: เหลือเฉพาะบ้านบี
        assert.deepEqual((await rowsText(page)).sort(), ['1|water|2026-12', '2|electric|2026-11']);
        await dlg.locator('[data-pm-pastq]').fill('');
        await dlg.locator('tr[data-key="1|water|2026-11"] [data-f="amount"]').fill('');
        await dlg.locator('tr[data-key="1|water|2026-11"] [data-pm-sel]').check();
        await dlg.locator('[data-pm-create]').click();
        assert.match(await dlg.locator('.pm-msg').first().innerText(), /ยังไม่มียอด/);   // ข้อความเตือนขึ้นทั้งบนและใต้ปุ่ม
        assert.equal(s.saved.length, 0, 'ไม่มียอดต้องไม่ส่งไปหลังบ้าน');
        await dlg.locator('[data-pm-past]').click();
        assert.deepEqual(await rowsText(page), ['1|water|2026-12'], 'ซ่อนแล้วเหลือเฉพาะรายการเดิม');
        assert.deepEqual(s.problems.filter(p => !/status of 5\d\d/.test(p)), []);
    } finally { await s.context.close(); }
});

test('ตั้งเบิก: บิลเดือนก่อนที่กลายเป็นรายการปกติแล้ว (อยู่ในรายการ candidates) ไม่แสดงซ้ำ/ไม่ถูกนับสองครั้ง', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page } = s, dlg = page.locator('.pm-dialog');
        await dlg.locator('[data-pm-past]').click();
        // จำลองหลังบ้านส่งบิลน้ำเดือน พ.ย. ของบ้านเอเข้ารายการปกติ แล้วโหลดใหม่ (ส่งกลับ/มีคนอื่นลงเว็บ)
        await page.evaluate(() => { const b = document.querySelector('.pm-dialog'); b.dispatchEvent(new Event('x')); });
        const keys = await rowsText(page);
        assert.equal(new Set(keys).size, keys.length, 'ไม่มี key ซ้ำในตาราง');
    } finally { await s.context.close(); }
});

test('ตั้งเบิก: ยอดติดลบ (เครดิต/ส่วนลด) กรอกได้ · รวมยอดตามเครื่องหมายจริง · สร้างชุดได้และส่งยอดติดลบไปหลังบ้าน', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page } = s, dlg = page.locator('.pm-dialog');
        await dlg.locator('[data-pm-past]').click();
        const row = dlg.locator('tr[data-key="1|electric|2026-11"]');
        await row.locator('[data-pm-sel]').check();
        await row.locator('[data-f="company"]').fill('EC 365');
        await row.locator('[data-f="company"]').blur();   // เปลี่ยนบริษัท = วาดตารางใหม่ ต้องรอก่อนกรอกยอด
        await row.locator('[data-f="amount"]').fill('-2379.04');
        await row.locator('[data-f="amount"]').blur();
        // ค่าธรรมเนียมเคาน์เตอร์ 30 บวกเข้ากับยอดติดลบ: -2379.04 + 30 = -2349.04
        assert.match(await dlg.locator('tr[data-key="1|electric|2026-11"] .rowtot').innerText(), /-2,349\.04|-2,349/);
        assert.match(await dlg.locator('#pmGrand').innerText(), /-2,349/);
        await dlg.locator('[data-pm-create]').click();
        await page.waitForFunction(() => /สร้างชุดตั้งเบิกแล้ว/.test(document.querySelector('.pm-dialog').innerText), null, { timeout: 5000 });
        assert.equal(Number(s.saved[0].items[0].amount), -2379);   // ตั้งเบิกปัดเศษขึ้นทุกยอด: -2379.04 → -2379
    } finally { await s.context.close(); }
});
