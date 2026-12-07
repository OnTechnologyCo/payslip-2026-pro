'use strict';

const assert = require('assert');
const E = require('../src/payroll-engine.js');

console.log('Running PaySlip2026 Pro Stage 1 Engine Unit Tests...');

// 1. 2026년 최저임금 및 4대보험 요율 상수 검증
assert.strictEqual(E.RATES_2026.minHourlyWage, 10320);
assert.strictEqual(E.RATES_2026.nationalPensionEmployee, 0.0475);
assert.strictEqual(E.RATES_2026.healthInsuranceEmployee, 0.03595);
assert.strictEqual(E.RATES_2026.longTermCareOfHealth, 0.1314);
assert.strictEqual(E.RATES_2026.employmentInsuranceEmployee, 0.009);
console.log('  [PASS] 1. 2026 statutory constants verified');

// 2. 5인 미만 카페 알바 (주 20시간, 4주, 시급 10,320원, 주휴수당 포함, 연장 4시간)
const cafe = E.calculatePayslip({
  companyName: '온기커피',
  employeeName: '김민수',
  workplaceSize: 'under5',
  taxType: 'four_insurance',
  payType: 'hourly',
  hourlyWage: 10320,
  weeklyHours: 20,
  weeksCount: 4,
  includeWeeklyHoliday: true,
  overtimeHours: 4
});
// 기본급: 80 * 10320 = 825,600
// 주휴수당: (20/40)*8*4 = 16h * 10320 = 165,120
// 연장(5인 미만 1.0배): 4 * 10320 = 41,280
// 총 지급: 1,032,000
assert.strictEqual(cafe.summary.grossPay, 1032000);
assert.strictEqual(cafe.warnings.length, 0);
assert.strictEqual(cafe.deductions.find(d => d.code === 'NP').amount, 49020); // floor10(1032000 * 0.0475 = 49020)
assert.strictEqual(cafe.deductions.find(d => d.code === 'HI').amount, 37100); // floor10(1032000 * 0.03595 = 37100.4)
assert.strictEqual(cafe.deductions.find(d => d.code === 'LTC').amount, 4870); // floor10(37100 * 0.1314 = 4874.94)
assert.strictEqual(cafe.deductions.find(d => d.code === 'EI').amount, 9280);  // floor10(1032000 * 0.009 = 9288)
assert.ok(cafe.summary.netPay > 900000 && cafe.summary.totalEmployerCost > cafe.summary.grossPay);
console.log('  [PASS] 2. Under-5 cafe part-time + weekly holiday + 2026 4-insurance verified');

// 3. 5인 이상 정직원 월급제 (연장 1.5배 + 야간 0.5배 + 식대 20만 비과세)
const staff = E.calculatePayslip({
  companyName: '바른식탁',
  employeeName: '이서연',
  workplaceSize: '5orMore',
  taxType: 'four_insurance',
  payType: 'monthly',
  monthlyBasePay: 2600000,
  overtimeHours: 8,
  nightHours: 4,
  mealAllowance: 200000
});
assert.strictEqual(staff.summary.nonTaxableMeal, 200000);
assert.strictEqual(staff.summary.taxablePay, staff.summary.grossPay - 200000);
assert.ok(staff.earnings.find(e => e.code === 'OVERTIME').formula.includes('1.5배'));
assert.ok(staff.earnings.find(e => e.code === 'NIGHT').amount > 0);
console.log('  [PASS] 3. 5-or-more monthly staff + 1.5x overtime + 0.5x night + non-taxable meal verified');

// 4. 최저임금 위반 경고 검증
const lowWage = E.calculatePayslip({
  payType: 'hourly',
  hourlyWage: 9800,
  weeklyHours: 10,
  weeksCount: 4
});
assert.ok(lowWage.warnings.some(w => w.includes('최저임금 위반 주의')));
console.log('  [PASS] 4. Minimum wage violation warning verified');

// 5. 프리랜서 3.3% 및 카톡 텍스트/CSV 출력 검증
const free = E.calculatePayslip({
  employeeName: '박지훈',
  taxType: 'freelancer_33',
  payType: 'hourly',
  hourlyWage: 25000,
  weeklyHours: 12,
  weeksCount: 4,
  includeWeeklyHoliday: false
});
assert.strictEqual(free.summary.grossPay, 1200000);
assert.strictEqual(free.summary.totalDeductions, 39600); // 36000 + 3600
assert.strictEqual(free.summary.netPay, 1160400);

const kakaoText = E.generateKakaoText(cafe);
assert.ok(kakaoText.includes('임금명세서') && kakaoText.includes('주휴수당') && kakaoText.includes('근로기준법 제48조'));

const csv = E.generateLedgerCSV([cafe, staff, free]);
assert.ok(csv.startsWith('\uFEFF') && csv.includes('김민수') && csv.includes('이서연') && csv.includes('박지훈'));
console.log('  [PASS] 5. Freelancer 3.3%, KakaoTalk text & UTF-8 BOM CSV verified');

// 6. 2026 표준 근로계약서 초안 생성 검증
const contract = E.generateLaborContractDraft(cafe);
assert.ok(contract.includes('표 준 근 로 계 약 서'));
assert.ok(contract.includes('10,320원'));
assert.ok(contract.includes('근로기준법 제48조'));
assert.ok(contract.includes('김민수'));
console.log('  [PASS] 6. 2026 labor contract draft generation verified');

// 7. 오프라인 Pro 라이선스 키 생성 & 위변조 차단 검증
const { issueKey } = require('../scripts/generate_keys.js');
const validKey = issueKey('CAFE', '2626');
const vOk = E.verifyProKey(validKey);
assert.strictEqual(vOk.valid, true);
assert.strictEqual(vOk.tier, 'pro');
const tampered = validKey.slice(0, -1) + (validKey.endsWith('A') ? 'B' : 'A');
assert.strictEqual(E.verifyProKey(tampered).valid, false);
assert.strictEqual(E.verifyProKey('INVALID-KEY').valid, false);
console.log('  [PASS] 7. Offline Pro license key verification & tamper rejection verified (' + validKey + ')');

// 8. src/index.html 0% innerHTML 보안 감사
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
assert.strictEqual(html.includes('innerHTML'), false, 'innerHTML must not be used');
assert.ok(html.includes('application/ld+json'), 'Schema.org JSON-LD must exist');
console.log('  [PASS] 8. Zero-innerHTML XSS safety & Schema.org JSON-LD verified');

console.log('ALL 8 TEST SUITES PASSED!');
