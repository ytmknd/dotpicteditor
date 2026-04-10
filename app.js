// ============================================================
// DOTPICTEDITOR - app.js
// ============================================================

'use strict';

// ---------- カラーパレットプリセット ----------
const PALETTES = {
  default: [
    '#000000','#ffffff','#ff0000','#00ff00','#0000ff','#ffff00','#ff00ff','#00ffff',
    '#ff8800','#8800ff','#00ff88','#ff0088','#0088ff','#88ff00','#888888','#444444',
    '#cc4444','#44cc44','#4444cc','#cccc44','#cc44cc','#44cccc','#ffaaaa','#aaffaa',
    '#aaaaff','#ffddaa','#aaffdd','#ddaaff','#ffd700','#c0c0c0','#a52a2a','#228b22',
  ],
  gameboy: [
    '#0f380f','#306230','#8bac0f','#9bbc0f',
    '#0f380f','#306230','#8bac0f','#9bbc0f',
    '#0f380f','#306230','#8bac0f','#9bbc0f',
    '#0f380f','#306230','#8bac0f','#9bbc0f',
    '#0f2a0f','#1a4a1a','#6b8c0f','#7b9c0f',
    '#0f380f','#306230','#8bac0f','#9bbc0f',
    '#0a300a','#2a5a2a','#7ba00f','#8bb00f',
    '#0f380f','#306230','#8bac0f','#9bbc0f',
  ],
  nes: [
    '#7c7c7c','#0000fc','#0000bc','#4428bc','#940084','#a80020','#a81000','#881400',
    '#503000','#007800','#006800','#005800','#004058','#000000','#000000','#000000',
    '#bcbcbc','#0078f8','#0058f8','#6844fc','#d800cc','#e40058','#f83800','#e45c10',
    '#ac7c00','#00b800','#00a800','#00a844','#008888','#000000','#000000','#000000',
  ],
  pico8: [
    '#000000','#1d2b53','#7e2553','#008751','#ab5236','#5f574f','#c2c3c7','#fff1e8',
    '#ff004d','#ffa300','#ffec27','#00e436','#29adff','#83769c','#ff77a8','#ffccaa',
    '#000000','#1d2b53','#7e2553','#008751','#ab5236','#5f574f','#c2c3c7','#fff1e8',
    '#ff004d','#ffa300','#ffec27','#00e436','#29adff','#83769c','#ff77a8','#ffccaa',
  ],
};

// ---------- ユーティリティ ----------
function hexToRgba(hex, alpha = 255) {
  const n = parseInt(hex.replace('#', ''), 16);
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff, a: alpha };
}
function rgbaToHex(r, g, b) {
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

// ============================================================
//  EditorState
// ============================================================
class EditorState {
  constructor() {
    this.canvasSize = 32;
    this.zoom = 8;
    this.tool = 'pencil';
    this.primaryColor = '#000000';
    this.secondaryColor = '#ffffff';
    this.opacity = 255;
    this.penSize = 1;
    this.showGrid = true;
    this.pixels = null;       // Uint8ClampedArray [r,g,b,a, ...]
    this.history = [];
    this.historyIndex = -1;
    this.maxHistory = 50;
  }

  init(size) {
    this.canvasSize = size;
    this.pixels = new Uint8ClampedArray(size * size * 4);
    // 透明で初期化
    this.history = [];
    this.historyIndex = -1;
    this.saveHistory();
  }

  getPixel(x, y) {
    if (x < 0 || y < 0 || x >= this.canvasSize || y >= this.canvasSize) return null;
    const i = (y * this.canvasSize + x) * 4;
    return { r: this.pixels[i], g: this.pixels[i+1], b: this.pixels[i+2], a: this.pixels[i+3] };
  }

  setPixel(x, y, r, g, b, a) {
    if (x < 0 || y < 0 || x >= this.canvasSize || y >= this.canvasSize) return;
    const i = (y * this.canvasSize + x) * 4;
    this.pixels[i]   = r;
    this.pixels[i+1] = g;
    this.pixels[i+2] = b;
    this.pixels[i+3] = a;
  }

  saveHistory() {
    // 現在位置より先の履歴を削除
    this.history = this.history.slice(0, this.historyIndex + 1);
    this.history.push(this.pixels.slice());
    if (this.history.length > this.maxHistory) this.history.shift();
    else this.historyIndex++;
  }

  undo() {
    if (this.historyIndex <= 0) return false;
    this.historyIndex--;
    this.pixels = this.history[this.historyIndex].slice();
    return true;
  }

  redo() {
    if (this.historyIndex >= this.history.length - 1) return false;
    this.historyIndex++;
    this.pixels = this.history[this.historyIndex].slice();
    return true;
  }

  canUndo() { return this.historyIndex > 0; }
  canRedo() { return this.historyIndex < this.history.length - 1; }
}

// ============================================================
//  DotPictEditor
// ============================================================
class DotPictEditor {
  constructor() {
    this.state = new EditorState();
    this._pendingModalAction = null;
    this._isDrawing = false;
    this._lastPixel = null;
    this._lineStart = null;
    this._rectStart = null;
    this._previewPixels = null; // ライン/矩形プレビュー用
    this._panOffset = { x: 0, y: 0 };
    this._isPanning = false;
    this._panStart = null;
    this._hasDrawn = false;      // ストローク中に実際にピクセルを描いたか
    this._selectedPaletteIndex = 0;

    this._bindElements();
    this._bindEvents();
    this._initEditor(32);
  }

  // ---------- DOM要素取得 ----------
  _bindElements() {
    this.bgCanvas      = document.getElementById('bg-canvas');
    this.mainCanvas    = document.getElementById('main-canvas');
    this.gridCanvas    = document.getElementById('grid-canvas');
    this.overlayCanvas = document.getElementById('overlay-canvas');
    this.previewCanvas = document.getElementById('preview-canvas');

    this.bgCtx      = this.bgCanvas.getContext('2d');
    this.mainCtx    = this.mainCanvas.getContext('2d', { willReadFrequently: true });
    this.gridCtx    = this.gridCanvas.getContext('2d');
    this.overlayCtx = this.overlayCanvas.getContext('2d');
    this.previewCtx = this.previewCanvas.getContext('2d');

    this.canvasSizeSelect   = document.getElementById('canvas-size-select');
    this.colorPickerPrimary = document.getElementById('color-picker-primary');
    this.colorHexDisplay    = document.getElementById('color-hex-display');
    this.colorPrimarySwatch = document.getElementById('color-primary-swatch');
    this.colorSecondarySwatch = document.getElementById('color-secondary-swatch');
    this.opacitySlider      = document.getElementById('opacity-slider');
    this.opacityValue       = document.getElementById('opacity-value');
    this.penSizeSlider      = document.getElementById('pen-size-slider');
    this.penSizeValue       = document.getElementById('pen-size-value');
    this.presetPalette      = document.getElementById('preset-palette');
    this.palettePresetSelect= document.getElementById('palette-preset-select');
    this.zoomLabel          = document.getElementById('zoom-label');
    this.infoSize           = document.getElementById('info-size');
    this.infoZoom           = document.getElementById('info-zoom');
    this.infoCoords         = document.getElementById('info-coords');
    this.modalOverlay       = document.getElementById('modal-overlay');
    this.modalTitle         = document.getElementById('modal-title');
    this.modalMessage       = document.getElementById('modal-message');
    this.fileLoadInput      = document.getElementById('file-load-input');
  }

  // ---------- イベントバインド ----------
  _bindEvents() {
    // ツールボタン
    document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
      btn.addEventListener('click', () => this._selectTool(btn.dataset.tool));
    });

    // ヘッダーボタン
    document.getElementById('btn-new').addEventListener('click', () => this._confirmAction(
      '新規作成', '現在の内容は失われます。続けますか？',
      () => this._initEditor(parseInt(this.canvasSizeSelect.value))
    ));
    document.getElementById('btn-save').addEventListener('click', () => this._saveProject());
    document.getElementById('btn-load').addEventListener('click', () => this.fileLoadInput.click());
    document.getElementById('btn-export-png').addEventListener('click', () => this._exportPng());
    this.fileLoadInput.addEventListener('change', e => this._loadProject(e));

    // キャンバスサイズ変更
    this.canvasSizeSelect.addEventListener('change', () => {
      this._confirmAction(
        'キャンバスサイズ変更',
        '現在の内容は失われます。続けますか？',
        () => this._initEditor(parseInt(this.canvasSizeSelect.value))
      );
    });

    // undo/redo
    document.getElementById('btn-undo').addEventListener('click', () => this._undo());
    document.getElementById('btn-redo').addEventListener('click', () => this._redo());

    // グリッド
    document.getElementById('btn-grid').addEventListener('click', e => {
      this.state.showGrid = !this.state.showGrid;
      e.currentTarget.dataset.active = this.state.showGrid ? 'true' : 'false';
      e.currentTarget.classList.toggle('active', this.state.showGrid);
      this._renderGrid();
    });

    // ズーム
    document.getElementById('btn-zoom-in').addEventListener('click', () => this._zoom(1));
    document.getElementById('btn-zoom-out').addEventListener('click', () => this._zoom(-1));
    document.getElementById('btn-zoom-reset').addEventListener('click', () => { this.state.zoom = this._defaultZoom(); this._resizeCanvases(); });

    // クリア
    document.getElementById('btn-clear').addEventListener('click', () => {
      this._confirmAction('クリア', 'キャンバスをクリアします。元に戻せません。', () => {
        this.state.pixels.fill(0);
        this.state.saveHistory();
        this._renderMain();
        this._renderPreview();
      });
    });

    // カラー
    this.colorPickerPrimary.addEventListener('input', e => {
      this.state.primaryColor = e.target.value;
      this._updateColorUI();
    });
    this.colorPrimarySwatch.addEventListener('click', () => this.colorPickerPrimary.click());
    this.colorSecondarySwatch.addEventListener('click', () => {
      // 前景・背景スワップ
      const tmp = this.state.primaryColor;
      this.state.primaryColor = this.state.secondaryColor;
      this.state.secondaryColor = tmp;
      this._updateColorUI();
    });

    // 不透明度
    this.opacitySlider.addEventListener('input', e => {
      this.state.opacity = parseInt(e.target.value);
      this.opacityValue.textContent = this.state.opacity;
    });

    // ペンサイズ
    this.penSizeSlider.addEventListener('input', e => {
      this.state.penSize = parseInt(e.target.value);
      this._updatePenSizeUI();
    });
    document.querySelectorAll('.size-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.state.penSize = parseInt(btn.dataset.size);
        this.penSizeSlider.value = this.state.penSize;
        this._updatePenSizeUI();
      });
    });

    // パレットプリセット
    this.palettePresetSelect.addEventListener('change', () => {
      this._buildPalette(this.palettePresetSelect.value);
    });

    // キャンバスマウスイベント
    this.mainCanvas.addEventListener('mousedown', e => this._onMouseDown(e));
    this.mainCanvas.addEventListener('mousemove', e => this._onMouseMove(e));
    this.mainCanvas.addEventListener('mouseleave', e => this._onMouseLeave(e));
    this.mainCanvas.addEventListener('wheel', e => this._onWheel(e), { passive: false });
    this.mainCanvas.addEventListener('contextmenu', e => e.preventDefault());

    // キャンバス外でのmouseup/mousemoveを捕捉（描画状態のスタック防止）
    window.addEventListener('mouseup', e => this._onMouseUp(e));
    window.addEventListener('mousemove', e => {
      if (this._isPanning) {
        const dx = e.clientX - this._panStart.x;
        const dy = e.clientY - this._panStart.y;
        const area = document.getElementById('canvas-area');
        area.scrollLeft -= dx;
        area.scrollTop  -= dy;
        this._panStart = { x: e.clientX, y: e.clientY };
      }
    });

    // キーボードショートカット
    document.addEventListener('keydown', e => this._onKeyDown(e));

    // モーダル
    document.getElementById('modal-cancel').addEventListener('click', () => this._closeModal());
    document.getElementById('modal-confirm').addEventListener('click', () => {
      const action = this._pendingModalAction;
      this._closeModal();
      if (action) action();
    });
  }

  // ---------- 初期化 ----------
  _initEditor(size) {
    this.state.init(size);
    this.state.zoom = this._defaultZoom();
    this._resizeCanvases();  // 内部で_renderAllを呼ぶ
    this._buildPalette(this.palettePresetSelect.value || 'default');
    this._updateColorUI();
    this._updateInfoUI();
  }

  _defaultZoom() {
    const area = document.getElementById('canvas-area');
    const maxW = area.clientWidth - 32;
    const maxH = area.clientHeight - 32;
    const s = this.state.canvasSize;
    const fit = Math.min(maxW / s, maxH / s);
    // 小さいキャンバスは整数倍、大きい画像は小数も許容
    if (fit >= 1) return Math.max(1, Math.min(32, Math.floor(fit)));
    return Math.max(0.1, parseFloat(fit.toFixed(3)));
  }

  // ---------- キャンバスリサイズ ----------
  _resizeCanvases() {
    const s = this.state.canvasSize;
    const z = this.state.zoom;
    const displayW = Math.round(s * z);
    const displayH = Math.round(s * z);

    // スクロール位置を中心基準で保持
    const area = document.getElementById('canvas-area');
    const oldCenterX = area.scrollLeft + area.clientWidth / 2;
    const oldCenterY = area.scrollTop  + area.clientHeight / 2;
    const oldScrollW = area.scrollWidth  || 1;
    const oldScrollH = area.scrollHeight || 1;
    const ratioX = oldScrollW  > area.clientWidth  ? oldCenterX / oldScrollW  : 0.5;
    const ratioY = oldScrollH > area.clientHeight ? oldCenterY / oldScrollH : 0.5;

    // Canvas要素の内部解像度は常にキャンバスサイズと同じ（1dot=1pixel）
    [this.bgCanvas, this.mainCanvas, this.gridCanvas, this.overlayCanvas].forEach(c => {
      c.width  = s;
      c.height = s;
      // CSS表示サイズでズーム表現
      c.style.width  = displayW + 'px';
      c.style.height = displayH + 'px';
      c.style.imageRendering = 'pixelated';
    });

    const container = document.getElementById('canvas-container');
    container.style.width  = displayW + 'px';
    container.style.height = displayH + 'px';

    // プレビュー
    this.previewCanvas.width  = s;
    this.previewCanvas.height = s;
    this.previewCanvas.style.width  = Math.min(160, s * 4) + 'px';
    this.previewCanvas.style.height = Math.min(160, s * 4) + 'px';
    this.previewCanvas.style.imageRendering = 'pixelated';

    this._updateInfoUI();
    this._renderAll();

    // スクロール位置を復元（中心維持）
    requestAnimationFrame(() => {
      const newCenterX = area.scrollWidth  * ratioX;
      const newCenterY = area.scrollHeight * ratioY;
      area.scrollLeft = newCenterX - area.clientWidth  / 2;
      area.scrollTop  = newCenterY - area.clientHeight / 2;
    });
  }

  // ---------- レンダリング ----------
  _renderAll() {
    this._renderBg();
    this._renderMain();
    this._renderGrid();
    this._renderPreview();
  }

  _renderBg() {
    const { bgCtx: ctx, bgCanvas: c } = this;
    const s = this.state.canvasSize;
    // 1dot=1pixelで市松模様のチェッカーボード
    const imgData = ctx.createImageData(s, s);
    const data = imgData.data;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const i = (y * s + x) * 4;
        const v = (x + y) % 2 === 0 ? 0x66 : 0x44;
        data[i] = v; data[i+1] = v; data[i+2] = v; data[i+3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  _renderMain() {
    const { mainCtx: ctx, mainCanvas: c, state } = this;
    const s = state.canvasSize;
    ctx.clearRect(0, 0, s, s);

    // 1dot=1pixelで描画、CSSスケーリングで拡大表示
    const imgData = ctx.createImageData(s, s);
    imgData.data.set(state.pixels);
    ctx.putImageData(imgData, 0, 0);
  }

  _renderGrid() {
    const { gridCtx: ctx, gridCanvas: c, state } = this;
    const s = state.canvasSize;
    const z = state.zoom;
    ctx.clearRect(0, 0, s, s);
    // グリッドはズーム4倍以上かつ解像度128以下のときのみ表示
    if (!state.showGrid || z < 4 || s > 128) return;

    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1 / z;  // CSS拡大後に1px程度に見える細線

    for (let x = 0; x <= s; x++) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, s);
      ctx.stroke();
    }
    for (let y = 0; y <= s; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(s, y);
      ctx.stroke();
    }

    // 4分割ガイドライン
    if (s >= 16) {
      const step = s / 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 2 / z;
      for (let x = step; x < s; x += step) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, s); ctx.stroke();
      }
      for (let y = step; y < s; y += step) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
      }
    }
  }

  _renderOverlay(pixels) {
    // ライン/矩形ツールのプレビュー
    const { overlayCtx: ctx, overlayCanvas: c, state } = this;
    const s = state.canvasSize;
    ctx.clearRect(0, 0, s, s);
    if (!pixels) return;

    for (const [px, py, r, g, b, a] of pixels) {
      if (px < 0 || py < 0 || px >= s || py >= s) continue;
      ctx.fillStyle = `rgba(${r},${g},${b},${a/255})`;
      ctx.fillRect(px, py, 1, 1);
    }
  }

  _renderPreview() {
    const { previewCtx: ctx, previewCanvas: c, state } = this;
    const s = state.canvasSize;

    // 1) 市松模様の背景を描画（透過ピクセルが透けて見える）
    ctx.clearRect(0, 0, s, s);
    const cell = Math.max(1, Math.floor(s / 16));
    for (let y = 0; y < s; y += cell) {
      for (let x = 0; x < s; x += cell) {
        ctx.fillStyle = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0 ? '#666' : '#444';
        ctx.fillRect(x, y, cell, cell);
      }
    }

    // 2) putImageDataはComposite無視で上書きするため一時canvasを経由してdrawImage合成
    const tmp = document.createElement('canvas');
    tmp.width = s; tmp.height = s;
    const tmpCtx = tmp.getContext('2d');
    const imgData = tmpCtx.createImageData(s, s);
    imgData.data.set(state.pixels);
    tmpCtx.putImageData(imgData, 0, 0);
    ctx.drawImage(tmp, 0, 0);
  }

  // ---------- ツール選択 ----------
  _selectTool(tool) {
    this.state.tool = tool;
    document.querySelectorAll('.tool-btn[data-tool]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });
  }

  // ---------- マウス座標変換 ----------
  _canvasPos(e) {
    const rect = this.mainCanvas.getBoundingClientRect();
    const s = this.state.canvasSize;
    // getBoundingClientRectはCSS表示サイズを返すので、そこからピクセル座標に変換
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    return {
      px: Math.floor(mx / rect.width  * s),
      py: Math.floor(my / rect.height * s),
    };
  }

  // ---------- 描画色取得 ----------
  _getDrawColor(isRight = false) {
    const hex = isRight ? this.state.secondaryColor : this.state.primaryColor;
    return hexToRgba(hex, this.state.opacity);
  }

  // ---------- マウスイベント ----------
  _onMouseDown(e) {
    e.preventDefault();
    const { px, py } = this._canvasPos(e);
    const isRight = e.button === 2;
    const tool = this.state.tool;

    if (e.button === 1) {
      // 中ボタン: パン開始
      this._isPanning = true;
      this._panStart = { x: e.clientX, y: e.clientY };
      return;
    }

    this._isDrawing = true;
    this._lastPixel = { px, py };

    if (tool === 'pencil' || tool === 'eraser') {
      this._hasDrawn = true;
      this._drawStroke(px, py, isRight);
    } else if (tool === 'fill') {
      const col = isRight
        ? hexToRgba(this.state.secondaryColor, this.state.opacity)
        : hexToRgba(this.state.primaryColor, this.state.opacity);
      this._floodFill(px, py, col);
      this.state.saveHistory();
      this._renderMain();
      this._renderPreview();
    } else if (tool === 'eyedropper') {
      this._pickColor(px, py);
      this._isDrawing = false;
    } else if (tool === 'line' || tool === 'rect' || tool === 'rect-fill') {
      this._lineStart = { px, py };
      this._rectStart = { px, py };
    }
  }

  _onMouseMove(e) {
    const { px, py } = this._canvasPos(e);
    this.infoCoords.textContent = `${px}, ${py}`;

    if (this._isPanning) {
      const dx = e.clientX - this._panStart.x;
      const dy = e.clientY - this._panStart.y;
      const area = document.getElementById('canvas-area');
      area.scrollLeft -= dx;
      area.scrollTop  -= dy;
      this._panStart = { x: e.clientX, y: e.clientY };
      return;
    }

    if (!this._isDrawing) return;
    const isRight = e.buttons === 2;
    const tool = this.state.tool;

    if (tool === 'pencil' || tool === 'eraser') {
      const last = this._lastPixel;
      if (last && (last.px !== px || last.py !== py)) {
        // Bresenham補間で中間ピクセルをすべてデータ書き込みしてから1回レンダリング
        this._bresenham(last.px, last.py, px, py, (x, y) => this._applyStroke(x, y, isRight));
        this._renderMain();
        this._renderPreview();
      }
      this._lastPixel = { px, py };
    } else if (tool === 'line') {
      const { px: sx, py: sy } = this._lineStart;
      const pts = this._getLinePixels(sx, sy, px, py);
      const col = isRight
        ? hexToRgba(this.state.secondaryColor, this.state.opacity)
        : hexToRgba(this.state.primaryColor, this.state.opacity);
      this._renderOverlay(pts.map(([x,y]) => [x, y, col.r, col.g, col.b, col.a]));
    } else if (tool === 'rect' || tool === 'rect-fill') {
      const { px: sx, py: sy } = this._rectStart;
      const pts = this._getRectPixels(sx, sy, px, py, tool === 'rect-fill');
      const col = isRight
        ? hexToRgba(this.state.secondaryColor, this.state.opacity)
        : hexToRgba(this.state.primaryColor, this.state.opacity);
      this._renderOverlay(pts.map(([x,y]) => [x, y, col.r, col.g, col.b, col.a]));
    }
  }

  _onMouseUp(e) {
    if (this._isPanning) { this._isPanning = false; return; }
    if (!this._isDrawing) return;

    const { px, py } = this._canvasPos(e);
    const isRight = e.button === 2;
    const tool = this.state.tool;

    if (tool === 'line') {
      const { px: sx, py: sy } = this._lineStart;
      const pts = this._getLinePixels(sx, sy, px, py);
      const col = isRight
        ? hexToRgba(this.state.secondaryColor, this.state.opacity)
        : hexToRgba(this.state.primaryColor, this.state.opacity);
      pts.forEach(([x, y]) => this.state.setPixel(x, y, col.r, col.g, col.b, col.a));
      this._renderOverlay(null);
      this.state.saveHistory();
      this._renderMain();
      this._renderPreview();
    } else if (tool === 'rect' || tool === 'rect-fill') {
      const { px: sx, py: sy } = this._rectStart;
      const pts = this._getRectPixels(sx, sy, px, py, tool === 'rect-fill');
      const col = isRight
        ? hexToRgba(this.state.secondaryColor, this.state.opacity)
        : hexToRgba(this.state.primaryColor, this.state.opacity);
      pts.forEach(([x, y]) => this.state.setPixel(x, y, col.r, col.g, col.b, col.a));
      this._renderOverlay(null);
      this.state.saveHistory();
      this._renderMain();
      this._renderPreview();
    } else if (tool === 'pencil' || tool === 'eraser') {
      if (this._hasDrawn) this.state.saveHistory();
    }

    this._isDrawing = false;
    this._lastPixel = null;
    this._lineStart = null;
    this._rectStart = null;
    this._hasDrawn = false;
  }

  _onMouseLeave(e) {
    this.infoCoords.textContent = '-';
    // ペン/消しゴムはキャンバス外に出たらストロークを確定（実際に描画した場合のみ）
    if (this._isDrawing && (this.state.tool === 'pencil' || this.state.tool === 'eraser')) {
      if (this._hasDrawn) this.state.saveHistory();
      this._isDrawing = false;
      this._lastPixel = null;
      this._hasDrawn = false;
    }
    this._renderOverlay(null);
  }

  _onWheel(e) {
    e.preventDefault();
    this._zoom(e.deltaY < 0 ? 1 : -1);
  }

  // ---------- 描画操作 ----------
  // ピクセルデータのみ書き込む（レンダリングしない）
  _applyStroke(px, py, isRight) {
    const tool = this.state.tool;
    const s = this.state.penSize;
    const half = Math.floor(s / 2);
    const col = (tool !== 'eraser')
      ? (isRight
          ? hexToRgba(this.state.secondaryColor, this.state.opacity)
          : hexToRgba(this.state.primaryColor, this.state.opacity))
      : null;

    for (let dy = -half; dy < s - half; dy++) {
      for (let dx = -half; dx < s - half; dx++) {
        const x = px + dx, y = py + dy;
        if (tool === 'eraser') {
          this.state.setPixel(x, y, 0, 0, 0, 0);
        } else {
          this.state.setPixel(x, y, col.r, col.g, col.b, col.a);
        }
      }
    }
  }

  // データ書き込み＋レンダリング（単発クリック用）
  _drawStroke(px, py, isRight) {
    this._applyStroke(px, py, isRight);
    this._renderMain();
    this._renderPreview();
  }

  // Bresenham直線補間
  _bresenham(x0, y0, x1, y1, cb) {
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    while (true) {
      cb(x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx)  { err += dx; y0 += sy; }
    }
  }

  _getLinePixels(x0, y0, x1, y1) {
    const pts = [];
    this._bresenham(x0, y0, x1, y1, (x, y) => pts.push([x, y]));
    return pts;
  }

  _getRectPixels(x0, y0, x1, y1, fill) {
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    const pts = [];
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (fill || x === minX || x === maxX || y === minY || y === maxY) {
          pts.push([x, y]);
        }
      }
    }
    return pts;
  }

  // 塗りつぶし (flood fill)
  _floodFill(px, py, col) {
    const { state } = this;
    const s = state.canvasSize;
    const target = state.getPixel(px, py);
    if (!target) return;

    // 同色なら何もしない
    if (target.r === col.r && target.g === col.g && target.b === col.b && target.a === col.a) return;

    const tr = target.r, tg = target.g, tb = target.b, ta = target.a;
    const stack = [[px, py]];
    const visited = new Uint8Array(s * s);

    while (stack.length) {
      const [x, y] = stack.pop();
      if (x < 0 || x >= s || y < 0 || y >= s) continue;
      const idx = y * s + x;
      if (visited[idx]) continue;
      const p = state.getPixel(x, y);
      if (!p || p.r !== tr || p.g !== tg || p.b !== tb || p.a !== ta) continue;
      visited[idx] = 1;
      state.setPixel(x, y, col.r, col.g, col.b, col.a);
      stack.push([x+1, y], [x-1, y], [x, y+1], [x, y-1]);
    }
  }

  // スポイト
  _pickColor(px, py) {
    const col = this.state.getPixel(px, py);
    if (!col || col.a === 0) return;
    this.state.primaryColor = rgbaToHex(col.r, col.g, col.b);
    this.state.opacity = col.a;
    this._updateColorUI();
  }

  // ---------- ズーム ----------
  _zoom(dir) {
    // ズームレベル一覧（canvasSizeが大きい場合の小数も含む）
    const smallZooms = [0.1, 0.15, 0.2, 0.25, 0.35, 0.5, 0.75];
    const baseZooms = [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24, 32];
    const zooms = [...smallZooms, ...baseZooms];
    const cur = this.state.zoom;

    // 現在値に最も近いインデックスを探す
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < zooms.length; i++) {
      const d = Math.abs(zooms[i] - cur);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }

    let nidx = bestIdx + dir;
    nidx = clamp(nidx, 0, zooms.length - 1);
    this.state.zoom = zooms[nidx];
    this._resizeCanvases();
  }

  // ---------- Undo/Redo ----------
  _undo() {
    if (this.state.undo()) {
      this._renderMain();
      this._renderPreview();
    }
  }
  _redo() {
    if (this.state.redo()) {
      this._renderMain();
      this._renderPreview();
    }
  }

  // ---------- キーボードショートカット ----------
  _onKeyDown(e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const key = e.key.toLowerCase();

    if ((e.ctrlKey || e.metaKey) && key === 'z') { e.preventDefault(); if (e.shiftKey) this._redo(); else this._undo(); return; }
    if ((e.ctrlKey || e.metaKey) && key === 'y') { e.preventDefault(); this._redo(); return; }
    if ((e.ctrlKey || e.metaKey) && key === 's') { e.preventDefault(); this._saveProject(); return; }

    const TOOL_KEYS = { p: 'pencil', e: 'eraser', f: 'fill', i: 'eyedropper', l: 'line', r: 'rect', t: 'rect-fill' };
    if (TOOL_KEYS[key]) { this._selectTool(TOOL_KEYS[key]); return; }

    if (key === 'g') { document.getElementById('btn-grid').click(); return; }
    if (key === '+' || key === '=') { this._zoom(1); return; }
    if (key === '-') { this._zoom(-1); return; }
    if (key === 'z' && !e.ctrlKey && !e.metaKey) { this._undo(); return; }
    if (key === 'y' && !e.ctrlKey && !e.metaKey) { this._redo(); return; }
  }

  // ---------- カラーUI ----------
  _updateColorUI() {
    const { primaryColor, secondaryColor, opacity } = this.state;
    this.colorPrimarySwatch.style.background = primaryColor;
    this.colorSecondarySwatch.style.background = secondaryColor;
    this.colorPickerPrimary.value = primaryColor;
    this.colorHexDisplay.textContent = primaryColor.toUpperCase();
    this.opacitySlider.value = opacity;
    this.opacityValue.textContent = opacity;
  }

  _updatePenSizeUI() {
    const s = this.state.penSize;
    this.penSizeValue.textContent = s + 'px';
    document.querySelectorAll('.size-btn').forEach(btn => {
      btn.classList.toggle('active', parseInt(btn.dataset.size) === s);
    });
  }

  // ---------- 情報UI ----------
  _updateInfoUI() {
    const s = this.state.canvasSize;
    const z = this.state.zoom;
    this.infoSize.textContent = `${s} × ${s}`;
    const pct = Math.round(z * 100);
    this.infoZoom.textContent = `${pct}%`;
    this.zoomLabel.textContent = z >= 1 ? `×${z}` : `×${z.toFixed(2)}`;
    document.getElementById('info-zoom').textContent = `${pct}%`;
  }

  // ---------- パレット構築 ----------
  _buildPalette(name) {
    const colors = PALETTES[name] || PALETTES.default;
    this.presetPalette.innerHTML = '';
    colors.forEach((hex, i) => {
      const cell = document.createElement('div');
      cell.className = 'palette-cell' + (i === this._selectedPaletteIndex ? ' selected' : '');
      cell.style.background = hex;
      cell.title = hex;
      cell.addEventListener('click', () => {
        this.state.primaryColor = hex;
        this._updateColorUI();
        this._selectedPaletteIndex = i;
        document.querySelectorAll('.palette-cell').forEach((c, j) => c.classList.toggle('selected', j === i));
      });
      cell.addEventListener('contextmenu', e => {
        e.preventDefault();
        this.state.secondaryColor = hex;
        this._updateColorUI();
      });
      this.presetPalette.appendChild(cell);
    });
  }

  // ---------- 保存/読込 ----------
  _saveProject() {
    const data = {
      version: 1,
      size: this.state.canvasSize,
      pixels: Array.from(this.state.pixels),
    };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'dotpict.dotpict';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  _loadProject(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (file.type === 'image/png' || file.name.toLowerCase().endsWith('.png')) {
      this._loadPng(file);
    } else {
      this._loadDotpict(file);
    }
    e.target.value = '';
  }

  _loadDotpict(file) {
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const data = JSON.parse(ev.target.result);
        this.state.init(data.size);
        this.state.pixels.set(data.pixels);
        this.state.saveHistory();

        // 標準外サイズの場合、セレクトにオプションを追加
        const knownSizes = [16, 32, 48, 64, 128, 256];
        if (!knownSizes.includes(data.size)) {
          let opt = this.canvasSizeSelect.querySelector(`option[value="${data.size}"]`);
          if (!opt) {
            opt = document.createElement('option');
            opt.value = String(data.size);
            opt.textContent = `${data.size} × ${data.size}`;
            this.canvasSizeSelect.appendChild(opt);
          }
        }

        this.canvasSizeSelect.value = String(data.size);
        this.state.zoom = this._defaultZoom();
        this._resizeCanvases();
      } catch {
        alert('ファイルの読み込みに失敗しました。');
      }
    };
    reader.readAsText(file);
  }

  _loadPng(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);

      const w = img.naturalWidth;
      const h = img.naturalHeight;

      // 正方形でなければ警告（続行可能）
      if (w !== h) {
        if (!confirm(`画像サイズが ${w}×${h} です。\n正方形でないため、${Math.min(w,h)}×${Math.min(w,h)} にクロップして読み込みます。\n続けますか？`)) return;
      }

      const size = Math.min(w, h);

      // キャンバスサイズ選択肢に追加（標準外サイズの場合）
      const knownSizes = [16, 32, 48, 64, 128, 256];
      if (!knownSizes.includes(size)) {
        // ダイナミックにoption追加
        let opt = this.canvasSizeSelect.querySelector(`option[value="${size}"]`);
        if (!opt) {
          opt = document.createElement('option');
          opt.value = String(size);
          opt.textContent = `${size} × ${size}`;
          this.canvasSizeSelect.appendChild(opt);
        }
      }

      // 一時キャンバスで描画しピクセル取得
      const tmp = document.createElement('canvas');
      tmp.width = size; tmp.height = size;
      const ctx = tmp.getContext('2d');
      ctx.drawImage(img, 0, 0, size, size, 0, 0, size, size);
      const imgData = ctx.getImageData(0, 0, size, size);

      this.state.init(size);
      this.state.pixels.set(imgData.data);
      this.state.saveHistory();
      this.canvasSizeSelect.value = String(size);
      this.state.zoom = this._defaultZoom();
      this._resizeCanvases();  // 内部で_renderAllを呼ぶ
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      alert('PNGの読み込みに失敗しました。');
    };
    img.src = url;
  }

  // ---------- PNG書き出し ----------
  _exportPng() {
    const s = this.state.canvasSize;
    const tmp = document.createElement('canvas');
    tmp.width = s; tmp.height = s;
    const ctx = tmp.getContext('2d');
    const imgData = ctx.createImageData(s, s);
    imgData.data.set(this.state.pixels);
    ctx.putImageData(imgData, 0, 0);
    const a = document.createElement('a');
    a.href = tmp.toDataURL('image/png');
    a.download = 'dotpict.png';
    a.click();
  }

  // ---------- 確認ダイアログ ----------
  _confirmAction(title, message, action) {
    this.modalTitle.textContent = title;
    this.modalMessage.textContent = message;
    this._pendingModalAction = action;
    this.modalOverlay.classList.remove('hidden');
  }

  _closeModal() {
    this.modalOverlay.classList.add('hidden');
    this._pendingModalAction = null;
  }
}

// ============================================================
//  起動
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  window.editor = new DotPictEditor();
});
