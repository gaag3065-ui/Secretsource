// หน้าประกันบนมือถือ/iPad: ป้ายสถานะยาวไม่ทับเลขเคส · ตารางประวัติเห็นปุ่มครบ · ป๊อปอัปอัปเดตเคสไม่มีปุ่ม Choose File โผล่และไม่ล้น · ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const LONG = 'อื่นๆ - รอพนักงานกลับจากต่างประเทศแล้วจึงจะส่งเอกสารประกอบการเคลมเพิ่มเติม';
const row = { targetRowNumber: 10, CaseIdNew: '1535', employeeName: 'พนักงาน ทดสอบ', insuranceId: 'IC0000001', company: 'CALL 365', workLocation: 'GE', hospital: 'อื่นๆ พื้นที่ GE', symptoms: 'ปวดหัว', treatmentDateTime: '13/12/2026 09:30', statusText: LONG, DocumentsAttached: '-' };
const EMP = { colG: 'พนักงาน ทดสอบ', colB: 'CALL 365', colC: 'IC0000001', colD: 'M', colE: 'E001', colJ: 'on work', colK: 'GE', colAV: '20000', colAW: '100000', colBA: '18500', colBB: '100000', history: [row] };

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

for (const [name, viewport] of [['มือถือ', { width: 390, height: 800 }], ['iPad', { width: 904, height: 1180 }]]) test(`การ์ดประวัติและป๊อปอัปอัปเดตเคส (${name})`, { skip }, async () => {
    const { browser, origin } = await env();
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
    try {
        const page = await context.newPage();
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
        await page.fill('#keywordInput', 'ทดสอบ');
        await page.click('#searchBtn');
        await page.waitForSelector('#resultsList .employee-result-option');
        if (!(await page.locator('#hiddenInsuranceId').inputValue())) await page.locator('.employee-result-option').first().click();
        await page.waitForSelector('#hcBody tr.hc-row');

        const card = await page.evaluate(() => {
            const tr = document.querySelector('#hcBody tr.hc-row'), box = tr.getBoundingClientRect();
            const id = tr.querySelector('.hc-col-case a, .hc-col-case b, .hc-col-case').firstElementChild.getBoundingClientRect(), pill = tr.querySelector('.hc-pill').getBoundingClientRect();
            const buttons = [...tr.querySelectorAll('button')].map(b => b.getBoundingClientRect());
            return { overlap: Math.min(id.right, pill.right) - Math.max(id.left, pill.left) > 1 && Math.min(id.bottom, pill.bottom) - Math.max(id.top, pill.top) > 1, buttonsInside: buttons.length >= 3 && buttons.every(r => r.left >= box.left - 1 && r.right <= Math.min(box.right, innerWidth) + 1) };
        });
        assert.deepEqual(card, { overlap: false, buttonsInside: true });

        await page.evaluate(item => window.populateOutcomeToModal(item), row);
        await page.waitForSelector('#outcomeUpdateModal', { state: 'visible' });
        for (const status of ['แพทย์นัดตรวจติดตาม', 'เปิดเคสและแจ้งประกันแล้ว รอเข้ารับการรักษา']) {
            await page.selectOption('#ocStatusSelect', status);
            const popup = await page.evaluate(() => {
                const panel = document.querySelector('#outcomeUpdateModal').firstElementChild.getBoundingClientRect();
                const nativeFiles = [...document.querySelectorAll('#outcomeUpdateModal input[type="file"]')].filter(i => i.offsetParent && i.getBoundingClientRect().width > 0).length;
                const spill = [...document.querySelectorAll('#outcomeUpdateModal .ae-add')].filter(e => e.offsetParent && e.getBoundingClientRect().right > panel.right + 1).length;
                return { nativeFiles, spill };
            });
            assert.deepEqual(popup, { nativeFiles: 0, spill: 0 }, status);
        }
    } finally { await context.close(); }
});
