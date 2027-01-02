// เรทค่าเงินที่ประกันคิดให้ = ยอด LKR ÷ ยอด THB ของคู่แรกที่มีค่า > 0 ทั้งสองฝั่ง (OPD → IPD → ทำฟัน) ทศนิยม 4 ตำแหน่ง
// กติกาเดียวกับหลังบ้าน (modules/insurance-money.js) · หลังบ้านคำนวณซ้ำตอนบันทึกเสมอ
const insuranceRatePairs = [['PPUsageOPD', 'SLKUsageOpdLkr'], ['PPUsageIPD', 'SLKUsageIpdLkr'], ['DentalOPD', 'DentalUsageLkr']];

function insuranceRate(values) {
    const toNumber = value => Number(String(value ?? '').replace(/[,\s฿]/g, '')) || 0;
    for (const [thb, lkr] of insuranceRatePairs) {
        const t = toNumber(values?.[thb]), l = toNumber(values?.[lkr]);
        if (t > 0 && l > 0) return (l / t).toFixed(4);
    }
    return '';
}

// สกุลเงินท้องถิ่นตามพื้นที่ของเคส: SL = LKR · GE = GEL (ใช้ช่อง ...Lkr ชุดเดียวกันในชีต) · พื้นที่อื่น = ''
function localCurrencyOf(area) {
    const text = String(area ?? '').trim().toUpperCase();
    if (/SL|SRI LANKA|ศรีลังกา/.test(text)) return 'LKR';
    return /(^|[^A-Z])GE([^A-Z]|$)|GEORGIA|จอร์เจีย|จอเจีย/.test(text) ? 'GEL' : '';
}
const localCurrencyLabel = (text, currency) => String(text).replace(/\((?:LKR|GEL)\)/g, `(${currency || 'LKR'})`);
// เปลี่ยนป้ายช่องกรอกในฟอร์มให้ตรงสกุลของเคส และบอกว่าเรทคือสกุลใดต่อ 1 บาท
function applyCurrencyLabels(root, currency) {
    root?.querySelectorAll('label').forEach(label => {
        if (!label.dataset.baseText) label.dataset.baseText = label.textContent;
        const base = label.dataset.baseText;
        label.textContent = base.includes('เรทค่าเงิน') ? `${base} · ${currency || 'LKR'} ต่อ 1 บาท` : localCurrencyLabel(base, currency);
    });
}

// ช่องยอดเงินในตารางประวัติ: THB 3 → LKR 3 → เรท (ป้าย = ชื่อคอลัมน์เดียวกับฟอร์ม)
const insuranceMoneyColumns = [
    ['DentalOPD', 'ทำฟัน / หักวงเงิน OPD (THB)', ''], ['PPUsageOPD', 'OPD (THB)', ''], ['PPUsageIPD', 'IPD (THB)', ''],
    ['DentalUsageLkr', 'ทำฟัน / หักวงเงิน OPD (LKR)', 'slk-column'], ['SLKUsageOpdLkr', 'OPD (LKR)', 'slk-column'], ['SLKUsageIpdLkr', 'IPD (LKR)', 'slk-column'],
    ['ExchangeRatesIns', 'เรทค่าเงินที่ประกันคิดให้', 'slk-column']
];
const insuranceMoneyValues = (item, format) => insuranceMoneyColumns.map(([key, label, className]) => ({
    label, className, value: key === 'ExchangeRatesIns' ? insuranceRate(item) || '-' : format ? format(item[key]) : item[key] || '0'
}));
const insuranceMoneyCellsHtml = (item, { format, style = '', lkrStyle = style } = {}) => insuranceMoneyValues(item, format)
    .map(cell => `<td class="text-right ${cell.className}" data-label="${cell.label}" style="${cell.className ? lkrStyle : style}">${cell.value}</td>`).join('');

// ช่องกรอกของฟอร์มอัปเดตผลการรักษา และฟอร์มแก้ไข (ฟอร์มแก้ในแถวใช้ data-field-key)
const insuranceRateForms = [
    { PPUsageOPD: 'ocInpPPUsageOPD', PPUsageIPD: 'ocInpPPUsageIPD', DentalOPD: 'ocInpDentalOPD', SLKUsageOpdLkr: 'ocInpSlkOpdLkr', SLKUsageIpdLkr: 'ocInpSlkIpdLkr', DentalUsageLkr: 'ocInpDentalLkr', rate: 'ocInpRateIns' },
    { PPUsageOPD: 'mdInpPPUsageOPD', PPUsageIPD: 'mdInpPPUsageIPD', DentalOPD: 'mdInpDentalOPD', SLKUsageOpdLkr: 'mdInpSLKUsageOpdLkr', SLKUsageIpdLkr: 'mdInpSLKUsageIpdLkr', DentalUsageLkr: 'mdInpDentalLkr', rate: 'mdInpExchangeRatesIns' }
];

function refreshInsuranceRates(target) {
    if (typeof document === 'undefined') return;
    const row = target?.closest?.('tr');
    if (row && target.classList?.contains('inline-edit-field')) {
        const field = key => row.querySelector(`.inline-edit-field[data-field-key="${key}"]`);
        const out = field('ExchangeRatesIns');
        if (out) out.value = insuranceRate(Object.fromEntries(insuranceRatePairs.flat().map(key => [key, field(key)?.value])));
        return;
    }
    for (const form of insuranceRateForms) {
        const out = document.getElementById(form.rate);
        if (!out || (target && !Object.values(form).includes(target.id))) continue;
        out.value = insuranceRate(Object.fromEntries(insuranceRatePairs.flat().map(key => [key, document.getElementById(form[key])?.value])));
    }
}

if (typeof document !== 'undefined') document.addEventListener('input', event => refreshInsuranceRates(event.target), true);
