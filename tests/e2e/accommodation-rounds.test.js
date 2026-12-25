// หน้า "ค่าน้ำ ค่าไฟ ค่าแก๊ส ค่าอื่นๆ (สาธารณูปโภค)": ปุ่ม "ตั้งเบิกตามรอบ" · ป้ายรอบตั้งเบิก T.1–T.3 / รายการคงค้างบนกล่องเดือน · ไม่แสดงบ้านที่ยังไม่ทำสัญญา
// กล่องตั้งเบิกมีปุ่มสีฟ้า "ตั้งเบิกค่าล้างแอร์" (เฉพาะรอบที่ครบกำหนดภายใน 30 วัน) · กล่อง "รอบล้างแอร์" แสดงประวัติ 3 เดือน
// ข้อมูลทั้งหมดเป็นข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — วันนี้ในข้อมูลจำลอง = 12 ธ.ค. 2026 (รอบ 1 = วันที่ 7–13)
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');
const { goto } = require('./acc-nav');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const perms = ['SearchData', 'ManageAccommodation', 'EditAccommodation', 'AccommodationFlow', 'AccommodationExpenses', 'AccommodationStatusNote', 'AccommodationPayments'];
const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานครบ'];
const flowCat = label => ({ label, kind: 'month', flow: true, states: [...STEPS, 'ไม่มีรายการ'] });
const CATS = {
    water: flowCat('ค่าน้ำ'), electric: flowCat('ค่าไฟ'), other: flowCat('ค่าอื่นๆ (สาธารณูปโภค)'),
    gas: { label: 'ค่าแก๊ส', kind: 'month', states: ['จ่ายแล้ว', 'ยังไม่จ่าย', 'ไม่มีรายการ'] }, gas_recv: { label: 'รับค่าแก๊สจากพนักงาน', kind: 'month', states: ['รับแล้ว', 'ยังไม่รับ', 'ไม่มีรายการ'] },
    rent_adv: { label: 'รอบจ่ายค่าเช่าล่วงหน้า', kind: 'cycle', states: ['จ่ายแล้ว', 'ยังไม่จ่าย'] }, aircon: { label: 'รอบล้างแอร์', kind: 'cycle', states: ['ทำแล้ว', 'ยังไม่ทำ'] },
    aircon_pay: { label: 'ค่าล้างแอร์ (ตั้งเบิก)', kind: 'cycle', flow: true, states: [...STEPS, 'ไม่มีรายการ'] },
    notice: { label: 'แจ้งยกเลิกเช่าล่วงหน้า 3 เดือน', kind: 'cycle', states: ['แจ้งแล้ว', 'ยังไม่แจ้ง', 'ต่อสัญญาใหม่แล้ว'] }
};
const airSched = { found: true, start: '01/10/2026', end: '30/09/2027', every: 4, unreadable: 0, items: [{ n: 1, date: '01/10/2026', done: true }, { n: 2, date: '20/12/2026', done: false }, { n: 3, date: '01/04/2027', done: false }] };
const unit = (n, status = 'ทำสัญญาแล้ว') => ({ no: n, project: n === 4 ? 'บ้านยังไม่เซ็น' : `อาคารทดสอบ ${n}`, unit: `U${n}`, status, rent: 100000, end: '01/01/2027', rentCycle: { months: 6, start: '01/10/2026' }, airCycle: { months: 4, start: '01/10/2026' }, airSched: n === 1 ? airSched : null, nets: [], contracts: [] });
const doneRows = () => [1, 2, 3].flatMap(no => ['water', 'electric', 'other'].map(cat => ({ key: `${no}|${cat}|2026-12`, no, cat, period: '2026-12', status: STEPS[4], amount: '100', date: '05/12/2026', files: [], hist: [] })));
const batch = (n, id) => ({ id, label: `ธันวาคม 2026 T.${n}`, period: 'ธันวาคม 2026', round: `T.${n}`, status: 'requested', items: [{ key: `1|water|2026-1${n}`, no: 1, cat: 'water', amount: 100 }] });
const airOnly = { id: 'ba', label: 'ธันวาคม 2026 T.1', period: 'ธันวาคม 2026', round: 'T.1', status: 'requested', items: [{ key: '1|aircon_pay|2026-12-20', no: 1, cat: 'aircon_pay', amount: 100 }] };

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size, { batches = [], payStatus = 200, flow = [], records = [] } = {}) {
    const { browser, origin } = await env();
    const session = await newSession(browser, size), puts = [];
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    await session.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = (body, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, csrfToken: 'test-csrf', user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: Object.fromEntries(perms.map(p => [p, true])) });
        if (url.pathname === '/api/accommodation-rooms/expenses') return json({ success: true, month: '2026-12', today: '2026-12-12', units: [1, 2, 3].map(n => unit(n)).concat(unit(4, 'ยังไม่ทำสัญญา')), records, flow, flowSteps: STEPS, flowReq: [], cats: CATS });
        if (url.pathname === '/api/accommodation-rooms/payments' && req.method() === 'GET') return payStatus === 200 ? json({ success: true, candidates: [], batches, itemRecords: {} }) : json({ success: false, message: 'ไม่มีสิทธิ์' }, payStatus);
        if (url.pathname === '/api/accommodation-rooms/payments/batches' && req.method() === 'PUT') { const body = JSON.parse(req.postData() || '{}'); puts.push(body); return json({ success: true, batch: { ...body, id: 'bnew' }, candidates: [], batches: [{ ...body, id: 'bnew' }], itemRecords: {} }); }
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: [], counts: {} });
        return json({ success: true });
    });
    await session.page.goto(origin + '/accommodation.html');
    await session.page.waitForSelector('.dx-hub-card', { state: 'attached' });
    return { ...session, puts, close: () => session.context.close() };
}
async function toUtil(page) { await goto(page, 'exp'); await page.locator('[data-sub-open="rx-util"]').click(); await page.locator('.rx-page[data-box="rx-util"] .rx-mstrip').waitFor(); }
const run = (size, options, fn) => async () => { const s = await open(size, options); try { await fn(s); assert.deepEqual(s.problems.filter(p => !/status of 4\d\d|status of 5\d\d/.test(p)), [], 'ต้องไม่มี error ใน console/หน้าเว็บ'); } finally { await s.close(); } };
const month = (page, label) => page.locator('.rx-mstep', { hasText: label });

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`ตั้งเบิกตามรอบ (${name}): ปุ่มเด่นอยู่หน้าสาธารณูปโภค · ป้ายรอบ T.1 + คงค้างบนกล่องเดือน · ไม่แสดงบ้านที่ยังไม่ทำสัญญา`, { skip }, run(size, {}, async ({ page }) => {
        await page.locator('.as-actions').getByText('จัดการรายงานทุกขั้นตอน').waitFor({ state: 'detached' }).catch(() => {});
        assert.equal(await page.getByText('จัดการรายงานทุกขั้นตอน', { exact: true }).count(), 0, 'ปุ่มเดิมต้องไม่อยู่บนหัวหน้าแล้ว (กล่องตั้งเบิกเป็นหัวข้อในกล่องเท่านั้น)');
        await goto(page, 'exp');
        assert.equal(await page.locator('.rd-open').isVisible(), false, 'หน้าการ์ดค่าใช้จ่ายยังไม่แสดงปุ่ม');
        await toUtil(page);
        const btn = page.locator('.rd-open');
        await btn.waitFor();
        assert.match(await btn.textContent(), /ตั้งเบิกตามรอบ/);
        await page.waitForFunction(() => /รอบตั้งเบิก T\.1/.test(document.querySelector('.rd-open')?.textContent || ''));
        const now = month(page, 'ธ.ค. 2569');
        assert.match(await now.textContent(), /รอบตั้งเบิก T\.1/);
        assert.match(await now.textContent(), /มีรายการคงค้าง 9 รายการ/, '3 ยูนิตที่ทำสัญญาแล้ว × น้ำ/ไฟ/อื่นๆ');
        assert.doesNotMatch(await month(page, 'พ.ย. 2569').textContent(), /คงค้าง|รอบตั้งเบิก/, 'เดือนที่ยังไม่เคยบันทึกไม่แจ้งค้าง');
        const text = await page.locator('.rx-page[data-box="rx-util"]').textContent();
        assert.doesNotMatch(text, /บ้านยังไม่เซ็น/, 'บ้านที่ยังไม่ทำสัญญาต้องไม่อยู่ในหน้าน้ำ/ไฟ');
        assert.equal(await page.locator('.rx-page[data-box="rx-util"] tbody tr').count(), 3);
        assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
    }));

    test(`ตั้งเบิกตามรอบ (${name}): ตั้ง T.1 แล้วรอบถัดไป = T.2 · ครบ 3 รอบและไม่มีค้าง = ตั้งเบิกครบทุกบิล · ชุดล้างแอร์ล้วนไม่นับเป็นรอบ`, { skip }, async () => {
        let s = await open(size, { batches: [batch(1, 'b1')] });
        try { await toUtil(s.page); await s.page.waitForFunction(() => /รอบตั้งเบิก T\.2/.test(document.querySelector('.rx-mstep.is-current')?.textContent || '')); } finally { await s.close(); }
        s = await open(size, { batches: [airOnly] });
        try { await toUtil(s.page); await s.page.waitForFunction(() => /รอบตั้งเบิก T\.1/.test(document.querySelector('.rx-mstep.is-current')?.textContent || '')); } finally { await s.close(); }
        s = await open(size, { batches: [batch(1, 'b1'), batch(2, 'b2'), batch(3, 'b3')], flow: doneRows() });
        try {
            await toUtil(s.page);
            await s.page.waitForFunction(() => /ตั้งเบิกครบทุกบิล/.test(document.querySelector('.rx-mstep.is-current')?.textContent || ''));
            assert.doesNotMatch(await month(s.page, 'ธ.ค. 2569').textContent(), /คงค้าง/);
            assert.match(await s.page.locator('.rd-open').textContent(), /ตั้งเบิกครบทุกบิล/);
        } finally { await s.close(); }
        s = await open(size, { batches: [batch(1, 'b1'), batch(2, 'b2'), batch(3, 'b3')] });   // ตั้งเบิกครบ 3 รอบ แต่ยังมีบิลค้าง → ไม่บอกว่าครบ
        try {
            await toUtil(s.page);
            await s.page.waitForFunction(() => /คงค้าง 9 รายการ/.test(document.querySelector('.rx-mstep.is-current')?.textContent || ''));
            assert.doesNotMatch(await month(s.page, 'ธ.ค. 2569').textContent(), /ตั้งเบิกครบทุกบิล/);
        } finally { await s.close(); }
    });

    test(`ตั้งเบิกตามรอบ (${name}): ไม่มีสิทธิ์อ่านชุดตั้งเบิก → ไม่แสดงรอบ แต่ยังแจ้งรายการคงค้าง ไม่ error`, { skip }, run(size, { payStatus: 403 }, async ({ page }) => {
        await toUtil(page);
        const now = month(page, 'ธ.ค. 2569');
        assert.match(await now.textContent(), /มีรายการคงค้าง 9 รายการ/);
        assert.doesNotMatch(await now.textContent(), /รอบตั้งเบิก/);
        assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
    }));

    test(`ตั้งเบิกค่าล้างแอร์ (${name}): ปุ่มสีฟ้าขนาดเท่าปุ่มสร้างชุด · แสดงเฉพาะรอบภายใน 30 วัน · ติ๊ก → สร้างชุดเป็นหมวด aircon_pay · ซ่อนรอบที่อยู่ในชุดแล้ว`, { skip }, async () => {
        const s = await open(size);
        try {
            const { page } = s;
            await toUtil(page);
            await page.locator('.rd-open').click();
            const dialog = page.locator('dialog.pm-dialog');
            await dialog.locator('[data-pm-create]').waitFor();
            const air = dialog.locator('[data-pm-air]');
            // ปุ่มถูกวาดตั้งแต่ตอน "กำลังโหลด…" แล้วกล่องถูกวาดใหม่ทั้งกล่องเมื่อข้อมูลมา — รอรอบสุดท้ายก่อนวัดตำแหน่ง
            await page.waitForFunction(() => { const m = document.querySelector('dialog.pm-dialog .pm-msg'); return m && !m.textContent.includes('กำลังโหลด'); });
            const [aTop, cTop] = [await air.boundingBox(), await dialog.locator('[data-pm-create]').boundingBox()];
            assert.ok(aTop.y < cTop.y, 'ปุ่มตั้งเบิกค่าล้างแอร์ต้องอยู่ด้านบน (เหนือปุ่มสร้างชุด)');
            assert.match(await air.textContent(), /ตั้งเบิกค่าล้างแอร์/);
            assert.equal(await air.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(37, 99, 235)', 'สีฟ้า');
            const [a, c] = await Promise.all([air.boundingBox(), dialog.locator('[data-pm-create]').boundingBox()]);
            assert.ok(Math.abs(a.height - c.height) <= 1, `ความสูงปุ่มต้องเท่ากัน ${a.height} vs ${c.height}`);
            await air.click();
            const rows = dialog.locator('tr[data-key]');
            await rows.first().waitFor();
            assert.deepEqual(await rows.evaluateAll(l => l.map(r => r.dataset.key)), ['1|aircon_pay|2026-10-01', '1|aircon_pay|2026-12-20'], 'รอบ 01/04/2027 เกิน 30 วัน ต้องไม่แสดง');
            assert.match(await rows.nth(1).textContent(), /อีก 8 วัน/);
            assert.equal(await air.getAttribute('aria-expanded'), 'true', 'กดแล้วแสดงรายการในหน้าเดียวกัน (ไม่เปลี่ยนหน้า) — ปุ่มยังอยู่');
            assert.equal(await dialog.locator('[data-pm-create]').count(), 1, 'ยังเป็นหน้าเดียวกัน มีปุ่มสร้างชุดอยู่');
            // ยังไม่ใส่ยอด/บริษัท → สร้างชุดไม่ได้และบอกเหตุผล
            await rows.nth(1).locator('[data-pm-sel]').check();
            await dialog.locator('[data-pm-create]').click();
            await dialog.getByText(/ยังไม่มียอด/).first().waitFor();   // ข้อความเตือนขึ้นทั้งบนและใต้ปุ่ม
            assert.equal(s.puts.length, 0);
            await rows.nth(1).locator('[data-f="amount"]').fill('4500');
            await rows.nth(1).locator('[data-f="company"]').fill('บริษัททดสอบ');
            await rows.nth(1).locator('[data-f="company"]').press('Tab');   // เปลี่ยนบริษัท = วาดตารางใหม่ (จัดกลุ่มตามบริษัท) — รอให้วาดเสร็จก่อนกดสร้างชุด
            await dialog.locator('tr[data-key] [data-f="company"]').first().waitFor();
            await dialog.locator('[data-pm-create]').click();
            await page.waitForFunction(() => document.querySelector('.pm-msg')?.textContent.includes('สร้างชุดตั้งเบิกแล้ว'), null, { timeout: 5000 }).catch(async e => { throw new Error('msg=' + await page.locator('.pm-msg').textContent() + ' puts=' + JSON.stringify(s.puts)); });
            assert.equal(s.puts.length, 1);
            assert.equal(s.puts[0].round, 'T.1', 'รอบเริ่มต้น = รอบที่จะถึง');
            assert.deepEqual(s.puts[0].items.map(i => [i.key, i.cat, String(i.amount), i.company]), [['1|aircon_pay|2026-12-20', 'aircon_pay', '4500', 'บริษัททดสอบ']]);
            // (ตัวตรวจเลย์เอาต์ทั้งหน้าไม่รู้จักกล่อง dialog ที่ลอยทับหน้า จึงตรวจเฉพาะว่ากล่องไม่ล้นจอ)
            assert.ok(await dialog.evaluate(d => d.getBoundingClientRect().width <= window.innerWidth + 1), 'กล่องตั้งเบิกต้องไม่กว้างเกินจอ');
        } finally { await s.close(); }
    });

    test(`ตั้งเบิกค่าล้างแอร์ (${name}): ไม่มีรอบใกล้ถึงหรือตั้งเบิกครบแล้ว → ขึ้นข้อความว่าไม่มีรายการ`, { skip }, async () => {
        const s = await open(size, { batches: [{ ...airOnly, items: [airOnly.items[0], { key: '1|aircon_pay|2026-10-01', no: 1, cat: 'aircon_pay', amount: 50 }] }] });
        try {
            const { page } = s;
            await toUtil(page);
            await page.locator('.rd-open').click();
            await page.locator('dialog.pm-dialog [data-pm-air]').click();
            await page.locator('dialog.pm-dialog').getByText('ไม่มีรอบล้างแอร์ที่ต้องตั้งเบิก').waitFor();
            await page.locator('dialog.pm-dialog [data-pm-air]').click();   // กดอีกครั้ง = ซ่อนรายการ
            await page.waitForFunction(() => document.querySelector('dialog.pm-dialog [data-pm-air]')?.getAttribute('aria-expanded') === 'false');
            assert.equal(await page.locator('dialog.pm-dialog').getByText('ไม่มีรอบล้างแอร์ที่ต้องตั้งเบิก').count(), 0);
        } finally { await s.close(); }
    });

    test(`รอบล้างแอร์ (${name}): ประวัติย้อนหลัง 3 เดือน — ล้างแล้ววันไหน จ่ายหรือยัง`, { skip }, run(size, { records: [{ key: '1|aircon|2026-10-01', no: 1, cat: 'aircon', period: '2026-10-01', status: 'ทำแล้ว', date: '03/10/2026', files: [], hist: [] }] }, async ({ page }) => {
        await goto(page, 'exp');
        await page.locator('[data-sub-open="rx-air"]').click();
        const list = page.locator('.rx-page[data-box="rx-air"] .ah-list');
        await list.waitFor();
        const text = await list.textContent();
        assert.match(text, /กำหนด 01\/10\/2026/);
        assert.match(text, /ล้างแล้ว 03\/10\/2026/, 'เห็นวันที่ล้างชัดเจน');
        assert.match(text, /ยังไม่ตั้งเบิก/);
        assert.doesNotMatch(text, /20\/12\/2026/, 'รอบที่ยังไม่ถึงกำหนดไม่อยู่ในประวัติ');
        assert.equal(await page.locator('.rx-page[data-box="rx-air"] tbody tr').count(), 3, 'บ้านที่ยังไม่ทำสัญญาไม่แสดง');
        assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
    }));
}

test('วันตั้งเบิก/วันนัดรับของแต่ละรอบ: T.1 7→13 · T.2 19→25 · T.3 25→1 เดือนถัดไป', { skip }, async () => {
    const { browser } = await env(), page = await browser.newPage();
    try {
        await page.addScriptTag({ path: require('node:path').resolve(__dirname, '../../assets/js/pages/accommodation-rounds.js') });
        const out = await page.evaluate(() => [['ธันวาคม 2026', 'T.1'], ['ธันวาคม 2026', 'T.2'], ['ธันวาคม 2026', 'T.3'], ['พฤศจิกายน 2569', 't3'], ['ธันวาคม 2026', ''], ['x', 'T.1']].map(([p, r]) => window.AccRounds.schedule(p, r)));
        assert.deepEqual(out, [{ n: 1, start: 7, pay: '13/12/2026' }, { n: 2, start: 19, pay: '25/12/2026' }, { n: 3, start: 25, pay: '01/01/2027' }, { n: 3, start: 25, pay: '01/12/2026' }, null, null]);
    } finally { await page.close(); }
});
