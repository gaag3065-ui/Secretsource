// แท็บ ② รับเงิน: ช่องใหญ่ต่อประเภท (ซุปเปอร์/นิติบุคคล/ธนาคาร) → ในธนาคารแยกต่อธนาคาร → ก้อนต่อเลขบัญชี · ไม่มีปุ่ม "ส่งสรุปการเบิก (PDF รูปบิล)" ทั้งแท็บ ① และ ②
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const STEPS = ['ตามบิลกับเจ้าของบ้าน', 'ได้รับบิลและลงเว็บแล้ว', 'ตั้งเบิกแล้ว', 'ได้รับเงินแล้ว', 'จ่ายบิลและส่งหลักฐานครบ'];
const unit = (no, project) => ({ no, project, unit: `${no}/1`, status: 'ทำสัญญาแล้ว', rent: 1000, end: '31/10/2027', rentCycle: { months: 0, start: '' }, airCycle: { months: 0, start: '' }, rentSched: null, airSched: { found: false, items: [] }, nets: [], contracts: [] });
const cats = Object.fromEntries(['water', 'electric', 'gas', 'gas_recv', 'other', 'rent_adv', 'aircon', 'notice'].map(k => [k, { label: k, kind: 'month', flow: ['water', 'electric', 'other'].includes(k), states: [...STEPS, 'ไม่มีรายการ'] }]));
const EXPENSES = { success: true, month: '2026-12', today: '2026-12-15', units: [unit(1, 'บ้านเอ')], records: [], flow: [], flowSteps: STEPS, flowReq: [], history: { rows: [], unreadable: 0 }, cats };
const it = (no, method, extra, amount) => ({ key: `${no}|water|2026-12`, no, cat: 'water', period: '2026-12', desc: 'ค่าน้ำ', building: `บ้าน${no} ${no}/1`, company: 'EC 365', amount, fee: 0, method, place: '', bank: '', acctNo: '', acctName: '', ...extra });
const ITEMS = [
    it(1, 'bank', { bank: 'Commercial Bank', acctNo: '111', acctName: 'ก' }, 100), it(2, 'bank', { bank: 'Commercial Bank', acctNo: '222', acctName: 'ข' }, 200),
    it(3, 'bank', { bank: 'Nations Trust Bank', acctNo: '333', acctName: 'ค' }, 300),
    it(4, 'condo', { place: 'อาคาร A' }, 400), it(5, 'condo', { place: 'อาคาร B' }, 500), it(6, 'super', { fee: 30 }, 600),
];
const BATCHES = [{ id: 'b1', status: 'requested', period: 'ธันวาคม 2026', round: 'T.2', label: 'ธันวาคม 2026 T.2', items: ITEMS, paid: {}, deliver: {} }];

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`รับเงิน (${name}): รวมเป็นช่องต่อประเภท → ต่อธนาคาร → ต่อบัญชี · ไม่มีปุ่ม PDF รูปบิล`, { skip }, async () => {
        const { browser, origin } = await env();
        const s = await newSession(browser, size);
        try {
            const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
            await s.context.route(`${API_ORIGIN}/**`, route => {
                const req = route.request(), url = new URL(req.url());
                if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
                const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
                if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: { SearchData: true, ManageAccommodation: true, EditAccommodation: true, AccommodationExpenses: true, AccommodationPayments: true }, csrfToken: 't' });
                if (url.pathname === '/api/accommodation-rooms/expenses') return json(EXPENSES);
                if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: [], counts: {}, issues: [], unmatched: [], employeeDirectory: [] });
                if (url.pathname === '/api/accommodation-rooms/payments') return json({ success: true, candidates: [], batches: BATCHES, itemRecords: Object.fromEntries(ITEMS.map(i => [i.key, { idx: 2, files: [] }])) });
                return json({ success: true });
            });
            const { page } = s;
            await page.goto(origin + '/accommodation.html?page=exp');
            const tile = page.locator('[data-sub-open="rx-util"]'); if (await tile.isVisible().catch(() => false)) await tile.click();
            await page.locator('[data-pm-launch]').click();
            await page.locator('.pm-dialog [data-pm-tab="receive"]').first().click();
            await page.locator('.pm-sec').first().waitFor();
            assert.equal(await page.locator('.pm-dialog [data-pm-pdf]').count(), 0, 'ไม่มีปุ่ม PDF รูปบิล');
            assert.equal(await page.getByText('ส่งสรุปการเบิก (PDF รูปบิล)').count(), 0);
            assert.deepEqual(await page.locator('.pm-sec').evaluateAll(l => l.map(e => e.dataset.pmSec)), ['super', 'condo', 'bank'], 'หนึ่งช่องต่อประเภท');
            assert.equal(await page.locator('.pm-sec[data-pm-sec="condo"] .pm-group').count(), 2, 'นิติบุคคลทุกแห่งอยู่ช่องเดียว');
            const banks = await page.locator('.pm-sec[data-pm-sec="bank"] .pm-sub').evaluateAll(l => l.map(e => [e.dataset.pmBank, e.querySelectorAll('.pm-group').length, e.querySelector('h5 b').textContent]));
            assert.deepEqual(banks, [['Commercial Bank', 2, 'LKR 300.00'], ['Nations Trust Bank', 1, 'LKR 300.00']], 'ธนาคารเดียวกันรวมกัน แล้วแยกบัญชี');
            assert.match(await page.locator('.pm-sec[data-pm-sec="bank"] > h3 b').textContent(), /LKR 600\.00/);
            const over = await page.locator('.pm-dialog').evaluate(d => [...d.querySelectorAll('.pm-sec, .pm-sub, .pm-group')].filter(e => e.getBoundingClientRect().right > d.getBoundingClientRect().right + 1).length); assert.equal(over, 0, 'ไม่มีช่องล้นกรอบกล่อง');
        } finally { await s.context.close(); }
    });
}