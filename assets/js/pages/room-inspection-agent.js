// แบบตรวจรับ: แสดง % ของค่าเอเย่นต์เทียบกับค่าเช่าต่อเดือน (สูตรเดียวกับ PDF: checklist_page1.py → agent_fee)
(() => {
    const form = document.getElementById('riChecklist');
    const field = name => form.querySelector(`[name="${name}"]`);
    const amount = name => {
        const text = field(name).value.replaceAll(',', '').trim();
        return /^(\d+(\.\d*)?|\.\d+)$/.test(text) ? Number(text) : null;
    };
    const unit = name => field(name).value.trim().toUpperCase();

    function percentText(key, rentUnit) {
        const fee = amount(key), rent = amount('rentMonth');
        if (fee === null) return '—';
        if (!rent) return 'กรอกค่าเช่า';
        if ((unit(`${key}Unit`) || rentUnit) !== rentUnit) return 'คนละสกุลเงิน';
        const pct = Math.round(fee * 10000 / rent + 1e-7) / 100;   // ปัดครึ่งขึ้น 2 ตำแหน่ง
        if (fee && !pct) return '<0.01%';
        return `${pct.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
    }

    function render() {
        const rentUnit = unit('rentMonthUnit') || 'LKR';
        form.querySelectorAll('.ri-pct').forEach(node => {
            const key = node.dataset.fee;
            field(`${key}Unit`).placeholder = rentUnit;
            node.textContent = percentText(key, rentUnit);
        });
    }

    ['input', 'change', 'ri:filled'].forEach(type => form.addEventListener(type, render));
    render();
})();
