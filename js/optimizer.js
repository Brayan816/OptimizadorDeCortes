/**
 * 2D Guillotine Cut Optimization Engine
 * Supports N boards, N pieces, kerf (grosor de corte), rotation,
 * minimum usable offcut (recorte mín.), and per-piece cut type ('recto' | 'exacto').
 */

const SORT_STRATEGIES = [
  {
    name: 'Área descendente',
    compare: (a, b) => (b.width * b.height) - (a.width * a.height) || Math.max(b.width, b.height) - Math.max(a.width, a.height),
  },
  {
    name: 'Lado mayor descendente',
    compare: (a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height) || (b.width * b.height) - (a.width * a.height),
  },
  {
    name: 'Ancho descendente',
    compare: (a, b) => b.width - a.width || b.height - a.height,
  },
  {
    name: 'Alto descendente',
    compare: (a, b) => b.height - a.height || b.width - a.width,
  },
  {
    name: 'Corte Exacto primero + Área',
    compare: (a, b) => {
      if (a.cutType !== b.cutType) return a.cutType === 'exacto' ? -1 : 1;
      return (b.width * b.height) - (a.width * a.height);
    },
  },
];

const FIT_HEURISTICS = ['BAF', 'BSSF', 'BLSF'];
const SPLIT_RULES = ['SHORTER_LEFTOVER', 'HORIZONTAL', 'VERTICAL'];

/**
 * Expand board and piece definitions with quantities into individual items.
 */
function expandItems(boards, pieces) {
  const availableBoards = [];
  for (const b of boards) {
    const qty = Math.max(0, Math.floor(Number(b.qty) || 0));
    const width = Number(b.width) || 0;
    const height = Number(b.height) || 0;
    if (width <= 0 || height <= 0 || qty <= 0) continue;
    for (let i = 0; i < qty; i++) {
      availableBoards.push({
        sourceId: b.id,
        width,
        height,
        area: width * height,
      });
    }
  }

  const expandedPieces = [];
  for (const p of pieces) {
    const qty = Math.max(0, Math.floor(Number(p.qty) || 0));
    const width = Number(p.width) || 0;
    const height = Number(p.height) || 0;
    if (width <= 0 || height <= 0 || qty <= 0) continue;
    for (let i = 0; i < qty; i++) {
      expandedPieces.push({
        sourceId: p.id,
        name: p.name || 'Pieza',
        width,
        height,
        allowRotate: Boolean(p.allowRotate),
        cutType: p.cutType === 'exacto' ? 'exacto' : 'recto',
        color: p.color || '#38bdf8',
      });
    }
  }

  return { availableBoards, expandedPieces };
}

/**
 * Score how well a piece orientation (pw, ph) fits into a free rect.
 */
function scoreFit(rect, pw, ph, heuristic) {
  const leftoverX = rect.w - pw;
  const leftoverY = rect.h - ph;
  if (heuristic === 'BSSF') {
    return [Math.min(leftoverX, leftoverY), Math.max(leftoverX, leftoverY)];
  }
  if (heuristic === 'BLSF') {
    return [Math.max(leftoverX, leftoverY), Math.min(leftoverX, leftoverY)];
  }
  // BAF: Best Area Fit
  return [rect.w * rect.h - pw * ph, Math.min(leftoverX, leftoverY)];
}

function isBetterScore(a, b) {
  if (!b) return true;
  if (a[0] !== b[0]) return a[0] < b[0];
  return a[1] < b[1];
}

/**
 * Split a free rectangle around a placed piece (pw x ph) at (rect.x, rect.y)
 * accounting for blade kerf, and record the resulting guillotine cut lines.
 */
function splitFreeRect(rect, pw, ph, kerf, splitRule) {
  const remW = rect.w - pw - kerf;
  const remH = rect.h - ph - kerf;

  let useHorizontal = false;
  if (splitRule === 'HORIZONTAL') {
    useHorizontal = true;
  } else if (splitRule === 'VERTICAL') {
    useHorizontal = false;
  } else {
    // SHORTER_LEFTOVER: keep the larger contiguous strip
    useHorizontal = (rect.w - pw) <= (rect.h - ph);
  }

  const newRects = [];
  const cuts = [];

  if (useHorizontal) {
    // Horizontal cut across full rect width at y + ph
    if (remH > 0) {
      cuts.push({
        x1: rect.x,
        y1: rect.y + ph + kerf / 2,
        x2: rect.x + rect.w,
        y2: rect.y + ph + kerf / 2,
        orientation: 'H',
      });
      newRects.push({
        x: rect.x,
        y: rect.y + ph + kerf,
        w: rect.w,
        h: remH,
      });
    }
    if (remW > 0) {
      cuts.push({
        x1: rect.x + pw + kerf / 2,
        y1: rect.y,
        x2: rect.x + pw + kerf / 2,
        y2: rect.y + ph,
        orientation: 'V',
      });
      newRects.push({
        x: rect.x + pw + kerf,
        y: rect.y,
        w: remW,
        h: ph,
      });
    }
  } else {
    // Vertical cut across full rect height at x + pw
    if (remW > 0) {
      cuts.push({
        x1: rect.x + pw + kerf / 2,
        y1: rect.y,
        x2: rect.x + pw + kerf / 2,
        y2: rect.y + rect.h,
        orientation: 'V',
      });
      newRects.push({
        x: rect.x + pw + kerf,
        y: rect.y,
        w: remW,
        h: rect.h,
      });
    }
    if (remH > 0) {
      cuts.push({
        x1: rect.x,
        y1: rect.y + ph + kerf / 2,
        x2: rect.x + pw,
        y2: rect.y + ph + kerf / 2,
        orientation: 'H',
      });
      newRects.push({
        x: rect.x,
        y: rect.y + ph + kerf,
        w: pw,
        h: remH,
      });
    }
  }

  return { newRects, cuts };
}

/**
 * Find the best placement for a piece among a board's free rectangles.
 */
function findBestPlacement(freeRects, piece, heuristic) {
  let best = null;

  for (let i = 0; i < freeRects.length; i++) {
    const rect = freeRects[i];

    // Try normal orientation
    if (piece.width <= rect.w && piece.height <= rect.h) {
      const score = scoreFit(rect, piece.width, piece.height, heuristic);
      if (!best || isBetterScore(score, best.score)) {
        best = { rectIndex: i, w: piece.width, h: piece.height, rotated: false, score };
      }
    }

    // Try rotated orientation if allowed and non-square
    if (piece.allowRotate && piece.width !== piece.height && piece.height <= rect.w && piece.width <= rect.h) {
      const score = scoreFit(rect, piece.height, piece.width, heuristic);
      if (!best || isBetterScore(score, best.score)) {
        best = { rectIndex: i, w: piece.height, h: piece.width, rotated: true, score };
      }
    }
  }

  return best;
}

/**
 * Run a single packing pass with a given sort, fit heuristic, and split rule.
 */
function runPackingPass(availableBoards, sortedPieces, kerf, minOffcut, heuristic, splitRule) {
  const boardPool = availableBoards.map((b) => ({ ...b, used: false }));
  const packedBoards = [];
  let remaining = [...sortedPieces];

  while (remaining.length > 0) {
    // Pick the next unused board that can fit at least the first remaining piece (or any remaining piece)
    const nextBoardIdx = boardPool.findIndex((b) => {
      if (b.used) return false;
      return remaining.some((p) =>
        (p.width <= b.width && p.height <= b.height) ||
        (p.allowRotate && p.height <= b.width && p.width <= b.height)
      );
    });

    if (nextBoardIdx === -1) break;

    const boardSpec = boardPool[nextBoardIdx];
    boardSpec.used = true;

    const freeRects = [{ x: 0, y: 0, w: boardSpec.width, h: boardSpec.height }];
    const placements = [];
    const cutLines = [];
    const nextRemaining = [];

    for (const piece of remaining) {
      const match = findBestPlacement(freeRects, piece, heuristic);
      if (!match) {
        nextRemaining.push(piece);
        continue;
      }

      const targetRect = freeRects.splice(match.rectIndex, 1)[0];
      placements.push({
        sourceId: piece.sourceId,
        name: piece.name,
        origW: piece.width,
        origH: piece.height,
        x: targetRect.x,
        y: targetRect.y,
        w: match.w,
        h: match.h,
        rotated: match.rotated,
        cutType: piece.cutType,
        color: piece.color,
      });

      const { newRects, cuts } = splitFreeRect(targetRect, match.w, match.h, kerf, splitRule);
      freeRects.push(...newRects);
      cutLines.push(...cuts);
    }

    if (placements.length === 0) {
      boardSpec.used = false;
      break;
    }

    const usedArea = placements.reduce((sum, p) => sum + p.w * p.h, 0);
    const totalArea = boardSpec.width * boardSpec.height;
    const remnants = freeRects.filter((r) => minOffcut > 0 && r.w >= minOffcut && r.h >= minOffcut);

    packedBoards.push({
      boardNumber: packedBoards.length + 1,
      width: boardSpec.width,
      height: boardSpec.height,
      totalArea,
      usedArea,
      wasteArea: totalArea - usedArea,
      utilization: totalArea > 0 ? (usedArea / totalArea) * 100 : 0,
      placements,
      cutLines,
      remnants,
    });

    remaining = nextRemaining;
  }

  const totalBoardArea = packedBoards.reduce((s, b) => s + b.totalArea, 0);
  const totalUsedArea = packedBoards.reduce((s, b) => s + b.usedArea, 0);
  const totalWasteArea = totalBoardArea - totalUsedArea;
  const placedCount = packedBoards.reduce((s, b) => s + b.placements.length, 0);
  const overallUtilization = totalBoardArea > 0 ? (totalUsedArea / totalBoardArea) * 100 : 0;

  return {
    boards: packedBoards,
    unplacedPieces: remaining,
    placedCount,
    totalPiecesCount: sortedPieces.length,
    boardsUsed: packedBoards.length,
    totalBoardArea,
    totalUsedArea,
    totalWasteArea,
    overallUtilization,
  };
}

/**
 * Compare two optimization results; higher placedCount, fewer boards, higher utilization wins.
 */
function isBetterResult(candidate, best) {
  if (!best) return true;
  if (candidate.placedCount !== best.placedCount) {
    return candidate.placedCount > best.placedCount;
  }
  if (candidate.boardsUsed !== best.boardsUsed) {
    return candidate.boardsUsed < best.boardsUsed;
  }
  return candidate.overallUtilization > best.overallUtilization;
}

/**
 * Main entry point: evaluates multiple sort + fit + split combinations
 * and returns the optimal cut plan.
 */
export function optimizeCuts({ boards, pieces, kerf = 3, minOffcut = 100 }) {
  const safeKerf = Math.max(0, Number(kerf) || 0);
  const safeMinOffcut = Math.max(0, Number(minOffcut) || 0);
  const { availableBoards, expandedPieces } = expandItems(boards, pieces);

  if (availableBoards.length === 0 || expandedPieces.length === 0) {
    return {
      boards: [],
      unplacedPieces: expandedPieces,
      placedCount: 0,
      totalPiecesCount: expandedPieces.length,
      boardsUsed: 0,
      totalBoardArea: 0,
      totalUsedArea: 0,
      totalWasteArea: 0,
      overallUtilization: 0,
      strategyName: 'Sin datos',
    };
  }

  let bestResult = null;

  for (const strategy of SORT_STRATEGIES) {
    const sorted = [...expandedPieces].sort(strategy.compare);
    for (const heuristic of FIT_HEURISTICS) {
      for (const splitRule of SPLIT_RULES) {
        const result = runPackingPass(availableBoards, sorted, safeKerf, safeMinOffcut, heuristic, splitRule);
        if (isBetterResult(result, bestResult)) {
          bestResult = {
            ...result,
            strategyName: `${strategy.name} · ${heuristic} · ${splitRule}`,
          };
        }
      }
    }
  }

  return bestResult;
}
