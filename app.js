
const $ = selector => document.querySelector(selector);

// آدرس سرور اصلی XAI روی Render
const API_BASE = "https://xai-server-xmdx.onrender.com";

const AUTH_EMAIL_KEY = "xai_auth_email";
let currentEmail = "";
let history = [];
let busy = false;
let activeChatId = "";
let savedChats = [];

function chatsKey() {
  return "xai_chats_v2_" + currentEmail;
}

function activeKey() {
  return "xai_active_chat_v2_" + currentEmail;
}

function makeChat() {
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    title: "گفت‌وگوی جدید",
    messages: [],
    updatedAt: Date.now()
  };
}

function readChats() {
  try {
    const data = JSON.parse(localStorage.getItem(chatsKey()) || "[]");
    if (!Array.isArray(data)) return [];

    return data.filter(chat =>
      chat &&
      typeof chat.id === "string" &&
      Array.isArray(chat.messages)
    );
  } catch {
    return [];
  }
}

function persistChats() {
  try {
    savedChats.sort((a, b) => b.updatedAt - a.updatedAt);
    savedChats = savedChats.slice(0, 100);

    localStorage.setItem(chatsKey(), JSON.stringify(savedChats));
    localStorage.setItem(activeKey(), activeChatId);
  } catch (error) {
    console.error("Chat storage error:", error);
  }

  renderChatList();
}

function getActiveChat() {
  return savedChats.find(chat => chat.id === activeChatId);
}

function saveHistory() {
  if (!currentEmail || !activeChatId) return;

  const chat = getActiveChat();
  if (!chat) return;

  chat.messages = history.slice(-30);
  chat.updatedAt = Date.now();

  const firstUserMessage = history.find(m => m.role === "user");

  if (firstUserMessage && chat.title === "گفت‌وگوی جدید") {
    chat.title = firstUserMessage.content.slice(0, 32);
  }

  persistChats();
}

function loadHistory() {
  const chat = getActiveChat();
  history = chat ? chat.messages.slice(-30) : [];
}

function initializeChatHistory() {
  savedChats = readChats();

  if (!savedChats.length) {
    const oldKey = "xai_1_chat_" + currentEmail;

    try {
      const oldMessages = JSON.parse(localStorage.getItem(oldKey) || "[]");

      if (Array.isArray(oldMessages) && oldMessages.length) {
        const first = makeChat();
        first.messages = oldMessages.slice(-30);

        const firstUser = first.messages.find(m => m.role === "user");

        first.title = firstUser
          ? firstUser.content.slice(0, 32)
          : "گفت‌وگوی قبلی";

        savedChats.push(first);
      }
    } catch (error) {
      console.warn("Old history:", error);
    }
  }

  activeChatId = localStorage.getItem(activeKey()) || "";

  if (!savedChats.some(chat => chat.id === activeChatId)) {
    if (!savedChats.length) savedChats.push(makeChat());
    activeChatId = savedChats[0].id;
  }

  loadHistory();
  persistChats();
  renderHistory();
}

function renderChatList() {
  const button = $("#newChat");
  if (!button) return;

  let panel = $("#chatHistory");

  if (!panel) {
    panel = document.createElement("div");
    panel.id = "chatHistory";
    panel.className = "xai-chat-history";
    button.insertAdjacentElement("afterend", panel);
  }

  panel.innerHTML = "";

  const heading = document.createElement("div");
  heading.className = "side-label";
  heading.textContent = "گفت‌وگوهای قبلی";
  panel.appendChild(heading);

  savedChats
    .slice()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .forEach(chat => {
      const row = document.createElement("div");
      row.className = "xai-history-row";

      const open = document.createElement("button");
      open.type = "button";
      open.className = "xai-history-open";
      open.textContent = chat.title || "گفت‌وگوی جدید";

      if (chat.id === activeChatId) {
        open.classList.add("selected");
      }

      open.addEventListener("click", () => {
        if (busy) return;

        saveHistory();
        activeChatId = chat.id;
        localStorage.setItem(activeKey(), activeChatId);
        loadHistory();
        renderHistory();
        renderChatList();
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "xai-history-delete";
      remove.textContent = "×";
      remove.title = "حذف گفت‌وگو";

      remove.addEventListener("click", event => {
        event.stopPropagation();

        savedChats = savedChats.filter(item => item.id !== chat.id);

        if (activeChatId === chat.id) {
          const next = savedChats[0] || makeChat();

          if (!savedChats.length) savedChats.push(next);

          activeChatId = next.id;
          history = [];
          localStorage.setItem(activeKey(), activeChatId);
          renderHistory();
        }

        persistChats();
      });

      row.append(open, remove);
      panel.appendChild(row);
    });
}

function createNewChat() {
  if (busy) return;

  saveHistory();

  const chat = makeChat();
  savedChats.unshift(chat);
  activeChatId = chat.id;
  history = [];

  persistChats();
  renderHistory();
  $("#chatInput").focus();
}

function setAuthMessage(message, isError = false) {
  const element = $("#authMessage");
  element.textContent = message || "";
  element.classList.toggle("error", isError);
}

function showAuth() {
  $("#authView").classList.remove("hidden");
  $("#appView").classList.add("hidden");
}

function showApp(email) {
  currentEmail = email;
  localStorage.setItem(AUTH_EMAIL_KEY, email);

  $("#accountEmail").textContent = email;
  $("#authView").classList.add("hidden");
  $("#appView").classList.remove("hidden");

  initializeChatHistory();
  checkStatus();
}

function profileMessage(message, isError = false) {
  const element = $("#profileMessage");
  element.textContent = message || "";
  element.classList.toggle("error", isError);
}

// همه درخواست‌های API از این تابع به Render ارسال می‌شوند.
async function api(url, body, method = "POST") {
  const options = {
    method,
    headers: {
      "Content-Type": "application/json"
    },
    credentials: "include"
  };

  if (method !== "GET") {
    options.body = JSON.stringify(body || {});
  }

  const response = await fetch(API_BASE + url, options);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "درخواست ناموفق بود.");
  }

  return data;
}

async function openProfile() {
  $("#profileDialog").classList.remove("hidden");
  profileMessage("در حال دریافت اطلاعات...");
  $("#saveProfile").disabled = true;

  try {
    const data = await api("/api/profile", null, "GET");

    $("#profileName").value = data.profile.name || "";
    $("#profileEmail").value = data.profile.email;

    $("#profileJoined").textContent = data.profile.createdAt
      ? new Date(data.profile.createdAt).toLocaleDateString("fa-IR")
      : "نامشخص";

    profileMessage("");
    $("#profileName").focus();
  } catch (error) {
    profileMessage(error.message, true);
  } finally {
    $("#saveProfile").disabled = false;
  }
}

$("#profileButton").addEventListener("click", openProfile);

$("#closeProfile").addEventListener("click", () => {
  $("#profileDialog").classList.add("hidden");
  profileMessage("");
});

$("#profileDialog").addEventListener("click", event => {
  if (event.target === $("#profileDialog")) {
    $("#profileDialog").classList.add("hidden");
    profileMessage("");
  }
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    $("#profileDialog").classList.add("hidden");
  }
});

$("#profileForm").addEventListener("submit", async event => {
  event.preventDefault();

  const button = $("#saveProfile");
  button.disabled = true;
  profileMessage("در حال ذخیره...");

  try {
    const result = await api(
      "/api/profile",
      { name: $("#profileName").value },
      "PATCH"
    );

    profileMessage("پروفایل با موفقیت ذخیره شد.");
    $("#accountEmail").textContent = result.profile.email;
  } catch (error) {
    profileMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
});

// ارسال کد ورود به ایمیل
$("#emailForm").addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("#emailInput").value.trim().toLowerCase();
  const button = $("#requestCode");

  if (!email) {
    setAuthMessage("لطفاً ایمیل خود را وارد کن.", true);
    return;
  }

  button.disabled = true;
  setAuthMessage("در حال ارسال کد...");

  try {
    const result = await api("/api/auth/request-code", { email });

    $("#emailInput").value = email;
    $("#emailForm").classList.add("hidden");
    $("#codeForm").classList.remove("hidden");
    $("#authTitle").textContent = "تأیید ایمیل";

    setAuthMessage(result.message || "کد ارسال شد.");
    $("#codeInput").focus();
  } catch (error) {
    setAuthMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
});

// تأیید کد ایمیل
$("#codeForm").addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("#emailInput").value.trim().toLowerCase();
  const code = $("#codeInput").value.trim();
  const button = $("#verifyCode");

  button.disabled = true;
  setAuthMessage("در حال بررسی کد...");

  try {
    const result = await api("/api/auth/verify-code", { email, code });
    showApp(result.user.email);
  } catch (error) {
    setAuthMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
});

$("#changeEmail").addEventListener("click", () => {
  $("#codeForm").classList.add("hidden");
  $("#emailForm").classList.remove("hidden");
  $("#authTitle").textContent = "ورود یا ثبت‌نام";
  $("#codeInput").value = "";
  setAuthMessage("");
  $("#emailInput").focus();
});

$("#logoutButton").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", {});
  } catch (error) {
    console.warn("Logout:", error.message);
  }

  saveHistory();

  localStorage.removeItem(AUTH_EMAIL_KEY);
  currentEmail = "";
  history = [];
  savedChats = [];
  activeChatId = "";

  $("#emailForm").classList.remove("hidden");
  $("#codeForm").classList.add("hidden");
  $("#authTitle").textContent = "ورود یا ثبت‌نام";
  $("#emailInput").value = "";
  $("#codeInput").value = "";

  setAuthMessage("");
  showAuth();
});

function addMessage(role, content) {
  const welcome = $(".welcome");
  if (welcome) welcome.remove();

  const element = document.createElement("div");
  element.className = `bubble ${role}`;
  element.textContent = content;

  $("#messages").appendChild(element);
  $("#messages").scrollTop = $("#messages").scrollHeight;

  return element;
}

function renderHistory() {
  $("#messages").innerHTML = "";

  if (!history.length) {
    $("#messages").innerHTML =
      '<div class="welcome"><div class="biglogo">X</div><h2>سلام! من XAI هستم.</h2><p>چه کاری برات انجام بدم؟</p></div>';
    return;
  }

  history.forEach(message => {
    addMessage(message.role, message.content);
  });
}

$("#newChat").addEventListener("click", createNewChat);

// ارسال پیام به هوش مصنوعی
$("#chatForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (busy) return;

  const input = $("#chatInput");
  const message = input.value.trim();

  if (!message) return;

  if (!activeChatId) {
    const chat = makeChat();
    savedChats.unshift(chat);
    activeChatId = chat.id;
  }

  input.value = "";

  history.push({ role: "user", content: message });
  history = history.slice(-30);

  saveHistory();
  addMessage("user", message);

  const waiting = addMessage("assistant", "XAI در حال فکر کردن است...");
  const send = $(".send");

  busy = true;
  send.disabled = true;

  try {
    const response = await fetch(API_BASE + "/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      credentials: "include",
      body: JSON.stringify({ messages: history })
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 401) {
      throw new Error("نشست ورود پایان یافته است. دوباره وارد شو.");
    }

    if (!response.ok) {
      throw new Error(data.error || "ارتباط ناموفق بود.");
    }

    if (typeof data.answer !== "string" || !data.answer.trim()) {
      throw new Error("پاسخ معتبری دریافت نشد.");
    }

    waiting.textContent = data.answer;

    history.push({ role: "assistant", content: data.answer });
    history = history.slice(-30);

    saveHistory();
  } catch (error) {
    waiting.textContent = "خطا: " + error.message;

    if (history.length && history[history.length - 1].role === "user") {
      history.pop();
      saveHistory();
      renderHistory();
    }
  } finally {
    busy = false;
    send.disabled = false;
    input.focus();
  }
});

// بررسی وضعیت سرور Render
async function checkStatus() {
  const label = $("#status");
  const dot = $("#statusDot");

  try {
    const response = await fetch(API_BASE + "/api/health");
    const data = await response.json();

    if (!response.ok || !data.features?.chat) {
      throw new Error("تنظیمات اتصال کامل نیست");
    }

    label.textContent = "هوش مصنوعی متصل است";
    dot.classList.add("online");
  } catch (error) {
    label.textContent = "اتصال برقرار نیست";
    dot.classList.remove("online");
    console.error("Server status:", error);
  }
}

// بررسی نشست ورود قبلی
async function initialize() {
  try {
    const response = await fetch(API_BASE + "/api/auth/me", {
      credentials: "include"
    });

    const data = await response.json().catch(() => ({}));

    if (data.authenticated && data.user?.email) {
      showApp(data.user.email);
      return;
    }
  } catch (error) {
    console.warn("Auth status:", error.message);
  }

  showAuth();
}

$("#chatInput").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    $("#chatForm").requestSubmit();
  }
});

// ظاهر تاریخچه چت
const historyStyle = document.createElement("style");

historyStyle.textContent = `
.xai-chat-history {
  margin-top: 18px;
  overflow-y: auto;
  max-height: 48vh;
  padding: 0 4px;
}
.xai-history-row {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 5px 0;
}
.xai-history-open {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
  padding: 10px;
  color: #c7c9d1;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 9px;
  cursor: pointer;
}
.xai-history-open:hover,
.xai-history-open.selected {
  background: #191c25;
  border-color: #343744;
  color: white;
}
.xai-history-delete {
  border: 0;
  background: transparent;
  color: #888;
  font-size: 20px;
  cursor: pointer;
  padding: 5px 9px;
}
.xai-history-delete:hover {
  color: #ff5555;
}
`;

document.head.appendChild(historyStyle);

initialize();
