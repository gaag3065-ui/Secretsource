// บันทึกข้อความ: สวิตช์ฉบับภาษาอังกฤษ — ข้อความตายตัวเป็นอังกฤษทั้งหมด ข้อความที่พิมพ์เองคงเดิม · ข้อมูลทั้งหมดเป็นข้อมูลจำลอง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, edgePath } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const EXTRA = { '/api/staff/projects': { success: true, projects: [], stepTypes: { general: 'ทั่วไป' }, stepStatus: { todo: 'รอ' } }, '/api/staff/ga-work': { success: true, staff: [], sections: [] } };
const THAI = /[\u0E00-\u0E7F]/;

test('บันทึกข้อความ: สลับฉบับอังกฤษ/ไทย จำค่าได้ และไม่ล้นจอ', { skip }, async t => {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: EDGE });
    t.after(async () => { await browser.close(); server.close(); });
    for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 800, mobile: true }]) {
        const { context, page, problems } = await newSession(browser, size);
        await mockApi(context, origin, { as: 'ADMIN', extra: EXTRA });
        const open = async () => { await page.goto(`${origin}/ga-work.html`); await page.click('#gwClarification'); await page.waitForSelector('.cl-dialog[open] .cl-sec'); };
        const paper = () => page.innerText('.cl-paper');
        await open();
        assert.equal(await page.getAttribute('.cl-switch', 'aria-checked'), 'false', 'เริ่มต้นเป็นภาษาไทย');
        await page.fill('[name=date]', '2026-12-30');
        await page.click('.cl-switch');
        const en = await paper();
        for (const w of ['MEMORANDUM', 'Department:', 'GA Department', '30 December 2026', 'Subject:', '[Not specified]', 'Executive Management', 'Respectfully yours,', 'Signature', 'Name of Proposer', 'For Executive Consideration', 'Not Approved', 'Position: Executive', 'kindly consider approving']) assert.ok(en.includes(w), `${w} (${size.width})`);
        assert.ok(!THAI.test(en), `ฉบับอังกฤษต้องไม่มีอักษรไทยตายตัว: ${en}`);
        assert.equal(await page.isDisabled('[name=era]'), true);
        assert.equal(await page.inputValue('[name=era]'), 'ad');
        assert.equal(await page.isVisible('.cl-thai'), false);
        await page.fill('[name=subject]', 'ข้อความไทยที่พิมพ์เอง');
        assert.equal(await page.isVisible('.cl-thai'), true, 'เตือนเมื่อยังมีข้อความไทย');
        await page.click('.cl-switch'); await page.click('.cl-switch');
        assert.ok(await page.$eval('.cl-thai', e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'คำเตือนอยู่ในจอใกล้สวิตช์');
        for (let i = 0; i < 20; i++) await page.click('[data-cl=fsup]');   // ขนาดใหญ่สุด กล่องผู้บริหารต้องไม่ถูกตัด
        assert.deepEqual(await page.$$eval('.cl-sign-r p', ps => ps.filter(p => p.scrollWidth > p.clientWidth + 1).map(p => p.textContent)), [], 'ข้อความในกล่องไม่ถูกตัด');
        for (let i = 0; i < 14; i++) await page.click('[data-cl=fsdown]');
        await page.fill('[name=subject]', 'Request for approval');
        await page.fill('[name=closing]', 'Kindly approve.');
        assert.ok((await paper()).includes('Kindly approve.'), 'ประโยคที่พิมพ์เองไม่ถูกแทน');
        await open();   // เปิดใหม่ต้องจำภาษาไว้
        assert.equal(await page.getAttribute('.cl-switch', 'aria-checked'), 'true');
        page.once('dialog', d => d.accept());
        await page.click('[data-cl=clear]');
        assert.equal(await page.getAttribute('.cl-switch', 'aria-checked'), 'true', 'ล้างฟอร์มไม่เปลี่ยนภาษา');
        await page.click('.cl-switch');
        const th = await paper();
        assert.ok(th.includes('บันทึกข้อความ') && th.includes('ด้วยความเคารพ'));
        assert.equal(await page.isDisabled('[name=era]'), false);
        assert.equal(await page.inputValue('[name=era]'), 'be', 'กลับมาใช้ปีเดิมที่เลือกไว้');
        assert.ok(await page.$eval('.cl-form', f => f.scrollWidth - f.clientWidth) <= 1, `ฟอร์มไม่ล้น ${size.width}`);
        await page.click('.cl-switch');
        if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${size.width}.png` });
        await page.click('.cl-switch');
        assert.deepEqual(problems.filter(p => p.startsWith('pageerror')), []);
        await context.close();
    }
});

test('บันทึกข้อความ: เลือกว่ากล่องพิจารณาสำหรับใคร', { skip }, async t => {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: EDGE });
    t.after(async () => { await browser.close(); server.close(); });
    for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 800, mobile: true }]) {
        const { context, page, problems } = await newSession(browser, size);
        await mockApi(context, origin, { as: 'ADMIN', extra: EXTRA });
        await page.goto(`${origin}/ga-work.html`); await page.click('#gwClarification'); await page.waitForSelector('.cl-dialog[open] .cl-sec');
        const box = () => page.innerText('.cl-sign-r');
        assert.ok((await box()).includes('สำหรับผู้บริหารพิจารณา'));
        assert.equal(await page.isVisible('[name=audienceOther]'), false);
        await page.selectOption('[name=audience]', 'other');
        await page.fill('[name=audienceOther]', 'ฝ่ายจัดซื้อ');
        assert.ok((await page.innerText('.cl-paper')).includes('เรียน ฝ่ายจัดซื้อ'), 'เรียน ตามชื่อที่ระบุเอง');
        await page.selectOption('[name=audience]', 'exec');
        await page.fill('[name=reviewerPosition]', 'เจ้าของบ้าน');
        assert.ok((await box()).includes('ตำแหน่ง เจ้าของบ้าน'), 'ตำแหน่งที่พิมพ์เองไม่ถูกทับ');
        await page.fill('[name=reviewerPosition]', '');
        await page.selectOption('[name=audience]', 'acc');
        assert.ok((await box()).includes('สำหรับแผนกบัญชีพิจารณา') && (await box()).includes('ตำแหน่ง แผนกบัญชี'));
        assert.equal(await page.inputValue('[name=to]'), 'แผนกบัญชี');
        await page.selectOption('[name=audience]', 'landlord');
        assert.ok((await box()).includes('ไม่ยินยอม'));
        await page.click('.cl-switch');
        for (const w of ['For Landlord Consideration', 'Agreed', 'Not Agreed', 'Position: Landlord']) assert.ok((await box()).includes(w), w);
        assert.ok((await page.innerText('.cl-paper')).includes('To: Landlord'));
        await page.click('.cl-switch');
        await page.fill('[name=to]', 'คุณสมชาย'); await page.fill('[name=reviewerPosition]', 'ผู้จัดการ');
        await page.selectOption('[name=audience]', 'other');
        await page.fill('[name=audienceOther]', 'แผนกกฎหมาย');
        assert.ok((await box()).includes('สำหรับแผนกกฎหมายพิจารณา') && (await box()).includes('ตำแหน่ง ผู้จัดการ'), 'ตำแหน่งที่พิมพ์เองไม่ถูกทับ');
        assert.equal(await page.inputValue('[name=to]'), 'คุณสมชาย', 'เรียน ที่พิมพ์เองไม่ถูกทับ');
        await page.fill('[name=reviewerPosition]', '');
        assert.ok((await box()).includes('ตำแหน่ง แผนกกฎหมาย'));
        await page.goto(`${origin}/ga-work.html`); await page.click('#gwClarification'); await page.waitForSelector('.cl-dialog[open] .cl-sec');
        assert.equal(await page.inputValue('[name=audience]'), 'other', 'จำค่าที่เลือก');
        assert.ok(await page.$eval('.cl-form', f => f.scrollWidth - f.clientWidth) <= 1);
        assert.deepEqual(problems.filter(p => p.startsWith('pageerror')), []);
        await context.close();
    }
});

test('บันทึกข้อความ: สวิตช์อนุมัติ ปิดแล้วช่องติ๊กเว้นว่าง', { skip }, async t => {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: EDGE });
    t.after(async () => { await browser.close(); server.close(); });
    for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 800, mobile: true }]) {
        const { context, page, problems } = await newSession(browser, size);
        await mockApi(context, origin, { as: 'ADMIN', extra: EXTRA });
        const open = async () => { await page.goto(`${origin}/ga-work.html`); await page.click('#gwClarification'); await page.waitForSelector('.cl-dialog[open] .cl-sec'); };
        const box = () => page.innerText('.cl-sign-r');
        const height = () => page.$eval('.cl-sign-r', e => e.offsetHeight);
        await open();
        assert.equal(await page.getAttribute('[data-cl=approve]', 'aria-checked'), 'true');
        assert.ok((await box()).includes('☐ อนุมัติ'));
        const before = await height();
        await page.click('[data-cl=approve]');
        assert.ok(!(await box()).includes('☐'), 'ปิดแล้วไม่มีช่องติ๊ก');
        assert.equal(await height(), before, 'เว้นที่ว่างไว้ กล่องไม่หด');
        await open();
        assert.equal(await page.getAttribute('[data-cl=approve]', 'aria-checked'), 'false', 'จำค่าไว้');
        const [pop] = await Promise.all([context.waitForEvent('page'), page.click('[data-cl=print]')]);
        await pop.waitForSelector('.cl-sign-r');
        assert.ok(!(await pop.innerText('.cl-sign-r')).includes('☐'), 'หน้าพิมพ์ก็เว้นว่าง');
        await pop.close();
        await page.click('[data-cl=approve]');
        assert.ok((await box()).includes('☐ อนุมัติ'));
        const s = await page.$eval('[data-cl=approve]', e => { const a = e.getBoundingClientRect(), b = e.closest('.cl-posfield').getBoundingClientRect(); return a.left >= b.left - 1 && a.right <= b.right + 1; });
        assert.ok(s, `สวิตช์ไม่ล้นช่อง ${size.width}`);
        assert.ok(await page.$eval('.cl-poshead', e => e.offsetHeight < 26), 'สวิตช์อยู่บรรทัดเดียวกับหัวช่อง');
        if (process.env.SHOT) { await page.locator('[data-cl=approve]').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}-ap-${size.width}.png` }); }
        assert.deepEqual(problems.filter(p => p.startsWith('pageerror')), []);
        await context.close();
    }
});
