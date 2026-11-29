/**
 * SVG Board Renderer & Interactive Tooltip
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, String(val));
  }
  return el;
}

function hexToRgba(hex, alpha) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Format number cleanly (up to 2 decimals if needed, no trailing zeros).
 */
export function formatDim(val) {
  return Number.isInteger(val) ? String(val) : Number(val.toFixed(2)).toString();
}

/**
 * Render all packed boards into the container element.
 */
export function renderBoards({
  container,
  boards,
  unit,
  showCutLines,
  showRemnants,
  tooltipEl,
}) {
  container.innerHTML = '';

  if (!boards || boards.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        Agrega al menos un tablero y una pieza válida, luego presiona <strong>Optimizar corte 2D</strong>.
      </div>
    `;
    return;
  }

  for (const board of boards) {
    const card = document.createElement('article');
    card.className = 'board-card';

    const header = document.createElement('div');
    header.className = 'board-card-header';
    header.innerHTML = `
      <div class="board-title">
        Tablero #${board.boardNumber} — ${formatDim(board.width)}×${formatDim(board.height)} ${unit}
      </div>
      <div class="board-meta">
        <span class="board-units">${board.placements.length} uds</span>
        <span class="board-usage-pill">${board.utilization.toFixed(1)}% usado</span>
      </div>
    `;

    const svgWrap = document.createElement('div');
    svgWrap.className = 'board-svg-wrap';

    const svg = buildBoardSvg(board, unit, showCutLines, showRemnants, tooltipEl);
    svgWrap.appendChild(svg);

    card.appendChild(header);
    card.appendChild(svgWrap);
    container.appendChild(card);
  }
}

function buildBoardSvg(board, unit, showCutLines, showRemnants, tooltipEl) {
  const pad = Math.max(board.width, board.height) * 0.015;
  const svg = createSvgEl('svg', {
    class: 'board-svg',
    viewBox: `${-pad} ${-pad} ${board.width + pad * 2} ${board.height + pad * 2}`,
    preserveAspectRatio: 'xMidYMid meet',
  });

  // Grid pattern scaled to board
  const defs = createSvgEl('defs');
  const gridStep = Math.max(20, Math.round(Math.max(board.width, board.height) / 24));
  const patternId = `grid-${board.boardNumber}-${Math.random().toString(36).slice(2, 7)}`;
  const pattern = createSvgEl('pattern', {
    id: patternId,
    width: gridStep,
    height: gridStep,
    patternUnits: 'userSpaceOnUse',
  });
  pattern.appendChild(
    createSvgEl('path', {
      d: `M ${gridStep} 0 L 0 0 0 ${gridStep}`,
      fill: 'none',
      stroke: 'rgba(255,255,255,0.045)',
      'stroke-width': Math.max(0.6, board.width / 900),
    })
  );
  defs.appendChild(pattern);
  svg.appendChild(defs);

  // Board base rectangle
  const strokeUnit = Math.max(1, Math.max(board.width, board.height) / 600);
  svg.appendChild(
    createSvgEl('rect', {
      x: 0,
      y: 0,
      width: board.width,
      height: board.height,
      fill: `url(#${patternId})`,
      stroke: '#2d354b',
      'stroke-width': strokeUnit * 1.4,
    })
  );

  // Usable remnants
  if (showRemnants && board.remnants && board.remnants.length > 0) {
    for (const rem of board.remnants) {
      svg.appendChild(
        createSvgEl('rect', {
          x: rem.x,
          y: rem.y,
          width: rem.w,
          height: rem.h,
          fill: 'rgba(52, 211, 153, 0.05)',
          stroke: 'rgba(52, 211, 153, 0.28)',
          'stroke-width': strokeUnit,
          'stroke-dasharray': `${strokeUnit * 4} ${strokeUnit * 3}`,
        })
      );
    }
  }

  // Placed pieces
  for (const p of board.placements) {
    const group = createSvgEl('g', { class: 'piece-group' });
    const isExacto = p.cutType === 'exacto';

    // Main fill & border
    group.appendChild(
      createSvgEl('rect', {
        x: p.x,
        y: p.y,
        width: p.w,
        height: p.h,
        fill: hexToRgba(p.color, 0.17),
        stroke: p.color,
        'stroke-width': strokeUnit * (isExacto ? 1.8 : 1.3),
      })
    );

    // Inner precision dashed frame for Corte Exacto
    if (isExacto && p.w > strokeUnit * 14 && p.h > strokeUnit * 14) {
      const inset = strokeUnit * 3.5;
      group.appendChild(
        createSvgEl('rect', {
          x: p.x + inset,
          y: p.y + inset,
          width: p.w - inset * 2,
          height: p.h - inset * 2,
          fill: 'none',
          stroke: '#f5c542',
          'stroke-opacity': '0.65',
          'stroke-width': strokeUnit * 0.9,
          'stroke-dasharray': `${strokeUnit * 4} ${strokeUnit * 2.5}`,
        })
      );
    }

    // Labels if piece is large enough
    const minSide = Math.min(p.w, p.h);
    const isTallNarrow = p.h > p.w * 2.2;
    const effectiveWidth = isTallNarrow ? p.h : p.w;
    const fontSize = Math.max(
      strokeUnit * 7,
      Math.min(strokeUnit * 15, minSide * 0.24, effectiveWidth * 0.09)
    );

    if (p.w > strokeUnit * 22 && p.h > strokeUnit * 18) {
      const cx = p.x + p.w / 2;
      const cy = p.y + p.h / 2;

      const labelGroup = createSvgEl('g', isTallNarrow
        ? { transform: `rotate(-90 ${cx} ${cy})` }
        : {});

      const titleText = createSvgEl('text', {
        x: cx,
        y: cy - fontSize * 0.3,
        fill: p.color,
        'font-size': fontSize,
        'font-family': 'Inter, sans-serif',
        'font-weight': '700',
        'text-anchor': 'middle',
        'dominant-baseline': 'middle',
      });
      titleText.textContent = p.name;
      labelGroup.appendChild(titleText);

      const dimsText = createSvgEl('text', {
        x: cx,
        y: cy + fontSize * 0.9,
        fill: '#cbd5e1',
        'font-size': fontSize * 0.85,
        'font-family': 'JetBrains Mono, monospace',
        'text-anchor': 'middle',
        'dominant-baseline': 'middle',
      });
      dimsText.textContent = `${formatDim(p.w)}×${formatDim(p.h)}${p.rotated ? ' ↻' : ''}`;
      labelGroup.appendChild(dimsText);
      group.appendChild(labelGroup);

      // Cut type badge in top-left corner if enough room
      if (p.w > strokeUnit * 48 && p.h > strokeUnit * 36) {
        const badgeText = createSvgEl('text', {
          x: p.x + strokeUnit * 6,
          y: p.y + strokeUnit * 11,
          fill: isExacto ? '#f5c542' : '#38bdf8',
          'font-size': fontSize * 0.72,
          'font-family': 'JetBrains Mono, monospace',
          'font-weight': '700',
        });
        badgeText.textContent = isExacto ? 'EXACTO' : 'RECTO';
        group.appendChild(badgeText);
      }
    }

    // Hover events for tooltip
    group.addEventListener('mousemove', (e) => {
      showTooltip(tooltipEl, e, p, unit);
    });
    group.addEventListener('mouseleave', () => {
      tooltipEl.classList.add('hidden');
    });

    svg.appendChild(group);
  }

  // Guillotine cut lines
  if (showCutLines && board.cutLines) {
    for (const cut of board.cutLines) {
      svg.appendChild(
        createSvgEl('line', {
          x1: cut.x1,
          y1: cut.y1,
          x2: cut.x2,
          y2: cut.y2,
          stroke: 'rgba(248, 250, 252, 0.25)',
          'stroke-width': strokeUnit * 0.8,
          'stroke-dasharray': `${strokeUnit * 3} ${strokeUnit * 3}`,
        })
      );
    }
  }

  return svg;
}

function showTooltip(tooltipEl, event, piece, unit) {
  const cutLabel = piece.cutType === 'exacto'
    ? '<span class="cut-pill cut-exacto">Corte Exacto</span>'
    : '<span class="cut-pill cut-recto">Corte Recto</span>';

  tooltipEl.innerHTML = `
    <div class="tooltip-title">
      <span class="color-swatch" style="background:${piece.color}"></span>
      <span>${escapeHtml(piece.name)}</span>
    </div>
    <div class="tooltip-row"><span>Medida en tablero:</span><strong>${formatDim(piece.w)} × ${formatDim(piece.h)} ${unit}</strong></div>
    <div class="tooltip-row"><span>Medida original:</span><strong>${formatDim(piece.origW)} × ${formatDim(piece.origH)} ${unit}</strong></div>
    <div class="tooltip-row"><span>Rotada:</span><strong>${piece.rotated ? 'Sí (90°)' : 'No'}</strong></div>
    <div class="tooltip-row"><span>Posición (X, Y):</span><strong>${formatDim(piece.x)}, ${formatDim(piece.y)}</strong></div>
    <div class="tooltip-row" style="margin-top:6px; align-items:center;"><span>Tipo de corte:</span>${cutLabel}</div>
  `;

  tooltipEl.classList.remove('hidden');
  const offset = 14;
  const maxX = window.innerWidth - tooltipEl.offsetWidth - 12;
  const maxY = window.innerHeight - tooltipEl.offsetHeight - 12;
  tooltipEl.style.left = `${Math.min(event.clientX + offset, maxX)}px`;
  tooltipEl.style.top = `${Math.min(event.clientY + offset, maxY)}px`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
