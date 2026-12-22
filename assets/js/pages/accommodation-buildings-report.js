// สรุปรายตึก — ดาวน์โหลดรายงาน (CSV UTF-8 มี BOM เปิดใน Excel ได้ทันที ภาษาไทยไม่เพี้ยน)
(() => {
    const M = window.AccBuildingsModel;
    // กันสูตรแฝงใน Excel: ข้อความที่ขึ้นต้นด้วย = + - @ ใส่ ' นำหน้า (ตัวเลขจริงรวมค่าติดลบไม่ถูกแตะ)
    // เลขยูนิตแบบ 4/7 หรือ 1/7/3 ถูก Excel แปลงเป็นวันที่ — ส่งเป็นข้อความตรงๆ
    const unitText = v => /^\d+([\/-]\d+)+$/.test(String(v || '')) ? { raw: `="${v}"` } : v;
    const cell = v => {
        if (v && v.raw) return `"${v.raw.replace(/"/g, '""')}"`;
        let s = typeof v === 'number' ? String(v) : String(v ?? '');
        if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
        return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const personText = e => [e.company, e.name || e.englishName, e.nickname ? `(${e.nickname})` : '', e.employeeId || e.centralId].filter(Boolean).join(' ');
    const billCells = bills => M.BILLS.flatMap(([type]) => { const b = bills[type]; return b ? [Math.round(b.amount * 100) / 100, M.periodText(b)] : ['ยังไม่มีบิลมา', '']; });

    function rows(model, today) {
        const t = model.totals;
        const out = [
            ['รายงานสรุปรายตึก', `ข้อมูล ณ ${today}`], [],
            ['ตึกทั้งหมด', t.buildings], ['ยูนิตทั้งหมด', t.units], ['ยูนิตที่ทำสัญญาแล้ว', t.contracted], ['ห้องว่าง', t.vacant], ['ยูนิตรอตรวจ (ยูนิตใน DataBase ไม่ตรงทะเบียน)', t.review], ['จำนวนพนักงานในตึกตามทะเบียน', t.employees],
            ['ค่าเช่ารวมต่อเดือน (LKR)', t.rent], ['ยอดบิลปัจจุบันที่ตั้งเบิกแล้วรวม (LKR)', t.bills], [],
            ['ตึก', 'ยูนิต', 'สถานะ', 'ประเภทห้อง', 'ค่าเช่า/เดือน (LKR)', 'จำนวนพนักงาน', 'รายชื่อพนักงาน', ...M.BILLS.flatMap(([, label]) => [label, `งวด ${label}`]), 'รายการค่าส่วนกลาง/อื่นๆ', 'รวมบิลปัจจุบัน (LKR)', 'รายชื่อรอตรวจ (อาจอยู่ห้องนี้)']
        ];
        for (const b of model.buildings) for (const u of b.units) {
            out.push([b.name, unitText(u.unit), u.status, u.type, u.rent || 0, u.people.length, u.people.map(personText).join(' | '), ...billCells(u.bills),
                [...(u.bills.common?.names || []), ...(u.bills.other?.names || [])].join(' | '), M.billTotal(u.bills), u.pending.map(e => `${personText(e)} — ลงไว้ ${[e.building, e.floor, e.room].filter(Boolean).join(' ')}`).join(' | ')]);
        }
        if (model.cancelled.length) {
            out.push([], ['ยูนิตที่ยกเลิกเช่าแล้ว (ไม่นับในยอดด้านบน)'], ['ตึก', 'ยูนิต', 'ประเภทห้อง', 'ค่าเช่า/เดือน (LKR)', 'วันที่ยกเลิก', 'หมายเหตุ', 'บันทึกโดย']);
            model.cancelled.forEach(c => out.push([c.project, unitText(c.unit), c.type, c.rent || 0, c.date, c.note, c.by]));
        }
        return out;
    }
    const csv = (model, today) => '﻿' + rows(model, today).map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
    function download(model, today) {
        const url = URL.createObjectURL(new Blob([csv(model, today)], { type: 'text/csv;charset=utf-8' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: `รายงานสรุปรายตึก ${today}.csv` });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    window.AccBuildingsReport = { csv, download };
})();
