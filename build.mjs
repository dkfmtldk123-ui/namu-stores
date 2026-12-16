// 사용법: node build.mjs  → dist/ 폴더에 매장별 페이지 생성
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, cpSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(readFileSync(join(root, "stores.json"), "utf8"));
const dist = join(root, "dist");
data.stores = data.stores.filter((s) => !s.draft);   // draft:true 인 매장은 공개하지 않음

const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const q = encodeURIComponent;

const siteUrl = (data.brand.siteUrl || "https://example.com").replace(/\/$/, "");
const abs = (p) => `${siteUrl}/${String(p).replace(/^\//, "")}`;

// 영업시간 → 검색엔진용 구조화 데이터(요일/시간)
const DAYS = { 평일: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], 주말: ["Saturday", "Sunday"], 매일: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] };
const hoursSpec = (hours) => hours.flatMap((h) => {
  const days = DAYS[h.label];
  const m = String(h.time).match(/(\d{1,2}:\d{2})\s*[–\-~]\s*(\d{1,2}:\d{2})/);
  return days && m ? [{ "@type": "OpeningHoursSpecification", dayOfWeek: days, opens: m[1].padStart(5, "0"), closes: m[2].padStart(5, "0") }] : [];
});
const jsonLd = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

const head = ({ title, desc, canonical, ogImage, ld = "" }) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ""}
${data.brand.naverVerification ? `<meta name="naver-site-verification" content="${esc(data.brand.naverVerification)}">` : ""}
${data.brand.googleVerification ? `<meta name="google-site-verification" content="${esc(data.brand.googleVerification)}">` : ""}
<meta property="og:type" content="website">
<meta property="og:locale" content="ko_KR">
<meta property="og:site_name" content="${esc(data.brand.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ""}
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">` : ""}
${ld}
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=East+Sea+Dokdo&family=Noto+Serif+KR:wght@600;700&display=swap">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="__ROOT__style.css">
</head>`;

const splashTop = (b, imgUrl) => `<script>(function(){var seen=false;try{seen=!!sessionStorage.getItem("namu-splash")}catch(e){}var force=/[?&]intro/.test(location.search)||location.hash==="#intro";try{if((!seen||force)&&!matchMedia("(prefers-reduced-motion: reduce)").matches){document.documentElement.classList.add("splash-on")}}catch(e){}})()</script>
<div id="intro-splash" aria-hidden="true">
  <svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="mb-l" x="-15%" y="0" width="130%" height="100%"><feGaussianBlur id="mbl" stdDeviation="0 0"/></filter><filter id="mb-r" x="-15%" y="0" width="130%" height="100%"><feGaussianBlur id="mbr" stdDeviation="0 0"/></filter></svg>
  <div class="door door-l"${b.doorImage ? ` style="--door-img:url('${imgUrl(b.doorImage)}')"` : ""}></div>
  <div class="door door-r"${b.doorImage ? ` style="--door-img:url('${imgUrl(b.doorImage)}')"` : ""}></div>
  <button type="button" class="sp-skip">건너뛰기</button>
</div>`;
const SPLASH_JS = `<script>
(function () {
  var root = document.documentElement;
  var el = document.getElementById("intro-splash");
  if (!el || !root.classList.contains("splash-on")) return;
  var done = false;
  var dl = el.querySelector(".door-l"), dr = el.querySelector(".door-r");
  var bl = document.getElementById("mbl"), br = document.getElementById("mbr");
  var pl = dl.getBoundingClientRect().left, pr = dr.getBoundingClientRect().left, pt = performance.now();
  // 모션 블러: 문이 움직이는 속도에 비례해 가로 방향으로만 번지게 함 (멈추면 0)
  function tick(t) {
    if (done) return;
    var l = dl.getBoundingClientRect().left, r = dr.getBoundingClientRect().left;
    var k = 16.7 / Math.max(8, t - pt); pt = t;
    var sl = Math.min(Math.abs(l - pl) * k * 0.55, 16), sr = Math.min(Math.abs(r - pr) * k * 0.55, 16);
    pl = l; pr = r;
    bl.setAttribute("stdDeviation", sl.toFixed(1) + " 0"); br.setAttribute("stdDeviation", sr.toFixed(1) + " 0");
    dl.style.filter = sl > 0.5 ? "url(#mb-l)" : ""; dr.style.filter = sr > 0.5 ? "url(#mb-r)" : "";
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  // 문이 열리기 시작하면 뒤의 첫 화면이 살짝 다가오는 느낌
  setTimeout(function () { root.classList.add("enter"); }, 800);
  function end() {
    if (done) return; done = true;
    dl.style.filter = ""; dr.style.filter = "";
    try { sessionStorage.setItem("namu-splash", "1"); } catch (e) {}
    el.classList.add("out");
    setTimeout(function () { root.classList.remove("splash-on"); }, 700);
  }
  el.querySelector(".sp-skip").addEventListener("click", end);
  setTimeout(end, 2500);
})();
</script>`;

function storePage(s) {
  const b = data.brand;
  const baseMenu = s.menu?.length ? s.menu : data.defaultMenu;
  const recLabel = s.recommendLabel || "지점 추천메뉴";
  const menu = [...(s.recommend || []).map((m) => ({ ...m, category: recLabel, featured: true })), ...baseMenu];
  const featCats = new Set(menu.filter((m) => m.featured).map((m) => m.category));
  const cats = [...new Set(menu.map((m) => m.category || "메뉴"))];
  const imgUrl = (p) => esc("../" + p); // 매장 페이지는 /slug/ 안에 있으므로 한 단계 위
  const heroImg = s.images?.hero ? ` has-img" style="--hero-img:url('${imgUrl(s.images.hero)}')` : "";
  const introBg = s.images?.intro ? ` style="background-image:url('${imgUrl(s.images.intro)}')"` : "";
  const galList = s.images?.gallery || [];
  const gal8 = galList.length ? Array.from({ length: Math.max(8, galList.length) }, (_, i) => galList[i % galList.length]) : [];
  const galItem = (p, i, hidden) => `<div class="gitem"${hidden ? ' aria-hidden="true"' : ""}><img src="${imgUrl(p)}" alt="${hidden ? "" : `${esc(b.name)} ${esc(s.name)} 매장 내부 ${i + 1}`}" loading="lazy"></div>`;
  const gallery = gal8.length
    ? `<section id="gallery" class="gal"><div class="wrap"><h2>매장 이미지</h2></div><div class="roll"><div class="roll-track">${gal8.map((p, i) => galItem(p, i, false)).join("")}${gal8.map((p, i) => galItem(p, i, true)).join("")}</div></div></section>`
    : "";
  const firstHours = s.hours[0];
  const tel = s.phone.replace(/[^0-9+]/g, "");
  const reserveBtns = `
        ${s.naverReserve ? `<a class="btn btn-naver" href="${esc(s.naverReserve)}" target="_blank" rel="noopener">네이버 예약</a>` : ""}
        ${s.catchtable ? `<a class="btn btn-catch" href="${esc(s.catchtable)}" target="_blank" rel="noopener">캐치테이블 예약</a>` : ""}`;

  // ── 검색(SEO) 값: 매장 데이터에서 자동 구성 (seoTitle/seoDescription으로 직접 지정도 가능) ──
  const fullName = `${b.name} ${s.name}`;
  const kw = s.keywords || [];
  const canonical = `${siteUrl}/${s.slug}/`;
  const seoTitle = s.seoTitle || `${fullName}${kw.length ? " | " + kw.slice(0, 3).join(" · ") : ""}`;
  const seoDesc = s.seoDescription || [s.tagline, kw.slice(0, 4).join(", ")].filter(Boolean).join(" · ");
  const paras = String(s.intro || "").split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
  const imgs = [s.images?.hero, s.images?.intro, ...(s.images?.gallery || [])].filter(Boolean).map(abs);
  const ld = jsonLd({
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: fullName,
    url: canonical,
    description: seoDesc,
    ...(imgs.length ? { image: imgs } : {}),
    telephone: s.phone.replace(/^0/, "+82-"),
    address: { "@type": "PostalAddress", streetAddress: s.address, addressCountry: "KR" },
    servesCuisine: ["일식", "이자카야"],
    acceptsReservations: true,
    ...(kw.length ? { keywords: kw.join(", ") } : {}),
    ...(hoursSpec(s.hours).length ? { openingHoursSpecification: hoursSpec(s.hours) } : {}),
    ...(s.naverPlace ? { hasMap: s.naverPlace } : {}),
    ...((s.features?.length || s.parking) ? { amenityFeature: [...(s.features || []), ...(s.parking ? [`주차: ${s.parking}`] : [])].map((n) => ({ "@type": "LocationFeatureSpecification", name: n, value: true })) } : {}),
    ...((s.naverReserve || s.catchtable) ? { potentialAction: [s.naverReserve, s.catchtable].filter(Boolean).map((u) => ({ "@type": "ReserveAction", target: { "@type": "EntryPoint", urlTemplate: u, actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"] }, result: { "@type": "Reservation", name: `${fullName} 예약` } })) } : {}),
    sameAs: [s.naverPlace, s.naverReserve, s.catchtable].filter(Boolean),
  });

  const faq = (s.faq && s.faq.length ? s.faq : data.defaultFaq) || [];
  const faqLd = faq.length ? jsonLd({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }) : "";

  return `${head({ title: seoTitle, desc: seoDesc, canonical, ogImage: s.images?.hero ? abs(s.images.hero) : "", ld: ld + faqLd })}
<body>
${splashTop(b, imgUrl)}
<header class="topbar"><div class="wrap">
  ${b.logoImage ? `<a class="nav-logo" href="${data.brand.showMainPage === false ? "./" : "../"}"><img src="${imgUrl(b.logoImage)}" alt="${esc(b.name)}" width="1200" height="298"></a>` : ""}
  <nav><a href="#intro">매장 소개</a><a href="#info">매장 정보</a><a href="#reserve">예약</a><a href="#menu">메뉴</a></nav>
</div></header>

<main id="top">
<div class="hero${heroImg}"><div class="wrap">
  <h1>${esc(b.name)}<small>${esc(s.name)}</small></h1>
  <p class="tag">${esc(s.tagline)}</p>
  <div class="btns">${reserveBtns}</div>
  <div class="hero-meta"><span>${esc(firstHours.label)} ${esc(firstHours.time)}</span><span>${esc(s.address)}</span></div>
</div></div>

<section id="intro"><div class="wrap intro-grid">
  <div class="ph">${s.images?.intro ? `<img src="${imgUrl(s.images.intro)}" alt="${esc(fullName)} 프라이빗룸과 테이블 좌석 내부" loading="lazy">` : "매장 사진"}</div>
  <div>
    <h2>${esc(b.name)}<br>${esc(s.name)} 소개</h2>
    ${paras.map((t) => `<p class="intro-text">${esc(t)}</p>`).join("\n    ")}
    ${s.features?.length ? `<div class="chips">${s.features.map((f) => `<span class="chip">${esc(f)}</span>`).join("")}</div>` : ""}
  </div>
</div></section>
${gallery}

<section id="info"><div class="wrap info-grid">
  <div class="info">
    <h2>매장 정보</h2>
    <dl class="info">
      <dt>주소</dt><dd>${esc(s.address)}</dd>
      <dt>영업시간</dt><dd>${s.hours.map((h) => `${esc(h.label)} ${esc(h.time)}`).join("<br>")}${s.lastOrder ? `<br><span style="color:var(--muted);font-size:14px">라스트오더 ${esc(s.lastOrder)}</span>` : ""}${s.breakTime ? `<br><span style="color:var(--muted);font-size:14px">브레이크타임 ${esc(s.breakTime)}</span>` : ""}</dd>
      <dt>휴무</dt><dd>${esc(s.closed || "-")}</dd>
      <dt>전화</dt><dd><a href="tel:${tel}">${esc(s.phone)}</a></dd>
      ${s.parking ? `<dt>주차</dt><dd>${esc(s.parking)}</dd>` : ""}
    </dl>
    <div class="btns">
      <a class="btn btn-line" href="${s.naverPlace ? esc(s.naverPlace) : `https://map.naver.com/p/search/${q(s.address)}`}" target="_blank" rel="noopener">네이버지도 길찾기</a>
    </div>
  </div>
  <iframe class="map" title="지도" loading="lazy" src="https://www.google.com/maps?q=${q(s.address)}&output=embed"></iframe>
</div></section>

<section id="reserve" class="reserve"><div class="wrap">
  <h2>${esc(s.name)} 예약</h2>
  <p>원하시는 방법으로 예약해 주세요.</p>
  <div class="btns">${reserveBtns}
    <a class="btn btn-line" href="tel:${tel}">전화 ${esc(s.phone)}</a>
  </div>
</div></section>

<section id="menu" class="best"${s.images?.menuBg ? ` style="--menu-bg:url('${imgUrl(s.images.menuBg)}')"` : ""}><div class="wrap">
  <h2>${esc(b.name)} 메뉴</h2>
  <p class="menu-sub">${esc(s.menuIntro || `${b.name}의 메뉴, 오늘은 뭘 먹을까요?`)}</p>
  <div class="pills" role="tablist">${cats.map((c, i) => `<button type="button" role="tab" class="pill${i === 0 ? " on" : ""}${featCats.has(c) ? " feat" : ""}" data-cat="${i}" aria-selected="${i === 0}">${esc(c)}</button>`).join("")}</div>
  <div class="cf-stage">
  ${cats.map((c, ci) => `<div class="cf-panel" data-cat="${ci}"${ci ? " hidden" : ""}><div class="cf">${menu.filter((m) => (m.category || "메뉴") === c).map((m, i) => `<figure class="mcard${m.featured ? " feat" : ""}"><div class="mimg">${m.image ? `<img src="${imgUrl(m.image)}" alt="${esc(b.name)} ${esc(s.name)} ${esc(m.name)}" loading="lazy">` : `<span class="mph">${String(i + 1).padStart(2, "0")}</span>`}</div><figcaption><div class="mhead"><strong class="mname">${esc(m.name)}</strong>${m.price ? `<span class="mprice">${esc(m.price)}원</span>` : ""}</div></figcaption></figure>`).join("")}</div></div>`).join("\n  ")}
  <div class="cf-arrows">
    <button class="round-btn prev" type="button" aria-label="이전 메뉴">‹</button>
    <button class="round-btn next" type="button" aria-label="다음 메뉴">›</button>
  </div>
  </div>
</div></section>

${faq.length ? `<section id="faq" class="faq"><div class="wrap">
  <h2>${esc(s.name)} 자주 묻는 질문</h2>
  <div class="faq-list">
    ${faq.map((f) => `<details class="qa"><summary><span class="q" aria-hidden="true">Q</span><span class="qt">${esc(f.q)}</span><i class="qi" aria-hidden="true"></i></summary><div class="qa-a"><span class="a" aria-hidden="true">A</span><p>${esc(f.a).replace(/\n/g, "<br>")}</p></div></details>`).join("\n    ")}
  </div>
</div></section>
` : ""}
<section class="official"><div class="wrap">
  <a href="${esc(b.officialUrl)}" target="_blank" rel="noopener">${esc(b.officialLabel)} →</a>
</div></section>
</main>

<footer>© ${esc(b.name)} ${esc(s.name)}</footer>

<div class="fixbar">
  ${s.naverReserve ? `<a class="btn btn-naver" href="${esc(s.naverReserve)}" target="_blank" rel="noopener">네이버 예약</a>` : ""}
  ${s.catchtable ? `<a class="btn btn-catch" href="${esc(s.catchtable)}" target="_blank" rel="noopener">캐치테이블</a>` : ""}
  <a class="btn btn-line" href="tel:${tel}">전화</a>
</div>
<script>
(function () {
  var section = document.getElementById("menu");
  if (!section) return;
  var pills = [].slice.call(section.querySelectorAll(".pill"));
  var panels = [].slice.call(section.querySelectorAll(".cf-panel"));
  var arrows = section.querySelector(".cf-arrows");
  function cur() { return section.querySelector(".cf-panel:not([hidden]) .cf"); }
  function step(c) { var m = c.querySelector(".mcard"); return m.offsetWidth + (parseFloat(getComputedStyle(c).columnGap) || 0); }
  function fits(c) { return c.scrollWidth <= c.clientWidth + 2; }   // 한 화면에 다 들어가면 슬라이드 없음
  function refresh(c) { c.classList.toggle("few", fits(c)); arrows.hidden = fits(c); arrows.parentNode.style.setProperty("--mid", (22 + c.querySelector(".mcard").offsetWidth / 2) + "px"); }
  function move(dir) {
    var c = cur(); if (fits(c)) return;
    var end = c.scrollLeft + c.clientWidth >= c.scrollWidth - 2;
    if (dir > 0 && end) c.scrollTo({ left: 0, behavior: "smooth" });
    else if (dir < 0 && c.scrollLeft <= 2) c.scrollTo({ left: c.scrollWidth, behavior: "smooth" });
    else c.scrollBy({ left: dir * step(c), behavior: "smooth" });
  }
  pills.forEach(function (b) {
    b.addEventListener("click", function () {
      var k = b.getAttribute("data-cat");
      pills.forEach(function (x) { var on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-selected", on); });
      panels.forEach(function (p) { p.hidden = p.getAttribute("data-cat") !== k; });
      var c = cur(); c.scrollLeft = 0; refresh(c);
    });
  });
  section.querySelector(".prev").addEventListener("click", function () { move(-1); });
  section.querySelector(".next").addEventListener("click", function () { move(1); });
  refresh(cur());
  window.addEventListener("resize", function () { refresh(cur()); });
  window.addEventListener("load", function () { refresh(cur()); });
})();
</script>
${SPLASH_JS}
</body>
</html>`;
}

function indexPage() {
  const b = data.brand;
  const imgUrl = (p) => esc(p);   // 메인 페이지는 사이트 맨 위(루트)에 있음
  const bySlug = new Map(data.stores.map((s) => [s.name, s]));
  const branches = data.branches?.length ? data.branches : data.stores.map((s) => s.name);
  const cards = branches.map((name) => {
    const s = bySlug.get(name);
    return s
      ? `<a class="bcard on" href="${s.slug}/"><div class="bimg">${s.images?.hero ? `<img src="${imgUrl(s.images.hero)}" alt="${esc(b.name)} ${esc(s.name)}" loading="lazy">` : ""}</div><div class="bname">${esc(s.name)}</div><div class="bsub">${esc(s.address)}</div></a>`
      : `<div class="bcard off" aria-disabled="true"><div class="bimg"><span>${esc(b.name)}</span></div><div class="bname">${esc(name)}</div><div class="bsub">준비 중</div></div>`;
  }).join("\n    ");
  const first = data.stores[0];
  const heroImg = first?.images?.hero ? ` has-img" style="--hero-img:url('${imgUrl(first.images.hero)}')` : "";
  const intro = (b.mainIntro || []).map((t) => `<p class="intro-text">${esc(t)}</p>`).join("\n    ");
  const desc = `${b.name} 매장 안내 — ${branches.join(", ")}. ${b.mainTagline || ""}`.trim();
  const ld = jsonLd({ "@context": "https://schema.org", "@type": "Organization", name: b.name, url: `${siteUrl}/`, ...(b.logoImage ? { logo: abs(b.logoImage) } : {}), sameAs: [b.officialUrl].filter(Boolean), subOrganization: data.stores.map((s) => ({ "@type": "Restaurant", name: `${b.name} ${s.name}`, url: abs(`${s.slug}/`), address: s.address })) });
  return `${head({ title: `${b.name} 매장 안내 · 가까운 지점 찾기`, desc, canonical: `${siteUrl}/`, ogImage: first?.images?.hero ? abs(first.images.hero) : "", ld })}
<body class="home">
${splashTop(b, imgUrl)}
<main id="top">
<div class="hero home-hero${heroImg}"><div class="home-in">
  ${b.logoImage ? `<h1 class="home-logo"><img src="${imgUrl(b.logoImage)}" alt="${esc(b.name)}" width="1200" height="298"></h1>` : `<h1>${esc(b.name)}</h1>`}
  <p class="home-tag">${esc(b.mainTagline || "").replace(/\n/g, "<br>")}</p>
  <nav class="home-btns" aria-label="매장 선택">
    ${branches.map((name) => { const s = bySlug.get(name); return s ? `<a class="hbtn on" href="${s.slug}/">${esc(s.name)}</a>` : `<span class="hbtn off" aria-disabled="true">${esc(name)}<small>준비 중</small></span>`; }).join("\n    ")}
  </nav>
  ${b.officialUrl ? `<a class="home-official" href="${esc(b.officialUrl)}" target="_blank" rel="noopener">공식 홈페이지</a>` : ""}
</div></div>
<div class="sr-only">${intro}</div>
</main>
${SPLASH_JS}
</body>
</html>`;
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
copyFileSync(join(root, "style.css"), join(dist, "style.css"));
if (existsSync(join(root, "images"))) cpSync(join(root, "images"), join(dist, "images"), { recursive: true });

// 메인(전 지점 목록) 페이지: brand.showMainPage 가 false 이면 만들지 않고 첫 매장 페이지로 바로 보냄
const showMain = data.brand.showMainPage !== false;
if (showMain) {
  writeFileSync(join(dist, "index.html"), indexPage().replaceAll("__ROOT__", ""));
} else {
  const to = `${data.stores[0].slug}/`;
  writeFileSync(join(dist, "index.html"), `<!DOCTYPE html>\n<html lang="ko"><head><meta charset="utf-8"><title>${esc(data.brand.name)}</title><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="canonical" href="${siteUrl}/${to}"><meta http-equiv="refresh" content="0; url=${to}"><script>location.replace("${to}"+location.search+location.hash)</script></head><body><a href="${to}">${esc(data.stores[0].name)}</a></body></html>\n`);
}
for (const s of data.stores) {
  mkdirSync(join(dist, s.slug), { recursive: true });
  writeFileSync(join(dist, s.slug, "index.html"), storePage(s).replaceAll("__ROOT__", "../"));
}
// 사이트맵 + robots.txt (검색엔진에 페이지 목록을 알려줌)
const today = new Date().toISOString().slice(0, 10);
const urls = [...(showMain ? [`${siteUrl}/`] : []), ...data.stores.map((s) => `${siteUrl}/${s.slug}/`)];
writeFileSync(join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join("\n")}\n</urlset>\n`);
const aiBots = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "PerplexityBot", "Google-Extended", "Googlebot", "Bingbot", "Yeti"];
writeFileSync(join(dist, "robots.txt"), `User-agent: *\nAllow: /\n\n${aiBots.map((u) => `User-agent: ${u}\nAllow: /\n`).join("\n")}\nSitemap: ${siteUrl}/sitemap.xml\n`);
// llms.txt: AI 검색이 매장 정보를 정확하게 읽도록 요약해 둔 파일
const llm = [`# ${data.brand.name}`, "", `> ${data.brand.name} 매장 안내. 공식 홈페이지: ${data.brand.officialUrl}`, ""];
for (const s of data.stores) {
  const faqs = (s.faq && s.faq.length ? s.faq : data.defaultFaq) || [];
  llm.push(`## ${data.brand.name} ${s.name}`, `- 페이지: ${siteUrl}/${s.slug}/`, `- 주소: ${s.address}`, `- 전화: ${s.phone}`);
  llm.push(...s.hours.map((h) => `- 영업시간(${h.label}): ${h.time}`));
  if (s.breakTime) llm.push(`- 브레이크타임: ${s.breakTime}`);
  if (s.closed) llm.push(`- 휴무: ${s.closed}`);
  if (s.parking) llm.push(`- 주차: ${s.parking}`);
  if (s.features?.length) llm.push(`- 특징: ${s.features.join(", ")}`);
  if (s.naverReserve) llm.push(`- 네이버 예약: ${s.naverReserve}`);
  if (s.catchtable) llm.push(`- 캐치테이블 예약: ${s.catchtable}`);
  if (s.naverPlace) llm.push(`- 네이버 지도: ${s.naverPlace}`);
  const mcats = [...new Set((s.menu?.length ? s.menu : data.defaultMenu).map((m) => m.category).filter(Boolean))];
  if (mcats.length) llm.push(`- 메뉴 분류: ${mcats.join(", ")}`);
  if (faqs.length) llm.push("", `### 자주 묻는 질문`, ...faqs.flatMap((f) => [`- Q. ${f.q}`, `  A. ${f.a.replace(/\s+/g, " ")}`]));
  llm.push("");
}
writeFileSync(join(dist, "llms.txt"), llm.join("\n"));
console.log(`완료: ${data.stores.length}개 매장 → dist/ (사이트 주소: ${siteUrl})`);
