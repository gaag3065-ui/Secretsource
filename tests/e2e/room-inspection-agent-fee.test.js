// แบบตรวจรับห้องพัก: ค่าเอเย่นต์ 2 ช่อง + % ของค่าเช่าต่อเดือน — คำนวณ · บันทึก · โหลดกลับ · ส่งเข้า PDF · ล้างฟอร์ม · จอคอม + มือถือ
//   ข้อมูลจำลองที่ดักคำขอไปหลังบ้านเท่านั้น — ไม่แตะข้อมูลจริง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, layoutProblems, edgePath } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';

let shared = null;
const env = () => shared ||= (async () => ({ browser: await chromium.launch({ executablePath: EDGE, headless: true }), ...(await startStaticServer()) }))();
test.after(async () => { if (!shared) return; const { browser, server } = await shared; await browser.close(); server.close(); });

for (const [label, size] of [['จอคอม', { width: 1440, height: 900 }], ['มือถือ', { width: 390, height: 800, mobile: true }]]) {
    test(`ค่าเอเย่นต์และ % ของค่าเช่า (${label})`, { skip }, async () => {
        const { browser, origin } = await env();
        const { context, page, problems } = await newSession(browser, size);
        let draft = { building: 'อาคารเก่า', rentMonth: '400,000', rentMonthUnit: 'LKR' };   // แบบร่างเก่ายังไม่มีช่องค่าเอเย่นต์
        await mockApi(context, origin, { as: 'ADMIN', extra: {
            '/api/room-inspection/draft/checklist': req => { if (req.method() === 'PUT') draft = req.postDataJSON().data; return { success: true, data: draft, savedAt: new Date().toISOString() }; },
            '/api/room-inspection/draft/photos': { success: true, data: null },
            '/api/room-inspection/pdf': { success: true }
        } });
        try {
            await page.goto(origin + '/room-inspection.html');
            const input = name => page.locator(`#riChecklist [name="${name}"]`);
            const pct = n => page.locator(`.ri-pct[data-fee="agentFee${n}"]`);
            await page.waitForFunction(() => document.querySelector('[name="building"]').value === 'อาคารเก่า');
            assert.equal(await pct(1).textContent(), '—');

            await input('agentFee1').fill('400000');
            assert.equal(await input('agentFee1').inputValue(), '400,000');
            assert.equal(await pct(1).textContent(), '100%');
            await input('agentFee2').fill('133333');
            assert.equal(await pct(2).textContent(), '33.33%');
            await input('agentFee2').fill('500');          // 0.125% ปัดครึ่งขึ้น
            assert.equal(await pct(2).textContent(), '0.13%');
            await input('agentFee2').fill('1');
            assert.equal(await pct(2).textContent(), '<0.01%');

            await input('rentMonth').fill('800000');       // แก้ค่าเช่า % ต้องเปลี่ยนตาม
            assert.equal(await pct(1).textContent(), '50%');
            await input('rentMonth').fill('');
            assert.equal(await pct(1).textContent(), 'กรอกค่าเช่า');
            await input('rentMonth').fill('0');
            assert.equal(await pct(1).textContent(), 'กรอกค่าเช่า');
            await input('rentMonth').fill('400000');

            await input('agentFee1Unit').fill('usd');
            assert.equal(await pct(1).textContent(), 'คนละสกุลเงิน');
            await input('agentFee1Unit').fill('');
            await input('rentMonthUnit').fill('usd');      // เปลี่ยนสกุลค่าเช่า ช่องที่ว่างได้สกุลตาม
            assert.equal(await pct(1).textContent(), '100%');
            await input('rentMonthUnit').fill('LKR');
            await input('agentFee2').fill('200000');

            // ฟอร์มที่ยังไม่มีสกุล: พิมพ์สกุลที่ช่องเอเย่นต์ ต้องไม่ไปเปลี่ยนสกุลค่าเช่า/ช่องอื่น
            for (const name of ['rentMonthUnit', 'bookingUnit', 'agentFee1Unit', 'agentFee2Unit']) await input(name).evaluate(el => { el.value = ''; delete el.dataset.auto; });
            await input('agentFee1Unit').pressSequentially('usd');
            assert.equal(await input('rentMonthUnit').inputValue(), '');
            assert.equal(await input('bookingUnit').inputValue(), '');
            assert.equal(await input('agentFee2Unit').inputValue(), '');
            assert.equal(await pct(1).textContent(), 'คนละสกุลเงิน');
            assert.ok((await input('agentFee1').boundingBox()).width >= 110, 'ป้ายข้อความยาวต้องไม่บีบช่องยอดเงิน');
            await input('agentFee1Unit').fill('');

            const sent = page.waitForRequest('**/api/room-inspection/pdf');
            await page.click('[data-action="pdf-checklist"]');
            const data = (await sent).postDataJSON().data;
            assert.equal(data.agentFee1, '400,000');
            assert.equal(data.agentFee2, '200,000');
            assert.equal(draft.agentFee2, '200,000');

            await page.reload();
            await page.waitForFunction(() => document.querySelector('[name="agentFee2"]').value === '200,000');
            assert.equal(await pct(1).textContent(), '100%');
            assert.equal(await pct(2).textContent(), '50%');

            await input('agentFee2').scrollIntoViewIfNeeded();
            // แถบปุ่มล่างลอยทับเนื้อหาตามปกติ จึงซ่อนไว้เฉพาะตอนตรวจซ้อนทับ
            const bar = state => page.locator('[data-action="clear-checklist"]').evaluate((el, value) => { el.parentElement.style.visibility = value; }, state);
            await bar('hidden');
            assert.deepEqual(await layoutProblems(page), []);
            await bar('');
            const box = await pct(2).boundingBox(), field = await input('agentFee2').boundingBox();
            assert.ok(box.x >= field.x + field.width && box.x + box.width <= size.width, 'ตัวเลข % อยู่ด้านข้างและไม่ล้นจอ');
            assert.ok(field.width >= 90, `ช่องยอดเงินแคบเกินไป: ${field.width}`);

            page.once('dialog', dialog => dialog.accept());
            await page.click('[data-action="clear-checklist"]');
            assert.equal(await input('agentFee1').inputValue(), '');
            assert.equal(await pct(1).textContent(), '—');
            assert.deepEqual(problems, []);
        } finally { await context.close(); }
    });
}
