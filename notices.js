(() => {
  const byId = id => document.getElementById(id);
  const search = byId("query");
  const status = byId("notice-results-status");
  const table = byId("notice-results");
  const more = byId("notice-more");
  const endpoint = "https://apis.data.go.kr/1230000/ad/BidPublicInfoService02/getBidPblancListInfoThngPPSSrch02";
  let current = [];
  let imported = [];
  let live = [];
  let cap = 12;
  let key = "";
  let timer;
  let controller;
  let revision = 0;
  const normalize = value => String(value ?? "").toLowerCase().replace(/\s/g, "");
  const validNo = value => /^[A-Z0-9-]{6,30}$/i.test(value);
  const validOrder = value => /^\d{1,3}$/.test(value);

  function noticeUrl(number, order) {
    const query = new URLSearchParams({ bidPbancNo: number, bidPbancOrd: order.padStart(3, "0") });
    return "https://www.g2b.go.kr/link/PNPE027_01/single/?" + query;
  }

  function parseResponse(payload) {
    const response = payload?.response;
    if (!response || !["0", "00"].includes(String(response.header?.resultCode))) {
      throw new Error("입찰공고 API 응답 또는 활용 승인 상태를 확인해 주세요.");
    }
    const items = response.body?.items?.item ?? response.body?.items;
    return (Array.isArray(items) ? items : items && typeof items === "object" ? [items] : [])
      .map(item => ({
        name: String(item.bidNtceNm || "").trim(),
        number: String(item.bidNtceNo || "").trim(),
        order: String(item.bidNtceOrd ?? "000").trim(),
        deadline: String(item.bidClseDt || "")
      }))
      .filter(item => item.name && validNo(item.number) && validOrder(item.order));
  }

  function render(message = "") {
    const term = normalize(search.value);
    const match = value => value && normalize(value).includes(term);
    const local = term.length >= 2
      ? Object.entries(noticeCatalog).flatMap(([category, entries]) => {
          if (!match(category) && !/^[a-z0-9-]{4,}$/i.test(term)) return [];
          return entries.filter(([number]) => match(category) || match(number))
            .map(([number, order]) => ({ name: category, number, order, deadline: "", source: "카테고리 자료" }));
        })
      : [];
    const exampleNotice = {
      name:"가칭)광산고 신축 냉난방기 구매 설치 일반경쟁 입찰 공고",
      number:"R26BK01516555", order:"000", deadline:"",
      source:"실제 공고 · 시연 예시"
    };
    const demoMatches = term.length >= 2 && (
      match(exampleNotice.name) || match(exampleNotice.number) || match("열펌프") || match("전기히트펌프")
    );
    const records = [
      ...(demoMatches ? [exampleNotice] : []),
      ...live.map(row => ({ ...row, source: "실시간 공고" })),
      ...imported.filter(row => term.length >= 2 && (match(row.name) || match(row.number)))
        .map(row => ({ ...row, source: "불러온 공고" })),
      ...local
    ];
    current = [...new Map(records.reverse().map(item => [item.number + "-" + item.order.padStart(3, "0"), item])).values()].reverse();
    table.replaceChildren(...current.slice(0, cap).map(item => {
      const row = document.createElement("tr");
      for (const value of [item.name + " · " + item.source, item.number + "-" + item.order.padStart(3, "0"), item.deadline || "원문에서 확인"]) {
        row.insertCell().textContent = value;
      }
      const cell = row.insertCell();
      const url = noticeUrl(item.number, item.order);
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "원문 열기";
      const button = document.createElement("button");
      button.className = "secondary";
      button.type = "button";
      button.textContent = "진단에 사용";
      button.addEventListener("click", () => {
        if (byId("notice-number").value.trim() && byId("notice-number").value !== item.number + "-" + item.order.padStart(3,"0") &&
            !window.confirm("상담 요청서에 기록한 공고를 바꿀까요?")) return;
        byId("notice-number").value = item.number + "-" + item.order.padStart(3,"0");
        byId("notice-url").value = url;
        byId("notice-state").value = "미확인";
        byId("notice-state").dispatchEvent(new Event("input"));
        status.textContent = "공고 후보를 진단에 반영했습니다. 원문을 본 뒤 공고 확인 상태를 변경하세요.";
        byId("notice-state").focus();
      });
      cell.append(link, " ", button);
      return row;
    }));
    more.hidden = current.length <= cap;
    const label = term.length < 2 ? "품목명·카테고리 또는 공고번호를 입력하세요." :
      current.length ? "후보 " + current.length.toLocaleString("ko-KR") + "건 · " + Math.min(cap, current.length) + "건 표시"
        : "일치 후보가 없습니다. 다른 품목명 또는 공고번호로 검색해 보세요.";
    status.textContent = message ? message + " " + label : label;
  }

  function koreanDay(date) {
    return new Intl.DateTimeFormat("sv-SE", { timeZone:"Asia/Seoul", year:"numeric", month:"2-digit", day:"2-digit" })
      .format(date).replace(/-/g, "");
  }

  function schedule() {
    revision++;
    const token = revision;
    clearTimeout(timer);
    controller?.abort();
    live = [];
    cap = 12;
    render();
    if (!key || search.value.trim().length < 2) return;
    timer = setTimeout(async () => {
      controller = new AbortController();
      const end = new Date();
      const start = new Date(end.getTime() - 6 * 86400000);
      const params = new URLSearchParams({
        serviceKey: key, type:"json", pageNo:"1", numOfRows:"50", inqryDiv:"1",
        inqryBgnDt:koreanDay(start) + "0000", inqryEndDt:koreanDay(end) + "2359", bidNtceNm:search.value.trim()
      });
      render("최근 7일 공고 조회 중입니다.");
      try {
        const response = await fetch(endpoint + "?" + params, { signal:controller.signal, credentials:"omit", cache:"no-store", redirect:"error" });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const rows = parseResponse(await response.json());
        if (token !== revision) return;
        live = rows;
        render(rows.length ? "최근 7일 API 첫 페이지를 반영했습니다." : "최근 7일 API에서 일치 공고가 없습니다.");
      } catch {
        if (token === revision) render("실시간 연결 실패. 승인 상태 또는 브라우저 연결을 확인하거나 JSON을 불러오세요.");
      }
    }, 550);
  }

  search.addEventListener("input", schedule);
  more.addEventListener("click", () => { cap += 12; render(); });
  byId("notice-json").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      imported = parseResponse(JSON.parse(await file.text()));
      cap = 12;
      render("공고 JSON " + imported.length + "건을 읽었습니다. 제목이나 공고번호로 검색하세요.");
    } catch { render("공고 JSON을 읽지 못했습니다. 이전 자료를 유지합니다."); }
    finally { event.target.value = ""; }
  });
  byId("enable-live").addEventListener("click", () => {
    const input = byId("notice-key");
    const value = input.value.trim();
    if (!value) { status.textContent = "입찰공고 API 인증키를 먼저 입력하세요."; return; }
    try { key = decodeURIComponent(value); } catch { key = value; }
    input.value = "";
    byId("disable-live").hidden = false;
    schedule();
  });
  byId("disable-live").addEventListener("click", () => {
    key = "";
    byId("disable-live").hidden = true;
    schedule();
  });
  render();
})();

