// สรุปรายตึก — ดาวน์โหลดรายงาน Excel (.xlsx): แท็บ "สรุป" · "รายยูนิต" · "ยกเลิกเช่า" (ถ้ามี)
(() => {
    const M = window.AccBuildingsModel;
    const text = v => ({ v: v ?? '', s: 'text' });
    const int = v => ({ v, s: 'int' });
    const money = v => ({ v: Math.round((v || 0) * 100) / 100, s: 'money' });
    const head = list => list.map(v => ({ v, s: 'head' }));
    const personText = e => [e.company, e.name || e.englishName, e.nickname ? `(${e.nickname})` : '', e.employeeId || e.centralId].filter(Boolean).join(' ');
    const billCells = bills => M.BILLS.flatMap(([type]) => { const b = bills[type]; return b ? [money(b.amount), text(M.periodText(b))] : [text('ยังไม่มีบิลมา'), text('')]; });

    function summarySheet(t, today) {
        const line = (label, value) => [{ v: label, s: 'label' }, value];
        return {
            name: 'สรุป', widths: [52, 22],
            rows: [
                [{ v: 'รายงานสรุปรายตึก', s: 'title' }], [`ข้อมูล ณ ${today}`], [],
                line('ตึกทั้งหมด', int(t.buildings)), line('ยูนิตทั้งหมด', int(t.units)), line('ยูนิตที่ทำสัญญาแล้ว', int(t.contracted)), line('ห้องว่าง', int(t.vacant)),
                line('ยูนิตรอตรวจ (ยูนิตใน DataBase ไม่ตรงทะเบียน)', int(t.review)), line('จำนวนพนักงานในตึกตามทะเบียน', int(t.employees)),
                line('ค่าเช่ารวมต่อเดือน (LKR)', money(t.rent)), line('ยอดบิลปัจจุบันที่ตั้งเบิกแล้วรวม (LKR)', money(t.bills))
            ]
        };
    }
    function unitSheet(buildings) {
        const titles = ['ตึก', 'ยูนิต', 'สถานะ', 'ประเภทห้อง', 'ค่าเช่า/เดือน (LKR)', 'จำนวนพนักงาน', 'รายชื่อพนักงาน', ...M.BILLS.flatMap(([, label]) => [label, `งวด ${label}`]), 'รายการค่าส่วนกลาง/อื่นๆ', 'รวมบิลปัจจุบัน (LKR)', 'รายชื่อรอตรวจ (อาจอยู่ห้องนี้)'];
        const rows = [head(titles)];
        for (const b of buildings) for (const u of b.units) {
            rows.push([text(b.name), text(u.unit), text(u.status), text(u.type), money(u.rent), int(u.people.length), text(u.people.map(personText).join('\n')), ...billCells(u.bills),
                text([...(u.bills.common?.names || []), ...(u.bills.other?.names || [])].join('\n')), money(M.billTotal(u.bills)),
                text(u.pending.map(e => `${personText(e)} — ลงไว้ ${[e.building, e.floor, e.room].filter(Boolean).join(' ')}`).join('\n'))]);
        }
        return { name: 'รายยูนิต', header: 0, rows, widths: [28, 10, 16, 22, 18, 12, 38, ...M.BILLS.flatMap(() => [16, 18]), 30, 20, 44] };
    }
    const cancelledSheet = list => ({
        name: 'ยกเลิกเช่า', header: 1, widths: [28, 10, 22, 18, 16, 36, 18],
        rows: [[{ v: 'ยูนิตที่ยกเลิกเช่าแล้ว (ไม่นับในยอดสรุป)', s: 'title' }], head(['ตึก', 'ยูนิต', 'ประเภทห้อง', 'ค่าเช่า/เดือน (LKR)', 'วันที่ยกเลิก', 'หมายเหตุ', 'บันทึกโดย']),
            ...list.map(c => [text(c.project), text(c.unit), text(c.type), money(c.rent), text(c.date), text(c.note), text(c.by)])]
    });

    const sheets = (model, today) => [summarySheet(model.totals, today), unitSheet(model.buildings), ...(model.cancelled.length ? [cancelledSheet(model.cancelled)] : [])];
    function download(model, today) {
        const bytes = window.AccBuildingsXlsx.build(sheets(model, today));
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: `รายงานสรุปรายตึก ${today}.xlsx` });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
    window.AccBuildingsReport = { sheets, download };
})();
