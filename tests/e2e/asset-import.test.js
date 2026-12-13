// หน้านำเข้าทรัพย์สินจาก Excel: ตรวจไฟล์ → สรุปกลุ่ม → เลือกสิ่งที่จะลง → บันทึก · สิทธิ์ · ไม่ล้นจอ (คอมและมือถือ)
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, layoutProblems, edgePath, USERS } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const item = (row, category, detail, extra = {}) => ({ row, sheet: '147', piece: 0, code: `365PR26001${row}`, name: 'พัดลมระบายอากาศ NOTEBOOK รุ่นที่ชื่อยาวมากเพื่อทดสอบการตัดบรรทัดบนจอเล็ก', category, detail, warnings: [], ...extra });
const PLAN = {
    success: true, token: 'tok-1',
    items: [item(2, 'duplicate', 'ข้อมูลตรงกับในระบบ'), item(3, 'move', 'ย้าย HOLIDAY > ห้อง 602 → HOLIDAY > ห้อง 509'), item(4, 'new', 'ของใหม่', { warnings: ['S/N ซ้ำกับ 365PR2600001'] }),
        item(5, 'differ', 'ราคา 238.00 → 300'), item(6, 'review', 'หมายเลขซ้ำ แต่ชื่อไม่ตรง <img src=x onerror=alert(1)>')],
    summary: { duplicate: 1, move: 1, new: 1, differ: 1, review: 1 }
};
const DUP = { success: true, token: 'tok-2', items: [item(2, 'duplicate', 'ข้อมูลตรงกับในระบบ')], summary: { duplicate: 1 } };
const file = { name: 'ทรัพย์สิน.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('fake-xlsx') };

async function withPage(size, permissions, preview, run) {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    const before = USERS.ADMIN.permissions;
    USERS.ADMIN.permissions = { ...before, ...permissions };
    const sent = { preview: [], commit: [] };
    try {
        const session = await newSession(browser, size);
        let committed = false;
        await mockApi(session.context, origin, { as: 'ADMIN', extra: {
            '/api/assets/import/preview': req => { sent.preview.push(req.postDataJSON()); return committed ? DUP : preview; },
            '/api/assets/import/commit': req => { sent.commit.push(req.postDataJSON()); committed = true; return { success: true, written: 2, byCategory: { move: 1, new: 1 } }; }
        } });
        session.page.on('dialog', dialog => dialog.accept());
        await session.page.goto(origin + '/asset-import.html');
        await run(session.page, sent);
        assert.deepEqual(session.problems, [], 'ต้องไม่มี error ในคอนโซล');
    } finally { USERS.ADMIN.permissions = before; await browser.close(); server.close(); }
}
const ALL = { ViewAssets: true, CreateAssets: true, TransferAssets: true };

for (const [name, size] of [['คอมพิวเตอร์', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 844, mobile: true }]]) {
    test(`นำเข้าบน${name}: ตรวจไฟล์ เห็นกลุ่มและเหตุผล เลือกแล้วบันทึกเฉพาะที่เลือก`, { skip }, () => withPage(size, ALL, PLAN, async (page, sent) => {
        await page.waitForSelector('#aiFile:not([disabled])');
        await page.setInputFiles('#aiFile', file);
        await page.click('#aiPreview');
        await page.waitForSelector('#aiResult:not([hidden])');
        assert.equal(await page.locator('#aiRows tr').count(), 5);
        assert.deepEqual([sent.preview[0].fileName, sent.preview[0].createRooms, sent.preview[0].data], ['ทรัพย์สิน.xlsx', false, Buffer.from('fake-xlsx').toString('base64')]);
        assert.equal(await page.locator('#aiRows img').count(), 0, 'ข้อความจากไฟล์ต้องไม่กลายเป็น HTML');
        assert.match(await page.locator('#aiRows').textContent(), /S\/N ซ้ำกับ/);
        assert.match(await page.locator('#aiCommit').textContent(), /2 รายการ/);   // move + new · differ ไม่ถูกเลือกไว้
        await page.click('#aiSummary button[data-category="move"]');
        assert.equal(await page.locator('#aiRows tr').count(), 1);
        await page.check('#aiInclude input[value="differ"]');
        assert.match(await page.locator('#aiCommit').textContent(), /3 รายการ/);
        await page.uncheck('#aiInclude input[value="differ"]');
        assert.deepEqual(await layoutProblems(page), []);
        await page.click('#aiCommit');
        await page.waitForFunction(() => /บันทึกแล้ว 2/.test(document.getElementById('aiStatus').textContent));
        assert.deepEqual([sent.commit.length, sent.commit[0].token, sent.commit[0].include.sort()], [1, 'tok-1', ['assign_code', 'move', 'new', 'update']]);
        assert.match(await page.locator('#aiStatus').textContent(), /ลบไฟล์/);
    }));
}

test('ซ้ำทั้งไฟล์: บอกว่าลบไฟล์ได้ และไม่มีปุ่มให้บันทึก · เปลี่ยนไฟล์แล้วผลเก่าหายไป', { skip }, () => withPage({ width: 1440, height: 900 }, ALL, DUP, async page => {
    await page.waitForSelector('#aiFile:not([disabled])');
    await page.setInputFiles('#aiFile', file);
    await page.click('#aiPreview');
    await page.waitForSelector('#aiResult:not([hidden])');
    assert.match(await page.locator('#aiStatus').textContent(), /มีอยู่ในระบบครบแล้ว.*ลบไฟล์/);
    assert.ok(await page.locator('#aiCommit').isDisabled());
    await page.setInputFiles('#aiFile', { ...file, name: 'อีกไฟล์.xlsx' });
    assert.ok(await page.locator('#aiResult').isHidden());
}));

test('ไม่มีสิทธิ์โยกย้าย: เลือกไฟล์ไม่ได้และบอกเหตุผล', { skip }, () => withPage({ width: 1440, height: 900 }, { ViewAssets: true, CreateAssets: true }, PLAN, async page => {
    await page.waitForFunction(() => /ไม่มีสิทธิ์/.test(document.getElementById('aiStatus').textContent));
    assert.ok(await page.locator('#aiFile').isDisabled());
}));

test('หน้าทะเบียนทรัพย์สิน: ปุ่มนำเข้าจาก Excel ขึ้นเมื่อมีสิทธิ์ และไม่ซ้อนกับปุ่มอื่นบนมือถือ', { skip }, async () => {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    const before = USERS.ADMIN.permissions;
    USERS.ADMIN.permissions = { ...before, ...ALL };
    try {
        const { context, page } = await newSession(browser, { width: 390, height: 844, mobile: true });
        await mockApi(context, origin, { as: 'ADMIN' });
        await page.goto(origin + '/assets.html');
        await page.waitForSelector('#assetImportButton:not([hidden])');
        assert.equal(await page.locator('#assetImportButton').getAttribute('href'), 'asset-import.html');
        assert.deepEqual((await layoutProblems(page, { overflow: false })).filter(p => /นำเข้า|assetImport/.test(p)), []);
    } finally { USERS.ADMIN.permissions = before; await browser.close(); server.close(); }
});

test('บันทึกบางกลุ่มแล้วยังมีแถวค้าง (เช่น ของใหม่ที่ไม่ได้เลือก): ห้ามบอกว่าลบไฟล์ได้', { skip }, () => withPage({ width: 1440, height: 900 }, ALL, PLAN, async page => {
    await page.route('**/api/assets/import/preview', route => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': new URL(page.url()).origin, 'access-control-allow-credentials': 'true', 'content-type': 'application/json' },
        body: JSON.stringify({ success: true, token: 't', items: [item(4, 'new', 'ของใหม่')], summary: { new: 1 } }) }));
    await page.waitForSelector('#aiFile:not([disabled])');
    await page.setInputFiles('#aiFile', file);
    await page.click('#aiPreview');
    await page.waitForSelector('#aiResult:not([hidden])');
    await page.click('#aiCommit');
    await page.waitForFunction(() => /บันทึกแล้ว/.test(document.getElementById('aiStatus').textContent));
    assert.match(await page.locator('#aiStatus').textContent(), /ยังเหลือ 1 .*ยังไม่ควรลบไฟล์/);
}));

test('มีแผ่นงานที่ระบบไม่ได้อ่าน: แจ้งชื่อแผ่น และไม่บอกว่าลบไฟล์ได้', { skip }, () => withPage({ width: 390, height: 844, mobile: true }, ALL, { ...DUP, skippedSheets: ['รายการเก่า'] }, async page => {
    await page.waitForSelector('#aiFile:not([disabled])');
    await page.setInputFiles('#aiFile', file);
    await page.click('#aiPreview');
    await page.waitForSelector('#aiResult:not([hidden])');
    const text = await page.locator('#aiStatus').textContent();
    assert.match(text, /รายการเก่า/);
    assert.match(text, /ยังไม่ควรลบไฟล์/);
    assert.doesNotMatch(text, /ลบไฟล์ได้/);
}));
