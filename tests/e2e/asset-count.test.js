// หน้าตรวจนับทรัพย์สิน: เปิดรอบ → เลือกห้อง → พิมพ์/สแกน → ย้าย/รูป → ส่งออก/ปิดรอบ · สิทธิ์ · ไม่ล้นจอ
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, layoutProblems, edgePath, USERS } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const summary = { total: 3, counted: 1, missing: 2, elsewhere: 1, moved: 0, extra: 0, unknown: 0 };
const round = { id: 'r1', name: 'นับทรัพย์สิน ธ.ค. รอบตรวจสอบจากหน่วยงานภายนอกชื่อยาวมาก', status: 'OPEN', companyCode: '365', locationId: null, scope: 'ทุกพื้นที่', summary };
const options = { success: true, companies: [{ id: 'c1', code: '365' }], locations: [{ id: 'b1', companyId: 'c1', countable: false, path: 'HOLIDAY' }, { id: 'room1', companyId: 'c1', countable: true, path: 'HOLIDAY > ห้อง 602 ชื่อยาวมากเพื่อทดสอบการตัดบรรทัดบนจอมือถือ' }] };
const found = { success: true, result: 'elsewhere', code: '365PR1', already: false, warnings: ['อยู่นอกรายการของรอบนี้'], canMove: true, summary,
    asset: { id: 'a1', code: '365PR1', name: '<img src=x onerror=alert(1)>', serial: 'SN1', holder: 'พี่สอง', locationPath: 'HOLIDAY > ห้อง 509' } };
const listed = { success: true, more: false, items: [{ code: '365PR2', name: 'พัดลม', state: 'ยังไม่พบ', expected: 'HOLIDAY > ห้อง 602', found: '', holder: '' }] };
const ALL = { ViewAssets: true, UpdateAssets: true, TransferAssets: true, UploadFiles: true, UploadAssetFiles: true, ExportAssetReports: true };

async function withPage(size, permissions, run) {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    const before = USERS.ADMIN.permissions;
    USERS.ADMIN.permissions = permissions;
    const sent = [];
    const record = (name, answer) => req => { if (req.method() === 'POST') sent.push([name, req.postDataJSON()]); return typeof answer === 'function' ? answer(req) : answer; };
    try {
        const session = await newSession(browser, size);
        await mockApi(session.context, origin, { as: 'ADMIN', extra: {
            '/api/assets/count/options': options,
            '/api/assets/count': record('create', req => (req.method() === 'POST' ? { success: true, round } : { success: true, rounds: [round] })),
            '/api/assets/count/r1': { success: true, round },
            '/api/assets/count/r1/items': listed,
            '/api/assets/count/r1/scan': record('scan', found),
            '/api/assets/count/r1/move': record('move', { success: true, summary: { ...summary, elsewhere: 0, moved: 1 } }),
            '/api/assets/count/r1/export': { success: true, round, rows: [{ code: '=1+1', name: 'a"b', state: 'พบ' }] },
            '/api/upload-drive': record('upload', { success: true, fileId: 'f1', fileUrl: 'https://drive.google.com/f1' }),
            '/api/assets/a1/attachments': record('attach', { success: true })
        } });
        session.page.on('dialog', dialog => dialog.accept());
        await session.page.goto(origin + '/asset-count.html');
        await run(session.page, sent);
        assert.deepEqual(session.problems, [], 'ต้องไม่มี error ในคอนโซล');
    } finally { USERS.ADMIN.permissions = before; await browser.close(); server.close(); }
}

for (const [name, size] of [['คอมพิวเตอร์', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 844, mobile: true }]]) {
    test(`ตรวจนับบน${name}: เปิดรอบ นับ ย้าย ถ่ายรูป ส่งออก ไม่ล้นจอ`, { skip }, () => withPage(size, ALL, async (page, sent) => {
        await page.waitForSelector('#acRounds [data-round]');
        assert.deepEqual(await layoutProblems(page), []);
        await page.click('#acCreate button[type="submit"]');
        await page.waitForSelector('#acList li');
        assert.equal(sent.find(s => s[0] === 'create')[1].companyId, 'c1');
        await page.fill('#acCode', '365PR1');
        await page.click('#acManual button');
        await page.waitForFunction(() => /เลือกห้องที่กำลังนับก่อน/.test(document.getElementById('acStatus').textContent));
        assert.equal(sent.filter(s => s[0] === 'scan').length, 0);
        await page.selectOption('#acRoom', 'room1');
        await page.waitForFunction(() => !document.getElementById('acManual').dataset.gaBusy);   // ตัวกันกดซ้ำกลางของระบบปลดใน 1.5 วินาที
        await page.click('#acManual button');
        await page.waitForSelector('#acLast [data-move]');
        assert.deepEqual(sent.find(s => s[0] === 'scan')[1], { code: '365PR1', locationId: 'room1' });
        assert.equal(await page.locator('#acLast img').count(), 0, 'ชื่อทรัพย์สินต้องไม่กลายเป็น HTML');
        assert.deepEqual(await layoutProblems(page), []);
        await page.click('#acLast [data-move]');
        await page.waitForFunction(() => /ย้ายในทะเบียนแล้ว/.test(document.getElementById('acStatus').textContent));
        assert.deepEqual(sent.find(s => s[0] === 'move')[1], { assetId: 'a1', locationId: 'room1' });
        const chooser = page.waitForEvent('filechooser');
        await page.click('#acLast [data-photo]');
        await (await chooser).setFiles({ name: 'p.png', mimeType: 'image/png', buffer: PNG });
        await page.waitForFunction(() => /บันทึกรูปของ 365PR1 แล้ว/.test(document.getElementById('acStatus').textContent));
        const attach = sent.find(s => s[0] === 'attach')[1];
        assert.deepEqual([attach.attachmentType, attach.storageFileId, attach.mimeType, attach.fileSize > 0], ['ASSET_PHOTO', 'f1', 'image/jpeg', true]);
        const download = page.waitForEvent('download');
        await page.click('#acExport');
        const csv = require('node:fs').readFileSync(await (await download).path(), 'utf8');
        assert.match(csv, /"'=1\+1","a""b"/);
    }));
}

test('สิทธิ์ดูอย่างเดียว: ไม่มีฟอร์มเปิดรอบ ไม่มีช่องสแกน/ปิดรอบ แต่ดูรายการได้', { skip }, () => withPage({ width: 390, height: 844, mobile: true }, { ViewAssets: true }, async page => {
    await page.waitForSelector('#acRounds [data-round]');
    assert.equal(await page.locator('#acCreate').isVisible(), false);
    await page.click('#acRounds [data-round]');
    await page.waitForSelector('#acList li');
    assert.deepEqual([await page.locator('#acScanPanel').isVisible(), await page.locator('#acClose').isVisible(), await page.locator('#acExport').isVisible()], [false, false, false]);
}));

test('สแกนไม่สำเร็จ (เน็ตหลุด/หลังบ้านปฏิเสธ): บอกว่ายังไม่บันทึกและเก็บรหัสไว้ให้ส่งใหม่', { skip }, () => withPage({ width: 390, height: 844, mobile: true }, ALL, async page => {
    await page.waitForSelector('#acRounds [data-round]');
    await page.click('#acRounds [data-round]');
    await page.waitForSelector('#acList li');
    await page.route('**/api/assets/count/r1/scan', route => route.abort());
    await page.selectOption('#acRoom', 'room1');
    await page.fill('#acCode', '365PR9');
    await page.click('#acManual button');
    await page.waitForFunction(() => /ยังไม่ได้บันทึก 365PR9/.test(document.getElementById('acStatus').textContent));
    assert.equal(await page.locator('#acRoom option[value="b1"]').count(), 0, 'อาคารที่มีห้องย่อยเลือกนับไม่ได้');
    // ชิ้นถัดไปสำเร็จ แต่โหลดรายการล้ม: ชิ้นที่ส่งไม่ได้ต้องยังค้างอยู่ และชิ้นที่บันทึกแล้วต้องไม่ถูกบอกว่าไม่ได้บันทึก
    await page.unroute('**/api/assets/count/r1/scan');
    await page.route('**/api/assets/count/r1/items**', route => route.abort());
    await page.waitForFunction(() => !document.getElementById('acManual').dataset.gaBusy);
    await page.fill('#acCode', '365PR1');
    await page.click('#acManual button');
    await page.waitForFunction(() => /บันทึก 365PR1 แล้ว แต่โหลดรายการไม่สำเร็จ/.test(document.getElementById('acStatus').textContent));
    assert.match(await page.locator('#acUnsent').textContent(), /365PR9/);
    assert.deepEqual(await layoutProblems(page), []);
    await page.click('#acUnsent [data-retry]');
    await page.waitForFunction(() => document.getElementById('acUnsent').hidden);
}));
