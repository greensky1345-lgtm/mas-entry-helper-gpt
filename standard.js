(() => {
  const get = id => document.getElementById(id);
  const base = "https://apis.data.go.kr/1230000/ao/PubDataOpnStdService/";
  const specBase = "https://apis.data.go.kr/1230000/ao/HrcspSsstndrdInfoService/";
  const paths = {
    spec: "getPublicPrcureThngInfoThng",
    bid: "getDataSetOpnStdBidPblancInfo",
    award: "getDataSetOpnStdScsbidInfo",
    contract: "getDataSetOpnStdCntrctInfo"
  };
  const size = 50;
  let key = "", active = null, controller = null;
  let requestId = 0;

  function pick(row, kind) {
    const joinDate = (date, time) => [date, time].filter(Boolean).join(" ");
    if (kind === "spec") return {
      name: row.prdctClsfcNoNm, date: row.opninRgstClseDt || row.rgstDt, amount: row.asignBdgtAmt,
      detail: row.orderInsttNm
    };
    if (kind === "contract") return {
      name: row.cntrctNm || row.bidNtceNm, date: row.cntrctCnclsDate, amount: row.cntrctAmt,
      detail: row.cntrctNo ? "계약번호 " + row.cntrctNo : ""
    };
    if (kind === "award") return {
      name: row.bidNtceNm, date: row.fnlSucsfDate || joinDate(row.opengDate, row.opengTm),
      amount: row.fnlSucsfAmt || row.sucsfbidAmt, detail: ""
    };
    return {
      name: row.bidNtceNm, date: row.bidClseDt || joinDate(row.bidClseDate, row.bidClseTm) || row.bidNtceDate,
      amount: row.asignBdgtAmt, detail: ""
    };
  }

  function render() {
    if (!active) {
      get("std-rows").replaceChildren();
      get("std-next").hidden = true;
      return;
    }
    const normalize = value => String(value ?? "").toLowerCase().replace(/\s/g, "");
    const q = normalize(get("query").value);
    const results = active.rows.filter(row => {
      const item = pick(row, active.kind);
      return normalize(item.name).includes(q) || normalize(row.bidNtceNo).includes(q) || normalize(row.cntrctNo).includes(q) || normalize(row.bfSpecRgstNo).includes(q);
    });
    get("std-status").textContent = active.source + " · 전체 응답 " + (active.total ?? "미기재") +
      "행 · 현재 페이지 " + active.rows.length + "행 · 검색 일치 " + results.length + "행" +
      (active.kind === "award" ? " · 개찰 결과에는 같은 공고의 여러 행이 포함될 수 있습니다." : "");
    get("std-next").hidden = !active.page || active.page * size >= active.total;
    get("std-rows").replaceChildren(...results.map(row => {
      const tr = document.createElement("tr");
      const item = pick(row, active.kind);
      const id = String(row.bidNtceNo || "");
      const specId = String(row.bfSpecRgstNo || "");
      const ord = String(row.bidNtceOrd || "000").padStart(3, "0");
      const amount = String(item.amount ?? "").trim();
      for (const value of [
        [item.name, item.detail].filter(Boolean).join(" · ") || "미기재", specId || (id ? id + "-" + ord : "미기재"),
        item.date || "미기재", /^\d+(?:\.\d+)?$/.test(amount) ? Number(amount).toLocaleString("ko-KR") + "원" : "미기재"
      ]) tr.insertCell().textContent = value;
      const cell = tr.insertCell();
      if (active.kind === "spec" && row.specDocFileUrl1) {
        try {
          const url = new URL(row.specDocFileUrl1);
          if (url.protocol === "https:" && url.hostname === "www.g2b.go.kr" &&
              url.pathname.startsWith("/pn/pnz/")) {
            const link = document.createElement("a");
            link.href = url.href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "규격서 열기";
            cell.append(link);
          }
        } catch { /* Invalid source URL is omitted. */ }
      } else if (/^[A-Z0-9-]{6,30}$/i.test(id) && /^\d{3}$/.test(ord)) {
        const link = document.createElement("a");
        link.href = "https://www.g2b.go.kr/link/PNPE027_01/single/?" + new URLSearchParams({bidPbancNo:id,bidPbancOrd:ord});
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "공고 원문";
        cell.append(link);
      }
      return tr;
    }));
  }

  function parse(payload) {
    const response = payload?.response;
    if (!["00","0"].includes(String(response?.header?.resultCode))) throw new Error("API 오류");
    const items = response.body?.items?.item ?? response.body?.items;
    const rows = Array.isArray(items) ? items : items && typeof items === "object" ? [items] : [];
    return {rows, total: response.body?.totalCount};
  }

  async function load(kind, date, page) {
    if (!key) { get("std-status").textContent = "실시간 공고 조회 설정에서 승인된 키를 입력해 주세요."; return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { get("std-status").textContent = "조회 날짜를 선택해 주세요."; return; }
    controller?.abort();
    controller = new AbortController();
    const id = ++requestId;
    const day = date.replace(/-/g, "");
    const byKind = {
      spec:{inqryDiv:"1",inqryBgnDt:day+"0000",inqryEndDt:day+"2359"},
      bid:{bidNtceBgnDt:day+"0000",bidNtceEndDt:day+"2359"},
      award:{opengBgnDt:day+"0000",opengEndDt:day+"2359",bsnsDivCd:"1"},
      contract:{cntrctCnclsBgnDate:day,cntrctCnclsEndDate:day}
    };
    const params = new URLSearchParams({serviceKey:key,type:"json",pageNo:String(page),numOfRows:String(size),...byKind[kind]});
    get("std-status").textContent = "조달청 서비스 조회 중입니다.";
    get("std-next").hidden = true;
    try {
      const response = await fetch((kind === "spec" ? specBase : base) + paths[kind] + "?" + params, {
        signal:controller.signal,credentials:"omit",cache:"no-store",redirect:"error"
      });
      if (!response.ok) throw new Error("HTTP error");
      const result = parse(await response.json());
      if (id !== requestId) return;
      active = {...result,kind,date,page,source:date + " 실시간 API · " + page + "페이지"};
      render();
    } catch {
      if (id === requestId) get("std-status").textContent = "조회 실패. 활용 승인과 브라우저 연결을 확인하거나 JSON 파일을 불러오세요.";
    }
  }

  // Capture the key before the existing notice module clears the input.
  get("enable-live").addEventListener("click", () => {
    const raw = get("notice-key").value.trim();
    if (!raw) return;
    try { key = decodeURIComponent(raw); } catch { key = raw; }
  }, true);
  get("disable-live").addEventListener("click", () => {
    key = "";
    requestId++;
    controller?.abort();
    get("std-next").hidden = true;
  });
  get("std-query").addEventListener("click", () => load(get("std-kind").value, get("std-date").value, 1));
  get("std-next").addEventListener("click", () => { if (active?.page) load(active.kind, active.date, active.page + 1); });
  get("query").addEventListener("input", render);
  get("std-file").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    const id = ++requestId;
    controller?.abort();
    const kind = get("std-kind").value;
    try {
      const result = parse(JSON.parse(await file.text()));
      if (id !== requestId) return;
      active = {...result,kind,source:file.name};
      render();
    } catch {
      if (id === requestId) get("std-status").textContent = "개방표준 응답 JSON을 읽지 못했습니다.";
    } finally { event.target.value = ""; }
  });
})();

