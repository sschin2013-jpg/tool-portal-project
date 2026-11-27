// Function grapher: reads a formula, draws its graph on a canvas, and lets the visitor
// zoom and move the view (buttons, mouse wheel, pinch, drag, keyboard).
(function () {
  "use strict";

  var canvas = document.getElementById("graph");
  var ctx = canvas.getContext("2d");
  var form = document.getElementById("formula-form");
  var input = document.getElementById("formula");
  var errorEl = document.getElementById("error");
  var noteEl = document.getElementById("note");

  var MIN_SCALE = 0.01; // pixels per unit (most zoomed out)
  var MAX_SCALE = 1e6; // pixels per unit (most zoomed in)
  var BUTTON_ZOOM = 1.25;

  var fn = null; // the current formula as a function of x
  var view = null; // { cx, cy, scale }: world point at the canvas center, and pixels per unit
  var width = 0; // canvas size in CSS pixels
  var height = 0;

  // ---------- view (zoom and move) ----------

  function resetView() {
    view = { cx: 0, cy: 0, scale: Math.min(width, height) / 20 }; // about -10 to 10 on the short side
  }

  function clamp(value, low, high) {
    return Math.max(low, Math.min(high, value));
  }

  // Zoom by "factor", keeping the point under (sx, sy) in place.
  function zoomAt(factor, sx, sy) {
    var newScale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE);
    var wx = view.cx + (sx - width / 2) / view.scale;
    var wy = view.cy - (sy - height / 2) / view.scale;
    view.scale = newScale;
    view.cx = wx - (sx - width / 2) / view.scale;
    view.cy = wy + (sy - height / 2) / view.scale;
  }

  function panBy(dx, dy) {
    view.cx -= dx / view.scale;
    view.cy += dy / view.scale;
  }

  // ---------- drawing ----------

  function readColors() {
    var style = getComputedStyle(document.documentElement);
    function get(name) {
      return style.getPropertyValue(name).trim();
    }
    return {
      bg: get("--bg"),
      text: get("--text"),
      muted: get("--text-muted"),
      grid: get("--border"),
      curve: get("--link")
    };
  }

  // Pick a tidy grid spacing (1, 2, 5, 10, ...) of roughly 80 pixels.
  function niceStep(target) {
    var power = Math.pow(10, Math.floor(Math.log10(target)));
    var f = target / power;
    var n = f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10;
    return n * power;
  }

  function formatNumber(value, step) {
    if (Math.abs(value) < step * 1e-9) return "0";
    if (Math.abs(value) >= 1e6 || step < 1e-4) {
      return value.toExponential(2).replace(/\.?0+e/, "e");
    }
    var decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
    return value.toFixed(decimals);
  }

  function drawLabel(text, x, y, align, colors) {
    ctx.textAlign = align;
    ctx.lineWidth = 3;
    ctx.strokeStyle = colors.bg; // a halo so labels stay readable over grid lines
    ctx.strokeText(text, x, y);
    ctx.fillStyle = colors.muted;
    ctx.fillText(text, x, y);
  }

  function drawGrid(colors) {
    var scale = view.scale;
    var step = niceStep(80 / scale);
    var left = view.cx - width / 2 / scale;
    var right = view.cx + width / 2 / scale;
    var top = view.cy + height / 2 / scale;
    var bottom = view.cy - height / 2 / scale;
    var originX = width / 2 - view.cx * scale;
    var originY = height / 2 + view.cy * scale;
    var k;

    ctx.font = "12px system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
    ctx.textBaseline = "alphabetic";

    // grid lines
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors.grid;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    for (k = Math.ceil(left / step); k <= Math.floor(right / step); k++) {
      var gx = Math.round(width / 2 + (k * step - view.cx) * scale) + 0.5;
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, height);
    }
    for (k = Math.ceil(bottom / step); k <= Math.floor(top / step); k++) {
      var gy = Math.round(height / 2 - (k * step - view.cy) * scale) + 0.5;
      ctx.moveTo(0, gy);
      ctx.lineTo(width, gy);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;

    // axes
    ctx.lineWidth = 2;
    ctx.strokeStyle = colors.text;
    ctx.beginPath();
    if (originX >= 0 && originX <= width) {
      ctx.moveTo(Math.round(originX), 0);
      ctx.lineTo(Math.round(originX), height);
    }
    if (originY >= 0 && originY <= height) {
      ctx.moveTo(0, Math.round(originY));
      ctx.lineTo(width, Math.round(originY));
    }
    ctx.stroke();

    // number labels (they stay at the edge of the view when an axis is off screen)
    var labelY = clamp(originY + 15, 15, height - 5);
    var labelX = clamp(originX - 6, 36, width - 4);
    for (k = Math.ceil(left / step); k <= Math.floor(right / step); k++) {
      if (k === 0) continue;
      var lx = width / 2 + (k * step - view.cx) * scale;
      if (lx < 16 || lx > width - 16) continue; // would be cut off at the edge
      drawLabel(formatNumber(k * step, step), lx, labelY, "center", colors);
    }
    for (k = Math.ceil(bottom / step); k <= Math.floor(top / step); k++) {
      if (k === 0) continue;
      var ly = height / 2 - (k * step - view.cy) * scale;
      if (ly < 12 || ly > height - 10) continue; // would be cut off at the edge
      drawLabel(formatNumber(k * step, step), labelX, ly + 4, "right", colors);
    }
    if (originX >= 0 && originX <= width && originY >= 0 && originY <= height) {
      drawLabel("0", originX - 6, originY + 15, "right", colors);
    }
  }

  // Draw the curve one pixel column at a time. Returns how many points had a real value
  // and how many of those were inside the view.
  function drawCurve(colors) {
    var counts = { real: 0, visible: 0 };
    var FAR = 20000; // keep coordinates sane for huge values
    var penDown = false;
    var prevY = 0;

    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.strokeStyle = colors.curve;
    ctx.beginPath();
    for (var px = 0; px <= width; px++) {
      var x = view.cx + (px - width / 2) / view.scale;
      var y = fn(x);
      if (typeof y !== "number" || !isFinite(y)) {
        penDown = false; // no real value here: leave a gap
        continue;
      }
      counts.real++;
      var py = height / 2 - (y - view.cy) * view.scale;
      if (py >= 0 && py <= height) counts.visible++;

      // A jump from far above the view to far below (or the reverse), like 1/x at 0
      // or tan(x) at pi/2, is a break in the graph, not a line.
      if (penDown && ((prevY < 0 && py > height) || (prevY > height && py < 0))) {
        penDown = false;
      }
      var drawY = clamp(py, -FAR, FAR);
      if (penDown) {
        ctx.lineTo(px, drawY);
      } else {
        ctx.moveTo(px, drawY);
        penDown = true;
      }
      prevY = py;
    }
    ctx.stroke();
    return counts;
  }

  function setNote(text) {
    if (noteEl.textContent !== text) noteEl.textContent = text;
  }

  function draw() {
    if (!view || width === 0) return;
    var colors = readColors();
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, width, height);
    drawGrid(colors);

    if (!fn) {
      setNote("");
      return;
    }
    var counts = drawCurve(colors);
    if (counts.real === 0) {
      setNote(
        "This formula doesn't give a real number anywhere in view. " +
        "For example, it may divide by zero or take the square root of a negative number."
      );
    } else if (counts.visible === 0) {
      setNote("The graph is outside this view. Try Reset view or zoom out.");
    } else {
      setNote("");
    }
  }

  function resize() {
    var rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    var ratio = window.devicePixelRatio || 1;
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (!view) resetView();
    draw();
  }

  // ---------- formula input ----------

  function applyFormula() {
    var result = window.Expression.parse(input.value);
    if (!result.ok) {
      // Keep the previous graph on screen and explain what is wrong.
      errorEl.textContent = result.message;
      input.setAttribute("aria-invalid", "true");
      return;
    }
    errorEl.textContent = "";
    input.removeAttribute("aria-invalid");
    fn = result.fn;
    draw();
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    applyFormula();
  });

  var exampleButtons = document.querySelectorAll("[data-formula]");
  Array.prototype.forEach.call(exampleButtons, function (button) {
    button.addEventListener("click", function () {
      input.value = button.getAttribute("data-formula");
      applyFormula();
    });
  });

  // ---------- zoom buttons ----------

  document.getElementById("zoom-in").addEventListener("click", function () {
    zoomAt(BUTTON_ZOOM, width / 2, height / 2);
    draw();
  });
  document.getElementById("zoom-out").addEventListener("click", function () {
    zoomAt(1 / BUTTON_ZOOM, width / 2, height / 2);
    draw();
  });
  document.getElementById("reset-view").addEventListener("click", function () {
    resetView();
    draw();
  });

  // ---------- mouse, touch and keyboard on the graph ----------

  var pointers = {}; // pointer id -> { x, y } for fingers or the mouse currently pressed

  function localPoint(event) {
    var rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function pointerList() {
    return Object.keys(pointers).map(function (id) {
      return pointers[id];
    });
  }

  canvas.addEventListener("pointerdown", function (event) {
    canvas.setPointerCapture(event.pointerId);
    pointers[event.pointerId] = localPoint(event);
    canvas.classList.add("dragging");
  });

  canvas.addEventListener("pointermove", function (event) {
    if (!pointers[event.pointerId]) return;
    var before = pointerList().map(function (p) {
      return { x: p.x, y: p.y };
    });
    var now = localPoint(event);
    pointers[event.pointerId] = now;
    var after = pointerList();

    if (after.length === 1) {
      panBy(now.x - before[0].x, now.y - before[0].y);
    } else if (after.length === 2) {
      // Two fingers: move with their midpoint and zoom with their distance.
      var mid0 = { x: (before[0].x + before[1].x) / 2, y: (before[0].y + before[1].y) / 2 };
      var mid1 = { x: (after[0].x + after[1].x) / 2, y: (after[0].y + after[1].y) / 2 };
      var dist0 = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y);
      var dist1 = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
      panBy(mid1.x - mid0.x, mid1.y - mid0.y);
      if (dist0 > 0) zoomAt(dist1 / dist0, mid1.x, mid1.y);
    }
    draw();
  });

  function endPointer(event) {
    delete pointers[event.pointerId];
    if (Object.keys(pointers).length === 0) canvas.classList.remove("dragging");
  }
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);

  canvas.addEventListener(
    "wheel",
    function (event) {
      event.preventDefault(); // zoom the graph instead of scrolling the page
      var lines = event.deltaMode === 1 ? 33 : 1;
      var point = localPoint(event);
      zoomAt(Math.exp(-event.deltaY * lines * 0.0015), point.x, point.y);
      draw();
    },
    { passive: false }
  );

  // Keyboard: arrow keys move, + and - zoom, 0 resets.
  canvas.addEventListener("keydown", function (event) {
    var handled = true;
    switch (event.key) {
      case "ArrowLeft":
        panBy(50, 0);
        break;
      case "ArrowRight":
        panBy(-50, 0);
        break;
      case "ArrowUp":
        panBy(0, 50);
        break;
      case "ArrowDown":
        panBy(0, -50);
        break;
      case "+":
      case "=":
        zoomAt(BUTTON_ZOOM, width / 2, height / 2);
        break;
      case "-":
      case "_":
        zoomAt(1 / BUTTON_ZOOM, width / 2, height / 2);
        break;
      case "0":
        resetView();
        break;
      default:
        handled = false;
    }
    if (handled) {
      event.preventDefault();
      draw();
    }
  });

  // ---------- keep the drawing up to date ----------

  if (window.ResizeObserver) {
    new ResizeObserver(resize).observe(canvas);
  } else {
    window.addEventListener("resize", resize);
  }

  // Redraw with the new colors when the theme is switched.
  new MutationObserver(draw).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"]
  });

  resize();
  applyFormula();
})();
