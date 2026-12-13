/**
 * ============================================================================
 * [스마트 학습 및 데이터 트래커 대시보드 - 메인 자바스크립트 로직]
 * ============================================================================
 */

// [상수 및 전역 변수 선언 영역]
const STORAGE_KEY = "studyTimeRecords";      // 학습 시간 기록 저장용 로컬 스토리지 키
const GOAL_STORAGE_KEY = "studyGoals";       // 일일 학습 목표 저장용 로컬 스토리지 키
let weeklyLineChart = null;                  // 주간 학습 진도 꺾은선 차트 인스턴스
let goalDoughnutChart = null;                // 학습 목표 달성률 도넛 차트 인스턴스
let selectedWeekDate = new Date();           // 주간 차트 조회 기준 날짜


/**
 * [함수] 상단 상태 배너의 타입과 메시지를 화면에 반영합니다.
 * @param {string} type - 상태 유형 (loading, error, empty, input-error, done 등)
 * @param {string} message - 배너에 표시할 안내 문구
 */
function setStatus(type, message) {
  const $banner = $("#statusBanner");
  $banner.attr("data-status", type);
  $banner.text(`현재 상태: ${message}`);
}


/**
 * [함수] 분(minute) 단위를 "X시간 Y분" 문자열로 변환합니다.
 */
function formatHoursMinutes(totalMin) {
  const safeMin = Math.max(0, Number(totalMin) || 0);
  const hours = Math.floor(safeMin / 60);
  const minutes = safeMin % 60;
  return `${hours}시간 ${minutes}분`;
}


/**
 * [함수] Date 객체를 "YYYY-MM-DD" 문자열로 변환합니다.
 */
function toDateInputString(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}


/**
 * [함수] "YYYY-MM-DD" 문자열을 로컬 시간 기준 Date 객체로 변환합니다.
 */
function parseLocalDate(dateStr) {
  const [y, m, d] = String(dateStr).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}


// ============================================================================
// [영역 1] 학습 목표 관리 및 도넛 차트 시각화 기능
// ============================================================================

/**
 * [함수] 로컬 스토리지에서 오늘 날짜 기준 학습 목표 상태를 불러옵니다.
 * 날짜가 바뀌었거나(자정 경과) 데이터가 손상된 경우 빈 목록으로 초기화합니다.
 */
function loadGoalState() {
  const todayStr = toDateInputString(new Date());

  try {
    const raw = localStorage.getItem(GOAL_STORAGE_KEY);

    // [조건] 저장된 목표 데이터가 아예 없으면 오늘 날짜의 빈 상태 반환
    if (!raw) {
      return { dateKey: todayStr, items: [] };
    }

    const parsed = JSON.parse(raw);

    // [조건] 저장된 날짜와 오늘 날짜가 다르면(자정 경과 등) 기존 목표를 전부 초기화
    if (parsed.dateKey !== todayStr) {
      const resetState = { dateKey: todayStr, items: [] };
      localStorage.setItem(GOAL_STORAGE_KEY, JSON.stringify(resetState));
      return resetState;
    }

    // [조건] items가 배열이면 그대로 사용하고, 아니면 빈 배열로 안전 처리
    return {
      dateKey: todayStr,
      items: Array.isArray(parsed.items) ? parsed.items : []
    };
  } catch (err) {
    // [조건] JSON 파싱 오류 발생 시 안전하게 빈 상태로 복구
    console.error("[학습 목표 불러오기 오류]", err);
    return { dateKey: todayStr, items: [] };
  }
}


/**
 * [함수] 현재 학습 목표 상태({ dateKey, items })를 로컬 스토리지에 저장합니다.
 */
function saveGoalState(goalState) {
  localStorage.setItem(GOAL_STORAGE_KEY, JSON.stringify(goalState));
}


/**
 * [함수] 목표 목록을 화면에 그리고, 달성률 통계 및 도넛 차트를 갱신합니다.
 */
function renderGoals() {
  const goalState = loadGoalState();
  const goals = goalState.items;
  const $goalList = $("#goalList");
  $goalList.empty();

  // [조건] 등록된 목표가 없으면 안내 문구 출력, 있으면 체크박스·텍스트·삭제 버튼 생성
  if (goals.length === 0) {
    $goalList.append(`<li class="empty-item">등록된 학습 목표가 없습니다.</li>`);
  } else {
    goals.forEach((goal, idx) => {
      // [조건] 달성 여부에 따라 흐릿한 스타일 클래스(.is-completed)와 체크 기호("✓") 결정
      const completedClass = goal.completed ? " is-completed" : "";
      const checkMark = goal.completed ? "✓" : "";

      $goalList.append(`
        <li class="goal-item${completedClass}">
          <div class="goal-left">
            <button type="button" class="btn-toggle-goal" data-idx="${idx}" aria-pressed="${Boolean(goal.completed)}">${checkMark}</button>
            <span class="goal-text">${goal.text}</span>
          </div>
          <button type="button" class="btn-secondary btn-del-goal" data-idx="${idx}">삭제</button>
        </li>
      `);
    });
  }

  const totalGoals = goals.length;
  const completedGoals = goals.filter((g) => Boolean(g.completed)).length;
  const remainingGoals = Math.max(0, totalGoals - completedGoals);
  // [조건] 전체 목표가 0개일 때 0으로 나누는 오류를 피하기 위해 달성률을 0%로 처리
  const rate = totalGoals === 0 ? 0 : Math.round((completedGoals / totalGoals) * 100);

  $("#goalSummaryText").text(
    `등록된 목표: ${totalGoals}개 / 달성: ${completedGoals}개 (${rate}%)`
  );
  renderGoalDoughnutChart(completedGoals, remainingGoals, totalGoals);
}


/**
 * [함수] Chart.js 도넛 차트를 생성하거나 최신 달성률 데이터로 업데이트합니다.
 */
function renderGoalDoughnutChart(completed, remaining, total) {
  const canvas = document.getElementById("goalDoughnutChart");

  // [조건] 캔버스 요소나 Chart.js 라이브러리가 없으면 차트 처리를 중단
  if (!canvas || typeof Chart === "undefined") return;

  // [조건] 목표가 0개일 때는 회색 빈 링([1])으로, 목표가 있을 때는 [달성, 미달성] 비율로 표시
  const dataValues = total === 0 ? [1] : [completed, remaining];
  const backgroundColors = total === 0 ? ["#e5e7eb"] : ["#10b981", "#fb5e5ed4"];
  const chartLabels = total === 0 ? ["목표 없음"] : ["달성 완료", "미달성"];

  // [조건] 차트 인스턴스가 아직 없으면 새로 생성하고, 이미 있으면 데이터만 갱신
  if (!goalDoughnutChart) {
    goalDoughnutChart = new Chart(canvas, {
      type: "doughnut",
      data: {
        labels: chartLabels,
        datasets: [{ data: dataValues, backgroundColor: backgroundColors, borderWidth: 1 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom" } }
      }
    });
  } else {
    goalDoughnutChart.data.labels = chartLabels;
    goalDoughnutChart.data.datasets[0].data = dataValues;
    goalDoughnutChart.data.datasets[0].backgroundColor = backgroundColors;
    goalDoughnutChart.update();
  }
}


// [이벤트] 목표 설정 버튼 클릭 시 새 일일 학습 목표를 저장하고 화면을 갱신
$("#btnAddGoal").on("click", function () {
  const text = ($("#goalInput").val() || "").trim();

  // [조건] 입력값이 비어 있거나 공백만 있는 경우 입력 오류 상태 배너 표시 후 종료
  if (!text) {
    setStatus("input-error", "학습 목표를 입력해 주세요.");
    $("#goalInput").focus();
    return;
  }

  const goalState = loadGoalState();
  goalState.dateKey = toDateInputString(new Date());
  goalState.items.push({
    id: Date.now(),
    text,
    completed: false
  });

  saveGoalState(goalState);
  $("#goalInput").val("");
  renderGoals();
  setStatus("done", "새로운 학습 목표가 설정되었습니다.");
});


// [이벤트] 목표 항목의 체크박스 버튼 클릭 시 달성 상태(completed)를 토글
$("#goalList").on("click", ".btn-toggle-goal", function () {
  const idx = Number($(this).data("idx"));
  const goalState = loadGoalState();

  // [조건] 해당 인덱스의 목표 항목이 없으면 안전하게 종료
  if (!goalState.items[idx]) return;

  goalState.items[idx].completed = !goalState.items[idx].completed;
  saveGoalState(goalState);
  renderGoals();

  const total = goalState.items.length;
  const doneCount = goalState.items.filter((g) => g.completed).length;

  // [조건] 목표가 1개 이상 있고 모두 달성했으면 전체 달성 안내, 아니면 개별 토글 안내 출력
  if (total > 0 && doneCount === total) {
    setStatus("done", "오늘의 학습 목표를 모두 달성했습니다!");
  } else {
    setStatus(
      "done",
      goalState.items[idx].completed ? "목표를 달성 처리했습니다." : "목표 달성 상태를 해제했습니다."
    );
  }
});


// [이벤트] 목표 삭제 버튼 클릭 시 해당 목표를 제거하고 화면·차트를 갱신
$("#goalList").on("click", ".btn-del-goal", function () {
  const idx = Number($(this).data("idx"));
  const goalState = loadGoalState();
  goalState.items.splice(idx, 1);
  saveGoalState(goalState);
  renderGoals();
  setStatus("done", "학습 목표가 삭제되었습니다.");
});

/**
 * [함수] 자정(날짜 변경)을 감시해 다음 날이 되면 학습 목표를 초기화합니다.
 */
function initMidnightGoalReset() {
  let lastCheckedDate = toDateInputString(new Date());

  const checkDateChange = () => {
    const currentDate = toDateInputString(new Date());

    // [조건] 기준 날짜와 현재 날짜가 달라졌을 때만 초기화 및 상태 배너 안내 실행
    if (currentDate !== lastCheckedDate) {
      lastCheckedDate = currentDate;
      renderGoals(); // loadGoalState()가 날짜 차이를 감지해 items를 비움
      setStatus("empty", "날짜가 바뀌어 일일 학습 목표가 초기화되었습니다.");
    }
  };

  // 페이지가 열린 상태에서 자정을 넘길 경우를 대비해 1분마다 날짜 변경 확인
  setInterval(checkDateChange, 60 * 1000);

  // 다음 날 00:00:01 시점에 맞춰 타이머 예약
  const now = new Date();
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0, 0, 1, 0
  );
  setTimeout(() => {
    checkDateChange();
    initMidnightGoalReset();
  }, Math.max(1000, nextMidnight - now));
}

// ============================================================================
// [영역 2] 학습 시간 계산 및 로컬 스토리지 저장 기능
// ============================================================================

/**
 * [함수] 로컬 스토리지에서 저장된 학습 시간 기록 배열을 불러옵니다.
 * - 허용된 과목 목록에 없는 이전 데이터(국어, 수학 등)는 자동으로 정제(삭제)합니다.
 */
function loadStudyRecords() {
  const allowedSubjects = ["자료구조", "C++", "네트워크이론", "데이터베이스", "자바스크립트", "기타"];

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];

    if (!Array.isArray(parsed)) return [];

    // [조건] 허용된 과목명에 포함된 데이터만 남기고 필터링
    const validRecords = parsed.filter((item) => {
      const subj = (item.subject || "기타").trim();
      return allowedSubjects.includes(subj);
    });

    // 만약 정제된 데이터가 기존과 다르다면 로컬 스토리지를 갱신
    if (validRecords.length !== parsed.length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(validRecords));
    }

    return validRecords;
  } catch (err) {
    console.error("[학습 기록 불러오기 오류]", err);
    return [];
  }
}


/**
 * [함수] 새 학습 시간 기록을 기존 배열에 추가하고 로컬 스토리지에 저장합니다.
 */
function saveStudyRecord(record) {
  const records = loadStudyRecords();
  records.push(record);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}


// [이벤트] 계산 실행 버튼 클릭 시 입력값·5분 단위·시간 중복 검사 후 학습 시간 계산·저장
$("#btnCalcTime").on("click", function () {
  const subjectVal = ($("#subjectSelect").val() || "기타").trim();
  const startVal = $("#startTime").val();
  const endVal = $("#endTime").val();
  const targetDateStr = $("#weekLookupDate").val() || toDateInputString(new Date());

  try {
    // [조건] 시작/종료 시간 미입력 시 예외 발생
    if (!startVal || !endVal) {
      throw new Error("시작 시간과 종료 시간을 모두 입력해 주세요.");
    }

    // [변환] "HH:MM" 문자열을 시(H), 분(M) 숫자로 분리
    const [sH, sM] = startVal.split(":").map(Number);
    const [eH, eM] = endVal.split(":").map(Number);

    // [조건] 시간 숫자가 유효하지 않으면 예외 발생
    if ([sH, sM, eH, eM].some(Number.isNaN)) {
      throw new Error("유효하지 않은 시간 값입니다.");
    }

    // [조건] 시작/종료 분이 5분 단위가 아니면 예외 발생
    if (sM % 5 !== 0 || eM % 5 !== 0) {
      throw new Error("시작 시간과 종료 시간은 5분 단위로 입력해 주세요.");
    }

    const newStartMin = sH * 60 + sM;
    const newEndMin = eH * 60 + eM;
    const diffMin = newEndMin - newStartMin;

    // [조건] 종료 시간이 시작 시간보다 이르거나 같으면(0분 학습) 예외 발생
    if (diffMin <= 0) {
      throw new Error("종료 시간은 시작 시간보다 늦어야 합니다.");
    }

    // [중복 시간 검증] 같은 날짜에 이미 등록된 기록들과 시간이 겹치는지 확인
    const existingRecords = loadStudyRecords();
    const isOverlapping = existingRecords.some((item) => {
      if (!item || item.date !== targetDateStr) return false;
      if (!item.startTime || !item.endTime) return false;

      const [exSH, exSM] = String(item.startTime).split(":").map(Number);
      const [exEH, exEM] = String(item.endTime).split(":").map(Number);
      if ([exSH, exSM, exEH, exEM].some(Number.isNaN)) return false;

      const exStartMin = exSH * 60 + exSM;
      const exEndMin = exEH * 60 + exEM;

      // 시간대가 겹치는 조건: (기존 시작 < 새 종료) AND (새 시작 < 기존 종료)
      return newStartMin < exEndMin && exStartMin < newEndMin;
    });

    // [조건] 중복 시간 발견 시 예외 발생
    if (isOverlapping) {
      throw new Error("이미 등록된 학습 시간과 시간이 겹칩니다.");
    }

    // [저장] 검증을 통과한 학습 기록을 로컬 스토리지에 저장
    saveStudyRecord({
      id: Date.now(),
      date: targetDateStr,
      subject: subjectVal,
      startTime: startVal,
      endTime: endVal,
      minutes: diffMin
    });

    // [화면 갱신] 계산 결과 출력, 완료 배너 표시, 목록 및 주간 차트 갱신
    $("#totalTimeResult").text(`총 학습 시간: ${formatHoursMinutes(diffMin)}`);
    setStatus("done", `[${subjectVal}] 학습 시간(${formatHoursMinutes(diffMin)}) 계산 및 저장 완료`);

    renderStudyRecords();
    renderWeeklyLineChart();
  } catch (err) {
    // [오류 처리] 검증/중복 오류 발생 시 콘솔 기록, 결과 초기화 및 입력 오류 배너 표시
    console.error("[학습 시간 계산 오류]", err);
    $("#totalTimeResult").text("총 학습 시간: 계산 오류");
    setStatus("input-error", err.message);
  }
});


// ============================================================================
// [영역 3] 학습 데이터 검색 및 과목별 필터링 기능 (삭제 기능 추가)
// ============================================================================

function renderStudyRecords() {
  const keyword = ($("#searchInput").val() || "").trim().toLowerCase();
  const selectedSubject = ($("#subjectFilter").val() || "all").trim();
  const records = loadStudyRecords();

  const filtered = records.filter((item) => {
    if (!item) return false;
    const itemSubject = (item.subject || "기타").trim();
    const matchSubject = selectedSubject === "all" || itemSubject === selectedSubject;
    const searchableText = `${item.date || ""} ${itemSubject} ${item.startTime || ""} ${item.endTime || ""}`.toLowerCase();
    const matchKeyword = !keyword || searchableText.includes(keyword);

    return matchSubject && matchKeyword;
  });

  const $list = $("#studyDataList");
  $list.empty();

  // [상태 배너 연동] 결과가 없을 때 '결과 없음' 상태 표시
  if (filtered.length === 0) {
    $list.append(`<li class="empty-item">조건에 맞는 학습 데이터가 없습니다.</li>`);
    setStatus("empty", "결과 없음: 조건에 맞는 학습 데이터가 없습니다.");
    return;
  }

  // [수정] 각 항목마다 삭제 버튼을 포함한 HTML 구조로 렌더링
  filtered.forEach((item) => {
    const timeText = formatHoursMinutes(item.minutes);
    $list.append(`
      <li class="study-item" data-id="${item.id}" style="display: flex; justify-content: space-between; align-items: center;">
        <span>${item.date} | [${item.subject || "기타"}] ${item.startTime}~${item.endTime} (${timeText})</span>
        <button type="button" class="btn-secondary btn-del-study" data-id="${item.id}">삭제</button>
      </li>
    `);
  });

  // [상태 배너 연동] 검색/필터링 정상 완료 시 '완료' 상태 표시
  setStatus("done", "학습 데이터 검색 및 필터링이 완료되었습니다.");
}

// [이벤트] 검색 결과 목록 내 개별 학습 기록 삭제 버튼 클릭 시 처리
$("#studyDataList").on("click", ".btn-del-study", function () {
  const id = Number($(this).data("id"));
  const records = loadStudyRecords();
  const updatedRecords = records.filter((item) => item.id !== id);

  // 로컬 스토리지 갱신
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedRecords));

  // 화면 목록 및 주간 진도 차트 갱신
  renderStudyRecords();
  renderWeeklyLineChart();
  setStatus("done", "학습 기록이 성공적으로 삭제되었습니다.");
});

// [이벤트] 검색어 입력 또는 과목 필터 변경 시 목록을 다시 렌더링
$("#searchInput, #subjectFilter").on("input change", renderStudyRecords);
// ============================================================================
// [영역 4] 주간 학습 진도 꺾은선 차트 시각화 및 날짜 조회 기능
// ============================================================================

function getWeekRange(baseDate) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const day = d.getDay();
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day, 0, 0, 0, 0);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);
  return { start, end };
}

function renderWeeklyLineChart() {
  const canvas = document.getElementById("weeklyChart");
  if (!canvas || typeof Chart === "undefined") return;

  const { start, end } = getWeekRange(selectedWeekDate);
  const dailyMinutes = [0, 0, 0, 0, 0, 0, 0];
  const dailySubjects = [[], [], [], [], [], [], []];

  const records = loadStudyRecords();
  records.forEach((item) => {
    if (!item?.date) return;
    const targetDate = parseLocalDate(item.date);
    const checkDate = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), 12, 0, 0);

    if (checkDate >= start && checkDate <= end) {
      const idx = checkDate.getDay();
      const mins = Number(item.minutes) || 0;
      const subj = (item.subject || "기타").trim();

      dailyMinutes[idx] += mins;
      if (!dailySubjects[idx].includes(subj)) {
        dailySubjects[idx].push(subj);
      }
    }
  });

  const dailyHours = dailyMinutes.map((min) => Number((min / 60).toFixed(2)));
  const totalWeekMinutes = dailyMinutes.reduce((acc, cur) => acc + cur, 0);

  $("#weekRangeText").text(`주간 범위: ${toDateInputString(start)} (일) ~ ${toDateInputString(end)} (토)`);
  $("#weeklyTotalText").text(`주간 합계: ${formatHoursMinutes(totalWeekMinutes)}`);

  // [상태 배너 연동] 주간 데이터 집계 완료 시 상태 배너 업데이트
  if (totalWeekMinutes === 0) {
    setStatus("empty", "선택한 주간에 등록된 학습 데이터가 없습니다.");
  } else {
    setStatus("done", "주간 학습 진도가 성공적으로 집계되었습니다.");
  }

  const labels = ["일", "월", "화", "수", "목", "금", "토"];
  const getTooltipText = (ctx) => {
    const idx = ctx.dataIndex;
    const timeStr = formatHoursMinutes(dailyMinutes[idx] || 0);
    const subjectStr = dailySubjects[idx].length > 0 ? dailySubjects[idx].join(", ") : "기록 없음";
    return `학습 시간: ${timeStr} | 과목: ${subjectStr}`;
  };

  if (!weeklyLineChart) {
    weeklyLineChart = new Chart(canvas, {
      type: "line",
      data: {
        labels,
        datasets: [{
          label: "주간 학습 시간 (시간)",
          data: dailyHours,
          borderColor: "#39e8a5",
          backgroundColor: "rgba(59, 130, 246, 0.15)",
          pointBackgroundColor: "#39e8a5",
          pointRadius: 4,
          tension: 0.25,
          fill: true
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, title: { display: true, text: "학습 시간 (시간)" } } },
        plugins: { legend: { display: true }, tooltip: { callbacks: { label: getTooltipText } } }
      }
    });
  } else {
    weeklyLineChart.data.labels = labels;
    weeklyLineChart.data.datasets[0].data = dailyHours;
    weeklyLineChart.options.plugins.tooltip.callbacks.label = getTooltipText;
    weeklyLineChart.update();
  }
}

// [이벤트] 날짜 조회 입력값이 바뀔 때 해당 날짜가 속한 주간 차트를 다시 그림
$("#weekLookupDate").on("change", function () {
  const val = $(this).val();

  // [조건] 날짜 값이 비어 있으면 차트 갱신을 건너뜀
  if (!val) return;

  selectedWeekDate = parseLocalDate(val);
  renderWeeklyLineChart();
});

// ============================================================================
// [애플리케이션 초기화 영역] DOM 준비 완료 시 초기 화면 구성 및 감시 시작
// ============================================================================

function setStatus(type, message) {
  const $banner = $("#statusBanner");

  // 이전 상태 색상이 남지 않도록 상태 클래스를 먼저 모두 제거
  $banner.removeClass("is-loading is-error is-empty is-input-error is-done");

  // 전달받은 상태(type)에 맞춰 배너 색상 클래스 적용
  if (type === "loading") {
    $banner.addClass("is-loading"); // 로딩 중: 파란색 계열
  } else if (type === "error") {
    $banner.addClass("is-error"); // 요청 실패: 빨간색 계열
  } else if (type === "empty") {
    $banner.addClass("is-empty"); // 결과 없음: 노란색 계열
  } else if (type === "input-error") {
    $banner.addClass("is-input-error"); // 입력 오류: 주황색 계열
  } else {
    $banner.addClass("is-done"); // 완료 및 기본 상태: 초록색 계열
  }

  $banner.text("현재 상태: " + message);
}

$(function () {
  // 1. 새로고침/최초 진입 시 '로딩 중' 상태 먼저 표시
  setStatus("loading", "대시보드 데이터를 불러오는 중입니다...");

  const todayStr = toDateInputString(new Date());
  $("#weekLookupDate").val(todayStr);
  selectedWeekDate = parseLocalDate(todayStr);

  // 2. 핵심 기능 렌더링 실행 (기록이 없으면 renderStudyRecords()가 'empty' 상태를 호출할 수 있음)
  renderGoals();
  renderStudyRecords();
  renderWeeklyLineChart();
  initMidnightGoalReset();

  // 3. 렌더링 직후 바로 '완료'로 덮어쓰지 않고, 로딩 상태가 잠깐 보인 뒤 완료로 전환
  setTimeout(function () {
    setStatus("done", "대시보드 초기화 및 데이터 로드가 완료되었습니다.");
  }, 400);
});