// เข้า/ออกกล่องของหน้า "ห้องพักพนักงาน" แบบเดียวกับผู้ใช้จริง: หน้าโถง → กดกล่อง → ปุ่ม "กลับหน้าโถง" (ใช้ร่วมกันในเทสต์ห้องพักทุกไฟล์)
const hubVisible = page => page.locator('#dxHub').isVisible();
async function toHub(page) { if (!(await hubVisible(page))) await page.locator('[data-back]').click(); await page.locator('#dxHub').waitFor({ state: 'visible' }); }
async function goto(page, key) { await toHub(page); await page.locator(`[data-hub="${key}"]`).click(); await page.locator(`.dx-pane[data-pane="${key}"]:not([hidden])`).waitFor(); }
const active = page => page.evaluate(() => [...document.querySelectorAll('.dx-pane')].filter(p => !p.hidden).map(p => p.dataset.pane));
const HUB = ['exp', 'houses', 'sourcing', 'overview'];   // ลำดับกล่องบนหน้าโถง
module.exports = { toHub, goto, active, hubVisible, HUB };
