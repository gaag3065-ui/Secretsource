// หน้า HR ที่พักพนักงาน (hr-housing.html): เปิดมาเห็น "บ้านทั้งหมด / สัญญาเช่า" ทันที → สรุปจำนวนบ้านด้านบน + การ์ดรายหลัง (ราคา · ระยะทาง · สัญญา)
//   ข้อมูลเป็นข้อมูลจำลองที่ดักคำขอไปหลังบ้าน — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const dmy = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
const inDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return dmy(d); };
const unit = (no, extra = {}) => ({ no, project: `ตึกทดสอบ ${no}`, unit: `${no}/1`, status: 'ทำสัญญาแล้ว', type: '3 ห้องนอน 2 ห้องน้ำ', rent: 45000, mt: '3.2', or: '5', ms: '7.5', start: '01/01/2026', end: inDays(400), remaining: '13 เดือน', noticeBy: inDays(310), contracts: [], signedLeases: [], inspections: [], ...extra });
const UNITS = [
    unit(1, { leaseSigner: 'นายทดสอบ เซ็นสัญญา', leaseAgent: 'PJ Agent', inspections: [{ id: 'f1', name: 'ตรวจห้อง.pdf', url: 'https://example.test/a.pdf' }], signedLeases: [{ id: 's1', name: 'สัญญา.pdf' }] }),
    unit(2, { end: inDays(30), rent: 0, mt: '', or: '', ms: '' }),          // ใกล้หมดสัญญา · ไม่มีราคา/ระยะทาง
    unit(3, { end: inDays(-5), leaseSigner: 'นางสาวสมหญิงนามสกุลยาวมากมายเกินปกติ ' + 'x'.repeat(70), leaseAgent: '<i>เอเย่นต์</i>' }),                                    // หมดสัญญาแล้ว
    unit(4, { status: 'รอทำสัญญา', start: '', end: '', mt: '1.5', ms: '0', rent: 30000 }),            // ยังไม่เซ็น
    unit(5, { rent: undefined, mt: undefined, or: undefined, ms: undefined })        // หลังบ้านรุ่นเก่า ยังไม่ส่งราคา/ระยะทาง
];
const PEOPLE = [{ employeeId: 'E1', name: 'สมชาย', company: 'CALL 365', building: 'ตึกทดสอบ 1', roomNo: 1 }, { employeeId: 'E2', name: 'สมหญิง', company: 'CALL 365', building: 'ตึกทดสอบ 1', roomNo: 1 }, { employeeId: 'E3', name: 'ไม่มีห้อง', company: 'X', roomNo: null }];

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size) {
    const { browser, origin } = await env();
    const session = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,OPTIONS' };
    await session.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'hr', role: 'USER' }, permissions: { AccommodationHr: true }, csrfToken: 't' });
        if (url.pathname === '/api/accommodation-hr/overview') return json({ success: true, at: Date.now(), units: UNITS, people: PEOPLE, source: 'hr-files', diag: '' });
        return json({ success: true });
    });
    await session.page.goto(origin + '/hr-housing.html');
    await session.page.waitForSelector('.hh-card', { timeout: 25000 });
    return session;
}
const wrap = (size, run) => async () => {
    const s = await open(size);
    try { await run(s.page); assert.deepEqual(s.problems, [], 'ต้องไม่มี error ในคอนโซล'); } finally { await s.context.close(); }
};
const kpi = (page, k) => page.locator(`[data-hf="${k}"] b`).textContent();

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`HR บ้านทั้งหมด (${name}): เปิดมาเห็นสรุปจำนวนบ้าน + การ์ดทุกหลัง · ราคา ระยะทาง สัญญาครบ · เลย์เอาต์ไม่ซ้อน`, { skip }, wrap(size, async page => {
        assert.equal((await page.locator('.hr-tabs .is-on').textContent()).includes('บ้านทั้งหมด'), true, 'แท็บแรกคือบ้านทั้งหมด/สัญญาเช่า');
        assert.equal(await page.locator('.hh-hero-n').textContent(), String(UNITS.length), 'ตัวเลขใหญ่ = จำนวนบ้านทั้งหมด');
        assert.equal(await page.locator('.hh-card').count(), UNITS.length);
        assert.equal(await page.locator('#hrSummary').isVisible(), true);
        assert.equal(await page.locator('#hrChips').isVisible(), false, 'หน้าบ้านไม่แสดงตัวกรองของพนักงาน');
        const box = await page.locator('.hh-card').first().boundingBox();
        if (size.width > 700) assert.ok(box && box.y < size.height, 'การ์ดใบแรกต้องอยู่ในหน้าจอแรกโดยไม่ต้องเลื่อน (จอคอม)');
        assert.deepEqual([await kpi(page, 'signed'), await kpi(page, 'process'), await kpi(page, 'soon'), await kpi(page, 'expired'), await kpi(page, 'haslease'), await kpi(page, 'hasins'), await kpi(page, 'empty')], ['4', '1', '1', '1', '1', '1', '4']);
        const c1 = page.locator('.hh-card[data-no="1"]'), c2 = page.locator('.hh-card[data-no="2"]'), c5 = page.locator('.hh-card[data-no="5"]');
        const t1 = await c1.innerText();
        assert.match(t1, /45,000/); assert.match(t1, /3\.2 กม\./); assert.match(t1, /5 กม\./); assert.match(t1, /Marina Square\s*7\.5 กม\./); assert.match(t1, /2 คน/); assert.match(t1, /สัญญาเซ็นแล้ว/); assert.match(t1, /PDF ตรวจห้อง/); assert.match(t1, /ผู้เซ็นสัญญา\s*นายทดสอบ เซ็นสัญญา/); assert.match(t1, /เอเย่นต์\s*PJ Agent/); assert.equal(await page.locator('.hh-card[data-no="2"] .hh-sign').count(), 0, 'ไม่มีข้อมูล = ไม่แสดงบรรทัด');
        assert.match(await c2.innerText(), /อีก 30 วันหมดสัญญา/); assert.match(await page.locator('.hh-card[data-no="3"]').innerText(), /หมดสัญญาแล้ว/);
        assert.match(await c5.innerText(), /ยังไม่แนบ PDF/, 'หลังบ้านรุ่นเก่าที่ไม่ส่งราคา/ระยะทาง ต้องไม่พังและแสดง –');
        assert.equal(await page.locator('.hh-cell').count(), UNITS.length, 'ผังย่อมีช่องครบทุกหลัง');
        assert.deepEqual(await page.locator('.hh-cell').evaluateAll(l => l.map(e => e.className.match(/is-(signed|process|soon|expired)/)[1])), ['signed', 'soon', 'expired', 'process', 'signed']);
        assert.deepEqual(await layoutProblems(page), []);
    }));
}

test('HR บ้านทั้งหมด: กดตัวเลขสรุปเพื่อกรอง (กดซ้ำยกเลิก) · ค้นหา · สลับไปแท็บพนักงานแล้วกลับมาได้', { skip }, wrap({ width: 1440, height: 900 }, async page => {
    await page.locator('[data-hf="soon"]').click();
    assert.deepEqual(await page.locator('.hh-card').evaluateAll(l => l.map(e => e.dataset.no)), ['2']);
    assert.equal(await page.locator('[data-hf="soon"]').getAttribute('aria-pressed'), 'true');
    await page.locator('[data-hf="soon"]').click();
    assert.equal(await page.locator('.hh-card').count(), UNITS.length, 'กดซ้ำ = ยกเลิกตัวกรอง');
    await page.locator('[data-hf="expired"]').click();
    assert.deepEqual(await page.locator('.hh-card').evaluateAll(l => l.map(e => e.dataset.no)), ['3']);
    await page.locator('#hrQ').fill('ตึกทดสอบ 9');
    assert.equal(await page.locator('.hh-card').count(), 0); assert.match(await page.locator('#hrCards').innerText(), /ไม่พบบ้าน/);
    await page.locator('#hrQ').fill(''); await page.locator('[data-hf="all"]').click();
    await page.locator('[data-view="people"]').click();
    assert.equal(await page.locator('#hrHouseWrap').isVisible(), false); assert.equal(await page.locator('#hrChips').isVisible(), true);
    assert.equal(await page.locator('#hrBody tr').count(), PEOPLE.length);
    await page.locator('[data-view="houses"]').click();
    assert.equal(await page.locator('.hh-card').count(), UNITS.length);
}));

test('HR บ้านทั้งหมด: เรียงการ์ด (ระยะทาง · ค่าเช่า · วันหมดสัญญา) ค่าว่างไปท้ายสุด · ค้นหาด้วยชื่อพนักงาน', { skip }, wrap({ width: 1440, height: 900 }, async page => {
    const order = async () => page.locator('.hh-card').evaluateAll(l => l.map(e => Number(e.dataset.no)));
    assert.deepEqual(await order(), [1, 2, 3, 4, 5]);
    for (const [sort, expected] of [['mt', [4, 1, 3, 2, 5]], ['ms', [4, 1, 3, 2, 5]], ['rentAsc', [4, 1, 3, 2, 5]], ['rentDesc', [1, 3, 4, 2, 5]], ['end', [3, 2, 1, 5, 4]], ['no', [1, 2, 3, 4, 5]]]) {
        await page.locator('#hrSort').selectOption(sort);
        assert.deepEqual(await order(), expected, 'เรียงตาม ' + sort);
    }
    assert.equal(await page.locator('#hrSort').evaluate(el => el === document.activeElement || el.isConnected), true, 'ช่องเรียงไม่ถูกสร้างใหม่ระหว่างเปลี่ยนค่า');
    await page.locator('#hrQ').fill('สมชาย');
    assert.deepEqual(await order(), [1]);
    assert.equal(await page.locator('.hh-cell:not(.is-dim)').count(), 1, 'ผังย่อทำช่องที่ไม่ตรงเงื่อนไขให้จางลง');
}));

test('HR บ้านทั้งหมด: กดเลขในผังย่อ → เลื่อนไปการ์ดหลังนั้น แม้การ์ดถูกตัวกรองซ่อนอยู่ (ล้างตัวกรองให้)', { skip }, wrap({ width: 390, height: 800 }, async page => {
    await page.locator('[data-hf="soon"]').click();
    assert.equal(await page.locator('.hh-card[data-no="3"]').count(), 0);
    await page.locator('.hh-cell[data-go="3"]').click();
    assert.equal(await page.locator('.hh-card').count(), UNITS.length, 'ตัวกรองถูกล้างเพื่อให้เห็นการ์ด');
    await page.waitForFunction(() => document.querySelector('.hh-card[data-no="3"]').classList.contains('is-flash'));
    await page.waitForFunction(() => { const r = document.querySelector('.hh-card[data-no="3"]').getBoundingClientRect(); return r.top >= 0 && r.top < window.innerHeight && r.bottom > 0; }, null, { timeout: 5000 });   // เลื่อนแบบนุ่มนวล ต้องรอให้ถึงที่
}));
