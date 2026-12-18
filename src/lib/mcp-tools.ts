import type { McpToolDef } from '@mf/core/mcp';
import { SITE } from '../config/site';
import {
  BENEFIT_TIERS,
  COLA_CONSTANTS,
  computeColaBreakdown,
  lookupIrmaaByMagi,
} from '../data/cola';

export const SITE_MCP_QUERIES: string[] = [
  'Calculate 2026 or 2027 Social Security COLA net take-home after Medicare Part B and IRMAA',
  'Look up a monthly Social Security benefit tier ($1,000–$4,800) with Part B and tax cliff math',
  'Check Medicare Part B IRMAA surcharge bracket by MAGI and tax filing status',
];

export const SITE_MCP_TOOLS: McpToolDef[] = [
  {
    name: 'calculate_cola_net',
    description:
      'Calculate exact Social Security COLA gross raise, Medicare Part B deduction, IRMAA surcharge, Hold Harmless Rule protection, net monthly/annual gain, and IRS provisional income taxability tier.',
    inputSchema: {
      type: 'object',
      properties: {
        monthly_benefit: {
          type: 'number',
          description: 'Current monthly gross Social Security benefit in USD (800 to 5108). Default 2000.',
        },
        cola_pct: {
          type: 'number',
          description: 'COLA percentage (e.g., 2.8 for 2026 Official, 2.5 for 2025, 2.6 for 2027 projection). Default 2.8.',
        },
        part_b_mode: {
          type: 'string',
          enum: ['2026_standard', '2025_standard', 'none'],
          description: 'Medicare Part B premium baseline: 2026_standard ($202.90), 2025_standard ($185.00), or none ($0).',
        },
        irmaa_tier: {
          type: 'number',
          description: 'Optional IRMAA tier from 0 (standard) to 5 (top bracket). Default 0.',
        },
        filing_status: {
          type: 'string',
          enum: ['single', 'married_joint'],
          description: 'Federal tax filing status for IRS provisional income thresholds. Default single.',
        },
        other_income: {
          type: 'number',
          description: 'Other annual taxable income + tax-exempt interest in USD. Default 18000.',
        },
      },
      required: ['monthly_benefit'],
    },
    handler: async (args: Record<string, unknown>) => {
      const partBMode =
        args.part_b_mode === '2025_standard' || args.part_b_mode === 'none'
          ? args.part_b_mode
          : '2026_standard';
      const filingStatus = args.filing_status === 'married_joint' ? 'married_joint' : 'single';
      const result = computeColaBreakdown({
        monthlyBenefit: Number(args.monthly_benefit) || COLA_CONSTANTS.defaultBenefit,
        colaPct: args.cola_pct !== undefined ? Number(args.cola_pct) : COLA_CONSTANTS.cola2026Official,
        partBMode,
        irmaaTier: Number(args.irmaa_tier) || 0,
        filingStatus,
        otherIncome: args.other_income !== undefined ? Number(args.other_income) : 18000,
      });
      return {
        ...result,
        calculatorUrl: `${SITE.url}/?benefit=${result.monthlyBenefit}&cola=${result.colaPct}&partb=${partBMode}&filing=${filingStatus}#calculator`,
      };
    },
  },
  {
    name: 'lookup_benefit_tier',
    description:
      'Find the nearest canonical Social Security monthly benefit tier ($1,000–$4,800 in $200 steps) and return its exact 2026/2027 COLA breakdown, Part B impact, skip advice, and reference URL.',
    inputSchema: {
      type: 'object',
      properties: {
        monthly_benefit: {
          type: 'number',
          description: 'Target monthly Social Security benefit in USD (e.g., 2000).',
        },
      },
      required: ['monthly_benefit'],
    },
    handler: async (args: Record<string, unknown>) => {
      const target = Math.max(800, Math.min(5108, Number(args.monthly_benefit) || 2000));
      let nearest = BENEFIT_TIERS[0];
      let bestDiff = Math.abs(nearest.amount - target);
      for (const tier of BENEFIT_TIERS) {
        const diff = Math.abs(tier.amount - target);
        if (diff < bestDiff) {
          bestDiff = diff;
          nearest = tier;
        }
      }
      const calc2026 = computeColaBreakdown({
        monthlyBenefit: nearest.amount,
        colaPct: COLA_CONSTANTS.cola2026Official,
        partBMode: '2026_standard',
        irmaaTier: 0,
        filingStatus: 'single',
        otherIncome: 15000,
      });
      return {
        tierAmount: nearest.amount,
        label: nearest.label,
        profileTag: nearest.profileTag,
        url: `${SITE.url}/benefits/${nearest.slug}/`,
        summary: nearest.uniqueIntro,
        skipAdvice: nearest.skipAdvice,
        calc2026,
      };
    },
  },
  {
    name: 'check_irmaa_bracket',
    description:
      'Check which Medicare Part B IRMAA surcharge tier applies to a given Modified Adjusted Gross Income (MAGI) and tax filing status, including annual extra cost and distance to the next $1 cliff.',
    inputSchema: {
      type: 'object',
      properties: {
        magi: {
          type: 'number',
          description: 'Modified Adjusted Gross Income (two-year IRS lookback) in USD.',
        },
        filing_status: {
          type: 'string',
          enum: ['single', 'married_joint'],
          description: 'Federal tax filing status: single or married_joint.',
        },
      },
      required: ['magi'],
    },
    handler: async (args: Record<string, unknown>) => {
      const filingStatus = args.filing_status === 'married_joint' ? 'married_joint' : 'single';
      const info = lookupIrmaaByMagi(Number(args.magi) || 0, filingStatus);
      return {
        ...info,
        guideUrl: `${SITE.url}/guides/irmaa-brackets-social-security-net-check/`,
      };
    },
  },
];
