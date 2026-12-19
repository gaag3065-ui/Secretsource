// กล่อง "ตั้งเบิกตามรอบ": บันทึกร่างอัตโนมัติ (รีเฟรชแล้วไม่หาย) · ปุ่มเลือกช่องทางจ่ายที่เคยบันทึกของบ้านเดียวกัน · ปิดกล่องแล้วโหลดเบื้องหลัง ไม่มีป้าย/ม่าน "กำลังโหลด"
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานครบ'];
const unit = (no, project) => ({ no, project, unit: `${no}/1`, status: 'ทำสัญญาแล้ว', rent: 1000, end: '31/10/2027', rentCycle: { months: 0, start: '' }, airCycle: { months: 0, start: '' }, rentSched: null, airSched: { found: false, items: [] }, nets: [], contracts: [] });
const cats = Object.fromEntries(['water', 'electric', 'gas', 'gas_recv', 'other', 'rent_adv', 'aircon', 'notice'].map(k => [k, { label: k, kind: 'month', flow: ['water', 'electric', 'other'].includes(k), states: [...STEPS, 'ไม่มีรายการ'] }]));
const EXPENSES = { success: true, month: '2026-12', today: '2026-12-15', units: [unit(1, 'บ้านเอ'), unit(2, 'บ้านบี')], records: [], flow: [], flowSteps: STEPS, flowReq: [], history: { rows: [], unreadable: 0 }, cats };
const cand = (no, cat, building, amount) => ({ key: `${no}|${cat}|2026-12`, no, cat, period: '2026-12', desc: cat === 'water' ? 'ค่าน้ำ พ.ย. 2026' : 'ค่าไฟ พ.ย. 2026', building, company: 'EC 365', amount, fee: 30, method: 'super', place: '', bank: '', acctNo: '', acctName: '', payDate: '', remark: '', files: 0 });
const CANDS = [cand(1, 'water', 'บ้านเอ 1/1', 700), cand(1, 'electric', 'บ้านเอ 1/1', 1500), cand(2, 'water', 'บ้านบี 2/1', 400)];
// ประวัติ: บ้านเอเคยจ่ายผ่านธนาคาร SCB (บ้านบีไม่เคย)
const BATCHES = [{ id: 'b1', status: 'done', period: 'พฤศจิกายน 2026', round: 'T.1', label: 'x', items: [{ key: '1|water|2026-11', no: 1, cat: 'water', desc: 'x', building: 'บ้านเอ 1/1', company: 'EC 365', amount: 1, method: 'bank', bank: 'SCB', acctNo: '123-4', acctName: 'นาย เอ' }] }];

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function start(size) {
    const { browser, origin } = await env();
    const s = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
    s.expenseCalls = 0;
    await s.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: { SearchData: true, ManageAccommodation: true, EditAccommodation: true, AccommodationExpenses: true, AccommodationPayments: true }, csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/expenses') { s.expenseCalls++; return json(EXPENSES); }
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: [], counts: {}, issues: [], unmatched: [], employeeDirectory: [] });
        if (url.pathname === '/api/accommodation-rooms/payments') return json({ success: true, candidates: CANDS, batches: BATCHES, itemRecords: {} });
        return json({ success: true });
    });
    s.origin = origin;
    s.openDialog = async () => {
        await s.page.goto(origin + '/accommodation.html?page=exp');
        const tile = s.page.locator('[data-sub-open="rx-util"]'); if (await tile.isVisible().catch(() => false)) await tile.click();   // รีเฟรชแล้วหน้าอาจจำว่าเปิดรายการนี้อยู่
        await s.page.locator('[data-pm-launch]').click();
        await s.page.locator('.pm-dialog tr[data-key]').first().waitFor();
    };
    return s;
}
const row = (page, key) => page.locator(`.pm-dialog tr[data-key="${key}"]`);

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`ตั้งเบิก (${name}): ร่างบันทึกอัตโนมัติ — กรอกแล้วรีเฟรช/ปิดกล่อง ข้อมูลไม่หาย`, { skip }, async () => {
        const s = await start(size);
        try {
            const { page } = s;
            await s.openDialog();
            await row(page, '1|water|2026-12').locator('[data-pm-sel]').check();
            await row(page, '1|water|2026-12').locator('[data-f="method"]').selectOption('bank');
            await row(page, '1|water|2026-12').locator('[data-f="bank"]').fill('KBank');
            await row(page, '1|water|2026-12').locator('[data-f="acctNo"]').pressSequentially('999-8');   // พิมพ์ทีละตัว ไม่ออกจากช่อง (ไม่มี blur)
            await page.locator('.pm-dialog [data-pm-top="notes"]').fill('หมายเหตุทดสอบ');
            await page.waitForTimeout(400);   // ร่างเก็บภายใน ~200ms หลังพิมพ์
            await s.openDialog();   // รีเฟรชทั้งหน้าแล้วเปิดกล่องใหม่
            const r = row(page, '1|water|2026-12');
            assert.equal(await r.locator('[data-f="method"]').inputValue(), 'bank');
            assert.equal(await r.locator('[data-f="bank"]').inputValue(), 'KBank');
            assert.equal(await r.locator('[data-f="acctNo"]').inputValue(), '999-8');
            assert.equal(await r.locator('[data-pm-sel]').isChecked(), true, 'ติ๊กเลือกไว้ยังอยู่');
            assert.equal(await page.locator('.pm-dialog [data-pm-top="notes"]').inputValue(), 'หมายเหตุทดสอบ');
            assert.equal(await row(page, '2|water|2026-12').locator('[data-f="method"]').inputValue(), 'super', 'รายการอื่นไม่ถูกแตะ');
        } finally { await s.context.close(); }
    });
}

test('ตั้งเบิก: ปุ่มเลือกช่องทางจ่ายที่เคยบันทึกของบ้านเดียวกัน — กดครั้งเดียวใส่ให้ทุกรายการของบ้านนั้น ไม่ยุ่งบ้านอื่น', { skip }, async () => {
    const s = await start({ width: 1440, height: 900 });
    try {
        const { page } = s;
        await s.openDialog();
        const chip = row(page, '1|water|2026-12').locator('[data-pm-prof]');
        assert.equal(await chip.count(), 1);
        assert.match(await chip.innerText(), /SCB.*123-4.*นาย เอ/);
        assert.equal(await row(page, '2|water|2026-12').locator('[data-pm-prof]').count(), 0, 'บ้านบีไม่เคยบันทึก จึงไม่มีปุ่ม');
        await chip.click();
        for (const k of ['1|water|2026-12', '1|electric|2026-12']) {
            const r = row(page, k);
            assert.equal(await r.locator('[data-f="method"]').inputValue(), 'bank', k);
            assert.equal(await r.locator('[data-f="bank"]').inputValue(), 'SCB', k);
            assert.equal(await r.locator('[data-f="acctNo"]').inputValue(), '123-4', k);
            assert.equal(await r.locator('[data-f="acctName"]').inputValue(), 'นาย เอ', k);
        }
        assert.equal(await row(page, '2|water|2026-12').locator('[data-f="method"]').inputValue(), 'super');
        assert.match(await page.locator('.pm-dialog .pm-msg').first().innerText(), /2 รายการของบ้านนี้/);
    } finally { await s.context.close(); }
});

test('ตั้งเบิก: ปิดกล่องแล้วหน้าค่าใช้จ่ายอัปเดตเบื้องหลัง — ไม่มีป้าย/ม่าน "กำลังโหลดข้อมูล" บังหน้า', { skip }, async () => {
    const s = await start({ width: 1440, height: 900 });
    try {
        const { page } = s;
        await s.openDialog();
        await page.evaluate(() => { window.__overlay = 0; new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches?.('.rx-loading') || n.querySelector?.('.rx-loading'))) window.__overlay++; }).observe(document.body, { childList: true, subtree: true }); });
        const before = s.expenseCalls;
        await page.locator('.pm-dialog [data-pm-close]').click();
        await page.waitForTimeout(800);
        assert.ok(s.expenseCalls > before, 'ปิดกล่องแล้วโหลดข้อมูลใหม่เบื้องหลัง');
        assert.equal(await page.evaluate(() => window.__overlay), 0, 'ไม่มีม่าน "กำลังโหลด" ขึ้นมาบังหน้า');
    } finally { await s.context.close(); }
});

test('ตั้งเบิก: ปุ่มเปลี่ยนบริษัท — รายแถวและทั้งกลุ่ม (ช่องไม่หาย เปลี่ยนแล้วย้ายกลุ่ม)', async () => {
    const s = await start({ width: 1440, height: 900 });
    try {
        const { page } = s;
        await s.openDialog();
        const dlg = page.locator('.pm-dialog');
        const rowOf = k => dlg.locator(`tr[data-key="${k}"]`);
        // เริ่มต้นไม่มีบริษัท → มีช่องกรอกอยู่แล้ว กรอกให้ทั้งกลุ่มด้วยปุ่มหัวกลุ่ม
        await dlg.locator('[data-pm-cogrp]').first().click();
        await dlg.locator('[data-pm-cogrpin]').fill('ec 365');
        await dlg.locator('[data-pm-cogrpin]').press('Enter');
        // ทุกรายการในกลุ่มเดิมเปลี่ยนเป็น EC 365 (ตัวพิมพ์ใหญ่) และมีปุ่ม "เปลี่ยน" แทนช่อง
        const btn = rowOf('1|water|2026-12').locator('[data-pm-co]');
        await btn.waitFor();
        assert.match(await btn.innerText(), /EC 365/);
        // กดปุ่มเปลี่ยนรายแถว → ช่องกรอกโผล่พร้อมค่าเดิม → เปลี่ยนเป็นบริษัทอื่น → ย้ายกลุ่ม
        await btn.click();
        const inp = rowOf('1|water|2026-12').locator('[data-f="company"]');
        assert.equal(await inp.inputValue(), 'EC 365');
        await inp.fill('ec 88s');
        await inp.press('Tab');
        await rowOf('1|water|2026-12').locator('[data-pm-co]').waitFor();
        assert.match(await rowOf('1|water|2026-12').locator('[data-pm-co]').innerText(), /EC 88S/);
        assert.match(await rowOf('1|electric|2026-12').locator('[data-pm-co]').innerText(), /EC 365/, 'รายการอื่นไม่ถูกแตะ');
    } finally { await s.context.close(); }
});
