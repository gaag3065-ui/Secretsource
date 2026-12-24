// หน้าประกันทั้งหน้า: ป้ายสถานะถูกต้อง · ข้อความค้าง · ตัวเลขวงเงิน · ป้ายวันเวลาอ่านได้ · แถบลัดไม่ทับหัวข้อ · ปุ่มไม่ล้นจอ (จอคอม iPad มือถือ) · ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const STATUSES = ['เปิดเคสและแจ้งประกันแล้ว รอเข้ารับการรักษา', 'พนักงานส่งบิลค่ารักษาแล้ว รอ GA ตรวจและปิดเคส', 'ปิดเคส เอกสารและบัญชีครบถ้วน'];
const cases = STATUSES.map((statusText, i) => ({ targetRowNumber: 10 + i, CaseIdNew: String(1536 - i), employeeName: 'พนักงาน ทดสอบ', company: 'CALL 365', workLocation: 'GE', hospital: 'อื่นๆ พื้นที่ GE', symptoms: 'ปวดหัว', treatmentDateTime: '20/12/2026 10:17', statusText, DocumentsAttached: '-' }));
const EMP = { colG: 'พนักงาน ทดสอบ', colB: 'CALL 365', colC: 'IC0000001', colD: 'M', colE: 'E001', colJ: 'on work', colK: 'GE', colAV: '20000', colAW: '100000', colBA: '18500', colBB: '100000', history: cases };
const SIZES = [['จอคอม', { viewport: { width: 1440, height: 900 } }], ['iPad', { viewport: { width: 904, height: 1180 }, hasTouch: true, isMobile: true }], ['มือถือ', { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }]];

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

for (const [name, options] of SIZES) test(`หน้าประกัน (${name})`, { skip }, async () => {
    const { browser, origin } = await env();
    const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
    try {
        const page = await context.newPage(), problems = [];
        page.on('pageerror', e => problems.push(e.message));
        const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
        await context.route(`${API_ORIGIN}/**`, route => {
            const req = route.request(), url = new URL(req.url());
            if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
            const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
            if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: {}, csrfToken: 't' });
            if (url.pathname === '/api/search') return json({ success: true, employees: [EMP] });
            return json({ success: true, records: [], history: [], data: [], nextId: '1540' });
        });
        await page.goto(origin + '/search.html#all');
        await page.waitForSelector('#claimForm.employee-not-selected');
        await page.waitForLoadState('networkidle');

        // ป้าย "วันเวลาในระบบ" ต้องอ่านออกบนพื้นขาว (สีเข้ม ไม่ใช่สีมินต์อ่อน)
        const brightness = await page.locator('#headerDateTimeContainer > span').first().evaluate(e => { const [r, g, b] = getComputedStyle(e).color.match(/\d+/g).map(Number); return (r * 299 + g * 587 + b * 114) / 1000; });
        assert.ok(brightness < 160, `ป้ายวันเวลาจางเกินไป (ความสว่าง ${Math.round(brightness)})`);
        // แถบลัดต้องทึบเต็มความกว้าง ไม่ให้หัวข้อโผล่ข้างๆ ตอนเลื่อน
        const widths = await page.evaluate(() => [document.querySelector('#insuranceJumpNav').getBoundingClientRect().width, document.querySelector('.insurance-workspace-layout').clientWidth]);
        assert.ok(widths[0] >= widths[1] - 30, `แถบลัดกว้าง ${widths[0]} จาก ${widths[1]}`);

        await page.fill('#keywordInput', 'ทดสอบ');
        await page.click('#searchBtn');
        await page.waitForSelector('#resultsList .employee-result-option');
        if (!(await page.locator('#hiddenInsuranceId').inputValue())) await page.locator('.employee-result-option').first().click();
        await page.waitForFunction(() => !document.querySelector('#claimForm').classList.contains('employee-not-selected'));
        await page.waitForSelector('.hc-pill');
        assert.doesNotMatch(await page.locator('.open-case-search-section').innerText(), /กรุณาคลิกเลือกพนักงาน/, 'เลือกแล้วต้องไม่ค้างคำว่าให้เลือก');
        assert.match(await page.locator('.limit-summary').innerText(), /18,500/, 'ยอดคงเหลือต้องมีตัวคั่นหลักพัน');

        // เคสที่ยังไม่ปิดต้องไม่ขึ้นป้ายสีเดียวกับปิดแล้ว ("เปิดเคส" มีคำว่า "ปิดเคส" ซ้อนอยู่)
        const stages = await page.evaluate(() => [...document.querySelectorAll('.hc-pill')].map(p => [p.textContent.trim(), p.classList.contains('is-closed')]));
        for (const [text, closed] of stages) assert.equal(closed, text.startsWith('ปิดเคส'), `ป้าย "${text}"`);
        const badges = await page.evaluate(list => list.map(t => [t, getTreatmentStatusBadgeStyle(t).includes('#dcfce7')]), STATUSES);
        assert.deepEqual(badges.map(b => b[1]), [false, false, true]);
        assert.deepEqual(await page.evaluate(list => list.map(historyStepStage), STATUSES), ['pending', 'billing', 'closed']);

        // ปุ่มเพิ่มรูปต้องไม่ถูกตัดขอบ
        const clipped = await page.evaluate(() => { const b = document.querySelector('#openCaseAdditional .ae-add').getBoundingClientRect(), f = document.querySelector('#claimForm').getBoundingClientRect(); return b.right - f.right; });
        assert.ok(clipped <= 1, `ปุ่มเพิ่มรูปล้นฟอร์ม ${clipped}px`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
        assert.deepEqual(problems, []);
    } finally { await context.close(); }
});
