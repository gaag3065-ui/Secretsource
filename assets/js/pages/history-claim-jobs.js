// คอยผลการสร้างรายงานแบบเบื้องหลัง: หลังบ้านตอบ 202 + jobId แล้วถามสถานะเป็นระยะจนได้ไฟล์
// คำขอแต่ละครั้งสั้น ลิงก์ tunnel จึงไม่ตัดแม้การสร้างไฟล์ใช้เวลาหลายนาที
(function () {
    'use strict';
    const LIMIT_MS = 15 * 60 * 1000;
    const MAX_DROPS = 10;                                        // เน็ตสะดุดติดกันได้กี่ครั้ง
    const CHECK = 'กรุณาตรวจ "ประวัติรายงานทั้งหมด" ก่อนกดสร้างซ้ำ';

    // คืน Response ผลจริงของงาน (อ่านเนื้อหาครบแล้ว ถ้ารับไม่ครบจะขอใหม่ได้ หลังบ้านเก็บผลไว้)
    async function wait(accepted, onTick) {
        const { jobId } = await accepted.json().catch(() => ({}));
        if (!jobId) throw new Error(`หลังบ้านรับงานแต่ไม่ส่งรหัสงานกลับมา ${CHECK}`);
        const url = `${window.APP_CONFIG.API_BASE_URL}/api/history/claim-jobs/${encodeURIComponent(jobId)}`;
        const started = Date.now();
        let drops = 0;
        while (Date.now() - started < LIMIT_MS && drops < MAX_DROPS) {
            await new Promise(resolve => setTimeout(resolve, window.CLAIM_JOB_POLL_MS || 3000));
            onTick?.(Math.round((Date.now() - started) / 1000));
            try {
                const response = await window.authFetch(url, { cache: 'no-store', gaSilent: true,
                    signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(300000) : undefined });   // รวมเวลารับไฟล์ใหญ่
                if (response.status === 202) { drops = 0; continue; }
                // ผลจริงของงานมีป้าย X-Claim-Job เสมอ · ไม่มีป้าย = ตัวกลาง/ระบบอื่นตอบแทน ห้ามตีความเป็นผลของงาน
                if (response.headers.get('X-Claim-Job') !== 'done' && !response.ok) {
                    if (response.status >= 500 || response.status === 429) { drops++; continue; }
                    const data = await response.json().catch(() => ({}));
                    const text = data.message || 'ตรวจสถานะงานสร้างรายงานไม่สำเร็จ';
                    throw new Error(text.includes(CHECK) ? text : `${text} ${CHECK}`);
                }
                return new Response(await response.blob(), { status: response.status, headers: response.headers });
            } catch (error) {
                if (!['TypeError', 'TimeoutError', 'AbortError'].includes(error.name)) throw error;
                drops++;
            }
        }
        throw new Error(`ยังไม่ได้รับผลการสร้างรายงาน หลังบ้านอาจยังทำงานอยู่ ${CHECK}`);
    }

    window.ClaimReportJobs = { wait };
})();
