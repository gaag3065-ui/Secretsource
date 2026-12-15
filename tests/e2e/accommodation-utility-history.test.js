// ประวัติค่าน้ำ/ค่าไฟรายเดือนจากแท็บ "บันทึกค่าน้ำค่าไฟ" — ตัวเลขต้องตรงกับไฟล์ · ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const row = (project, unit, type, year, month, amount, bad = false) => ({ project, unit, company: 'EC 365 🍌', type, year, month, amount, bad });
const LONG = 'Prime - Edmonton 2 - (2 ห้องนอน) ชื่อยาวมากเป็นพิเศษ Residencies';
const ROWS = [
    row('Bagatale Court', '5/2', 'ค่าไฟ', 2026, 1, 0), row('Bagatale Court', '5/2', 'ค่าไฟ', 2026, 5, 227010.5),
    row('Bagatale Court', '5/2', 'ค่าไฟ', 2026, 6, null), row('Bagatale Court', '5/2', 'ค่าไฟ', 2026, 7, 1000), row('Bagatale Court', '5/2', 'ค่าไฟ', 2026, 7, 2000),
    row(LONG, '1/8/1', 'ค่าไฟ', 2026, 5, 1234567.89), row(LONG, '1/8/1', 'ค่าไฟ', 2026, 8, null, true), { ...row(LONG, '1/8/1', 'ค่าไฟ', 2026, 9, 0), company: 'EC 800' },
    row('Bagatale Court', '5/2', 'ค่าน้ำ', 2026, 5, 900), row('Bagatale Court', '5/2', 'ค่าไฟ', 2025, 12, 500),
    row('<img src=x onerror=window.__xss=1>', '9', 'ค่าไฟ', 2026, 1, 1)
];
const PAYLOAD = history => ({ success: true, month: '2026-12', today: '2026-12-15', units: [], records: [], flow: [], flowSteps: ['1', '2', '3', '4', '5'], flowReq: [], history,
    cats: Object.fromEntries(['water', 'electric', 'gas', 'gas_recv', 'other', 'rent_adv', 'aircon', 'notice'].map(k => [k, { label: k, kind: 'month', states: ['a', 'b'] }])) });

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size, history) {
    const { browser, origin } = await env();
    const s = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    await s.context.route(`${API_ORIGIN}/**`, route => {
        const url = new URL(route.request().url());
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: { SearchData: true, ManageAccommodation: true, EditAccommodation: true, AccommodationExpenses: true }, csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/expenses') return json(PAYLOAD(history));
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: [], counts: {}, issues: [], unmatched: [], employeeDirectory: [] });
        return json({ success: true });
    });
    await s.page.goto(origin + '/accommodation.html?page=exp');
    await s.page.locator('#roomExpenses [data-sub-open="rx-hist"]').waitFor();
    return s;
}
const clean = async locator => (await locator.textContent()).replace(/\s+/g, ' ').trim();

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['แท็บเล็ต', { width: 820, height: 1000 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`ประวัติค่าน้ำค่าไฟ: ยอดตรงกับแถวในไฟล์ กรองปี/ประเภท/ค้นหาได้ (${name})`, { skip }, async () => {
        const s = await open(size, { rows: ROWS, unreadable: 2 });
        try {
            const { page } = s;
            await page.locator('[data-sub-open="rx-hist"]').click();
            const box = page.locator('.rx-page[data-box="rx-hist"]');
            await box.locator('.uh-unit').first().waitFor();
            const total = box.locator('.uh-total');
            const card = box.locator('.uh-unit').filter({ hasText: 'Bagatale Court' });
            const cell = (scope, m) => clean(scope.locator('.uh-month').nth(m - 1));
            // ค่าเริ่มต้น = ปีล่าสุด + ค่าไฟ
            assert.match(await clean(total), /1,464,579\.39/);
            assert.match(await clean(card.locator('header')), /230,010\.50/);
            assert.match(await cell(card, 1), /ม\.ค\. ?0$/);
            assert.match(await cell(card, 2), /ก\.พ\. ?–$/);
            assert.match(await cell(card, 5), /227,010\.50$/);
            assert.match(await cell(card, 6), /ว่าง$/);
            assert.match(await cell(card, 7), /3,000$/);
            assert.match(await cell(box.locator('.uh-sum'), 5), /1,461,578\.39$/);
            assert.match(await cell(box.locator('.uh-unit').filter({ hasText: LONG }), 8), /ตรวจ$/);
            const warns = (await box.locator('.uh-warn').allTextContents()).join(' ');
            assert.match(warns, /2 แถว/);
            assert.match(warns, /1 ช่องจำนวนเงิน/);
            assert.match(await clean(box.locator('.uh-unit').filter({ hasText: LONG }).locator('header')), /EC 365 🍌, EC 800/);
            assert.equal(await page.evaluate(() => window.__xss), undefined);
            assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
            if (process.env.UX_SHOTS) await page.screenshot({ path: `${process.env.UX_SHOTS}/hist-${size.width}.png`, fullPage: true });

            await box.locator('[data-uh-type]').selectOption('ค่าน้ำ');
            assert.match(await clean(total), /900 /);
            await box.locator('[data-uh-type]').selectOption('ค่าไฟ');
            await box.locator('[data-uh-year]').selectOption('2025');
            assert.match(await clean(total), /500 /);
            await box.locator('[data-uh-year]').selectOption('2026');
            await box.locator('[data-uh-q]').pressSequentially('1/8/1');
            assert.equal(await box.locator('.uh-unit').count(), 1);
            assert.match(await clean(total), /1,234,567\.89/);
            await box.locator('[data-uh-q]').fill('ไม่มีจริง');
            assert.match(await clean(box.locator('[data-uh-body]')), /ไม่พบ/);
            assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
            assert.deepEqual(s.problems, []);
        } finally { await s.context.close(); }
    });
}

test('ประวัติค่าน้ำค่าไฟ: อ่านแท็บไม่ได้ / ยังไม่มีข้อมูล / หลังบ้านรุ่นเก่า บอกสาเหตุ ไม่โชว์ 0', { skip }, async () => {
    for (const [history, expected] of [[null, /อ่านแท็บ "บันทึกค่าน้ำค่าไฟ" ไม่ได้/], [{ rows: [], unreadable: 0 }, /ยังไม่มีรายการ/], [undefined, /ยังไม่ได้อัปเดต/]]) {
        const s = await open({ width: 390, height: 800 }, history);
        try {
            await s.page.locator('[data-sub-open="rx-hist"]').click();
            const box = s.page.locator('.rx-page[data-box="rx-hist"]');
            await box.waitFor();
            assert.match(await clean(box), expected);
            assert.equal(await box.locator('.uh-total').count(), 0);
            assert.deepEqual(await layoutProblems(s.page, { overflow: true }), []);
            assert.deepEqual(s.problems, []);
        } finally { await s.context.close(); }
    }
});
