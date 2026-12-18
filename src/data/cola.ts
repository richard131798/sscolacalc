export interface IrmaaBracket {
  tier: number;
  label: string;
  singleRange: string;
  jointRange: string;
  singleMax: number;
  jointMax: number;
  monthlySurcharge: number;
  annualSurcharge: number;
}

export interface ColaCalcInput {
  monthlyBenefit: number;
  colaPct: number;
  partBMode: '2026_standard' | '2025_standard' | 'none';
  irmaaTier: number;
  filingStatus: 'single' | 'married_joint';
  otherIncome: number;
}

export interface ColaCalcResult {
  monthlyBenefit: number;
  colaPct: number;
  grossIncreaseMonthly: number;
  grossIncreaseAnnual: number;
  newGrossMonthly: number;
  newGrossAnnual: number;
  priorPartB: number;
  newPartBBase: number;
  irmaaSurchargeMonthly: number;
  partBIncreaseRaw: number;
  holdHarmlessApplied: boolean;
  holdHarmlessReason: string;
  effectivePartBTotal: number;
  effectivePartBIncrease: number;
  netMonthlyGain: number;
  netAnnualGain: number;
  estimatedNetMonthlyCheck: number;
  estimatedNetAnnualCheck: number;
  percentOfRaiseKept: number;
  provisionalIncome: number;
  taxableTier: '0%' | 'Up to 50%' | 'Up to 85%';
  taxThresholdLow: number;
  taxThresholdHigh: number;
  taxHeadroomToLow: number;
  fiveYearProjection: { year: number; grossMonthly: number; netMonthly: number }[];
}

export const COLA_CONSTANTS = {
  cola2025Official: 2.5,
  cola2026Official: 2.8,
  cola2027Projection: 2.6,
  partB2025Standard: 185.0,
  partB2026Standard: 202.9,
  partBDelta2026: 17.9,
  minBenefit: 800,
  maxBenefit: 5108,
  defaultBenefit: 2000,
} as const;

export const IRMAA_BRACKETS: IrmaaBracket[] = [
  {
    tier: 0,
    label: 'Standard (No IRMAA)',
    singleRange: '$109,000 or less',
    jointRange: '$218,000 or less',
    singleMax: 109000,
    jointMax: 218000,
    monthlySurcharge: 0,
    annualSurcharge: 0,
  },
  {
    tier: 1,
    label: 'Tier 1 IRMAA',
    singleRange: '$109,001 – $137,000',
    jointRange: '$218,001 – $274,000',
    singleMax: 137000,
    jointMax: 274000,
    monthlySurcharge: 81.2,
    annualSurcharge: 974.4,
  },
  {
    tier: 2,
    label: 'Tier 2 IRMAA',
    singleRange: '$137,001 – $171,000',
    jointRange: '$274,001 – $342,000',
    singleMax: 171000,
    jointMax: 342000,
    monthlySurcharge: 202.9,
    annualSurcharge: 2434.8,
  },
  {
    tier: 3,
    label: 'Tier 3 IRMAA',
    singleRange: '$171,001 – $205,000',
    jointRange: '$342,001 – $410,000',
    singleMax: 205000,
    jointMax: 410000,
    monthlySurcharge: 324.6,
    annualSurcharge: 3895.2,
  },
  {
    tier: 4,
    label: 'Tier 4 IRMAA',
    singleRange: '$205,001 – $499,999',
    jointRange: '$410,001 – $749,999',
    singleMax: 499999,
    jointMax: 749999,
    monthlySurcharge: 446.3,
    annualSurcharge: 5355.6,
  },
  {
    tier: 5,
    label: 'Tier 5 IRMAA (Top)',
    singleRange: '$500,000 or more',
    jointRange: '$750,000 or more',
    singleMax: Infinity,
    jointMax: Infinity,
    monthlySurcharge: 487.0,
    annualSurcharge: 5844.0,
  },
];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function computeColaBreakdown(input: ColaCalcInput): ColaCalcResult {
  const monthlyBenefit = Math.max(
    COLA_CONSTANTS.minBenefit,
    Math.min(COLA_CONSTANTS.maxBenefit, Number(input.monthlyBenefit) || COLA_CONSTANTS.defaultBenefit),
  );
  const colaPct = Math.max(0, Math.min(10, Number(input.colaPct) || 0));
  const irmaaIdx = Math.max(0, Math.min(IRMAA_BRACKETS.length - 1, Math.floor(Number(input.irmaaTier) || 0)));
  const irmaa = IRMAA_BRACKETS[irmaaIdx];
  const otherIncome = Math.max(0, Number(input.otherIncome) || 0);

  // SSA rounds individual monthly benefits down to the nearest dime ($0.10) after applying COLA
  const rawNewGross = monthlyBenefit * (1 + colaPct / 100);
  const newGrossMonthly = Math.floor(rawNewGross * 10) / 10;
  const grossIncreaseMonthly = round2(newGrossMonthly - monthlyBenefit);
  const grossIncreaseAnnual = round2(grossIncreaseMonthly * 12);
  const newGrossAnnual = round2(newGrossMonthly * 12);

  let priorPartB = 0;
  let newPartBBase = 0;
  if (input.partBMode === '2026_standard') {
    priorPartB = COLA_CONSTANTS.partB2025Standard;
    newPartBBase = COLA_CONSTANTS.partB2026Standard;
  } else if (input.partBMode === '2025_standard') {
    priorPartB = COLA_CONSTANTS.partB2025Standard;
    newPartBBase = COLA_CONSTANTS.partB2025Standard;
  }

  const irmaaSurchargeMonthly = input.partBMode === 'none' ? 0 : irmaa.monthlySurcharge;
  const partBIncreaseRaw = round2(Math.max(0, newPartBBase - priorPartB));

  let holdHarmlessApplied = false;
  let holdHarmlessReason = 'Not needed: gross COLA exceeds the Part B increase.';
  let effectivePartBIncrease = partBIncreaseRaw;

  if (input.partBMode === 'none') {
    holdHarmlessReason = 'Part B not deducted from Social Security.';
    effectivePartBIncrease = 0;
  } else if (irmaaIdx > 0) {
    holdHarmlessReason = 'Not protected: IRMAA enrollees are excluded from the Hold Harmless Rule.';
  } else if (partBIncreaseRaw > grossIncreaseMonthly && partBIncreaseRaw > 0) {
    holdHarmlessApplied = true;
    effectivePartBIncrease = grossIncreaseMonthly;
    holdHarmlessReason = 'Protected: Hold Harmless caps your Part B increase so your net check cannot shrink.';
  } else if (partBIncreaseRaw === 0) {
    holdHarmlessReason = 'Flat Part B baseline selected ($0 premium jump modeled).';
  }

  const effectivePartBTotal =
    input.partBMode === 'none' ? 0 : round2(priorPartB + effectivePartBIncrease + irmaaSurchargeMonthly);

  const priorNetMonthly =
    input.partBMode === 'none' ? monthlyBenefit : round2(monthlyBenefit - priorPartB);
  const estimatedNetMonthlyCheck = round2(Math.max(0, newGrossMonthly - effectivePartBTotal));
  const netMonthlyGain = round2(estimatedNetMonthlyCheck - priorNetMonthly);
  const netAnnualGain = round2(netMonthlyGain * 12);
  const estimatedNetAnnualCheck = round2(estimatedNetMonthlyCheck * 12);

  const percentOfRaiseKept =
    grossIncreaseMonthly > 0
      ? Math.max(0, Math.min(100, Math.round((netMonthlyGain / grossIncreaseMonthly) * 100)))
      : 0;

  // Federal Provisional Income = Other Income + 50% of Annual SS Benefit
  const provisionalIncome = round2(otherIncome + newGrossAnnual * 0.5);
  const taxThresholdLow = input.filingStatus === 'married_joint' ? 32000 : 25000;
  const taxThresholdHigh = input.filingStatus === 'married_joint' ? 44000 : 34000;
  let taxableTier: '0%' | 'Up to 50%' | 'Up to 85%' = '0%';
  if (provisionalIncome > taxThresholdHigh) {
    taxableTier = 'Up to 85%';
  } else if (provisionalIncome >= taxThresholdLow) {
    taxableTier = 'Up to 50%';
  }
  const taxHeadroomToLow = round2(taxThresholdLow - provisionalIncome);

  // 5-year compounding projection using selected COLA rate and 5.5%/yr Part B growth assumption
  const fiveYearProjection: { year: number; grossMonthly: number; netMonthly: number }[] = [];
  let projGross = newGrossMonthly;
  let projPartB = effectivePartBTotal;
  for (let i = 0; i < 5; i++) {
    const yr = 2026 + i;
    if (i > 0) {
      projGross = Math.floor(projGross * (1 + colaPct / 100) * 10) / 10;
      if (input.partBMode !== 'none') {
        projPartB = round2(projPartB * 1.055);
      }
    }
    fiveYearProjection.push({
      year: yr,
      grossMonthly: round2(projGross),
      netMonthly: round2(Math.max(0, projGross - projPartB)),
    });
  }

  return {
    monthlyBenefit,
    colaPct,
    grossIncreaseMonthly,
    grossIncreaseAnnual,
    newGrossMonthly,
    newGrossAnnual,
    priorPartB,
    newPartBBase,
    irmaaSurchargeMonthly,
    partBIncreaseRaw,
    holdHarmlessApplied,
    holdHarmlessReason,
    effectivePartBTotal,
    effectivePartBIncrease,
    netMonthlyGain,
    netAnnualGain,
    estimatedNetMonthlyCheck,
    estimatedNetAnnualCheck,
    percentOfRaiseKept,
    provisionalIncome,
    taxableTier,
    taxThresholdLow,
    taxThresholdHigh,
    taxHeadroomToLow,
    fiveYearProjection,
  };
}

export function lookupIrmaaByMagi(magi: number, filingStatus: 'single' | 'married_joint') {
  const cleanMagi = Math.max(0, Number(magi) || 0);
  const idx = IRMAA_BRACKETS.findIndex((b) =>
    filingStatus === 'married_joint' ? cleanMagi <= b.jointMax : cleanMagi <= b.singleMax,
  );
  const current = IRMAA_BRACKETS[idx === -1 ? IRMAA_BRACKETS.length - 1 : idx];
  const next = IRMAA_BRACKETS[current.tier + 1] || null;
  const ceiling = filingStatus === 'married_joint' ? current.jointMax : current.singleMax;
  const dollarsToNextCliff = Number.isFinite(ceiling) ? Math.max(0, Math.round(ceiling - cleanMagi)) : null;

  return {
    filingStatus,
    magi: cleanMagi,
    bracket: current,
    totalPartBWithIrmaa2026: round2(COLA_CONSTANTS.partB2026Standard + current.monthlySurcharge),
    dollarsToNextCliff,
    nextBracket: next,
  };
}

export interface BenefitTierPage {
  amount: number;
  slug: string;
  label: string;
  profileTag: string;
  uniqueIntro: string;
  partBAnalysis: string;
  irmaaAndTaxCliff: string;
  skipAdvice: string;
  faqs: { q: string; a: string }[];
}

const TIER_AMOUNTS = [
  1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800,
  3000, 3200, 3400, 3600, 3800, 4000, 4200, 4400, 4600, 4800,
];

function buildProfileTag(amount: number): string {
  if (amount <= 1400) return 'Early Claimer / Lower-Wage Benefit';
  if (amount <= 2000) return 'Near-Average Retired Worker Benefit';
  if (amount <= 2800) return 'Above-Average Full Retirement Age Benefit';
  if (amount <= 3800) return 'High-Earner / Delayed Claiming Benefit';
  return 'Maximum-Bracket Delayed (Age 70) Benefit';
}

export function getBenefitSkipAdvice(amount: number): string {
  if (amount <= 1400) {
    return `Skip complex IRMAA modeling if this $${amount.toLocaleString()}/mo check is your primary household income. Focus instead on the Hold Harmless Rule and state Medicare Savings Programs (MSP), which can pay the entire $${COLA_CONSTANTS.partB2026Standard.toFixed(2)}/mo Part B premium for qualifying low-income retirees.`;
  }
  if (amount <= 2400) {
    return `Walk away from headlines quoting only the gross percentage raise. At $${amount.toLocaleString()}/mo, the fixed $${COLA_CONSTANTS.partBDelta2026.toFixed(2)}/mo Medicare Part B jump absorbs a noticeable share of your raise, and adding a part-time paycheck or IRA withdrawal can push your provisional income past the $25,000 single tax threshold.`;
  }
  if (amount <= 3600) {
    return `Do not rely on standard 0%-tax assumptions at $${amount.toLocaleString()}/mo ($${(amount * 12).toLocaleString()}/yr gross). Half of your annual benefit alone puts you close to the $25,000 single provisional income trigger—one uncoordinated Required Minimum Distribution (RMD) can push up to 85% of your Social Security into federal taxable income.`;
  }
  return `Skip basic gross-only COLA tables if you collect $${amount.toLocaleString()}/mo ($${(amount * 12).toLocaleString()}/yr). At this bracket, Part B's standard hike is minor compared to the federal 85% benefit taxability cliff and IRMAA surcharges ($81.20–$487.00/mo extra) triggered by Roth conversions or capital gains.`;
}

function buildUniqueTierIntro(amount: number): string {
  const c2026 = computeColaBreakdown({
    monthlyBenefit: amount,
    colaPct: COLA_CONSTANTS.cola2026Official,
    partBMode: '2026_standard',
    irmaaTier: 0,
    filingStatus: 'single',
    otherIncome: 15000,
  });
  const partBShare = Math.round((COLA_CONSTANTS.partBDelta2026 / c2026.grossIncreaseMonthly) * 100);

  if (amount <= 1400) {
    return `A $${amount.toLocaleString()}/month Social Security benefit rises by $${c2026.grossIncreaseMonthly.toFixed(2)}/month under the 2.8% 2026 COLA, bringing your gross check to $${c2026.newGrossMonthly.toFixed(2)}. Because Medicare Part B is a flat dollar deduction rather than a percentage, a $${COLA_CONSTANTS.partBDelta2026.toFixed(2)}/month Part B hike absorbs ${partBShare}% of your gross raise—leaving $${c2026.netMonthlyGain.toFixed(2)}/month ($${c2026.netAnnualGain.toFixed(2)}/year) in real cash gain.`;
  }
  if (amount <= 2200) {
    return `At $${amount.toLocaleString()}/month—right around the national retired-worker midpoint—a 2.8% COLA adds $${c2026.grossIncreaseMonthly.toFixed(2)}/month ($${c2026.grossIncreaseAnnual.toFixed(2)}/year) before deductions. After subtracting the $${COLA_CONSTANTS.partBDelta2026.toFixed(2)}/month standard Medicare Part B increase, your net monthly deposit improves by $${c2026.netMonthlyGain.toFixed(2)}/month, letting you keep ${c2026.percentOfRaiseKept}% of the headline raise.`;
  }
  if (amount <= 3400) {
    return `Retirees receiving $${amount.toLocaleString()}/month see a $${c2026.grossIncreaseMonthly.toFixed(2)}/month gross boost at 2.8% COLA ($${c2026.newGrossAnnual.toLocaleString('en-US', { minimumFractionDigits: 2 })}/year). Standard Part B takes only ${partBShare}% of the increase, so you retain $${c2026.netMonthlyGain.toFixed(2)}/month net—making federal provisional income taxation, not base Part B, the bigger threat to your purchasing power.`;
  }
  return `High-benefit recipients at $${amount.toLocaleString()}/month gain $${c2026.grossIncreaseMonthly.toFixed(2)}/month ($${c2026.grossIncreaseAnnual.toFixed(2)}/year) from a 2.8% COLA, pushing annual gross benefits to $${c2026.newGrossAnnual.toLocaleString('en-US', { minimumFractionDigits: 2 })}. While standard Part B absorbs just ${partBShare}% of the raise, crossing a single IRMAA income cliff ($109,001 single / $218,001 joint) erases $${IRMAA_BRACKETS[1].annualSurcharge.toFixed(2)}/year instantly.`;
}

function buildPartBAnalysis(amount: number): string {
  const c2026 = computeColaBreakdown({
    monthlyBenefit: amount,
    colaPct: COLA_CONSTANTS.cola2026Official,
    partBMode: '2026_standard',
    irmaaTier: 0,
    filingStatus: 'single',
    otherIncome: 0,
  });
  const totalPartBPctOfCheck = ((COLA_CONSTANTS.partB2026Standard / c2026.newGrossMonthly) * 100).toFixed(1);
  return `With Part B deducted automatically from Social Security, the $${COLA_CONSTANTS.partB2026Standard.toFixed(2)}/month 2026 standard premium represents ${totalPartBPctOfCheck}% of your $${c2026.newGrossMonthly.toFixed(2)} gross benefit. Because your $${c2026.grossIncreaseMonthly.toFixed(2)} gross COLA exceeds the $${COLA_CONSTANTS.partBDelta2026.toFixed(2)} Part B jump, the Hold Harmless Rule does not need to intervene—you pay the full standard premium and pocket $${c2026.netMonthlyGain.toFixed(2)} more each month than last year.`;
}

function buildIrmaaAndTaxCliff(amount: number): string {
  const annualGross = round2(Math.floor(amount * 1.028 * 10) / 10 * 12);
  const halfSS = round2(annualGross * 0.5);
  const singleRoom = Math.max(0, round2(25000 - halfSS));
  const jointRoom = Math.max(0, round2(32000 - halfSS));
  return `Under IRS provisional income rules, 50% of your new $${annualGross.toLocaleString('en-US', { minimumFractionDigits: 2 })} annual benefit ($${halfSS.toLocaleString('en-US', { minimumFractionDigits: 2 })}) counts toward federal tax thresholds. Single filers have $${singleRoom.toLocaleString('en-US', { minimumFractionDigits: 2 })} of outside-income headroom before reaching the $25,000 threshold (50% taxable), while married couples filing jointly have $${jointRoom.toLocaleString('en-US', { minimumFractionDigits: 2 })} of headroom before $32,000. Remember: IRS thresholds are not indexed to inflation, so every annual COLA pushes more retirees into taxable territory.`;
}

export const BENEFIT_TIERS: BenefitTierPage[] = TIER_AMOUNTS.map((amount) => {
  const c2026 = computeColaBreakdown({
    monthlyBenefit: amount,
    colaPct: COLA_CONSTANTS.cola2026Official,
    partBMode: '2026_standard',
    irmaaTier: 0,
    filingStatus: 'single',
    otherIncome: 15000,
  });
  const c2027 = computeColaBreakdown({
    monthlyBenefit: c2026.newGrossMonthly,
    colaPct: COLA_CONSTANTS.cola2027Projection,
    partBMode: '2026_standard',
    irmaaTier: 0,
    filingStatus: 'single',
    otherIncome: 15000,
  });
  const label = `$${amount.toLocaleString()}/Month`;
  return {
    amount,
    slug: `${amount}-month-cola`,
    label,
    profileTag: buildProfileTag(amount),
    uniqueIntro: buildUniqueTierIntro(amount),
    partBAnalysis: buildPartBAnalysis(amount),
    irmaaAndTaxCliff: buildIrmaaAndTaxCliff(amount),
    skipAdvice: getBenefitSkipAdvice(amount),
    faqs: [
      {
        q: `How much is a 2.8% COLA increase on a $${amount.toLocaleString()} Social Security check?`,
        a: `A 2.8% COLA adds $${c2026.grossIncreaseMonthly.toFixed(2)} per month ($${c2026.grossIncreaseAnnual.toFixed(2)} per year) to a $${amount.toLocaleString()} gross benefit, raising the new gross check to $${c2026.newGrossMonthly.toFixed(2)} after SSA's dime-rounding rule.`,
      },
      {
        q: `What is my net take-home on $${amount.toLocaleString()}/month after Medicare Part B?`,
        a: `After subtracting the $${COLA_CONSTANTS.partB2026Standard.toFixed(2)} standard Part B premium, your estimated net deposit is $${c2026.estimatedNetMonthlyCheck.toFixed(2)}/month—a net increase of $${c2026.netMonthlyGain.toFixed(2)}/month compared to the prior year's $185.00 Part B baseline.`,
      },
      {
        q: `What could a 2.6% 2027 COLA projection add to this benefit?`,
        a: `If a 2.6% 2027 COLA projection applies on top of your $${c2026.newGrossMonthly.toFixed(2)} 2026 gross check, your gross monthly benefit would climb by roughly $${c2027.grossIncreaseMonthly.toFixed(2)}/month to $${c2027.newGrossMonthly.toFixed(2)} before 2027 Part B adjustments.`,
      },
    ],
  };
});

export interface ColaGuide {
  slug: string;
  title: string;
  shortTitle: string;
  description: string;
  category: string;
  readTime: string;
  updated: string;
  calcPresetQuery: string;
  leadSummary: string;
  sections: { heading: string; paragraphs: string[]; bullets?: string[] }[];
  skipBoxTitle: string;
  skipBoxBody: string;
  faqs: { q: string; a: string }[];
}

export const COLA_GUIDES: ColaGuide[] = [
  {
    slug: 'how-social-security-cola-is-calculated',
    title: 'How SSA Calculates COLA Using CPI-W (Q3 Formula & Rounding)',
    shortTitle: 'How SSA Calculates COLA (CPI-W)',
    description:
      'Exact step-by-step CPI-W Q3 average formula the Social Security Administration uses every October to set the annual COLA and round monthly checks.',
    category: 'COLA Formula',
    readTime: '5 min read',
    updated: '2026-01-15',
    calcPresetQuery: '?benefit=2000&cola=2.8&partb=2026_standard',
    leadSummary:
      'The Social Security Administration (SSA) does not vote on your annual raise. By statute, the Cost-of-Living Adjustment equals the percentage increase in the Consumer Price Index for Urban Wage Earners and Clerical Workers (CPI-W) from Q3 of the prior year to Q3 of the current year, rounded to the nearest tenth of a percent.',
    sections: [
      {
        heading: 'The Exact Q3 CPI-W Formula',
        paragraphs: [
          'Every October, the Bureau of Labor Statistics publishes September CPI-W data. SSA takes the arithmetic average of July, August, and September CPI-W index values for the current year and compares that three-month average against the same Q3 average from the last year a COLA took effect.',
          'For example, if the prior Q3 CPI-W average is 308.729 and the new Q3 average is 317.373, the raw percentage gain is (317.373 - 308.729) / 308.729 = 2.800%. SSA rounds to the nearest 0.1%, yielding a 2.8% COLA paid starting with December benefits (delivered in January).',
        ],
        bullets: [
          'Only July, August, and September CPI-W readings determine the official COLA—inflation spikes in January through June do not count unless prices stay elevated in Q3.',
          'If Q3 CPI-W is flat or negative, the COLA is 0.0%; benefits are never reduced for deflation.',
          'Individual monthly checks are multiplied by (1 + COLA%) and rounded down to the next lower multiple of $0.10 before Medicare Part B is withheld.',
        ],
      },
      {
        heading: 'Why CPI-W Often Lags Retiree Expenses',
        paragraphs: [
          'CPI-W tracks spending patterns of working-age urban households (roughly 30% of the U.S. population). Gasoline, commuter transit, and apparel carry heavier weights in CPI-W than in the experimental CPI-E index designed for Americans age 62 and older.',
          'Healthcare and housing make up a much larger slice of a retiree budget. When medical premiums and property insurance climb faster than gasoline, your official COLA understates your real-world cost increase even before Medicare Part B deductions.',
        ],
      },
      {
        heading: 'Worked Dollar Example: $2,000 Gross Benefit',
        paragraphs: [
          'Take a retiree receiving $2,000.00/month. Multiply $2,000.00 by 1.028 to get $2,056.00 gross (+$56.00/month, or +$672.00/year). Now subtract the $202.90 standard Medicare Part B premium instead of the prior $185.00 premium—a $17.90/month jump.',
          'Your actual bank deposit increases by $38.10/month ($457.20/year), not $56.00/month. That is why checking net take-home—not the headline COLA percentage—matters for real retirement budgeting.',
        ],
      },
    ],
    skipBoxTitle: 'When to Walk Away from Early Mid-Year COLA Headlines',
    skipBoxBody:
      'Ignore viral news articles predicting next year’s COLA in February or March. Because SSA only averages July, August, and September CPI-W, any forecast published before August has wide error bars. Wait for the July and August BLS releases before locking in next year’s IRA withdrawal budget.',
    faqs: [
      {
        q: 'When does the new Social Security COLA actually hit my bank account?',
        a: 'SSA announces the COLA in mid-October. Social Security retirement and SSDI recipients see the higher payment in January (on their normal second, third, or fourth Wednesday schedule). SSI recipients receive their first COLA-adjusted payment on December 31.',
      },
      {
        q: 'Does SSA round my COLA benefit up or down?',
        a: 'SSA rounds the percentage COLA to the nearest 0.1%, then rounds each beneficiary’s individual monthly benefit down to the nearest dime ($0.10) before deducting Medicare Part B.',
      },
    ],
  },
  {
    slug: 'medicare-part-b-increase-vs-cola',
    title: 'How Medicare Part B Premium Increases Eat Into Your COLA',
    shortTitle: 'Medicare Part B vs. COLA Raise',
    description:
      'See why flat-dollar Medicare Part B premium hikes take a much larger bite out of smaller Social Security checks than maximum-bracket benefits.',
    category: 'Medicare Part B',
    readTime: '5 min read',
    updated: '2026-01-15',
    calcPresetQuery: '?benefit=1400&cola=2.8&partb=2026_standard',
    leadSummary:
      'Social Security COLA is a percentage raise, while Medicare Part B is a flat dollar deduction. That structural mismatch means a $17.90/month Part B increase eats 64% of the COLA on a $1,000 check, 32% on a $2,000 check, and only 16% on a $4,000 check.',
    sections: [
      {
        heading: 'The Flat-Dollar vs. Percentage Squeeze',
        paragraphs: [
          'For most Medicare beneficiaries, CMS deducts the Part B monthly premium directly from Social Security before the deposit ever reaches your checking account. When standard Part B rises from $185.00 to $202.90/month (+$17.90), every standard enrollee pays that exact $17.90 jump regardless of whether their monthly benefit is $1,100 or $4,500.',
          'On a $1,200/month check with a 2.8% COLA (+$33.60 gross), the $17.90 Part B hike consumes 53% of your raise, leaving just $15.70/month in extra spending money. On a $3,600/month check (+$100.80 gross), the same $17.90 jump takes only 18%, leaving $82.90/month net.',
        ],
        bullets: [
          '$1,000/mo check at 2.8% COLA: +$28.00 gross − $17.90 Part B jump = +$10.10/mo net (36% kept).',
          '$2,000/mo check at 2.8% COLA: +$56.00 gross − $17.90 Part B jump = +$38.10/mo net (68% kept).',
          '$3,800/mo check at 2.8% COLA: +$106.40 gross − $17.90 Part B jump = +$88.50/mo net (83% kept).',
        ],
      },
      {
        heading: 'Part B Deductible & Medigap Spillover',
        paragraphs: [
          'Your monthly Part B premium is only half the Medicare equation. CMS also adjusts the annual Part B deductible each year, and Medigap (Plan G / Plan N) insurers reprice supplemental premiums independently of Social Security COLA.',
          'Comparing your Medigap or Medicare Advantage plan during Open Enrollment (October 15 – December 7) is often the fastest way to recover $30–$90/month that Part B inflation would otherwise erase.',
        ],
      },
    ],
    skipBoxTitle: 'Who Should Skip Part B Deduction Modeling',
    skipBoxBody:
      'Skip subtracting Part B from your COLA if you are still covered by an active employer group health plan (20+ employees) and have legally delayed Part B, or if a state Medicare Savings Program (QMB/SLMB/QI) pays your Part B premium on your behalf.',
    faqs: [
      {
        q: 'Can Medicare Part B increase by more than my Social Security COLA?',
        a: 'If you have Part B deducted directly from Social Security, were enrolled last year, and do not pay IRMAA, the Hold Harmless Rule prevents your Part B dollar increase from exceeding your gross COLA dollar increase. New enrollees and IRMAA payers are not protected.',
      },
      {
        q: 'Does Part D or Medicare Advantage also come out of my COLA?',
        a: 'Only if you elected Social Security withholding for your Part D or Medicare Advantage premium. Any plan premium increase you chose to withhold will further reduce your net January deposit.',
      },
    ],
  },
  {
    slug: 'hold-harmless-rule-explained',
    title: 'Social Security Hold Harmless Rule: Who Is Protected',
    shortTitle: 'Hold Harmless Rule Explained',
    description:
      'Exact eligibility rules for the Social Security Hold Harmless provision that stops Medicare Part B hikes from shrinking your net monthly benefit.',
    category: 'Medicare Protection',
    readTime: '4 min read',
    updated: '2026-01-15',
    calcPresetQuery: '?benefit=800&cola=2.0&partb=2026_standard',
    leadSummary:
      'The Social Security Hold Harmless Rule is a federal statutory guardrail: for roughly 70% of Medicare beneficiaries, a standard Medicare Part B premium increase cannot exceed your annual Social Security COLA dollar raise, guaranteeing your net check will not shrink from December to January.',
    sections: [
      {
        heading: 'How Hold Harmless Works in Plain Math',
        paragraphs: [
          'Suppose a beneficiary receives $800/month and faces a low-inflation year with a 1.5% COLA (+$12.00/month gross). If standard Medicare Part B jumps by $17.90/month that same year, deducting the full $17.90 would cut the beneficiary’s net check by $5.90/month.',
          'Under Hold Harmless, CMS caps that beneficiary’s Part B increase at exactly $12.00/month instead of $17.90/month. The net Social Security payment stays flat ($0.00 change) rather than dropping.',
        ],
      },
      {
        heading: 'Four Groups Excluded from Hold Harmless',
        paragraphs: [
          'Roughly 30% of Medicare enrollees receive zero Hold Harmless protection and must pay the full Part B increase regardless of their COLA size:',
        ],
        bullets: [
          'New Medicare Part B enrollees joining for the first time in the current calendar year.',
          'Higher-income retirees paying any tier of IRMAA (Single MAGI > $109,000 or Married Joint > $218,000).',
          'Beneficiaries who pay Medicare Part B directly by bill/Easy Pay because they have delayed claiming Social Security.',
          'Dual-eligible beneficiaries whose state Medicaid program pays their Part B premium (the state pays the full increase, not the individual).',
        ],
      },
    ],
    skipBoxTitle: 'When Hold Harmless Does Not Help You',
    skipBoxBody:
      'Do not count on Hold Harmless if your monthly Social Security check is above $800 in a 2.5%–2.8% COLA year—your gross raise ($20–$120+) already exceeds the $17.90 Part B jump, so you pay the full standard premium automatically. Also never assume Hold Harmless covers IRMAA; it never does.',
    faqs: [
      {
        q: 'Do I have to apply for the Hold Harmless Rule?',
        a: 'No. SSA and CMS apply the Hold Harmless cap automatically when calculating your January net benefit if you meet the eligibility criteria.',
      },
      {
        q: 'Does Hold Harmless protect me if I switch to a more expensive Medicare Advantage plan?',
        a: 'No. Hold Harmless applies strictly to the standard Medicare Part B premium increase, never to private Medicare Advantage, Medigap, or Part D plan hikes.',
      },
    ],
  },
  {
    slug: 'irmaa-brackets-social-security-net-check',
    title: 'Medicare IRMAA Brackets: How $1 Extra Costs $974/Year',
    shortTitle: 'Medicare IRMAA Cliff Guide',
    description:
      'IRMAA uses a strict $1 cliff based on your two-year-old MAGI. Learn the exact 2026 brackets and how to appeal with Form SSA-44 after a life-changing event.',
    category: 'IRMAA & Taxes',
    readTime: '6 min read',
    updated: '2026-01-15',
    calcPresetQuery: '?benefit=3600&cola=2.8&partb=2026_standard&irmaa=1',
    leadSummary:
      'Unlike federal income tax brackets that only tax dollars above a threshold, Medicare’s Income-Related Monthly Adjustment Amount (IRMAA) is a hard cliff. Going $1 over $109,000 (Single) or $218,000 (Married Joint) triggers an immediate $81.20/month ($974.40/year per person) Part B surcharge—wiping out an entire year of COLA.',
    sections: [
      {
        heading: 'The Two-Year IRS Lookback Trap',
        paragraphs: [
          'SSA determines your 2026 IRMAA surcharge using your 2024 federal tax return Modified Adjusted Gross Income (MAGI = Adjusted Gross Income + tax-exempt municipal bond interest). That two-year lag frequently catches newly retired workers whose final working-year salary was much higher than their current retirement income.',
          'For married couples filing jointly where both spouses are on Medicare, crossing Tier 1 ($218,001) hits both spouses simultaneously: $81.20 × 2 × 12 = $1,948.80/year in extra Part B premiums, plus separate Part D IRMAA surcharges.',
        ],
        bullets: [
          'Tier 0 (Standard): Single ≤ $109,000 | Joint ≤ $218,000 → +$0.00/mo surcharge.',
          'Tier 1: Single $109,001–$137,000 | Joint $218,001–$274,000 → +$81.20/mo ($974.40/yr).',
          'Tier 2: Single $137,001–$171,000 | Joint $274,001–$342,000 → +$202.90/mo ($2,434.80/yr).',
          'Tier 3: Single $171,001–$205,000 | Joint $342,001–$410,000 → +$324.60/mo ($3,895.20/yr).',
        ],
      },
      {
        heading: 'How to Appeal IRMAA with Form SSA-44',
        paragraphs: [
          'If your income dropped because of a qualifying Life-Changing Event—specifically work stoppage (retirement), work reduction, marriage, divorce, death of a spouse, or loss of pension—you do not have to wait two years for IRS records to catch up.',
          'File Form SSA-44 with your local SSA office along with proof of retirement (e.g., an employer letter or signed statement) and an estimate of your current-year MAGI. SSA can remove the surcharge retroactively for the full calendar year.',
        ],
      },
    ],
    skipBoxTitle: 'When Form SSA-44 Will Be Denied',
    skipBoxBody:
      'Do not waste time filing Form SSA-44 if your MAGI spike came from a one-time Roth IRA conversion, selling a rental property, or capital gains from rebalancing a brokerage account. SSA explicitly excludes investment capital gains and Roth conversions from qualifying life-changing events—manage those before December 31 instead.',
    faqs: [
      {
        q: 'Do Roth IRA withdrawals count toward IRMAA MAGI?',
        a: 'No. Qualified Roth IRA distributions are excluded from MAGI, which is why controlled multi-year Roth conversions before age 63 (two years prior to Medicare at 65) are a core defense against IRMAA.',
      },
      {
        q: 'Does municipal bond interest avoid IRMAA?',
        a: 'No. Tax-exempt interest from municipal bonds is added back into AGI when SSA calculates MAGI for IRMAA.',
      },
    ],
  },
  {
    slug: 'social-security-tax-torpedo-provisional-income',
    title: 'Social Security Tax Torpedo: $25k & $32k Thresholds',
    shortTitle: 'Social Security Tax Torpedo',
    description:
      'Because the $25,000 and $32,000 IRS provisional income thresholds are frozen from 1983, annual COLA raises push more retirees into the 50% and 85% taxable zones.',
    category: 'Federal Taxes',
    readTime: '5 min read',
    updated: '2026-01-15',
    calcPresetQuery: '?benefit=2600&cola=2.8&filing=single&income=18000',
    leadSummary:
      'Congress never indexed the Social Security taxation thresholds for inflation when they were enacted in 1983 and 1993. Every time COLA increases your annual benefit, half of that raise adds directly to your IRS Provisional Income—quietly dragging more of your check into the 50% or 85% taxable brackets.',
    sections: [
      {
        heading: 'The Provisional Income Formula',
        paragraphs: [
          'The IRS determines how much of your Social Security benefit is taxable using Provisional Income (also called Combined Income): Adjusted Gross Income (excluding Social Security) + Tax-Exempt Interest + 50% of your Annual Social Security Benefit.',
          'For Single filers, Provisional Income below $25,000 means 0% of your Social Security is taxed. Between $25,000 and $34,000, up to 50% becomes taxable. Above $34,000, up to 85% is included in taxable income. For Married Filing Jointly, the thresholds are $32,000 and $44,000.',
        ],
        bullets: [
          'Single / Head of Household: < $25,000 (0% taxable) | $25,000–$34,000 (up to 50%) | > $34,000 (up to 85%).',
          'Married Filing Jointly: < $32,000 (0% taxable) | $32,000–$44,000 (up to 50%) | > $44,000 (up to 85%).',
          'Married Filing Separately (lived together any time during year): $0 threshold—up to 85% immediately taxable.',
        ],
      },
      {
        heading: 'Why Marginal Tax Rates Jump to 22.2% Inside the 12% Bracket',
        paragraphs: [
          'This jump is known as the "tax torpedo." When you sit in the 12% federal bracket and withdraw $1,000 from a traditional IRA, that $1,000 not only gets taxed at 12% ($120), it can also pull $850 of previously untaxed Social Security into taxable income ($102 extra tax)—creating a 22.2% effective marginal tax rate on that IRA dollar.',
          'Using Qualified Charitable Distributions (QCDs) after age 70½ or pulling supplemental cash from a Roth IRA keeps Provisional Income flat and defuses the torpedo.',
        ],
      },
    ],
    skipBoxTitle: 'When You Can Ignore the Tax Torpedo',
    skipBoxBody:
      'If your outside retirement income already places you well above $60,000 (Single) or $80,000 (Married Joint), you are already capped at the statutory 85% maximum—additional COLA dollars will not trigger a higher percentage of your benefit becoming taxable, though they are still taxed at your marginal federal rate.',
    faqs: [
      {
        q: 'Can federal income tax ever take 85% of my Social Security check?',
        a: 'No. "85% taxable" means up to 85% of your benefit is included in your taxable income and taxed at your ordinary marginal rate (such as 12% or 22%)—not an 85% tax rate.',
      },
      {
        q: 'Do states also tax Social Security COLA increases?',
        a: 'Most states (41 states plus D.C.) do not tax Social Security benefits at all. A small group of states still apply partial state taxes with high income exemptions—check your state revenue table.',
      },
    ],
  },
  {
    slug: '2027-cola-projection-cpi-w-tracker',
    title: '2027 Social Security COLA Projection & Inflation Scenarios',
    shortTitle: '2027 COLA Projection Scenarios',
    description:
      'Compare low (1.8%), baseline (2.6%), and elevated (3.5%) 2027 Social Security COLA projections alongside projected Medicare Part B premium growth.',
    category: '2027 Forecast',
    readTime: '5 min read',
    updated: '2026-01-15',
    calcPresetQuery: '?benefit=2200&cola=2.6&partb=2026_standard',
    leadSummary:
      'The official 2027 Social Security COLA will not be locked in until October 2026, once Q3 CPI-W data is finalized. Until then, retirees should stress-test three realistic scenarios—Cool Inflation (1.8%), Baseline Projection (2.6%), and Sticky Inflation (3.5%)—rather than anchoring to a single forecast.',
    sections: [
      {
        heading: 'Three 2027 COLA Stress-Test Scenarios',
        paragraphs: [
          'Independent actuarial models and early inflation consensus cluster near 2.4%–2.8% for 2027, making 2.6% a practical planning midpoint. However, energy prices and shelter inflation during July–September 2026 can easily swing the final reading by ±0.8 percentage points.',
          'Modeling all three bands on a $2,200/month benefit shows why cash-flow buffers matter: a 1.8% COLA yields +$39.60/month gross, 2.6% yields +$57.20/month gross, and 3.5% yields +$77.00/month gross—before 2027 Medicare Part B deductions.',
        ],
        bullets: [
          'Cool Inflation (1.8%): Smaller gross raise; Hold Harmless becomes relevant for checks under ~$900/month.',
          'Baseline Projection (2.6%): Roughly mirrors the 2025–2026 pace; most retirees keep 65%–80% after standard Part B.',
          'Sticky Inflation (3.5%): Higher gross deposit, but accelerates bracket creep past the frozen $25,000 / $32,000 IRS tax thresholds.',
        ],
      },
      {
        heading: 'How to Plan Your 2027 Budget Today',
        paragraphs: [
          'Build your 2027 fixed-expense plan using the conservative 1.8%–2.2% band and assume Medicare Part B rises 5%–6% annually (roughly $10–$12/month). Any extra net COLA above that floor becomes a genuine buffer for healthcare or home maintenance.',
        ],
      },
    ],
    skipBoxTitle: 'Data Honesty Note on 2027 Projections',
    skipBoxBody:
      'No website, economist, or advocacy group knows the official 2027 COLA before October 2026. Treat every 2027 percentage—including our 2.6% default preset—strictly as a user-adjustable planning estimate until SSA publishes the official Q3 CPI-W determination.',
    faqs: [
      {
        q: 'When will the official 2027 Social Security COLA be announced?',
        a: 'SSA announces the official 2027 COLA in mid-October 2026, immediately following the Bureau of Labor Statistics release of September 2026 CPI-W data.',
      },
      {
        q: 'Can I model my own custom 2027 COLA rate?',
        a: 'Yes. Open our calculator above and drag the Custom COLA slider anywhere from 1.0% to 5.0% in 0.1% steps to test any inflation scenario against Part B and taxes.',
      },
    ],
  },
];
