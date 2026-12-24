// คำเตือนเลขลำดับในทะเบียนห้องพักหาย/ซ้ำ: เห็นทุกมุมมอง หายเมื่อแก้แล้ว ไม่ล้นจอ (จอคอม + มือถือ) · ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, edgePath, API_ORIGIN } = require('./helpers');
const { goto } = require('./acc-nav');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const perms = ['SearchData', 'ManageAccommodation', 'EditAccommodation', 'AccommodationFlow', 'AccommodationExpenses', 'AccommodationPayments'];
const ROOMS = [{ no: 1, project: 'อาคารทดสอบ', unit: 'U1', status: 'ทำสัญญาแล้ว', rent: 1000, group: 'มีพนักงาน', employees: 1, companies: [], review: [], contracts: [], signedLeases: [] }];
const BROKEN = { missing: Array.from({ length: 65 }, (_, i) => ({ row: 8 + i, project: i ? `อาคารชื่อยาวมากสำหรับทดสอบการตัดบรรทัด${'ก'.repeat(40)} ${i}` : '<img src=x onerror=alert(1)>', unit: `${i}/1` })), duplicate: [{ no: 66, rows: [80, 81] }] };

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size, data) {
    const { browser, origin } = await env();
    const session = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    await session.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: Object.fromEntries(perms.map(p => [p, true])), csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/overview') return json({ success: true, rooms: ROOMS, counts: { total: 1 }, issues: [], unmatched: [], employeeDirectory: [], numbering: data.numbering });
        return json({ success: true });
    });
    await session.page.goto(origin + '/accommodation.html');
    await session.page.waitForSelector('.dx-hub-card', { state: 'attached', timeout: 25000 });
    return { ...session, close: () => session.context.close() };
}

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`คำเตือนเลขลำดับหาย (${name})`, { skip }, async () => {
        const data = { numbering: BROKEN };
        const s = await open(size, data);
        try {
            const { page } = s, box = page.locator('#registerWarning');
            const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1 && document.querySelector('#registerWarning').scrollWidth <= document.querySelector('#registerWarning').clientWidth + 1);
            await box.waitFor();
            assert.match(await box.innerText(), /65\s*ห้องไม่มีเลขลำดับ[\s\S]*ซ้ำ\s*1\s*เลข/);
            assert.equal(await box.locator('img').count(), 0, 'ชื่อที่พักต้องไม่ถูกตีความเป็น HTML');
            if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/regwarn-hub-${size.width}.png` });
            await box.locator('summary').click();
            assert.equal(await box.locator('li').count(), 66);
            assert.equal(await fits(), true, 'ต้องไม่ล้นจอ');
            if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/regwarn-open-${size.width}.png` });
            // โหลดซ้ำด้วยข้อมูลเดิม รายการที่กางไว้ต้องไม่หุบ
            await page.evaluate(d => window.dispatchEvent(new CustomEvent('ro-data', { detail: d })), { ...(await page.evaluate(() => window.__roData)) });
            assert.equal(await box.locator('details').getAttribute('open'), '');
            await box.locator('summary').click();
            await goto(page, 'houses');
            assert.equal(await box.isVisible(), true, 'ต้องเห็นในมุมมองอื่นด้วย');
            if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/regwarn-houses-${size.width}.png` });
            // ยังไม่แก้ชีต: กดตรวจใหม่แล้วปุ่มต้องกลับมากดได้ · แก้แล้วคำเตือนต้องหายโดยไม่ต้องโหลดหน้าใหม่
            const retry = box.locator('[data-regwarn-retry]');
            await retry.click();
            await page.waitForFunction(() => document.querySelector('[data-regwarn-retry]').textContent === 'ตรวจใหม่');
            assert.equal(await retry.isDisabled(), false);
            data.numbering = null;
            await retry.click();
            await box.waitFor({ state: 'hidden' });
            assert.deepEqual(s.problems, []);
        } finally { await s.close(); }
    });
}
