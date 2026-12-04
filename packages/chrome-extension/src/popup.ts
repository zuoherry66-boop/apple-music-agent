import {
  DEFAULT_SYNC_PORT,
  type ExtensionMessage,
  type ExtensionResponse,
  type McpHealthInfo,
  type StoredAuthState,
} from "./types.js";

type Lang = "zh" | "en";

interface CopyPack {
  appTitle: string;
  switchLangLabel: string;
  lblRegion: string;
  lblAi: string;
  lblSynced: string;
  lblAutoSync: string;
  lblAutoSyncSub: string;
  lblAdvanced: string;
  lblPrivacy: string;
  btnOpenAm: string;
  btnCopyEnv: string;
  btnCopyJson: string;
  btnDownloadJson: string;
  btnClear: string;
  btnCheck: string;
  notCaptured: string;
  notSynced: string;
  detecting: string;
  regionUnknown: string;
  aiOnline: string;
  aiOffline: string;
  // Hero states
  heroWaitingTitle: string;
  heroWaitingDesc: string;
  heroWaitingAction: string;
  heroExpiredTitle: string;
  heroExpiredDesc: string;
  heroExpiredAction: string;
  heroOfflineTitle: string;
  heroOfflineDesc: string;
  heroOfflineAction: string;
  heroReadySyncedTitle: string;
  heroReadySyncedDesc: string;
  heroReadyUnsyncedTitle: string;
  heroReadyUnsyncedDesc: string;
  heroSyncAction: string;
  // Feedback toasts
  toastChecking: string;
  toastConnected: (region: string) => string;
  toastConnectedSynced: (region: string) => string;
  toastSyncing: string;
  toastSynced: string;
  toastOfflineError: string;
  toastCopiedEnv: string;
  toastCopiedJson: string;
  toastDownloaded: string;
  toastCleared: string;
  toastAutoSyncOn: string;
  toastAutoSyncOff: string;
}

const COPY: Record<Lang, CopyPack> = {
  zh: {
    appTitle: "Apple Music 助手",
    switchLangLabel: "EN",
    lblRegion: "账号地区",
    lblAi: "本地 AI 助手",
    lblSynced: "最近同步",
    lblAutoSync: "访问网页时自动保持同步",
    lblAutoSyncSub: "打开 Apple Music 网页版会自动更新授权",
    lblAdvanced: "高级选项与手动导出",
    lblPrivacy: "仅在你的电脑本地运行，绝不上传账号信息",
    btnOpenAm: "打开网页版",
    btnCopyEnv: "复制 .env",
    btnCopyJson: "复制 JSON",
    btnDownloadJson: "下载配置文件",
    btnClear: "清除本机缓存凭证",
    btnCheck: "检查连接",
    notCaptured: "未获取",
    notSynced: "尚未同步",
    detecting: "检测中…",
    regionUnknown: "连接后自动识别",
    aiOnline: "已连接",
    aiOffline: "未启动",
    heroWaitingTitle: "请先登录 Apple Music 网页版",
    heroWaitingDesc: "打开网页版登录并随便点进歌单，插件会自动完成授权。",
    heroWaitingAction: "打开 Apple Music 网页版",
    heroExpiredTitle: "登录状态已过期",
    heroExpiredDesc: "重新打开 Apple Music 网页版并刷新一下页面，即可恢复授权。",
    heroExpiredAction: "去网页版刷新登录",
    heroOfflineTitle: "已获取账号授权，等待 AI 客户端",
    heroOfflineDesc: "请先打开你的 AI 客户端（如 Antigravity、Claude 或 Cursor），启动后点下方同步即可。",
    heroOfflineAction: "重新检测并同步",
    heroReadySyncedTitle: "已连接，可以让 AI 帮你管歌了",
    heroReadySyncedDesc: "你的 Apple Music 授权已同步到本地，随时可以搜歌、建歌单或导入音乐。",
    heroReadyUnsyncedTitle: "已识别到你的 Apple Music 账号",
    heroReadyUnsyncedDesc: "点击下方按钮即可同步到本地 AI 助手，全程无需命令行。",
    heroSyncAction: "立即同步到 AI 助手",
    toastChecking: "正在检查 Apple Music 连接状态…",
    toastConnected: (r) => `连接正常（${r}）`,
    toastConnectedSynced: (r) => `连接正常（${r}），已同步到本地 AI 助手`,
    toastSyncing: "正在同步授权到本地 AI 助手…",
    toastSynced: "同步成功！现在可以直接在 AI 助手中使用了。",
    toastOfflineError: "未检测到正在运行的 AI 客户端，请先打开 Antigravity / Claude / Cursor。",
    toastCopiedEnv: "已复制环境变量配置到剪贴板。",
    toastCopiedJson: "已复制 JSON 配置到剪贴板。",
    toastDownloaded: "已下载 auth.json，可移至 ~/.config/apple-music-agent/auth.json。",
    toastCleared: "已清除本机缓存的登录凭证。",
    toastAutoSyncOn: "已开启自动同步：以后逛 Apple Music 网页版会自动续期。",
    toastAutoSyncOff: "已暂停自动同步，你仍可随时点击手动同步。",
  },
  en: {
    appTitle: "Apple Music Assistant",
    switchLangLabel: "中文",
    lblRegion: "Region",
    lblAi: "Local AI App",
    lblSynced: "Last Synced",
    lblAutoSync: "Keep synced automatically",
    lblAutoSyncSub: "Refreshes when you browse music.apple.com",
    lblAdvanced: "Advanced & manual export",
    lblPrivacy: "Runs 100% locally · Never uploads your account data",
    btnOpenAm: "Open Web Player",
    btnCopyEnv: "Copy .env",
    btnCopyJson: "Copy JSON",
    btnDownloadJson: "Download auth.json",
    btnClear: "Clear local cache",
    btnCheck: "Verify",
    notCaptured: "Not captured",
    notSynced: "Not yet",
    detecting: "Checking…",
    regionUnknown: "Auto-detected",
    aiOnline: "Connected",
    aiOffline: "Not running",
    heroWaitingTitle: "Sign in to Apple Music first",
    heroWaitingDesc: "Open music.apple.com, sign in, and browse your library to authorize automatically.",
    heroWaitingAction: "Open Apple Music Web",
    heroExpiredTitle: "Session expired",
    heroExpiredDesc: "Reopen music.apple.com and reload the page while signed in to reconnect.",
    heroExpiredAction: "Reconnect on Apple Music",
    heroOfflineTitle: "Signed in — waiting for AI app",
    heroOfflineDesc: "Open your AI client (Antigravity, Claude, or Cursor), then tap below to sync.",
    heroOfflineAction: "Retry Sync",
    heroReadySyncedTitle: "Ready for your AI assistant",
    heroReadySyncedDesc: "Your Apple Music account is synced locally. Ask your AI to manage playlists anytime.",
    heroReadyUnsyncedTitle: "Apple Music account detected",
    heroReadyUnsyncedDesc: "Tap below to sync with your local AI app — no terminal needed.",
    heroSyncAction: "Sync to AI Assistant",
    toastChecking: "Verifying Apple Music connection…",
    toastConnected: (r) => `Connected (${r})`,
    toastConnectedSynced: (r) => `Connected (${r}) and synced to your local AI app.`,
    toastSyncing: "Syncing to local AI app…",
    toastSynced: "Synced! You can use Apple Music in your AI assistant now.",
    toastOfflineError: "Local AI app is not running. Open Antigravity, Claude, or Cursor and try again.",
    toastCopiedEnv: "Copied .env snippet to clipboard.",
    toastCopiedJson: "Copied auth.json to clipboard.",
    toastDownloaded: "Downloaded auth.json.",
    toastCleared: "Cleared cached local credentials.",
    toastAutoSyncOn: "Auto-sync enabled.",
    toastAutoSyncOff: "Auto-sync paused. You can still sync manually anytime.",
  },
};

const LANG_STORAGE_KEY = "appleMusicUiLang";

const appTitleEl = document.getElementById("app-title") as HTMLSpanElement;
const btnLang = document.getElementById("btn-lang") as HTMLButtonElement;
const heroBox = document.getElementById("hero-box") as HTMLElement;
const heroTitle = document.getElementById("hero-title") as HTMLHeadingElement;
const heroDesc = document.getElementById("hero-desc") as HTMLParagraphElement;
const btnPrimary = document.getElementById("btn-primary") as HTMLButtonElement;
const btnSecondary = document.getElementById("btn-secondary") as HTMLButtonElement;

const lblRegion = document.getElementById("lbl-region") as HTMLSpanElement;
const valRegion = document.getElementById("val-region") as HTMLSpanElement;
const lblAi = document.getElementById("lbl-ai") as HTMLSpanElement;
const aiDot = document.getElementById("ai-dot") as HTMLSpanElement;
const aiText = document.getElementById("ai-text") as HTMLSpanElement;
const lblSynced = document.getElementById("lbl-synced") as HTMLSpanElement;
const valSynced = document.getElementById("val-synced") as HTMLSpanElement;
const lblAutoSync = document.getElementById("lbl-autosync") as HTMLSpanElement;
const lblAutoSyncSub = document.getElementById("lbl-autosync-sub") as HTMLSpanElement;
const chkAutoSync = document.getElementById("chk-auto-sync") as HTMLInputElement;

const toastEl = document.getElementById("toast") as HTMLDivElement;
const lblAdvanced = document.getElementById("lbl-advanced") as HTMLElement;
const lblPrivacy = document.getElementById("lbl-privacy") as HTMLSpanElement;
const bearerPreview = document.getElementById("bearer-preview") as HTMLElement;
const userPreview = document.getElementById("user-preview") as HTMLElement;

const btnOpenAm = document.getElementById("btn-open-am") as HTMLButtonElement;
const btnCopyEnv = document.getElementById("btn-copy-env") as HTMLButtonElement;
const btnCopyJson = document.getElementById("btn-copy-json") as HTMLButtonElement;
const btnDownloadJson = document.getElementById("btn-download-json") as HTMLButtonElement;
const btnClear = document.getElementById("btn-clear") as HTMLButtonElement;

let lang: Lang = navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
let currentState: StoredAuthState = {};
let currentHealth: McpHealthInfo = { online: false, port: DEFAULT_SYNC_PORT };
let primaryActionMode: "open" | "sync" = "open";

function t(): CopyPack {
  return COPY[lang];
}

function maskToken(token?: string): string {
  if (!token) return t().notCaptured;
  if (token.length <= 12) return "***";
  return `${token.slice(0, 6)}...${token.slice(-4)}`;
}

function showToast(text: string, tone: "ok" | "err" | "" = ""): void {
  if (!text) {
    toastEl.className = "toast";
    toastEl.textContent = "";
    return;
  }
  toastEl.textContent = text;
  toastEl.className = tone ? `toast visible ${tone}` : "toast visible";
}

function buildAuthJson(state: StoredAuthState): string {
  return `${JSON.stringify(
    {
      bearerToken: state.bearerToken ?? "",
      userToken: state.userToken ?? "",
      ...(state.storefront ? { storefront: state.storefront } : {}),
      ...(state.language ? { language: state.language } : {}),
      updatedAt: state.capturedAt ?? new Date().toISOString(),
    },
    null,
    2,
  )}\n`;
}

function buildEnvString(state: StoredAuthState): string {
  const lines = [
    `APPLE_MUSIC_BEARER_TOKEN=${state.bearerToken ?? ""}`,
    `APPLE_MUSIC_USER_TOKEN=${state.userToken ?? ""}`,
  ];
  if (state.storefront) lines.push(`APPLE_MUSIC_STOREFRONT=${state.storefront}`);
  if (state.language) lines.push(`APPLE_MUSIC_LANGUAGE=${state.language}`);
  return `${lines.join("\n")}\n`;
}

function formatRegion(state: StoredAuthState): string {
  if (!state.storefront) return t().regionUnknown;
  if (state.storefrontName) {
    return `${state.storefrontName} (${state.storefront.toUpperCase()})`;
  }
  return state.storefront.toUpperCase();
}

function applyStaticLabels(): void {
  const copy = t();
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  appTitleEl.textContent = copy.appTitle;
  btnLang.textContent = copy.switchLangLabel;
  lblRegion.textContent = copy.lblRegion;
  lblAi.textContent = copy.lblAi;
  lblSynced.textContent = copy.lblSynced;
  lblAutoSync.textContent = copy.lblAutoSync;
  lblAutoSyncSub.textContent = copy.lblAutoSyncSub;
  lblAdvanced.textContent = copy.lblAdvanced;
  lblPrivacy.textContent = copy.lblPrivacy;
  btnOpenAm.textContent = copy.btnOpenAm;
  btnCopyEnv.textContent = copy.btnCopyEnv;
  btnCopyJson.textContent = copy.btnCopyJson;
  btnDownloadJson.textContent = copy.btnDownloadJson;
  btnClear.textContent = copy.btnClear;
  btnSecondary.textContent = copy.btnCheck;
}

function render(): void {
  applyStaticLabels();
  const copy = t();
  const hasTokens = Boolean(currentState.bearerToken && currentState.userToken);
  const isExpired = currentState.verified === false;
  const isOnline = currentHealth.online;
  const isSynced = Boolean(currentState.lastSyncedAt || currentHealth.hasCredentials);

  if (!hasTokens) {
    heroBox.dataset.state = "waiting";
    heroTitle.textContent = copy.heroWaitingTitle;
    heroDesc.textContent = copy.heroWaitingDesc;
    btnPrimary.textContent = copy.heroWaitingAction;
    primaryActionMode = "open";
    btnSecondary.style.display = "none";
  } else if (isExpired) {
    heroBox.dataset.state = "expired";
    heroTitle.textContent = copy.heroExpiredTitle;
    heroDesc.textContent = copy.heroExpiredDesc;
    btnPrimary.textContent = copy.heroExpiredAction;
    primaryActionMode = "open";
    btnSecondary.style.display = "";
  } else if (!isOnline) {
    heroBox.dataset.state = "offline";
    heroTitle.textContent = copy.heroOfflineTitle;
    heroDesc.textContent = copy.heroOfflineDesc;
    btnPrimary.textContent = copy.heroOfflineAction;
    primaryActionMode = "sync";
    btnSecondary.style.display = "";
  } else if (isSynced) {
    heroBox.dataset.state = "ready";
    heroTitle.textContent = copy.heroReadySyncedTitle;
    heroDesc.textContent = copy.heroReadySyncedDesc;
    btnPrimary.textContent = copy.heroSyncAction;
    primaryActionMode = "sync";
    btnSecondary.style.display = "";
  } else {
    heroBox.dataset.state = "ready";
    heroTitle.textContent = copy.heroReadyUnsyncedTitle;
    heroDesc.textContent = copy.heroReadyUnsyncedDesc;
    btnPrimary.textContent = copy.heroSyncAction;
    primaryActionMode = "sync";
    btnSecondary.style.display = "";
  }

  valRegion.textContent = formatRegion(currentState);
  aiDot.className = isOnline ? "mini-dot online" : "mini-dot offline";
  aiText.textContent = isOnline ? copy.aiOnline : copy.aiOffline;
  valSynced.textContent = currentState.lastSyncedAt
    ? new Date(currentState.lastSyncedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })
    : copy.notSynced;

  chkAutoSync.checked = currentState.autoSync !== false;
  bearerPreview.textContent = maskToken(currentState.bearerToken);
  userPreview.textContent = maskToken(currentState.userToken);

  btnCopyEnv.disabled = !hasTokens;
  btnCopyJson.disabled = !hasTokens;
  btnDownloadJson.disabled = !hasTokens;
}

async function sendBgMessage(message: ExtensionMessage): Promise<ExtensionResponse> {
  return (await chrome.runtime.sendMessage(message)) as ExtensionResponse;
}

async function init(): Promise<void> {
  try {
    const saved = await chrome.storage.local.get(LANG_STORAGE_KEY);
    if (saved[LANG_STORAGE_KEY] === "zh" || saved[LANG_STORAGE_KEY] === "en") {
      lang = saved[LANG_STORAGE_KEY];
    }
  } catch {
    // Ignore storage read failure and keep browser default language.
  }

  try {
    const res = await sendBgMessage({ type: "GET_AUTH_STATE" });
    if (res.ok) {
      currentState = res.state;
      if (res.health) currentHealth = res.health;
    }
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "err");
  }

  render();
}

btnLang.addEventListener("click", async () => {
  lang = lang === "zh" ? "en" : "zh";
  await chrome.storage.local.set({ [LANG_STORAGE_KEY]: lang });
  render();
});

btnPrimary.addEventListener("click", async () => {
  if (primaryActionMode === "open") {
    await chrome.tabs.create({ url: "https://music.apple.com" });
    return;
  }

  btnPrimary.disabled = true;
  showToast(t().toastSyncing);
  try {
    const res = await sendBgMessage({
      type: "SYNC_NOW",
      port: currentState.syncPort ?? DEFAULT_SYNC_PORT,
    });
    if (res.state) currentState = res.state;
    if (res.health) currentHealth = res.health;
    render();
    if (res.ok) {
      showToast(t().toastSynced, "ok");
    } else {
      showToast(currentHealth.online ? res.error : t().toastOfflineError, "err");
    }
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "err");
  } finally {
    btnPrimary.disabled = false;
  }
});

btnSecondary.addEventListener("click", async () => {
  btnSecondary.disabled = true;
  showToast(t().toastChecking);
  try {
    const res = await sendBgMessage({ type: "VERIFY_AUTH" });
    if (res.state) currentState = res.state;
    if (res.health) currentHealth = res.health;
    render();
    if (res.ok) {
      const region = formatRegion(currentState);
      showToast(
        currentHealth.online ? t().toastConnectedSynced(region) : t().toastConnected(region),
        "ok",
      );
    } else {
      showToast(res.error, "err");
    }
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "err");
  } finally {
    btnSecondary.disabled = false;
  }
});

chkAutoSync.addEventListener("change", async () => {
  const res = await sendBgMessage({
    type: "SET_SYNC_PREFS",
    autoSync: chkAutoSync.checked,
    syncPort: currentState.syncPort ?? DEFAULT_SYNC_PORT,
  });
  if (res.ok) {
    currentState = res.state;
    if (res.health) currentHealth = res.health;
    render();
    showToast(chkAutoSync.checked ? t().toastAutoSyncOn : t().toastAutoSyncOff, "ok");
  }
});

btnOpenAm.addEventListener("click", async () => {
  await chrome.tabs.create({ url: "https://music.apple.com" });
});

btnCopyEnv.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(buildEnvString(currentState));
    showToast(t().toastCopiedEnv, "ok");
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "err");
  }
});

btnCopyJson.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(buildAuthJson(currentState));
    showToast(t().toastCopiedJson, "ok");
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), "err");
  }
});

btnDownloadJson.addEventListener("click", () => {
  const blob = new Blob([buildAuthJson(currentState)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "auth.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(t().toastDownloaded, "ok");
});

btnClear.addEventListener("click", async () => {
  const res = await sendBgMessage({ type: "CLEAR_AUTH" });
  if (res.ok) {
    currentState = res.state;
    render();
    showToast(t().toastCleared, "ok");
  }
});

void init();
