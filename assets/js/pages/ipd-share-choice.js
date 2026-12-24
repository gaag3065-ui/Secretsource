// วงเงิน OPD หมด → ป๊อปอัปอัปเดตเคสพับช่องยอดเงินไว้ก่อน แล้วถามว่าเป็น "เคสต่อเนื่อง" (ใช้วงเงิน IPD ร่วม — มีปุ่มดาวน์โหลดใบยินยอม)
// หรือ "IPD ปกติ" (ไม่ต้องใช้ใบยินยอม) · ไฟล์แบบฟอร์มเป็นแบบกลาง ไม่มีข้อมูลส่วนบุคคล
(function () {
    const FORM_URL = 'ipd-opd-consent-form.pdf?v=20261110';
    const FORM_NAME = 'หนังสือยินยอมใช้วงเงิน OPD-IPD ร่วมกัน.pdf';
    let pending = false;   // true = แสดงคำถามแล้วแต่ยังไม่ได้เลือก
    let checking = false;  // true = ยังรอยอดวงเงินจากหลังบ้าน

    window.openIpdShareConsentForm = function () {
        const link = document.createElement('a');
        link.href = FORM_URL;
        link.download = FORM_NAME;
        document.body.appendChild(link);
        link.click();
        link.remove();
    };

    // วงเงิน OPD คงเหลือจากชีตหมดแล้ว (ช่องว่าง / "-" = ไม่ทราบ ไม่ถือว่าหมด)
    // รูปแบบบัญชีของชีต: 0 แสดงเป็น " - " (มีช่องว่าง) และติดลบอยู่ในวงเล็บ
    window.isOpdLimitExhausted = function (value) {
        const raw = String(value ?? '');
        const text = raw.replace(/[,\s฿บาท]/g, '');
        if (text === '-') return raw !== '-';   // "-" เปล่าๆ = หลังบ้านใส่แทนช่องว่าง
        const number = /^\(.+\)$/.test(text) ? -Number(text.slice(1, -1)) : Number(text);
        return text !== '' && Number.isFinite(number) && number <= 0;
    };

    const byId = id => document.getElementById(id);

    function show(choice) {
        pending = !choice;
        byId('ocMoneySection').hidden = !choice;
        byId('ocIpdShareDownloadRow').hidden = choice !== 'shared';
        byId('ocIpdShareChoice').querySelectorAll('[data-ipd-choice]').forEach(button => {
            const active = button.dataset.ipdChoice === choice;
            button.classList.toggle('is-active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }

    function reset() {
        const box = byId('ocIpdShareChoice');
        if (!box) return;
        box.hidden = true;
        show(null);
        pending = false;
        byId('ocMoneySection').hidden = false;
    }

    // หายอดคงเหลือของพนักงานเจ้าของเคส: ใช้คนที่เลือกไว้ถ้าตรงกัน ไม่ตรง (ดูทุกคน/กรอง) ค้นใหม่จากรหัสประกัน
    async function findEmployee(code) {
        const selected = typeof selectedLimitEmployee !== 'undefined' ? selectedLimitEmployee?.employee : null;
        if (selected && String(selected.colC || '').trim() === code) return selected;
        const response = await window.authFetch(`${window.APP_CONFIG.API_BASE_URL}/api/search`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', gaSilent: true,
            body: JSON.stringify({ keyword: code })
        });
        const data = await response.json();
        if (!response.ok || !data.success) return null;
        return (data.employees || [data.employee]).find(item => String(item?.colC || '').trim() === code) || null;
    }

    let sequence = 0;
    async function open(eventItem) {
        const current = ++sequence;
        checking = false;
        reset();
        const box = byId('ocIpdShareChoice');
        const code = String(eventItem?.insuranceId || byId('hiddenInsuranceId')?.value || '').trim();
        if (!box || !code || code === '-') return;
        checking = true;
        try {
            const employee = await findEmployee(code);
            if (current === sequence) checking = false;
            if (current !== sequence || !employee || !window.isOpdLimitExhausted(employee.colBA)) return;
            const note = byId('ocIpdShareNote');
            const used = typeof analyzeLimits === 'function' ? analyzeLimits(employee).sharedCase : null;
            const elsewhere = used && String(used.caseId) !== String(eventItem.CaseIdNew);
            note.hidden = !elsewhere;
            note.textContent = elsewhere ? `⚠️ ใช้วงเงิน IPD ร่วมไปแล้วในเคส #${used.caseId} — ใช้ร่วมได้ครั้งเดียว` : '';
            box.hidden = false;
            show(null);
        } catch (error) {
            if (current === sequence) checking = false;   // ตรวจไม่ได้ (ออฟไลน์/ไม่มีสิทธิ์ค้นหา) ไม่ขวางการบันทึก
            console.error('IPD share choice:', error);
        }
    }

    document.addEventListener('click', event => {
        const choice = event.target.closest('#ocIpdShareChoice [data-ipd-choice]');
        if (choice) show(choice.dataset.ipdChoice);
        else if (event.target.closest('#ocIpdShareDownload')) window.openIpdShareConsentForm();
    });

    // เรียกตอนกดบันทึก: ยังไม่เลือกชนิดเคส → เตือนและพาไปที่คำถาม
    window.IpdShareChoice = {
        open,
        confirmed() {
            if (checking) {
                alert('กำลังตรวจยอดวงเงิน OPD อยู่ กรุณารอสักครู่แล้วกดบันทึกอีกครั้ง');
                return false;
            }
            if (!pending) return true;
            alert('วงเงิน OPD หมดแล้ว กรุณาเลือกก่อนว่าเป็น "เคสต่อเนื่อง" หรือ "IPD ปกติ"');
            byId('ocIpdShareChoice').scrollIntoView({ block: 'center' });
            byId('ocIpdShareChoice').querySelector('[data-ipd-choice]').focus();
            return false;
        }
    };
})();
