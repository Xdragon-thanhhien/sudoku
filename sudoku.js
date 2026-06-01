const PRESETS = [
    [5,3,0,0,7,0,0,0,0,6,0,0,1,9,5,0,0,0,0,9,8,0,0,0,0,6,0,8,0,0,0,6,0,0,0,3,4,0,0,8,0,3,0,0,1,7,0,0,0,2,0,0,0,6,0,6,0,0,0,0,2,8,0,0,0,0,4,1,9,0,0,5,0,0,0,0,8,0,0,7,9],
    [0,0,0,2,6,0,7,0,1,6,8,0,0,7,0,0,9,0,1,9,0,0,0,4,5,0,0,8,2,0,1,0,0,0,4,0,0,0,4,6,0,2,9,0,0,0,5,0,0,0,3,0,2,8,0,0,9,3,0,0,0,7,4,0,4,0,0,5,0,0,3,6,7,0,3,0,1,8,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,3,0,8,5,0,0,1,0,2,0,0,0,0,0,0,0,5,0,7,0,0,0,0,0,4,0,0,0,1,0,0,0,9,0,0,0,0,0,0,0,5,0,0,0,0,0,0,7,3,0,0,2,0,1,0,0,0,0,0,0,0,0,4,0,0,0,9]
];

const state = {
    board: [],
    given: [],
    selected: 0,
    solving: false,
    currentPreset: 0,
    currentRandomLevel: 'easy',
    notes: Array.from({ length: 81 }, () => new Set())
};

const els = {};

function $(id) { return document.getElementById(id); }

function flatTo2D(flat) {
    const out = [];
    for (let r = 0; r < 9; r++) out.push(flat.slice(r * 9, r * 9 + 9));
    return out;
}

function boardToFlat(board2d) {
    return board2d.flat();
}

function getCellEl(i) {
    return document.querySelector(`.cell[data-idx="${i}"]`);
}

function isEditable(i) {
    return !state.given[i];
}

function buildGrid() {
    const grid = els.grid;
    grid.innerHTML = '';
    for (let i = 0; i < 81; i++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.dataset.idx = i;
        cell.innerHTML = `
      <div class="pencil"></div>
      <div class="main-num"></div>
    `;
        cell.addEventListener('click', () => selectCell(i));
        grid.appendChild(cell);
    }
}

function selectCell(i) {
    state.selected = i;
    renderSelection();
}

function setBoard(flat, givenMask = null) {
    state.board = [...flat];
    state.given = givenMask ? [...givenMask] : flat.map(v => v !== 0);
    state.notes = Array.from({ length: 81 }, () => new Set());
    state.selected = 0;
    renderAll();
    updateStats();
    setActiveStep(null);
}

function renderCell(i) {
    const cell = getCellEl(i);
    const num = cell.querySelector('.main-num');
    const pencil = cell.querySelector('.pencil');
    const v = state.board[i];

    cell.classList.toggle('given', state.given[i]);
    cell.classList.toggle('solved', !state.given[i] && v !== 0);
    cell.classList.toggle('empty', v === 0);
    cell.classList.toggle('selected', state.selected === i);

    const r = Math.floor(i / 9), c = i % 9;
    cell.classList.toggle('row-highlight', state.selected !== null && Math.floor(state.selected / 9) === r);
    cell.classList.toggle('col-highlight', state.selected !== null && state.selected % 9 === c);
    const sr = Math.floor(Math.floor(state.selected / 9) / 3), sc = Math.floor((state.selected % 9) / 3);
    cell.classList.toggle('box-highlight', state.selected !== null && Math.floor(r / 3) === sr && Math.floor(c / 3) === sc);

    num.textContent = v ? String(v) : '';
    const notes = [...state.notes[i]].sort((a, b) => a - b);
    pencil.innerHTML = v ? '' : notes.map(n => `<span>${n}</span>`).join('');
}

function renderAll() {
    for (let i = 0; i < 81; i++) renderCell(i);
}

function renderSelection() {
    for (let i = 0; i < 81; i++) renderCell(i);
}

function updateStats() {
    const remaining = state.board.filter(v => v === 0).length;
    const filled = 81 - remaining;
    els.statSteps.textContent = String(filled);
    els.statBacktracks.textContent = '0';
    els.statFilled.textContent = String(filled);
    els.statRemaining.textContent = String(remaining);
}

function setActiveStep(n) {
    [1, 2, 3].forEach(i => {
        const el = $(`step-${i}`);
        if (el) el.classList.toggle('active', n === i);
    });
}

function clearLog() {
    els.logList.innerHTML = '';
}

function addLog(msg, type = '') {
    const entry = document.createElement('div');
    entry.className = `log-entry ${type}`.trim();
    entry.textContent = msg;
    els.logList.prepend(entry);
}

function setStatus(text, kind = '') {
    els.statusText.textContent = text;
    els.statusText.className = kind ? `status ${kind}` : 'status';
}

function initBoardFromFlat(flat, givenMask = null) {
    setBoard(flat, givenMask);
    clearLog();
    addLog('Đã nạp bảng mới', 'done');
    setStatus('Sẵn sàng', 'ok');
}

function initBoard(preset) {
    state.currentPreset = preset;
    initBoardFromFlat(PRESETS[preset]);
    document.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('selected', Number(b.dataset.preset) === preset));
}

function boardFlatTo2D(flat) {
    return flatTo2D(flat);
}

async function apiFetch(url, options = {}) {
    const res = await fetch(url, { cache: 'no-store', ...options });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && !data.error) data.error = `HTTP ${res.status}`;
    return data;
}

async function solveByGo(boardFlat) {
    return apiFetch('/api/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: boardFlatTo2D(boardFlat) })
    });
}

async function fetchRandomBoard(level = 'easy') {
    return apiFetch(`/api/random?level=${encodeURIComponent(level)}`);
}

function setSolving(v) {
    state.solving = v;
    document.querySelectorAll('button, input').forEach(el => {
        if (el.dataset.permanent === 'true') return;
        if (el.id === 'btn-random' || el.id === 'btn-instant' || el.id === 'btn-reset' || el.id === 'btn-solve' || el.dataset.preset || el.dataset.randomLevel) {
            el.disabled = v;
        }
    });
}

function validateBoard(flat) {
    const seenRow = Array.from({ length: 9 }, () => new Set());
    const seenCol = Array.from({ length: 9 }, () => new Set());
    const seenBox = Array.from({ length: 9 }, () => new Set());
    for (let i = 0; i < 81; i++) {
        const v = flat[i];
        if (v === 0) continue;
        const r = Math.floor(i / 9), c = i % 9, b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
        if (seenRow[r].has(v) || seenCol[c].has(v) || seenBox[b].has(v)) return false;
        seenRow[r].add(v); seenCol[c].add(v); seenBox[b].add(v);
    }
    return true;
}

function currentFlat() { return [...state.board]; }

function writeCellValue(i, v, fromSolve = false) {
    if (!fromSolve && state.given[i]) return;
    state.board[i] = v;
    if (v !== 0) state.notes[i].clear();
    renderCell(i);
    updateStats();
}

function insertDigit(v) {
    if (state.selected === null) return;
    if (!isEditable(state.selected)) return;
    writeCellValue(state.selected, v);
}

function clearSelected() { insertDigit(0); }

function toggleNote(v) {
    if (state.selected === null || !isEditable(state.selected) || state.board[state.selected] !== 0) return;
    const s = state.notes[state.selected];
    if (s.has(v)) s.delete(v); else s.add(v);
    renderCell(state.selected);
}

function moveSelection(dr, dc) {
    const r = Math.floor(state.selected / 9);
    const c = state.selected % 9;
    const nr = Math.max(0, Math.min(8, r + dr));
    const nc = Math.max(0, Math.min(8, c + dc));
    selectCell(nr * 9 + nc);
}

async function handleRandom() {
    if (state.solving) return;
    setSolving(true);
    setStatus('Đang tạo bảng ngẫu nhiên...', 'warn');
    setActiveStep(1);
    addLog('Đang tạo bảng ngẫu nhiên...', 'mrv');
    try {
        const result = await fetchRandomBoard(state.currentRandomLevel);
        if (result.success) {
            initBoardFromFlat(boardToFlat(result.board), boardToFlat(result.board).map(v => v !== 0));
            addLog(`Đã tạo bảng ngẫu nhiên (${result.level})`, 'done');
            setStatus('Đã tạo đề mới', 'ok');
        } else {
            addLog(result.error || 'Không tạo được bảng ngẫu nhiên', 'backtrack');
            setStatus('Tạo đề thất bại', 'err');
        }
    } catch (e) {
        addLog('Lỗi kết nối Go server', 'backtrack');
        setStatus('Mất kết nối backend', 'err');
    } finally {
        setActiveStep(null);
        setSolving(false);
    }
}

async function handleInstantSolve() {
    if (state.solving) return;
    const flat = currentFlat();
    if (!validateBoard(flat)) {
        addLog('Bảng hiện tại không hợp lệ', 'backtrack');
        setStatus('Bảng không hợp lệ', 'err');
        return;
    }
    setSolving(true);
    setStatus('Đang giải...', 'warn');
    setActiveStep(2);
    addLog('Đang gửi dữ liệu sang Go backend...', 'mrv');
    try {
        const result = await solveByGo(flat);
        if (result.success) {
            state.board = boardToFlat(result.board);
            state.given = state.given.map((g, i) => g || flat[i] !== 0);
            renderAll();
            updateStats();
            addLog('Đã giải bằng Go backend', 'done');
            setStatus('Đã giải xong', 'ok');
        } else {
            addLog(result.error || 'Không tìm được lời giải', 'backtrack');
            setStatus(result.error || 'Không tìm được lời giải', 'err');
        }
    } catch (e) {
        addLog('Lỗi kết nối Go server', 'backtrack');
        setStatus('Mất kết nối backend', 'err');
    } finally {
        setActiveStep(null);
        setSolving(false);
    }
}

function applyDigitShortcut(key) {
    if (key >= '1' && key <= '9') insertDigit(Number(key));
    if (key === '0' || key === 'Backspace' || key === 'Delete') clearSelected();
}

function bindEvents() {
    els.btnRandom.addEventListener('click', handleRandom);
    els.btnInstant.addEventListener('click', handleInstantSolve);
    els.btnReset.addEventListener('click', () => initBoard(state.currentPreset));
    els.btnSolve.addEventListener('click', handleInstantSolve);

    document.querySelectorAll('[data-preset]').forEach(btn => {
        btn.addEventListener('click', () => initBoard(Number(btn.dataset.preset)));
    });

    document.querySelectorAll('[data-random-level]').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('[data-random-level]').forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            state.currentRandomLevel = btn.dataset.randomLevel;
            addLog(`Độ khó random: ${state.currentRandomLevel}`, 'mrv');
        });
    });

    els.grid.addEventListener('contextmenu', e => {
        e.preventDefault();
        const cell = e.target.closest('.cell');
        if (!cell) return;
        selectCell(Number(cell.dataset.idx));
        toggleNote(1);
    });

    document.addEventListener('keydown', e => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === 'ArrowUp') { e.preventDefault(); moveSelection(-1, 0); return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); moveSelection(1, 0); return; }
        if (e.key === 'ArrowLeft') { e.preventDefault(); moveSelection(0, -1); return; }
        if (e.key === 'ArrowRight') { e.preventDefault(); moveSelection(0, 1); return; }
        applyDigitShortcut(e.key);
    });

    document.querySelectorAll('[data-digit]').forEach(btn => {
        btn.addEventListener('click', () => insertDigit(Number(btn.dataset.digit)));
    });

    document.querySelectorAll('[data-action="erase"]').forEach(btn => {
        btn.addEventListener('click', clearSelected);
    });
}

function mount() {
    els.grid = $('grid');
    els.btnRandom = $('btn-random');
    els.btnInstant = $('btn-instant');
    els.btnReset = $('btn-reset');
    els.btnSolve = $('btn-solve');
    els.logList = $('log-list');
    els.statSteps = $('stat-steps');
    els.statBacktracks = $('stat-backtracks');
    els.statFilled = $('stat-filled');
    els.statRemaining = $('stat-remaining');
    els.statusText = $('status-text');

    buildGrid();
    bindEvents();
    initBoard(0);
    addLog('Sudoku app đã sẵn sàng', 'done');
}

document.addEventListener('DOMContentLoaded', mount);