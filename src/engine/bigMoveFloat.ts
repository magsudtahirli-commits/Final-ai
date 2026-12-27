import {
  BigMoveFloatContext,
  BigMoveFloatVerdict,
  CandlestickPatterns,
  FloatTier,
  IndicatorRow,
  MarketStructureAnalysis,
  SignalType,
} from '../types/market';

export const LOW_VOLUME_RELVOL_THRESHOLD = 0.85;
export const VERY_LOW_VOLUME_RELVOL_THRESHOLD = 0.6;
export const ULTRA_LOW_FLOAT_SHARES = 10_000_000;
export const LOW_FLOAT_SHARES = 25_000_000;
export const MID_FLOAT_SHARES = 100_000_000;

export function classifyFloatTier(floatShares: number | null | undefined): FloatTier {
  if (typeof floatShares !== 'number' || !Number.isFinite(floatShares) || floatShares <= 0) {
    return 'UNKNOWN';
  }
  if (floatShares <= ULTRA_LOW_FLOAT_SHARES) return 'ULTRA_LOW';
  if (floatShares <= LOW_FLOAT_SHARES) return 'LOW';
  if (floatShares <= MID_FLOAT_SHARES) return 'MID';
  return 'HIGH';
}

export function isLowFloatShares(floatShares: number | null | undefined): boolean {
  const tier = classifyFloatTier(floatShares);
  return tier === 'ULTRA_LOW' || tier === 'LOW';
}

export function formatFloatShares(floatShares: number | null | undefined): string | null {
  if (typeof floatShares !== 'number' || !Number.isFinite(floatShares) || floatShares <= 0) {
    return null;
  }
  if (floatShares >= 1_000_000_000) return `${(floatShares / 1_000_000_000).toFixed(2)}B`;
  if (floatShares >= 1_000_000) return `${(floatShares / 1_000_000).toFixed(floatShares < 10_000_000 ? 2 : 1)}M`;
  if (floatShares >= 1_000) return `${(floatShares / 1_000).toFixed(0)}K`;
  return `${Math.round(floatShares)}`;
}

export interface BigMovePatternSummary {
  hasPattern: boolean;
  patternNames: string[];
  hasChartPattern: boolean;
  hasSqueezePattern: boolean;
  hasCandlePattern: boolean;
  hasStructurePattern: boolean;
}

export function extractBigMovePatterns(input: {
  signal?: SignalType;
  structure?: MarketStructureAnalysis | null;
  bbSqueeze?: boolean;
  ttmSqueeze?: boolean;
  candles?: CandlestickPatterns | null;
  brkUp?: boolean;
  brkDn?: boolean;
}): BigMovePatternSummary {
  const isBuy =
    input.signal === 'STRONG BUY' || input.signal === 'BUY / BULLISH BIAS';
  const isSell =
    input.signal === 'STRONG SELL' || input.signal === 'SELL / BEARISH BIAS';

  const patternNames: string[] = [];
  const pushUnique = (name: string) => {
    if (!patternNames.includes(name)) {
      patternNames.push(name);
    }
  };

  let hasChartPattern = false;
  const chartPatterns = input.structure?.chartPatterns ?? [];
  for (const cp of chartPatterns) {
    const dirAligned =
      cp.bias === 'NEUTRAL' ||
      (isBuy && cp.bias === 'BULLISH') ||
      (isSell && cp.bias === 'BEARISH') ||
      (!isBuy && !isSell);
    if (dirAligned) {
      hasChartPattern = true;
      pushUnique(cp.name);
    }
  }

  let hasSqueezePattern = false;
  if (input.bbSqueeze || input.ttmSqueeze) {
    hasSqueezePattern = true;
    pushUnique('Volatility Squeeze');
  }

  let hasStructurePattern = false;
  const sweep = input.structure?.liquiditySweep;
  if (sweep === 'BULLISH_SWEEP' && !isSell) {
    hasStructurePattern = true;
    pushUnique('Bullish Liquidity Sweep');
  } else if (sweep === 'BEARISH_SWEEP' && !isBuy) {
    hasStructurePattern = true;
    pushUnique('Bearish Liquidity Sweep');
  }
  if (input.structure?.bos === 'BULLISH' && !isSell) {
    hasStructurePattern = true;
    pushUnique('Bullish BOS');
  } else if (input.structure?.bos === 'BEARISH' && !isBuy) {
    hasStructurePattern = true;
    pushUnique('Bearish BOS');
  }
  if (input.structure?.choch === 'BULLISH' && !isSell) {
    hasStructurePattern = true;
    pushUnique('Bullish CHoCH');
  } else if (input.structure?.choch === 'BEARISH' && !isBuy) {
    hasStructurePattern = true;
    pushUnique('Bearish CHoCH');
  }
  if (input.structure?.inDemandZone && !isSell) {
    hasStructurePattern = true;
    pushUnique('Demand Zone Bounce');
  } else if (input.structure?.inSupplyZone && !isBuy) {
    hasStructurePattern = true;
    pushUnique('Supply Zone Reject');
  }
  if (input.brkUp && !isSell) {
    hasStructurePattern = true;
    pushUnique('Range Breakout');
  } else if (input.brkDn && !isBuy) {
    hasStructurePattern = true;
    pushUnique('Range Breakdown');
  }

  let hasCandlePattern = false;
  const c = input.candles;
  if (c) {
    if (!isSell) {
      if (c.bullishEngulfing) { hasCandlePattern = true; pushUnique('Bullish Engulfing'); }
      if (c.morningStar) { hasCandlePattern = true; pushUnique('Morning Star'); }
      if (c.threeWhiteSoldiers) { hasCandlePattern = true; pushUnique('Three White Soldiers'); }
      if (c.hammer) { hasCandlePattern = true; pushUnique('Hammer'); }
      if (c.piercingLine) { hasCandlePattern = true; pushUnique('Piercing Line'); }
      if (c.bullishHarami) { hasCandlePattern = true; pushUnique('Bullish Harami'); }
      if (c.bullishMarubozu) { hasCandlePattern = true; pushUnique('Bullish Marubozu'); }
    }
    if (!isBuy) {
      if (c.bearishEngulfing) { hasCandlePattern = true; pushUnique('Bearish Engulfing'); }
      if (c.eveningStar) { hasCandlePattern = true; pushUnique('Evening Star'); }
      if (c.threeBlackCrows) { hasCandlePattern = true; pushUnique('Three Black Crows'); }
      if (c.shootingStar) { hasCandlePattern = true; pushUnique('Shooting Star'); }
      if (c.darkCloudCover) { hasCandlePattern = true; pushUnique('Dark Cloud Cover'); }
      if (c.bearishHarami) { hasCandlePattern = true; pushUnique('Bearish Harami'); }
      if (c.bearishMarubozu) { hasCandlePattern = true; pushUnique('Bearish Marubozu'); }
    }
    if (c.insideBar) {
      hasCandlePattern = true;
      pushUnique('Inside Bar Coil');
    }
  }

  return {
    hasPattern: hasChartPattern || hasSqueezePattern || hasStructurePattern || hasCandlePattern,
    patternNames,
    hasChartPattern,
    hasSqueezePattern,
    hasCandlePattern,
    hasStructurePattern,
  };
}

export interface EvaluateBigMoveFloatInput {
  relVol: number;
  hasRealVolume?: boolean;
  signal?: SignalType;
  structure?: MarketStructureAnalysis | null;
  bbSqueeze?: boolean;
  ttmSqueeze?: boolean;
  latestRow?: IndicatorRow | null;
  floatShares?: number | null;
  shortPercentOfFloat?: number | null;
  floatSource?: BigMoveFloatContext['floatSource'];
}

export function evaluateBigMoveFloatContext(
  input: EvaluateBigMoveFloatInput
): BigMoveFloatContext {
  const safeRelVol =
    typeof input.relVol === 'number' && Number.isFinite(input.relVol)
      ? Math.max(0, Number(input.relVol.toFixed(2)))
      : 1;
  const hasRealVolume = input.hasRealVolume !== false;
  const isLowVolume = hasRealVolume && safeRelVol < LOW_VOLUME_RELVOL_THRESHOLD;
  const isVeryLowVolume = hasRealVolume && safeRelVol < VERY_LOW_VOLUME_RELVOL_THRESHOLD;

  const rawFloat =
    typeof input.floatShares === 'number' &&
    Number.isFinite(input.floatShares) &&
    input.floatShares > 0
      ? Math.round(input.floatShares)
      : null;
  const floatTier = classifyFloatTier(rawFloat);
  const isLowFloat = floatTier === 'ULTRA_LOW' || floatTier === 'LOW';
  const floatSource: BigMoveFloatContext['floatSource'] =
    rawFloat !== null ? input.floatSource || 'provided' : 'unavailable';
  const shortPercentOfFloat =
    typeof input.shortPercentOfFloat === 'number' && Number.isFinite(input.shortPercentOfFloat)
      ? Number(input.shortPercentOfFloat.toFixed(2))
      : null;

  const pat = extractBigMovePatterns({
    signal: input.signal,
    structure: input.structure,
    bbSqueeze: input.bbSqueeze,
    ttmSqueeze: input.ttmSqueeze ?? input.latestRow?.ttmSqueeze,
    candles: input.latestRow?.patterns ?? null,
    brkUp: input.latestRow?.brkUp,
    brkDn: input.latestRow?.brkDn,
  });

  const floatLabel = formatFloatShares(rawFloat);
  const patternPreview = pat.patternNames.slice(0, 2).join(', ');

  let verdict: BigMoveFloatVerdict = 'STANDARD';
  let shouldSkipBigMove = false;
  let lowFloatDryUpPlay = false;
  let lowFloatMomentumPlay = false;
  let summary = '';

  // Only hard-skip truly dead volume (<0.60x) with no chart, squeeze, structure, or candle pattern.
  // Normal midday/pullback volume (0.60x-0.85x) stays eligible when a stock has real upside capacity.
  if (isVeryLowVolume && !pat.hasPattern) {
    verdict = 'SKIP_LOW_VOL_NO_PATTERN';
    shouldSkipBigMove = true;
    summary = `Dead low volume (${safeRelVol.toFixed(2)}x avg) with no chart, squeeze, structure, or candle pattern — skip for big moves.`;
  } else if (isLowVolume && isLowFloat && pat.hasPattern) {
    verdict = 'LOW_FLOAT_LOW_VOL_PATTERN';
    lowFloatDryUpPlay = true;
    const tierText = floatTier === 'ULTRA_LOW' ? 'Ultra-low float' : 'Low float';
    summary = `${tierText} (${floatLabel} shares) with low-volume dry-up (${safeRelVol.toFixed(2)}x avg) inside ${patternPreview} — thin supply can amplify a breakout move.`;
  } else if (isLowVolume && pat.hasPattern) {
    verdict = 'LOW_VOL_PATTERN_WATCH';
    summary =
      rawFloat !== null
        ? `Low volume (${safeRelVol.toFixed(2)}x avg) inside ${patternPreview} (float ${floatLabel}) — watch for volume expansion to confirm the big move.`
        : `Low volume (${safeRelVol.toFixed(2)}x avg) inside ${patternPreview} (float unavailable) — keep on watch for volume expansion or confirm low float.`;
  } else if (isLowVolume && !pat.hasPattern) {
    verdict = 'STANDARD';
    summary = `Moderate low volume (${safeRelVol.toFixed(2)}x avg) without a named pattern — not auto-skipped, prefer setups with pattern or volume confirmation.`;
  } else if (!isLowVolume && isLowFloat) {
    verdict = 'LOW_FLOAT_ACTIVE_VOL';
    lowFloatMomentumPlay = true;
    const tierText = floatTier === 'ULTRA_LOW' ? 'Ultra-low float' : 'Low float';
    summary = pat.hasPattern
      ? `${tierText} (${floatLabel} shares) with active volume (${safeRelVol.toFixed(2)}x avg) and ${patternPreview} — elevated supply-squeeze move potential.`
      : `${tierText} (${floatLabel} shares) with active volume (${safeRelVol.toFixed(2)}x avg) — thin float can accelerate directional moves.`;
  } else {
    verdict = 'STANDARD';
    summary =
      floatLabel !== null
        ? `Standard volume/float profile (${safeRelVol.toFixed(2)}x avg vol, ${floatLabel} float).`
        : `Standard volume profile (${safeRelVol.toFixed(2)}x avg vol).`;
  }

  return {
    relVol: safeRelVol,
    hasRealVolume,
    isLowVolume,
    isVeryLowVolume,
    floatShares: rawFloat,
    isLowFloat,
    floatTier,
    floatSource,
    shortPercentOfFloat,
    hasPattern: pat.hasPattern,
    patternNames: pat.patternNames,
    hasChartPattern: pat.hasChartPattern,
    hasSqueezePattern: pat.hasSqueezePattern,
    hasCandlePattern: pat.hasCandlePattern,
    hasStructurePattern: pat.hasStructurePattern,
    shouldSkipBigMove,
    lowFloatDryUpPlay,
    lowFloatMomentumPlay,
    verdict,
    summary,
  };
}
