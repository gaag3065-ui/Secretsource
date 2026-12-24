// คำเตือนบิลซ้ำ: หลังบ้านตอบ 409 → ถามผู้ใช้ → ตกลง = ส่งใหม่พร้อมยืนยัน · ยกเลิก = ไม่บันทึก
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { edgePath } = require('./helpers');

const guard = fs.readFileSync(path.join(__dirname, '../../assets/js/pages/insurance-budget-guard.js'), 'utf8');

for (const [name, accept] of [['ตกลง → บันทึก', true], ['ยกเลิก → ไม่บันทึก', false]]) {
    test(`บิลซ้ำ: ${name}`, async () => {
        const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
        try {
            const page = await browser.newPage();
            let asked = '';
            page.on('dialog', dialog => { asked = dialog.message(); return accept ? dialog.accept() : dialog.dismiss(); });
            await page.setContent('<p>x</p>');
            await page.evaluate(() => {
                window.sent = [];
                window.authFetch = async (url, options) => {
                    const body = JSON.parse(options.body);
                    window.sent.push(body);
                    return body.confirmDuplicateBill
                        ? new Response(JSON.stringify({ success: true }), { status: 200 })
                        : new Response(JSON.stringify({ success: false, code: 'DUPLICATE_BILL', message: 'อาจเป็นบิลซ้ำ\n• เคส 10' }), { status: 409 });
                };
            });
            await page.addScriptTag({ content: guard });
            for (const route of ['save-treatment', 'update-treatment']) {
                const outcome = await page.evaluate(async url => {
                    window.sent = [];
                    const response = await window.authFetch(url, { method: 'POST', body: JSON.stringify({ CaseIdNew: '11' }) });
                    return { ...(await response.json()), ok: response.ok, sent: window.sent };
                }, `https://api.example.test/api/${route}`);
                assert.match(asked, /เคส 10[\s\S]*ต้องการบันทึกต่อไหม/);
                assert.equal(outcome.ok, accept);
                assert.equal(outcome.success, accept);
                assert.equal(outcome.sent.length, accept ? 2 : 1);
                if (accept) assert.equal(outcome.sent[1].confirmDuplicateBill, true);
                else assert.match(outcome.message, /ยังไม่ได้บันทึก/);
            }
        } finally { await browser.close(); }
    });
}
