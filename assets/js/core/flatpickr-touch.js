// iPad/มือถือ: ใช้ปฏิทินและตัวเลือกเวลาของหน้าเว็บ (เหมือนจอคอม) ไม่สลับเป็นช่องวันที่ของเครื่อง
// สาเหตุ: ช่องของเครื่องที่ flatpickr สร้างแทน (1) คัดลอกสถานะ disabled ไปครั้งเดียว → เลือกพนักงานแล้วช่องยังล็อก
// (2) ค่าเวลาเริ่มต้นมีวินาทีติดมา → เลือกเวลาอื่นแล้วเบราว์เซอร์แจ้ง "ป้อนค่าที่ถูกต้อง" และบันทึกไม่ได้
(() => {
    if (!window.flatpickr) return;
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    window.flatpickr.setDefaults({
        disableMobile: true,
        minuteIncrement: 1,   // เวลาเข้ารักษาต้องกรอกเป็นนาทีได้ (ค่าเดิมทีละ 5 นาที พิมพ์ 10:17 แล้วถูกตีว่าไม่ถูกต้อง)
        // จอสัมผัส: แตะช่องแล้วเปิดปฏิทินอย่างเดียว ไม่เด้งแป้นพิมพ์ขึ้นมาบัง
        onReady: (dates, text, picker) => { if (touch) picker.input.setAttribute('inputmode', 'none'); }
    });
})();
