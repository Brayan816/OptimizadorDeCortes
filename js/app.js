import { optimizeCuts } from './optimizer.js';
import { renderBoards, formatDim } from './renderer.js';

const STORAGE_KEY = 'optimizador_cortes_v1';

const PIECE_COLORS = [
  '#34d399', // green
  '#f5c542', // gold
  '#60a5fa', // blue
  '#fb7185', // rose
  '#a78bfa', // purple
  '#22d3ee', // cyan
  '#fb923c', // orange
  '#e879f9', // fuchsia
  '#a3e635', // lime
  '#38bdf8', // sky
];

function createDefaultState() {
  return {
    unit: 'mm',
    kerf: 3,
    minOffcut: 100,
    pricePerSqm: 0,
    showCutLines: true,
    showRemnants: true,
    boards: [
      { id: cryptoId(), width: 2440, height: 1220, qty: 3 },
    ],
    pieces: [
      { id: cryptoId(), name: 'Costado', width: 720, height: 560, qty: 2, allowRotate: true, cutType: 'recto', color: PIECE_COLORS[0] },
      { id: cryptoId(), name: 'Base', width: 764, height: 560, qty: 1, allowRotate: true, cutType: 'recto', color: PIECE_COLORS[1] },
      { id: cryptoId(), name: 'Travesaño', width: 764, height: 100, qty: 2, allowRotate: true, cutType: 'recto', color: PIECE_COLORS[2] },
      { id: cryptoId(), name: 'Estante', width: 764, height: 530, qty: 1, allowRotate: true, cutType: 'recto', color: PIECE_COLORS[3] },
      { id: cryptoId(), name: 'Puerta', width: 716, height: 396, qty: 2, allowRotate: false, cutType: 'exacto', color: PIECE_COLORS[4] },
    ],
  };
}

function cryptoId() {
  return Math.random().toString(36).slice(2, 10);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.boards) || !Array.isArray(parsed.pieces)) {
      return createDefaultState();
    }
    return { ...createDefaultState(), ...parsed };
  } catch {
    return createDefaultState();
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

// DOM Elements
const els = {
  unitBtns: document.querySelectorAll('.unit-btn'),
  unitTexts: document.querySelectorAll('.unit-text'),
  kerfInput: document.getElementById('kerfInput'),
  minOffcutInput: document.getElementById('minOffcutInput'),
  priceInput: document.getElementById('priceInput'),
  resetSampleBtn: document.getElementById('resetSampleBtn'),
  printBtn: document.getElementById('printBtn'),
  boardsList: document.getElementById('boardsList'),
  piecesList: document.getElementById('piecesList'),
  boardsCountBadge: document.getElementById('boardsCountBadge'),
  piecesCountBadge: document.getElementById('piecesCountBadge'),
  addBoardBtn: document.getElementById('addBoardBtn'),
  addPieceBtn: document.getElementById('addPieceBtn'),
  optimizeBtn: document.getElementById('optimizeBtn'),
  showCutLines: document.getElementById('showCutLines'),
  showRemnants: document.getElementById('showRemnants'),
  algorithmInfo: document.getElementById('algorithmInfo'),
  kpiUtilization: document.getElementById('kpiUtilization'),
  kpiProgressBar: document.getElementById('kpiProgressBar'),
  kpiWaste: document.getElementById('kpiWaste'),
  kpiBoardsUsed: document.getElementById('kpiBoardsUsed'),
  kpiCost: document.getElementById('kpiCost'),
  kpiPiecesPlaced: document.getElementById('kpiPiecesPlaced'),
  kpiCutSummary: document.getElementById('kpiCutSummary'),
  unplacedBanner: document.getElementById('unplacedBanner'),
  boardsContainer: document.getElementById('boardsContainer'),
  legendContainer: document.getElementById('legendContainer'),
  pieceTooltip: document.getElementById('pieceTooltip'),
};

let state = loadState();
let lastResult = null;

function syncTopControls() {
  els.unitBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.unit === state.unit);
  });
  els.unitTexts.forEach((el) => {
    el.textContent = state.unit;
  });
  els.kerfInput.value = state.kerf;
  els.minOffcutInput.value = state.minOffcut;
  els.priceInput.value = state.pricePerSqm;
  els.showCutLines.checked = state.showCutLines;
  els.showRemnants.checked = state.showRemnants;
}

function updateCounts() {
  const totalBoards = state.boards.reduce((s, b) => s + Math.max(0, Math.floor(Number(b.qty) || 0)), 0);
  const totalPieces = state.pieces.reduce((s, p) => s + Math.max(0, Math.floor(Number(p.qty) || 0)), 0);
  els.boardsCountBadge.textContent = totalBoards;
  els.piecesCountBadge.textContent = totalPieces;
}

function renderBoardsInputs() {
  els.boardsList.innerHTML = '';

  state.boards.forEach((board) => {
    const row = document.createElement('div');
    row.className = 'item-row boards-grid';

    const wInput = createNumberInput(board.width, 1, 'Ancho', (val) => {
      board.width = val;
      saveState(state);
    });
    const hInput = createNumberInput(board.height, 1, 'Alto', (val) => {
      board.height = val;
      saveState(state);
    });
    const qInput = createNumberInput(board.qty, 1, 'Cant.', (val) => {
      board.qty = Math.max(1, Math.floor(val || 1));
      updateCounts();
      saveState(state);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-remove';
    delBtn.title = 'Eliminar tablero';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => {
      if (state.boards.length <= 1) return;
      state.boards = state.boards.filter((b) => b.id !== board.id);
      renderBoardsInputs();
      updateCounts();
      saveState(state);
      runOptimization();
    });

    row.append(wInput, hInput, qInput, delBtn);
    els.boardsList.appendChild(row);
  });

  updateCounts();
}

function renderPiecesInputs() {
  els.piecesList.innerHTML = '';

  state.pieces.forEach((piece) => {
    const row = document.createElement('div');
    row.className = 'item-row pieces-grid';

    const swatch = document.createElement('span');
    swatch.className = 'color-swatch';
    swatch.style.background = piece.color;

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'cell-input text-input';
    nameInput.value = piece.name;
    nameInput.placeholder = 'Pieza';
    nameInput.addEventListener('input', (e) => {
      piece.name = e.target.value;
      saveState(state);
    });

    const wInput = createNumberInput(piece.width, 1, 'W', (val) => {
      piece.width = val;
      saveState(state);
    });

    const hInput = createNumberInput(piece.height, 1, 'H', (val) => {
      piece.height = val;
      saveState(state);
    });

    const qInput = createNumberInput(piece.qty, 1, 'Cant.', (val) => {
      piece.qty = Math.max(1, Math.floor(val || 1));
      updateCounts();
      saveState(state);
    });

    const rotateCheck = document.createElement('input');
    rotateCheck.type = 'checkbox';
    rotateCheck.className = 'rotate-check';
    rotateCheck.checked = Boolean(piece.allowRotate);
    rotateCheck.title = 'Permitir rotación 90°';
    rotateCheck.addEventListener('change', (e) => {
      piece.allowRotate = e.target.checked;
      saveState(state);
    });

    const cutSelect = document.createElement('select');
    cutSelect.className = `cut-select ${piece.cutType === 'exacto' ? 'is-exacto' : 'is-recto'}`;
    cutSelect.title = 'Tipo de corte';
    cutSelect.innerHTML = `
      <option value="recto">Recto</option>
      <option value="exacto">Exacto</option>
    `;
    cutSelect.value = piece.cutType === 'exacto' ? 'exacto' : 'recto';
    cutSelect.addEventListener('change', (e) => {
      piece.cutType = e.target.value;
      cutSelect.className = `cut-select ${piece.cutType === 'exacto' ? 'is-exacto' : 'is-recto'}`;
      saveState(state);
      runOptimization();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-remove';
    delBtn.title = 'Eliminar pieza';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => {
      if (state.pieces.length <= 1) return;
      state.pieces = state.pieces.filter((p) => p.id !== piece.id);
      renderPiecesInputs();
      updateCounts();
      saveState(state);
      runOptimization();
    });

    row.append(swatch, nameInput, wInput, hInput, qInput, rotateCheck, cutSelect, delBtn);
    els.piecesList.appendChild(row);
  });

  updateCounts();
}

function createNumberInput(value, min, title, onChange) {
  const input = document.createElement('input');
  input.type = 'number';
  input.className = 'cell-input';
  input.value = value;
  input.min = min;
  input.step = 'any';
  input.title = title;
  input.addEventListener('input', (e) => {
    const parsed = parseFloat(e.target.value);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      onChange(parsed);
    }
  });
  return input;
}

function areaToSqMeters(areaInUnits, unit) {
  if (unit === 'in') {
    // 1 inch = 0.0254 m => 1 sq in = 0.00064516 m²
    return areaInUnits * 0.00064516;
  }
  // mm² to m²
  return areaInUnits / 1_000_000;
}

function renderKPIs(result) {
  const util = result.overallUtilization || 0;
  els.kpiUtilization.textContent = `${util.toFixed(1)}%`;
  els.kpiProgressBar.style.width = `${Math.min(100, util)}%`;

  const wasteSqm = areaToSqMeters(result.totalWasteArea, state.unit);
  els.kpiWaste.textContent = wasteSqm.toFixed(3);

  els.kpiBoardsUsed.textContent = result.boardsUsed;

  const totalBoardSqm = areaToSqMeters(result.totalBoardArea, state.unit);
  const price = Number(state.pricePerSqm) || 0;
  els.kpiCost.textContent = price > 0 ? `$${(totalBoardSqm * price).toFixed(2)} est.` : `${totalBoardSqm.toFixed(2)} m²`;

  els.kpiPiecesPlaced.textContent = `${result.placedCount}/${result.totalPiecesCount}`;

  let rectoCount = 0;
  let exactoCount = 0;
  for (const b of result.boards) {
    for (const p of b.placements) {
      if (p.cutType === 'exacto') exactoCount++;
      else rectoCount++;
    }
  }
  els.kpiCutSummary.textContent = `${rectoCount} recto · ${exactoCount} exacto`;

  els.algorithmInfo.textContent = result.boardsUsed > 0 ? `Estrategia: ${result.strategyName}` : '';

  if (result.unplacedPieces && result.unplacedPieces.length > 0) {
    const grouped = new Map();
    for (const p of result.unplacedPieces) {
      const key = `${p.name} (${formatDim(p.width)}×${formatDim(p.height)})`;
      grouped.set(key, (grouped.get(key) || 0) + 1);
    }
    const summary = Array.from(grouped.entries())
      .map(([k, v]) => `${v}× ${k}`)
      .join(', ');
    els.unplacedBanner.innerHTML = `
      <span><strong>Atención:</strong> ${result.unplacedPieces.length} pieza(s) no cupieron en los tableros disponibles: ${summary}. Aumenta la cantidad de tableros o verifica las medidas.</span>
    `;
    els.unplacedBanner.classList.remove('hidden');
  } else {
    els.unplacedBanner.classList.add('hidden');
  }
}

function renderLegend() {
  els.legendContainer.innerHTML = '';
  for (const p of state.pieces) {
    const qty = Math.max(0, Math.floor(Number(p.qty) || 0));
    if (qty <= 0) continue;

    const pill = document.createElement('div');
    pill.className = 'legend-pill';
    const cutBadge = p.cutType === 'exacto'
      ? '<span class="cut-pill cut-exacto">Exacto</span>'
      : '<span class="cut-pill cut-recto">Recto</span>';

    pill.innerHTML = `
      <span class="color-swatch" style="background:${p.color}"></span>
      <span class="legend-name">${escapeHtml(p.name || 'Pieza')}</span>
      <span class="legend-dims">${formatDim(p.width)}×${formatDim(p.height)} (${qty}x)</span>
      ${cutBadge}
    `;
    els.legendContainer.appendChild(pill);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function runOptimization() {
  lastResult = optimizeCuts({
    boards: state.boards,
    pieces: state.pieces,
    kerf: state.kerf,
    minOffcut: state.minOffcut,
  });

  renderKPIs(lastResult);
  renderBoards({
    container: els.boardsContainer,
    boards: lastResult.boards,
    unit: state.unit,
    showCutLines: state.showCutLines,
    showRemnants: state.showRemnants,
    tooltipEl: els.pieceTooltip,
  });
  renderLegend();
}

function convertUnits(targetUnit) {
  if (state.unit === targetUnit) return;
  const factor = targetUnit === 'in' ? 1 / 25.4 : 25.4;
  const round = (v) => Number((v * factor).toFixed(2));

  state.kerf = round(state.kerf);
  state.minOffcut = round(state.minOffcut);
  state.boards.forEach((b) => {
    b.width = round(b.width);
    b.height = round(b.height);
  });
  state.pieces.forEach((p) => {
    p.width = round(p.width);
    p.height = round(p.height);
  });
  state.unit = targetUnit;

  syncTopControls();
  renderBoardsInputs();
  renderPiecesInputs();
  saveState(state);
  runOptimization();
}

// Event Listeners
els.unitBtns.forEach((btn) => {
  btn.addEventListener('click', () => convertUnits(btn.dataset.unit));
});

els.kerfInput.addEventListener('input', (e) => {
  state.kerf = Math.max(0, parseFloat(e.target.value) || 0);
  saveState(state);
});

els.minOffcutInput.addEventListener('input', (e) => {
  state.minOffcut = Math.max(0, parseFloat(e.target.value) || 0);
  saveState(state);
});

els.priceInput.addEventListener('input', (e) => {
  state.pricePerSqm = Math.max(0, parseFloat(e.target.value) || 0);
  saveState(state);
  if (lastResult) renderKPIs(lastResult);
});

els.showCutLines.addEventListener('change', (e) => {
  state.showCutLines = e.target.checked;
  saveState(state);
  if (lastResult) {
    renderBoards({
      container: els.boardsContainer,
      boards: lastResult.boards,
      unit: state.unit,
      showCutLines: state.showCutLines,
      showRemnants: state.showRemnants,
      tooltipEl: els.pieceTooltip,
    });
  }
});

els.showRemnants.addEventListener('change', (e) => {
  state.showRemnants = e.target.checked;
  saveState(state);
  if (lastResult) {
    renderBoards({
      container: els.boardsContainer,
      boards: lastResult.boards,
      unit: state.unit,
      showCutLines: state.showCutLines,
      showRemnants: state.showRemnants,
      tooltipEl: els.pieceTooltip,
    });
  }
});

els.addBoardBtn.addEventListener('click', () => {
  const last = state.boards[state.boards.length - 1];
  state.boards.push({
    id: cryptoId(),
    width: last ? last.width : (state.unit === 'in' ? 96 : 2440),
    height: last ? last.height : (state.unit === 'in' ? 48 : 1220),
    qty: 1,
  });
  renderBoardsInputs();
  saveState(state);
});

els.addPieceBtn.addEventListener('click', () => {
  const idx = state.pieces.length;
  state.pieces.push({
    id: cryptoId(),
    name: `Pieza ${idx + 1}`,
    width: state.unit === 'in' ? 20 : 500,
    height: state.unit === 'in' ? 12 : 300,
    qty: 1,
    allowRotate: true,
    cutType: 'recto',
    color: PIECE_COLORS[idx % PIECE_COLORS.length],
  });
  renderPiecesInputs();
  saveState(state);
});

els.optimizeBtn.addEventListener('click', runOptimization);

els.resetSampleBtn.addEventListener('click', () => {
  state = createDefaultState();
  syncTopControls();
  renderBoardsInputs();
  renderPiecesInputs();
  saveState(state);
  runOptimization();
});

els.printBtn.addEventListener('click', () => {
  window.print();
});

// Initialize App
syncTopControls();
renderBoardsInputs();
renderPiecesInputs();
runOptimization();
