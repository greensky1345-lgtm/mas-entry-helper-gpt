(() => {
  const get = id => document.getElementById(id);
  const base = "https://apis.data.go.kr/1230000/ao/PubDataOpnStdService/";
  const specBase = "https://apis.data.go.kr/1230000/ao/HrcspSsstndrdInfoService/";
  const serviceBases = {
    spec: specBase,
    plan: "https://apis.data.go.kr/1230000/ao/OrderPlanSttusService/",
    process: "https://apis.data.go.kr/1230000/ao/CntrctProcssIntgOpenService/",
    mas: "https://apis.data.go.kr/1230000/at/ShoppingMallPrdctInfoService/"
  };
  const paths = {
    plan: "getOrderPlanSttusListThng",
    process: "getCntrctProcssIntgOpenThng",
    mas: "getMASCntrctPrdctInfoList",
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
    if (kind === "plan") return {
      name: row.bizNm || row.dtilPrdctClsfcNoNm || row.prdctClsfcNoNm,
      date: [row.orderYear, row.orderMnth].filter(Boolean).join("-"), amount: row.sumOrderAmt,
      detail: row.orderInsttNm
    };
    if (kind === "mas") return {
      name: row.prdctClsfcNoNm || row.prdctSpecNm, date: row.cntrctEndDate,
      amount: row.cntrctPrceAmt, detail: row.cntrctCorpNm
    };
    if (kind === "process") return {
      name: row.bidNtceNm || row.orderBizNm, date: row.bidNtceDt,
      detail: [
        row.orderPlanUntyNo && "발주계획 " + row.orderPlanUntyNo,
        row.bfSpecRgstNo && "사전규격 " + row.bfSpecRgstNo,
        "낙찰 " + countRelated(row.bidwinrInfoList),
        "계약 " + countRelated(row.cntrctInfoList)
      ].filter(Boolean).join(" / ")
    };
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

  function countRelated(value) {
    if (!value) return "정보 미제공";
    if (Array.isArray(value)) return value.length + "건";
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.length + "건" : "상세 확인 필요";
    } catch { return "상세 확인 필요"; }
  }

  function modeChanged() {
    const kind = get("std-kind").value;
    get("std-date-label").hidden = kind === "process";
    get("std-number-label").hidden = kind !== "process";
    if (kind === "process" && !get("std-number").value.trim()) {
      get("std-number").value = get("notice-number").value.trim().replace(/-\d{3}$/, "");
    }
    get("std-hint").textContent = {
      plan: "게시일에 등록된 계획 가운데 선택 월부터 12개월간의 물품 발주 예정 사업을 표시합니다.",
      process: "물품 공고번호를 입력하세요. 입찰공고 또는 발주계획 결과에서 ‘과정 추적’을 누를 수도 있습니다.",
      mas: "등록일 기준 MAS 품목을 조회합니다. 위 검색어가 있으면 서버 품명 조건에도 적용합니다.",
      spec: "등록일 기준 자료입니다. 의견 등록 마감과 규격서 원문을 확인하세요."
    }[kind] || "날짜별 자료를 조회하고 위 검색어로 현재 페이지를 좁힙니다.";
  }

  function follow(number) {
    get("std-kind").value = "process";
    get("std-number").value = number;
    modeChanged();
    return load("process", "", 1, number);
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
      return active.kind === "process" || normalize(item.name).includes(q) || normalize(item.detail).includes(q) || normalize(row.prdctClsfcNoNm).includes(q) || normalize(row.dtilPrdctClsfcNoNm).includes(q) || normalize(row.orderPlanUntyNo).includes(q) || normalize(row.bidNtceNo).includes(q) || normalize(row.cntrctNo).includes(q) || normalize(row.bfSpecRgstNo).includes(q);
    });
    get("std-status").textContent = active.source + " · 전체 응답 " + (active.total ?? "미기재") +
      "행 · 현재 페이지 " + active.rows.length + "행 · 검색 일치 " + results.length + "행" +
      (active.kind === "award" ? " · 개찰 결과에는 같은 공고의 여러 행이 포함될 수 있습니다." : "");
    get("std-next").hidden = !active.page || active.page * size >= active.total;
    get("std-rows").replaceChildren(...results.map(row => {
      const tr = document.createElement("tr");
      const item = pick(row, active.kind);
      const related = String(row.bidNtceNoList || "").match(/(R\d{2}BK\d{8})(\d{3})?/i);
      const id = String(row.bidNtceNo || related?.[1] || "");
      const specId = String(row.bfSpecRgstNo || (active.kind === "plan" ? row.orderPlanUntyNo : active.kind === "mas" ? row.shopngCntrctNo : "") || "");
      const ord = String(row.bidNtceOrd || related?.[2] || "000").padStart(3, "0");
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
        if (active.kind !== "process") {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "secondary";
          button.textContent = "과정 추적";
          button.addEventListener("click", () => follow(id));
          cell.append(" ", button);
        }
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

  async function load(kind, date, page, number = "", product = get("query").value.trim()) {
    if (!key) { get("std-status").textContent = "실시간 공고 조회 설정에서 승인된 키를 입력해 주세요."; return; }
    if (kind === "process" && !/^(?:R\d{2}BK\d{8}|\d{11})$/i.test(number)) { get("std-status").textContent = "물품 공고번호를 차수 없이 입력해 주세요."; return; }
    if (kind !== "process" && !/^\d{4}-\d{2}-\d{2}$/.test(date)) { get("std-status").textContent = "조회 날짜를 선택해 주세요."; return; }
    controller?.abort();
    controller = new AbortController();
    const id = ++requestId;
    const day = date.replace(/-/g, "");
    const next = new Date(Date.UTC(Number(day.slice(0,4)), Number(day.slice(4,6)) + 10, 1));
    const endMonth = kind === "plan" ? next.toISOString().slice(0,7).replace("-", "") : "";
    const byKind = {
      plan:{inqryDiv:"1",orderBgnYm:day.slice(0,6),orderEndYm:endMonth,inqryBgnDt:day+"0000",inqryEndDt:day+"2359"},
      process:{inqryDiv:"1",bidNtceNo:number.toUpperCase()},
      mas:{inqryDiv:"1",rgstDtBgnDt:day+"0000",rgstDtEndDt:day+"2359",...(product ? {prdctClsfcNoNm:product} : {})},
      spec:{inqryDiv:"1",inqryBgnDt:day+"0000",inqryEndDt:day+"2359"},
      bid:{bidNtceBgnDt:day+"0000",bidNtceEndDt:day+"2359"},
      award:{opengBgnDt:day+"0000",opengEndDt:day+"2359",bsnsDivCd:"1"},
      contract:{cntrctCnclsBgnDate:day,cntrctCnclsEndDate:day}
    };
    const params = new URLSearchParams({serviceKey:key,type:"json",pageNo:String(page),numOfRows:String(size),...byKind[kind]});
    get("std-status").textContent = "조달청 서비스 조회 중입니다.";
    get("std-next").hidden = true;
    try {
      const response = await fetch((serviceBases[kind] || base) + paths[kind] + "?" + params, {
        signal:controller.signal,credentials:"omit",cache:"no-store",redirect:"error"
      });
      if (!response.ok) throw new Error("HTTP error");
      const result = parse(await response.json());
      if (id !== requestId) return;
      active = {...result,kind,date,page,number,product,source:(kind === "process" ? number : date) + " 실시간 API · " + page + "페이지"};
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
  get("std-query").addEventListener("click", () => load(get("std-kind").value, get("std-date").value, 1, get("std-number").value.trim().replace(/-\d{3}$/, "")));
  get("std-next").addEventListener("click", () => { if (active?.page) load(active.kind, active.date, active.page + 1, active.number, active.product); });
  get("query").addEventListener("input", render);
  get("std-kind").addEventListener("change", modeChanged);
  function showExampleProcess() {
    controller?.abort();
    requestId++;
    get("std-kind").value = "process";
    get("std-number").value = "R26BK01516555";
    active = {
      kind:"process", total:1, source:"시연 · 조달청 실조회 공고 R26BK01516555",
      rows:[{
        bidNtceNm:"가칭)광산고 신축 냉난방기 구매 설치 일반경쟁 입찰 공고",
        bidNtceNo:"R26BK01516555",bidNtceOrd:"000",bidNtceDt:"2026-05-12 16:28:38",
        orderPlanUntyNo:"R26DD20756451",orderBizNm:"가칭)광산고 냉난방기 구매설치",
        bidwinrInfoList:"원문 확인",cntrctInfoList:"원문 확인"
      }]
    };
    modeChanged();
    render();
  }
  document.addEventListener("mas-demo", showExampleProcess);
  showExampleProcess();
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



