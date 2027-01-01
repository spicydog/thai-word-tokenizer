/**
 * TWS v2.0 — 20-Theme Interactive Audition Bar & Visual Swatch Gallery (demo/theme-picker.js)
 * Zero external dependencies. Shares selected theme across index.html and thesis.html
 * via localStorage ("tws_v2_theme") and ?theme=01..20 query parameter.
 */
(function () {
  "use strict";

  const STORAGE_KEY = "tws_v2_theme";

  const THEMES = [
    {
      id: "01",
      group: "1. โทนสว่างคลีนทันสมัย (Modern Light)",
      name: "Nordic Precision",
      desc: "ฟ้าโคบอลต์-สเลท คลีน คมชัด มาตรฐานเว็บเทคโนโลยียุคใหม่",
      scheme: "light",
      bg: "#f3f6fc",
      surface: "#ffffff",
      text: "#0f172a",
      accent: "#0b5ed7",
      compound: "#e3f7ec",
      compoundFg: "#0a6134",
      border: "#d5dfed",
      radius: "10px",
    },
    {
      id: "02",
      group: "1. โทนสว่างคลีนทันสมัย (Modern Light)",
      name: "KMUTT Heritage",
      desc: "ครีมงาช้าง-ส้มแสด มจธ. ตัดเขียวมรกต อบอุ่นมีเอกลักษณ์",
      scheme: "light",
      bg: "#fbf8f4",
      surface: "#ffffff",
      text: "#1f1610",
      accent: "#d9480f",
      compound: "#e3f7f1",
      compoundFg: "#085f49",
      border: "#e7d9c9",
      radius: "9px",
    },
    {
      id: "03",
      group: "1. โทนสว่างคลีนทันสมัย (Modern Light)",
      name: "Swiss Editorial Grid",
      desc: "ขาว-ดำ มินิมอลสวิสกริด มุมเหลี่ยมคม 0px ตัดสีแดงชาด",
      scheme: "light",
      bg: "#f7f7f7",
      surface: "#ffffff",
      text: "#0a0a0a",
      accent: "#d92323",
      compound: "#e6f5ec",
      compoundFg: "#095428",
      border: "#111111",
      radius: "0px",
    },
    {
      id: "04",
      group: "1. โทนสว่างคลีนทันสมัย (Modern Light)",
      name: "Emerald Botanical",
      desc: "เขียวมรกต-มินต์อ่อน มุมโค้งมนละมุน สบายตาเป็นธรรมชาติ",
      scheme: "light",
      bg: "#eef6f2",
      surface: "#ffffff",
      text: "#0c241b",
      accent: "#087f5b",
      compound: "#e0f2fe",
      compoundFg: "#075985",
      border: "#c8dfd4",
      radius: "13px",
    },
    {
      id: "05",
      group: "1. โทนสว่างคลีนทันสมัย (Modern Light)",
      name: "Iris Frost Glass",
      desc: "ม่วงคราม AI ยุคใหม่ พื้นหลังไล่เฉดพาสเทลพร้อมการ์ดกระจกโปร่งแสง",
      scheme: "light",
      bg: "#eef1ff",
      surface: "#ffffff",
      text: "#181438",
      accent: "#5538ee",
      compound: "#dcfce7",
      compoundFg: "#065f46",
      border: "#b8baf0",
      radius: "14px",
    },
    {
      id: "06",
      group: "2. โทนสิ่งพิมพ์ & คาแรกเตอร์ชัด (Editorial & Craft)",
      name: "Academic Parchment",
      desc: "กระดาษถนอมสายตาสไตล์วารสารวิชาการ หัวข้อ Serif สีน้ำเงิน Oxford",
      scheme: "light",
      bg: "#f4efe4",
      surface: "#fffdf8",
      text: "#1e242b",
      accent: "#1d3557",
      compound: "#e7f2e4",
      compoundFg: "#265423",
      border: "#dcd3c0",
      radius: "5px",
    },
    {
      id: "07",
      group: "2. โทนสิ่งพิมพ์ & คาแรกเตอร์ชัด (Editorial & Craft)",
      name: "Neo-Brutalist Pop",
      desc: "ขอบหมึกดำหนา 2px พร้อมเงาตัดคม 4px สไตล์เว็บอินดี้สุดป๊อป",
      scheme: "light",
      bg: "#f4efe6",
      surface: "#ffffff",
      text: "#111827",
      accent: "#2563eb",
      compound: "#bbf7d0",
      compoundFg: "#052e16",
      border: "#111827",
      radius: "8px",
      brutal: true,
    },
    {
      id: "08",
      group: "2. โทนสิ่งพิมพ์ & คาแรกเตอร์ชัด (Editorial & Craft)",
      name: "Siam Kram & Gold",
      desc: "ครามสยามตัดขอบทองคำโบราณ สุขุม สง่างามร่วมสมัย",
      scheme: "light",
      bg: "#f2f5f9",
      surface: "#ffffff",
      text: "#112240",
      accent: "#1b3b6f",
      compound: "#fbf3dc",
      compoundFg: "#6b4c05",
      border: "#c59b27",
      radius: "8px",
    },
    {
      id: "09",
      group: "2. โทนสิ่งพิมพ์ & คาแรกเตอร์ชัด (Editorial & Craft)",
      name: "Kyoto Matcha & Wood",
      desc: "เอิร์ธโทนเซรามิกญี่ปุ่น เขียวมัทฉะอูจิ เรียบง่ายและผ่อนคลาย",
      scheme: "light",
      bg: "#f1ede4",
      surface: "#fbf9f4",
      text: "#22291f",
      accent: "#3a6b3e",
      compound: "#dceee6",
      compoundFg: "#13533d",
      border: "#d5cebe",
      radius: "10px",
    },
    {
      id: "10",
      group: "2. โทนสิ่งพิมพ์ & คาแรกเตอร์ชัด (Editorial & Craft)",
      name: "Solarized Light Lab",
      desc: "พาเลตต์ Solarized ระดับตำนานของโปรแกรมเมอร์ ตัดแสงสะท้อน",
      scheme: "light",
      bg: "#fdf6e3",
      surface: "#fffbf0",
      text: "#073642",
      accent: "#1e73be",
      compound: "#dceee8",
      compoundFg: "#0b5e56",
      border: "#d6ceb8",
      radius: "7px",
    },
    {
      id: "11",
      group: "3. โทนมืดสายนักพัฒนา (Developer Dark)",
      name: "Midnight Obsidian",
      desc: "น้ำเงินมิดไนท์เข้ม ตัดฟ้าสว่างและเขียวมรกตนีออน คมชัดทุกกราฟ",
      scheme: "dark",
      bg: "#090e17",
      surface: "#111927",
      text: "#ecf2fc",
      accent: "#63a7ff",
      compound: "#113625",
      compoundFg: "#6ee7a8",
      border: "#26364f",
      radius: "10px",
    },
    {
      id: "12",
      group: "3. โทนมืดสายนักพัฒนา (Developer Dark)",
      name: "Carbon Linear OLED",
      desc: "ดำสนิทสไตล์ Linear / Vercel ขอบบางเฉียบ เรียบหรูระดับโปร",
      scheme: "dark",
      bg: "#060608",
      surface: "#0f1014",
      text: "#f4f5f8",
      accent: "#8b9dff",
      compound: "#102a22",
      compoundFg: "#6ee7b7",
      border: "#242731",
      radius: "7px",
    },
    {
      id: "13",
      group: "3. โทนมืดสายนักพัฒนา (Developer Dark)",
      name: "GitHub Dark Dimmed",
      desc: "เทาเข้ม GitHub Dimmed คุ้นเคย อ่านโค้ดและตารางได้นานไม่ล้าสายตา",
      scheme: "dark",
      bg: "#1c2128",
      surface: "#22272e",
      text: "#adbac7",
      accent: "#539bf5",
      compound: "#1b3826",
      compoundFg: "#7ce38b",
      border: "#373e47",
      radius: "6px",
    },
    {
      id: "14",
      group: "3. โทนมืดสายนักพัฒนา (Developer Dark)",
      name: "Dracula Night",
      desc: "ม่วงแดรกคูลา-เขียวมินต์นีออน สีสันจัดจ้านยอดนิยมในหมู่ IDE",
      scheme: "dark",
      bg: "#191a23",
      surface: "#232533",
      text: "#f8f8f2",
      accent: "#bd93f9",
      compound: "#143826",
      compoundFg: "#69ff94",
      border: "#3c4059",
      radius: "9px",
    },
    {
      id: "15",
      group: "3. โทนมืดสายนักพัฒนา (Developer Dark)",
      name: "Tokyo Night Storm",
      desc: "ครามโตเกียวยามค่ำคืน นุ่มลึกด้วยแสงสีฟ้าครามและเขียวน้ำทะเล",
      scheme: "dark",
      bg: "#16161e",
      surface: "#1f2335",
      text: "#c0caf5",
      accent: "#7aa2f7",
      compound: "#153636",
      compoundFg: "#73daca",
      border: "#333b57",
      radius: "10px",
    },
    {
      id: "16",
      group: "4. โทนพิเศษเอกลักษณ์สูง (Signature & Futuristic)",
      name: "Matrix Phosphor CRT",
      desc: "จอเทอร์มินัลแฮกเกอร์เขียวฟอสเฟอร์ ฟอนต์ Monospace ทั้งหน้า",
      scheme: "dark",
      bg: "#040a06",
      surface: "#08130b",
      text: "#d7fce2",
      accent: "#4ade80",
      compound: "#123820",
      compoundFg: "#86efac",
      border: "#2b7a44",
      radius: "3px",
    },
    {
      id: "17",
      group: "4. โทนพิเศษเอกลักษณ์สูง (Signature & Futuristic)",
      name: "Nord Polar Night",
      desc: "ฟ้าหม่นขั้วโลกเหนือ สงบ นุ่มนวล คอนทราสต์พอดีตาแบบสแกนดิเนเวีย",
      scheme: "dark",
      bg: "#242933",
      surface: "#2e3440",
      text: "#eceff4",
      accent: "#88c0d0",
      compound: "#2e4033",
      compoundFg: "#c2ddb0",
      border: "#434c5e",
      radius: "8px",
    },
    {
      id: "18",
      group: "4. โทนพิเศษเอกลักษณ์สูง (Signature & Futuristic)",
      name: "Catppuccin Mocha",
      desc: "ดาร์กพาสเทลมอคค่า-ลาเวนเดอร์ มุมมน 20px น่ารักและอบอุ่น",
      scheme: "dark",
      bg: "#151520",
      surface: "#1e1e2e",
      text: "#cdd6f4",
      accent: "#cba6f7",
      compound: "#1e382b",
      compoundFg: "#a6e3a1",
      border: "#383a52",
      radius: "13px",
    },
    {
      id: "19",
      group: "4. โทนพิเศษเอกลักษณ์สูง (Signature & Futuristic)",
      name: "Royal Espresso & Gold",
      desc: "ดำเอสเพรสโซตัดทองแชมเปญและหยก หรูหรา พรีเมียม",
      scheme: "dark",
      bg: "#100d0b",
      surface: "#191512",
      text: "#f7efe6",
      accent: "#f5b027",
      compound: "#123326",
      compoundFg: "#6ee7b7",
      border: "#6b5335",
      radius: "8px",
    },
    {
      id: "20",
      group: "4. โทนพิเศษเอกลักษณ์สูง (Signature & Futuristic)",
      name: "Cyberpunk Horizon",
      desc: "ไวโอเล็ตอวกาศ-ไซอันเรืองแสง ล้ำยุคโดดเด่นสะดุดตา",
      scheme: "dark",
      bg: "#090514",
      surface: "#140e28",
      text: "#f3efff",
      accent: "#22d3ee",
      compound: "#123828",
      compoundFg: "#6ee7b7",
      border: "#06b6d4",
      radius: "10px",
    },
  ];

  globalThis.TWS_THEMES = THEMES;

  function normalizeThemeId(raw) {
    if (!raw) return null;
    const digits = String(raw).trim().padStart(2, "0");
    return THEMES.some((t) => t.id === digits) ? digits : null;
  }

  function getInitialThemeId() {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = normalizeThemeId(params.get("theme"));
      if (fromUrl) return fromUrl;
    } catch (_) {}
    try {
      const fromStorage = normalizeThemeId(localStorage.getItem(STORAGE_KEY));
      if (fromStorage) return fromStorage;
    } catch (_) {}
    return "01";
  }

  let currentThemeId = getInitialThemeId();

  function applyTheme(id, updateUrl) {
    const validId = normalizeThemeId(id) || "01";
    const meta = THEMES.find((t) => t.id === validId) || THEMES[0];
    currentThemeId = meta.id;

    document.documentElement.setAttribute("data-theme", meta.id);
    const schemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (schemeMeta) {
      schemeMeta.content = meta.scheme;
    }

    try {
      localStorage.setItem(STORAGE_KEY, meta.id);
    } catch (_) {}

    if (updateUrl && window.history && window.history.replaceState) {
      try {
        const u = new URL(window.location.href);
        u.searchParams.set("theme", meta.id);
        window.history.replaceState({}, "", u.toString());
      } catch (_) {}
    }

    // Sync UI controls if mounted
    const sel = document.getElementById("theme-quick-select");
    if (sel && sel.value !== meta.id) sel.value = meta.id;

    const badge = document.getElementById("nav-theme-badge");
    if (badge) badge.textContent = `#${meta.id}`;

    const descEl = document.getElementById("audition-theme-desc");
    if (descEl) descEl.textContent = meta.desc;

    document.querySelectorAll(".theme-swatch-card").forEach((card) => {
      const active = card.getAttribute("data-theme-card") === meta.id;
      card.setAttribute("data-active", active ? "true" : "false");
      const btnLbl = card.querySelector(".swatch-pick-label");
      if (btnLbl) btnLbl.textContent = active ? "✓ กำลังใช้งาน" : "เลือกธีมนี้";
    });

    // Keep cross-page links carrying ?theme=XX so file:// or static browsing stays synced
    document.querySelectorAll("a[data-carry-theme]").forEach((a) => {
      const base = a.getAttribute("data-base-href") || a.getAttribute("href").split("?")[0];
      a.setAttribute("data-base-href", base);
      const [pathPart, hashPart] = base.split("#");
      a.setAttribute(
        "href",
        `${pathPart}?theme=${meta.id}${hashPart ? "#" + hashPart : ""}`
      );
    });

    if (typeof globalThis.__syncTwsNavbar === "function") {
      globalThis.__syncTwsNavbar();
    }
  }

  // Apply immediately before DOM finishes painting if possible
  applyTheme(currentThemeId, false);

  function stepTheme(delta) {
    const idx = THEMES.findIndex((t) => t.id === currentThemeId);
    const nextIdx = (idx + delta + THEMES.length) % THEMES.length;
    applyTheme(THEMES[nextIdx].id, true);
  }

  function mountThemePickerUI() {
    // 1. Populate <select id="theme-quick-select"> grouped by category
    const sel = document.getElementById("theme-quick-select");
    if (sel) {
      sel.innerHTML = "";
      const groups = new Map();
      for (const t of THEMES) {
        if (!groups.has(t.group)) groups.set(t.group, []);
        groups.get(t.group).push(t);
      }
      for (const [gName, items] of groups.entries()) {
        const og = document.createElement("optgroup");
        og.label = gName;
        for (const t of items) {
          const opt = document.createElement("option");
          opt.value = t.id;
          opt.textContent = `#${t.id} — ${t.name} (${t.scheme === "dark" ? "Dark" : "Light"})`;
          og.appendChild(opt);
        }
        sel.appendChild(og);
      }
      sel.value = currentThemeId;
      sel.addEventListener("change", () => applyTheme(sel.value, true));
    }

    const prevBtn = document.getElementById("btn-prev-theme");
    const nextBtn = document.getElementById("btn-next-theme");
    if (prevBtn) prevBtn.addEventListener("click", () => stepTheme(-1));
    if (nextBtn) nextBtn.addEventListener("click", () => stepTheme(1));

    // 2. Build 20-Theme Visual Gallery Dialog
    const dialog = document.getElementById("theme-gallery-dialog");
    const gridRoot = document.getElementById("theme-gallery-grid");
    if (dialog && gridRoot) {
      gridRoot.innerHTML = "";
      const groups = new Map();
      for (const t of THEMES) {
        if (!groups.has(t.group)) groups.set(t.group, []);
        groups.get(t.group).push(t);
      }

      for (const [gName, items] of groups.entries()) {
        const sec = document.createElement("section");
        sec.className = "theme-group-block";
        const h = document.createElement("h3");
        h.className = "theme-group-title";
        h.textContent = gName;
        sec.appendChild(h);

        const grid = document.createElement("div");
        grid.className = "theme-cards-grid";

        for (const t of items) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "theme-swatch-card";
          btn.setAttribute("data-theme-card", t.id);

          const brutalShadow = t.brutal ? "box-shadow: 3px 3px 0 #111827; border-width: 2px;" : "";
          btn.innerHTML =
            `<div class="swatch-preview" style="background:${t.bg}; color:${t.text}; border-radius:${t.radius}; border:1px solid ${t.border}; ${brutalShadow}">` +
            `<div class="swatch-mini-top" style="background:${t.surface}; border-block-end:1px solid ${t.border};">` +
            `<span class="swatch-dot" style="background:${t.accent};"></span>` +
            `<span style="font-weight:800;font-size:0.74rem;">#${t.id} ${t.name}</span>` +
            `<span class="swatch-mode-tag" style="border:1px solid ${t.border};">${t.scheme === "dark" ? "DARK" : "LIGHT"}</span>` +
            `</div>` +
            `<div class="swatch-mini-body">` +
            `<span class="swatch-tok" style="background:${t.surface}; border:1px solid ${t.border}; border-radius:${t.radius};">น้อง</span>` +
            `<span class="swatch-tok" style="background:${t.compound}; color:${t.compoundFg}; border:1px solid ${t.compoundFg}; border-radius:${t.radius}; font-weight:700;">ตากลม</span>` +
            `<span class="swatch-tok" style="background:${t.surface}; border:1px solid ${t.border}; border-radius:${t.radius};">เดิน</span>` +
            `<span class="swatch-cta" style="background:${t.accent}; color:${t.scheme === "dark" ? "#081018" : "#fff"}; border-radius:${t.radius};">ตัดคำ</span>` +
            `</div>` +
            `</div>` +
            `<div class="swatch-meta">` +
            `<div class="swatch-title-row"><strong>#${t.id} ${t.name}</strong><span class="swatch-pick-label">เลือกธีมนี้</span></div>` +
            `<p class="swatch-desc">${t.desc}</p>` +
            `</div>`;

          btn.addEventListener("click", () => {
            applyTheme(t.id, true);
            dialog.close();
          });
          grid.appendChild(btn);
        }

        sec.appendChild(grid);
        gridRoot.appendChild(sec);
      }

      document.querySelectorAll("[data-open-theme-gallery]").forEach((trigger) => {
        trigger.addEventListener("click", () => dialog.showModal());
      });

      // Safari light-dismiss fallback
      if (!("closedBy" in HTMLDialogElement.prototype)) {
        dialog.addEventListener("click", (event) => {
          if (event.target !== dialog) return;
          const rect = dialog.getBoundingClientRect();
          const inside =
            rect.top <= event.clientY &&
            event.clientY <= rect.top + rect.height &&
            rect.left <= event.clientX &&
            event.clientX <= rect.left + rect.width;
          if (!inside) dialog.close();
        });
      }
    }

    // Keyboard shortcut: Alt + Left / Alt + Right to flip rapidly through 20 themes!
    document.addEventListener("keydown", (ev) => {
      if (ev.altKey && !ev.ctrlKey && !ev.metaKey) {
        if (ev.key === "ArrowRight") {
          ev.preventDefault();
          stepTheme(1);
        } else if (ev.key === "ArrowLeft") {
          ev.preventDefault();
          stepTheme(-1);
        }
      }
    });

    applyTheme(currentThemeId, false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountThemePickerUI);
  } else {
    mountThemePickerUI();
  }

  globalThis.TWSThemePicker = { applyTheme, stepTheme, THEMES };
})();
