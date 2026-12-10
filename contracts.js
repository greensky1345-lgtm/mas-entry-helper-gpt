function readCsv(text) {
  const source = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (char === "," || char === "\n" || char === "\r")) {
      row.push(field.trim());
      field = "";
      if (char !== ",") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (char === "\r" && source[i + 1] === "\n") i++;
      }
    } else field += char;
  }
  if (quoted) throw new Error("CSV에 닫히지 않은 큰따옴표가 있습니다.");
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  const header = rows.shift() || [];
  const keys = ["세부품명번호", "품목명", "업체명", "계약번호"];
  const columns = keys.map(key => header.indexOf(key));
  const date = header.indexOf("기준일");
  const businessId = header.indexOf("업체식별번호");
  if (columns.includes(-1) || !rows.length) throw new Error("필수 열과 자료 행을 확인하세요.");
  return rows.map((entry, index) => {
    const [code, item, supplier, contract] = columns.map(column => entry[column]);
    if (entry.length !== header.length || !code || !item || !supplier || !contract) {
      throw new Error("CSV " + (index + 2) + "번째 행의 열 개수 또는 필수 값을 확인하세요.");
    }
    return { code, item, supplier, contract, date: entry[date] || "", businessId: entry[businessId] || "" };
  });
}

function lookup(data, query) {
  const normalize = value => value.toLowerCase().replace(/\s/g, "");
  const term = normalize(query);
  const rows = data.filter(row => normalize(row.item).includes(term) || normalize(row.code).includes(term));
  return summarizeContracts(rows);
}

function summarizeContracts(rows) {
  return {
    rows,
    suppliers: new Set(rows.map(row => row.businessId || row.supplier)).size,
    contracts: new Set(rows.map(row => row.contract)).size
  };
}

function vendorBreakdown(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = row.businessId || row.supplier;
    if (!groups.has(key)) groups.set(key, { name: row.supplier, contracts: new Set() });
    groups.get(key).contracts.add(row.contract);
  }
  return [...groups.values()]
    .map(({ name, contracts }) => ({ name, count: contracts.size }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));
}

function reviewRoute(hasProduct, hasNotice, statuses) {
  if (!hasProduct || !hasNotice) return "품목·공고 사전검토";
  if (statuses.some(state => state !== "준비됨" && state !== "해당 없음")) return "증빙 검토";
  return "신청서류 검토";
}

if (typeof module !== "undefined") {
  module.exports = { readCsv, lookup, summarizeContracts, vendorBreakdown, reviewRoute };
}


