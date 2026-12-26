const KEY_STORAGE = "sceneframe_gemini_api_key";
const MODEL_STORAGE = "sceneframe_gemini_model";
const LANG_STORAGE = "sceneframe_lang";
const PROJECTS_STORAGE = "sceneframe_projects_v1";
const ACTIVE_PROJ_STORAGE = "sceneframe_active_id_v1";
const DEFAULT_MODEL = "gemini-nano-banana-3";

let lang = localStorage.getItem(LANG_STORAGE) || ((navigator.language || "ko").toLowerCase().startsWith("ko") ? "ko" : "en");
let tpl = "ad";
let panelCount = 4;
let ratio = "9:16";
let panels = [];
let projects = [];
let activeProjectId = "";
let uploadTargetIdx = -1;
let saveTimer = null;

function makeId() {
  return "sf_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
}

function loadProjectsStore() {
  try {
    const raw = JSON.parse(localStorage.getItem(PROJECTS_STORAGE) || "[]");
    if (Array.isArray(raw)) projects = raw;
  } catch {
    projects = [];
  }
  activeProjectId = localStorage.getItem(ACTIVE_PROJ_STORAGE) || "";
}

function updateSaveIndicator(txt) {
  const el = document.getElementById("save-ind");
  if (el) el.textContent = txt;
}

function updateProjectCount() {
  const el = document.getElementById("proj-count");
  if (el) el.textContent = String(projects.length);
}

function persistProjects() {
  try {
    localStorage.setItem(PROJECTS_STORAGE, JSON.stringify(projects));
    localStorage.setItem(ACTIVE_PROJ_STORAGE, activeProjectId);
    updateSaveIndicator(lang === "en" ? "Saved" : "자동 저장됨");
  } catch {
    // Quota fallback: strip large base64 images so text boards always persist safely
    try {
      const light = projects.map(pr => ({
        ...pr,
        panels: (pr.panels || []).map(p => ({
          ...p,
          imgUrl: String(p.imgUrl || "").startsWith("data:") ? "" : p.imgUrl
        }))
      }));
      localStorage.setItem(PROJECTS_STORAGE, JSON.stringify(light));
      localStorage.setItem(ACTIVE_PROJ_STORAGE, activeProjectId);
      updateSaveIndicator(lang === "en" ? "Saved (text only)" : "텍스트만 저장됨");
    } catch {
      updateSaveIndicator(lang === "en" ? "Save full" : "저장 공간 부족");
    }
  }
  updateProjectCount();
}

function saveActiveProject(immediate = false) {
  const run = () => {
    const topic = document.getElementById("input-topic")?.value?.trim() || (lang === "en" ? "Untitled Board" : "제목 없는 보드");
    const snapshot = {
      id: activeProjectId || makeId(),
      title: topic,
      tpl,
      panelCount,
      ratio,
      panels: panels.map(p => ({
        role: p.role,
        dur: p.dur,
        angle: p.angle,
        headline: p.headline,
        caption: p.caption,
        prompt: p.prompt,
        imgUrl: p.imgUrl || ""
      })),
      updatedAt: Date.now()
    };
    activeProjectId = snapshot.id;
    const idx = projects.findIndex(p => p.id === snapshot.id);
    if (idx >= 0) projects[idx] = snapshot;
    else projects.unshift(snapshot);
    persistProjects();
  };
  clearTimeout(saveTimer);
  if (immediate) run();
  else {
    updateSaveIndicator(lang === "en" ? "Saving..." : "저장 중...");
    saveTimer = setTimeout(run, 250);
  }
}

function loadProjectIntoUI(proj) {
  if (!proj) return;
  activeProjectId = proj.id;
  localStorage.setItem(ACTIVE_PROJ_STORAGE, activeProjectId);
  tpl = proj.tpl || "ad";
  panelCount = Number(proj.panelCount) || (proj.panels?.length || 4);
  ratio = proj.ratio || "9:16";
  document.getElementById("input-topic").value = proj.title || "";
  document.querySelectorAll("[data-tpl]").forEach(x => x.classList.toggle("active", x.dataset.tpl === tpl));
  document.querySelectorAll("[data-count]").forEach(x => x.classList.toggle("active", Number(x.dataset.count) === panelCount));
  document.querySelectorAll("[data-ratio]").forEach(x => x.classList.toggle("active", x.dataset.ratio === ratio));
  panels = (proj.panels || []).map((p, idx) => ({
    idx,
    role: p.role || `SCENE ${idx + 1}`,
    dur: Number(p.dur) || 5,
    angle: p.angle || "",
    headline: p.headline || "",
    caption: p.caption || "",
    prompt: p.prompt || "",
    imgUrl: p.imgUrl || SAMPLE_FRAMES[idx % SAMPLE_FRAMES.length],
    err: "",
    loading: false
  }));
  renderBoard();
  updateProjectCount();
}

function formatSavedTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function renderProjectDrawer() {
  const en = lang === "en";
  const listEl = document.getElementById("proj-list");
  if (!listEl) return;
  const sorted = [...projects].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  listEl.innerHTML = sorted.map(pr => {
    const dur = (pr.panels || []).reduce((s, p) => s + Number(p.dur || 0), 0);
    const activeCls = pr.id === activeProjectId ? "active" : "";
    return `<div class="proj-item ${activeCls}" data-pid="${esc(pr.id)}">
      <div class="proj-item-top">
        <div class="proj-item-title">${esc(pr.title || (en ? "Untitled Board" : "제목 없는 보드"))}</div>
      </div>
      <div class="proj-item-meta">${(pr.panels || []).length}${en ? " panels" : "컷"} · ${dur}s · ${esc(pr.ratio || "9:16")} · ${formatSavedTime(pr.updatedAt)}</div>
      <div class="proj-item-actions">
        <button type="button" class="proj-act" data-pact="dup" data-pid="${esc(pr.id)}">${en ? "Duplicate" : "복제"}</button>
        <button type="button" class="proj-act del" data-pact="del" data-pid="${esc(pr.id)}">${en ? "Delete" : "삭제"}</button>
      </div>
    </div>`;
  }).join("");

  listEl.querySelectorAll(".proj-item").forEach(el => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-pact]")) return;
      const found = projects.find(p => p.id === el.dataset.pid);
      if (found) {
        loadProjectIntoUI(found);
        document.getElementById("proj-drawer").hidden = true;
        toast(en ? "Board loaded!" : "보드를 불러왔어요!");
      }
    });
  });
  listEl.querySelectorAll("[data-pact='dup']").forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const orig = projects.find(p => p.id === btn.dataset.pid);
      if (!orig) return;
      const copy = JSON.parse(JSON.stringify(orig));
      copy.id = makeId();
      copy.title = `${orig.title || (en ? "Board" : "보드")} ${en ? "(Copy)" : "(사본)"}`;
      copy.updatedAt = Date.now();
      projects.unshift(copy);
      persistProjects();
      loadProjectIntoUI(copy);
      renderProjectDrawer();
      toast(en ? "Duplicated!" : "보드를 복제했어요!");
    };
  });
  listEl.querySelectorAll("[data-pact='del']").forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.pid;
      projects = projects.filter(p => p.id !== id);
      if (projects.length === 0) {
        activeProjectId = makeId();
        buildStoryboard();
      } else if (activeProjectId === id) {
        loadProjectIntoUI(projects[0]);
      }
      persistProjects();
      renderProjectDrawer();
      toast(en ? "Deleted." : "보드를 삭제했어요.");
    };
  });
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2300);
}

const TEMPLATES = {
  ko: {
    ad: [
      { role: "HOOK", dur: 4, angle: "익스트림 클로즈업 · 빠른 줌인", h: (t) => `아직도 이걸 놓치세요?`, c: (t) => `${t} — 첫 3초 안에 시선을 붙잡는 핵심 한 컷.`, p: (t, r) => `Dramatic extreme close-up product shot for "${t}", crisp rim lighting, clean dark studio backdrop, shallow depth of field, high-contrast commercial photography, aspect ratio ${r}, no text.` },
      { role: "PROBLEM", dur: 5, angle: "아이레벨 · 미디엄 샷", h: (t) => `매번 아쉬웠던 순간`, c: (t) => `기존 방식의 불편함이나 평범한 상황을 대비해 공감을 끌어냅니다.`, p: (t, r) => `Everyday candid scene highlighting the frustrating old problem before using "${t}", slightly muted flat indoor lighting, natural composition, realistic photography, aspect ratio ${r}, no text.` },
      { role: "VALUE", dur: 6, angle: "45도 탑다운 · 슬로우 패닝", h: (t) => `핵심은 단 하나, 이 디테일`, c: (t) => `${t}의 차별점과 실제 사용 장면을 선명하게 보여줍니다.`, p: (t, r) => `Clean editorial lifestyle shot showcasing "${t}" in action, warm directional sunlight, neat minimalist props, crisp textures, commercial look, aspect ratio ${r}, no text.` },
      { role: "PROOF", dur: 5, angle: "디테일 컷 · 매크로", h: (t) => `직접 비교해 보니 확 달라요`, c: (t) => `소재·마감·결과 차이를 한눈에 확인할 수 있는 디테일 샷.`, p: (t, r) => `Macro studio detail shot proving quality of "${t}", sharp focus on texture and craftsmanship, soft gradient background, advertising quality, aspect ratio ${r}, no text.` },
      { role: "USE CASE", dur: 5, angle: "오버더숄더 · 와이드", h: (t) => `일상 어디에나 자연스럽게`, c: (t) => `아침·업무·선물 등 실제 활용 상황을 한 번 더 각인시킵니다.`, p: (t, r) => `Wide lifestyle interior scene featuring "${t}" fitting naturally into a cozy modern home desk, soft ambient daylight, editorial photography, aspect ratio ${r}, no text.` },
      { role: "CTA", dur: 5, angle: "정면 센터 · 정지 히어로", h: (t) => `지금 바로 확인해 보세요`, c: (t) => `프로필 링크 또는 버튼으로 다음 행동을 짧고 명확하게 유도합니다.`, p: (t, r) => `Clean centered hero packshot of "${t}" with generous negative space for headline overlay, crisp studio shadows, modern ad aesthetic, aspect ratio ${r}, no text.` }
    ],
    tip: [
      { role: "HOOK", dur: 4, angle: "정면 타이트 · 텍스트 강조", h: (t) => `${t}, 핵심만 3가지`, c: (t) => `끝까지 보면 시간·비용을 아끼는 핵심 포인트를 먼저 던집니다.`, p: (t, r) => `Bold minimalist studio background with a single clean focal object representing "${t}", strong contrast, soft spotlight, modern creator aesthetic, aspect ratio ${r}, no text.` },
      { role: "STEP 1", dur: 5, angle: "하이 앵글 · 핸드 샷", h: (t) => `첫 번째, 시작을 단순하게`, c: (t) => `초보자도 10초 안에 따라 할 수 있는 첫 번째 단계를 보여줍니다.`, p: (t, r) => `Top-down overhead shot of neat hands organizing tools for "${t}", bright clean daylight, crisp editorial photography, aspect ratio ${r}, no text.` },
      { role: "STEP 2", dur: 6, angle: "사이드 앵글 · 미디엄", h: (t) => `두 번째, 이 실수만 피하세요`, c: (t) => `가장 자주 하는 실수와 바로 고치는 팁을 대비시켜 집중도를 높입니다.`, p: (t, r) => `Side-angle realistic desk workspace demonstrating a smart workflow tip for "${t}", balanced natural lighting, sharp focus, aspect ratio ${r}, no text.` },
      { role: "SUMMARY", dur: 5, angle: "와이드 센터 · 여백 강조", h: (t) => `저장해 두고 바로 써먹기`, c: (t) => `한 줄 요약 + 저장·공유를 유도하는 마무리 컷.`, p: (t, r) => `Clean calm flatlay composition symbolizing clarity and completion for "${t}", generous empty margin for subtitles, soft lighting, aspect ratio ${r}, no text.` },
      { role: "EXAMPLE", dur: 5, angle: "클로즈업 · 비교 프레임", h: (t) => `적용 전과 후의 차이`, c: (t) => `간단한 변화로 결과가 얼마나 깔끔해지는지 보여줍니다.`, p: (t, r) => `Crisp studio comparison mood photograph for "${t}", balanced lighting, minimalist clean surface, editorial look, aspect ratio ${r}, no text.` },
      { role: "CTA", dur: 5, angle: "정면 정지 샷", h: (t) => `다음 편도 궁금하다면 팔로우`, c: (t) => `연속 시리즈 예고와 댓글 질문으로 참여를 끌어냅니다.`, p: (t, r) => `Minimalist dark-to-soft-light studio backdrop with a refined hero object for "${t}", spacious center area, modern typography layout background, aspect ratio ${r}, no text.` }
    ],
    story: [
      { role: "OPENING", dur: 5, angle: "와이드 샷 · 천천히 진입", h: (t) => `이 작은 생각에서 시작했어요`, c: (t) => `브랜드나 프로젝트가 출발한 계기를 담담하게 열어줍니다.`, p: (t, r) => `Atmospheric wide establishing shot evoking the origin story of "${t}", warm morning light through window, cinematic film grain, aspect ratio ${r}, no text.` },
      { role: "TENSION", dur: 5, angle: "미디엄 클로즈업", h: (t) => `처음엔 쉽지 않았습니다`, c: (t) => `시행착오와 고민의 순간을 솔직하게 담아 신뢰를 쌓습니다.`, p: (t, r) => `Thoughtful close-up of sketches and prototypes on a wooden table for "${t}", moody warm side lighting, documentary photography, aspect ratio ${r}, no text.` },
      { role: "TURNING POINT", dur: 5, angle: "로 앵글 · 밝기 전환", h: (t) => `방향을 바꾼 단 하나의 기준`, c: (t) => `가장 중요하게 지킨 원칙 하나를 선명하게 보여줍니다.`, p: (t, r) => `Luminous turning-point studio scene unveiling "${t}" as sunlight breaks through, crisp shadows, hopeful editorial tone, aspect ratio ${r}, no text.` },
      { role: "FINALE", dur: 5, angle: "정면 와이드 · 여운", h: (t) => `이제 당신의 일상 속으로`, c: (t) => `브랜드 메시지와 함께 잔상을 남기며 마무리합니다.`, p: (t, r) => `Serene hero lifestyle frame showcasing "${t}" in peaceful everyday environment, golden hour glow, clean negative space, aspect ratio ${r}, no text.` },
      { role: "CRAFT", dur: 5, angle: "매크로 디테일", h: (t) => `보이지 않는 디테일까지`, c: (t) => `정성과 마감 디테일을 조용한 리듬으로 보여줍니다.`, p: (t, r) => `Intimate macro photograph highlighting fine materials and craft behind "${t}", soft studio light, rich texture, aspect ratio ${r}, no text.` },
      { role: "INVITE", dur: 5, angle: "센터 히어로 컷", h: (t) => `함께 다음 장면을 만들어 주세요`, c: (t) => `방문·체험·댓글로 자연스럽게 연결합니다.`, p: (t, r) => `Minimal clean hero composition of "${t}" with calm gradient backdrop and spacious layout area, modern brand film still, aspect ratio ${r}, no text.` }
    ]
  },
  en: {
    ad: [
      { role: "HOOK", dur: 4, angle: "Extreme close-up · Fast push-in", h: () => `Still overlooking this?`, c: (t) => `Grab attention in the first 3 seconds with "${t}".`, p: (t, r) => `Dramatic extreme close-up product shot for "${t}", crisp rim lighting, clean dark studio backdrop, shallow depth of field, high-contrast commercial photography, aspect ratio ${r}, no text.` },
      { role: "PROBLEM", dur: 5, angle: "Eye-level · Medium shot", h: () => `The usual frustration`, c: () => `Contrast the old, clunky way to build instant empathy.`, p: (t, r) => `Everyday candid scene highlighting the frustrating old problem before using "${t}", slightly muted flat indoor lighting, natural composition, realistic photography, aspect ratio ${r}, no text.` },
      { role: "VALUE", dur: 6, angle: "45° overhead · Slow pan", h: () => `One detail changes everything`, c: (t) => `Show "${t}" in crisp real-world use.`, p: (t, r) => `Clean editorial lifestyle shot showcasing "${t}" in action, warm directional sunlight, neat minimalist props, crisp textures, commercial look, aspect ratio ${r}, no text.` },
      { role: "PROOF", dur: 5, angle: "Macro detail cut", h: () => `See the difference up close`, c: () => `Highlight materials, finish, or clear before/after quality.`, p: (t, r) => `Macro studio detail shot proving quality of "${t}", sharp focus on texture and craftsmanship, soft gradient background, advertising quality, aspect ratio ${r}, no text.` },
      { role: "USE CASE", dur: 5, angle: "Over-the-shoulder · Wide", h: () => `Built for daily flow`, c: () => `Anchor it in morning routines, desk setups, or gifting.`, p: (t, r) => `Wide lifestyle interior scene featuring "${t}" fitting naturally into a cozy modern home desk, soft ambient daylight, editorial photography, aspect ratio ${r}, no text.` },
      { role: "CTA", dur: 5, angle: "Centered hero packshot", h: () => `Try it today`, c: () => `One clear call-to-action with generous headline space.`, p: (t, r) => `Clean centered hero packshot of "${t}" with generous negative space for headline overlay, crisp studio shadows, modern ad aesthetic, aspect ratio ${r}, no text.` }
    ],
    tip: [
      { role: "HOOK", dur: 4, angle: "Tight center · Bold headline", h: (t) => `3 quick tips: ${t}`, c: () => `Lead with the outcome so viewers stay till the end.`, p: (t, r) => `Bold minimalist studio background with a single clean focal object representing "${t}", strong contrast, soft spotlight, modern creator aesthetic, aspect ratio ${r}, no text.` },
      { role: "STEP 1", dur: 5, angle: "Top-down · Hands in frame", h: () => `Start simple`, c: () => `Show the first 10-second move anyone can copy.`, p: (t, r) => `Top-down overhead shot of neat hands organizing tools for "${t}", bright clean daylight, crisp editorial photography, aspect ratio ${r}, no text.` },
      { role: "STEP 2", dur: 6, angle: "Side angle · Medium", h: () => `Skip this common mistake`, c: () => `Pair the pitfall with the quick fix for instant clarity.`, p: (t, r) => `Side-angle realistic desk workspace demonstrating a smart workflow tip for "${t}", balanced natural lighting, sharp focus, aspect ratio ${r}, no text.` },
      { role: "SUMMARY", dur: 5, angle: "Wide center · Open margin", h: () => `Save this for later`, c: () => `Wrap with a crisp takeaway and bookmark prompt.`, p: (t, r) => `Clean calm flatlay composition symbolizing clarity and completion for "${t}", generous empty margin for subtitles, soft lighting, aspect ratio ${r}, no text.` },
      { role: "EXAMPLE", dur: 5, angle: "Close-up comparison frame", h: () => `Before vs. after`, c: () => `Visualize how much cleaner the result becomes.`, p: (t, r) => `Crisp studio comparison mood photograph for "${t}", balanced lighting, minimalist clean surface, editorial look, aspect ratio ${r}, no text.` },
      { role: "CTA", dur: 5, angle: "Static center frame", h: () => `Follow for part 2`, c: () => `Tease the next tip and invite a quick comment.`, p: (t, r) => `Minimalist dark-to-soft-light studio backdrop with a refined hero object for "${t}", spacious center area, modern layout background, aspect ratio ${r}, no text.` }
    ],
    story: [
      { role: "OPENING", dur: 5, angle: "Wide establishing · Slow push", h: () => `It started with one idea`, c: (t) => `Open warmly with the moment behind "${t}".`, p: (t, r) => `Atmospheric wide establishing shot evoking the origin story of "${t}", warm morning light through window, cinematic film grain, aspect ratio ${r}, no text.` },
      { role: "TENSION", dur: 5, angle: "Medium close-up", h: () => `Early drafts were messy`, c: () => `Share honest trial-and-error to build real trust.`, p: (t, r) => `Thoughtful close-up of sketches and prototypes on a wooden table for "${t}", moody warm side lighting, documentary photography, aspect ratio ${r}, no text.` },
      { role: "TURNING POINT", dur: 5, angle: "Low angle · Bright lift", h: () => `The rule we kept`, c: () => `Spot the single principle that shaped the final result.`, p: (t, r) => `Luminous turning-point studio scene unveiling "${t}" as sunlight breaks through, crisp shadows, hopeful editorial tone, aspect ratio ${r}, no text.` },
      { role: "FINALE", dur: 5, angle: "Wide center · Warm linger", h: () => `Made for your everyday`, c: () => `Close calmly with a memorable brand frame.`, p: (t, r) => `Serene hero lifestyle frame showcasing "${t}" in peaceful everyday environment, golden hour glow, clean negative space, aspect ratio ${r}, no text.` },
      { role: "CRAFT", dur: 5, angle: "Macro texture shot", h: () => `Details you can feel`, c: () => `Slow down on quiet craftsmanship and materials.`, p: (t, r) => `Intimate macro photograph highlighting fine materials and craft behind "${t}", soft studio light, rich texture, aspect ratio ${r}, no text.` },
      { role: "INVITE", dur: 5, angle: "Centered hero frame", h: () => `Be part of the next chapter`, c: () => `Guide viewers gently to explore or comment.`, p: (t, r) => `Minimal clean hero composition of "${t}" with calm gradient backdrop and spacious layout area, modern brand film still, aspect ratio ${r}, no text.` }
    ]
  }
};

const SAMPLE_FRAMES = [
  "samples/frame-01.jpg",
  "samples/frame-02.jpg",
  "samples/frame-03.jpg",
  "samples/frame-04.jpg",
  "samples/frame-05.jpg",
  "samples/frame-06.jpg"
];

function buildStoryboard() {
  const en = lang === "en";
  const topic = document.getElementById("input-topic").value.trim() || (en ? "Minimal Ceramic Mug Morning Ad" : "미니멀 세라믹 머그컵 아침 루틴 광고");
  const list = TEMPLATES[lang][tpl].slice(0, panelCount);
  panels = list.map((item, idx) => ({
    idx,
    role: item.role,
    dur: item.dur,
    angle: item.angle,
    headline: item.h(topic),
    caption: item.c(topic),
    prompt: item.p(topic, ratio),
    imgUrl: SAMPLE_FRAMES[idx % SAMPLE_FRAMES.length],
    err: "",
    loading: false
  }));
  renderBoard();
  saveActiveProject(true);
}

function renderBoard() {
  const en = lang === "en";
  const grid = document.getElementById("board-grid");
  const totalSec = panels.reduce((s, p) => s + Number(p.dur || 0), 0);
  document.getElementById("board-title").textContent = en ? `Storyboard · ${panels.length} Panels` : `스토리보드 ${panels.length}컷`;
  document.getElementById("board-duration").textContent = en ? `Total ${totalSec}s` : `총 ${totalSec}초`;

  const ratioCls = ratio === "1:1" ? "r-1-1" : ratio === "16:9" ? "r-16-9" : "r-9-16";
  grid.innerHTML = panels.map((p, i) => `
    <article class="panel-card ${ratioCls}" data-i="${i}">
      <div class="panel-visual">
        <div class="panel-img-wrap">
          <span class="panel-num">0${i + 1}</span>
          ${p.imgUrl
            ? `<img src="${p.imgUrl}" alt="Panel ${i + 1}"/>`
            : `<div class="panel-ph"><b>0${i + 1}</b><span>${p.loading ? (en ? "Generating..." : "생성 중...") : ratio}</span></div>`
          }
        </div>
        <div class="vis-btns">
          <button type="button" class="mini-btn" data-act="upload" data-i="${i}">${en ? "Upload" : "업로드"}</button>
          <button type="button" class="mini-btn primary" data-act="gen" data-i="${i}" ${p.loading ? "disabled" : ""}>${p.loading ? "..." : (p.imgUrl ? (en ? "Retry" : "재생성") : (en ? "AI" : "AI 생성"))}</button>
        </div>
        ${p.err ? `<div class="card-err">${esc(p.err)}</div>` : ""}
      </div>
      <div class="panel-body">
        <div class="panel-top">
          <span class="role-badge">${esc(p.role)}</span>
          <div class="panel-top-right">
            <span class="dur-tag">${p.dur}s · ${esc(p.angle)}</span>
            <button type="button" class="reorder-btn" data-act="up" data-i="${i}" ${i === 0 ? "disabled" : ""} title="${en ? "Move up" : "위로"}">↑</button>
            <button type="button" class="reorder-btn" data-act="down" data-i="${i}" ${i === panels.length - 1 ? "disabled" : ""} title="${en ? "Move down" : "아래로"}">↓</button>
            <button type="button" class="reorder-btn del" data-act="del" data-i="${i}" ${panels.length <= 1 ? "disabled" : ""} title="${en ? "Delete" : "삭제"}">×</button>
          </div>
        </div>
        <input class="inline-title" type="text" data-field="headline" data-i="${i}" value="${esc(p.headline)}" aria-label="${en ? "Headline" : "헤드라인"}" />
        <textarea class="inline-cap" rows="2" data-field="caption" data-i="${i}" aria-label="${en ? "Caption" : "자막"}">${esc(p.caption)}</textarea>
        <details class="prompt-drawer">
          <summary>
            <span class="sum-left">▸ ${en ? "AI Prompt" : "AI 프롬프트"}</span>
            <button type="button" class="copy-link" data-act="copy-p" data-i="${i}">${en ? "Copy" : "복사"}</button>
          </summary>
          <textarea class="prompt-ta" rows="3" data-field="prompt" data-i="${i}">${esc(p.prompt)}</textarea>
        </details>
      </div>
    </article>
  `).join("");

  grid.querySelectorAll("[data-field]").forEach(el => {
    el.addEventListener("input", () => {
      const idx = Number(el.dataset.i);
      panels[idx][el.dataset.field] = el.value;
      saveActiveProject();
    });
  });
  grid.querySelectorAll("[data-act='copy-p']").forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      copyText(panels[Number(btn.dataset.i)].prompt, lang === "en" ? "Prompt copied!" : "프롬프트를 복사했어요!");
    };
  });
  grid.querySelectorAll("[data-act='upload']").forEach(btn => {
    btn.onclick = () => {
      uploadTargetIdx = Number(btn.dataset.i);
      document.getElementById("hidden-file").click();
    };
  });
  grid.querySelectorAll("[data-act='gen']").forEach(btn => {
    btn.onclick = () => generatePanelImage(Number(btn.dataset.i));
  });
  grid.querySelectorAll("[data-act='up']").forEach(btn => {
    btn.onclick = () => {
      const i = Number(btn.dataset.i);
      if (i <= 0) return;
      [panels[i - 1], panels[i]] = [panels[i], panels[i - 1]];
      renderBoard();
      saveActiveProject(true);
    };
  });
  grid.querySelectorAll("[data-act='down']").forEach(btn => {
    btn.onclick = () => {
      const i = Number(btn.dataset.i);
      if (i >= panels.length - 1) return;
      [panels[i], panels[i + 1]] = [panels[i + 1], panels[i]];
      renderBoard();
      saveActiveProject(true);
    };
  });
  grid.querySelectorAll("[data-act='del']").forEach(btn => {
    btn.onclick = () => {
      if (panels.length <= 1) return;
      panels.splice(Number(btn.dataset.i), 1);
      renderBoard();
      saveActiveProject(true);
    };
  });
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    toast(lang === "en" ? "Copy failed — select manually." : "복사 실패 — 직접 선택해 복사해 주세요.");
  }
}

function buildClipHookJson() {
  const topic = document.getElementById("input-topic").value.trim() || "SceneFrame Project";
  const slug = topic.toLowerCase().replace(/[^a-z0-9가-힣]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "sceneframe";
  return {
    id: slug,
    title: topic,
    scenes: panels.map(p => ({
      tag: p.role,
      title: p.headline,
      sub: p.angle,
      caption: p.caption,
      duration: p.dur,
      ...(p.imgUrl ? { bgImage: p.imgUrl } : {})
    }))
  };
}

function friendlyErr(status, fallback) {
  const en = lang === "en";
  if (status === 401) return en ? "401: Invalid API key." : "401: API 키가 올바르지 않습니다.";
  if (status === 403) return en ? "403: Access denied or billing needed." : "403: 권한 또는 결제 설정을 확인하세요.";
  if (status === 404) return en ? "404: Model ID not available." : "404: 모델 ID가 지원되지 않습니다.";
  if (status === 429) return en ? "429: Rate limit. Try again." : "429: 요청 한도 초과. 잠시 후 재시도하세요.";
  return fallback || `HTTP ${status}`;
}

async function callGeminiImage(key, model, promptText, useCfg) {
  const genCfg = { responseModalities: ["IMAGE"] };
  if (useCfg) genCfg.imageConfig = { aspectRatio: ratio };
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: genCfg
    })
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function generatePanelImage(idx) {
  const key = (localStorage.getItem(KEY_STORAGE) || "").trim();
  const model = (localStorage.getItem(MODEL_STORAGE) || DEFAULT_MODEL).trim();
  if (!key) {
    openModal();
    toast(lang === "en" ? "Enter your Gemini API key first." : "먼저 Gemini API 키를 입력하세요.");
    return;
  }
  const p = panels[idx];
  p.loading = true; p.err = "";
  renderBoard();
  try {
    let out = await callGeminiImage(key, model, p.prompt, true);
    if (!out.ok && out.status === 400) out = await callGeminiImage(key, model, p.prompt, false);
    if (!out.ok) throw new Error(friendlyErr(out.status, out.data?.error?.message));
    const parts = out.data?.candidates?.[0]?.content?.parts || [];
    const imgPart = parts.find(x => x?.inlineData?.data || x?.inline_data?.data);
    if (!imgPart) throw new Error(lang === "en" ? "No image returned." : "이미지 응답이 비어 있습니다.");
    const inline = imgPart.inlineData || imgPart.inline_data;
    p.imgUrl = `data:${inline.mimeType || inline.mime_type || "image/png"};base64,${inline.data}`;
    toast(lang === "en" ? `Frame 0${idx + 1} generated!` : `0${idx + 1}번 시안 생성 완료!`);
    saveActiveProject(true);
  } catch (e) {
    p.err = e?.name === "TypeError"
      ? (lang === "en" ? "Network/CORS error calling Gemini API." : "네트워크/CORS 오류: API에 연결할 수 없습니다.")
      : (e.message || String(e));
  } finally {
    p.loading = false;
    renderBoard();
  }
}

/* ---------- Modal ---------- */
const modal = document.getElementById("api-modal");
function openModal() {
  document.getElementById("input-key").value = localStorage.getItem(KEY_STORAGE) || "";
  document.getElementById("input-model").value = localStorage.getItem(MODEL_STORAGE) || DEFAULT_MODEL;
  modal.hidden = false;
}
function closeModal() { modal.hidden = true; }
document.getElementById("btn-api-modal").onclick = openModal;
document.getElementById("btn-close-modal").onclick = closeModal;
modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
document.getElementById("btn-save-key").onclick = () => {
  const k = document.getElementById("input-key").value.trim();
  const m = document.getElementById("input-model").value.trim() || DEFAULT_MODEL;
  if (k) localStorage.setItem(KEY_STORAGE, k);
  localStorage.setItem(MODEL_STORAGE, m);
  closeModal();
  toast(lang === "en" ? "Saved in browser!" : "브라우저에 저장했어요!");
};
document.getElementById("btn-clear-key").onclick = () => {
  localStorage.removeItem(KEY_STORAGE);
  document.getElementById("input-key").value = "";
  toast(lang === "en" ? "API key cleared." : "저장된 API 키를 삭제했어요.");
};

/* ---------- File Upload ---------- */
document.getElementById("hidden-file").addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file || uploadTargetIdx < 0) return;
  const reader = new FileReader();
  reader.onload = () => {
    panels[uploadTargetIdx].imgUrl = String(reader.result || "");
    panels[uploadTargetIdx].err = "";
    renderBoard();
    saveActiveProject(true);
    toast(lang === "en" ? "Image uploaded!" : "이미지를 적용했어요!");
  };
  reader.readAsDataURL(file);
});

/* ---------- i18n ---------- */
function applyLang(next) {
  lang = next === "en" ? "en" : "ko";
  localStorage.setItem(LANG_STORAGE, lang);
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-lang]").forEach(b => b.classList.toggle("active", b.dataset.lang === lang));
  const en = lang === "en";
  document.getElementById("hdr-sub").textContent = en ? "Storyboard Studio" : "스토리보드 · 프롬프트 스튜디오";
  document.getElementById("btn-projects").innerHTML = `${en ? "Boards" : "내 보드"} <span class="proj-count" id="proj-count">${projects.length}</span>`;
  document.getElementById("drawer-title").textContent = en ? "My Storyboards" : "내 스토리보드";
  document.getElementById("btn-new-proj").textContent = en ? "+ New Storyboard" : "+ 새 스토리보드";
  document.getElementById("drawer-note").textContent = en ? "All boards auto-save to browser localStorage." : "모든 보드는 브라우저(localStorage)에 자동 저장됩니다.";
  document.getElementById("save-ind").textContent = en ? "Saved" : "자동 저장됨";
  document.getElementById("btn-api-modal").textContent = en ? "AI Key" : "AI 키";
  document.getElementById("btn-copy-all").textContent = en ? "Copy Prompts" : "전체 프롬프트";
  document.getElementById("hero-title").textContent = en ? "One line → Clean storyboard" : "주제 한 줄로 스토리보드 완성";
  document.getElementById("hero-sub").textContent = en
    ? "Draft scenes, captions & prompts in one calm grid — export straight to ClipHook."
    : "컷별 대본·자막·프롬프트를 바로 정리하고 ClipHook JSON으로 내보내세요.";
  document.getElementById("btn-generate").textContent = en ? "Generate" : "생성";
  document.getElementById("btn-ai-script").textContent = en ? "AI Script" : "AI 대본";
  document.getElementById("btn-play-board").textContent = en ? "▶ Play" : "▶ 재생";
  document.getElementById("btn-add-panel").textContent = en ? "+ Add Frame" : "+ 컷 추가";
  document.getElementById("btn-export-png").textContent = en ? "Board PNG" : "보드 PNG";
  document.getElementById("btn-p-prev").textContent = en ? "Prev" : "이전";
  document.getElementById("btn-p-next").textContent = en ? "Next" : "다음";
  document.getElementById("lbl-template").textContent = en ? "Format" : "유형";
  document.getElementById("tpl-ad").textContent = en ? "Product Ad" : "상품 광고";
  document.getElementById("tpl-tip").textContent = en ? "Tips Short" : "정보형 숏폼";
  document.getElementById("tpl-story").textContent = en ? "Brand Story" : "브랜드 스토리";
  document.getElementById("lbl-panels").textContent = en ? "Panels" : "컷 수";
  document.getElementById("cnt-4").textContent = en ? "4 Panels" : "4컷";
  document.getElementById("cnt-6").textContent = en ? "6 Panels" : "6컷";
  document.getElementById("lbl-ratio").textContent = en ? "Ratio" : "비율";
  document.getElementById("btn-copy-script").textContent = en ? "Copy Script" : "대본 복사";
  document.getElementById("btn-dl-json").textContent = en ? "Save JSON" : "JSON 저장";
  document.getElementById("ftr-free").textContent = en ? "Free in-browser planner · No signup required" : "가입·서버 비용 없이 브라우저에서 무료 동작";
  document.getElementById("ftr-note").textContent = en
    ? "Optional AI frame previews use your own Gemini API key (BYOK), sent directly from your browser to Google without passing through our server."
    : "AI 시안 생성은 선택 기능(BYOK)이며, 입력한 Gemini API 키는 우리 서버를 거치지 않고 브라우저에서 Google API로 직접 전송됩니다.";
  document.getElementById("modal-title").textContent = en ? "Gemini API Key (BYOK)" : "Gemini AI 키 설정 (BYOK)";
  document.getElementById("modal-desc").textContent = en
    ? "Your key is stored only in browser localStorage and sent directly from your browser to the Google Gemini API."
    : "키를 입력하면 각 컷의 참고 시안 이미지를 생성할 수 있습니다. 키는 브라우저(localStorage)에만 저장되며 우리 서버를 거치지 않고 Google Gemini API로 직접 전송됩니다.";
  document.getElementById("lbl-model").textContent = en ? "Model ID" : "모델 ID";
  document.getElementById("lbl-key").textContent = en ? "Gemini API Key" : "Gemini API 키";
  document.getElementById("lnk-aistudio").textContent = en ? "Get a key at Google AI Studio ↗" : "Google AI Studio에서 키 발급받기 ↗";
  document.getElementById("btn-clear-key").textContent = en ? "Clear" : "키 삭제";
  document.getElementById("btn-save-key").textContent = en ? "Save" : "저장";

  const topicEl = document.getElementById("input-topic");
  if (en && topicEl.value === "미니멀 세라믹 머그컵 아침 루틴 광고") topicEl.value = "Minimal Ceramic Mug Morning Ad";
  if (!en && topicEl.value === "Minimal Ceramic Mug Morning Ad") topicEl.value = "미니멀 세라믹 머그컵 아침 루틴 광고";
  buildStoryboard();
}

function applyLangTextOnly(next) {
  lang = next === "en" ? "en" : "ko";
  localStorage.setItem(LANG_STORAGE, lang);
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-lang]").forEach(b => b.classList.toggle("active", b.dataset.lang === lang));
  applyLangLabels();
}

function applyLangLabels() {
  const en = lang === "en";
  document.getElementById("hdr-sub").textContent = en ? "Storyboard Studio" : "스토리보드 · 프롬프트 스튜디오";
  document.getElementById("btn-projects").innerHTML = `${en ? "Boards" : "내 보드"} <span class="proj-count" id="proj-count">${projects.length}</span>`;
  document.getElementById("drawer-title").textContent = en ? "My Storyboards" : "내 스토리보드";
  document.getElementById("btn-new-proj").textContent = en ? "+ New Storyboard" : "+ 새 스토리보드";
  document.getElementById("drawer-note").textContent = en ? "All boards auto-save to browser localStorage." : "모든 보드는 브라우저(localStorage)에 자동 저장됩니다.";
  document.getElementById("save-ind").textContent = en ? "Saved" : "자동 저장됨";
  document.getElementById("btn-api-modal").textContent = en ? "AI Key" : "AI 키";
  document.getElementById("btn-copy-all").textContent = en ? "Copy Prompts" : "전체 프롬프트";
  document.getElementById("hero-title").textContent = en ? "One line → Clean storyboard" : "주제 한 줄로 스토리보드 완성";
  document.getElementById("hero-sub").textContent = en
    ? "Draft scenes, captions & prompts in one calm grid — export straight to ClipHook."
    : "컷별 대본·자막·프롬프트를 바로 정리하고 ClipHook JSON으로 내보내세요.";
  document.getElementById("btn-generate").textContent = en ? "Generate" : "생성";
  document.getElementById("btn-ai-script").textContent = en ? "AI Script" : "AI 대본";
  document.getElementById("btn-play-board").textContent = en ? "▶ Play" : "▶ 재생";
  document.getElementById("btn-add-panel").textContent = en ? "+ Add Frame" : "+ 컷 추가";
  document.getElementById("btn-export-png").textContent = en ? "Board PNG" : "보드 PNG";
  document.getElementById("btn-p-prev").textContent = en ? "Prev" : "이전";
  document.getElementById("btn-p-next").textContent = en ? "Next" : "다음";
  document.getElementById("lbl-template").textContent = en ? "Format" : "유형";
  document.getElementById("tpl-ad").textContent = en ? "Product Ad" : "상품 광고";
  document.getElementById("tpl-tip").textContent = en ? "Tips Short" : "정보형 숏폼";
  document.getElementById("tpl-story").textContent = en ? "Brand Story" : "브랜드 스토리";
  document.getElementById("lbl-panels").textContent = en ? "Panels" : "컷 수";
  document.getElementById("cnt-4").textContent = en ? "4 Panels" : "4컷";
  document.getElementById("cnt-6").textContent = en ? "6 Panels" : "6컷";
  document.getElementById("lbl-ratio").textContent = en ? "Ratio" : "비율";
  document.getElementById("btn-copy-script").textContent = en ? "Copy Script" : "대본 복사";
  document.getElementById("btn-dl-json").textContent = en ? "Save JSON" : "JSON 저장";
  document.getElementById("ftr-free").textContent = en ? "Free in-browser planner · No signup required" : "가입·서버 비용 없이 브라우저에서 무료 동작";
  document.getElementById("ftr-note").textContent = en
    ? "Optional AI frame previews use your own Gemini API key (BYOK), sent directly from your browser to Google without passing through our server."
    : "AI 시안 생성은 선택 기능(BYOK)이며, 입력한 Gemini API 키는 우리 서버를 거치지 않고 브라우저에서 Google API로 직접 전송됩니다.";
  document.getElementById("modal-title").textContent = en ? "Gemini API Key (BYOK)" : "Gemini AI 키 설정 (BYOK)";
  document.getElementById("modal-desc").textContent = en
    ? "Your key is stored only in browser localStorage and sent directly from your browser to the Google Gemini API."
    : "키를 입력하면 각 컷의 참고 시안 이미지를 생성할 수 있습니다. 키는 브라우저(localStorage)에만 저장되며 우리 서버를 거치지 않고 Google Gemini API로 직접 전송됩니다.";
  document.getElementById("lbl-model").textContent = en ? "Model ID" : "모델 ID";
  document.getElementById("lbl-key").textContent = en ? "Gemini API Key" : "Gemini API 키";
  document.getElementById("lnk-aistudio").textContent = en ? "Get a key at Google AI Studio ↗" : "Google AI Studio에서 키 발급받기 ↗";
  document.getElementById("btn-clear-key").textContent = en ? "Clear" : "키 삭제";
  document.getElementById("btn-save-key").textContent = en ? "Save" : "저장";
}

/* ---------- Events ---------- */
document.querySelectorAll("[data-lang]").forEach(b => b.onclick = () => applyLang(b.dataset.lang));
document.querySelectorAll("[data-tpl]").forEach(b => b.onclick = () => {
  tpl = b.dataset.tpl;
  document.querySelectorAll("[data-tpl]").forEach(x => x.classList.toggle("active", x === b));
  buildStoryboard();
});
document.querySelectorAll("[data-count]").forEach(b => b.onclick = () => {
  panelCount = Number(b.dataset.count) || 4;
  document.querySelectorAll("[data-count]").forEach(x => x.classList.toggle("active", x === b));
  buildStoryboard();
});
document.querySelectorAll("[data-ratio]").forEach(b => b.onclick = () => {
  ratio = b.dataset.ratio;
  document.querySelectorAll("[data-ratio]").forEach(x => x.classList.toggle("active", x === b));
  buildStoryboard();
});
document.getElementById("btn-generate").onclick = () => {
  buildStoryboard();
  toast(lang === "en" ? "Storyboard updated!" : "스토리보드를 새로 생성했어요!");
};
document.getElementById("btn-copy-all").onclick = () => {
  const txt = panels.map((p, i) => `[0${i + 1} ${p.role}] ${p.prompt}`).join("\n\n");
  copyText(txt, lang === "en" ? "All prompts copied!" : "전체 프롬프트를 복사했어요!");
};
document.getElementById("btn-copy-script").onclick = () => {
  const txt = panels.map((p, i) => `0${i + 1} (${p.role}, ${p.dur}s) ${p.headline}\n${p.caption}`).join("\n\n");
  copyText(txt, lang === "en" ? "Script copied!" : "대본을 복사했어요!");
};
document.getElementById("btn-export-json").onclick = () => {
  const json = JSON.stringify(buildClipHookJson(), null, 2);
  copyText(json, lang === "en" ? "ClipHook JSON copied!" : "ClipHook JSON을 복사했어요! ClipHook에서 불러오기 하세요.");
};
document.getElementById("btn-dl-json").onclick = () => {
  const data = buildClipHookJson();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${data.id || "sceneframe"}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast(lang === "en" ? "JSON downloaded!" : "JSON 파일을 저장했어요!");
};

/* ---------- Add Panel ---------- */
document.getElementById("btn-add-panel").onclick = () => {
  const en = lang === "en";
  const nextIdx = panels.length;
  const topic = document.getElementById("input-topic").value.trim() || (en ? "New Scene" : "새 장면");
  panels.push({
    idx: nextIdx,
    role: `SCENE ${nextIdx + 1}`,
    dur: 5,
    angle: en ? "Medium shot" : "미디엄 샷",
    headline: en ? "New headline" : "새 헤드라인",
    caption: en ? `Add details for "${topic}".` : `"${topic}"의 추가 장면을 입력하세요.`,
    prompt: `Clean editorial photograph for "${topic}", natural studio light, aspect ratio ${ratio}, no text.`,
    imgUrl: SAMPLE_FRAMES[nextIdx % SAMPLE_FRAMES.length],
    err: "",
    loading: false
  });
  renderBoard();
  toast(en ? "Added a new frame!" : "새 컷을 추가했어요!");
};

/* ---------- AI Script Generator (BYOK Gemini 2.5 Flash) ---------- */
document.getElementById("btn-ai-script").onclick = async () => {
  const en = lang === "en";
  const key = (localStorage.getItem(KEY_STORAGE) || "").trim();
  if (!key) {
    openModal();
    toast(en ? "Enter your Gemini API key to generate custom AI scripts." : "AI 대본 생성을 위해 Gemini API 키를 먼저 입력하세요.");
    return;
  }
  const btn = document.getElementById("btn-ai-script");
  const topic = document.getElementById("input-topic").value.trim() || (en ? "Minimal ceramic mug ad" : "미니멀 세라믹 머그컵 광고");
  const oldTxt = btn.textContent;
  btn.disabled = true;
  btn.textContent = en ? "Writing..." : "작성 중...";
  const outLang = en ? "English" : "Korean";
  const prompt = `Create a ${panelCount}-panel short video storyboard JSON for the topic: "${topic}".
Format type: ${tpl}. Output headlines, captions, and camera angles in ${outLang}, and write each "prompt" in English for AI image generation (include "aspect ratio ${ratio}, no text").
Return ONLY valid JSON array with exactly ${panelCount} objects:
[{"role":"HOOK","dur":4,"angle":"...","headline":"...","caption":"...","prompt":"..."}]`;
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(friendlyErr(res.status, data?.error?.message));
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const arr = JSON.parse(cleaned);
    if (!Array.isArray(arr) || !arr.length) throw new Error(en ? "Invalid AI response." : "AI 응답 형식이 올바르지 않습니다.");
    panels = arr.slice(0, 8).map((it, idx) => ({
      idx,
      role: String(it.role || `SCENE ${idx + 1}`).toUpperCase(),
      dur: Number(it.dur) || 5,
      angle: String(it.angle || ""),
      headline: String(it.headline || ""),
      caption: String(it.caption || ""),
      prompt: String(it.prompt || ""),
      imgUrl: panels[idx]?.imgUrl || SAMPLE_FRAMES[idx % SAMPLE_FRAMES.length],
      err: "",
      loading: false
    }));
    renderBoard();
    toast(en ? "AI storyboard ready!" : "AI 맞춤 스토리보드 완성!");
  } catch (e) {
    toast(e?.name === "TypeError" ? (en ? "Network/CORS error." : "네트워크/CORS 오류") : (e.message || String(e)));
  } finally {
    btn.disabled = false;
    btn.textContent = oldTxt;
  }
};

/* ---------- Animatic Preview Player ---------- */
let playerIdx = 0;
let playerPlaying = false;
let playerTimer = null;
let playerElapsed = 0;

const playerModal = document.getElementById("player-modal");
const playerStage = document.getElementById("player-stage");

function renderPlayerFrame() {
  if (!panels.length) return;
  const p = panels[playerIdx];
  playerStage.classList.remove("r-1-1", "r-16-9");
  if (ratio === "1:1") playerStage.classList.add("r-1-1");
  if (ratio === "16:9") playerStage.classList.add("r-16-9");
  document.getElementById("player-img").src = p.imgUrl || SAMPLE_FRAMES[playerIdx % SAMPLE_FRAMES.length];
  document.getElementById("player-badge").textContent = `0${playerIdx + 1} · ${p.role}`;
  document.getElementById("player-title").textContent = p.headline;
  document.getElementById("player-cap").textContent = p.caption;
  document.getElementById("player-time").textContent = `${playerIdx + 1} / ${panels.length}`;
  document.getElementById("btn-p-toggle").textContent = playerPlaying
    ? (lang === "en" ? "Pause" : "일시정지")
    : (lang === "en" ? "Play" : "재생");
  const prog = document.getElementById("player-progress");
  prog.innerHTML = panels.map((_, i) => `<div class="prog-seg ${i < playerIdx ? "done" : ""}"><div class="prog-fill" id="pf-${i}"></div></div>`).join("");
}

function stopPlayer() {
  playerPlaying = false;
  clearInterval(playerTimer);
  playerTimer = null;
}

function tickPlayer() {
  if (!playerPlaying || !panels.length) return;
  const durMs = Math.max(2, Number(panels[playerIdx].dur) || 4) * 1000;
  playerElapsed += 80;
  const pct = Math.min(100, (playerElapsed / durMs) * 100);
  const fill = document.getElementById(`pf-${playerIdx}`);
  if (fill) fill.style.width = `${pct}%`;
  if (playerElapsed >= durMs) {
    playerElapsed = 0;
    playerIdx = (playerIdx + 1) % panels.length;
    renderPlayerFrame();
  }
}

document.getElementById("btn-play-board").onclick = () => {
  if (!panels.length) return;
  playerIdx = 0; playerElapsed = 0; playerPlaying = true;
  playerModal.hidden = false;
  renderPlayerFrame();
  clearInterval(playerTimer);
  playerTimer = setInterval(tickPlayer, 80);
};
document.getElementById("btn-close-player").onclick = () => { stopPlayer(); playerModal.hidden = true; };
playerModal.addEventListener("click", (e) => { if (e.target === playerModal) { stopPlayer(); playerModal.hidden = true; } });
document.getElementById("btn-p-toggle").onclick = () => {
  playerPlaying = !playerPlaying;
  document.getElementById("btn-p-toggle").textContent = playerPlaying
    ? (lang === "en" ? "Pause" : "일시정지")
    : (lang === "en" ? "Play" : "재생");
};
document.getElementById("btn-p-prev").onclick = () => {
  playerElapsed = 0; playerIdx = (playerIdx - 1 + panels.length) % panels.length; renderPlayerFrame();
};
document.getElementById("btn-p-next").onclick = () => {
  playerElapsed = 0; playerIdx = (playerIdx + 1) % panels.length; renderPlayerFrame();
};

/* ---------- Export Pitch-Sheet Board PNG ---------- */
function loadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

document.getElementById("btn-export-png").onclick = async () => {
  const en = lang === "en";
  const btn = document.getElementById("btn-export-png");
  btn.disabled = true;
  try {
    const cols = 2;
    const rows = Math.ceil(panels.length / cols);
    const W = 1400, pad = 56, gap = 28;
    const cardW = (W - pad * 2 - gap) / cols;
    const cardH = 310;
    const headerH = 110;
    const H = headerH + rows * cardH + (rows - 1) * gap + pad + 40;

    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    g.fillStyle = "#f8f8f6"; g.fillRect(0, 0, W, H);

    const topic = document.getElementById("input-topic").value.trim() || "SceneFrame Storyboard";
    const totalSec = panels.reduce((s, p) => s + Number(p.dur || 0), 0);
    g.fillStyle = "#141413"; g.font = "800 32px Pretendard, system-ui, sans-serif";
    g.fillText(topic, pad, 62);
    g.fillStyle = "#71717a"; g.font = "600 18px Pretendard, system-ui, sans-serif";
    g.fillText(`SceneFrame Studio · ${panels.length} ${en ? "Panels" : "컷"} · ${totalSec}s · ${ratio}`, pad, 92);

    const imgs = await Promise.all(panels.map(p => loadImg(p.imgUrl)));
    for (let i = 0; i < panels.length; i++) {
      const p = panels[i];
      const col = i % cols, row = Math.floor(i / cols);
      const x = pad + col * (cardW + gap);
      const y = headerH + row * (cardH + gap);

      g.fillStyle = "#ffffff";
      g.strokeStyle = "#e7e5e0";
      g.lineWidth = 2;
      g.beginPath(); g.roundRect(x, y, cardW, cardH, 16); g.fill(); g.stroke();

      const imgW = 190, imgH = cardH - 36;
      const ix = x + 18, iy = y + 18;
      g.save();
      g.beginPath(); g.roundRect(ix, iy, imgW, imgH, 10); g.clip();
      const im = imgs[i];
      if (im) {
        const sc = Math.max(imgW / im.width, imgH / im.height);
        const dw = im.width * sc, dh = im.height * sc;
        g.drawImage(im, ix + (imgW - dw) / 2, iy + (imgH - dh) / 2, dw, dh);
      } else {
        g.fillStyle = "#eceae4"; g.fillRect(ix, iy, imgW, imgH);
      }
      g.restore();

      const tx = ix + imgW + 22, tw = cardW - imgW - 58;
      g.fillStyle = "#57534e"; g.font = "800 14px Pretendard, system-ui, sans-serif";
      g.fillText(`0${i + 1} · ${p.role}  (${p.dur}s)`, tx, y + 48);
      g.fillStyle = "#141413"; g.font = "800 22px Pretendard, system-ui, sans-serif";
      g.fillText(p.headline.slice(0, 26), tx, y + 86);

      g.fillStyle = "#57534e"; g.font = "500 16px Pretendard, system-ui, sans-serif";
      const words = p.caption.split("");
      let line = "", ly = y + 122;
      for (const ch of words) {
        if (g.measureText(line + ch).width > tw) {
          g.fillText(line, tx, ly); line = ch; ly += 24;
          if (ly > y + cardH - 40) break;
        } else line += ch;
      }
      if (line && ly <= y + cardH - 28) g.fillText(line, tx, ly);

      g.fillStyle = "#8c8880"; g.font = "600 13px Pretendard, system-ui, sans-serif";
      g.fillText(p.angle, tx, y + cardH - 26);
    }

    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = "sceneframe-board.png";
    a.click();
    toast(en ? "Board PNG saved!" : "스토리보드 PNG를 저장했어요!");
  } finally {
    btn.disabled = false;
  }
};

/* ---------- Projects Drawer Events ---------- */
const projDrawer = document.getElementById("proj-drawer");
document.getElementById("btn-projects").onclick = () => {
  saveActiveProject(true);
  renderProjectDrawer();
  projDrawer.hidden = false;
};
document.getElementById("btn-close-drawer").onclick = () => { projDrawer.hidden = true; };
projDrawer.addEventListener("click", (e) => { if (e.target === projDrawer) projDrawer.hidden = true; });
document.getElementById("btn-new-proj").onclick = () => {
  const en = lang === "en";
  activeProjectId = makeId();
  document.getElementById("input-topic").value = en ? "New Storyboard" : "새 스토리보드";
  tpl = "ad"; panelCount = 4; ratio = "9:16";
  document.querySelectorAll("[data-tpl]").forEach(x => x.classList.toggle("active", x.dataset.tpl === tpl));
  document.querySelectorAll("[data-count]").forEach(x => x.classList.toggle("active", Number(x.dataset.count) === panelCount));
  document.querySelectorAll("[data-ratio]").forEach(x => x.classList.toggle("active", x.dataset.ratio === ratio));
  buildStoryboard();
  renderProjectDrawer();
  projDrawer.hidden = true;
  toast(en ? "Created a new board!" : "새 스토리보드를 만들었어요!");
};
document.getElementById("input-topic").addEventListener("input", () => saveActiveProject());

// Init: restore last saved project if available
loadProjectsStore();
const initialProj = projects.find(p => p.id === activeProjectId) || projects[0];
if (initialProj && Array.isArray(initialProj.panels) && initialProj.panels.length) {
  applyLangTextOnly(lang);
  loadProjectIntoUI(initialProj);
} else {
  activeProjectId = makeId();
  applyLang(lang);
}
