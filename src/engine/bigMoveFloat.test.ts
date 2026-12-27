import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyFloatTier,
  evaluateBigMoveFloatContext,
  formatFloatShares,
} from './bigMoveFloat';
import { passesTargetProfitMoveGate } from './precisionFilter';
import { evaluateFalseSignalFilter } from './falseSignalFilter';
import { computeScreenerRankScore } from './screenerEngine';
import { predictHorizonCalibratedMove } from './calibrationEngine';
import { EvaluationResult, OHLCV } from '../types/market';

function makeSeries(length = 90): OHLCV[] {
  const out: OHLCV[] = [];
  let px = 20;
  for (let i = 0; i < length; i++) {
    const wave = Math.sin(i / 4) * 0.018 + 0.0006;
    const open = px;
    const close = Math.max(2, open * (1 + wave));
    const high = Math.max(open, close) * 1.022;
    const low = Math.min(open, close) * 0.982;
    out.push({
      time: 1700000000000 + i * 86_400_000,
      open,
      high,
      low,
      close,
      volume: i === length - 1 ? 520_000 : 1_000_000,
    });
    px = close;
  }
  return out;
}

function baseEval(overrides: Partial<EvaluationResult> = {}): EvaluationResult {
  const candles = makeSeries(60);
  const price = candles[candles.length - 1].close;
  return {
    symbol: 'LFLT',
    market: 'stocks',
    timeframe: '1d',
    tradeStyle: 'swing',
    dataSource: 'live',
    price,
    signal: 'STRONG BUY',
    score: 4,
    rawScore: 4,
    confidence: 78,
    grade: 'A',
    regime: 'DEVELOPING TREND',
    setupType: 'BREAKOUT',
    adx: 24,
    htfBias: 'BULLISH',
    htfAligned: true,
    relVol: 0.55,
    bbSqueeze: false,
    divergence: 'none',
    rsi: 58,
    atr: price * 0.055,
    volatilityRating: 8,
    entryZone: { low: price * 0.98, high: price * 1.01 },
    takeProfit: price * 1.15,
    takeProfit2: price * 1.25,
    tpPct: 15,
    tp2Pct: 25,
    stopLoss: price * 0.94,
    slPct: 6,
    riskReward: 2.5,
    estHigh: price * 1.06,
    entryConfluence: true,
    inFib: true,
    inVa: true,
    fib: null,
    vp: null,
    reasons: [],
    warnings: [],
    dataIntegrity: {
      isValid: true,
      totalBars: 60,
      droppedBars: 0,
      repairedBars: 0,
      gapCount: 0,
      hasRealVolume: true,
      isFormingBar: false,
      qualityScore: 95,
      issues: [],
    },
    probabilities: {
      buyProbability: 68,
      sellProbability: 12,
      noTradeProbability: 20,
      predictedDirection: 'BUY',
      expectedMovePct: 9.5,
      projectedPricePct: 12.0,
      potentialMaxMovePct: 16.0,
      p50HorizonMfePct: 6.0,
      p80HorizonMfePct: 12.0,
      expansionIntensity: 0.45,
      signalStrength: 76,
      buyScore: 76,
      sellScore: 10,
      noTradeScore: 14,
      supportingEvidence: [],
      conflictingEvidence: [],
    },
    deskSummary: {
      verdict: 'test',
      executionPlan: 'test',
      riskWarning: 'test',
      source: 'quant-engine',
    },
    backtest: {
      winRate: 58,
      tradesCount: 12,
      profitFactor: 1.5,
      expectancyPct: 2.1,
      maxDrawdown: -8,
      buyHoldReturn: 5,
      strategyReturn: 18,
      scoreThreshold: 2,
      avgRR: 1.8,
      avgWinPct: 5,
      avgLossPct: -3,
      sharpeRatio: 1.4,
    },
    candles,
    indicators: [],
    ...overrides,
  };
}

test('classifyFloatTier and formatFloatShares handle low and ultra-low float shares', () => {
  assert.equal(classifyFloatTier(null), 'UNKNOWN');
  assert.equal(classifyFloatTier(6_500_000), 'ULTRA_LOW');
  assert.equal(classifyFloatTier(18_000_000), 'LOW');
  assert.equal(classifyFloatTier(60_000_000), 'MID');
  assert.equal(classifyFloatTier(500_000_000), 'HIGH');
  assert.equal(formatFloatShares(8_240_000), '8.24M');
  assert.equal(formatFloatShares(18_400_000), '18.4M');
});

test('low volume + NO pattern skips big moves, while low volume + low float + pattern is considered', () => {
  const noPatternCtx = evaluateBigMoveFloatContext({
    relVol: 0.52,
    hasRealVolume: true,
    signal: 'STRONG BUY',
    floatShares: 12_000_000,
    bbSqueeze: false,
    structure: {
      swingTrend: 'BULLISH_HH_HL',
      bos: 'NONE',
      choch: 'NONE',
      liquiditySweep: 'NONE',
      falseBreakout: 'NONE',
      nearestSupport: null,
      nearestResistance: null,
      distToSupportAtr: null,
      distToResistanceAtr: null,
      demandZones: [],
      supplyZones: [],
      chartPatterns: [],
      inDemandZone: false,
      inSupplyZone: false,
      lastSwingHigh: null,
      lastSwingLow: null,
    },
  });
  assert.equal(noPatternCtx.shouldSkipBigMove, true);
  assert.equal(noPatternCtx.verdict, 'SKIP_LOW_VOL_NO_PATTERN');

  const baseProb = baseEval().probabilities!;
  const evNoPattern = baseEval({
    relVol: 0.52,
    floatContext: noPatternCtx,
    probabilities: { ...baseProb, p80HorizonMfePct: 8.0 },
  });
  assert.equal(
    passesTargetProfitMoveGate(evNoPattern, 10),
    false,
    'Dead low volume (<0.60x) with no pattern and unproven P80 must be skipped for big moves'
  );

  const evNoPatternProvenP80 = baseEval({
    relVol: 0.52,
    floatContext: noPatternCtx,
    probabilities: { ...baseProb, p80HorizonMfePct: 12.0 },
  });
  assert.equal(
    passesTargetProfitMoveGate(evNoPatternProvenP80, 10),
    true,
    'Dead low volume with proven historical P80 >= targetProfitPct should stay eligible'
  );

  const moderateLowVolCtx = evaluateBigMoveFloatContext({
    relVol: 0.72,
    hasRealVolume: true,
    signal: 'STRONG BUY',
    floatShares: 80_000_000,
    bbSqueeze: false,
    structure: {
      swingTrend: 'BULLISH_HH_HL',
      bos: 'NONE',
      choch: 'NONE',
      liquiditySweep: 'NONE',
      falseBreakout: 'NONE',
      nearestSupport: null,
      nearestResistance: null,
      distToSupportAtr: null,
      distToResistanceAtr: null,
      demandZones: [],
      supplyZones: [],
      chartPatterns: [],
      inDemandZone: false,
      inSupplyZone: false,
      lastSwingHigh: null,
      lastSwingLow: null,
    },
  });
  assert.equal(moderateLowVolCtx.shouldSkipBigMove, false);
  assert.equal(moderateLowVolCtx.verdict, 'STANDARD');

  const bosPatternCtx = evaluateBigMoveFloatContext({
    relVol: 0.52,
    hasRealVolume: true,
    signal: 'STRONG BUY',
    floatShares: 12_000_000,
    bbSqueeze: false,
    structure: {
      swingTrend: 'BULLISH_HH_HL',
      bos: 'BULLISH',
      choch: 'NONE',
      liquiditySweep: 'NONE',
      falseBreakout: 'NONE',
      nearestSupport: null,
      nearestResistance: null,
      distToSupportAtr: null,
      distToResistanceAtr: null,
      demandZones: [],
      supplyZones: [],
      chartPatterns: [],
      inDemandZone: false,
      inSupplyZone: false,
      lastSwingHigh: null,
      lastSwingLow: null,
    },
  });
  assert.equal(bosPatternCtx.hasPattern, true);
  assert.equal(bosPatternCtx.shouldSkipBigMove, false);
  assert.equal(bosPatternCtx.lowFloatDryUpPlay, true);

  const lowFloatPatternCtx = evaluateBigMoveFloatContext({
    relVol: 0.52,
    hasRealVolume: true,
    signal: 'STRONG BUY',
    floatShares: 12_000_000,
    bbSqueeze: true,
    structure: {
      swingTrend: 'BULLISH_HH_HL',
      bos: 'NONE',
      choch: 'NONE',
      liquiditySweep: 'NONE',
      falseBreakout: 'NONE',
      nearestSupport: null,
      nearestResistance: null,
      distToSupportAtr: null,
      distToResistanceAtr: null,
      demandZones: [],
      supplyZones: [],
      chartPatterns: [
        {
          name: 'Ascending Triangle',
          bias: 'BULLISH',
          status: 'UNCONFIRMED_LOW_VOL',
          confidence: 62,
          volumeConfirmed: false,
        },
      ],
      inDemandZone: true,
      inSupplyZone: false,
      lastSwingHigh: null,
      lastSwingLow: null,
    },
  });
  assert.equal(lowFloatPatternCtx.shouldSkipBigMove, false);
  assert.equal(lowFloatPatternCtx.lowFloatDryUpPlay, true);
  assert.equal(lowFloatPatternCtx.verdict, 'LOW_FLOAT_LOW_VOL_PATTERN');

  const evLowFloatPattern = baseEval({ relVol: 0.52, floatContext: lowFloatPatternCtx });
  assert.equal(
    passesTargetProfitMoveGate(evLowFloatPattern, 10),
    true,
    'Low float + low volume + valid pattern must pass big-move gate'
  );

  const skipRank = computeScreenerRankScore(evNoPattern, '1', 10);
  const dryUpRank = computeScreenerRankScore(evLowFloatPattern, '1', 10);
  assert.ok(
    dryUpRank > skipRank + 40,
    `Expected low-float dry-up pattern rank (${dryUpRank}) to decisively beat low-vol no-pattern (${skipRank})`
  );
});

test('calibrationEngine rewards low-float pattern dry-up instead of crushing it as lowVolDead', () => {
  const candles = makeSeries(90);
  const last = candles[candles.length - 1];
  const baseInput = {
    candles,
    endIdx: candles.length - 1,
    price: last.close,
    atr: last.close * 0.045,
    timeframe: '1d' as const,
    market: 'stocks' as const,
    holdDays: 14,
    efficiencyRatio: 0.45,
    relVol: 0.5,
    direction: 'BUY' as const,
    convictionProbPct: 72,
    tp1Pct: 14,
    tp2Pct: 24,
    slPct: 6,
    htfAligned: true,
  };

  const standardDry = predictHorizonCalibratedMove({
    ...baseInput,
    isLowFloat: false,
    hasPattern: false,
  });
  const lowFloatDryPattern = predictHorizonCalibratedMove({
    ...baseInput,
    floatShares: 8_500_000,
    isLowFloat: true,
    hasPattern: true,
  });

  assert.ok(
    (lowFloatDryPattern.expansionIntensity ?? 0) > (standardDry.expansionIntensity ?? 0),
    'Low-float pattern dry-up should have higher expansionIntensity than standard dead low volume'
  );
  assert.ok(
    lowFloatDryPattern.expectedMovePct > standardDry.expectedMovePct,
    'Low-float pattern dry-up should have higher expectedMovePct than standard dead low volume'
  );
});

test('falseSignalFilter flags low-vol no-pattern and softens low-float dry-up caution', () => {
  const baseCtx = {
    signal: 'STRONG BUY' as const,
    row: {
      time: 1700000000000,
      open: 20,
      high: 21,
      low: 19.9,
      close: 20.8,
      volume: 400_000,
      atr: 0.9,
      adx: 24,
      rsi: 58,
      relVol: 0.5,
      brkUp: true,
      patterns: {
        bullishEngulfing: false,
        bearishEngulfing: false,
        hammer: false,
        shootingStar: false,
        doji: false,
      },
    } as any,
    prevRow: { close: 20, open: 19.8, high: 20.2, low: 19.7, volume: 800_000 } as any,
    regime: {
      coarseRegime: 'DEVELOPING TREND' as const,
      detailedRegime: 'CONSOLIDATION / SQUEEZE' as const,
      efficiencyRatio: 0.4,
      volatilityRatio: 1.0,
      ttmSqueeze: true,
      volatilityRating: 6,
      volatilityLabel: 'Medium',
      adx: 24,
      diPlus: 25,
      diMinus: 15,
      atrPct: 4.5,
      trendStrength: 60,
      weights: { trend: 0.25, momentum: 0.25, structure: 0.25, volume: 0.25, meanReversion: 0 },
    } as any,
    structure: {
      swingTrend: 'BULLISH_HH_HL' as const,
      bos: 'NONE' as const,
      choch: 'NONE' as const,
      liquiditySweep: 'NONE' as const,
      falseBreakout: 'NONE' as const,
      nearestSupport: 19.2,
      nearestResistance: 22.0,
      distToSupportAtr: 1.7,
      distToResistanceAtr: 1.3,
      demandZones: [],
      supplyZones: [],
      chartPatterns: [],
      inDemandZone: true,
      inSupplyZone: false,
      lastSwingHigh: 21,
      lastSwingLow: 19,
    },
    mtf: {
      macroBias: 'BULLISH' as const,
      agreementScore: 80,
      conflictDetected: false,
      validatedReversalAllowed: false,
      summary: 'Aligned',
      timeframes: [],
    } as any,
    dataIntegrity: {
      isValid: true,
      totalBars: 80,
      droppedBars: 0,
      repairedBars: 0,
      gapCount: 0,
      hasRealVolume: true,
      isFormingBar: false,
      qualityScore: 95,
      issues: [],
    },
    market: 'stocks' as const,
    tradeStyle: 'swing' as const,
    riskReward: 2.4,
    tpPct: 12,
    expectedMovePct: 5,
    trendFeature: 0.4,
    momentumFeature: 0.4,
    volumeFeature: 0.1,
  };

  const noPatReport = evaluateFalseSignalFilter({
    ...baseCtx,
    isLowFloat: false,
    hasPattern: false,
  });
  assert.ok(
    noPatReport.cautionFlags.some((c) => c.toLowerCase().includes('no chart or squeeze pattern')),
    `Expected no-pattern skip caution, got: ${noPatReport.cautionFlags.join('; ')}`
  );

  const lowFloatPatReport = evaluateFalseSignalFilter({
    ...baseCtx,
    isLowFloat: true,
    hasPattern: true,
    floatShares: 9_000_000,
  });
  assert.ok(
    lowFloatPatReport.entryQualityScore > noPatReport.entryQualityScore,
    `Expected low-float pattern score (${lowFloatPatReport.entryQualityScore}) > no-pattern score (${noPatReport.entryQualityScore})`
  );
});
