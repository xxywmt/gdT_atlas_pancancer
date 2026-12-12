(function () {
  "use strict";
  const D = window.GDT_PORTAL_DATA;
  if (!D) {
    document.body.innerHTML = "<p style='padding:24px;font-family:sans-serif;'>Error: data/portal_data.js failed to load.</p>";
    return;
  }

  const tip = document.getElementById("tooltip");
  function showTip(evt, html) {
    tip.innerHTML = html;
    tip.style.display = "block";
    const x = Math.min(evt.clientX + 14, window.innerWidth - tip.offsetWidth - 12);
    const y = Math.min(evt.clientY + 14, window.innerHeight - tip.offsetHeight - 12);
    tip.style.left = Math.max(8, x) + "px";
    tip.style.top = Math.max(8, y) + "px";
  }
  function hideTip() { tip.style.display = "none"; }

  const fmtP = (p) => {
    if (p == null || !isFinite(p)) return "NA";
    if (p < 1e-3) {
      const e = Math.floor(Math.log10(p));
      const m = p / Math.pow(10, e);
      return `${m.toFixed(1)}×10<sup>${e}</sup>`;
    }
    return p < 0.01 ? p.toFixed(4) : p.toFixed(3);
  };

  // Decode base64 uint8 overlay cache
  const ovCache = {};
  function getOverlayArr(gene) {
    if (ovCache[gene]) return ovCache[gene];
    const obj = D.overlays[gene];
    if (!obj) return null;
    const bin = atob(obj.b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    ovCache[gene] = { arr, vmax: obj.vmax };
    return ovCache[gene];
  }

  function exprColor(t) {
    t = Math.max(0, Math.min(1, t));
    if (t < 0.02) return "#e3e8ee";
    const stops = [
      [0.0, [230, 235, 240]],
      [0.35, [244, 184, 152]],
      [0.72, [217, 83, 56]],
      [1.0, [127, 18, 21]],
    ];
    for (let i = 0; i < stops.length - 1; i++) {
      const [t0, c0] = stops[i], [t1, c1] = stops[i + 1];
      if (t >= t0 && t <= t1) {
        const u = (t - t0) / (t1 - t0);
        const r = Math.round(c0[0] + u * (c1[0] - c0[0]));
        const g = Math.round(c0[1] + u * (c1[1] - c0[1]));
        const b = Math.round(c0[2] + u * (c1[2] - c0[2]));
        return `rgb(${r},${g},${b})`;
      }
    }
    return "#7f1215";
  }

  function zColor(z) {
    const t = Math.max(-2.2, Math.min(2.2, z)) / 2.2;
    if (t >= 0) {
      const r = Math.round(244 - t * (244 - 180));
      const g = Math.round(245 - t * (245 - 42));
      const b = Math.round(247 - t * (247 - 36));
      return `rgb(${r},${g},${b})`;
    } else {
      const u = -t;
      const r = Math.round(244 - u * (244 - 36));
      const g = Math.round(245 - u * (245 - 92));
      const b = Math.round(247 - u * (247 - 150));
      return `rgb(${r},${g},${b})`;
    }
  }

  // Tab switching
  function switchTab(id) {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + id));
    if (id === "atlas") renderTSNE();
    if (id === "genes") { renderDotplot(); renderTissueGene(); renderTF(); renderOrganStack(); }
    if (id === "clinical") { renderSurvForest(); renderBulkICB(); renderScicbZ(); renderTmeAuc(); }
    if (id === "spatial") { renderSpatialCN(); renderSpatialInterface(); renderTrajBranch(); }
    if (id === "tools") { renderCalculator(); renderCodePane(); }
    if (id === "summary") { renderSubtypeTable(); }
  }
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  document.getElementById("openSummaryTopBtn").addEventListener("click", () => switchTab("summary"));

  // =========================================================================
  // TAB 1: EXPLORE (Broad Single Cell Portal 3-column workbench)
  // =========================================================================
  const TISSUE_COLORS = ["#13725F", "#4F82A1", "#7C64A6", "#C84646", "#D98A2B", "#94a3b8"];
  const TISSUE_NAMES  = ["Blood", "Normal", "Adjacent", "Tumor", "Metastasis", "Other"];
  const ORGAN_COLORS  = [
    "#c84b31", "#2e7d6b", "#2b6cb0", "#d97706", "#7c64a6", "#009b85", "#e07a5f",
    "#6e5a9b", "#52a675", "#3c6e9c", "#8a7e72", "#d9a441", "#9b3b6b", "#4f8a8b", "#5b8ec9", "#cbd5e1"
  ];

  let colorMode = "subtype";
  let selectedSubtype = "S01";
  let isolatedSubtype = null;
  let isolatedTissue = null;
  let isolatedOrgan = null;
  let overlayGene = "HSPA1A";
  let ptSize = 2.0;
  let showLabels = true;

  // Populate datalists & quick gene dropdown
  const ovGenesSorted = Object.keys(D.overlays).sort();
  document.getElementById("overlayGeneList").innerHTML = ovGenesSorted.map((g) => `<option value="${g}">`).join("");
  document.getElementById("allGenesList").innerHTML = Object.keys(D.genes).sort().map((g) => `<option value="${g}">`).join("");
  document.getElementById("allTFList").innerHTML = Object.keys(D.tfs).sort().map((t) => `<option value="${t}">`).join("");

  const flagshipFirst = ["HSPA1A", "KLRC2", "DUSP4", "TRDV1", "TRDV2", "MKI67", "FGFBP2", "IFNG", "ZNF683", "DNAJB1", "PDCD1", "CCR7"];
  const orderedQuick = [...flagshipFirst.filter((g) => D.overlays[g]), ...ovGenesSorted.filter((g) => !flagshipFirst.includes(g))];
  const quickSel = document.getElementById("quickGeneSelect");
  quickSel.innerHTML = orderedQuick.map((g) => `<option value="${g}">${g}</option>`).join("");
  quickSel.value = overlayGene;

  const canvas = document.getElementById("tsneCanvas");
  const ctx = canvas.getContext("2d");
  const S_DATA = D.scatter;

  // Precompute stratified counts for Tissue & Organ legends
  const tissueCounts = Array(TISSUE_NAMES.length).fill(0);
  const organCounts = Array(D.organ_labels.length).fill(0);
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
  for (let i = 0; i < S_DATA.n; i++) {
    if (S_DATA.x[i] < xMin) xMin = S_DATA.x[i];
    if (S_DATA.x[i] > xMax) xMax = S_DATA.x[i];
    if (S_DATA.y[i] < yMin) yMin = S_DATA.y[i];
    if (S_DATA.y[i] > yMax) yMax = S_DATA.y[i];
    tissueCounts[S_DATA.t[i]] = (tissueCounts[S_DATA.t[i]] || 0) + 1;
    organCounts[S_DATA.o[i]] = (organCounts[S_DATA.o[i]] || 0) + 1;
  }
  const padX = (xMax - xMin) * 0.06, padY = (yMax - yMin) * 0.06;
  xMin -= padX; xMax += padX; yMin -= padY; yMax += padY;

  function plotTransform(W, H) {
    const mL = 42, mR = 16, mT = 14, mB = 34;
    const sx = (x) => mL + ((x - xMin) / (xMax - xMin)) * (W - mL - mR);
    const sy = (y) => H - mB - ((y - yMin) / (yMax - yMin)) * (H - mT - mB);
    return { mL, mR, mT, mB, sx, sy };
  }

  function renderTSNE() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.max(400, Math.round(rect.width));
    const H = 560;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Pure white canvas + subtle Broad SCP / Plotly scientific gridlines
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    const { mL, mR, mT, mB, sx, sy } = plotTransform(W, H);
    ctx.strokeStyle = "#eef1f5";
    ctx.lineWidth = 1;
    for (let k = 0; k <= 5; k++) {
      const gx = mL + (k / 5) * (W - mL - mR);
      const gy = mT + (k / 5) * (H - mT - mB);
      ctx.beginPath(); ctx.moveTo(gx, mT); ctx.lineTo(gx, H - mB); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(mL, gy); ctx.lineTo(W - mR, gy); ctx.stroke();
    }
    // Zero axes lines (like Broad SCP)
    const x0 = sx(0), y0 = sy(0);
    ctx.strokeStyle = "#d5dce3";
    if (x0 >= mL && x0 <= W - mR) {
      ctx.beginPath(); ctx.moveTo(x0, mT); ctx.lineTo(x0, H - mB); ctx.stroke();
    }
    if (y0 >= mT && y0 <= H - mB) {
      ctx.beginPath(); ctx.moveTo(mL, y0); ctx.lineTo(W - mR, y0); ctx.stroke();
    }
    // Outer frame
    ctx.strokeStyle = "#cbd5e1";
    ctx.strokeRect(mL, mT, W - mL - mR, H - mT - mB);

    // Axis labels
    ctx.fillStyle = "#4b5563";
    ctx.font = "11px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("UMAP 1", (mL + W - mR) / 2, H - 10);
    ctx.save();
    ctx.translate(14, (mT + H - mB) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("UMAP 2", 0, 0);
    ctx.restore();
    ctx.textAlign = "left";

    const r = ptSize;
    const cb = document.getElementById("geneColorbar");
    const cap = document.getElementById("activePlotCaption");

    if (colorMode === "gene") {
      const ov = getOverlayArr(overlayGene);
      cb.style.display = "block";
      document.getElementById("cbGeneTitle").textContent = `${overlayGene} (log1p)`;
      document.getElementById("cbGeneMid").textContent = (ov.vmax / 2).toFixed(1);
      document.getElementById("cbGeneMax").textContent = ov.vmax.toFixed(1);
      cap.innerHTML = `Gene overlay: <strong>${overlayGene}</strong>`;
      const order = Array.from({ length: S_DATA.n }, (_, i) => i).sort((a, b) => ov.arr[a] - ov.arr[b]);
      for (let k = 0; k < order.length; k++) {
        const i = order[k];
        ctx.fillStyle = exprColor(ov.arr[i] / 255);
        ctx.beginPath();
        ctx.arc(sx(S_DATA.x[i]), sy(S_DATA.y[i]), ov.arr[i] > 20 ? r * 1.05 : r * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      cb.style.display = "none";
      const isoS = colorMode === "subtype" && isolatedSubtype ? D.sids.indexOf(isolatedSubtype) : -1;
      const isoT = colorMode === "tissue" && isolatedTissue != null ? isolatedTissue : -1;
      const isoO = colorMode === "organ" && isolatedOrgan != null ? isolatedOrgan : -1;
      const hasIso = isoS >= 0 || isoT >= 0 || isoO >= 0;

      if (colorMode === "subtype") cap.textContent = isolatedSubtype ? `Isolated: ${isolatedSubtype}` : "";
      else if (colorMode === "tissue") cap.textContent = isoT >= 0 ? `Filtered: ${TISSUE_NAMES[isoT]}` : "Colored by Tissue State";
      else cap.textContent = isoO >= 0 ? `Filtered: ${D.organ_labels[isoO]}` : "Colored by Organ / Site";

      const isActiveCell = (i) => {
        if (isoS >= 0) return S_DATA.s[i] === isoS;
        if (isoT >= 0) return S_DATA.t[i] === isoT;
        if (isoO >= 0) return S_DATA.o[i] === isoO;
        return true;
      };

      if (hasIso) {
        ctx.fillStyle = "#e2e8f0";
        for (let i = 0; i < S_DATA.n; i++) {
          if (!isActiveCell(i)) {
            ctx.beginPath();
            ctx.arc(sx(S_DATA.x[i]), sy(S_DATA.y[i]), r * 0.78, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      for (let i = 0; i < S_DATA.n; i++) {
        if (hasIso && !isActiveCell(i)) continue;
        if (colorMode === "subtype") ctx.fillStyle = D.subtypes[S_DATA.s[i]].color;
        else if (colorMode === "tissue") ctx.fillStyle = TISSUE_COLORS[S_DATA.t[i]] || "#94a3b8";
        else ctx.fillStyle = ORGAN_COLORS[S_DATA.o[i]] || "#94a3b8";
        ctx.beginPath();
        ctx.arc(sx(S_DATA.x[i]), sy(S_DATA.y[i]), hasIso ? r * 1.15 : r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Crisp cluster labels on manifold
    if (showLabels && colorMode === "subtype" && !isolatedSubtype) {
      const sums = Array.from({ length: 15 }, () => [0, 0, 0]);
      for (let i = 0; i < S_DATA.n; i++) {
        const s = S_DATA.s[i];
        sums[s][0] += S_DATA.x[i]; sums[s][1] += S_DATA.y[i]; sums[s][2] += 1;
      }
      ctx.font = "600 10.5px -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (let s = 0; s < 15; s++) {
        const cx = sx(sums[s][0] / sums[s][2]);
        const cy = sy(sums[s][1] / sums[s][2]);
        const txt = D.sids[s];
        const tw = ctx.measureText(txt).width + 6;
        ctx.fillStyle = "rgba(255,255,255,0.88)";
        ctx.fillRect(cx - tw / 2, cy - 7, tw, 14);
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 0.8;
        ctx.strokeRect(cx - tw / 2, cy - 7, tw, 14);
        ctx.fillStyle = "#111827";
        ctx.fillText(txt, cx, cy + 0.5);
      }
      ctx.textAlign = "left";
    }
    renderLegend();
  }

  function findNearestCell(evt) {
    const rect = canvas.getBoundingClientRect();
    const mx = evt.clientX - rect.left, my = evt.clientY - rect.top;
    const { sx, sy } = plotTransform(rect.width, 560);
    let best = -1, bestD = 121;
    for (let i = 0; i < S_DATA.n; i++) {
      const dx = sx(S_DATA.x[i]) - mx, dy = sy(S_DATA.y[i]) - my;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD) { bestD = d2; best = i; }
    }
    return best;
  }

  canvas.addEventListener("mousemove", (evt) => {
    const best = findNearestCell(evt);
    if (best < 0) { hideTip(); return; }
    const st = D.subtypes[S_DATA.s[best]];
    let extra = "";
    if (colorMode === "gene") {
      const ov = getOverlayArr(overlayGene);
      const val = (ov.arr[best] / 255 * ov.vmax).toFixed(2);
      extra = `<br/><strong>${overlayGene}:</strong> ${val} log1p`;
    }
    showTip(evt,
      `<strong>${st.id} ${st.short}</strong><br/>` +
      `Organ: ${D.organ_labels[S_DATA.o[best]]} · State: ${TISSUE_NAMES[S_DATA.t[best]]}${extra}`
    );
  });
  canvas.addEventListener("mouseleave", hideTip);
  canvas.addEventListener("click", (evt) => {
    const best = findNearestCell(evt);
    if (best < 0) return;
    selectedSubtype = D.subtypes[S_DATA.s[best]].id;
    renderSubtypeCard();
  });

  function renderLegend() {
    const el = document.getElementById("manifoldLegend");
    const heading = document.getElementById("legendHeading");
    const status = document.getElementById("legendStatusTxt");

    if (colorMode === "subtype" || colorMode === "gene") {
      heading.textContent = "SUBTYPE (S01–S15)";
      status.textContent = colorMode === "gene" ? `Overlay: ${overlayGene}` : (isolatedSubtype ? `Showing ${isolatedSubtype}` : "Click row to isolate");
      el.innerHTML = D.subtypes.map((st) => {
        const isSel = (colorMode === "subtype" && isolatedSubtype === st.id) || (selectedSubtype === st.id && !isolatedSubtype && colorMode === "gene");
        const isDim = colorMode === "subtype" && isolatedSubtype && isolatedSubtype !== st.id;
        return `<div class="leg-row ${isSel ? 'selected' : ''} ${isDim ? 'dim' : ''}" data-sid="${st.id}">
          <span class="leg-left">
            <span class="leg-swatch" style="background:${st.color};"></span>
            <span class="leg-label"><strong>${st.id}</strong> ${st.short.replace(/ gdT$/, "")}</span>
          </span>
          <span class="leg-count">${st.n_cells.toLocaleString()}</span>
        </div>`;
      }).join("");
      el.querySelectorAll(".leg-row").forEach((row) => {
        row.addEventListener("click", () => {
          const sid = row.dataset.sid;
          selectedSubtype = sid;
          if (colorMode === "subtype") {
            isolatedSubtype = (isolatedSubtype === sid) ? null : sid;
          }
          renderSubtypeCard();
          renderTSNE();
        });
      });
    } else if (colorMode === "tissue") {
      heading.textContent = "TISSUE STATE";
      status.textContent = isolatedTissue != null ? `Showing ${TISSUE_NAMES[isolatedTissue]}` : "Stratified cells";
      el.innerHTML = TISSUE_NAMES.slice(0, 5).map((name, idx) => {
        const isSel = isolatedTissue === idx;
        const isDim = isolatedTissue != null && isolatedTissue !== idx;
        return `<div class="leg-row ${isSel ? 'selected' : ''} ${isDim ? 'dim' : ''}" data-tidx="${idx}">
          <span class="leg-left">
            <span class="leg-swatch" style="background:${TISSUE_COLORS[idx]};"></span>
            <span class="leg-label">${name}</span>
          </span>
          <span class="leg-count">${(tissueCounts[idx] || 0).toLocaleString()}</span>
        </div>`;
      }).join("");
      el.querySelectorAll(".leg-row").forEach((row) => {
        row.addEventListener("click", () => {
          const idx = parseInt(row.dataset.tidx, 10);
          isolatedTissue = (isolatedTissue === idx) ? null : idx;
          renderTSNE();
        });
      });
    } else {
      heading.textContent = "ORGAN / SITE (15)";
      status.textContent = isolatedOrgan != null ? `Showing ${D.organ_labels[isolatedOrgan]}` : "Stratified cells";
      el.innerHTML = D.organ_labels.map((name, idx) => {
        const isSel = isolatedOrgan === idx;
        const isDim = isolatedOrgan != null && isolatedOrgan !== idx;
        return `<div class="leg-row ${isSel ? 'selected' : ''} ${isDim ? 'dim' : ''}" data-oidx="${idx}">
          <span class="leg-left">
            <span class="leg-swatch" style="background:${ORGAN_COLORS[idx]};"></span>
            <span class="leg-label">${name}</span>
          </span>
          <span class="leg-count">${(organCounts[idx] || 0).toLocaleString()}</span>
        </div>`;
      }).join("");
      el.querySelectorAll(".leg-row").forEach((row) => {
        row.addEventListener("click", () => {
          const idx = parseInt(row.dataset.oidx, 10);
          isolatedOrgan = (isolatedOrgan === idx) ? null : idx;
          renderTSNE();
        });
      });
    }
  }

  function renderSubtypeCard() {
    const st = D.subtypes.find((s) => s.id === selectedSubtype) || D.subtypes[0];
    document.getElementById("sdTitle").innerHTML = `<span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${st.color};margin-right:6px;vertical-align:middle;"></span>${st.id} — ${st.short}`;
    document.getElementById("sdGroup").textContent = `${st.group} · ${st.n_studies} / 144 studies`;
    const icbCls = st.id === "S01" ? "val-s01" : (st.id === "S03" ? "val-s03" : "");
    document.getElementById("sdStats").innerHTML = `
      <tr><td>Discovery cells</td><td>${st.n_cells.toLocaleString()} (${st.pct}%)</td></tr>
      <tr><td>Tumor / Blood Ro/e</td><td>${st.roe_tumor} / ${st.roe_blood}</td></tr>
      <tr><td>scICB NR / R Ro/e</td><td class="${icbCls}">${st.icb_roe_nr} / ${st.icb_roe_r}</td></tr>
      <tr><td>scICB Z (FDR)</td><td class="${icbCls}">${st.icb_z >= 0 ? "+" : ""}${st.icb_z.toFixed(2)} (${fmtP(st.icb_fdr)})</td></tr>
    `;
    document.getElementById("sdMarkers").innerHTML = st.markers.map((g) => {
      const hasOv = !!D.overlays[g];
      return `<span class="gene-tag" data-mkg="${g}" title="${hasOv ? 'Plot on UMAP' : 'Inspect in Dot Plot'}">${g}</span>`;
    }).join("");
    document.getElementById("sdMarkers").querySelectorAll(".gene-tag").forEach((c) => {
      c.addEventListener("click", () => {
        const g = c.dataset.mkg;
        if (D.overlays[g]) {
          overlayGene = g;
          document.getElementById("overlayGeneInput").value = g;
          quickSel.value = g;
          setColorMode("gene");
        } else {
          switchTab("genes");
          addDotGene(g);
        }
      });
    });
    document.getElementById("sdTFs").innerHTML = st.tfs.map((t) =>
      `<span class="gene-tag" data-tfj="${t}">${t}</span>`
    ).join("");
    document.getElementById("sdTFs").querySelectorAll(".gene-tag").forEach((c) => {
      c.addEventListener("click", () => {
        document.getElementById("tfQueryInput").value = c.dataset.tfj;
        switchTab("genes");
      });
    });
  }

  function renderSubtypeTable() {
    const tbl = document.getElementById("subtypeSummaryTable");
    tbl.innerHTML = `<thead><tr><th>State</th><th>Cells</th><th>Share</th><th>Studies</th><th>Tumor Ro/e</th><th>Blood Ro/e</th><th>scICB Z</th><th>FDR</th></tr></thead><tbody>` +
      D.subtypes.map((st) => `<tr data-sid="${st.id}" style="cursor:pointer;">
        <td style="white-space:nowrap;"><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${st.color};margin-right:6px;vertical-align:middle;"></span><strong>${st.id}</strong> ${st.short}</td>
        <td>${st.n_cells.toLocaleString()}</td>
        <td>${st.pct.toFixed(2)}%</td>
        <td>${st.n_studies}</td>
        <td>${st.roe_tumor.toFixed(2)}</td>
        <td>${st.roe_blood.toFixed(2)}</td>
        <td style="font-weight:600;color:${st.icb_z > 2 ? '#c84b31' : (st.icb_z < -2 ? '#2e7d6b' : '#4b5563')};">${st.icb_z >= 0 ? '+' : ''}${st.icb_z.toFixed(2)}</td>
        <td>${fmtP(st.icb_fdr)}</td>
      </tr>`).join("") + `</tbody>`;
    tbl.querySelectorAll("tbody tr").forEach((tr) => {
      tr.addEventListener("click", () => {
        selectedSubtype = tr.dataset.sid;
        isolatedSubtype = tr.dataset.sid;
        setColorMode("subtype");
        renderSubtypeCard();
        switchTab("atlas");
      });
    });
  }

  function setColorMode(mode) {
    colorMode = mode;
    document.querySelectorAll("#colorModeGroup .subtab-btn").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    document.getElementById("annotationSelect").value = mode;
    renderTSNE();
  }

  function triggerOverlayGene(rawVal) {
    const g = (rawVal || "").trim().toUpperCase();
    if (D.overlays[g]) {
      overlayGene = g;
      document.getElementById("overlayGeneInput").value = g;
      quickSel.value = g;
      setColorMode("gene");
    }
  }

  document.querySelectorAll("#colorModeGroup .subtab-btn").forEach((b) => b.addEventListener("click", () => setColorMode(b.dataset.mode)));
  document.getElementById("annotationSelect").addEventListener("change", (e) => setColorMode(e.target.value));
  quickSel.addEventListener("change", (e) => triggerOverlayGene(e.target.value));
  document.getElementById("overlayGeneBtn").addEventListener("click", () => triggerOverlayGene(document.getElementById("overlayGeneInput").value));
  document.getElementById("overlayGeneInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") triggerOverlayGene(e.target.value);
  });
  document.getElementById("overlayGeneInput").addEventListener("change", (e) => {
    if (D.overlays[e.target.value.trim().toUpperCase()]) triggerOverlayGene(e.target.value);
  });

  function resetView() {
    isolatedSubtype = null;
    isolatedTissue = null;
    isolatedOrgan = null;
    ptSize = 2.0;
    document.getElementById("ptSizeSlider").value = "2.0";
    showLabels = true;
    document.getElementById("toggleLabelsChk").checked = true;
    setColorMode("subtype");
  }
  document.getElementById("resetIsolationBtn").addEventListener("click", resetView);
  document.getElementById("legendShowAllBtn").addEventListener("click", () => {
    isolatedSubtype = null; isolatedTissue = null; isolatedOrgan = null;
    renderTSNE();
  });
  document.getElementById("toggleLabelsChk").addEventListener("change", (e) => { showLabels = e.target.checked; renderTSNE(); });
  document.getElementById("ptSizeSlider").addEventListener("input", (e) => { ptSize = parseFloat(e.target.value); renderTSNE(); });
  document.getElementById("exportTsneBtn").addEventListener("click", () => {
    const a = document.createElement("a");
    a.download = `gdTAtlas_${colorMode === "gene" ? overlayGene : colorMode}_umap.png`;
    a.href = canvas.toDataURL("image/png");
    a.click();
  });

  // =========================================================================
  // TAB 2: DOT PLOT & REGULONS (CZ CELLxGENE Discover style)
  // =========================================================================
  const PRESETS = {
    stress:      ["HSPA1A", "HSPA1B", "DNAJB1", "HSP90AA1", "HSPH1", "BAG3", "DDIT3", "ATF3", "FOS", "JUN", "NR4A2", "ADRB2"],
    checkpoints: ["PDCD1", "CTLA4", "LAG3", "HAVCR2", "TIGIT", "TNFRSF9", "KLRC2", "ITGA1", "ITGAE", "IFNG", "TNF", "CSF1", "PTGES3"],
    residency:   ["KLRC2", "ZNF683", "ITGA1", "ITGAE", "XCL1", "XCL2", "KIR2DL4", "CD160", "TRDV1", "CD8A"],
    metabolic:   ["PKM", "GAPDH", "ENO1", "LDHA", "TPI1", "COX5A", "ATP5F1B", "GZMB", "PRF1", "GNLY"],
    tcr:         ["CD3D", "CD3E", "TRDC", "TRGC1", "TRGC2", "TRDV1", "TRDV2", "TRGV9", "CD8A", "CCR7", "FGFBP2"],
  };
  let activeGenes = [...PRESETS.stress];
  let dotScale = "z";

  function addDotGene(g) {
    g = g.trim().toUpperCase();
    if (!D.genes[g]) return;
    if (!activeGenes.includes(g)) activeGenes.push(g);
    renderDotplot();
  }

  function renderCxgLegend() {
    const el = document.getElementById("cxgLegend");
    const isZ = dotScale === "z";
    el.innerHTML = `
      <div>
        <div>${isZ ? "Gene Expression (Row Z)" : "Gene Expression (log1p)"}</div>
        <div class="cxg-scale-bar ${isZ ? "z-scale" : "raw-scale"}"></div>
        <div class="cb-ticks"><span>${isZ ? "−2.2" : "0.0"}</span><span>${isZ ? "0" : ""}</span><span>${isZ ? "+2.2" : "max"}</span></div>
      </div>
      <div>
        <div>Expressed in Cells (%)</div>
        <div class="cxg-dots">
          <svg width="108" height="22" viewBox="0 0 108 22">
            <circle cx="8" cy="10" r="2.6" fill="#94a3b8"/><text x="15" y="13" font-size="9.5" fill="#5b6776">20</text>
            <circle cx="42" cy="10" r="4.6" fill="#94a3b8"/><text x="51" y="13" font-size="9.5" fill="#5b6776">50</text>
            <circle cx="80" cy="10" r="7.0" fill="#94a3b8"/><text x="90" y="13" font-size="9.5" fill="#5b6776">100</text>
          </svg>
        </div>
      </div>
    `;
  }

  function renderDotplot() {
    renderCxgLegend();
    const chips = document.getElementById("activeGeneChips");
    chips.innerHTML = activeGenes.map((g) =>
      `<span class="gene-tag">${g}<span class="x-del" data-rm="${g}">×</span></span>`
    ).join("");
    chips.querySelectorAll(".x-del").forEach((x) => x.addEventListener("click", (e) => {
      e.stopPropagation();
      activeGenes = activeGenes.filter((g) => g !== x.dataset.rm);
      renderDotplot();
    }));

    const genes = activeGenes.filter((g) => D.genes[g]);
    const cellW = 48, cellH = 23, leftM = 192, topM = 58, rightM = 20, botM = 14;
    const W = leftM + Math.max(genes.length, 6) * cellW + rightM;
    const H = topM + 15 * cellH + botM;

    let svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
    // Subtle column divider between Cell Count & Gene matrix (CELLxGENE signature detail!)
    svg += `<line x1="${leftM - 8}" y1="14" x2="${leftM - 8}" y2="${H - botM}" stroke="#d5dce3" stroke-width="1"/>`;
    svg += `<text x="${leftM - 16}" y="${topM - 10}" text-anchor="end" font-size="10" font-weight="600" fill="#5b6776">Cells</text>`;
    svg += `<text x="16" y="${topM - 10}" font-size="10" font-weight="600" fill="#5b6776">Subtype</text>`;

    genes.forEach((g, gi) => {
      const cx = leftM + gi * cellW + cellW / 2;
      svg += `<text x="${cx}" y="${topM - 10}" transform="rotate(-38 ${cx} ${topM - 10})" font-size="11.2" font-weight="600" fill="#111827">${g}</text>`;
    });

    D.subtypes.forEach((st, si) => {
      const cy = topM + si * cellH + cellH / 2;
      svg += `<line x1="0" y1="${topM + si * cellH}" x2="${W - rightM}" y2="${topM + si * cellH}" stroke="#f0f3f6"/>`;
      svg += `<rect x="4" y="${cy - 4.5}" width="9" height="9" rx="1.5" fill="${st.color}"/>`;
      svg += `<text x="18" y="${cy + 3.5}" font-size="11" font-weight="${st.id === 'S01' || st.id === 'S03' ? 700 : 500}" fill="${st.id === 'S01' ? '#c84b31' : (st.id === 'S03' ? '#2e7d6b' : '#1f2937')}">${st.id} ${st.short.split(" ")[0]}</text>`;
      svg += `<text x="${leftM - 16}" y="${cy + 3.5}" text-anchor="end" font-size="10.2" fill="#64748b">${st.n_cells.toLocaleString()}</text>`;
    });

    genes.forEach((g, gi) => {
      const gd = D.genes[g];
      const mu = gd.m.reduce((a, b) => a + b, 0) / 15;
      const sd = Math.sqrt(gd.m.reduce((a, b) => a + (b - mu) ** 2, 0) / 15) || 1;
      const maxM = Math.max(...gd.m, 0.5);
      const cx = leftM + gi * cellW + cellW / 2;
      for (let si = 0; si < 15; si++) {
        const cy = topM + si * cellH + cellH / 2;
        const pct = gd.p[si], mean = gd.m[si];
        const z = (mean - mu) / sd;
        const rad = 1.6 + 7.4 * Math.sqrt(pct / 100);
        const col = dotScale === "z" ? zColor(z) : exprColor(mean / maxM);
        svg += `<circle class="dp-dot" cx="${cx}" cy="${cy}" r="${rad.toFixed(1)}" fill="${col}" stroke="#334155" stroke-width="0.45"
          data-tip="<strong>${g}</strong> in <strong>${D.subtypes[si].id}</strong> (${D.subtypes[si].short})<br/>Mean log1p: ${mean.toFixed(2)} · Row Z: ${z >= 0 ? '+' : ''}${z.toFixed(2)}<br/>Expressing cells: ${pct.toFixed(1)}%"/>`;
      }
    });
    svg += `</svg>`;
    const wrap = document.getElementById("dotplotSvgWrap");
    wrap.innerHTML = svg;
    bindTips(wrap);
  }

  document.getElementById("geneAddBtn").addEventListener("click", () => {
    const inp = document.getElementById("geneAddInput");
    addDotGene(inp.value);
    inp.value = "";
  });
  document.getElementById("geneAddInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { addDotGene(e.target.value); e.target.value = ""; }
  });
  document.querySelectorAll("#presetList .preset-btn").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#presetList .preset-btn").forEach((x) => x.classList.toggle("active", x === b));
    activeGenes = [...PRESETS[b.dataset.preset]];
    renderDotplot();
  }));
  document.getElementById("dotScaleSelect").addEventListener("change", (e) => {
    dotScale = e.target.value;
    renderDotplot();
  });

  function renderTissueGene() {
    const g = document.getElementById("tissueGeneInput").value.trim().toUpperCase();
    document.getElementById("tissueGeneLbl").textContent = g;
    const wrap = document.getElementById("tissueGeneSvg");
    const gd = D.genes[g];
    if (!gd) { wrap.innerHTML = `<p style="color:var(--muted);padding:12px;">Gene "${g}" not in curated panel.</p>`; return; }
    const W = 480, H = 225, mL = 44, mR = 14, mT = 18, mB = 32;
    const vals = gd.t;
    const maxV = Math.max(...vals, 0.25) * 1.15;
    const bw = (W - mL - mR) / 5;
    let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
    for (let k = 0; k <= 4; k++) {
      const yv = (maxV * k) / 4;
      const y = H - mB - ((H - mT - mB) * k) / 4;
      svg += `<line x1="${mL}" y1="${y}" x2="${W - mR}" y2="${y}" stroke="#edf1f6"/>`;
      svg += `<text x="${mL - 6}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="#64748b">${yv.toFixed(2)}</text>`;
    }
    vals.forEach((v, i) => {
      const x = mL + i * bw + bw * 0.22;
      const bh = (v / maxV) * (H - mT - mB);
      const y = H - mB - bh;
      svg += `<rect class="dp-dot" x="${x}" y="${y}" width="${bw * 0.56}" height="${bh}" fill="${TISSUE_COLORS[i]}"
        data-tip="<strong>${g}</strong> in <strong>${D.tstates[i]}</strong><br/>Mean log1p: ${v.toFixed(2)}"/>`;
      svg += `<text x="${x + bw * 0.28}" y="${y - 5}" text-anchor="middle" font-size="10.2" font-weight="600" fill="#111827">${v.toFixed(2)}</text>`;
      svg += `<text x="${x + bw * 0.28}" y="${H - 12}" text-anchor="middle" font-size="10.8" fill="#374151">${D.tstates[i]}</text>`;
    });
    svg += `</svg>`;
    wrap.innerHTML = svg;
    bindTips(wrap);
  }
  document.getElementById("tissueGeneInput").addEventListener("change", renderTissueGene);

  function renderTF() {
    const tf = document.getElementById("tfQueryInput").value.trim();
    document.getElementById("tfGeneLbl").textContent = tf;
    const wrap = document.getElementById("tfSvg");
    const td = D.tfs[tf];
    if (!td) { wrap.innerHTML = `<p style="color:var(--muted);padding:12px;">TF "${tf}" not found (try e.g. HSF1(+)).</p>`; return; }
    const W = 480, H = 250, mL = 104, mR = 22, mT = 10, mB = 26;
    const minZ = Math.min(-1.5, ...td.z) - 0.2, maxZ = Math.max(2.0, ...td.z) + 0.3;
    const sx = (v) => mL + ((v - minZ) / (maxZ - minZ)) * (W - mL - mR);
    const x0 = sx(0), rh = (H - mT - mB) / 15;
    let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
    svg += `<line x1="${x0}" y1="${mT}" x2="${x0}" y2="${H - mB}" stroke="#94a3b8" stroke-dasharray="3,2"/>`;
    D.subtypes.forEach((st, i) => {
      const z = td.z[i], rss = td.r[i];
      const y = mT + i * rh;
      const bx = z >= 0 ? x0 : sx(z), bw = Math.abs(sx(z) - x0);
      svg += `<text x="${mL - 6}" y="${y + rh * 0.72}" text-anchor="end" font-size="10.2" fill="#1f2937">${st.id} ${st.short.split(" ")[0]}</text>`;
      svg += `<rect class="dp-dot" x="${bx}" y="${y + 2}" width="${Math.max(1.5, bw)}" height="${rh - 4}" fill="${z >= 0 ? st.color : '#94a3b8'}"
        data-tip="<strong>${tf}</strong> in <strong>${st.id}</strong><br/>AUCell-style Z: ${z >= 0 ? '+' : ''}${z.toFixed(2)} · RSS: ${rss.toFixed(3)}"/>`;
    });
    svg += `<text x="${(mL + W - mR) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.2" fill="#5b6776">Row-Z DoRothEA / AUCell-style Regulon Activity</text></svg>`;
    wrap.innerHTML = svg;
    bindTips(wrap);
  }
  document.getElementById("tfQueryInput").addEventListener("change", renderTF);
  document.querySelectorAll("[data-tf]").forEach((c) => c.addEventListener("click", () => {
    document.getElementById("tfQueryInput").value = c.dataset.tf;
    renderTF();
  }));

  function renderOrganStack() {
    const wrap = document.getElementById("organStackSvg");
    const orgs = D.organs;
    const W = 940, H = 250, mL = 46, mR = 14, mT = 12, mB = 64;
    const bw = (W - mL - mR) / orgs.length;
    let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
    orgs.forEach((o, oi) => {
      const x = mL + oi * bw + 6;
      const w = bw - 12;
      let acc = 0;
      o.props.forEach((pct, si) => {
        const h = (pct / 100) * (H - mT - mB);
        const y = H - mB - ((acc + pct) / 100) * (H - mT - mB);
        acc += pct;
        if (h > 0.4) {
          svg += `<rect class="dp-dot" x="${x}" y="${y}" width="${w}" height="${h}" fill="${D.subtypes[si].color}"
            data-tip="<strong>${o.organ}</strong> · ${D.subtypes[si].id} (${D.subtypes[si].short})<br/>Share: <strong>${pct.toFixed(1)}%</strong>"/>`;
        }
      });
      svg += `<text x="${x + w / 2}" y="${H - mB + 12}" transform="rotate(-35 ${x + w / 2} ${H - mB + 12})" text-anchor="end" font-size="10.5" fill="#1f2937">${o.organ}</text>`;
    });
    svg += `<text x="12" y="${(H - mB) / 2}" transform="rotate(-90 12 ${(H - mB) / 2})" text-anchor="middle" font-size="10.5" fill="#5b6776">Subtype Share (%)</text></svg>`;
    wrap.innerHTML = svg;
    bindTips(wrap);
  }

  // =========================================================================
  // TAB 3: CLINICAL & ICB BIOMARKERS
  // =========================================================================
  let survMode = "tcga";
  function renderSurvForest() {
    const wrap = document.getElementById("survForestSvg");
    if (survMode === "tcga") {
      document.getElementById("survTitle").textContent = "TCGA Pan-Cancer OS Cox Forest Plot (Bulk HSP–T, 32 Cancers)";
      document.getElementById("survSub").textContent = "10/32 adverse (8 FDR < 0.05) · Stratified multivariable pooled n = 6,188 (18 staged cancers): HR = 1.26 (P = 5.2×10⁻⁸)";
      const rows = D.tcga_cox;
      const W = 580, rh = 14.5, mL = 56, mR = 110, mT = 14, mB = 26;
      const H = mT + rows.length * rh + mB;
      const sx = (v) => mL + ((Math.log2(v) + 1.4) / 3.4) * (W - mL - mR);
      let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
      const x0 = sx(1.0);
      svg += `<line x1="${x0}" y1="${mT}" x2="${x0}" y2="${H - mB}" stroke="#2b6cb0" stroke-dasharray="3,2"/>`;
      rows.forEach((r, i) => {
        const cy = mT + i * rh + rh / 2;
        const col = r.p < 0.05 ? (r.hr > 1 ? "#c84b31" : "#2b6cb0") : "#6b7280";
        if (i % 2 === 0) svg += `<rect x="0" y="${mT + i * rh}" width="${W}" height="${rh}" fill="#f8fafc"/>`;
        svg += `<text x="${mL - 6}" y="${cy + 3.5}" text-anchor="end" font-size="10" font-weight="${r.p < 0.05 ? 700 : 500}" fill="${col}">${r.cancer}</text>`;
        svg += `<line x1="${sx(Math.max(0.38, r.lo))}" y1="${cy}" x2="${sx(Math.min(3.9, r.hi))}" y2="${cy}" stroke="${col}" stroke-width="1.3"/>`;
        svg += `<rect class="dp-dot" x="${sx(r.hr) - 3.2}" y="${cy - 3.2}" width="6.4" height="6.4" fill="${col}"
          data-tip="<strong>TCGA-${r.cancer}</strong> (n=${r.n}, ${r.events} events)<br/>HR = ${r.hr.toFixed(2)} (95% CI ${r.lo.toFixed(2)}–${r.hi.toFixed(2)})<br/>P = ${fmtP(r.p)} · FDR = ${fmtP(r.fdr)}"/>`;
        svg += `<text x="${W - mR + 6}" y="${cy + 3.5}" font-size="9.5" fill="${col}">${r.hr.toFixed(2)} (${r.lo.toFixed(2)}–${r.hi.toFixed(2)})</text>`;
      });
      [0.5, 1, 2].forEach((v) => svg += `<text x="${sx(v)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#5b6776">HR ${v}</text>`);
      svg += `</svg>`;
      wrap.innerHTML = svg;
    } else if (survMode === "cptac_tvn") {
      document.getElementById("survTitle").textContent = "Pan-Cancer Mass-Spec Proteomics: Paired Tumor vs. NAT HSP Protein (n = 837 pairs)";
      document.getElementById("survSub").textContent = "8/11 solid-tumor cohorts significantly upregulated (0/11 downregulated; 9 CPTAC + HBV-HCC + NCC_iCC)";
      const rows = D.cptac_tvn;
      const W = 560, rh = 28, mL = 86, mR = 95, mT = 16, mB = 30;
      const H = mT + rows.length * rh + mB;
      const sx = (v) => mL + ((v + 0.8) / 3.1) * (W - mL - mR);
      const x0 = sx(0);
      let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
      svg += `<rect x="${x0}" y="${mT}" width="${W - mR - x0}" height="${H - mT - mB}" fill="#fdf6f4"/>`;
      svg += `<line x1="${x0}" y1="${mT}" x2="${x0}" y2="${H - mB}" stroke="#334155" stroke-dasharray="3,2"/>`;
      rows.forEach((r, i) => {
        const cy = mT + i * rh + rh / 2;
        const sig = r.p < 0.05;
        const col = sig ? "#c84b31" : "#64748b";
        svg += `<text x="${mL - 8}" y="${cy + 3.5}" text-anchor="end" font-size="11" font-weight="600" fill="#1f2937">${r.cancer} (${r.n_pairs})</text>`;
        svg += `<line x1="${sx(r.lo)}" y1="${cy}" x2="${sx(r.hi)}" y2="${cy}" stroke="${col}" stroke-width="1.8"/>`;
        svg += `<circle class="dp-dot" cx="${sx(r.dz)}" cy="${cy}" r="5" fill="${col}" stroke="#fff" stroke-width="1"
          data-tip="<strong>${r.cancer}</strong> (${r.n_pairs} Tumor–NAT pairs)<br/>Paired Cohen's d<sub>z</sub> = ${r.dz >= 0 ? '+' : ''}${r.dz.toFixed(2)} (${r.lo.toFixed(2)} to ${r.hi.toFixed(2)})<br/>P = ${fmtP(r.p)}"/>`;
        svg += `<text x="${W - mR + 8}" y="${cy + 3.5}" font-size="10.2" font-weight="${sig ? 700 : 400}" fill="${col}">${r.dz >= 0 ? '+' : ''}${r.dz.toFixed(2)}</text>`;
      });
      svg += `<text x="${(mL + W - mR) / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#5b6776">Paired Cohen's d_z (Tumor vs. NAT HSP Protein)</text></svg>`;
      wrap.innerHTML = svg;
    } else if (survMode === "cptac_hm") {
      document.getElementById("survTitle").textContent = "Pan-Cancer MS Protein Hypoxia & Glycolysis Coupling (11 Cohorts)";
      document.getElementById("survSub").textContent = "T-cell-residualized HSP protein vs. Hypoxia (11/11 positive, 9 P<0.05) & Glycolysis (10/11 positive, 9 P<0.05)";
      const rows = D.cptac_hm;
      const W = 560, rh = 28, mL = 86, mR = 30, mT = 26, mB = 28;
      const H = mT + rows.length * rh + mB;
      const sx = (v) => mL + ((v + 0.15) / 0.85) * (W - mL - mR);
      const x0 = sx(0);
      let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
      svg += `<line x1="${x0}" y1="${mT}" x2="${x0}" y2="${H - mB}" stroke="#94a3b8" stroke-dasharray="3,2"/>`;
      svg += `<circle cx="${mL + 10}" cy="12" r="4.5" fill="#c84b31"/><text x="${mL + 20}" y="15.5" font-size="10.5" font-weight="600" fill="#1f2937">Hypoxia protein ρ</text>`;
      svg += `<circle cx="${mL + 145}" cy="12" r="4.5" fill="#2b6cb0"/><text x="${mL + 155}" y="15.5" font-size="10.5" font-weight="600" fill="#1f2937">Glycolysis protein ρ</text>`;
      rows.forEach((r, i) => {
        const cy = mT + i * rh + rh / 2;
        svg += `<text x="${mL - 8}" y="${cy + 3.5}" text-anchor="end" font-size="11" font-weight="600" fill="#1f2937">${r.cancer}</text>`;
        svg += `<line x1="${sx(r.hyp_rho)}" y1="${cy}" x2="${sx(r.gly_rho)}" y2="${cy}" stroke="#cbd5e1" stroke-width="1.5"/>`;
        svg += `<circle class="dp-dot" cx="${sx(r.hyp_rho)}" cy="${cy}" r="${r.hyp_p < 0.05 ? 5.2 : 3.6}" fill="#c84b31" stroke="${r.hyp_p < 0.05 ? '#111827' : 'none'}"
          data-tip="<strong>${r.cancer}</strong> (n=${r.n})<br/>Hypoxia ρ = +${r.hyp_rho.toFixed(2)} (P = ${fmtP(r.hyp_p)})"/>`;
        svg += `<circle class="dp-dot" cx="${sx(r.gly_rho)}" cy="${cy}" r="${r.gly_p < 0.05 ? 5.2 : 3.6}" fill="#2b6cb0" stroke="${r.gly_p < 0.05 ? '#111827' : 'none'}"
          data-tip="<strong>${r.cancer}</strong> (n=${r.n})<br/>Glycolysis ρ = ${r.gly_rho >= 0 ? '+' : ''}${r.gly_rho.toFixed(2)} (P = ${fmtP(r.gly_p)})"/>`;
      });
      svg += `<text x="${(mL + W - mR) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="#5b6776">Spearman ρ with T-Cell-Residualized HSP Protein</text></svg>`;
      wrap.innerHTML = svg;
    } else {
      document.getElementById("survTitle").textContent = "HBV-HCC Mass-Spec Protein Survival (Gao et al. 2019, n = 159, Q4 vs. Q1)";
      document.getElementById("survSub").textContent = "Protein HSP–T RFS: Q4 vs. Q1 log-rank P = 0.022, cont. HR = 1.50 (P = 6.5×10⁻⁴) · OS: Q4 vs. Q1 P = 0.020, HR = 1.34 (P = 0.027)";
      const km = D.cptac_km.rfs;
      const W = 560, H = 290, mL = 48, mR = 20, mT = 20, mB = 38;
      const maxT = 55;
      const sx = (v) => mL + (Math.min(maxT, v) / maxT) * (W - mL - mR);
      const sy = (v) => H - mB - v * (H - mT - mB);
      const stepPts = (c) => {
        const pts = [];
        for (let i = 0; i < c.t.length; i++) {
          if (i > 0) pts.push(`${sx(c.t[i])},${sy(c.s[i - 1])}`);
          pts.push(`${sx(c.t[i])},${sy(c.s[i])}`);
        }
        return pts.join(" ");
      };
      let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
      [0, 0.25, 0.5, 0.75, 1.0].forEach((v) => {
        svg += `<line x1="${mL}" y1="${sy(v)}" x2="${W - mR}" y2="${sy(v)}" stroke="#edf1f6"/>`;
        svg += `<text x="${mL - 6}" y="${sy(v) + 3.5}" text-anchor="end" font-size="10" fill="#64748b">${v.toFixed(2)}</text>`;
      });
      svg += `<polyline points="${stepPts(km.Q1)}" fill="none" stroke="#2b6cb0" stroke-width="2.2"/>`;
      svg += `<polyline points="${stepPts(km.Q4)}" fill="none" stroke="#c84b31" stroke-width="2.2"/>`;
      svg += `<line x1="${W - 210}" y1="${mT + 12}" x2="${W - 188}" y2="${mT + 12}" stroke="#2b6cb0" stroke-width="2.2"/><text x="${W - 182}" y="${mT + 16}" font-size="10.6" font-weight="600" fill="#2b6cb0">Q1 Low protein HSP–T (n=${km.Q1.n})</text>`;
      svg += `<line x1="${W - 210}" y1="${mT + 29}" x2="${W - 188}" y2="${mT + 29}" stroke="#c84b31" stroke-width="2.2"/><text x="${W - 182}" y="${mT + 33}" font-size="10.6" font-weight="600" fill="#c84b31">Q4 High protein HSP–T (n=${km.Q4.n})</text>`;
      svg += `<text x="${W - 210}" y="${mT + 52}" font-size="10.2" fill="#374151">Log-rank P = 0.022 (median P = 2.6×10⁻³)</text>`;
      svg += `<text x="${W - 210}" y="${mT + 66}" font-size="10.2" fill="#374151">Cont. HR = 1.50 (P = 6.5×10⁻⁴)</text>`;
      [0, 10, 20, 30, 40, 50].forEach((v) => svg += `<text x="${sx(v)}" y="${H - 18}" text-anchor="middle" font-size="10" fill="#475569">${v}</text>`);
      svg += `<text x="${(mL + W - mR) / 2}" y="${H - 4}" text-anchor="middle" font-size="10.5" fill="#5b6776">Recurrence-Free Survival Follow-Up Time (months)</text></svg>`;
      wrap.innerHTML = svg;
    }
    bindTips(wrap);
  }
  document.querySelectorAll("#survModeGroup .subtab-btn").forEach((b) => b.addEventListener("click", () => {
    survMode = b.dataset.smode;
    document.querySelectorAll("#survModeGroup .subtab-btn").forEach((x) => x.classList.toggle("active", x === b));
    renderSurvForest();
  }));

  function renderBulkICB() {
    const wrap = document.getElementById("bulkIcbSvg");
    const rows = D.bulk_icb;
    const m1 = D.bulk_icb_meta.S01_tnorm, m3 = D.bulk_icb_meta.S03;
    const W = 580, rh = 24, mL = 162, mR = 24, mT = 26, mB = 44;
    const H = mT + (rows.length + 1) * rh + mB;
    const sx = (v) => mL + ((v + 1.15) / 2.65) * (W - mL - mR);
    const x0 = sx(0);
    let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
    const fmtG = (v) => ((v >= 0 ? "+" : "") + (v + (v >= 0 ? 1e-9 : -1e-9)).toFixed(2));
    svg += `<circle cx="${mL + 8}" cy="12" r="4.5" fill="#c84b31"/><text x="${mL + 17}" y="15.5" font-size="10.2" font-weight="600" fill="#1f2937">Bulk HSP–T (g=${fmtG(m1.re_g)}, P=${m1.re_p.toFixed(3)})</text>`;
    svg += `<rect x="${mL + 212}" y="8" width="8.5" height="8.5" fill="#2e7d6b"/><text x="${mL + 225}" y="15.5" font-size="10.2" font-weight="600" fill="#1f2937">S03 TRM (g=${fmtG(m3.re_g)}, P=${m3.re_p.toFixed(3)})</text>`;
    svg += `<line x1="${x0}" y1="${mT}" x2="${x0}" y2="${H - mB}" stroke="#94a3b8" stroke-dasharray="3,2"/>`;
    rows.forEach((r, i) => {
      const cy = mT + i * rh + rh / 2;
      if (i % 2 === 0) svg += `<rect x="0" y="${mT + i * rh}" width="${W}" height="${rh}" fill="#f8fafc"/>`;
      svg += `<text x="${mL - 8}" y="${cy + 3.5}" text-anchor="end" font-size="10.2" fill="#1f2937">${r.cohort} (${r.cancer})</text>`;
      svg += `<line x1="${sx(r.g_s03)}" y1="${cy}" x2="${sx(r.g_hsp)}" y2="${cy}" stroke="#cbd5e1" stroke-width="1.4"/>`;
      svg += `<rect class="dp-dot" x="${sx(r.g_s03) - 4}" y="${cy - 4}" width="8" height="8" fill="#2e7d6b"
        data-tip="<strong>${r.cohort} (${r.cancer})</strong> · ${r.n_R} R / ${r.n_NR} NR<br/>${r.ref}<br/>Accession: ${r.acc}<br/>S03 TRM g = ${r.g_s03.toFixed(2)} (P = ${fmtP(r.p_s03)})"/>`;
      svg += `<circle class="dp-dot" cx="${sx(r.g_hsp)}" cy="${cy}" r="4.5" fill="#c84b31"
        data-tip="<strong>${r.cohort} (${r.cancer})</strong> · ${r.n_R} R / ${r.n_NR} NR<br/>${r.ref}<br/>Accession: ${r.acc}<br/>Bulk HSP–T g = ${r.g_hsp >= 0 ? '+' : ''}${r.g_hsp.toFixed(2)} (AUC = ${r.auc_hsp.toFixed(2)}, P = ${fmtP(r.p_hsp)})"/>`;
    });
    const cyM = mT + rows.length * rh + rh / 2 + 4;
    svg += `<line x1="0" y1="${mT + rows.length * rh + 2}" x2="${W}" y2="${mT + rows.length * rh + 2}" stroke="#94a3b8"/>`;
    svg += `<text x="${mL - 8}" y="${cyM + 3.5}" text-anchor="end" font-size="10.8" font-weight="700" fill="#111827">Pooled RE Meta (N=${m1.N})</text>`;
    svg += `<line x1="${sx(m3.re_lo)}" y1="${cyM}" x2="${sx(m3.re_hi)}" y2="${cyM}" stroke="#2e7d6b" stroke-width="2"/>`;
    svg += `<polygon points="${sx(m3.re_g)},${cyM - 5} ${sx(m3.re_g) + 5},${cyM} ${sx(m3.re_g)},${cyM + 5} ${sx(m3.re_g) - 5},${cyM}" fill="#2e7d6b"/>`;
    svg += `<line x1="${sx(m1.re_lo)}" y1="${cyM}" x2="${sx(m1.re_hi)}" y2="${cyM}" stroke="#c84b31" stroke-width="2"/>`;
    svg += `<polygon points="${sx(m1.re_g)},${cyM - 5} ${sx(m1.re_g) + 5},${cyM} ${sx(m1.re_g)},${cyM + 5} ${sx(m1.re_g) - 5},${cyM}" fill="#c84b31"/>`;
    [-1.0, -0.5, 0, 0.5, 1.0].forEach((v) => svg += `<text x="${sx(v)}" y="${H - 22}" text-anchor="middle" font-size="10" fill="#5b6776">${v.toFixed(1)}</text>`);
    svg += `<text x="${(mL + W - mR) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="#5b6776">Hedges' g (NR − R):  ← R enriched  |  NR enriched →</text></svg>`;
    wrap.innerHTML = svg;
    bindTips(wrap);
  }

  function renderScicbZ() {
    const wrap = document.getElementById("scicbZSvg");
    const rows = [...D.subtypes].sort((a, b) => b.icb_z - a.icb_z);
    const W = 540, rh = 20, mL = 135, mR = 54, mT = 14, mB = 30;
    const H = mT + rows.length * rh + mB;
    const sx = (v) => mL + ((v + 5.0) / 9.2) * (W - mL - mR);
    const x0 = sx(0);
    let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
    svg += `<line x1="${x0}" y1="${mT}" x2="${x0}" y2="${H - mB}" stroke="#334155"/>`;
    svg += `<line x1="${sx(-1.96)}" y1="${mT}" x2="${sx(-1.96)}" y2="${H - mB}" stroke="#cbd5e1" stroke-dasharray="3,2"/>`;
    svg += `<line x1="${sx(1.96)}" y1="${mT}" x2="${sx(1.96)}" y2="${H - mB}" stroke="#cbd5e1" stroke-dasharray="3,2"/>`;
    rows.forEach((st, i) => {
      const y = mT + i * rh;
      const col = st.id === "S01" ? "#c84b31" : (st.id === "S03" ? "#2e7d6b" : (st.icb_p < 0.05 ? "#5b8ec9" : "#b8c4d0"));
      const bx = st.icb_z >= 0 ? x0 : sx(st.icb_z);
      const bw = Math.abs(sx(st.icb_z) - x0);
      svg += `<text x="${mL - 6}" y="${y + 13.5}" text-anchor="end" font-size="10.4" font-weight="${st.id === 'S01' || st.id === 'S03' ? 700 : 500}" fill="${st.id === 'S01' ? '#c84b31' : (st.id === 'S03' ? '#2e7d6b' : '#1f2937')}">${st.id} ${st.short.split(" ")[0]}</text>`;
      svg += `<rect class="dp-dot" x="${bx}" y="${y + 3}" width="${Math.max(1.5, bw)}" height="${rh - 6}" fill="${col}"
        data-tip="<strong>${st.id} ${st.short}</strong><br/>Biopsy Z = ${st.icb_z >= 0 ? '+' : ''}${st.icb_z} · P = ${fmtP(st.icb_p)} · FDR = ${fmtP(st.icb_fdr)}<br/>Cell Ro/e: NR ${st.icb_roe_nr} vs. R ${st.icb_roe_r}"/>`;
      if (st.icb_fdr < 0.05) {
        svg += `<text x="${st.icb_z > 0 ? sx(st.icb_z) + 5 : sx(st.icb_z) - 5}" y="${y + 13.5}" text-anchor="${st.icb_z > 0 ? 'start' : 'end'}" font-size="10" font-weight="700" fill="${col}">FDR&lt;0.01</text>`;
      }
    });
    svg += `<text x="${(mL + W - mR) / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#5b6776">Signed Mann–Whitney Z (n = 331 ICB-containing biopsies; ← R | NR →)</text></svg>`;
    wrap.innerHTML = svg;
    bindTips(wrap);
  }

  function renderTmeAuc() {
    const wrap = document.getElementById("tmeAucSvg");
    const rows = D.tme_aucs;
    const cols = ["#c84b31", "#2e7d6b", "#d99126", "#e07a5f", "#9b3b6b", "#64748b", "#94a3b8"];
    const W = 540, rh = 34, mL = 148, mR = 56, mT = 14, mB = 32;
    const H = mT + rows.length * rh + mB;
    const sx = (v) => mL + ((v - 0.45) / 0.28) * (W - mL - mR);
    let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
    svg += `<line x1="${sx(0.5)}" y1="${mT}" x2="${sx(0.5)}" y2="${H - mB}" stroke="#64748b" stroke-dasharray="3,2"/>`;
    rows.forEach((r, i) => {
      const y = mT + i * rh;
      const bw = Math.max(2, sx(r.auc) - sx(0.5));
      svg += `<text x="${mL - 8}" y="${y + 20}" text-anchor="end" font-size="11" font-weight="${i < 2 ? 700 : 500}" fill="#1f2937">${r.feature}</text>`;
      svg += `<rect class="dp-dot" x="${sx(0.5)}" y="${y + 6}" width="${bw}" height="${rh - 12}" fill="${cols[i]}"
        data-tip="<strong>${r.feature}</strong><br/>Univariate ICB NR vs. R ROC AUC = <strong>${r.auc.toFixed(3)}</strong> (n = 331)"/>`;
      svg += `<text x="${sx(r.auc) + 6}" y="${y + 20}" font-size="11" font-weight="700" fill="${cols[i]}">${r.auc.toFixed(3)}</text>`;
    });
    [0.5, 0.6, 0.7].forEach((v) => svg += `<text x="${sx(v)}" y="${H - 12}" text-anchor="middle" font-size="10" fill="#5b6776">${v.toFixed(1)}</text>`);
    svg += `<text x="${(mL + W - mR) / 2}" y="${H - 2}" text-anchor="middle" font-size="10.2" fill="#5b6776">Head-to-Head ROC AUC (NR vs. R, n = 331 biopsies)</text></svg>`;
    wrap.innerHTML = svg;
    bindTips(wrap);
  }

  // =========================================================================
  // TAB 4: SPATIAL & TRAJECTORY
  // =========================================================================
  let spatialMode = "lr";
  function renderSpatialCN() {
    const wrap = document.getElementById("spatialCnSvg");
    const rows = D.spatial.cn;
    const W = 560, rh = 30, mL = 190, mR = 54, mT = 12, mB = 30;
    const H = mT + rows.length * rh + mB;
    const sx = (v) => mL + ((v + 2.0) / 7.2) * (W - mL - mR);
    const x0 = sx(0);
    let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
    svg += `<line x1="${x0}" y1="${mT}" x2="${x0}" y2="${H - mB}" stroke="#334155"/>`;
    rows.forEach((r, i) => {
      const y = mT + i * rh;
      const pos = r.log2OR >= 0;
      const col = pos ? "#c84b31" : "#4a7bb7";
      const bx = pos ? x0 : sx(r.log2OR), bw = Math.abs(sx(r.log2OR) - x0);
      const dsShort = r.dataset.replace("_FFPE", "").replace("_FF", "");
      svg += `<text x="${mL - 10}" y="${y + 18}" text-anchor="end" font-size="10.6" font-weight="600" fill="#1f2937">${dsShort} · ${r.label} (${r.cn})</text>`;
      svg += `<rect class="dp-dot" x="${bx}" y="${y + 5}" width="${bw}" height="${rh - 10}" fill="${col}"
        data-tip="<strong>${r.dataset} ${r.cn} (${r.label})</strong><br/>log2 OR = ${pos ? '+' : ''}${r.log2OR.toFixed(2)} · Fisher P = ${fmtP(r.p)}"/>`;
      svg += `<text x="${pos ? sx(r.log2OR) + 5 : sx(r.log2OR) - 5}" y="${y + 18}" text-anchor="${pos ? 'start' : 'end'}" font-size="10.2" font-weight="700" fill="${col}">${pos ? '+' : ''}${r.log2OR.toFixed(2)}</text>`;
    });
    svg += `<text x="${(mL + W - mR) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="#5b6776">Log2 Odds Ratio (HSPA1A⁺ vs. HSPA1A⁻ γδ T)</text></svg>`;
    wrap.innerHTML = svg;
    bindTips(wrap);
  }

  function renderSpatialInterface() {
    const wrap = document.getElementById("spatialInterfaceSvg");
    const dsCol = { BRCA_FF: "#c84b31", CRC_FF: "#2b6cb0", CESC_FFPE: "#d99126" };
    if (spatialMode === "lr") {
      const metrics = [...new Set(D.spatial.lr.map((r) => r.metric))];
      const W = 540, rh = 34, mL = 148, mR = 26, mT = 26, mB = 30;
      const H = mT + metrics.length * rh + mB;
      const sx = (v) => mL + ((v + 0.45) / 1.95) * (W - mL - mR);
      let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
      svg += `<line x1="${sx(0)}" y1="${mT}" x2="${sx(0)}" y2="${H - mB}" stroke="#334155" stroke-dasharray="3,2"/>`;
      let lx = mL;
      Object.entries(dsCol).forEach(([ds, col]) => {
        svg += `<circle cx="${lx + 6}" cy="12" r="4.5" fill="${col}"/><text x="${lx + 15}" y="15.5" font-size="10.5" font-weight="600" fill="#1f2937">${ds}</text>`;
        lx += 110;
      });
      metrics.forEach((m, mi) => {
        const cy = mT + mi * rh + rh / 2;
        if (mi % 2 === 0) svg += `<rect x="0" y="${mT + mi * rh}" width="${W}" height="${rh}" fill="#f8fafc"/>`;
        svg += `<text x="${mL - 8}" y="${cy + 3.5}" text-anchor="end" font-size="10.8" font-weight="600" fill="#1f2937">${m}</text>`;
        D.spatial.lr.filter((r) => r.metric === m).forEach((r) => {
          const sig = r.p < 0.05;
          svg += `<circle class="dp-dot" cx="${sx(r.log2fc)}" cy="${cy}" r="${sig ? 5.6 : 4.2}" fill="${sig ? dsCol[r.dataset] : '#fff'}" stroke="${dsCol[r.dataset]}" stroke-width="1.8"
            data-tip="<strong>${r.dataset}</strong> · ${r.metric}<br/>UMI-norm log2FC = ${r.log2fc >= 0 ? '+' : ''}${r.log2fc.toFixed(2)}<br/>MWU P = ${fmtP(r.p)} ${sig ? '(P < 0.05)' : '(ns)'}"/>`;
        });
      });
      svg += `<text x="${(mL + W - mR) / 2}" y="${H - 6}" text-anchor="middle" font-size="10.5" fill="#5b6776">UMI-Normalized ≤25 μm Log2 FC (filled = P &lt; 0.05)</text></svg>`;
      wrap.innerHTML = svg;
    } else {
      const shells = ["0-25", "25-50", "50-100", "100-200"];
      const W = 540, H = 240, mL = 52, mR = 26, mT = 26, mB = 34;
      const sx = (i) => mL + (i / 3) * (W - mL - mR);
      const sy = (v) => H - mB - ((v - 0.85) / 1.15) * (H - mT - mB);
      let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
      svg += `<line x1="${mL}" y1="${sy(1.0)}" x2="${W - mR}" y2="${sy(1.0)}" stroke="#94a3b8" stroke-dasharray="3,2"/>`;
      let lx = mL;
      Object.entries(dsCol).forEach(([ds, col]) => {
        const sub = shells.map((sh) => D.spatial.radial.find((r) => r.dataset === ds && r.shell === sh)).filter(Boolean);
        svg += `<circle cx="${lx + 6}" cy="12" r="4.5" fill="${col}"/><text x="${lx + 15}" y="15.5" font-size="10.5" font-weight="600" fill="#1f2937">${ds}</text>`;
        lx += 110;
        if (sub.length) {
          const pts = sub.map((r, i) => `${sx(i)},${sy(r.ratio)}`).join(" ");
          svg += `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2.2"/>`;
          sub.forEach((r, i) => {
            const pNote = r.p != null ? ` (MWU P = ${fmtP(r.p)})` : "";
            svg += `<circle class="dp-dot" cx="${sx(i)}" cy="${sy(r.ratio)}" r="4.8" fill="${col}" stroke="#fff" stroke-width="1"
              data-tip="<strong>${ds}</strong> (${r.shell} μm shell)<br/>TSTR Fold Enrichment = ${r.ratio.toFixed(2)}×${pNote}"/>`;
          });
        }
      });
      shells.forEach((sh, i) => svg += `<text x="${sx(i)}" y="${H - 14}" text-anchor="middle" font-size="10.8" fill="#374151">${sh} μm</text>`);
      [1.0, 1.3, 1.6, 1.9].forEach((v) => svg += `<text x="${mL - 8}" y="${sy(v) + 3.5}" text-anchor="end" font-size="10" fill="#64748b">${v.toFixed(1)}×</text>`);
      svg += `</svg>`;
      wrap.innerHTML = svg;
    }
    bindTips(wrap);
  }
  document.querySelectorAll("#spatialModeGroup .subtab-btn").forEach((b) => b.addEventListener("click", () => {
    spatialMode = b.dataset.sp;
    document.querySelectorAll("#spatialModeGroup .subtab-btn").forEach((x) => x.classList.toggle("active", x === b));
    renderSpatialInterface();
  }));

  let activeTrajGene = "HSPA1A";
  function renderTrajBranch() {
    const genes = Object.keys(D.trajectory);
    const chipWrap = document.getElementById("trajGeneChips");
    chipWrap.innerHTML = genes.map((g) => `<span class="gene-tag ${g === activeTrajGene ? 'active' : ''}" data-tg="${g}">${g}</span>`).join("");
    chipWrap.querySelectorAll("[data-tg]").forEach((c) => c.addEventListener("click", () => {
      activeTrajGene = c.dataset.tg;
      renderTrajBranch();
    }));

    const gd = D.trajectory[activeTrajGene];
    const arms = Object.keys(gd);
    const W = 900, H = 235, mL = 52, mR = 24, mT = 24, mB = 34;
    let maxY = 0.5;
    arms.forEach((a) => gd[a].y.forEach((v, i) => { maxY = Math.max(maxY, v + 1.96 * gd[a].se[i]); }));
    maxY *= 1.1;
    const sx = (v) => mL + v * (W - mL - mR);
    const sy = (v) => H - mB - (v / maxY) * (H - mT - mB);
    let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
    for (let k = 0; k <= 4; k++) {
      const yv = (maxY * k) / 4;
      const y = sy(yv);
      svg += `<line x1="${mL}" y1="${y}" x2="${W - mR}" y2="${y}" stroke="#edf1f6"/>`;
      svg += `<text x="${mL - 8}" y="${y + 3.5}" text-anchor="end" font-size="10" fill="#64748b">${yv.toFixed(1)}</text>`;
    }
    arms.forEach((arm) => {
      const a = gd[arm];
      const isS7 = arm.includes("State 7");
      const col = isS7 ? "#c84b31" : "#6e5a9b";
      const fill = isS7 ? "rgba(200,75,49,0.14)" : "rgba(110,90,155,0.14)";
      const upper = a.x.map((x, i) => `${sx(x)},${sy(a.y[i] + 1.96 * a.se[i])}`);
      const lower = a.x.map((x, i) => `${sx(x)},${sy(Math.max(0, a.y[i] - 1.96 * a.se[i]))}`).reverse();
      svg += `<polygon points="${upper.concat(lower).join(" ")}" fill="${fill}"/>`;
      const pts = a.x.map((x, i) => `${sx(x)},${sy(a.y[i])}`).join(" ");
      svg += `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="2.2" ${isS7 ? "" : 'stroke-dasharray="6,3"'}/>`;
    });
    svg += `<line x1="${mL + 10}" y1="12" x2="${mL + 32}" y2="12" stroke="#c84b31" stroke-width="2.2"/><text x="${mL + 38}" y="15.5" font-size="11" font-weight="600" fill="#c84b31">State 7 Stress ({1, 2, 4, 7})</text>`;
    svg += `<line x1="${mL + 215}" y1="12" x2="${mL + 237}" y2="12" stroke="#6e5a9b" stroke-width="2.2" stroke-dasharray="6,3"/><text x="${mL + 243}" y="15.5" font-size="11" font-weight="600" fill="#6e5a9b">State 6 Prolif/Tex ({1, 6})</text>`;
    [0, 0.25, 0.5, 0.75, 1.0].forEach((v) => svg += `<text x="${sx(v)}" y="${H - 14}" text-anchor="middle" font-size="10.2" fill="#475569">${v.toFixed(2)}</text>`);
    svg += `<text x="${(mL + W - mR) / 2}" y="${H - 2}" text-anchor="middle" font-size="10.5" fill="#5b6776">Consensus Pseudotime — ${activeTrajGene} (Mean log1p ± 1.96 SEM)</text></svg>`;
    document.getElementById("trajBranchSvg").innerHTML = svg;
  }

  // =========================================================================
  // TAB 5: LIVE S01:S03 CALCULATOR + BIOCONDUCTOR-STYLE PYTHON/R CODE PANES
  // =========================================================================
  function renderCalculator(changedId) {
    let s01 = Math.max(0, Math.min(100, parseFloat(document.getElementById("calcS01").value) || 0));
    let s03 = Math.max(0, Math.min(100, parseFloat(document.getElementById("calcS03").value) || 0));
    // Enforce compositional constraint S01% + S03% <= 100%
    if (s01 + s03 > 100) {
      if (changedId === "calcS01") {
        s03 = Math.max(0, 100 - s01);
        document.getElementById("calcS03").value = s03;
      } else {
        s01 = Math.max(0, 100 - s03);
        document.getElementById("calcS01").value = s01;
      }
    }
    document.getElementById("calcS01Num").value = s01.toFixed(1);
    document.getElementById("calcS03Num").value = s03.toFixed(1);

    const ratio = Math.log2((s01 + 1) / (s03 + 1));
    const hasBothZero = (s01 === 0 && s03 === 0);
    const isExactTie = (!hasBothZero && Math.abs(s01 - s03) < 1e-6);
    const shareStr = hasBothZero ? "Undefined (0/0)" : `${(100 * s01 / (s01 + s03)).toFixed(1)}%`;
    const R = D.scicb_calc.R, NR = D.scicb_calc.NR;
    const pctR  = Math.round(100 * R.filter((v) => v <= ratio).length / R.length);
    const pctNR = Math.round(100 * NR.filter((v) => v <= ratio).length / NR.length);
    const interp = hasBothZero ? `<span style="color:#4b5563;">Neither S01 nor S03 detected</span>`
                 : (isExactTie ? `<span style="color:#4b5563;font-weight:600;">Balanced (Tie: S01 = S03)</span>`
                 : (ratio > 0.0 ? `<span style="color:var(--s01);font-weight:600;">Stress-skewed (&gt; NR med 0.00)</span>`
                 : (ratio <= -2.53 ? `<span style="color:var(--s03);font-weight:600;">TRM-skewed (&le; R med &minus;2.53)</span>`
                 : `<span style="color:#4b5563;font-weight:600;">Intermediate (R &minus;2.53 to NR 0.00)</span>`)));

    document.getElementById("calcResult").innerHTML = `
      <div class="calc-cell"><div class="calc-k">log₂((S01%+1)/(S03%+1))</div><div class="calc-v">${ratio >= 0 ? "+" : ""}${ratio.toFixed(2)}</div></div>
      <div class="calc-cell"><div class="calc-k">Two-State S01/(S01+S03)</div><div class="calc-v" style="${hasBothZero ? 'font-size:13px;' : ''}">${shareStr}</div></div>
      <div class="calc-cell"><div class="calc-k">Reference Percentile (n=331)</div><div style="font-size:12px;margin-top:2px;font-variant-numeric:tabular-nums;">${pctR}th R · ${pctNR}th NR<br/>${interp}</div></div>
    `;

    const W = 540, H = 225, mL = 44, mR = 18, mT = 16, mB = 34;
    const minX = -6, maxX = 6;
    const sx = (v) => mL + ((Math.max(minX, Math.min(maxX, v)) - minX) / (maxX - minX)) * (W - mL - mR);
    const sy = (f) => H - mB - f * (H - mT - mB);
    const ecdfPts = (arr) => arr.map((v, i) => `${sx(v)},${sy((i + 1) / arr.length)}`).join(" ");
    let svg = `<svg width="100%" viewBox="0 0 ${W} ${H}">`;
    [0, 0.25, 0.5, 0.75, 1.0].forEach((v) => {
      svg += `<line x1="${mL}" y1="${sy(v)}" x2="${W - mR}" y2="${sy(v)}" stroke="#edf1f6"/>`;
      svg += `<text x="${mL - 6}" y="${sy(v) + 3.5}" text-anchor="end" font-size="9.5" fill="#64748b">${v.toFixed(2)}</text>`;
    });
    svg += `<polyline points="${ecdfPts(R)}" fill="none" stroke="#2e7d6b" stroke-width="2.1"/>`;
    svg += `<polyline points="${ecdfPts(NR)}" fill="none" stroke="#c84b31" stroke-width="2.1"/>`;
    svg += `<line x1="${sx(ratio)}" y1="${mT}" x2="${sx(ratio)}" y2="${H - mB}" stroke="#111827" stroke-width="1.8" stroke-dasharray="4,2"/>`;
    svg += `<circle cx="${sx(ratio)}" cy="${mT + 6}" r="4" fill="#111827"/>`;
    svg += `<text x="${mL + 8}" y="${mT + 14}" font-size="10.4" font-weight="600" fill="#2e7d6b">— Responders (n=205, med −2.53)</text>`;
    svg += `<text x="${mL + 8}" y="${mT + 28}" font-size="10.4" font-weight="600" fill="#c84b31">— Non-responders (n=126, med 0.00)</text>`;
    [-6, -3, 0, 3, 6].forEach((v) => svg += `<text x="${sx(v)}" y="${H - 15}" text-anchor="middle" font-size="10" fill="#475569">${v}</text>`);
    svg += `<text x="${(mL + W - mR) / 2}" y="${H - 2}" text-anchor="middle" font-size="10.2" fill="#5b6776">log₂((S01%+1)/(S03%+1)) Empirical CDF (gdTMap AUC = 0.674, P = 9.8×10⁻⁸)</text></svg>`;
    document.getElementById("calcDistSvg").innerHTML = svg;
  }
  ["calcS01", "calcS03"].forEach((id) => document.getElementById(id).addEventListener("input", () => renderCalculator(id)));
  document.getElementById("calcS01Num").addEventListener("change", (e) => { document.getElementById("calcS01").value = e.target.value; renderCalculator("calcS01"); });
  document.getElementById("calcS03Num").addEventListener("change", (e) => { document.getElementById("calcS03").value = e.target.value; renderCalculator("calcS03"); });

  const CODE_SNIPPETS = {
    py: `# Install gdTMap v2 (Python, bundled 0.77-MB frozen pan-cancer reference)
pip install -e ./gdTMap

import scanpy as sc
from gdtmap import GDTRefModel, gate_gdt_lineage, filter_contaminants
from gdtmap import map_gdt_subtypes, score_sample_clinical_axis

adata = sc.read_h5ad("query_tnk.h5ad")
ref   = GDTRefModel.load_default()

# 1. Two-tier human γδ T purification (retains CD8A+ Vδ1, rejects NK/doublets)
t1 = gate_gdt_lineage(adata, inplace=True)
gdt = adata[t1["gdt_tier1_pass"]].copy()
t2 = filter_contaminants(gdt, ref, threshold=0.5, inplace=True)
gdt = gdt[t2["gdt_tier2_pass"]].copy()

# 2. Soft-ridge batch-aligned 15-subtype mapping & clinical axis scoring
mapped = map_gdt_subtypes(gdt, ref, batch_key="dataset", inplace=True)
clinical = score_sample_clinical_axis(gdt.obs, sample_col="sample")`,
    r: `# Install pure-R gdTMapR (zero Python/reticulate deps; Seurat v4/v5 ready)
devtools::install_local("./gdTMapR")

library(Seurat)
library(gdTMapR)

# 1. Load bundled frozen pan-cancer reference (exact parity with Python v2)
ref <- load_gdtmap_reference()

# 2. One-line Seurat workflow: purify -> map S01-S15 -> score S01:S03 axis
seu_gdt <- run_gdtmap_seurat(
  seu_tnk,
  ref = ref,
  batch_col = "dataset",
  filter_cells = TRUE
)
head(seu_gdt@meta.data[, c("gdtmap_subtype_id", "gdtmap_certainty", "gdtmap_is_ood")])
clin_df <- score_sample_clinical_axis_r(seu_gdt@meta.data, sample_col = "sample")`,
    cli: `# Single-command CLI pipeline on any query .h5ad file
gdtmap run query_tnk.h5ad \\
  --out results/ \\
  --batch-key dataset \\
  --sample-key sample`
  };
  let codeLang = "py";
  function renderCodePane() {
    const pane = document.getElementById("codePane");
    const txt = CODE_SNIPPETS[codeLang];
    pane.innerHTML = `<div class="code-box"><button class="copy-btn" id="copyCodeBtn">Copy</button><pre>${txt.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre></div>`;
    document.getElementById("copyCodeBtn").addEventListener("click", () => {
      navigator.clipboard?.writeText(txt);
      document.getElementById("copyCodeBtn").textContent = "Copied";
      setTimeout(() => { const b = document.getElementById("copyCodeBtn"); if (b) b.textContent = "Copy"; }, 1200);
    });
  }
  document.querySelectorAll("#codeLangGroup .subtab-btn").forEach((b) => b.addEventListener("click", () => {
    codeLang = b.dataset.lang;
    document.querySelectorAll("#codeLangGroup .subtab-btn").forEach((x) => x.classList.toggle("active", x === b));
    renderCodePane();
  }));

  function bindTips(container) {
    container.querySelectorAll("[data-tip]").forEach((el) => {
      el.addEventListener("mousemove", (e) => showTip(e, el.getAttribute("data-tip")));
      el.addEventListener("mouseleave", hideTip);
    });
  }

  // Initial render
  renderSubtypeCard();
  renderTSNE();
  window.addEventListener("resize", () => {
    if (document.getElementById("tab-atlas").classList.contains("active")) renderTSNE();
  });
})();
