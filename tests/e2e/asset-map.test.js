// หน้าผังพิกัด: เลือกสถานที่ → เลือกของ → ย้าย / ลากวาง / เปลี่ยนของชำรุด / ดึงของเข้า / หมุด · สิทธิ์ · ไม่ล้นจอ
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, layoutProblems, edgePath, USERS } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAlgAAAGQCAIAAAD9V4nPAAAABnRSTlMA/wD/AP83WBt9AAAACXBIWXMAAA7EAAAOxAGVKw4b';
const asset = (id, name, at, extra = {}) => ({ id, code: `365PR${id}`, name, statusCode: 'IN_USE', holder: 'พี่สอง', locationId: at, ...extra });
const SVG = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#ddd"/></svg>');
const view = {
    success: true, id: 'room1', path: 'HOLIDAY > ห้อง 602', companyId: 'c1', image: SVG, canAddSpot: true,
    spots: [
        { id: 'room1', name: 'ห้อง 602 (ยังไม่ระบุพิกัด)', companyId: 'c1', movable: true, pin: null, total: 0, assets: [] },
        { id: 'a1', name: 'A1', companyId: 'c1', movable: true, pin: { x: 30, y: 40 }, total: 2, assets: [asset('m1', '<img src=x onerror=alert(1)> เมาส์', 'a1'), asset('m2', 'จอคอมพิวเตอร์รุ่นชื่อยาวมากเพื่อทดสอบการตัดบรรทัดบนจอเล็ก', 'a1')] },
        { id: 'a2', name: 'A2', companyId: 'c1', movable: true, pin: { x: 70, y: 40 }, total: 0, assets: [] }
    ]
};
const options = { success: true, companies: [{ id: 'c1', code: '365' }], locations: [{ id: 'room1', companyId: 'c1', type: 'ROOM', path: 'HOLIDAY > ห้อง 602' }, { id: 'a1', companyId: 'c1', type: 'POSITION', path: 'HOLIDAY > ห้อง 602 > A1' }] };
const stock = { success: true, assets: [asset('s1', 'เมาส์สำรอง', 'st', { statusCode: 'SPARE', path: 'HOLIDAY > สต็อก' })] };
const ALL = { ViewAssets: true, TransferAssets: true, ChangeAssetStatus: true, ManageAssetMasters: true };

async function withPage(size, permissions, run, shown = view) {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: EDGE, headless: true });
    const before = USERS.ADMIN.permissions;
    USERS.ADMIN.permissions = permissions;
    const sent = [];
    const record = (name, answer) => req => { sent.push([name, req.postDataJSON()]); return answer; };
    try {
        const session = await newSession(browser, size);
        await mockApi(session.context, origin, { as: 'ADMIN', extra: {
            '/api/assets/map/options': options,
            '/api/assets/map/place/room1': shown,
            '/api/assets/map/search': req => { sent.push(['search', new URL(req.url()).search]); return stock; },
            '/api/assets/map/move': record('move', { success: true, moved: 1 }),
            '/api/assets/map/replace': record('replace', { success: true, broken: '365PRm1', replacement: '365PRs1' }),
            '/api/assets/map/place/room1/pins': record('pin', { success: true })
        } });
        session.page.on('dialog', dialog => dialog.accept());
        await session.page.goto(origin + '/asset-map.html');
        await session.page.waitForSelector('#amPlace:not([disabled])');
        await session.page.selectOption('#amPlace', 'room1');
        await session.page.waitForSelector('#amSpots [data-asset]');
        await run(session.page, sent);
        assert.deepEqual(session.problems, [], 'ต้องไม่มี error ในคอนโซล');
    } finally { USERS.ADMIN.permissions = before; await browser.close(); server.close(); }
}
const done = (page, pattern) => page.waitForFunction(source => new RegExp(source).test(document.getElementById('amStatus').textContent), pattern);

for (const [name, size] of [['คอมพิวเตอร์', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 844, mobile: true }]]) {
    test(`ผังบน${name}: เลือกแล้วย้าย · แตะหมุด · เปลี่ยนของชำรุด · ดึงของเข้า · วางหมุด · ไม่ล้นจอ`, { skip }, () => withPage(size, ALL, async (page, sent) => {
        assert.equal(await page.locator('#amPlace option[value="a1"]').count(), 0, 'พิกัดไม่อยู่ในรายการสถานที่');
        assert.equal(await page.locator('#amSpots img').count(), 0, 'ชื่อทรัพย์สินต้องไม่กลายเป็น HTML');
        assert.equal(await page.locator('#amPins [data-spot]').count(), 2);
        assert.deepEqual(await layoutProblems(page), []);
        await page.click('[data-asset="m1"]');
        assert.equal(await page.locator('#amBar').isVisible(), true);
        await page.click('[data-here="a2"]');
        await done(page, 'ย้ายแล้ว 1');
        assert.deepEqual(sent.find(s => s[0] === 'move')[1], { to: 'a2', items: [{ id: 'm1', from: 'a1' }] });
        await page.click('[data-asset="m2"]');
        await page.click('#amPins [data-spot="a2"]');
        await page.waitForFunction(() => document.getElementById('amBar').hidden);
        assert.deepEqual(sent.filter(s => s[0] === 'move')[1][1].items, [{ id: 'm2', from: 'a1' }]);
        await page.click('[data-asset="m1"]');
        await page.click('[data-replace]');
        await page.waitForSelector('#amResults [data-pick="s1"]');
        assert.match(sent.find(s => s[0] === 'search')[1], /stock=1/);
        await page.fill('#amNote', 'เมาส์พัง');
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));   // แถบล่างเป็น sticky ตรวจตอนอยู่ตำแหน่งจริงของมัน
        assert.deepEqual(await layoutProblems(page), []);
        await page.click('#amResults [data-pick="s1"]');
        await done(page, 'เปลี่ยนแล้ว');
        assert.deepEqual(sent.find(s => s[0] === 'replace')[1], { brokenId: 'm1', brokenFrom: 'a1', stockId: 's1', note: 'เมาส์พัง' });
        await page.click('[data-bring="a2"]');
        await page.click('#amResults [data-pick="s1"]');
        await done(page, 'ย้ายแล้ว 1');
        assert.deepEqual(sent.filter(s => s[0] === 'move')[2][1], { to: 'a2', items: [{ id: 's1', from: 'st' }] });
        await page.click('#amPinMode');
        await page.selectOption('#amPinSpot', 'room1');
        await page.locator('#amPins').click({ position: { x: 20, y: 20 } });
        await done(page, 'วางหมุด');
        const pin = sent.find(s => s[0] === 'pin')[1];
        assert.ok(pin.spotId === 'room1' && pin.x > 0 && pin.x < 20 && pin.y > 0);
    }));
}

test('ลากของไปวางบนพิกัดอื่น (คอมพิวเตอร์)', { skip }, () => withPage({ width: 1440, height: 900 }, ALL, async (page, sent) => {
    await page.dragAndDrop('[data-asset="m1"]', '.am-spot[data-spot="a2"] h2');
    await done(page, 'ย้ายแล้ว');
    assert.deepEqual(sent.find(s => s[0] === 'move')[1], { to: 'a2', items: [{ id: 'm1', from: 'a1' }] });
}));

test('สิทธิ์ดูอย่างเดียว: เห็นผังแต่เลือก/ย้าย/จัดแบบแปลนไม่ได้', { skip }, () => withPage({ width: 390, height: 844, mobile: true }, { ViewAssets: true }, async page => {
    await page.click('[data-asset="m1"]');
    assert.deepEqual([await page.locator('#amBar').isVisible(), await page.locator('#amTools').isVisible(), await page.locator('[data-bring]').count()], [false, false, 0]);
}));

test('เปลี่ยนสถานที่แล้วโหลดไม่สำเร็จ: ของ/แบบแปลน/ปุ่มของที่เดิมต้องหายไป (กันแก้ผิดห้อง)', { skip }, () => withPage({ width: 1440, height: 900 }, ALL, async page => {
    await page.route('**/api/assets/map/place/a1', route => route.abort());
    await page.evaluate(() => { const s = document.getElementById('amPlace'); s.add(new Option('อีกห้อง', 'a1')); s.value = 'a1'; s.dispatchEvent(new Event('change')); });
    await done(page, 'เชื่อมต่อหลังบ้านไม่ได้');
    assert.deepEqual([await page.locator('#amSpots [data-asset]').count(), await page.locator('#amTools').isVisible(), await page.locator('#amPlanCard').isVisible()], [0, false, false]);
}));

test('กด Enter บนหมุดขณะจัดหมุด ต้องไม่ย้ายหมุดไปมุมบนซ้าย', { skip }, () => withPage({ width: 1440, height: 900 }, ALL, async (page, sent) => {
    await page.click('#amPinMode');
    await page.locator('#amPins [data-spot="a1"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    assert.equal(sent.filter(s => s[0] === 'pin').length, 0);
}));

test('เลือกของแล้วจอไม่กระโดด รายการไม่เด้งกลับบน และแถบคำสั่ง/ผลลัพธ์อยู่ในจอเสมอ', { skip }, () => {
    const long = { ...view, spots: [{ ...view.spots[0], total: 30, assets: Array.from({ length: 30 }, (_, i) => asset('x' + i, 'เก้าอี้ ' + i, 'room1')) }, ...view.spots.slice(1)] };
    return withPage({ width: 390, height: 844, mobile: true }, ALL, async page => {
        const item = page.locator('[data-asset="x20"]');
        await item.scrollIntoViewIfNeeded();
        const before = (await item.boundingBox()).y;
        await item.click();
        assert.ok(Math.abs((await item.boundingBox()).y - before) < 4, 'ของที่เพิ่งแตะต้องอยู่ที่เดิม: ' + before + ' → ' + (await item.boundingBox()).y + ' list=' + await item.evaluate(el => el.closest('.am-list').scrollTop + ' win=' + window.scrollY));
        const bar = await page.locator('#amBar').boundingBox();
        assert.ok(bar.y >= 0 && bar.y + bar.height <= 845, 'แถบคำสั่งต้องอยู่ในจอ');
    }, long);
});
