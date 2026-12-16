// บันทึกข้อความ (หน้างาน GA): เพิ่มหัวข้อย่อยได้หลายหัวข้อ แต่ละหัวข้อมีรายการย่อยของตัวเอง
// เพิ่ม / ลบ (ถามก่อนถ้ามีเนื้อหา) / เลื่อนขึ้นลง · ตัวอย่างหน้ากระดาษเรียงตามลำดับ · ร่างเก่าที่มีหัวข้อเดียวต้องยังอยู่ · ข้อมูลทั้งหมดเป็นข้อมูลจำลอง
const test = require('node:test'), assert = require('node:assert/strict');
const { chromium, startStaticServer, mockApi, newSession, edgePath } = require('./helpers');

const EDGE = edgePath();
const skip = EDGE ? false : 'ไม่พบ Microsoft Edge (ตั้ง EDGE_PATH ได้) — ข้ามการทดสอบรันจริง';
const EXTRA = { '/api/staff/projects': { success: true, projects: [], stepTypes: { general: 'ทั่วไป' }, stepStatus: { todo: 'รอ' } }, '/api/staff/ga-work': { success: true, staff: [], sections: [] } };

async function openMemo(browser, origin, size, draft) {
    const s = await newSession(browser, size);
    await mockApi(s.context, origin, { as: 'ADMIN', extra: EXTRA });
    if (draft) await s.context.addInitScript(d => { try { if (!localStorage.getItem('gaMemoDraft')) localStorage.setItem('gaMemoDraft', d); } catch { /* ignore */ } }, draft);
    await s.page.goto(`${origin}/ga-work.html`);
    await s.page.click('#gwClarification');
    await s.page.waitForSelector('.cl-dialog[open] .cl-sec');
    return s;
}
// หัวข้อ/รายการในตัวอย่างหน้ากระดาษตามลำดับที่เห็น
const paper = page => page.$$eval('.cl-paper .cl-h, .cl-paper .cl-steps p', els => els.map(e => (e.classList.contains('cl-h') ? 'H:' : 'I:') + e.textContent.trim()));
const fillSec = async (page, i, title, items) => {
    await page.fill(`.cl-sec[data-i="${i}"] [data-sec=title]`, title);
    await page.fill(`.cl-sec[data-i="${i}"] [data-sec=items]`, items);
};

test('บันทึกข้อความ: หลายหัวข้อย่อย เพิ่ม ลบ เลื่อน และเก็บร่าง', { skip }, async t => {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: EDGE });
    t.after(async () => { await browser.close(); server.close(); });
    for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 800, mobile: true }]) {
        const { context, page, problems } = await openMemo(browser, origin, size);
        const label = `${size.width}px`;
        assert.equal(await page.locator('.cl-sec').count(), 1, `เริ่มต้นมี 1 หัวข้อ ${label}`);
        await fillSec(page, 0, 'ข้อมูลสัญญาและทรัพย์สิน', 'สัญญาเช่าลงวันที่ 23 เมษายน 2026\nตู้เย็น LG 350 ลิตร');
        await page.click('[data-cl=secadd]');
        assert.equal(await page.locator('.cl-sec').count(), 2, `กดเพิ่มได้หัวข้อที่ 2 ${label}`);
        assert.equal(await page.evaluate(() => document.activeElement?.dataset.sec), 'title', 'โฟกัสไปที่ช่องหัวข้อใหม่');
        await fillSec(page, 1, 'ค่าเสียหาย', '65,520.21 LKR');
        await page.click('[data-cl=secadd]');
        await fillSec(page, 2, '', 'รายการไม่มีหัวข้อ');
        assert.deepEqual(await paper(page), ['H:ข้อมูลสัญญาและทรัพย์สิน', 'I:สัญญาเช่าลงวันที่ 23 เมษายน 2026', 'I:ตู้เย็น LG 350 ลิตร', 'H:ค่าเสียหาย', 'I:65,520.21 LKR', 'I:รายการไม่มีหัวข้อ'], `ตัวอย่างเรียงตามหัวข้อ ${label}`);
        // เลื่อนหัวข้อที่ 1 ลง → ค่าเสียหายขึ้นก่อน และปุ่มบนสุด/ล่างสุดกดไม่ได้
        assert.equal(await page.isDisabled('.cl-sec[data-i="0"] [data-cl=secup]'), true);
        assert.equal(await page.isDisabled('.cl-sec[data-i="2"] [data-cl=secdn]'), true);
        await page.click('.cl-sec[data-i="0"] [data-cl=secdn]');
        assert.equal((await paper(page))[0], 'H:ค่าเสียหาย', `เลื่อนลงแล้วสลับลำดับ ${label}`);
        assert.equal(await page.inputValue('.cl-sec[data-i="1"] [data-sec=title]'), 'ข้อมูลสัญญาและทรัพย์สิน', 'ช่องกรอกตามลำดับใหม่');
        // ลบ: ปฏิเสธ → ยังอยู่ · ยอมรับ → หายไปทั้งหัวข้อและรายการย่อย
        page.once('dialog', d => d.dismiss());
        await page.click('.cl-sec[data-i="0"] [data-cl=secdel]');
        assert.equal(await page.locator('.cl-sec').count(), 3, 'กดยกเลิกแล้วไม่ลบ');
        page.once('dialog', d => d.accept());
        await page.click('.cl-sec[data-i="0"] [data-cl=secdel]');
        assert.equal(await page.locator('.cl-sec').count(), 2);
        assert.ok(!(await paper(page)).includes('I:65,520.21 LKR'), 'รายการย่อยของหัวข้อที่ลบหายจากตัวอย่าง');
        // เก็บร่างแล้วเปิดใหม่ต้องได้ครบ
        const draft = await page.evaluate(() => JSON.parse(localStorage.getItem('gaMemoDraft')));
        assert.equal(draft.sections.length, 2);
        assert.equal(draft.steps, undefined);
        // หัวข้อว่างเปล่าลบได้ไม่ถาม และลบจนหมดจะเหลือช่องว่าง 1 ชุด
        await page.click('.cl-sec[data-i="1"] [data-cl=secdel]');
        page.once('dialog', d => d.accept());
        await page.click('.cl-sec[data-i="0"] [data-cl=secdel]');
        assert.equal(await page.locator('.cl-sec').count(), 1, 'ลบหมดแล้วเหลือ 1 ชุดว่าง');
        assert.equal(await page.inputValue('[data-sec=title]'), '');
        // กล่องหัวข้อไม่ล้นฟอร์ม
        const over = await page.$eval('.cl-form', f => f.scrollWidth - f.clientWidth);
        assert.ok(over <= 1, `ฟอร์มไม่ล้นแนวนอน ${label} (${over})`);
        assert.deepEqual(problems.filter(p => p.startsWith('pageerror')), []);
        await context.close();
    }
});

test('บันทึกข้อความ: ร่างเก่าที่มีหัวข้อเดียวย้ายเข้าหัวข้อที่ 1 และล้างฟอร์มเหลือ 1 ชุดว่าง', { skip }, async t => {
    const { server, origin } = await startStaticServer();
    const browser = await chromium.launch({ executablePath: EDGE });
    t.after(async () => { await browser.close(); server.close(); });
    const { context, page, problems } = await openMemo(browser, origin, { width: 1440, height: 900 }, JSON.stringify({ subject: 'เรื่องเดิม', stepsTitle: 'หัวข้อเดิม', steps: 'ข้อ ก\nข้อ ข' }));
    assert.equal(await page.inputValue('[data-sec=title]'), 'หัวข้อเดิม');
    assert.equal(await page.inputValue('[data-sec=items]'), 'ข้อ ก\nข้อ ข');
    assert.deepEqual(await paper(page), ['H:หัวข้อเดิม', 'I:ข้อ ก', 'I:ข้อ ข']);
    await page.click('[data-cl=secadd]');
    page.once('dialog', d => d.accept());
    await page.click('[data-cl=clear]');
    assert.equal(await page.locator('.cl-sec').count(), 1);
    assert.equal(await page.inputValue('[data-sec=title]'), '');
    assert.deepEqual(await paper(page), []);
    assert.deepEqual(problems.filter(p => p.startsWith('pageerror')), []);
    await context.close();
});
