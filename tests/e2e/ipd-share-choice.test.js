// วงเงิน OPD หมด → ฟอร์มอัปเดตเคสพับช่องยอดเงินแล้วถาม "เคสต่อเนื่อง / IPD ปกติ" · เคสต่อเนื่องมีปุ่มดาวน์โหลดใบยินยอม · ข้อมูลจำลองเท่านั้น
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, edgePath, API_ORIGIN } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const row = { targetRowNumber: 10, CaseIdNew: '1536', employeeName: 'พนักงาน ทดสอบ', insuranceId: 'IC0000001', company: 'CALL 365', workLocation: 'GE', hospital: 'อื่นๆ พื้นที่ GE', symptoms: 'ปวดหัว', treatmentDateTime: '20/12/2026 10:17', statusText: 'แพทย์นัดตรวจติดตาม', PPUsageOPD: '20000', DocumentsAttached: '-' };
const employee = colBA => ({ colG: 'พนักงาน ทดสอบ', colB: 'CALL 365', colC: 'IC0000001', colD: 'M', colE: 'E001', colJ: 'on work', colK: 'GE', colAV: '20000', colAW: '100000', colBA, colBB: '100000', history: [row] });

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(colBA, options) {
    const { browser, origin } = await env();
    const context = await browser.newContext({ ...options, serviceWorkers: 'block', acceptDownloads: true });
    const page = await context.newPage(), problems = [], requests = [], alerts = [];
    page.on('pageerror', e => problems.push(e.message));
    page.on('dialog', d => { alerts.push(d.message()); d.accept(); });
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    await context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        requests.push(url.pathname);
        const json = body => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: {}, csrfToken: 't' });
        if (url.pathname === '/api/search') return json({ success: true, employees: [employee(colBA)] });
        return json({ success: true, records: [], history: [], data: [], nextId: '1540' });
    });
    await page.goto(origin + '/search.html#all');
    await page.waitForSelector('#claimForm.employee-not-selected');
    await page.waitForLoadState('networkidle');
    await page.fill('#keywordInput', 'ทดสอบ');
    await page.click('#searchBtn');
    await page.waitForSelector('#resultsList .employee-result-option');
    if (!(await page.locator('#hiddenInsuranceId').inputValue())) await page.locator('.employee-result-option').first().click();
    await page.waitForFunction(() => !document.querySelector('#claimForm').classList.contains('employee-not-selected'));
    return { context, page, problems, requests, alerts };
}
const openUpdate = async page => {
    await page.evaluate(item => window.populateOutcomeToModal(item), row);
    await page.waitForSelector('#outcomeUpdateModal', { state: 'visible' });
};
const shown = page => page.evaluate(() => ({
    choice: !!document.querySelector('#ocIpdShareChoice')?.offsetParent,
    money: !!document.querySelector('#ocInpPPUsageIPD')?.offsetParent,
    download: !!document.querySelector('#ocIpdShareDownload')?.offsetParent
}));

for (const [name, options] of [['จอคอม', { viewport: { width: 1440, height: 900 } }], ['มือถือ', { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }]]) {
    test(`OPD หมด (${name}): พับช่องยอดเงิน → เลือกชนิดเคส → ปุ่มใบยินยอมเฉพาะเคสต่อเนื่อง`, { skip }, async () => {
        const s = await open('0', options);
        try {
            const { page } = s;
            assert.equal(await page.locator('.limit-summary [data-consent-form]').count(), 1, 'กล่องวงเงินต้องมีปุ่มดาวน์โหลดเมื่อ OPD หมด');
            await openUpdate(page);
            assert.deepEqual(await shown(page), { choice: true, money: false, download: false });

            // ยังไม่เลือกชนิดเคส → บันทึกไม่ได้
            await page.selectOption('#ocStatusSelect', 'แพทย์นัดตรวจติดตาม');
            await page.fill('#ocInpClinician', 'ดีขึ้น');
            s.requests.length = 0; s.alerts.length = 0;
            await page.click('#modalOutcomeForm button[type="submit"]');
            assert.match(s.alerts.join('\n'), /เคสต่อเนื่อง/);
            assert.ok(!s.requests.includes('/api/save-treatment'));

            await page.click('[data-ipd-choice="shared"]');
            assert.deepEqual(await shown(page), { choice: true, money: true, download: true });
            const [file] = await Promise.all([page.waitForEvent('download'), page.click('#ocIpdShareDownload')]);
            assert.match(file.suggestedFilename(), /\.pdf$/);
            // ปุ่มในคำถามต้องอยู่ในกล่อง ไม่ซ้อนกัน ข้อความไม่ล้น (ตรวจเฉพาะในป๊อปอัป — หน้าหลังป๊อปอัปถูกบังอยู่)
            assert.deepEqual(await page.evaluate(() => {
                const box = document.querySelector('#ocIpdShareChoice').getBoundingClientRect();
                const list = [...document.querySelectorAll('#ocIpdShareChoice button')].map(b => [b.textContent.trim(), b.getBoundingClientRect(), b.scrollWidth > b.clientWidth + 1]);
                const out = list.filter(([, r, clipped]) => clipped || r.left < box.left - 1 || r.right > box.right + 1).map(([t]) => `ล้น: ${t}`);
                list.forEach(([a, x], i) => list.slice(i + 1).forEach(([c, y]) => { if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1) out.push(`ซ้อน: ${a} / ${c}`); }));
                return out;
            }), []);

            await page.click('[data-ipd-choice="ipd"]');
            assert.deepEqual(await shown(page), { choice: true, money: true, download: false });

            // เปิดใหม่ต้องถามใหม่
            await page.evaluate(() => window.closeOutcomeUpdateModal());
            await openUpdate(page);
            assert.deepEqual(await shown(page), { choice: true, money: false, download: false });
            assert.deepEqual(s.problems, []);
        } finally { await s.context.close(); }
    });
}

test('OPD ยังเหลือ: ฟอร์มเหมือนเดิม ไม่ถาม ไม่มีปุ่มใบยินยอม', { skip }, async () => {
    const s = await open('500', { viewport: { width: 1440, height: 900 } });
    try {
        assert.equal(await s.page.locator('.limit-summary [data-consent-form]').count(), 0);
        await openUpdate(s.page);
        assert.deepEqual(await shown(s.page), { choice: false, money: true, download: false });
        assert.deepEqual(s.problems, []);
    } finally { await s.context.close(); }
});

for (const [name, options] of [['จอคอม', { viewport: { width: 1440, height: 900 } }], ['iPad', { viewport: { width: 904, height: 1180 }, hasTouch: true, isMobile: true }], ['มือถือ', { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }]]) {
    test(`แถวอัปเดตของค้นหาการรักษาต่อเนื่อง (${name}): OPD หมด → ถามชนิดเคสก่อน`, { skip }, async () => {
        const s = await open('0', options);
        try {
            const { page } = s;
            await page.evaluate(item => {
                const view = document.querySelector('.insurance-continuity-view');
                for (let el = view; el; el = el.parentElement) el.hidden = false;
                for (let el = document.querySelector('#continuitySearchTableShell'); el; el = el.parentElement) el.hidden = false;
                const updateRow = document.createElement('tr');
                updateRow.id = 'testUpdateRow';
                document.querySelector('#continuitySearchResultsBody').appendChild(updateRow);
                openContinuitySearchNewEventForm({ updateRow, childRows: [], parentEventItem: item });
            }, row);
            await page.waitForSelector('#testUpdateRow .ipd-share-choice', { state: 'visible', timeout: 5000 });
            const state = () => page.evaluate(() => {
                const tr = document.querySelector('#testUpdateRow');
                return { money: !!tr.querySelector('[data-field-key="PPUsageIPD"]').offsetParent, download: !!tr.querySelector('[data-ipd-download]').offsetParent };
            });
            assert.deepEqual(await state(), { money: false, download: false });
            await page.selectOption('#testUpdateRow td[data-label="ขั้นตอนการรักษา"] select', { index: 2 });
            await page.fill('#testUpdateRow [data-field-key="ClinicianReportedOutcomes"]', 'ดีขึ้น');
            s.requests.length = 0; s.alerts.length = 0;
            await page.click('#testUpdateRow .inline-edit-save');
            assert.match(s.alerts.join('\n'), /เคสต่อเนื่อง/);
            assert.ok(!s.requests.includes('/api/save-treatment'));
            await page.click('#testUpdateRow [data-ipd-choice="shared"]');
            assert.deepEqual(await state(), { money: true, download: true });
            const [file] = await Promise.all([page.waitForEvent('download'), page.click('#testUpdateRow [data-ipd-download]')]);
            assert.match(file.suggestedFilename(), /\.pdf$/);
            if (process.env.IPD_SHOT) await page.locator('#testUpdateRow').screenshot({ path: `${process.env.IPD_SHOT}-${name}.png` });
            await page.click('#testUpdateRow [data-ipd-choice="ipd"]');
            assert.deepEqual(await state(), { money: true, download: false });
            assert.equal(await page.locator('#ocIpdShareDownload').count(), 1, 'กล่องที่คัดลอกต้องไม่มี id ซ้ำ');
            assert.deepEqual(s.problems, []);
        } finally { await s.context.close(); }
    });
}

test('ช่องยอดเงินในป๊อปอัปมีขอบครบทุกด้าน', async () => {
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    try {
        const page = await browser.newPage();
        await page.setContent('<div id="outcomeUpdateModal"><input type="number"></div>');
        await page.addStyleTag({ content: require('node:fs').readFileSync(require('node:path').join(__dirname, '../../assets/css/responsive.css'), 'utf8') });
        const border = await page.$eval('input', el => { const s = getComputedStyle(el); return ['Top', 'Right', 'Bottom', 'Left'].map(side => `${s[`border${side}Width`]} ${s[`border${side}Style`]}`); });
        assert.deepEqual(border, Array(4).fill('1px solid'));
    } finally { await browser.close(); }
});
