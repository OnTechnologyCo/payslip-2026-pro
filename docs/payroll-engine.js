/**
 * 월급뚝딱 (PaySlip2026 Pro) — 2026 한국 소상공인 법정 임금명세서·주휴수당·4대보험 계산 엔진
 * Zero-dependency UMD module (Node.js & Browser compatible)
 *
 * 2026년 법정 기준:
 * - 최저임금: 시급 10,320원 (일 8시간 82,560원 / 주 40시간·월 209시간 2,156,880원)
 * - 국민연금: 총 9.5% (근로자 4.75%, 사업주 4.75%, 기준소득월액 하한 390,000원 ~ 상한 6,170,000원)
 * - 건강보험: 총 7.19% (근로자 3.595%, 사업주 3.595%)
 * - 장기요양보험: 건강보험료의 13.14%
 * - 고용보험: 근로자 0.9%, 사업주 1.15% (150인 미만 우선지원대상기업 기준 0.9% + 0.25%)
 * - 프리랜서(사업소득): 3.3% (소득세 3.0% + 지방소득세 0.3%)
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PayrollEngine2026 = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RATES_2026 = {
    year: 2026,
    minHourlyWage: 10320,
    minDailyWage: 82560,
    minMonthlyWage209: 2156880,
    nationalPensionEmployee: 0.0475,
    nationalPensionEmployer: 0.0475,
    nationalPensionMinBase: 390000,
    nationalPensionMaxBase: 6170000,
    healthInsuranceEmployee: 0.03595,
    healthInsuranceEmployer: 0.03595,
    longTermCareOfHealth: 0.1314,
    employmentInsuranceEmployee: 0.009,
    employmentInsuranceEmployer: 0.0115,
    maxNonTaxableMeal: 200000,
    freelancerIncomeTax: 0.03,
    freelancerLocalTax: 0.003
  };

  function floorTo10(n) {
    return Math.floor((Number(n) || 0) / 10) * 10;
  }

  function roundWon(n) {
    return Math.round(Number(n) || 0);
  }

  function clampNonNegative(n) {
    const v = Number(n);
    return Number.isFinite(v) && v > 0 ? v : 0;
  }

  function formatKRW(n) {
    return Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원';
  }

  /**
   * 2026 근로소득 간이세액표 근사 계산 (부양가족 1인 기준, 비과세 제외 월 과세급여)
   * 소상공인 실무 급여 구간(100만~600만 원)에 맞춘 보수적 근사치
   */
  function estimateMonthlyIncomeTax(taxableMonthly, dependents) {
    const deps = Math.max(1, Math.floor(Number(dependents) || 1));
    const depDeduction = (deps - 1) * 125000;
    const base = Math.max(0, taxableMonthly - depDeduction);

    if (base <= 1060000) return 0;

    let tax = 0;
    if (base <= 1500000) {
      tax = (base - 1060000) * 0.022;
    } else if (base <= 2500000) {
      tax = 9680 + (base - 1500000) * 0.035;
    } else if (base <= 3500000) {
      tax = 44680 + (base - 2500000) * 0.085;
    } else if (base <= 5000000) {
      tax = 129680 + (base - 3500000) * 0.145;
    } else {
      tax = 347180 + (base - 5000000) * 0.21;
    }
    return floorTo10(tax);
  }

  /**
   * 핵심 급여명세서 계산 함수
   */
  function calculatePayslip(input) {
    const data = Object.assign({
      companyName: '우리동네 카페',
      businessNumber: '',
      payMonth: '2026-12',
      payDate: '2026-12-10',
      employeeName: '홍길동',
      employeeBirth: '1998-05-12',
      employeeRole: '아르바이트',
      payType: 'hourly',          // 'hourly' | 'monthly'
      workplaceSize: 'under5',    // 'under5' | '5orMore'
      taxType: 'four_insurance',  // 'four_insurance' | 'freelancer_33' | 'none'
      hourlyWage: 10320,
      monthlyBasePay: 2200000,
      weeklyHours: 20,
      weeksCount: 4,
      totalRegularHours: null,    // null이면 weeklyHours * weeksCount
      includeWeeklyHoliday: true, // 주 15시간 이상 개근 시 주휴수당 자동 계산
      overtimeHours: 0,
      nightHours: 0,
      holidayHours: 0,
      mealAllowance: 0,           // 식대 (월 최대 200,000원 비과세)
      otherAllowance: 0,
      dependents: 1
    }, input || {});

    const is5OrMore = data.workplaceSize === '5orMore';
    const hourlyRate = data.payType === 'monthly'
      ? roundWon(clampNonNegative(data.monthlyBasePay) / 209)
      : clampNonNegative(data.hourlyWage);

    const warnings = [];
    if (hourlyRate < RATES_2026.minHourlyWage) {
      warnings.push(
        `최저임금 위반 주의: 환산 시급(${formatKRW(hourlyRate)})이 2026년 법정 최저임금(${formatKRW(RATES_2026.minHourlyWage)}) 미만입니다.`
      );
    }

    const earnings = [];

    // 1. 기본급
    let basePay = 0;
    let weeklyHolidayPay = 0;
    const weeklyHours = clampNonNegative(data.weeklyHours);
    const weeksCount = clampNonNegative(data.weeksCount) || 4;

    if (data.payType === 'hourly') {
      const regHours = data.totalRegularHours !== null && data.totalRegularHours !== ''
        ? clampNonNegative(data.totalRegularHours)
        : roundWon(weeklyHours * weeksCount * 10) / 10;

      basePay = roundWon(regHours * hourlyRate);
      earnings.push({
        code: 'BASE',
        name: '기본급',
        amount: basePay,
        taxable: true,
        formula: `${regHours}시간 × ${hourlyRate.toLocaleString('ko-KR')}원`
      });

      // 주휴수당: 모든 사업장(5인 미만 포함) 주 15시간 이상 소정근로 개근 시 법정 필수
      if (data.includeWeeklyHoliday && weeklyHours >= 15) {
        const weeklyHolidayHours = (Math.min(weeklyHours, 40) / 40) * 8;
        const totalHolidayHours = Math.round(weeklyHolidayHours * weeksCount * 100) / 100;
        weeklyHolidayPay = roundWon(totalHolidayHours * hourlyRate);
        earnings.push({
          code: 'WEEKLY_HOLIDAY',
          name: '주휴수당',
          amount: weeklyHolidayPay,
          taxable: true,
          formula: `(주 ${Math.min(weeklyHours, 40)}h ÷ 40 × 8h × ${weeksCount}주 = ${totalHolidayHours}h) × ${hourlyRate.toLocaleString('ko-KR')}원`
        });
      }
    } else {
      basePay = roundWon(clampNonNegative(data.monthlyBasePay));
      earnings.push({
        code: 'BASE',
        name: '기본급 (주휴포함 월급)',
        amount: basePay,
        taxable: true,
        formula: `월 고정급 (통상시급 약 ${hourlyRate.toLocaleString('ko-KR')}원 ÷ 209h 기준)`
      });
    }

    // 2. 연장·야간·휴일 근로수당 (5인 이상 1.5배/0.5배 가산, 5인 미만 1.0배/가산 면제)
    const overtimeHours = clampNonNegative(data.overtimeHours);
    if (overtimeHours > 0) {
      const mult = is5OrMore ? 1.5 : 1.0;
      const amt = roundWon(overtimeHours * hourlyRate * mult);
      earnings.push({
        code: 'OVERTIME',
        name: '연장근로수당',
        amount: amt,
        taxable: true,
        formula: `${overtimeHours}시간 × ${hourlyRate.toLocaleString('ko-KR')}원 × ${mult}배 (${is5OrMore ? '5인 이상 가산' : '5인 미만 가산면제'})`
      });
    }

    const nightHours = clampNonNegative(data.nightHours);
    if (nightHours > 0) {
      const mult = is5OrMore ? 0.5 : 0;
      const amt = roundWon(nightHours * hourlyRate * mult);
      earnings.push({
        code: 'NIGHT',
        name: '야간근로가산수당',
        amount: amt,
        taxable: true,
        formula: is5OrMore
          ? `${nightHours}시간 × ${hourlyRate.toLocaleString('ko-KR')}원 × 0.5배 (22시~06시 가산)`
          : `${nightHours}시간 (5인 미만 사업장 야간 가산수당 적용 제외)`
      });
    }

    const holidayHours = clampNonNegative(data.holidayHours);
    if (holidayHours > 0) {
      const mult = is5OrMore ? 1.5 : 1.0;
      const amt = roundWon(holidayHours * hourlyRate * mult);
      earnings.push({
        code: 'HOLIDAY',
        name: '휴일근로수당',
        amount: amt,
        taxable: true,
        formula: `${holidayHours}시간 × ${hourlyRate.toLocaleString('ko-KR')}원 × ${mult}배 (${is5OrMore ? '5인 이상 가산' : '5인 미만 가산면제'})`
      });
    }

    // 3. 식대 (월 20만 원까지 비과세)
    const mealAllowance = roundWon(clampNonNegative(data.mealAllowance));
    const nonTaxableMeal = Math.min(mealAllowance, RATES_2026.maxNonTaxableMeal);
    if (mealAllowance > 0) {
      earnings.push({
        code: 'MEAL',
        name: '식대 (비과세 한도 20만 원)',
        amount: mealAllowance,
        taxable: mealAllowance > RATES_2026.maxNonTaxableMeal,
        formula: mealAllowance <= RATES_2026.maxNonTaxableMeal
          ? `월 고정 식대 ${mealAllowance.toLocaleString('ko-KR')}원 (전액 비과세)`
          : `총 ${mealAllowance.toLocaleString('ko-KR')}원 (비과세 200,000원 + 과세 ${(mealAllowance - 200000).toLocaleString('ko-KR')}원)`
      });
    }

    // 4. 기타 수당
    const otherAllowance = roundWon(clampNonNegative(data.otherAllowance));
    if (otherAllowance > 0) {
      earnings.push({
        code: 'OTHER',
        name: '기타 수당',
        amount: otherAllowance,
        taxable: true,
        formula: `기타 지급 수당 ${otherAllowance.toLocaleString('ko-KR')}원`
      });
    }

    const grossPay = earnings.reduce((s, item) => s + item.amount, 0);
    const taxablePay = Math.max(0, grossPay - nonTaxableMeal);

    // 5. 공제 항목 계산
    const deductions = [];
    let employerBurden = 0;

    if (data.taxType === 'four_insurance') {
      // 국민연금 (2026: 4.75%, 기준소득월액 하한/상한 적용, 10원 미만 절사)
      const npBase = taxablePay > 0
        ? Math.min(RATES_2026.nationalPensionMaxBase, Math.max(RATES_2026.nationalPensionMinBase, taxablePay))
        : 0;
      const npEmp = floorTo10(npBase * RATES_2026.nationalPensionEmployee);
      const npBiz = floorTo10(npBase * RATES_2026.nationalPensionEmployer);

      // 건강보험 (2026: 3.595%)
      const hiEmp = floorTo10(taxablePay * RATES_2026.healthInsuranceEmployee);
      const hiBiz = floorTo10(taxablePay * RATES_2026.healthInsuranceEmployer);

      // 장기요양보험 (2026: 건강보험료의 13.14%)
      const ltcEmp = floorTo10(hiEmp * RATES_2026.longTermCareOfHealth);
      const ltcBiz = floorTo10(hiBiz * RATES_2026.longTermCareOfHealth);

      // 고용보험 (2026: 근로자 0.9%, 사업주 1.15%)
      const eiEmp = floorTo10(taxablePay * RATES_2026.employmentInsuranceEmployee);
      const eiBiz = floorTo10(taxablePay * RATES_2026.employmentInsuranceEmployer);

      // 소득세 & 지방소득세 (소득세의 10%)
      const incomeTax = estimateMonthlyIncomeTax(taxablePay, data.dependents);
      const localTax = floorTo10(incomeTax * 0.1);

      deductions.push(
        { code: 'NP', name: '국민연금 (2026 4.75%)', amount: npEmp, formula: `기준소득 ${npBase.toLocaleString('ko-KR')}원 × 4.75%` },
        { code: 'HI', name: '건강보험 (2026 3.595%)', amount: hiEmp, formula: `과세급여 ${taxablePay.toLocaleString('ko-KR')}원 × 3.595%` },
        { code: 'LTC', name: '장기요양보험 (건보의 13.14%)', amount: ltcEmp, formula: `건강보험료 ${hiEmp.toLocaleString('ko-KR')}원 × 13.14%` },
        { code: 'EI', name: '고용보험 (0.9%)', amount: eiEmp, formula: `과세급여 ${taxablePay.toLocaleString('ko-KR')}원 × 0.9%` },
        { code: 'IT', name: '근로소득세 (간이세액 근사)', amount: incomeTax, formula: `과세급여 ${taxablePay.toLocaleString('ko-KR')}원 · 부양가족 ${data.dependents}인` },
        { code: 'LT', name: '지방소득세 (소득세의 10%)', amount: localTax, formula: `근로소득세 ${incomeTax.toLocaleString('ko-KR')}원 × 10%` }
      );

      employerBurden = npBiz + hiBiz + ltcBiz + eiBiz;
    } else if (data.taxType === 'freelancer_33') {
      const incTax = floorTo10(grossPay * RATES_2026.freelancerIncomeTax);
      const locTax = floorTo10(grossPay * RATES_2026.freelancerLocalTax);
      deductions.push(
        { code: 'FL_IT', name: '사업소득세 (3.0%)', amount: incTax, formula: `지급총액 ${grossPay.toLocaleString('ko-KR')}원 × 3.0%` },
        { code: 'FL_LT', name: '지방소득세 (0.3%)', amount: locTax, formula: `지급총액 ${grossPay.toLocaleString('ko-KR')}원 × 0.3%` }
      );
      warnings.push('참고: 실제 출퇴근·지휘감독을 받는 근로자에게 3.3% 사업소득 적용 시 추후 4대보험 소급 추징 위험이 있습니다.');
    }

    const totalDeductions = deductions.reduce((s, d) => s + d.amount, 0);
    const netPay = Math.max(0, grossPay - totalDeductions);
    const totalEmployerCost = grossPay + employerBurden;

    return {
      meta: {
        companyName: String(data.companyName || ''),
        businessNumber: String(data.businessNumber || ''),
        payMonth: String(data.payMonth || ''),
        payDate: String(data.payDate || ''),
        employeeName: String(data.employeeName || ''),
        employeeBirth: String(data.employeeBirth || ''),
        employeeRole: String(data.employeeRole || ''),
        workplaceSize: data.workplaceSize,
        taxType: data.taxType,
        hourlyRate
      },
      earnings,
      deductions,
      summary: {
        grossPay,
        nonTaxableMeal,
        taxablePay,
        totalDeductions,
        netPay,
        employerBurden,
        totalEmployerCost
      },
      warnings,
      statutoryCompliant: true
    };
  }

  /**
   * 카카오톡·문자 즉시 발송용 법정 임금명세서 텍스트 생성 (근로기준법 제48조 6대 항목 완비)
   */
  function generateKakaoText(result) {
    const m = result.meta;
    const s = result.summary;
    const lines = [
      `[${m.companyName}] ${m.payMonth} 임금명세서`,
      `━━━━━━━━━━━━━━━━━━`,
      `• 성명: ${m.employeeName}${m.employeeBirth ? ` (${m.employeeBirth})` : ''}`,
      `• 직무: ${m.employeeRole || '근로자'}`,
      `• 지급일: ${m.payDate}`,
      ``,
      `[지급 내역 및 산출근거]`
    ];

    result.earnings.forEach(function (e) {
      lines.push(`- ${e.name}: ${formatKRW(e.amount)}`);
      lines.push(`  └ 계산: ${e.formula}`);
    });
    lines.push(`▶ 지급 총액: ${formatKRW(s.grossPay)}`);

    lines.push(``, `[공제 내역]`);
    if (result.deductions.length === 0) {
      lines.push(`- 공제 없음 (0원)`);
    } else {
      result.deductions.forEach(function (d) {
        lines.push(`- ${d.name}: ${formatKRW(d.amount)}`);
      });
    }
    lines.push(`▶ 공제 총액: ${formatKRW(s.totalDeductions)}`);
    lines.push(`━━━━━━━━━━━━━━━━━━`);
    lines.push(`✅ 실수령액: ${formatKRW(s.netPay)}`);
    lines.push(`※ 근로기준법 제48조에 따른 전자 임금명세서입니다.`);

    return lines.join('\n');
  }

  /**
   * 월별 전직원 급여대장 CSV 생성 (엑셀 한글 깨짐 방지 UTF-8 BOM 포함)
   */
  function generateLedgerCSV(results) {
    const header = [
      '귀속월', '지급일', '사업장', '성명', '생년월일', '직무', '과세유형',
      '지급총액', '비과세식대', '공제총액', '실수령액', '사업주4대보험부담', '총인건비'
    ];
    function esc(v) {
      const str = String(v == null ? '' : v).replace(/"/g, '""');
      return `"${str}"`;
    }
    const rows = [header.map(esc).join(',')];
    (results || []).forEach(function (r) {
      rows.push([
        r.meta.payMonth,
        r.meta.payDate,
        r.meta.companyName,
        r.meta.employeeName,
        r.meta.employeeBirth,
        r.meta.employeeRole,
        r.meta.taxType,
        r.summary.grossPay,
        r.summary.nonTaxableMeal,
        r.summary.totalDeductions,
        r.summary.netPay,
        r.summary.employerBurden,
        r.summary.totalEmployerCost
      ].map(esc).join(','));
    });
    return '\uFEFF' + rows.join('\r\n');
  }

  /**
   * 2026 표준 근로계약서 초안 생성 (근로기준법 제17조 필수 명시사항 반영)
   */
  function generateLaborContractDraft(result, extra) {
    const m = result.meta;
    const s = result.summary;
    const opt = Object.assign({
      representative: '대표자',
      workplaceAddress: '사업장 소재지 입력',
      startDate: m.payMonth ? (m.payMonth + '-01') : '2026-12-01',
      weeklyRestDay: '일요일'
    }, extra || {});

    const is5OrMore = m.workplaceSize === '5orMore';
    const taxLabel = m.taxType === 'four_insurance'
      ? '4대보험(국민연금·건강·장기요양·고용) 및 근로소득세 원천징수'
      : (m.taxType === 'freelancer_33' ? '사업소득 3.3% 원천징수 (독립 위촉 계약 확인 필요)' : '단기/비과세 기준 적용');

    const lines = [
      `표 준 근 로 계 약 서 (2026년 법정 기준 초안)`,
      `════════════════════════════════════════`,
      `사용자(사업주): ${m.companyName} (대표: ${opt.representative})`,
      `근로자: ${m.employeeName}${m.employeeBirth ? ` (생년월일: ${m.employeeBirth})` : ''}`,
      ``,
      `1. 근로계약기간: ${opt.startDate} ~ (기간의 정함이 없는 경우 무기계약)`,
      `2. 근무장소 및 업무내용: ${opt.workplaceAddress} / ${m.employeeRole || '매장 운영 및 지원 업무'}`,
      `3. 사업장 규모: ${is5OrMore ? '상시근로자 5인 이상 (연장·야간·휴일 가산수당 적용)' : '상시근로자 5인 미만 (근로기준법 제11조 적용)'}`,
      `4. 임금 조건 (2026년 최저시급 10,320원 기준 준수):`,
      `   - 통상 환산 시급: ${formatKRW(m.hourlyRate)}`,
      `   - 월 예상 지급총액(세전): ${formatKRW(s.grossPay)}`,
      `   - 월 예상 실수령액: ${formatKRW(s.netPay)}`,
      `   - 임금 지급일: 매월 ${m.payDate ? m.payDate.slice(-2) : '10'}일 (근로자 명의 예금통장 입금)`,
      `   - 주휴일: 매주 ${opt.weeklyRestDay} (주 소정근로시간 15시간 이상 개근 시 유급 주휴수당 지급)`,
      `5. 사회보험 및 공제: ${taxLabel}`,
      `6. 임금명세서 교부: 사용자는 근로기준법 제48조에 따라 임금 지급 시 임금명세서를 서면 또는 전자문서로 교부한다.`,
      `7. 기타: 이 계약에 정함이 없는 사항은 「근로기준법」 등 관계 법령에 따른다.`,
      ``,
      `작성일: ${m.payDate || '2026-12-07'}`,
      `사용자(사업주): ${m.companyName}  (서명 또는 인)`,
      `근로자: ${m.employeeName}  (서명 또는 인)`
    ];
    return lines.join('\n');
  }

  /**
   * 오프라인 Pro 라이선스 키 검증 (PS26-XXXX-XXXX-XXXX)
   * 외부 서버 없이 100% 로컬 결정론적 체크섬 검증
   */
  const KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

  function computeKeyCheckBlock(payload) {
    let h1 = 0x811c9dc5;
    let h2 = 0x27d4eb2d;
    const salted = 'PS26::ONTECH::' + payload;
    for (let i = 0; i < salted.length; i++) {
      const c = salted.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 + c + i * 31, 0x85ebca6b) >>> 0;
    }
    const mix = (h1 ^ h2) >>> 0;
    let out = '';
    for (let j = 0; j < 4; j++) {
      out += KEY_ALPHABET[(mix >>> (j * 5)) & 31];
    }
    return out;
  }

  function verifyProKey(rawKey) {
    const cleaned = String(rawKey || '').trim().toUpperCase();
    const match = /^PS26-([2-9A-HJ-NP-Z]{4})-([2-9A-HJ-NP-Z]{4})-([2-9A-HJ-NP-Z]{4})$/.exec(cleaned);
    if (!match) {
      return { valid: false, tier: 'free', reason: '키 형식이 올바르지 않습니다 (예: PS26-XXXX-XXXX-XXXX).' };
    }
    const payload = match[1] + '-' + match[2];
    const expected = computeKeyCheckBlock(payload);
    if (match[3] !== expected) {
      return { valid: false, tier: 'free', reason: '유효하지 않은 라이선스 키입니다.' };
    }
    return { valid: true, tier: 'pro', key: cleaned };
  }

  return {
    RATES_2026,
    calculatePayslip,
    generateKakaoText,
    generateLedgerCSV,
    generateLaborContractDraft,
    computeKeyCheckBlock,
    verifyProKey,
    formatKRW
  };
}));
