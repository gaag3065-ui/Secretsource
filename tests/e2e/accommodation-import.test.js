// ปุ่ม "นำเข้าบิลจากโฟลเดอร์" (accommodation-import.js) — ข้อมูลจำลองทั้งหมด ดักคำขอไปหลังบ้าน
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');
const { goto } = require('./acc-nav');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานครบ'];
const flowCat = label => ({ label, kind: 'month', flow: true, states: [...STEPS, 'ไม่มีรายการ'] });
const CATS = {
    water: flowCat('ค่าน้ำ'), electric: flowCat('ค่าไฟ'), other: flowCat('ค่าอื่นๆ'),
    gas: { label: 'ค่าแก๊ส', kind: 'month', states: ['จ่ายแล้ว'] }, gas_recv: { label: 'รับค่าแก๊ส', kind: 'month', states: ['รับแล้ว'] },
    rent_adv: { label: 'ค่าเช่าล่วงหน้า', kind: 'cycle', states: ['จ่ายแล้ว'] }, aircon: { label: 'ล้างแอร์', kind: 'cycle', states: ['ทำแล้ว'] },
    notice: { label: 'แจ้งยกเลิก', kind: 'cycle', states: ['แจ้งแล้ว'] }
};
const unit = (no, project, u) => ({ no, project, unit: u, status: 'ทำสัญญาแล้ว', rent: 1000, end: '01/01/2027', rentCycle: { months: 6, start: '01/10/2026' }, airCycle: { months: 4, start: '01/10/2026' }, nets: [], contracts: [] });
const UNITS = [unit(1, 'Test Court', '5/2'), unit(2, 'Blue Sample No.31', '7/3')];
const record = (id, house, u, cat, period, photos, extra = {}) => ({ id, house, unit: u, cat, period, amount: 100, kind: '', note: 'หมายเหตุ', date: '07/11/2026', claim: 'R1', photos, ...extra });
const MANIFEST = {
    version: 1, claims: { R1: { file: 'R1/claim.pdf', date: '07/11/2026' } }, skipped: [],
    records: [
        record('a', 'Test', '5/2', 'water', '2026-10', ['R1/p1.jpg']),
        record('b', 'Blue Sample', '7/3', 'other', '2026-10', ['R1/p2.jpg'], { kind: 'internet' }),
        record('c', 'Test', '5/2', 'electric', '2026-10', []),
        record('d', 'Test', '5/2', 'electric', '2026-09', ['R1/p1.jpg']),
        record('e', 'ไม่มีในทะเบียน', '9/9', 'water', '2026-10', ['R1/p1.jpg'])
    ]
};
function folder(manifest = MANIFEST) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'imp-'));
    fs.mkdirSync(path.join(root, 'R1'));
    for (const f of ['p1.jpg', 'p2.jpg', 'claim.pdf']) fs.writeFileSync(path.join(root, 'R1', f), 'x');
    if (manifest) fs.writeFileSync(path.join(root, 'นำเข้าบิล.json'), JSON.stringify(manifest));
    return root;
}

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

// หลังบ้านจำลองที่จำสถานะจริง: ห้ามข้ามขั้น + ขั้น 2/3 ต้องมีไฟล์ · failFirst = ให้การบันทึกครั้งแรกพลาด (เลียนแบบโควตา Google)
async function open(size, { failFirst = false } = {}) {
    const { browser, origin } = await env();
    const session = await newSession(browser, size), calls = [], db = new Map();
    db.set('1|electric|2026-09', { key: '1|electric|2026-09', no: 1, cat: 'electric', period: '2026-09', status: STEPS[2], amount: '100', note: 'ตั้งเบิกรอบ R0', files: [], hist: [] });
    let fails = failFirst ? 1 : 0;
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    await session.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = (body, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, csrfToken: 'test-csrf', user: { username: 'admin', role: 'ADMIN' }, permissions: Object.fromEntries(['SearchData', 'ManageAccommodation', 'EditAccommodation', 'AccommodationExpenses'].map(p => [p, true])) });
        if (url.pathname.startsWith('/api/accommodation-rooms/expenses') && req.method() !== 'GET') {
            const body = JSON.parse(req.postData() || '{}'), key = `${body.no}|${body.cat}|${body.period}`;
            if (fails) { fails -= 1; return json({ success: false, message: 'Quota exceeded' }, 500); }
            const rec = db.get(key) || { key, no: body.no, cat: body.cat, period: body.period, status: STEPS[0], files: [], hist: [] };
            if (url.pathname.endsWith('/files')) { calls.push(['file', key, body.step, body.name]); rec.files.push({ id: 'f' + calls.length, name: body.name, step: body.step }); db.set(key, rec); return json({ success: true, files: rec.files }); }
            const next = STEPS.indexOf(body.status), now = db.has(key) ? STEPS.indexOf(rec.status) : -1;
            if (next > now + 1 || (next > 0 && !rec.files.some(f => f.step === next))) return json({ success: false, message: 'ข้ามขั้นตอนไม่ได้' }, 400);
            calls.push(['put', key, next, body.amount, body.kind]);
            db.set(key, { ...rec, status: body.status, amount: body.amount, note: body.note });
            return json({ success: true });
        }
        if (url.pathname === '/api/accommodation-rooms/expenses') return json({ success: true, month: '2026-11', today: '2026-11-12', units: UNITS, records: [], flow: [...db.values()], flowSteps: STEPS, flowReq: [], cats: CATS });
        if (url.pathname === '/api/accommodation-rooms/payments') return json({ success: true, candidates: [], batches: [], itemRecords: {} });
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: [], counts: {} });
        return json({ success: true });
    });
    await session.context.addInitScript(() => { window.__ACC_IMPORT_PACE = 0; });
    await session.page.goto(origin + '/accommodation.html');
    await session.page.waitForSelector('.dx-hub-card', { state: 'attached' });
    await goto(session.page, 'exp');
    await session.page.locator('[data-sub-open="rx-util"]').click();
    await session.page.locator('.imp-open').click();
    return { ...session, calls, db, close: () => session.context.close() };
}
const dlg = page => page.locator('dialog.imp-dialog');
const done = page => page.waitForFunction(() => /จบการนำเข้า/.test(document.querySelector('[data-imp-status]')?.textContent || ''));

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`นำเข้าบิล (${name}): ดูตัวอย่าง → ยืนยัน → ทำทีละขั้นจนตั้งเบิกแล้ว · กดซ้ำไม่ซ้ำ`, { skip }, async () => {
        const s = await open(size);
        try {
            const { page, calls, db } = s, root = folder();
            await dlg(page).locator('[data-imp-file]').setInputFiles(root);
            await dlg(page).locator('[data-imp-start]').waitFor();
            const text = await dlg(page).textContent();
            assert.match(text, /จะนำเข้า 3 รายการ/);
            assert.match(text, /หาในทะเบียนไม่พบ[^(]*\(1\)/);
            assert.match(text, /ไม่มีรูปบิล[^(]*\(1\)/);
            assert.match(text, /มีบนเว็บอยู่แล้ว[^(]*\(1\)/);
            assert.equal(calls.length, 0, 'ยังไม่ยืนยัน ต้องไม่เขียนอะไร');
            assert.ok(await dlg(page).evaluate(d => d.scrollWidth <= d.clientWidth + 1), 'กล่องต้องไม่ล้นแนวนอน');
            await dlg(page).locator('[data-imp-start]').click();
            await done(page);
            assert.match(await dlg(page).locator('[data-imp-status]').textContent(), /สำเร็จ 3\/3/);
            assert.equal(db.get('1|water|2026-10').status, STEPS[2]);
            assert.equal(db.get('2|other|2026-10').status, STEPS[2]);
            assert.equal(db.get('1|electric|2026-10').status, STEPS[0], 'ไม่มีรูปบิล = ไม่ตั้งเป็นตั้งเบิกแล้ว');
            assert.equal(calls.filter(c => c[1] === '1|electric|2026-09').length, 0, 'รายการที่ตั้งเบิกอยู่แล้วต้องไม่ถูกแตะ');
            assert.deepEqual(calls.filter(c => c[1] === '1|water|2026-10').map(c => [c[0], c[2]]), [['file', 1], ['file', 2], ['put', 1], ['put', 2]]);
            const before = calls.length;
            await dlg(page).locator('[data-imp-file]').setInputFiles(root);
            await page.waitForFunction(() => /ไม่มีรายการใหม่/.test(document.querySelector('[data-imp-status]')?.textContent || ''));
            assert.equal(calls.length, before);
            await dlg(page).locator('[data-imp-close]').click();
            assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
            assert.deepEqual(s.problems.filter(p => !/status of [45]\d\d/.test(p)), []);
        } finally { await s.close(); }
    });
}
test('นำเข้าบิล: บันทึกพลาดครั้งแรก → รอแล้วลองใหม่เองจนครบ · โฟลเดอร์ผิด → แจ้งข้อความ ไม่เขียนอะไร', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 }, { failFirst: true });
    try {
        const { page } = s;
        await dlg(page).locator('[data-imp-file]').setInputFiles(folder(null));
        await page.waitForFunction(() => /ไม่พบไฟล์/.test(document.querySelector('[data-imp-status]')?.textContent || ''));
        assert.equal(await dlg(page).locator('[data-imp-start]').isVisible(), false);
        await dlg(page).locator('[data-imp-file]').setInputFiles(folder());
        await dlg(page).locator('[data-imp-start]').click();
        await done(page);
        assert.match(await dlg(page).locator('[data-imp-status]').textContent(), /สำเร็จ 3\/3/);
    } finally { await s.close(); }
});

test('นำเข้าบิล: ข้อมูลเดิมบนเว็บที่ยอดต่าง/อยู่คนละเดือน → ไม่ทับ ไม่สร้างซ้ำ และบอกเหตุผล', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 });
    try {
        const { page, db, calls } = s;
        db.set('1|water|2026-10', { key: '1|water|2026-10', no: 1, cat: 'water', period: '2026-10', status: STEPS[1], amount: '999', note: '', files: [], hist: [] });
        db.set('2|other|2026-11', { key: '2|other|2026-11', no: 2, cat: 'other', period: '2026-11', status: STEPS[4], amount: '100', note: '', files: [], hist: [] });
        await dlg(page).locator('[data-imp-file]').setInputFiles(folder());
        await dlg(page).locator('[data-imp-start]').waitFor();
        const text = await dlg(page).textContent();
        assert.match(text, /จะนำเข้า 1 รายการ/);
        assert.match(text, /ขัดกับข้อมูลบนเว็บ[^(]*\(2\)/);
        assert.match(text, /ข้อมูลน้ำ\/ไฟ\/อื่นๆ เดิม 2 รายการ/);
        await dlg(page).locator('[data-imp-start]').click();
        await done(page);
        assert.ok(calls.every(c => c[1] === '1|electric|2026-10'), 'ต้องไม่แตะรายการที่ขัดกัน');
        assert.equal(db.get('1|water|2026-10').amount, '999');
    } finally { await s.close(); }
});
