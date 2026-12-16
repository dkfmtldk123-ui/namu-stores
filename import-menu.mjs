// 메뉴 사진 가져오기:
//   node import-menu.mjs "<메뉴 사진 폴더>" [--slug gangnam] [--branch 강남역2호점]
//
// 메뉴 사진 폴더(예: ~/Downloads/1.기본이미지) 안의 하위 폴더 하나가 메뉴 분류(탭) 하나가 됩니다.
//  - 사진 파일 이름이 메뉴 이름입니다(확장자 제외).
//  - 사진은 웹용으로 줄여서(긴 변 1000px, JPEG) images/menu/ 에 저장합니다.
//  - stores.json 의 defaultMenu(전체 메뉴)와, 지정한 매장의 recommend(지점 추천메뉴)를 새로 씁니다.
//  - 이미 입력해 둔 가격(price), 설명(desc)은 같은 분류, 같은 이름이면 그대로 유지합니다.
//
// 맥의 sips 로 사진을 줄입니다(별도 설치 필요 없음).
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const src = args.find((a) => !a.startsWith("--"));
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const slug = opt("slug", "gangnam");
const branch = opt("branch", "강남역2호점");
if (!src || !existsSync(src)) { console.error("사용법: node import-menu.mjs \"<메뉴 사진 폴더>\""); process.exit(1); }

const nfc = (s) => s.normalize("NFC");
const MAX = 1000, QUALITY = 72;

// 탭 순서와 이름 (폴더 이름 → 화면에 보일 이름). 폴더가 없으면 건너뜁니다.
const CATEGORIES = [
  { folder: "세트메뉴", name: "세트메뉴", code: "set" },
  { folder: "사시미", name: "사시미", code: "sashimi" },
  { folder: "제철메뉴", name: "제철메뉴", code: "season", seasonOrder: ["겨울", "가을"] },
  { folder: "식사메뉴[초밥류]", name: "초밥류", code: "sushi" },
  { folder: "구이요리", name: "구이요리", code: "grill" },
  { folder: "수제튀김", name: "수제튀김", code: "fry" },
  { folder: "일품요리", name: "일품요리", code: "dish" },
  { folder: "나베", name: "나베", code: "nabe" },
  { folder: "샐러드", name: "샐러드", code: "salad" },
  { folder: "식사메뉴[가정식]", name: "가정식", code: "home", onlyEnding: " 가정식" },
];
// 사이트에 넣지 않을 사진 (분류|파일명)
const EXCLUDE = new Set(["세트메뉴|커플세트", "일품요리|피자 3종"]);
// 분류별로 맨 앞에 보여 줄 메뉴 (한 화면에 3개가 보이므로 앞의 3개가 메인). 나머지는 이름순으로 뒤에 붙습니다.
const FIRST = {
  "사시미": ["오늘의 사시미", "특선 사시미 모리아와세", "광어+연어 사시미"],
  "제철메뉴": ["굴튀김", "방어 사시미[대]", "방어+연어 사시미"],
  "식사메뉴[초밥류]": ["특모둠 초밥", "오마카세 초밥[15pcs]", "오늘의 초밥"],
  "수제튀김": ["도리 가라아게", "에비덴뿌라", "문어 튀김"],
  "일품요리": ["흑초 만난 탕수육", "투뿔 한우 타다끼", "오사카풍 오꼬노미야끼"],
  "나베": ["얼큰 수제비 해물짬뽕나베", "밀푀유 나베", "봉골레 生백합나베"],
  "식사메뉴[가정식]": ["살얼음동동 냉소바 가정식", "도톤보리 텐동 가정식", "生연어 사케동 가정식"],
};
const RECOMMEND_FOLDER = "지점 추천메뉴";

const entries = (dir) => readdirSync(dir).map((n) => ({ raw: n, name: nfc(n), path: join(dir, n) }));
const isJpg = (n) => /\.(jpe?g|png)$/i.test(n);
const findDir = (parent, name) => entries(parent).find((e) => e.name === nfc(name) && statSync(e.path).isDirectory());
const listImages = (dir) => {
  const out = [];
  const walk = (d, sub) => {
    for (const e of entries(d).sort((a, b) => a.name.localeCompare(b.name, "ko"))) {
      if (statSync(e.path).isDirectory()) walk(e.path, e.name);
      else if (isJpg(e.name)) out.push({ file: e.path, name: e.name.replace(/\.[^.]+$/, ""), sub });
    }
  };
  walk(dir, "");
  return out;
};

const outDir = join(root, "images", "menu");
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

let count = 0;
const resize = (file, dest) => {
  execFileSync("sips", ["-Z", String(MAX), "-s", "format", "jpeg", "-s", "formatOptions", String(QUALITY), file, "--out", join(root, dest)], { stdio: "ignore" });
  count++;
};

// 기존 stores.json 에서 가격/설명 보존용 사전
const data = JSON.parse(readFileSync(join(root, "stores.json"), "utf8"));
const keep = new Map();
for (const m of data.defaultMenu || []) keep.set(`${m.category}|${m.name}`, m);

const menu = [];
for (const c of CATEGORIES) {
  const dir = findDir(src, c.folder);
  if (!dir) { console.log(`건너뜀(폴더 없음): ${c.folder}`); continue; }
  let imgs = listImages(dir.path).filter((im) => !EXCLUDE.has(`${c.folder}|${nfc(im.name)}`));
  if (c.onlyEnding) imgs = imgs.filter((im) => nfc(im.name).endsWith(c.onlyEnding));   // 반찬 포함 사진만 쓰고 단품은 뺌
  const first = (FIRST[c.folder] || []).map(nfc);
  const rank = (im) => { const i = first.indexOf(nfc(im.name)); return i < 0 ? 999 : i; };
  imgs.sort((a, b) => rank(a) - rank(b));   // 지정한 메뉴를 맨 앞으로 (나머지는 기존 순서 유지)
  if (c.seasonOrder) imgs.sort((a, b) => (rank(a) - rank(b)) || (c.seasonOrder.indexOf(a.sub) - c.seasonOrder.indexOf(b.sub)) || a.name.localeCompare(b.name, "ko"));
  imgs.forEach((im, i) => {
    const rel = `images/menu/${c.code}-${String(i + 1).padStart(2, "0")}.jpg`;
    resize(im.file, rel);
    const old = keep.get(`${c.name}|${nfc(im.name)}`) || {};
    const item = { name: nfc(im.name).replace(/ 가정식$/, "") };   // 이름 뒤의 "가정식"은 뺌
    if (im.sub) item.en = im.sub;                       // 제철메뉴는 계절을 작게 표시
    item.category = c.name;
    item.image = rel;
    if (old.desc) item.desc = old.desc;
    if (old.price) item.price = old.price;
    menu.push(item);
  });
  console.log(`${c.name.padEnd(10)} ${imgs.length}장`);
}
data.defaultMenu = menu;

// 지점 추천메뉴 (해당 매장 전용)
const rec = findDir(src, RECOMMEND_FOLDER);
const recDir = rec && findDir(rec.path, branch);
const store = data.stores.find((s) => s.slug === slug);
if (store && recDir) {
  const oldRec = new Map((store.recommend || []).map((m) => [m.name, m]));
  store.recommend = listImages(recDir.path).map((im, i) => {
    const rel = `images/menu/rec-${slug}-${String(i + 1).padStart(2, "0")}.jpg`;
    resize(im.file, rel);
    const item = { name: nfc(im.name), image: rel };
    const old = oldRec.get(item.name) || {};
    if (old.desc) item.desc = old.desc;
    if (old.price) item.price = old.price;
    return item;
  });
  console.log(`지점 추천메뉴(${branch}) ${store.recommend.length}장`);
} else {
  console.log(`지점 추천메뉴를 찾지 못했습니다: ${RECOMMEND_FOLDER}/${branch}`);
}

writeFileSync(join(root, "stores.json"), JSON.stringify(data, null, 2) + "\n");
console.log(`\n완료: 사진 ${count}장을 images/menu/ 에 저장하고 stores.json 을 갱신했습니다.`);
