// บั๊กจากการตรวจระบบประกัน: ค้นด้วยเลขเคส · ข้อความจากชีตไม่รันเป็นโค้ด · เปลี่ยนคนต้องล้างฟอร์ม · ฟอร์มอัปเดตผลไม่ค้างของเคสก่อน — ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const emp = (name, code) => ({ colG: name, colB: 'CALL 365', colC: code, colD: 'M', colE: code, colK: 'GE', history: [] });
const EMPS = { 'คนหนึ่ง': emp('คนหนึ่ง', 'IC1'), 'คนสอง': emp('คนสอง', 'IC2') };

test('หน้าประกัน: ค้นเลขเคส · กันโค้ดแฝง · ล้างข้อมูลคนก่อน', { skip }, async () => {
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    const { server, origin } = await startStaticServer();
    try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
        const page = await context.newPage(), calls = [], problems = [];
        page.on('pageerror', e => problems.push(e.message));
        const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
        await context.route(`${API_ORIGIN}/**`, route => {
            const req = route.request(), url = new URL(req.url());
            if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
            calls.push(url.pathname);
            const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
            if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: {}, csrfToken: 't' });
            if (url.pathname === '/api/search') return json({ success: true, employees: [EMPS[JSON.parse(req.postData()).keyword]] });
            if (url.pathname === '/api/search-case') return json({ success: true, caseId: '1487', employees: [EMPS['คนหนึ่ง']] });
            return json({ success: true, records: [], history: [], data: [], nextId: '1540' });
        });
        await page.goto(origin + '/search.html#all');
        await page.waitForSelector('#claimForm.employee-not-selected');
        await page.waitForLoadState('networkidle');

        const pick = async name => {
            await page.fill('#keywordInput', name);
            await page.click('#searchBtn');
            await page.waitForFunction(n => document.getElementById('hiddenEmpName')?.value === n || [...document.querySelectorAll('#resultsList .employee-result-option')].some(o => o.textContent.includes(n)), name);
            if ((await page.locator('#hiddenEmpName').inputValue()) !== name) await page.locator('.employee-result-option').first().click();
        };
        await pick('คนหนึ่ง');
        await page.fill('#symptomsInput', 'อาการของคนหนึ่ง');
        await pick('คนสอง');
        assert.equal(await page.locator('#symptomsInput').inputValue(), '', 'เปลี่ยนคนแล้วอาการของคนก่อนต้องหาย');

        const evil = { CaseIdNew: '9', targetRowNumber: 3, employeeName: 'x', statusText: 'เปิดเคส', treatmentDateTime: '20/12/2026 10:00', symptoms: '<img src=x onerror="window.__xss=1">', notes: '<img src=x onerror="window.__xss=1">', hospital: '<b>h</b>', DocumentsAttached: '-', workLocation: 'GE' };
        await page.evaluate(e => window.renderHistoryTable([e]), evil);
        await page.waitForTimeout(300);
        assert.equal(await page.evaluate(() => window.__xss || 0), 0, 'ข้อความจากชีตต้องไม่รันเป็นโค้ด');

        const left = await page.evaluate(e => {
            for (const id of ['ocInpClinician', 'ocNotesInput']) { const el = document.getElementById(id); if (el.tagName === 'SELECT') el.add(new Option('ของเคสก่อน', 'ของเคสก่อน')); el.value = 'ของเคสก่อน'; }
            window.populateOutcomeToModal({ ...e, symptoms: '-', notes: '-', CaseIdNew: '10' });
            return ['ocInpClinician', 'ocNotesInput'].map(id => document.getElementById(id).value);
        }, evil);
        assert.deepEqual(left, ['', ''], 'ฟอร์มอัปเดตผลต้องไม่ค้างข้อมูลเคสก่อน');

        await page.evaluate(() => { document.querySelectorAll('[role="dialog"], .modal-overlay').forEach(m => { m.style.display = 'none'; }); });
        calls.length = 0;
        await page.evaluate(() => { document.getElementById('caseSearchInput').value = '1487'; document.getElementById('caseSearchBtn').click(); });
        await page.waitForTimeout(600);
        assert.ok(calls.includes('/api/search-case'), `ค้นเลขเคสต้องเรียก search-case (เรียก ${calls.join(', ')})`);
        assert.deepEqual(problems, []);
    } finally { await browser.close(); server.close(); }
});
