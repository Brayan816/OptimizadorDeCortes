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

    if (showRemnants && board.remnants && board.remnants.length > 0) {
      const remFooter = document.createElement('div');
      remFooter.className = 'board-remnants-bar';
      const pills = board.remnants
        .map((r) => `<span class="remnant-pill">${formatDim(r.w)}×${formatDim(r.h)} ${unit}</span>`)
        .join('');
      remFooter.innerHTML = `<span class="remnants-label">Sobrantes (${board.remnants.length}):</span><div class="remnants-pills">${pills}</div>`;
      card.appendChild(remFooter);
    }

    container.appendChild(card);
  }
}

function buildBoardSvg(board, unit, showCutLines, showRemnants, tooltipEl, printTheme = false) {
  const pad = Math.max(board.width, board.height) * 0.015;
  const svg = createSvgEl('svg', {
    class: printTheme ? 'print-board-svg' : 'board-svg',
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
      stroke: printTheme ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255,255,255,0.045)',
      'stroke-width': Math.max(0.6, board.width / 900),
    })
  );
  defs.appendChild(pattern);
  svg.appendChild(defs);

  // Board base rectangle
  const strokeUnit = Math.max(1, Math.max(board.width, board.height) / 600);
  if (printTheme) {
    svg.appendChild(
      createSvgEl('rect', {
        x: 0,
        y: 0,
        width: board.width,
        height: board.height,
        fill: '#f8fafc',
      })
    );
  }
  svg.appendChild(
    createSvgEl('rect', {
      x: 0,
      y: 0,
      width: board.width,
      height: board.height,
      fill: `url(#${patternId})`,
      stroke: printTheme ? '#334155' : '#2d354b',
      'stroke-width': strokeUnit * 1.4,
    })
  );

  // Usable remnants
  if (showRemnants && board.remnants && board.remnants.length > 0) {
    for (const rem of board.remnants) {
      const remGroup = createSvgEl('g', { class: 'piece-group' });

      remGroup.appendChild(
        createSvgEl('rect', {
          x: rem.x,
          y: rem.y,
          width: rem.w,
          height: rem.h,
          fill: printTheme ? 'rgba(16, 185, 129, 0.08)' : 'rgba(52, 211, 153, 0.06)',
          stroke: printTheme ? 'rgba(5, 150, 105, 0.55)' : 'rgba(52, 211, 153, 0.35)',
          'stroke-width': strokeUnit,
          'stroke-dasharray': `${strokeUnit * 4} ${strokeUnit * 3}`,
        })
      );

      const minRemSide = Math.min(rem.w, rem.h);
      const isTallNarrow = rem.h > rem.w * 2.2;
      const effectiveRemW = isTallNarrow ? rem.h : rem.w;
      const remFont = Math.max(
        strokeUnit * 6.5,
        Math.min(strokeUnit * 13, minRemSide * 0.22, effectiveRemW * 0.085)
      );

      if (rem.w > strokeUnit * 20 && rem.h > strokeUnit * 16) {
        const cx = rem.x + rem.w / 2;
        const cy = rem.y + rem.h / 2;

        const labelGroup = createSvgEl('g', isTallNarrow
          ? { transform: `rotate(-90 ${cx} ${cy})` }
          : {});

        if (minRemSide > strokeUnit * 32) {
          const tagText = createSvgEl('text', {
            x: cx,
            y: cy - remFont * 0.65,
            fill: printTheme ? '#047857' : '#34d399',
            'fill-opacity': '0.9',
            'font-size': remFont * 0.8,
            'font-family': 'Inter, sans-serif',
            'font-weight': '600',
            'text-anchor': 'middle',
            'dominant-baseline': 'middle',
          });
          tagText.textContent = 'Sobrante';
          labelGroup.appendChild(tagText);
        }

        const dimText = createSvgEl('text', {
          x: cx,
          y: minRemSide > strokeUnit * 32 ? cy + remFont * 0.55 : cy,
          fill: printTheme ? '#065f46' : '#6ee7b7',
          'font-size': remFont,
          'font-family': 'JetBrains Mono, monospace',
          'font-weight': '600',
          'text-anchor': 'middle',
          'dominant-baseline': 'middle',
        });
        dimText.textContent = `${formatDim(rem.w)}×${formatDim(rem.h)}`;
        labelGroup.appendChild(dimText);
        remGroup.appendChild(labelGroup);
      }

      remGroup.addEventListener('mousemove', (e) => {
        showRemnantTooltip(tooltipEl, e, rem, unit);
      });
      remGroup.addEventListener('mouseleave', () => {
        tooltipEl.classList.add('hidden');
      });

      svg.appendChild(remGroup);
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
        fill: printTheme ? '#0f172a' : p.color,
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
        fill: printTheme ? '#334155' : '#cbd5e1',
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
          fill: isExacto ? (printTheme ? '#b45309' : '#f5c542') : (printTheme ? '#0369a1' : '#38bdf8'),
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
          stroke: printTheme ? 'rgba(51, 65, 85, 0.45)' : 'rgba(248, 250, 252, 0.25)',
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

function showRemnantTooltip(tooltipEl, event, rem, unit) {
  tooltipEl.innerHTML = `
    <div class="tooltip-title">
      <span class="color-swatch" style="background:#34d399"></span>
      <span>Sobrante aprovechable</span>
    </div>
    <div class="tooltip-row"><span>Medida:</span><strong>${formatDim(rem.w)} × ${formatDim(rem.h)} ${unit}</strong></div>
    <div class="tooltip-row"><span>Posición (X, Y):</span><strong>${formatDim(rem.x)}, ${formatDim(rem.y)}</strong></div>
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

/**
 * Render the modern print/PDF report:
 * - Page 1: Executive summary, KPIs, cut list table & boards summary
 * - Pages 2..N: One dedicated PDF page per board with diagram, cuts table & remnants
 */
export function renderPrintReport({
  container,
  result,
  pieces,
  unit,
  kerf,
  minOffcut,
  pricePerSqm,
  projectName,
  showCutLines,
  showRemnants,
  areaToSqMeters,
}) {
  if (!container) return;
  container.innerHTML = '';

  if (!result || !result.boards || result.boards.length === 0) {
    return;
  }

  const nowStr = new Date().toLocaleString('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  let rectoCount = 0;
  let exactoCount = 0;
  for (const b of result.boards) {
    for (const p of b.placements) {
      if (p.cutType === 'exacto') exactoCount++;
      else rectoCount++;
    }
  }

  const wasteSqm = areaToSqMeters(result.totalWasteArea, unit);
  const totalBoardSqm = areaToSqMeters(result.totalBoardArea, unit);
  const estCost = pricePerSqm > 0 ? `$${(totalBoardSqm * pricePerSqm).toFixed(2)}` : '—';

  // --- PAGE 1: SUMMARY & CUT LIST ---
  const summaryPage = document.createElement('section');
  summaryPage.className = 'print-page print-summary-page';

  const pieceRows = pieces
    .filter((p) => (Number(p.qty) || 0) > 0)
    .map((p) => {
      const areaSqm = areaToSqMeters((Number(p.width) || 0) * (Number(p.height) || 0) * (Number(p.qty) || 0), unit);
      const cutBadge = p.cutType === 'exacto'
        ? '<span class="print-badge print-badge-exacto">Corte Exacto</span>'
        : '<span class="print-badge print-badge-recto">Corte Recto</span>';
      return `
        <tr>
          <td><span class="print-swatch" style="background:${p.color}"></span><strong>${escapeHtml(p.name || 'Pieza')}</strong></td>
          <td class="mono">${formatDim(p.width)} × ${formatDim(p.height)} ${unit}</td>
          <td class="mono center">${p.qty}</td>
          <td class="center">${p.allowRotate ? 'Sí (90°)' : 'No'}</td>
          <td class="center">${cutBadge}</td>
          <td class="mono right">${areaSqm.toFixed(3)} m²</td>
        </tr>
      `;
    })
    .join('');

  const boardSummaryRows = result.boards
    .map((b) => {
      const remText = b.remnants && b.remnants.length > 0
        ? b.remnants.map((r) => `${formatDim(r.w)}×${formatDim(r.h)}`).join(', ') + ` ${unit}`
        : 'Sin sobrantes aprovechables';
      return `
        <tr>
          <td><strong>Tablero #${b.boardNumber}</strong></td>
          <td class="mono">${formatDim(b.width)} × ${formatDim(b.height)} ${unit}</td>
          <td class="mono center">${b.placements.length} uds</td>
          <td class="mono center"><strong>${b.utilization.toFixed(1)}%</strong></td>
          <td class="mono">${escapeHtml(remText)}</td>
        </tr>
      `;
    })
    .join('');

  summaryPage.innerHTML = `
    <header class="print-header">
      <div class="print-brand">
        <div class="print-logo">2D</div>
        <div>
          <h1>Plan de Optimización de Cortes</h1>
          <p class="print-meta-line">
            ${projectName ? `<strong>Proyecto:</strong> ${escapeHtml(projectName)} · ` : ''}
            <strong>Fecha:</strong> ${escapeHtml(nowStr)}
          </p>
        </div>
      </div>
      <div class="print-config-pills">
        <span>Unidad: <strong>${unit}</strong></span>
        <span>Grosor de corte: <strong>${formatDim(kerf)} ${unit}</strong></span>
        <span>Recorte mín.: <strong>${formatDim(minOffcut)} ${unit}</strong></span>
        ${pricePerSqm > 0 ? `<span>Precio/m²: <strong>$${pricePerSqm}</strong></span>` : ''}
      </div>
    </header>

    <div class="print-kpi-grid">
      <div class="print-kpi-card">
        <span class="print-kpi-label">APROVECHAMIENTO</span>
        <span class="print-kpi-value accent">${result.overallUtilization.toFixed(1)}%</span>
      </div>
      <div class="print-kpi-card">
        <span class="print-kpi-label">DESPERDICIO TOTAL</span>
        <span class="print-kpi-value">${wasteSqm.toFixed(3)} m²</span>
      </div>
      <div class="print-kpi-card">
        <span class="print-kpi-label">TABLEROS USADOS</span>
        <span class="print-kpi-value">${result.boardsUsed} <small>(${totalBoardSqm.toFixed(2)} m²)</small></span>
      </div>
      <div class="print-kpi-card">
        <span class="print-kpi-label">PIEZAS (${rectoCount} RECTO · ${exactoCount} EXACTO)</span>
        <span class="print-kpi-value">${result.placedCount}/${result.totalPiecesCount}</span>
      </div>
      ${pricePerSqm > 0 ? `
      <div class="print-kpi-card">
        <span class="print-kpi-label">COSTO ESTIMADO</span>
        <span class="print-kpi-value">${estCost}</span>
      </div>` : ''}
    </div>

    <div class="print-section">
      <h2 class="print-section-title">Lista de Piezas a Cortar</h2>
      <table class="print-table">
        <thead>
          <tr>
            <th>Pieza</th>
            <th>Medidas</th>
            <th class="center">Cant.</th>
            <th class="center">Rotación</th>
            <th class="center">Tipo de corte</th>
            <th class="right">Área total</th>
          </tr>
        </thead>
        <tbody>${pieceRows}</tbody>
      </table>
    </div>

    <div class="print-section">
      <h2 class="print-section-title">Resumen por Tablero y Sobrantes</h2>
      <table class="print-table">
        <thead>
          <tr>
            <th>Tablero</th>
            <th>Dimensión</th>
            <th class="center">Piezas</th>
            <th class="center">Aprovechamiento</th>
            <th>Sobrantes aprovechables</th>
          </tr>
        </thead>
        <tbody>${boardSummaryRows}</tbody>
      </table>
    </div>
  `;

  container.appendChild(summaryPage);

  // --- PAGES 2..N: ONE DEDICATED PAGE PER BOARD ---
  for (const board of result.boards) {
    const boardPage = document.createElement('section');
    boardPage.className = 'print-page print-board-page';

    const header = document.createElement('header');
    header.className = 'print-board-header';
    header.innerHTML = `
      <div>
        <h2>Tablero #${board.boardNumber} — ${formatDim(board.width)} × ${formatDim(board.height)} ${unit}</h2>
        <p class="print-meta-line">
          ${projectName ? `${escapeHtml(projectName)} · ` : ''}
          ${board.placements.length} piezas colocadas · Página ${board.boardNumber + 1} de ${result.boards.length + 1}
        </p>
      </div>
      <div class="print-board-badges">
        <span class="print-usage-badge">${board.utilization.toFixed(1)}% usado</span>
      </div>
    `;

    const bodyGrid = document.createElement('div');
    bodyGrid.className = 'print-board-body';

    const svgContainer = document.createElement('div');
    svgContainer.className = 'print-board-svg-box';
    svgContainer.appendChild(
      buildBoardSvg(board, unit, showCutLines, showRemnants, null, true)
    );

    const sideInfo = document.createElement('div');
    sideInfo.className = 'print-board-details';

    const cutRows = board.placements
      .map((p, idx) => {
        const badge = p.cutType === 'exacto'
          ? '<span class="print-badge print-badge-exacto">Exacto</span>'
          : '<span class="print-badge print-badge-recto">Recto</span>';
        return `
          <tr>
            <td class="mono center">${idx + 1}</td>
            <td><span class="print-swatch" style="background:${p.color}"></span>${escapeHtml(p.name)}</td>
            <td class="mono">${formatDim(p.w)}×${formatDim(p.h)}${p.rotated ? ' ↻' : ''}</td>
            <td class="center">${badge}</td>
            <td class="mono">${formatDim(p.x)}, ${formatDim(p.y)}</td>
          </tr>
        `;
      })
      .join('');

    const remPills = board.remnants && board.remnants.length > 0
      ? board.remnants
          .map((r) => `<span class="print-remnant-pill">${formatDim(r.w)}×${formatDim(r.h)} ${unit}</span>`)
          .join('')
      : '<span class="print-muted">Sin sobrantes aprovechables</span>';

    sideInfo.innerHTML = `
      <h3 class="print-section-title">Despiece en Tablero #${board.boardNumber}</h3>
      <table class="print-table print-table-compact">
        <thead>
          <tr>
            <th class="center">#</th>
            <th>Pieza</th>
            <th>Medida (${unit})</th>
            <th class="center">Corte</th>
            <th>Pos (X, Y)</th>
          </tr>
        </thead>
        <tbody>${cutRows}</tbody>
      </table>
      <div class="print-remnants-box">
        <span class="print-section-title" style="margin-bottom:4px; display:block;">Piezas sobrantes (${board.remnants ? board.remnants.length : 0})</span>
        <div class="print-remnants-list">${remPills}</div>
      </div>
    `;

    bodyGrid.append(svgContainer, sideInfo);
    boardPage.append(header, bodyGrid);
    container.appendChild(boardPage);
  }
}
