// หน้าประกันบน iPad: เลือกวันที่/เวลาได้ และฟอร์มไม่ถูกเบราว์เซอร์ตีกลับว่า "ป้อนค่าที่ถูกต้อง" · ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, edgePath, API_ORIGIN, layoutProblems } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1';
const EMPLOYEE = { insuranceId: 'IC0000001', employeeId: 'E001', employeeName: 'พนักงาน ทดสอบ', fullName: 'พนักงาน ทดสอบ', nickname: 'ทดสอบ', company: 'CALL 365', workLocation: 'GE', size: 'M', status: 'on work' };

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open() {
    const { browser, origin } = await env();
    const context = await browser.newContext({ viewport: { width: 904, height: 1180 }, hasTouch: true, isMobile: true, userAgent: IPAD_UA, serviceWorkers: 'block' });
    const page = await context.newPage(), problems = [];
    page.on('pageerror', e => problems.push('pageerror: ' + e.message));
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    await context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: {}, csrfToken: 't' });
        return json({ success: true, data: [], results: [], records: [], nextId: '1540' });
    });
    await page.goto(origin + '/search.html#all');
    await page.waitForFunction(() => document.getElementById('manualDate')?._flatpickr && document.getElementById('manualTime')?._flatpickr);
    await page.waitForSelector('#claimForm.employee-not-selected');
    await page.waitForLoadState('networkidle');
    return { page, problems, close: () => context.close() };
}
// ปลดล็อกฟอร์มแบบเดียวกับตอนเลือกพนักงาน (searchinformation.js ปลด disabled ของช่องในฟอร์ม)
const unlock = page => page.evaluate(() => document.querySelectorAll('#claimForm input, #claimForm select, #claimForm textarea').forEach(e => { e.disabled = false; }));
const invalid = page => page.evaluate(() => [...document.querySelectorAll('#claimForm input:not([type=file]):not(#caseId), .flatpickr-calendar input')].filter(e => e.willValidate && !e.checkValidity()).map(e => `${e.id || e.className}:${e.value}:${e.validationMessage}`));

test('iPad: แตะช่องวันที่แล้วเลือกได้จากปฏิทิน และไม่มีช่องซ่อนที่ถูกล็อกค้าง', { skip }, async () => {
    const s = await open();
    try {
        const { page } = s;
        await unlock(page);
        assert.equal(await page.locator('#claimForm .flatpickr-mobile').count(), 0, 'ต้องไม่สลับเป็นช่องวันที่ของเครื่อง (ล็อกค้าง/ตีกลับค่า)');
        await page.tap('#manualDate');
        const day = page.locator('.flatpickr-calendar.open .flatpickr-day:not(.prevMonthDay):not(.nextMonthDay)', { hasText: /^20$/ });
        await day.tap();
        assert.match(await page.locator('#manualDate').inputValue(), /^20\/\d{2}\/\d{4}$/);
        assert.equal(await page.locator('#manualDate').getAttribute('inputmode'), 'none', 'แตะแล้วแป้นพิมพ์ต้องไม่เด้งบังปฏิทิน');
        assert.deepEqual(await layoutProblems(page, { overflow: true }).then(list => list.filter(x => x.startsWith('หน้าล้น'))), []);
    } finally { await s.close(); }
});

test('iPad: เลือกเวลาแล้วเบราว์เซอร์ไม่แจ้ง "ป้อนค่าที่ถูกต้อง"', { skip }, async () => {
    const s = await open();
    try {
        const { page } = s;
        await unlock(page);
        // ช่องเวลาที่ผู้ใช้เห็น (ช่องของเครื่องหรือช่องของเว็บ) เลือกเวลา 10:17
        const native = page.locator('#claimForm input.flatpickr-mobile[type=time]');
        if (await native.count()) await native.fill('10:17');
        else {
            await page.tap('#manualTime');
            await page.locator('.flatpickr-calendar.open .flatpickr-hour').fill('10');
            await page.locator('.flatpickr-calendar.open .flatpickr-minute').fill('17');
            await page.locator('.flatpickr-calendar.open .flatpickr-minute').press('Enter');
        }
        assert.equal(await page.locator('#manualTime').evaluate(e => e.value.slice(0, 5)), '10:17');
        assert.deepEqual(await invalid(page), []);
        assert.deepEqual(s.problems, []);
    } finally { await s.close(); }
});
