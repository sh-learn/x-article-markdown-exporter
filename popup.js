(function () {
  const form = document.getElementById("exportForm");
  const usernameInput = document.getElementById("username");
  const limitInput = document.getElementById("limit");
  const startButton = document.getElementById("startButton");
  const statusText = document.getElementById("statusText");
  const countText = document.getElementById("countText");
  const progressBar = document.getElementById("progressBar");
  const result = document.getElementById("result");
  const resultText = document.getElementById("resultText");

  init();

  async function init() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const username = inferUsername(tab && tab.url);
    if (username) {
      usernameInput.value = username;
    }
    form.addEventListener("submit", handleSubmit);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    result.hidden = true;
    document.body.classList.remove("is-error");

    const username = normalizeUsername(usernameInput.value);
    const limit = clampNumber(Number(limitInput.value), 1, 500);

    usernameInput.value = username;
    limitInput.value = String(limit);

    if (!username) {
      setError("请输入 X 用户名。");
      return;
    }

    startButton.disabled = true;
    setProgress(0, limit, "正在进入采集界面...");

    try {
      const params = new URLSearchParams({ username, limit: String(limit) });
      location.href = chrome.runtime.getURL(`collector.html?${params.toString()}`);
    } catch (error) {
      setError(error.message || String(error));
      startButton.disabled = false;
    }
  }

  function setProgress(collected, limit, status) {
    const safeLimit = Math.max(limit || 1, 1);
    const percent = Math.min(100, Math.round((collected / safeLimit) * 100));
    statusText.textContent = status || "处理中...";
    countText.textContent = `${collected}/${safeLimit}`;
    progressBar.style.width = `${percent}%`;
  }

  function setError(message) {
    document.body.classList.add("is-error");
    statusText.textContent = message;
  }

  function normalizeUsername(value) {
    return String(value || "")
      .trim()
      .replace(/^@/, "")
      .replace(/^https?:\/\/(x|twitter)\.com\//i, "")
      .split(/[/?#]/)[0]
      .replace(/[^A-Za-z0-9_]/g, "");
  }

  function inferUsername(url) {
    const parsed = safeUrl(url);
    if (!parsed || !["x.com", "twitter.com"].includes(parsed.hostname)) return "";
    const first = parsed.pathname.split("/").filter(Boolean)[0] || "";
    const reserved = new Set(["home", "explore", "notifications", "messages", "i", "settings", "search"]);
    return reserved.has(first) ? "" : normalizeUsername(first);
  }

  function safeUrl(value) {
    try {
      return new URL(value);
    } catch (_) {
      return null;
    }
  }

  function clampNumber(value, min, max) {
    if (!Number.isFinite(value)) return min;
    return Math.max(min, Math.min(max, Math.round(value)));
  }
})();
