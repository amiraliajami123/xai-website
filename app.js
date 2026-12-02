// آدرس API آنلاین XAI
const API_BASE = "https://xai-server-xmdx.onrender.com";

const $ = (id) => document.getElementById(id);
const authView = $("authView");
const chatView = $("chatView");
const requestForm = $("requestForm");
const verifyForm = $("verifyForm");
const authMessage = $("authMessage");
const messagesEl = $("messages");
const welcomeEl = $("welcome");
const chatForm = $("chatForm");
const messageInput = $("messageInput");
const sendBtn = $("sendBtn");
const STORAGE_KEY = "xai_web_chat_v1";

let currentEmail = "";
let conversation = [];
let busy = false;

async function api(path, options = {}) {
  const response = await fetch(API_BASE + path, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `خطای سرور (${response.status})`);
  return data;
}

function setMessage(element, text, isError = false) {
  element.textContent = text || "";
  element.classList.toggle("error", Boolean(isError));
}

function showAuth() {
  authView.hidden = false;
  chatView.hidden = true;
  $("logoutBtn").hidden = true;
  $("accountLabel").hidden = true;
}

function showChat(email) {
  currentEmail = email;
  authView.hidden = true;
  chatView.hidden = false;
  $("logoutBtn").hidden = false;
  $("accountLabel").hidden = false;
  $("accountLabel").textContent = email;
  $("profileEmail").textContent = email;
  $("dialogEmail").textContent = email;
  loadConversation();
  loadProfile();
  renderMessages();
}

function normalizeDigits(value) {
  return value.replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d));
}

function loadConversation() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    conversation = Array.isArray(saved) ? saved.filter(m =>
      m && ["user", "assistant"].includes(m.role) && typeof m.content === "string"
    ).slice(-30) : [];
  } catch {
    conversation = [];
  }
}

function saveConversation() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(conversation.slice(-30)));
}

function renderMessages() {
  messagesEl.querySelectorAll(".message-row").forEach(node => node.remove());
  welcomeEl.hidden = conversation.length > 0;
  conversation.forEach(message => addMessageNode(message.role, message.content));
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function addMessageNode(role, content, pending = false) {
  const row = document.createElement("div");
  row.className = `message-row ${role === "user" ? "from-user" : "from-ai"}`;
  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = role === "user" ? "شما" : "X";
  const bubble = document.createElement("div");
  bubble.className = "message-bubble";
  bubble.textContent = content;
  if (pending) bubble.classList.add("typing");
  row.append(avatar, bubble);
  messagesEl.appendChild(row);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return { row, bubble };
}

async function loadProfile() {
  try {
    const data = await api("/api/profile");
    const name = data.profile?.name || "کاربر XAI";
    $("profileName").textContent = name;
    $("nameInput").value = data.profile?.name || "";
  } catch (error) {
    console.warn("Profile:", error.message);
  }
}

requestForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = $("emailInput").value.trim().toLowerCase();
  setMessage(authMessage, "در حال ارسال کد...");
  const button = requestForm.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const result = await api("/api/auth/request-code", {
      method: "POST",
      body: JSON.stringify({ email })
    });
    currentEmail = email;
    requestForm.hidden = true;
    verifyForm.hidden = false;
    $("codeInput").focus();
    setMessage(authMessage, result.message || "کد تأیید ارسال شد.");
  } catch (error) {
    setMessage(authMessage, error.message, true);
  } finally {
    button.disabled = false;
  }
});

verifyForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = normalizeDigits($("codeInput").value.trim());
  setMessage(authMessage, "در حال بررسی کد...");
  const button = verifyForm.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const result = await api("/api/auth/verify-code", {
      method: "POST",
      body: JSON.stringify({ email: currentEmail, code })
    });
    showChat(result.user?.email || currentEmail);
  } catch (error) {
    setMessage(authMessage, error.message, true);
  } finally {
    button.disabled = false;
  }
});

$("changeEmailBtn").addEventListener("click", () => {
  verifyForm.hidden = true;
  requestForm.hidden = false;
  $("codeInput").value = "";
  setMessage(authMessage, "");
});

async function sendMessage(text) {
  if (busy || !text.trim()) return;
  busy = true;
  sendBtn.disabled = true;
  welcomeEl.hidden = true;
  conversation.push({ role: "user", content: text.trim() });
  addMessageNode("user", text.trim());
  saveConversation();
  const pending = addMessageNode("assistant", "XAI در حال فکر کردنه...", true);
  try {
    const result = await api("/api/chat", {
      method: "POST",
      body: JSON.stringify({ messages: conversation.slice(-30) })
    });
    if (typeof result.answer !== "string" || !result.answer.trim()) {
      throw new Error("پاسخی از هوش مصنوعی دریافت نشد.");
    }
    pending.bubble.textContent = result.answer;
    pending.bubble.classList.remove("typing");
    conversation.push({ role: "assistant", content: result.answer });
    conversation = conversation.slice(-30);
    saveConversation();
  } catch (error) {
    pending.row.remove();
    addMessageNode("assistant", "ارسال پیام ناموفق بود: " + error.message);
    conversation.pop();
    saveConversation();
  } finally {
    busy = false;
    sendBtn.disabled = false;
    messageInput.focus();
  }
}

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = messageInput.value;
  if (!text.trim()) return;
  messageInput.value = "";
  messageInput.style.height = "auto";
  sendMessage(text);
});

messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});
messageInput.addEventListener("input", () => {
  messageInput.style.height = "auto";
  messageInput.style.height = Math.min(messageInput.scrollHeight, 150) + "px";
});

document.querySelectorAll("[data-prompt]").forEach(button => {
  button.addEventListener("click", () => {
    messageInput.value = button.dataset.prompt;
    chatForm.requestSubmit();
  });
});

$("newChatBtn").addEventListener("click", () => {
  conversation = [];
  saveConversation();
  renderMessages();
  messageInput.focus();
});

$("profileBtn").addEventListener("click", () => $("profileDialog").showModal());
$("profileForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = $("nameInput").value.trim();
  setMessage($("profileMessage"), "در حال ذخیره...");
  try {
    const result = await api("/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ name })
    });
    $("profileName").textContent = result.profile.name;
    setMessage($("profileMessage"), "نام با موفقیت ذخیره شد.");
  } catch (error) {
    setMessage($("profileMessage"), error.message, true);
  }
});

$("logoutBtn").addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST" });
  } catch (error) {
    console.warn("Logout:", error.message);
  }
  currentEmail = "";
  showAuth();
  requestForm.hidden = false;
  verifyForm.hidden = true;
  setMessage(authMessage, "از حساب خارج شدی.");
});

(async function init() {
  try {
    const result = await api("/api/auth/me");
    if (result.authenticated && result.user?.email) {
      showChat(result.user.email);
      return;
    }
  } catch (error) {
    setMessage(authMessage, "ارتباط با سرور برقرار نشد: " + error.message, true);
  }
  showAuth();
})();
