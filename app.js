const example = readCsv(`세부품명번호,품목명,업체명,계약번호,기준일
DEMO-01,사무용 의자,가상업체 A,DEMO-A01,2026-12-10
DEMO-01,사무용 의자,가상업체 A,DEMO-A02,2026-12-10
DEMO-01,사무용 의자,가상업체 B,DEMO-B01,2026-12-10
DEMO-01,사무용 의자,가상업체 C,DEMO-C01,2026-12-10
DEMO-01,사무용 의자,가상업체 D,DEMO-D01,2026-12-10
DEMO-02,사무용 책상,가상업체 C,DEMO-C02,2026-12-10
DEMO-02,사무용 책상,가상업체 B,DEMO-B02,2026-12-10
DEMO-03,이동식 서랍장,가상업체 D,DEMO-D02,2026-12-10
DEMO-04,열펌프,가상 열펌프업체 A,DEMO-HP01,2026-12-10
DEMO-04,열펌프,가상 열펌프업체 A,DEMO-HP02,2026-12-10
DEMO-04,열펌프,가상 열펌프업체 B,DEMO-HP03,2026-12-10`);

const get = id => document.getElementById(id);
let data = example;
let selection = 0;
let page = 1;
const pageSize = 8;
let chosen = null;
let currentMarket = null;
const stages = ["공고·신청 준비", "거래·가격 자료", "계약 준비"];
const checks = [
  [0, "업체 등록과 취급 품목", "등록 정보와 제품의 세부품명을 대조합니다."],
  [0, "제품 규격서와 모델 설명", "공고 요구 사양과 규격서의 모델·치수·성능을 대조합니다."],
  [0, "인증·확인서", "해당 공고의 요구 문구와 보유 자료의 유효기간을 확인합니다."],
  [1, "납품실적과 거래 증빙", "계약서, 거래명세서 등 보유 자료를 모델별로 정리합니다."],
  [1, "가격자료", "공고가 요구하는 거래·가격 증빙의 대상 기간과 자료 형식을 확인합니다."],
  [2, "계약 단계 제출자료", "공고의 계약 단계 제출서류와 준비 일정을 확인합니다."]
];
const examples = [
  "나라장터 등록정보, 취급 품목 또는 공급확약 자료",
  "제품 규격서, 모델별 사양표, 카탈로그",
  "공고에서 정한 인증서, 확인서, 시험성적서",
  "납품 계약서, 실적증명서, 거래명세서",
  "공고에서 요청한 거래내역표, 단가 근거, 세금계산서",
  "계약 단계 안내문과 공고에 지정된 제출서류"
];
const states = ["확인 필요", "준비됨", "보완 필요", "해당 없음"];
const format = new Intl.NumberFormat("ko-KR");

const stageAreas = stages.map(name => {
  const area = document.createElement("div");
  area.className = "stage";
  const heading = document.createElement("h3");
  heading.textContent = name;
  area.append(heading);
  get("checklist").append(area);
  return area;
});

checks.forEach(([stage, name, guidance], index) => {
  const row = document.createElement("div");
  row.className = "evidence";
  const title = document.createElement("label");
  const control = document.createElement("select");
  control.id = "check-" + index;
  title.htmlFor = control.id;
  title.textContent = name;
  states.forEach(state => control.add(new Option(state, state)));
  const detail = document.createElement("small");
  detail.textContent = guidance + " 자료 예시: " + examples[index] + ".";
  row.append(title, control, detail);
  for (const [key, text] of [["evidence", "보유 자료명"], ["basis", "공고 근거·확인 메모"], ["owner", "담당자"], ["deadline", "준비 기한"]]) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = key === "deadline" ? "date" : "text";
    input.id = key + "-" + index;
    input.addEventListener("input", refreshConsult);
    label.append(text, input);
    row.append(label);
  }
  control.addEventListener("change", refreshConsult);
  stageAreas[stage].append(row);
});

function clearReview() {
  ["notice-number", "notice-url", "due"].forEach(id => { get(id).value = ""; });
  get("notice-state").value = "미확인";
  checks.forEach((_, index) => {
    get("check-" + index).value = "확인 필요";
    get("evidence-" + index).value = "";
    get("basis-" + index).value = "";
    get("owner-" + index).value = "";
    get("deadline-" + index).value = "";
  });
}

function confirmChange() {
  const hasWork = field("notice-number") || field("notice-url") || field("due") ||
    checks.some((_, index) => field("evidence-" + index) || field("basis-" + index) || field("owner-" + index) || field("deadline-" + index) ||
      field("check-" + index) !== "확인 필요");
  return !hasWork || window.confirm("검토 품목을 바꾸면 현재 공고와 증빙 점검 내용이 초기화됩니다. 계속할까요?");
}

function populateProducts() {
  const candidates = new Map(lookup(data, field("query")).rows.map(row => [row.code, row.item]));
  if (chosen && !candidates.has(chosen.code)) candidates.set(chosen.code, chosen.item);
  get("product").replaceChildren(new Option("품목 후보 선택", ""),
    ...Array.from(candidates, ([code, item]) => new Option(item + " · " + code, code)));
  get("product").value = chosen?.code || "";
}

function populateDates() {
  const previous = field("snapshot");
  const available = chosen ? data.filter(row => row.code === chosen.code) : lookup(data, field("query")).rows;
  const dates = [...new Set(available.map(row => row.date || "미기재"))].sort();
  get("snapshot").replaceChildren(new Option("기준일 선택", ""), ...dates.map(date => new Option(date, date)));
  get("snapshot").value = dates.includes(previous) ? previous : (dates.length === 1 ? dates[0] : "");
}

function render() {
  const matching = chosen ? data.filter(row => row.code === chosen.code) : lookup(data, field("query")).rows;
  const date = field("snapshot");
  const mixed = new Set(matching.map(row => row.date || "미기재")).size > 1;
  const result = summarizeContracts(date ? matching.filter(row => (row.date || "미기재") === date) : mixed ? [] : matching);
  currentMarket = result;
  get("contracts").textContent = format.format(result.contracts);
  get("suppliers").textContent = format.format(result.suppliers);
  const dates = [...new Set(result.rows.map(row => row.date || "미기재"))].sort();
  const scope = result.rows.length
    ? "기준일 " + (dates.length === 1 ? dates[0] : "혼재 · 표에서 확인") + " · 표시 행 " + format.format(result.rows.length)
    : mixed && !date ? "여러 기준일이 있습니다. 기준일을 선택하면 집계합니다." : "검색 결과가 없습니다.";
  const incomplete = result.rows.some(row => row.businessId) && result.rows.some(row => !row.businessId);
  get("scope").textContent = scope + (incomplete ? " · 업체 식별정보 일부 누락" : "");
  get("item-count").textContent = format.format(new Set(result.rows.map(row => row.code)).size);
  const leaders = vendorBreakdown(result.rows).slice(0, 5);
  const bars = leaders.map(({ name, count }) => {
    const line = document.createElement("div");
    line.className = "bar-row";
    const label = document.createElement("span");
    label.textContent = name;
    const bar = document.createElement("progress");
    bar.max = leaders[0].count;
    bar.value = count;
    bar.setAttribute("aria-label", name + " 계약 " + count + "건");
    const value = document.createElement("strong");
    value.textContent = count + "건";
    line.append(label, bar, value);
    return line;
  });
  get("vendors").replaceChildren(...bars);
  if (!bars.length) get("vendors").textContent = "표시할 공급업체가 없습니다.";
  const pages = Math.max(1, Math.ceil(result.rows.length / pageSize));
  page = Math.min(page, pages);
  get("pages").hidden = pages === 1;
  get("prev").disabled = page === 1;
  get("next").disabled = page === pages;
  get("page").textContent = page + " / " + pages;
  const fragment = document.createDocumentFragment();
  result.rows.slice((page - 1) * pageSize, page * pageSize).forEach(item => {
    const row = document.createElement("tr");
    [item.item, item.code, item.supplier, item.contract, item.date || "미기재"].forEach(value => {
      row.insertCell().textContent = value;
    });
    fragment.append(row);
  });
  get("results").replaceChildren(fragment);
  refreshConsult();
}

function updateItems() {
  const names = [...new Set(data.map(row => row.item))].sort((a, b) => a.localeCompare(b, "ko"));
  get("items").replaceChildren(...names.slice(0, 200).map(name => new Option(name, name)));
}
get("query").addEventListener("input", () => { page = 1; populateProducts(); populateDates(); render(); });
get("snapshot").addEventListener("change", () => { page = 1; render(); });
get("product").addEventListener("change", () => {
  const code = field("product");
  if (code !== (chosen?.code || "")) {
    if (!confirmChange()) {
      get("product").value = chosen?.code || "";
      return;
    }
    chosen = data.find(row => row.code === code) || null;
    get("provisional").value = "";
    clearReview();
  }
  page = 1;
  populateDates();
  render();
});
get("prev").addEventListener("click", () => { page--; render(); });
get("next").addEventListener("click", () => { page++; render(); });
["company", "model", "note", "notice-state", "notice-number", "notice-url", "due", "provisional"].forEach(id => get(id).addEventListener("input", refreshConsult));
get("file").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  const current = ++selection;
  event.target.value = "";
  try {
    const incoming = readCsv(await file.text());
    if (current !== selection) return;
    if (chosen && !incoming.some(row => row.code === chosen.code) && !confirmChange()) return;
    if (chosen && !incoming.some(row => row.code === chosen.code)) { chosen = null; clearReview(); }
    data = incoming;
    page = 1;
    updateItems();
    get("snapshot").value = "";
    get("source").textContent = (incoming.every(row => row.code.startsWith("DEMO-") && row.contract.startsWith("DEMO-")) ? "시연용 가상 데이터 · " : "") + file.name;
    get("reset").hidden = false;
    get("query").value = "";
    get("file-status").textContent = format.format(data.length) + "개 행을 불러왔습니다.";
    populateProducts(); populateDates();
    render();
  } catch (error) {
    if (current === selection) get("file-status").textContent = "불러오기 오류 · " + error.message;
  }
});

get("reset").addEventListener("click", () => {
  selection++;
  if (chosen && !example.some(row => row.code === chosen.code) && !confirmChange()) return;
  if (chosen && !example.some(row => row.code === chosen.code)) { chosen = null; clearReview(); }
  data = example;
  page = 1;
  updateItems();
  get("snapshot").value = "";
  get("source").textContent = "시연용 가상 데이터";
  get("reset").hidden = true;
  get("query").value = "사무용 의자";
  get("file-status").textContent = "";
  populateProducts(); populateDates();
  render();
});

function field(id) {
  return get(id).value.trim();
}

function diagnostic() {
  const noticeUrl = field("notice-url");
  const validUrl = /^https?:\/\/[^\s/]+/i.test(noticeUrl);
  const confirmed = field("notice-state") === "확인함" && Boolean(field("notice-number") || validUrl);
  const items = checks.map(([stage, name, guidance], index) => {
    const evidence = field("evidence-" + index);
    const basis = field("basis-" + index);
    const selected = field("check-" + index);
    const state = selected === "해당 없음" && (!confirmed || !basis) ? "확인 필요" : selected;
    return { stage, name, guidance, evidence, basis, state, selected, owner:field("owner-" + index), deadline:field("deadline-" + index) };
  });
  const route = reviewRoute(Boolean(chosen), confirmed, items.map(item => item.state));
  return { items, route, confirmed, validUrl };
}

function priorityTasks(diagnosis) {
  const today = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul", year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  return diagnosis.items
    .filter(item => item.state === "확인 필요" || item.state === "보완 필요")
    .map(item => ({...item, priority:item.deadline && item.deadline < today ? 1 : item.state === "보완 필요" ? 2 : 3}))
    .sort((a,b) => a.priority-b.priority || (a.deadline || "9999").localeCompare(b.deadline || "9999"));
}

function renderTasks(diagnosis) {
  const tasks = priorityTasks(diagnosis);
  const rows = [];
  if (!chosen || !diagnosis.confirmed) rows.push(["공고 확인", "제품의 세부품명과 적용 공고를 확인합니다.", "미지정", "미정"]);
  tasks.forEach(item => rows.push([
    ["", "기한 경과", "보완 필요", "확인 필요"][item.priority],
    item.name + " · " + item.guidance, item.owner || "미지정", item.deadline || "미정"
  ]));
  if (!rows.length) rows.push(["검토", "준비자료의 공고 적합성과 유효기간을 최종 검토합니다.", "미지정", "미정"]);
  get("work-rows").replaceChildren(...rows.map(values => {
    const row = document.createElement("tr");
    values.forEach(value => { row.insertCell().textContent = value; });
    return row;
  }));
}

function refreshConsult() {
  const diagnosis = diagnostic();
  renderTasks(diagnosis);
  get("provisional").disabled = Boolean(chosen);
  get("product-status").textContent = chosen ? "검토 품목: " + chosen.item + " · " + chosen.code :
    field("provisional") ? "잠정 품목: " + field("provisional") : "검색과 별도로 상담에 사용할 품목을 선택할 수 있습니다.";
  get("notice-status").textContent = field("notice-url") && !diagnosis.validUrl
    ? "공고 URL은 http:// 또는 https:// 주소를 입력하세요."
    : field("notice-state") === "확인함" && !diagnosis.confirmed ? "공고번호 또는 올바른 공고 URL을 입력하세요." : "";
  get("route").textContent = diagnosis.route;
  get("readiness").textContent = states.map(state =>
    state + " " + diagnosis.items.filter(item => item.state === state).length + "개").join(" · ");
  const missing = [];
  if (!field("company")) missing.push("업체명");
  if (!field("model")) missing.push("모델명");
  if (!chosen && !field("provisional")) missing.push("검토 품목 또는 잠정 품목명");
  for (const id of ["copy", "download", "print"]) get(id).disabled = Boolean(missing.length);
  get("export-help").textContent = missing.length ? "내보내기 전 입력: " + missing.join(", ") : "요청서를 복사하거나 파일로 저장해 직접 전달하세요.";
  get("preview").textContent = summary(diagnosis);
  if (!get("fallback").hidden) get("fallback").value = get("preview").textContent;
}

function summary(diagnosis = diagnostic()) {
  const title = chosen ? chosen.item + " (" + chosen.code + ")" : field("provisional") || "미기재";
  return [
    "MAS 진입 도우미 상담 요청서 | 2026-12-11 | GPT | v1.8",
    "우선 검토 업무: " + diagnosis.route,
    "업체명: " + (field("company") || "미기재"),
    "제품·모델: " + (field("model") || "미기재"),
    "검토 품목: " + title + (chosen ? "" : " · 잠정"),
    "공고 상태: " + (diagnosis.confirmed ? "확인함" : "미확인"),
    "공고번호: " + (field("notice-number") || "미기재"),
    "공고 URL: " + (diagnosis.validUrl ? field("notice-url") : "미기재"),
    "자료 준비 목표일: " + (field("due") || "미정"),
    "계약 자료: " + get("source").textContent,
    chosen && currentMarket?.rows.length
      ? get("scope").textContent + " / 계약 " + currentMarket.contracts + "건 / 업체 " + currentMarket.suppliers + "곳"
      : "검토 품목의 확정 계약 집계 없음",
    "",
    ...stages.flatMap((stage, i) => ["[" + stage + "]", ...diagnosis.items.filter(item => item.stage === i).flatMap(item => [
      "- " + item.name + ": " + item.state,
      ...(item.evidence ? ["  보유 자료: " + item.evidence] : []),
      ...(item.basis ? ["  공고 근거: " + item.basis] : []),
      ...(item.selected !== item.state ? ["  해당 없음으로 처리하려면 확인한 공고와 근거가 필요합니다."] : []),
      ...(["보완 필요", "확인 필요"].includes(item.state) ? ["  다음 행동: " + item.guidance] : [])
    ]), ""]),
    "우선 보완 과제",
    ...(!chosen || !diagnosis.confirmed ? ["- 공고 확인: 제품의 세부품명과 적용 공고 확인"] : []),
    ...priorityTasks(diagnosis).map(item =>
      "- " + item.name + " | 담당 " + (item.owner || "미지정") + " | 기한 " + (item.deadline || "미정")),
    "",
    "상담 질문: " + (field("note") || "미기재")
  ].join("\n");
}

get("print").addEventListener("click", () => { document.querySelector(".print-document").open = true; window.print(); });
get("copy").addEventListener("click", async () => {
  const content = summary();
  try {
    await navigator.clipboard.writeText(content);
    get("fallback").hidden = true;
    get("export-status").textContent = "상담용 준비 목록을 복사했습니다.";
  } catch {
    const field = get("fallback");
    field.value = content;
    field.hidden = false;
    field.focus();
    field.select();
    get("export-status").textContent = "선택한 목록을 Ctrl+C로 복사하세요.";
  }
});

get("download").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob(["\uFEFF", summary()], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "MAS 상담 준비 목록 - 2026-12-11 - GPT - v1.8.txt";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  get("export-status").textContent = "텍스트 파일 저장을 요청했습니다.";
});

function loadDemo() {
  selection++;
  clearReview();
  data = example;
  chosen = data.find(row => row.code === "DEMO-04");
  page = 1;
  get("query").value = "열펌프";
  get("provisional").value = "";
  get("snapshot").value = "";
  get("source").textContent = "시연용 가상 계약 데이터";
  get("file-status").textContent = "가상 열펌프 계약 3건으로 집계를 시연합니다.";
  get("reset").hidden = true;
  get("company").value = "한빛 냉난방 (가상 업체)";
  get("model").value = "HP-100 (시연 모델)";
  get("notice-state").value = "확인함";
  get("notice-number").value = "R26BK01516555-000";
  get("notice-url").value = "https://www.g2b.go.kr/link/PNPE027_01/single/?bidPbancNo=R26BK01516555&bidPbancOrd=000";
  get("due").value = "2026-12-18";
  get("check-1").value = "준비됨";
  get("evidence-1").value = "HP-100 제품규격서 (가상)";
  get("check-3").value = "보완 필요";
  get("basis-3").value = "공고문에서 거래 증빙 요구 여부를 확인할 것 (시연 메모)";
  get("owner-3").value = "고객사 영업 담당 (시연)";
  get("deadline-3").value = "2026-12-18";
  get("note").value = "이 공고의 제품 규격과 모델 HP-100을 비교하고, 준비할 거래자료를 확인해 주세요. (시연 질문)";
  updateItems();
  populateProducts();
  populateDates();
  render();
  get("query").dispatchEvent(new Event("input"));
  document.dispatchEvent(new Event("mas-demo"));
}
get("demo-reset").addEventListener("click", () => {
  if (window.confirm("현재 입력을 시연 값으로 바꿀까요?")) loadDemo();
});
const savedFields = [
  "company","model","note","notice-state","notice-number","notice-url","due","provisional",
  ...checks.flatMap((_, index) => ["check","evidence","basis","owner","deadline"].map(key => key + "-" + index))
];
get("save-diagnosis").addEventListener("click", () => {
  const record = {
    format:"mas-gpt-diagnosis-v1",
    product:chosen ? {code:chosen.code,item:chosen.item} : null,
    fields:Object.fromEntries(savedFields.map(id => [id,field(id)]))
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(record,null,2)], {type:"application/json"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "MAS 진단 - 2026-12-11 - GPT - v1.8.json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  get("diagnosis-file-status").textContent = "진단 파일을 저장했습니다.";
});
get("load-diagnosis").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const record = JSON.parse(await file.text());
    if (record.format !== "mas-gpt-diagnosis-v1" || !record.fields ||
        !savedFields.every(id => typeof record.fields[id] === "string" && record.fields[id].length <= 16000) ||
        !checks.every((_,index) => states.includes(record.fields["check-"+index])) ||
        !["미확인","확인함"].includes(record.fields["notice-state"]) ||
        (record.product !== null && (typeof record.product?.item !== "string" || typeof record.product?.code !== "string"))) {
      throw new Error("Invalid diagnostic format");
    }
    if (!window.confirm("현재 진단 내용을 파일의 내용으로 바꿀까요?")) return;
    savedFields.forEach(id => { get(id).value = record.fields[id]; });
    chosen = record.product ? data.find(row => row.code === record.product.code && row.item === record.product.item) || null : null;
    if (record.product && !chosen) get("provisional").value = record.product.item;
    get("query").value = chosen?.item || get("provisional").value;
    page = 1;
    populateProducts();
    populateDates();
    render();
    get("query").dispatchEvent(new Event("input"));
    get("diagnosis-file-status").textContent = chosen || !record.product
      ? "진단 내용을 불러왔습니다." : "진단을 불러왔습니다. 현재 CSV에 없는 품목은 잠정 품목으로 표시합니다.";
  } catch {
    get("diagnosis-file-status").textContent = "호환되는 GPT 진단 JSON을 선택해 주세요. 기존 내용은 유지합니다.";
  } finally { event.target.value = ""; }
});
loadDemo();
