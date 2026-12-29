// หน้าบันทึกเปิดเคส (GA): กดบันทึก → ถามว่า "เปิดเคสใหม่" หรือ "บันทึกลงเคสเดิม (เคสต่อเนื่อง)"
// chooseCaseForSave(job, intake) → null = ยกเลิกการบันทึก · '' = เคสใหม่ · เลขเคส = บันทึกต่อใต้เคสนั้น
(() => {
    const code = value => String(value ?? '').trim().toUpperCase();

    window.chooseCaseForSave = async (job, intake) => {
        const insuranceId = code(job.insuranceId);
        if (!insuranceId || insuranceId === '-') return '';
        // ตัวเลือกจากพนักงานใช้ได้เฉพาะเมื่อรับเรื่องของคนเดียวกับที่กำลังบันทึก
        const mine = intake && code(intake.insuranceCode) === insuranceId ? intake : null;
        let cases = [];
        try {
            const res = await window.authFetch(`${window.APP_CONFIG.API_BASE_URL}/api/case-choices?insuranceId=${encodeURIComponent(job.insuranceId)}`, { cache: 'no-store' });
            if (res.status !== 404) {   // หลังบ้านรุ่นเก่ายังไม่มี → บันทึกเป็นเคสใหม่ตามเดิม
                const data = await res.json();
                if (!res.ok || data.success === false) throw new Error(data.message || 'โหลดรายการเคสเดิมไม่สำเร็จ');
                cases = data.cases || [];
            }
        } catch {
            return confirm('โหลดรายการเคสเดิมของพนักงานไม่สำเร็จ\nบันทึกเป็น "เคสใหม่" เลยไหม? (กด "ยกเลิก" เพื่อลองอีกครั้งภายหลัง)') ? '' : null;
        }
        if (mine?.continueCase && !cases.some(c => String(c.caseId) === String(mine.continueCase))) {
            alert(`พนักงานแจ้งว่าเป็นเคสต่อเนื่องของ #${mine.continueCase} แต่ไม่พบเคสนี้ในประวัติ (หรือถูกยกเลิกแล้ว)\nกรุณาเลือกเคสให้ถูกต้องในหน้าถัดไป`);
        }
        if (!cases.length) return '';
        const choice = await window.askCaseChoice({
            title: `บันทึกเคสของ ${job.employeeName}`,
            intro: mine?.continueCase ? `พนักงานแจ้งว่าเป็นอาการเดิมของเคส #${mine.continueCase}` : mine?.declared === 'new' ? 'พนักงานแจ้งว่าเป็นการรักษาครั้งใหม่' : '',
            newText: 'บันทึกเปิดเคสใหม่ (ได้เลขเคสใหม่)',
            continueText: 'บันทึกลงเคสเดิม (เป็นเคสต่อเนื่อง)',
            confirmText: 'บันทึก',
            cases: cases.map(c => /สำรองจ่าย/.test(c.status || '') ? { ...c, warn: '⚠️ ยังมียอดสำรองจ่ายรอนำส่ง — ถ้าบันทึกต่อเนื่อง สถานะเคสจะเปลี่ยนเป็นรอเข้ารักษา ควรส่งเคลมยอดเดิมก่อน' } : c),
            preselect: mine?.continueCase ? { mode: 'continue', caseId: mine.continueCase } : mine?.declared === 'new' ? { mode: 'new' } : null
        });
        if (!choice) return null;
        return choice.mode === 'continue' ? String(choice.caseId) : '';
    };
})();
