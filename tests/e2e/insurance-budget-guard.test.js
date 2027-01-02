// insurance-budget-guard.js: "แก้ไข" = แก้รายการเดิม ต้องไม่เติม allowAppend ลงคำขอ
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { chromium, edgePath, newSession } = require('./helpers');

async function open(t) {
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    t.after(() => browser.close());
    const s = await newSession(browser, { width: 1200, height: 800 });
    await s.page.setContent('<main></main>');
    await s.page.evaluate(() => {
        window.sent = [];
        window.authFetch = async (url, options) => { sent.push({ url, body: options?.body ? JSON.parse(options.body) : null }); return new Response(JSON.stringify({ success: true }), { status: 200 }); };
    });
    await s.page.addScriptTag({ path: path.resolve(__dirname, '../../assets/js/pages/insurance-budget-guard.js') });
    return s;
}

test('แก้ไขเคสจากหน้าประวัติ: ส่งคำขอตามเดิม ไม่ขอให้หลังบ้านเพิ่มแถวใหม่ (ไม่มี allowAppend)', { skip: !edgePath() }, async t => {
    const s = await open(t), { page } = s;
    await page.evaluate(() => authFetch('http://x.test/api/update-treatment', { method: 'POST', body: JSON.stringify({ CaseIdNew: '1', statusText: 'ปิดเคส' }) }));
    assert.deepEqual(await page.evaluate(() => sent[0].body), { CaseIdNew: '1', statusText: 'ปิดเคส' });
    assert.deepEqual(s.problems, []);
});
