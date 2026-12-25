// กล่อง "ตั้งเบิกตามรอบ": กรอกเครื่องหนึ่ง อีกเครื่องเห็นเหมือนกัน (ร่างกลางอยู่หลังบ้าน) — ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานครบ'];
const unit = (no, project) => ({ no, project, unit: `${no}/1`, status: 'ทำสัญญาแล้ว', rent: 1000, end: '31/10/2027', rentCycle: { months: 0, start: '' }, airCycle: { months: 0, start: '' }, rentSched: null, airSched: { found: false, items: [] }, nets: [], contracts: [] });
const cats = Object.fromEntries(['water', 'electric', 'gas', 'gas_recv', 'other', 'rent_adv', 'aircon', 'notice'].map(k => [k, { label: k, kind: 'month', flow: ['water', 'electric', 'other'].includes(k), states: [...STEPS, 'ไม่มีรายการ'] }]));
const EXPENSES = { success: true, month: '2026-12', today: '2026-12-15', units: [unit(1, 'บ้านเอ'), unit(2, 'บ้านบี')], records: [], flow: [], flowSteps: STEPS, flowReq: [], history: { rows: [], unreadable: 0 }, cats };
const cand = (no, cat, building) => ({ key: `${no}|${cat}|2026-12`, no, cat, period: '2026-12', desc: cat, building, company: 'EC 365', amount: 700, fee: 30, method: 'super', place: '', bank: '', acctNo: '', acctName: '', payDate: '', remark: '', files: 0 });
const W1 = '1|water|2026-12', E1 = '1|electric|2026-12', W2 = '2|water|2026-12';
const CANDS = [cand(1, 'water', 'บ้านเอ 1/1'), cand(1, 'electric', 'บ้านเอ 1/1'), cand(2, 'water', 'บ้านบี 2/1')];

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

// หลังบ้านจำลองที่ใช้ตัวรวมร่างแบบเดียวกันทุกเครื่อง
function backend() {
    const db = { draft: { rows: {}, sel: {}, top: {} }, stamp: 1, cands: [...CANDS], batches: [], posts: 0 };
    db.apply = ops => {
        for (const [k, v] of Object.entries(ops.rows || {})) {
            if (v === null) { delete db.draft.rows[k]; continue; }
            const row = db.draft.rows[k] || (db.draft.rows[k] = {});
            for (const [f, x] of Object.entries(v)) x === null ? delete row[f] : row[f] = x;
        }
        for (const [k, v] of Object.entries(ops.sel || {})) v ? db.draft.sel[k] = true : delete db.draft.sel[k];
        for (const [k, v] of Object.entries(ops.top || {})) v === null ? delete db.draft.top[k] : db.draft.top[k] = v;
    };
    return db;
}

async function device(db, size = { width: 1440, height: 900 }, opts = {}) {
    const { browser, origin } = await env();
    const s = await newSession(browser, size);
    s.errors = []; s.page.on('pageerror', e => s.errors.push(e.message));
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    await s.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = (body, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: opts.user || 'admin', name: 'x', role: 'ADMIN' }, permissions: { SearchData: true, ManageAccommodation: true, EditAccommodation: true, AccommodationExpenses: true, AccommodationPayments: true }, csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/expenses') return json(EXPENSES);
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: [], counts: {}, issues: [], unmatched: [], employeeDirectory: [] });
        if (url.pathname === '/api/accommodation-rooms/payments/draft') {
            if (opts.old) return json({}, 404);
            if (req.method() === 'POST') { db.posts++; db.apply(req.postDataJSON().ops || {}); }
            return json({ success: true, draft: db.draft, stamp: db.stamp });
        }
        if (url.pathname === '/api/accommodation-rooms/payments') return json({ success: true, candidates: db.cands, batches: db.batches, itemRecords: {} });
        return json({ success: true });
    });
    s.open = async () => {
        await s.page.goto(origin + '/accommodation.html?page=exp');
        const tile = s.page.locator('[data-sub-open="rx-util"]'); if (await tile.isVisible().catch(() => false)) await tile.click();
        await s.page.locator('[data-pm-launch]').click();
        await s.page.locator('.pm-dialog tr[data-key]').first().waitFor();
    };
    return s;
}
const row = (s, key) => s.page.locator(`.pm-dialog tr[data-key="${key}"]`);
const until = async (fn, what, ms = 12000) => { const end = Date.now() + ms; for (;;) { if (await fn().catch(() => false)) return; if (Date.now() > end) assert.fail('รอไม่สำเร็จ: ' + what); await new Promise(r => setTimeout(r, 200)); } };
const value = (s, key, f) => row(s, key).locator(`[data-f="${f}"]`).inputValue();

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`ร่างกลาง (${name}): กรอก/ติ๊กเครื่องหนึ่ง อีกเครื่องเห็นเอง ทั้งตอนเปิดใหม่และตอนเปิดค้างไว้`, { skip }, async () => {
        const db = backend(), a = await device(db), b = await device(db, size, { user: 'other' });
        try {
            await a.open();
            await row(a, W1).locator('[data-pm-sel]').check();
            await row(a, W1).locator('[data-f="method"]').selectOption('bank');
            await row(a, W1).locator('[data-f="bank"]').pressSequentially('HNB');
            await a.page.locator('.pm-dialog [data-pm-top="notes"]').fill('หมายเหตุจากเครื่อง A');
            await until(async () => db.draft.rows[W1]?.bank === 'HNB' && db.draft.top.notes === 'หมายเหตุจากเครื่อง A', 'ส่งขึ้นหลังบ้าน');

            await b.open();
            assert.equal(await value(b, W1, 'bank'), 'HNB');
            assert.equal(await row(b, W1).locator('[data-pm-sel]').isChecked(), true);
            assert.equal(await b.page.locator('.pm-dialog [data-pm-top="notes"]').inputValue(), 'หมายเหตุจากเครื่อง A');

            // เปิดค้างไว้ทั้งสองเครื่อง: B แก้ → A เห็นเอง
            await row(b, W1).locator('[data-f="acctNo"]').fill('072010039677');
            await row(b, W2).locator('[data-pm-sel]').check();
            await until(async () => await value(a, W1, 'acctNo') === '072010039677' && await row(a, W2).locator('[data-pm-sel]').isChecked(), 'A เห็นของ B');
            assert.equal(await value(a, W1, 'bank'), 'HNB', 'ของ A ไม่หาย');

            // เอาติ๊กออกที่ A → B เอาออกตาม
            await row(a, W2).locator('[data-pm-sel]').uncheck();
            await until(async () => !(await row(b, W2).locator('[data-pm-sel]').isChecked()), 'B เอาติ๊กออกตาม');
            assert.deepEqual([...a.errors, ...b.errors], []);
        } finally { await a.context.close(); await b.context.close(); }
    });
}

test('ร่างกลาง: กำลังพิมพ์อยู่ เครื่องอื่นแก้ช่องอื่น — ช่องที่พิมพ์ไม่หลุดโฟกัส ข้อความไม่หาย', { skip }, async () => {
    const db = backend(), a = await device(db), b = await device(db);
    try {
        await a.open(); await b.open();
        await row(a, W1).locator('[data-f="method"]').selectOption('bank');
        const box = row(a, W1).locator('[data-f="acctName"]');
        await box.click();
        await box.pressSequentially('M K Tech');
        await row(b, W2).locator('[data-pm-sel]').check();
        await a.page.waitForTimeout(4500);
        await a.page.keyboard.type('nets');
        assert.equal(await box.inputValue(), 'M K Technets');
        await until(async () => await row(a, W2).locator('[data-pm-sel]').isChecked(), 'A เห็นติ๊กของ B หลังหยุดพิมพ์', 20000);
        assert.equal(await box.inputValue(), 'M K Technets');
        assert.equal(await a.page.evaluate(() => document.activeElement?.dataset?.f), 'acctName');
        await until(async () => await value(b, W1, 'acctName') === 'M K Technets', 'B ได้ข้อความครบ');
    } finally { await a.context.close(); await b.context.close(); }
});

test('ร่างกลาง: ของเดิมที่ค้างในเครื่องถูกส่งขึ้นโดยไม่ทับของที่มีอยู่ในกลาง', { skip }, async () => {
    const db = backend();
    db.apply({ rows: { [W1]: { method: 'bank', bank: 'กลาง' } }, sel: { [W1]: true } });
    const a = await device(db);
    try {
        await a.context.addInitScript(([w1, e1]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('pmDraft:v1', JSON.stringify({ at: Date.now(), by: 'admin', top: null, sel: [e1], rows: { [w1]: { bank: 'เครื่องเก่า', acctNo: '55' }, [e1]: { method: 'bank', bank: 'SCB' } } })); } }, [W1, E1]);
        await a.open();
        assert.equal(await value(a, W1, 'bank'), 'กลาง');
        assert.equal(await value(a, W1, 'acctNo'), '55');
        assert.equal(await value(a, E1, 'bank'), 'SCB');
        await until(async () => db.draft.rows[E1]?.bank === 'SCB' && db.draft.sel[E1] && db.draft.rows[W1].acctNo === '55' && db.draft.rows[W1].bank === 'กลาง', 'ส่งของเดิมขึ้น');
    } finally { await a.context.close(); }
});

test('ร่างกลาง: เครื่องอื่นสร้างชุดตั้งเบิกแล้ว — รายการหายจากตารางเครื่องนี้เอง', { skip }, async () => {
    const db = backend(), a = await device(db);
    try {
        await a.open();
        await row(a, W1).locator('[data-pm-sel]').check();
        await until(async () => db.draft.sel[W1], 'ส่งติ๊ก');
        db.batches = [{ id: 'b9', status: 'requested', period: 'ธันวาคม 2026', round: 'T.3', label: 'x', items: [{ ...CANDS[0] }] }];
        db.cands = CANDS.slice(1); delete db.draft.sel[W1]; db.stamp++;
        await until(async () => await a.page.locator(`.pm-dialog tr[data-key="${W1}"]`).count() === 0, 'รายการหายจากตาราง');
        assert.equal(await row(a, E1).count(), 1);
    } finally { await a.context.close(); }
});

test('ร่างกลาง: หลังบ้านรุ่นเก่า (404) ยังกรอกและเก็บในเครื่องได้เหมือนเดิม พร้อมบอกว่ายังไม่ซิงก์', { skip }, async () => {
    const db = backend(), a = await device(db, { width: 390, height: 800 }, { old: true });
    try {
        await a.open();
        await row(a, W1).locator('[data-pm-sel]').check();
        await a.page.waitForTimeout(600);
        await a.open();
        assert.equal(await row(a, W1).locator('[data-pm-sel]').isChecked(), true);
        assert.match(await a.page.locator('.pm-dialog [data-pm-sync]').innerText(), /ยังไม่ซิงก์/);
        assert.deepEqual(a.errors, []);
    } finally { await a.context.close(); }
});

test('ร่างกลาง: เปิดหน้าใหม่โดยไม่ได้แก้อะไร ต้องไม่เอาค่าเก่าของเครื่องตัวเองไปทับของเครื่องอื่น', { skip }, async () => {
    const db = backend(), a = await device(db);
    try {
        await a.open();
        await row(a, W1).locator('[data-f="method"]').selectOption('bank');
        await row(a, W1).locator('[data-f="bank"]').fill('HNB');
        await until(async () => db.draft.rows[W1]?.bank === 'HNB', 'ส่งขึ้นกลาง');
        await a.page.waitForTimeout(800);
        await a.page.goto('about:blank');
        db.apply({ rows: { [W1]: { bank: 'BOC' } } });   // อีกเครื่องแก้
        await a.open();
        await a.page.waitForTimeout(4000);
        assert.equal(db.draft.rows[W1].bank, 'BOC');
        assert.equal(await value(a, W1, 'bank'), 'BOC');
    } finally { await a.context.close(); }
});

test('ร่างกลาง: เคอร์เซอร์ค้างในช่อง แล้วเครื่องอื่นแก้ช่องนั้น — แสดงค่าใหม่และไม่ส่งค่าเก่ากลับ', { skip }, async () => {
    const db = backend(), a = await device(db);
    try {
        await a.open();
        const notes = a.page.locator('.pm-dialog [data-pm-top="notes"]');
        await notes.click();
        await notes.pressSequentially('จาก A');
        await until(async () => db.draft.top.notes === 'จาก A', 'ส่งขึ้นกลาง');
        db.apply({ top: { notes: 'จาก B' } });
        await until(async () => await notes.inputValue() === 'จาก B', 'A เห็นค่าของ B', 20000);
        await row(a, W1).locator('[data-pm-sel]').check();
        await until(async () => db.draft.sel[W1], 'ส่งติ๊ก');
        assert.equal(db.draft.top.notes, 'จาก B');
    } finally { await a.context.close(); }
});
