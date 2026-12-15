// หน้าโถงของ "จัดการห้องพักพนักงาน": เปิดมาเห็นกล่องโล่งๆ 4 กล่อง (ค่าใช้จ่าย · บ้านพัก · จัดหาบ้านพักใหม่ · ภาพรวม) → กดกล่องแล้วเข้าไปดูรายการ → ปุ่ม "กลับหน้าโถง"
//   ข้อมูลในเทสต์นี้เป็นข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, newSession, layoutProblems, edgePath, API_ORIGIN } = require('./helpers');
const { goto, toHub, active, hubVisible, HUB } = require('./acc-nav');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const perms = ['SearchData', 'ManageAccommodation', 'EditAccommodation', 'AccommodationFlow', 'AccommodationExpenses', 'AccommodationStatusNote', 'AccommodationPayments'];
const TITLES = ['ค่าใช้จ่าย', 'บ้านพัก', 'จัดหาบ้านพักใหม่', 'ภาพรวม'];
const room = (no, extra = {}) => ({ no, project: `อาคารทดสอบ ${no}`, unit: `Unit ${no}`, status: 'ทำสัญญาแล้ว', rent: 200000, type: '2 ห้องนอน 2 ห้องน้ำ', end: '1/1/2569', employees: 2, review: [], ...extra });
const ROOMS = [room(1), room(2, { status: 'รอทำสัญญา' }), room(3, { status: 'วางจองแล้ว' }), room(4, { review: ['ตรวจชื่อ'] })];

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

async function open(size, { query = '', failOverview = false, data = true } = {}) {
    const { browser, origin } = await env();
    const session = await newSession(browser, size);
    const cors = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const overview = { calls: 0 };
    await session.context.route(`${API_ORIGIN}/**`, route => {
        const req = route.request(), url = new URL(req.url());
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        const json = (body, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (url.pathname === '/api/session') return json({ success: true, user: { username: 'admin', name: 'ผู้ดูแล', role: 'ADMIN' }, permissions: Object.fromEntries(perms.map(p => [p, true])), csrfToken: 't' });
        if (url.pathname === '/api/accommodation-rooms/overview') {
            overview.calls++;
            if (failOverview && overview.calls === 1) return json({ success: false, message: 'ทดสอบ: เชื่อมต่อชีตไม่ได้' }, 500);
            if (failOverview) return json({ success: true, rooms: ROOMS, counts: { employeesOnWork: 10, employeesWithoutRoom: 3, employeesMatched: 7 }, issues: [], unmatched: [], employeeDirectory: [] });
        }
        return json({ success: true });
    });
    await session.page.goto(origin + '/accommodation.html' + query);
    await session.page.waitForSelector('.dx-hub-card', { state: 'attached', timeout: 25000 });
    if (data && !failOverview) await session.page.evaluate(rooms => {
        window.dispatchEvent(new CustomEvent('ro-data', { detail: { rooms, counts: { employeesOnWork: 10, employeesWithoutRoom: 3, employeesMatched: 7 } } }));
        window.dispatchEvent(new CustomEvent('ro-expense-alerts', { detail: { count: 1, alerts: [], stats: { unpaid: 4, rentOver: 1, airOver: 0, noticeDue: 2, paid: 5, total: 9, monthLabel: 'ธ.ค. 2569', cats: [['ค่าน้ำ', 2, 3]] } } }));
    }, ROOMS);
    return { ...session, origin, overview, close: () => session.context.close() };
}
const wrap = (size, options, run) => async () => {
    const s = await open(size, options);
    try { await run(s); assert.deepEqual(s.problems.filter(p => !/status of 5\d\d/.test(p)), [], 'ต้องไม่มี error ในคอนโซล'); } finally { await s.close(); }
};

for (const [name, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800 }]]) {
    test(`หน้าโถง (${name}): มีแค่ 4 กล่อง เรียงตามลำดับ · ยังไม่มีรายการ/ตารางใดแสดง · ปุ่มเครื่องมือด้านบนซ่อน · ป้ายสรุปบนกล่องตรงกับข้อมูล · เลย์เอาต์ไม่ซ้อน`, { skip }, wrap(size, {}, async ({ page }) => {
        assert.deepEqual(await page.locator('#dxHub .dx-hub-card b').allTextContents(), TITLES);
        assert.deepEqual(await page.locator('#dxHub [data-hub]').evaluateAll(els => els.map(e => e.dataset.hub)), HUB);
        assert.deepEqual(await active(page), [], 'หน้าโถงต้องไม่แสดงรายการของกล่องใดเลย');
        assert.equal(await page.locator('#dxBar').isVisible(), false);
        assert.equal(await page.locator('.as-head h1').isVisible(), true, 'ส่วนหัวของหน้าอยู่ที่หน้าโถงด้านหน้า');
        assert.equal(await page.locator('.as-actions').isVisible(), true, 'ปุ่มเครื่องมือ (รวมรูปตรวจห้อง/ใบรับ-ส่งเงินสด/เช่าที่พักใหม่ ฯลฯ) อยู่ที่หน้าโถง');
        const hrLink = page.locator('#asHrLink');
        assert.equal(await hrLink.getAttribute('href'), 'hr-housing.html', 'ปุ่มลิงก์หน้า HR ต้องชี้ไป hr-housing.html');
        assert.equal(await hrLink.getAttribute('target'), '_blank');
        assert.equal(await page.locator('.as-actions').evaluate(box => {
            const x = el => el.getBoundingClientRect().left, hr = box.querySelector('#asHrLink');
            return [...box.children].filter(c => c !== hr && c.offsetParent).every(c => x(hr) <= x(c) || hr.getBoundingClientRect().top < c.getBoundingClientRect().top);
        }), true, 'ปุ่ม HR ต้องอยู่ซ้ายสุดของแถวปุ่ม');
        assert.equal(await page.locator('table:visible').count(), 0, 'หน้าโถงต้องไม่มีตารางแสดงอยู่');
        const badge = key => page.locator(`[data-hub="${key}"] .dx-hub-badges`).textContent();
        assert.match(await badge('exp'), /ต้องดำเนินการ 7/);     // ค้างจ่าย 4 + เลยกำหนดเช่า 1 + แจ้งยกเลิก 2
        assert.match(await badge('houses'), /ต้องตรวจ 4/);        // รอตรวจ 1 + พนักงานยังไม่ระบุที่พัก 3
        assert.match(await badge('sourcing'), /2 ยูนิตระหว่างจัดหา/);
        assert.match(await badge('overview'), /งานที่ต้องติดตาม \d+/);
        assert.deepEqual(await layoutProblems(page, { overflow: true }), []);
    }));

    test(`เข้า-ออกทุกกล่อง (${name}): กดกล่อง → เห็นเฉพาะรายการของกล่องนั้น + ชื่อกล่อง + ปุ่มกลับ → กลับหน้าโถงได้ · เลย์เอาต์ไม่ซ้อน`, { skip }, wrap(size, {}, async ({ page }) => {
        for (const key of HUB) {
            await goto(page, key);
            assert.deepEqual(await active(page), [key]);
            assert.equal(await page.locator('#dxHub').isVisible(), false, 'เข้ากล่องแล้วหน้าโถงต้องซ่อน');
            assert.equal(await page.locator('#dxBarTitle').textContent(), TITLES[HUB.indexOf(key)]);
            assert.equal(await page.locator('.as-head').isVisible(), false, 'ส่วนหัวและปุ่มเครื่องมือไม่แสดงในหน้าของกล่องย่อย');
            assert.deepEqual(await layoutProblems(page, { overflow: true }), [], `หน้า ${key}`);
            await page.locator('[data-back]').click();
            assert.equal(await hubVisible(page), true, 'กดกลับแล้วต้องเห็นหน้าโถง');
            assert.deepEqual(await active(page), []);
        }
    }));
}

test('งานที่ต้องติดตามในหน้าภาพรวม → ไปกล่องที่เกี่ยวข้อง แล้วกลับหน้าโถงได้ · กล่องสถานะยูนิต → บ้านพัก', { skip }, wrap({ width: 1280, height: 800 }, {}, async ({ page }) => {
    for (const [label, target] of [['ค่าใช้จ่ายเดือนนี้ที่ยังไม่จ่าย', 'exp'], ['ยูนิตที่รอตรวจสอบข้อมูล', 'houses'], ['ยูนิตที่ยังอยู่ระหว่างจัดหา/ทำสัญญา', 'sourcing'], ['พนักงานที่ยังไม่ระบุที่พัก', 'houses']]) {
        await goto(page, 'overview');
        await page.locator('[data-sub-open="ov-todo"]').click();
        await page.locator('.dx-todo-item', { hasText: label }).click();
        assert.deepEqual(await active(page), [target], `${label} ต้องไปกล่อง ${target}`);
        if (target === 'exp') assert.match(await page.locator('#dxBarTitle').textContent(), /สาธารณูปโภค/, 'ไปหน้าของรายการนั้นเลย');   // ชุดจำลองนี้ไม่มีข้อมูลตาราง จึงตรวจจากชื่อหน้า
        await toHub(page);
        assert.equal(await hubVisible(page), true);
    }
    await goto(page, 'overview');
    await page.locator('[data-sub-open="ov-status"]').click();
    await page.locator('.dx-bar[data-status="รอทำสัญญา"]').click();
    assert.deepEqual(await active(page), ['houses']);
}));

test('แป้นพิมพ์: Tab ไปที่กล่อง + Enter เข้ากล่อง (โฟกัสไปที่ชื่อกล่อง) · กดกลับด้วย Enter แล้วโฟกัสกลับมาที่กล่องเดิมบนหน้าโถง', { skip }, wrap({ width: 1280, height: 800 }, {}, async ({ page }) => {
    await page.locator('[data-hub="houses"]').focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await active(page), ['houses']);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'dxBarTitle', 'เข้ากล่องแล้วโฟกัสต้องอยู่ที่ชื่อกล่อง (ผู้ใช้เครื่องอ่านจอรู้ว่าเปลี่ยนหน้าแล้ว)');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.activeElement.hasAttribute('data-back')), true, 'ปุ่มกลับอยู่ก่อนชื่อกล่อง กด Shift+Tab ถึงได้');
    await page.keyboard.press('Enter');
    assert.equal(await hubVisible(page), true);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.hub), 'houses', 'โฟกัสกลับมาที่กล่องที่เพิ่งเข้า');
}));

test('ปุ่มย้อนกลับของเบราว์เซอร์/มือถือ: กลับหน้าโถง · เดินหน้ากลับเข้ากล่องเดิม · ที่อยู่หน้าไม่เปลี่ยน · เข้ากล่องอื่นจากในกล่องแล้วย้อนครั้งเดียวถึงหน้าโถง', { skip }, wrap({ width: 1280, height: 800 }, {}, async ({ page }) => {
    const url = page.url();
    await goto(page, 'exp');
    assert.equal(page.url(), url, 'ที่อยู่หน้าต้องไม่เปลี่ยน (ไม่ชนกับเส้นทางของพอร์ทัล)');
    await page.goBack();
    await page.locator('#dxHub').waitFor({ state: 'visible' });
    assert.deepEqual(await active(page), []);
    await page.goForward();
    await page.locator('.dx-pane[data-pane="exp"]:not([hidden])').waitFor();
    await page.locator('[data-back]').click(); await page.locator('#dxHub').waitFor({ state: 'visible' });
    await goto(page, 'overview');
    await page.locator('[data-sub-open="ov-todo"]').click();
    await page.locator('.dx-todo-item', { hasText: 'ค่าใช้จ่ายเดือนนี้ที่ยังไม่จ่าย' }).click();
    await page.waitForFunction(() => /สาธารณูปโภค/.test(document.getElementById('dxBarTitle').textContent));
    assert.deepEqual(await active(page), ['exp']);
    await page.goBack();
    await page.waitForFunction(() => document.getElementById('dxBarTitle').textContent === 'ค่าใช้จ่าย');   // ย้อนจากหน้ารายการ = หน้าค่าใช้จ่าย (การ์ด 3 ใบ)
    await page.goBack();
    await page.locator('#dxHub').waitFor({ state: 'visible' });
}));

test('ลิงก์ ?page= เปิดตรงกล่อง (รวมชื่อรุ่นเก่า) และกลับหน้าโถงได้ · ค่าที่ไม่รู้จัก = หน้าโถง', { skip }, async () => {
    for (const [query, expected] of [['?page=exp', 'exp'], ['?page=units', 'houses'], ['?page=ledger', 'sourcing'], ['?page=checks', 'houses'], ['?page=people', 'houses'], ['?page=overview', 'overview'], ['?page=xyz', null], ['', null]]) {
        const s = await open({ width: 1280, height: 800 }, { query, data: false });
        try {
            assert.deepEqual(await active(s.page), expected ? [expected] : [], `query=${query}`);
            if (expected) { await s.page.locator('[data-back]').click(); assert.equal(await hubVisible(s.page), true, `กลับจาก ${query}`); }
            assert.deepEqual(s.problems.filter(p => !/status of 5\d\d/.test(p)), []);
        } finally { await s.close(); }
    }
});

test('โหลดข้อมูลล้มเหลว: หน้าโถงยังเปิดได้ · หน้าภาพรวมแจ้งข้อผิดพลาดพร้อมปุ่มลองใหม่ · ลองใหม่แล้วโหลดสำเร็จ', { skip }, async () => {
    const s = await open({ width: 1280, height: 800 }, { failOverview: true });
    try {
        const { page } = s;
        assert.equal(await hubVisible(page), true);
        await goto(page, 'overview');
        await page.locator('.dx-fail').waitFor({ timeout: 10000 });
        assert.match(await page.locator('.dx-fail').textContent(), /ทดสอบ: เชื่อมต่อชีตไม่ได้/);
        assert.equal(await page.locator('.dx-fail').getAttribute('role'), 'alert');
        assert.equal(await page.locator('#dash .sk').count(), 0, 'หน้าภาพรวมต้องไม่ค้างเป็น skeleton กำลังโหลด');
        await page.locator('[data-retry]').click();
        await page.locator('.dx-todo-item').first().waitFor({ state: 'attached', timeout: 10000 });
        assert.equal(await page.locator('.dx-fail').count(), 0);
        assert.ok(s.overview.calls >= 2, 'ปุ่มลองใหม่ต้องเรียกโหลดซ้ำจริง');
        await page.locator('[data-back]').click();
        assert.match(await page.locator('[data-hub="houses"] .dx-hub-badges').textContent(), /ต้องตรวจ|เรียบร้อย/, 'ข้อมูลมาแล้ว ป้ายบนกล่องหน้าโถงต้องขึ้นตาม');
        assert.deepEqual(s.problems.filter(p => !/status of 5\d\d/.test(p)), []);
    } finally { await s.close(); }
});

test('เลื่อนหน้าลงลึกในกล่องแล้วกดกลับ: เห็นหน้าโถงตั้งแต่ต้น (ไม่ค้างกลางหน้า) · เข้ากล่องใหม่เริ่มที่ต้นหน้า', { skip }, wrap({ width: 600, height: 420 }, {}, async ({ page }) => {
    const top = () => page.evaluate(() => document.querySelector('.dx-tabs-wrap').getBoundingClientRect().top);
    // กดด้วย dispatchEvent เพื่อไม่ให้เทสต์เลื่อนหน้าโถงเอง (เบราว์เซอร์จะคืนตำแหน่งเลื่อนเดิมของหน้าโถงตอนย้อนกลับ)
    await page.locator('[data-hub="overview"]').dispatchEvent('click');
    await page.locator('[data-sub-open="ov-status"]').dispatchEvent('click');
    await page.mouse.move(300, 300); await page.mouse.wheel(0, 900); await page.waitForTimeout(250);
    assert.ok((await top()) < -1, 'เตรียมเงื่อนไข: ต้องเลื่อนลงจนพ้นต้นหน้า');
    await page.locator('[data-back]').click(); await page.waitForTimeout(150);
    await page.locator('[data-back]').click();
    await page.waitForTimeout(150);
    assert.ok((await top()) >= -1, `กลับหน้าโถงแล้วต้องเห็นหน้าโถงตั้งแต่ต้น (ตำแหน่ง ${await top()})`);
    await page.locator('[data-hub="houses"]').click();
    await page.waitForTimeout(150);
    assert.ok((await top()) >= -1, 'เข้ากล่องแล้วต้องเริ่มที่ต้นหน้า');
}));
