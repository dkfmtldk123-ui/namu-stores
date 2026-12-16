// 공유용 사본 만들기:  node make-share.mjs [매장slug]   (기본: gangnam)
//
// 먼저 `node build.mjs` 로 dist/ 를 만든 뒤 실행하세요. 결과는 share/ 폴더에 생깁니다.
// share/ 는 Claude 아티팩트(링크로 보여주는 시안 페이지)에 올리기 위한 형태입니다.
// 실제 서비스용(도메인에 올리는 파일)은 dist/ 이고, share/ 는 시안 공유용입니다.
//
// 실제 사이트(dist)와 다른 점 (아티팩트 환경의 제한 때문):
//  1) 구글 지도 임베드(iframe)가 막혀서 안내 칸으로 바꿈
//  2) 본문 폰트 Pretendard는 막혀서 Noto Sans KR(구글 폰트)로 대체
//  3) 입장 인트로를 "처음 한 번만" 대신 열 때마다 항상 재생 (브라우저 저장소가 막힐 수 있어서)
//  4) 상단 바 위치에 아이폰 상단 안전 영역을 반영
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const slug = process.argv[2] || "gangnam";
const data = JSON.parse(readFileSync(join(root, "stores.json"), "utf8"));
const store = data.stores.find((s) => s.slug === slug);
if (!store) throw new Error(`stores.json 에 slug "${slug}" 매장이 없습니다.`);

const src = join(root, "dist", slug, "index.html");
if (!existsSync(src)) throw new Error("dist/ 가 없습니다. 먼저 `node build.mjs` 를 실행하세요.");

const out = join(root, "share");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const html = readFileSync(src, "utf8");
let body = html.slice(html.indexOf("<body>") + 6, html.lastIndexOf("</body>"));
body = body.replaceAll("../images/", "images/");

// 1) 지도 임베드 → 안내 칸
body = body.replace(
  /<iframe class="map"[^>]*><\/iframe>/,
  `<div class="map map-ph" role="img" aria-label="${store.name} 매장" style="background-image:url(images/${(store.images?.gallery?.[0]||"").replace(/^images\//,"")})"><span>${store.address}</span></div>`
);

// 3) 인트로를 항상 재생
const early = /<script>\(function\(\)\{var seen=false;[\s\S]*?<\/script>/;
if (!early.test(body)) throw new Error("인트로 켜는 스크립트를 찾지 못했습니다(build.mjs 가 바뀌었을 수 있음).");
body = body.replace(
  early,
  `<script>try{if(!matchMedia("(prefers-reduced-motion: reduce)").matches){document.documentElement.classList.add("splash-on")}}catch(e){}</script>`
);

const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${data.brand.name} ${store.name}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=East+Sea+Dokdo&family=Noto+Serif+KR:wght@600;700&family=Noto+Sans+KR:wght@400;500;700&display=swap">
<link rel="stylesheet" href="style.css">
`;
body = body.replace(/href="\.\.\/"/, 'href="index.html"');
const showMain = data.brand.showMainPage !== false;
if (!showMain) body = body.replace(/href="index\.html"/, 'href="#"');
writeFileSync(join(out, showMain ? "gangnam.html" : "index.html"), head + body);

// 메인 페이지(첫 화면): dist/index.html 을 같은 방식으로 변환, 매장 링크는 gangnam.html 로
if (showMain) {
  const h = readFileSync(join(root, "dist", "index.html"), "utf8");
  let mb = h.slice(h.indexOf("<body") , h.lastIndexOf("</body>"));
  mb = mb.replace(/^<body[^>]*>/, "").replace(early, `<script>try{if(!matchMedia("(prefers-reduced-motion: reduce)").matches){document.documentElement.classList.add("splash-on")}}catch(e){}</script>`);
  mb = mb.replace(/href="gangnam\/"/g, 'href="gangnam.html"');
  writeFileSync(join(out, "index.html"), head.replace(/<title>.*<\/title>/, `<title>${data.brand.name}</title>`) + `<div class="home-wrap">` + mb + `</div>`);
}

let css = readFileSync(join(root, "style.css"), "utf8");
// 2) 본문 폰트 대체
css = css.replace(`--font: "Pretendard Variable", Pretendard,`, `--font: "Pretendard Variable", Pretendard, "Noto Sans KR",`);
// 4) 상단 바 안전 영역
if (!css.includes(".topbar { position: fixed; top: 0;")) throw new Error("style.css 의 .topbar 규칙을 찾지 못했습니다.");
css = css.replace(".topbar { position: fixed; top: 0;", ".topbar { position: fixed; top: env(safe-area-inset-top, 0px);");
css += `\n/* 공유용 사본: 지도 자리에 매장 사진 */\n.map-ph { position: relative; display: block; background-size: cover; background-position: center; filter: none; min-height: 260px; }\n.map-ph span { position: absolute; left: 0; right: 0; bottom: 0; padding: 28px 16px 14px; color: #fff; font-size: 14px; background: linear-gradient(transparent, rgba(0,0,0,.7)); }\n`;
writeFileSync(join(out, "style.css"), css);

cpSync(join(root, "images"), join(out, "images"), { recursive: true });
console.log(`완료: share/ (${store.name}) — index.html, style.css, images/`);
