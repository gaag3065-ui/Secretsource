// หน้ารีเซ็ตรหัสผ่าน (reset.html) + ปุ่มออกลิงก์ในหน้าแอดมิน — จอคอมและมือถือ
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, edgePath, newSession, startStaticServer, mockApi, layoutProblems } = require('./helpers');

const TOKEN = 'a'.repeat(64);
// config.js กันส่งฟอร์มเดิมซ้ำภายใน 1.5 วินาที (กันกดบันทึกซ้ำ) → รอเหมือนคนกดจริงก่อนกดรอบสอง
const retryPause = page => page.waitForTimeout(1700);
const SIZES = [{ width: 1280, height: 800 }, { width: 360, height: 740, mobile: true }];

async function open(t, size, options) {
    const site = await startStaticServer();
    const browser = await chromium.launch({ executablePath: edgePath(), headless: true });
    t.after(async () => { await browser.close(); site.server.close(); });
    const s = await newSession(browser, size);
    const calls = await mockApi(s.context, site.origin, options);
    return { ...s, calls, origin: site.origin };
}

for (const size of SIZES) {
    test(`รีเซ็ตรหัสผ่าน + Authenticator จากลิงก์ (${size.width}px)`, { skip: !edgePath() }, async t => {
        const sent = [];
        const { page, origin, problems } = await open(t, size, { extra: {
            '/api/password-reset/check': { success: true, username: 'staff1', name: 'พนักงานทดสอบ', password: true, mfa: true },
            '/api/password-reset/complete': req => { sent.push(JSON.parse(req.postData())); return { success: true, mfa: true }; }
        } });
        await page.goto(`${origin}/reset.html#t=${TOKEN}`);
        await page.locator('#resetForm').waitFor();
        assert.ok(!page.url().includes(TOKEN), 'ต้องลบโทเค็นออกจากแถบที่อยู่');
        assert.match(await page.locator('#resetWho').textContent(), /staff1/);
        assert.deepEqual(await layoutProblems(page), []);

        await page.fill('#newPassword', 'Newpassword-2026');
        await page.fill('#newPassword2', 'Newpassword-9999');
        await page.click('#resetSubmit');
        assert.match(await page.locator('#resetStatus').textContent(), /ไม่ตรงกัน/);
        assert.equal(sent.length, 0);

        await retryPause(page);
        await page.fill('#newPassword2', 'Newpassword-2026');
        await page.click('#resetSubmit');
        await page.locator('#resetStatus[data-type=success]').waitFor();
        assert.deepEqual(sent, [{ token: TOKEN, password: 'Newpassword-2026' }]);
        assert.equal(await page.locator('#resetForm').isVisible(), false);
        assert.deepEqual(problems, []);
    });

    test(`ไม่มีลิงก์: บอกวิธีขอ และวางลิงก์ได้ (${size.width}px)`, { skip: !edgePath() }, async t => {
        const { page, origin, problems } = await open(t, size, { extra: {
            '/api/password-reset/check': { success: true, username: 'staff1', name: 'พนักงานทดสอบ', password: false, mfa: true }
        } });
        await page.goto(`${origin}/reset.html`);
        await page.locator('#askPanel').waitFor();
        assert.deepEqual(await layoutProblems(page), []);
        await page.fill('#pasteLink', 'https://example.com/xyz');
        await page.click('#pasteForm button');
        assert.match(await page.locator('#resetStatus').textContent(), /ไม่ถูกต้อง/);
        await retryPause(page);
        await page.fill('#pasteLink', `https://x.test/reset.html#t=${TOKEN}`);
        await page.click('#pasteForm button');
        await page.locator('#resetForm').waitFor();
        assert.equal(await page.locator('#passwordFields').isVisible(), false, 'เปลี่ยนโทรศัพท์อย่างเดียวไม่ต้องตั้งรหัส');
        assert.deepEqual(problems, []);
    });

    test(`แอดมินออกลิงก์ให้พนักงาน (${size.width}px)`, { skip: !edgePath() }, async t => {
        const sent = [];
        const { page, origin, problems } = await open(t, size, { as: 'ADMIN', extra: {
            '/api/admin/accounts': { success: true, me: 'admin', accounts: [{ username: 'staff1', name: 'พนักงานทดสอบ', role: 'STAFF', position: '', mfa: true }] },
            '/api/admin/accounts/staff1/reset-link': req => { sent.push(JSON.parse(req.postData())); return { success: true, token: TOKEN, username: 'staff1' }; }
        } });
        await page.goto(`${origin}/admin.html`);
        await page.click('[data-reset="staff1"]');
        await page.click('#rlMake');
        assert.match(await page.locator('#rlStatus').textContent(), /อย่างน้อย/);
        await retryPause(page);
        await page.check('#rlMfa');
        await page.click('#rlMake');
        await page.locator('#rlResult').waitFor();
        assert.deepEqual(sent, [{ password: false, mfa: true }]);
        assert.equal(await page.inputValue('#rlLink'), `${origin}/reset.html#t=${TOKEN}`);
        const box = await page.locator('#rlDialog').boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= size.width + 1, 'กล่องต้องไม่ล้นจอ');
        await page.click('#rlClose');
        await page.click('[data-reset="staff1"]');
        assert.equal(await page.inputValue('#rlLink'), '', 'เปิดใหม่ต้องไม่ค้างลิงก์เดิม');
        assert.deepEqual(problems, []);
    });
}

test('หน้าเข้าสู่ระบบมีลิงก์ไปหน้ารีเซ็ต', { skip: !edgePath() }, async t => {
    const { page, origin } = await open(t, SIZES[1], {});
    await page.goto(`${origin}/index.html`);
    await page.click('#forgotLink');
    await page.locator('#askPanel').waitFor();
    assert.ok(page.url().endsWith('/reset.html'));
});
