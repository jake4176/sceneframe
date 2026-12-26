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
let activeHook = "A";
let uploadTargetIdx = -1;
let saveTimer = null;

const CAMERA_MOVES = [
  { id: "push-in", ko: "Slow Push-In (천천히 줌인)", en: "Slow Push-In", cue: "slow cinematic push-in" },
  { id: "orbit", ko: "15° Orbit (스튜디오 회전)", en: "15° Studio Orbit", cue: "slow 15-degree camera orbit" },
  { id: "handheld", ko: "Handheld POV (리얼 핸드헬드)", en: "Handheld POV", cue: "authentic handheld smartphone POV" },
  { id: "whip-pan", ko: "Whip Pan (빠른 전환 패닝)", en: "Whip Pan", cue: "dynamic fast whip-pan transition" },
  { id: "tracking", ko: "Tracking Pull-Back (줌아웃 추적)", en: "Tracking Pull-Back", cue: "smooth tracking pull-back reveal" },
  { id: "static", ko: "Static Hero (정면 고정)", en: "Static Hero Shot", cue: "locked static tripod hero frame" }
];

const HOOK_VARIANTS = {
  ko: {
    A: { h: (t) => `아직도 ${t} 놓치고 계세요?`, c: () => `첫 3초, 강한 대비와 단호한 한마디로 스크롤을 멈추세요.` },
    B: { h: (t) => `왜 다들 ${t}만 찾을까요?`, c: () => `호기심 질문으로 시청자의 '끝까지 보기'를 유도하세요.` },
    C: { h: (t) => `저도 처음엔 똑같이 고민했어요`, c: () => `공감되는 실제 불편함에서 시작해 자연스럽게 해결로 넘어가세요.` }
  },
  en: {
    A: { h: () => `Stop scrolling — don't miss this`, c: () => `Pattern-interrupt opening built to freeze the thumb in 2 seconds.` },
    B: { h: (t) => `Why is everyone switching to ${t}?`, c: () => `Open a curiosity gap so viewers stay for the payoff.` },
    C: { h: () => `I used to struggle with this too`, c: () => `Lead with genuine empathy before showing the quick fix.` }
  }
};

function effectivePrompt(p) {
  const base = String(p?.prompt || "").trim();
  const lockOn = document.getElementById("chk-lock")?.checked;
  const lockTxt = document.getElementById("input-lock")?.value?.trim();
  const camObj = CAMERA_MOVES.find(m => m.id === p?.cam);
  let out = base;
  if (camObj && !out.toLowerCase().includes(camObj.cue.toLowerCase())) {
    out = `${out} Camera movement: ${camObj.cue}.`;
  }
  if (lockOn && lockTxt && !out.toLowerCase().includes(lockTxt.toLowerCase())) {
    out = `${out} Consistency lock: ${lockTxt}.`;
  }
  return out;
}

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
        <select class="cam-select" data-cam="${i}" aria-label="${en ? "Camera movement" : "카메라 무브먼트"}">
          ${CAMERA_MOVES.map(m => `<option value="${m.id}" ${(p.cam || "push-in") === m.id ? "selected" : ""}>🎥 ${esc(en ? m.en : m.ko)}</option>`).join("")}
        </select>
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
  grid.querySelectorAll("[data-cam]").forEach(sel => {
    sel.addEventListener("change", () => {
      const idx = Number(sel.dataset.cam);
      panels[idx].cam = sel.value;
      saveActiveProject(true);
      toast(lang === "en" ? "Camera move added to prompt!" : "카메라 무브먼트가 프롬프트에 반영됐어요!");
    });
  });
  grid.querySelectorAll("[data-act='copy-p']").forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      copyText(effectivePrompt(panels[Number(btn.dataset.i)]), lang === "en" ? "Prompt copied (with lock & camera)!" : "프롬프트를 복사했어요 (잠금·카메라 반영)!");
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
    let out = await callGeminiImage(key, model, effectivePrompt(p), true);
    if (!out.ok && out.status === 400) out = await callGeminiImage(key, model, effectivePrompt(p), false);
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
  document.getElementById("btn-export-csv").textContent = "CSV";
  document.getElementById("lbl-hooks").textContent = en ? "01 Hook" : "01 훅 변형";
  document.getElementById("hook-a").textContent = en ? "A · Shock" : "A · 충격";
  document.getElementById("hook-b").textContent = en ? "B · Question" : "B · 질문";
  document.getElementById("hook-c").textContent = en ? "C · Empathy" : "C · 공감";
  document.getElementById("lbl-lock").textContent = en ? "Style Lock" : "톤·캐릭터 잠금";
  document.getElementById("btn-p-prev").textContent = en ? "Prev" : "이전";
  document.getElementById("btn-p-next").textContent = en ? "Next" : "다음";
  document.getElementById("cases-title").textContent = en ? "See What You Can Turn into Motion" : "지금 잘 먹히는 숏폼·AI 모션 포맷";
  document.getElementById("cases-sub").textContent = en
    ? "Pick a trending 2026 short-form format to load its storyboard, captions & AI prompts straight into the editor."
    : "클릭하면 해당 포맷의 스토리보드·자막·프롬프트가 위 편집기에 바로 적용됩니다.";
  document.getElementById("btn-try-case").textContent = en ? "Try this format →" : "이 포맷으로 보드 만들기 →";
  renderCaseShowcase();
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
  document.getElementById("btn-export-csv").textContent = "CSV";
  document.getElementById("lbl-hooks").textContent = en ? "01 Hook" : "01 훅 변형";
  document.getElementById("hook-a").textContent = en ? "A · Shock" : "A · 충격";
  document.getElementById("hook-b").textContent = en ? "B · Question" : "B · 질문";
  document.getElementById("hook-c").textContent = en ? "C · Empathy" : "C · 공감";
  document.getElementById("lbl-lock").textContent = en ? "Style Lock" : "톤·캐릭터 잠금";
  document.getElementById("btn-p-prev").textContent = en ? "Prev" : "이전";
  document.getElementById("btn-p-next").textContent = en ? "Next" : "다음";
  document.getElementById("cases-title").textContent = en ? "See What You Can Turn into Motion" : "지금 잘 먹히는 숏폼·AI 모션 포맷";
  document.getElementById("cases-sub").textContent = en
    ? "Pick a trending 2026 short-form format to load its storyboard, captions & AI prompts straight into the editor."
    : "클릭하면 해당 포맷의 스토리보드·자막·프롬프트가 위 편집기에 바로 적용됩니다.";
  document.getElementById("btn-try-case").textContent = en ? "Try this format →" : "이 포맷으로 보드 만들기 →";
  renderCaseShowcase();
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
  const txt = panels.map((p, i) => `[0${i + 1} ${p.role}] ${effectivePrompt(p)}`).join("\n\n");
  copyText(txt, lang === "en" ? "All prompts copied!" : "전체 프롬프트를 복사했어요 (잠금·카메라 포함)!");
};

/* ---------- Hook A/B/C Variant Swapper ---------- */
document.querySelectorAll("[data-hook]").forEach(btn => {
  btn.onclick = () => {
    if (!panels.length) return;
    activeHook = btn.dataset.hook;
    document.querySelectorAll("[data-hook]").forEach(x => x.classList.toggle("active", x === btn));
    const topic = document.getElementById("input-topic").value.trim() || (lang === "en" ? "this product" : "이 제품");
    const v = HOOK_VARIANTS[lang][activeHook];
    if (v) {
      panels[0].headline = v.h(topic);
      panels[0].caption = v.c(topic);
      renderBoard();
      saveActiveProject(true);
      toast(lang === "en" ? `Applied Hook ${activeHook}!` : `01번 컷을 Hook ${activeHook}로 바꿨어요!`);
    }
  };
});

/* ---------- Shot List CSV Export (UTF-8 BOM for Excel / Notion / Sheets) ---------- */
function csvCell(v) {
  const s = String(v ?? "").replace(/"/g, '""');
  return `"${s}"`;
}
function fmtTc(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
document.getElementById("btn-export-csv").onclick = () => {
  let cursor = 0;
  const rows = [["Shot_ID", "Timestamp", "Role", "Duration_s", "Camera_Move", "Headline", "Caption", "Visual_Prompt"]];
  panels.forEach((p, i) => {
    const d = Math.max(1, Number(p.dur) || 4);
    const tc = `${fmtTc(cursor)}-${fmtTc(cursor + d)}`;
    cursor += d;
    const camLabel = CAMERA_MOVES.find(m => m.id === p.cam)?.en || p.cam || "Slow Push-In";
    rows.push([`0${i + 1}`, tc, p.role, d, camLabel, p.headline, p.caption, effectivePrompt(p)]);
  });
  const csv = "\uFEFF" + rows.map(r => r.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "sceneframe-shotlist.csv";
  a.click();
  URL.revokeObjectURL(a.href);
  toast(lang === "en" ? "Shot list CSV exported!" : "타임코드 샷 리스트 CSV를 저장했어요!");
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

/* ---------- Trending Motion Use Cases Showcase (2026) ---------- */
const MOTION_CASES = [
  {
    id: "grwm-ugc",
    pill: "GRWM UGC",
    model: "Seedance · Multi-Ref",
    ratio: "9:16",
    thumb: "samples/frame-01.jpg",
    shortKo: "GRWM 루틴 UGC",
    shortEn: "GRWM UGC Flow",
    catKo: "인물·루틴 시퀀스",
    catEn: "Synthetic UGC",
    titleKo: "GRWM 루틴형 광고 시퀀스",
    titleEn: "GRWM Routine Ad Flow",
    descKo: "요즘 틱톡·릴스 전환율이 가장 높은 '준비하며 소개하는(GRWM)' 흐름입니다. 첫 3초 훅부터 사용 루틴·전후 반전까지 컷 일관성을 유지해 설계합니다.",
    descEn: "The highest-trust organic format on Reels & TikTok. Map hook, routine use, and after-reveal beats while locking character continuity across shots.",
    bulletsKo: ["첫 3초 공감 훅 + 실제 손 컷", "멀티 레퍼런스 캐릭터/톤 유지", "아침·출근·외출 루틴 자연 연출", "ClipHook·AI 영상 프롬프트 호환"],
    bulletsEn: ["First 3s relatable hook beat", "Multi-reference continuity lock", "Casual routine POV pacing", "Ready for Seedance & ClipHook"],
    topicKo: "아침 커피 루틴 미니멀 머그컵 GRWM 광고",
    topicEn: "Morning Coffee Routine GRWM Ceramic Mug Ad",
    panels: [
      { role: "HOOK", dur: 3, angle: "핸드헬드 셀피 클로즈업", hKo: "아침마다 이 컵만 찾게 돼요", cKo: "첫 3초, 제품 들고 바로 말 거는 자연스러운 UGC 오프닝.", hEn: "I reach for this mug every morning", cEn: "Direct-to-camera UGC opening holding the product.", p: "Handheld smartphone POV close-up holding a matte cream ceramic mug in soft morning window light, candid authentic UGC style, aspect ratio 9:16, no text.", img: "samples/frame-01.jpg" },
      { role: "PAIN", dur: 4, angle: "아이레벨 미디엄 컷", hKo: "예전엔 대충 컵에 마셨거든요", cKo: "어수선한 주방 컷으로 전/후 대비를 확실히 줍니다.", hEn: "Before: whatever cup was clean", cEn: "Quick contrast with a cluttered everyday counter.", p: "Candid cluttered kitchen counter with mismatched plastic cup under flat indoor morning light, authentic unpolished UGC look, aspect ratio 9:16, no text.", img: "samples/frame-02.jpg" },
      { role: "ROUTINE", dur: 4, angle: "45도 햇살 패닝", hKo: "따뜻한 김 올라올 때 기분 전환", cKo: "오크 테이블 햇살 컷으로 감성·질감을 살립니다.", hEn: "Sunlight, steam, instant reset", cEn: "Warm lifestyle motion cut showcasing morning ambiance.", p: "Warm morning sunlight pouring across a minimalist cream ceramic mug with gentle steam rising on oak wood table, smooth slow camera drift, aspect ratio 9:16, no text.", img: "samples/frame-03.jpg" },
      { role: "DETAIL CTA", dur: 4, angle: "매크로 디테일", hKo: "손에 감기는 이 그립감, 프로필에서", cKo: "유약 질감·손잡이 디테일 + 짧은 CTA로 마무리.", hEn: "Matte glaze feel — link in bio", cEn: "Tactile macro shot closing with one crisp CTA.", p: "Macro close-up of matte ceramic mug handle and smooth glaze on linen cloth, subtle studio daylight, clean negative space, aspect ratio 9:16, no text.", img: "samples/frame-04.jpg" }
    ]
  },
  {
    id: "pain-point",
    pill: "PAIN-POINT AD",
    model: "Kling 3.0/4.0 · Fast Cut",
    ratio: "9:16",
    thumb: "samples/frame-02.jpg",
    shortKo: "문제 직격 15초",
    shortEn: "Pain-Point Ad",
    catKo: "직접 반응 광고",
    catEn: "Direct Response",
    titleKo: "Pain-Point 직격 15초 광고",
    titleEn: "Problem-First 15s Ad",
    descKo: "스크롤을 멈추게 하는 부정 대비 훅(0~2초) → 즉각 해결 데모 → 사회적 증거/CTA 구조. 메타·틱톡 스파크 애즈 테스트에 바로 씁니다.",
    descEn: "Stop the scroll with a blunt pain point (0–2s), jump into a crisp demo fix, and close with proof + CTA for Spark Ads testing.",
    bulletsKo: ["0~2초 문제 장면으로 이탈 방지", "해결 전/후 빠른 교차 편집", "훅 3종 변형 테스트에 최적", "상품 SKU·라벨 선명도 중심"],
    bulletsEn: ["0–2s blunt problem scroll-stopper", "Fast before/after cut rhythm", "Built for 3× hook variant tests", "Crisp SKU & packshot framing"],
    topicKo: "주방 아침 정리 스트레스 해결 머그컵 15초 광고",
    topicEn: "End Morning Kitchen Clutter in 15 Seconds",
    panels: [
      { role: "HOOK", dur: 2, angle: "급한 핸드헬드 POV", hKo: "아침부터 이 꼴이면 하루 망치죠", cKo: "지저분한 카운터 장면으로 시선을 강하게 잡습니다.", hEn: "Starting the day like this?", cEn: "Start right on the frustrating everyday mess.", p: "Slightly shaky raw handheld POV of a cluttered kitchen sink and lukewarm coffee cup in flat morning light, relatable pain-point ad frame, aspect ratio 9:16, no text.", img: "samples/frame-02.jpg" },
      { role: "SHIFT", dur: 4, angle: "매치컷 전환", hKo: "딱 하나만 바꿨습니다", cKo: "어수선한 컷에서 단정한 창가 컷으로 매치컷!", hEn: "We swapped just one thing", cEn: "Crisp match-cut into calm clean composition.", p: "Clean minimalist matte ceramic mug centered beside sunlit window on wooden table, dramatic calm contrast, crisp commercial photography, aspect ratio 9:16, no text.", img: "samples/frame-01.jpg" },
      { role: "DEMO", dur: 5, angle: "슬로우 오비트", hKo: "보온·그립·세척까지 한 번에", cKo: "햇살 속 실사용 장면으로 장점 3개를 짧게 정리.", hEn: "Heat, grip, easy rinse", cEn: "Show key benefits cleanly in motion.", p: "Slow 15-degree orbit around steaming matte ceramic coffee mug on warm oak surface, morning rays, sharp studio focus, aspect ratio 9:16, no text.", img: "samples/frame-03.jpg" },
      { role: "CTA", dur: 4, angle: "정면 히어로 팩샷", hKo: "오늘만 무료배송 · 지금 확인", cKo: "깔끔한 여백 컷 위에 짧은 행동 유도.", hEn: "See why it's trending", cEn: "Clean packshot leaving room for CTA text.", p: "Crisp macro hero frame of ceramic mug texture and handle with open negative space for bold ad headline, editorial studio light, aspect ratio 9:16, no text.", img: "samples/frame-04.jpg" }
    ]
  },
  {
    id: "product-to-video",
    pill: "PRODUCT → VIDEO",
    model: "Kling · I2V Orbit",
    ratio: "9:16",
    thumb: "samples/frame-03.jpg",
    shortKo: "상품 사진→영상",
    shortEn: "Product-to-Video",
    catKo: "커머스 B-roll",
    catEn: "Ecommerce I2V",
    titleKo: "정지 상품 사진 → 모션 영상",
    titleEn: "Product-to-Video B-Roll",
    descKo: "FlashTone Studio에서 보정한 깔끔한 팩샷 1장을 첫 프레임으로 넣고, 15° 오비트·김·빛 번짐 모션을 얹는 가장 안정적인 광고 워크플로입니다.",
    descEn: "Lock branding with one approved studio packshot first, then animate subtle 15° orbit, steam rise, or sunlight sweeps with I2V.",
    bulletsKo: ["라벨·형태 왜곡 최소화", "15° 스튜디오 오비트 프롬프트", "FlashTone 보정컷 직결 워크플로", "상세페이지·릴스 동시 활용"],
    bulletsEn: ["Protects exact product shape", "15° studio orbit motion cues", "Pairs directly with FlashTone", "Detail page + Reels dual use"],
    topicKo: "세라믹 머그컵 스튜디오 팩샷 I2V 모션 광고",
    topicEn: "Studio Packshot to Motion — Ceramic Mug",
    panels: [
      { role: "PACKSHOT", dur: 4, angle: "정면 센터 고정", hKo: "첫 프레임은 선명한 팩샷으로", cKo: "정확한 색감·비율을 잠근 기준 이미지를 배치합니다.", hEn: "Start from one clean packshot", cEn: "Anchor exact product silhouette and glaze.", p: "Clean centered studio packshot of minimalist ceramic mug on neutral warm oak table, crisp natural key light, aspect ratio 9:16, no text.", img: "samples/frame-04.jpg" },
      { role: "ORBIT", dur: 4, angle: "15° 슬로우 오비트", hKo: "빛과 함께 천천히 회전", cKo: "제품 형태를 깨지 않는 부드러운 15도 카메라 무브.", hEn: "Gentle 15° studio orbit", cEn: "Subtle orbit keeping geometry crisp.", p: "Image-to-video slow 15-degree camera orbit around the matte ceramic mug as sunlight sweeps across the glaze, realistic physics, aspect ratio 9:16, no text.", img: "samples/frame-03.jpg" },
      { role: "HERO", dur: 4, angle: "아이레벨 줌아웃", hKo: "일상 공간 속 자연스러운 비율", cKo: "테이블·창가 맥락으로 실사용 크기를 보여줍니다.", hEn: "Scale in real morning light", cEn: "Pull back to anchor true lifestyle scale.", p: "Gentle camera pull-back revealing the ceramic mug resting by a calm morning window with warm wood tones, editorial film look, aspect ratio 9:16, no text.", img: "samples/frame-01.jpg" },
      { role: "END CARD", dur: 3, angle: "정지 컷", hKo: "상세페이지·릴스 바로 적용", cKo: "여백 위에 로고·가격·링크만 얹으면 완성.", hEn: "Ready for product page & ads", cEn: "Clean still frame built for overlay text.", p: "Minimal refined product detail frame with soft neutral daylight and generous negative space, commercial packshot aesthetic, aspect ratio 9:16, no text.", img: "samples/frame-04.jpg" }
    ]
  },
  {
    id: "sequence-beats",
    pill: "SEQUENCE",
    model: "Seedance · Beats",
    ratio: "16:9",
    thumb: "samples/frame-04.jpg",
    shortKo: "스토리보드 시퀀스",
    shortEn: "Storyboard Sequence",
    catKo: "브랜드 필름",
    catEn: "Brand Film Beats",
    titleKo: "스토리보드 시퀀스 · 비트 전환",
    titleEn: "Storyboard Sequences",
    descKo: "단일 컷이 아닌 4~6개 장면 비트와 트랜지션을 미리 설계해, 브랜드 필름·유튜브 인트로·룩북 영상 흐름을 한 번에 검증합니다.",
    descEn: "Turn shot plans and sequential beats into short motion tests for transitions, pacing, and brand film concepts before production.",
    bulletsKo: ["컷 간 시선·리듬 매치 설계", "유튜브·광고 피치덱 PNG 저장", "트랜지션·앵글 명시 프롬프트", "애니매틱 플레이어로 즉시 검수"],
    bulletsEn: ["Match-cut pacing across beats", "Pitch-ready Board PNG export", "Explicit camera & transition cues", "Instant animatic playback check"],
    topicKo: "감성 카페 브랜드 론칭 4비트 시퀀스",
    topicEn: "Minimal Coffee Brand Launch — 4-Beat Film",
    panels: [
      { role: "BEAT 1", dur: 4, angle: "와이드 에스타블리싱", hKo: "아침이 시작되는 조용한 창가", cKo: "공간의 온도와 브랜드 무드를 먼저 심습니다.", hEn: "Quiet morning by the window", cEn: "Establish tone, light, and stillness.", p: "Cinematic wide establishing shot of a minimalist ceramic coffee mug beside a sunlit wooden window, gentle morning dust motes, film grain, aspect ratio 16:9, no text.", img: "samples/frame-01.jpg" },
      { role: "BEAT 2", dur: 4, angle: "탑다운 모션", hKo: "빛이 건너는 따뜻한 테이블", cKo: "카메라가 천천히 미끄러지며 리듬을 만듭니다.", hEn: "Sunlight sweeps the oak table", cEn: "Slow glide to introduce warmth and motion.", p: "Smooth slow lateral glide over a warm oak table as morning sunlight illuminates rising coffee steam from a ceramic mug, aspect ratio 16:9, no text.", img: "samples/frame-03.jpg" },
      { role: "BEAT 3", dur: 4, angle: "매크로 디테일", hKo: "손끝에 남는 무광의 질감", cKo: "브랜드가 지킨 마감 디테일을 클로즈업으로 강조.", hEn: "Craft you feel on first touch", cEn: "Intimate macro proof of material quality.", p: "Cinematic macro shot tracing the curved handle and subtle matte speckle glaze of a handmade ceramic mug on linen, shallow depth of field, aspect ratio 16:9, no text.", img: "samples/frame-04.jpg" },
      { role: "BEAT 4", dur: 4, angle: "엔딩 여운 컷", hKo: "매일의 첫 잔을 특별하게", cKo: "잔잔한 여운과 함께 브랜드 로고·슬로건 배치.", hEn: "Make the first cup yours", cEn: "Calm hero frame ready for brand end card.", p: "Serene wide hero composition of minimalist ceramic mug on sunlit wood table, generous clean space for brand title, golden morning tones, aspect ratio 16:9, no text.", img: "samples/frame-01.jpg" }
    ]
  }
];

let activeCaseIdx = 0;
let casePlaying = true;
let caseProgress = 0;

function renderCaseShowcase() {
  const en = lang === "en";
  const c = MOTION_CASES[activeCaseIdx];
  document.getElementById("case-cat").textContent = en ? c.catEn : c.catKo;
  document.getElementById("case-model").textContent = c.model;
  document.getElementById("case-name").textContent = en ? c.titleEn : c.titleKo;
  document.getElementById("case-desc").textContent = en ? c.descEn : c.descKo;
  document.getElementById("case-bullets").innerHTML = (en ? c.bulletsEn : c.bulletsKo).map(b => `<li>${esc(b)}</li>`).join("");
  document.getElementById("case-img").src = c.thumb;
  document.getElementById("case-pill").textContent = c.pill;
  document.getElementById("case-ratio").textContent = `${c.ratio} · ${c.panels.reduce((s, p) => s + p.dur, 0)}s`;

  const thumbs = document.getElementById("cases-thumbs");
  thumbs.innerHTML = MOTION_CASES.map((mc, i) => `
    <button type="button" class="case-thumb ${i === activeCaseIdx ? "active" : ""}" data-ci="${i}">
      <img src="${mc.thumb}" alt="${esc(en ? mc.shortEn : mc.shortKo)}" />
      <span>${esc(en ? mc.shortEn : mc.shortKo)}</span>
    </button>
  `).join("");
  thumbs.querySelectorAll(".case-thumb").forEach(btn => {
    btn.onclick = () => {
      activeCaseIdx = Number(btn.dataset.ci);
      caseProgress = 0;
      renderCaseShowcase();
    };
  });
}

document.getElementById("btn-case-toggle").onclick = () => {
  casePlaying = !casePlaying;
  document.querySelector(".cases-stage").classList.toggle("paused", !casePlaying);
  document.getElementById("btn-case-toggle").textContent = casePlaying ? "❚❚" : "▶";
};

setInterval(() => {
  if (!casePlaying) return;
  caseProgress += 2;
  const fill = document.getElementById("case-fill");
  if (fill) fill.style.width = `${Math.min(100, caseProgress)}%`;
  if (caseProgress >= 100) {
    caseProgress = 0;
    activeCaseIdx = (activeCaseIdx + 1) % MOTION_CASES.length;
    renderCaseShowcase();
  }
}, 140);

document.getElementById("btn-try-case").onclick = () => {
  const en = lang === "en";
  const c = MOTION_CASES[activeCaseIdx];
  activeProjectId = makeId();
  ratio = c.ratio;
  panelCount = c.panels.length;
  document.getElementById("input-topic").value = en ? c.topicEn : c.topicKo;
  document.querySelectorAll("[data-ratio]").forEach(x => x.classList.toggle("active", x.dataset.ratio === ratio));
  document.querySelectorAll("[data-count]").forEach(x => x.classList.toggle("active", Number(x.dataset.count) === panelCount));
  panels = c.panels.map((p, idx) => ({
    idx,
    role: p.role,
    dur: p.dur,
    angle: p.angle,
    headline: en ? p.hEn : p.hKo,
    caption: en ? p.cEn : p.cKo,
    prompt: p.p,
    imgUrl: p.img,
    err: "",
    loading: false
  }));
  renderBoard();
  saveActiveProject(true);
  window.scrollTo({ top: 0, behavior: "smooth" });
  toast(en ? `Loaded "${c.pill}" storyboard!` : `"${c.shortKo}" 포맷을 보드에 불러왔어요!`);
};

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
renderCaseShowcase();
