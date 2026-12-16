
const $ = (id) => document.getElementById(id);
const projectInput = $("projectInput");
const searchButton = $("searchButton");
const projectResults = $("projectResults");
const componentList = $("componentList");
const chatMessages = $("chatMessages");
let catalogue = [];
let cart = {};

if (window.marked) marked.setOptions({gfm:true, breaks:true});

function markdownHTML(value) {
  if (!window.marked || !window.DOMPurify) return null;
  return DOMPurify.sanitize(marked.parse(value || ""));
}
function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2800);
}
function money(value) { return "₹" + Number(value).toLocaleString("en-IN"); }
function safeText(tag, text, className) {
  const el = document.createElement(tag); el.textContent = text || "";
  if (className) el.className = className; return el;
}
function imageOrFallback(url, fallback, alt) {
  const wrap = document.createElement("div"); wrap.className = "product-visual";
  const img = document.createElement("img"); img.src = url; img.alt = alt;
  img.loading = "lazy";
  img.onerror = () => { wrap.classList.add("image-fallback"); img.remove(); wrap.append(safeText("span", fallback)); };
  wrap.append(img); return wrap;
}


// Account access: the dashboard is revealed only after a successful sign-in.
let authMode = "login";
function setAuthMode(mode) {
  authMode = mode;
  const registering = mode === "register";
  $("loginTab").classList.toggle("active", !registering);
  $("registerTab").classList.toggle("active", registering);
  $("authNameWrap").classList.toggle("hidden", !registering);
  $("authName").required = registering;
  $("authPassword").autocomplete = registering ? "new-password" : "current-password";
  $("authTitle").innerHTML = registering ? "Create your account<span>.</span>" : "Welcome back<span>.</span>";
  $("authSubtitle").textContent = registering ? "Set up your free workspace and start creating." : "Sign in to continue building something extraordinary.";
  $("authSubmit").innerHTML = registering ? 'Create my account <span>↗</span>' : 'Sign in to workspace <span>↗</span>';
  $("authError").textContent = "";
}
function revealDashboard(user) {
  document.body.classList.remove("auth-locked");
  $("authScreen").classList.add("hidden");
  $("signedInUser").textContent = user?.name || user?.email || "Signed in";
}
async function checkAuthentication() {
  try {
    const response = await fetch("/api/auth/status");
    const data = await response.json();
    if (data.authenticated) revealDashboard(data.user);
  } catch (error) {
    $("authError").textContent = "Cannot connect to the server. Please refresh and try again.";
  }
}
$("loginTab").addEventListener("click", () => setAuthMode("login"));
$("registerTab").addEventListener("click", () => setAuthMode("register"));
$("toggleAuthPassword").addEventListener("click", () => {
  const field = $("authPassword");
  field.type = field.type === "password" ? "text" : "password";
});
$("authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("authSubmit");
  const payload = { email: $("authEmail").value.trim(), password: $("authPassword").value };
  if (authMode === "register") payload.name = $("authName").value.trim();
  button.disabled = true;
  button.textContent = authMode === "register" ? "Creating account…" : "Signing in…";
  $("authError").textContent = "";
  try {
    const response = await fetch(authMode === "register" ? "/api/auth/register" : "/api/auth/login", {
      method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Authentication failed.");
    revealDashboard(data.user);
    toast(authMode === "register" ? "Your ElectroGuide account is ready!" : "Welcome back to ElectroGuide!");
  } catch (error) {
    $("authError").textContent = error.message || "Something went wrong. Please try again.";
    setAuthMode(authMode);
  } finally {
    button.disabled = false;
  }
});
$("signOutButton").addEventListener("click", async () => {
  try { await fetch("/api/auth/logout", {method:"POST"}); } catch (error) {}
  window.location.reload();
});
checkAuthentication();

async function loadCatalogue() {
  try {
    const response = await fetch("/api/catalog");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load catalogue");
    catalogue = data.products || [];
    renderCatalogue();
  } catch (err) {
    $("catalogGrid").textContent = err.message;
  }
}
function renderCatalogue() {
  const grid = $("catalogGrid"); grid.replaceChildren();
  catalogue.forEach(product => {
    const card = document.createElement("article"); card.className = "product-card";
    card.append(imageOrFallback(product.image, product.fallback || "▦", product.name));
    const body = document.createElement("div"); body.className = "product-info";
    const category = safeText("span", product.category.toUpperCase(), "product-category");
    const name = safeText("h3", product.name);
    const desc = safeText("p", product.description);
    const specs = safeText("small", product.specs, "product-specs");
    const bottom = document.createElement("div"); bottom.className = "product-bottom";
    bottom.append(safeText("strong", money(product.price)), safeText("span", "Demo price", "price-note"));
    const add = safeText("button", "Add to bag +", "add-button");
    add.type = "button"; add.addEventListener("click", () => addToCart(product.id));
    body.append(category, name, desc, specs, bottom, add);
    card.append(body); grid.append(card);
  });
}
function addToCart(id) {
  cart[id] = (cart[id] || 0) + 1; updateCartCount(); toast("Added to your bag");
}
function updateCartCount() {
  $("cartCount").textContent = Object.values(cart).reduce((a,b)=>a+b,0);
}
function cartLines() {
  return Object.entries(cart).map(([id, quantity]) => {
    const p = catalogue.find(x => x.id === id); return p ? {...p, quantity} : null;
  }).filter(Boolean);
}
function openCart() {
  renderCart(); $("cartModal").classList.remove("hidden");
}
function closeCart() { $("cartModal").classList.add("hidden"); }
function renderCart() {
  const host = $("cartItems"); host.replaceChildren();
  const lines = cartLines();
  if (!lines.length) host.append(safeText("p", "Your bag is empty.", "empty-cart"));
  lines.forEach(p => {
    const row = document.createElement("div"); row.className = "cart-line";
    const info = document.createElement("div"); info.append(safeText("b", p.name), safeText("small", `${money(p.price)} each`));
    const controls = document.createElement("div"); controls.className = "quantity-controls";
    const minus = safeText("button", "−"); minus.onclick = () => changeQuantity(p.id, -1);
    const count = safeText("span", String(p.quantity));
    const plus = safeText("button", "+"); plus.onclick = () => changeQuantity(p.id, 1);
    controls.append(minus, count, plus); row.append(info, controls); host.append(row);
  });
  const total = lines.reduce((sum,p)=>sum+p.price*p.quantity,0);
  $("cartTotal").textContent = money(total);
  $("checkoutButton").disabled = !lines.length;
}
function changeQuantity(id, amount) {
  cart[id] = (cart[id] || 0) + amount;
  if (cart[id] <= 0) delete cart[id];
  updateCartCount(); renderCart();
}
function showCheckout() {
  if (!cartLines().length) return;
  closeCart(); $("checkoutModal").classList.remove("hidden");
}
function closeCheckout() { $("checkoutModal").classList.add("hidden"); }

$("checkoutForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.submitter || event.currentTarget.querySelector('button[type="submit"]');
  if (button) { button.disabled = true; button.textContent = "Saving order…"; }
  const form = new FormData(event.currentTarget);
  const payload = Object.fromEntries(form.entries());
  payload.items = cartLines().map(p => ({id:p.id, quantity:p.quantity}));
  try {
    const response = await fetch("/api/place-order", {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Order could not be saved");
    closeCheckout(); event.currentTarget.reset(); cart = {}; updateCartCount();
    toast(`Demo order #${data.order_id} saved · ${new Date(data.created_at).toLocaleString()}`);
  } catch (err) { toast(err.message); }
  finally { if (button) { button.disabled = false; button.textContent = "Save demo order →"; } }
});

async function searchProject() {
  const projectName = projectInput.value.trim();
  if (!projectName) { $("searchMessage").textContent = "Enter a project name first."; projectInput.focus(); return; }
  searchButton.disabled = true; searchButton.textContent = "Finding parts…";
  $("searchMessage").textContent = "Building your project component list…";
  try {
    const response = await fetch("/api/search-project", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({project_name:projectName})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Search failed");

    $("projectTitle").textContent = data.project_name || projectName;
    $("projectDescription").textContent = data.description || "";
    $("projectPurpose").textContent = data.purpose || data.description || "Purpose not available.";
    $("workingPrinciple").textContent = data.working_principle || "Working principle not available.";

    const stepsHost = $("workingSteps");
    stepsHost.replaceChildren();
    (data.working_steps || []).forEach(step => {
      const li = document.createElement("li");
      li.textContent = step;
      stepsHost.appendChild(li);
    });

    const safetyHost = $("safetyNotes");
    safetyHost.replaceChildren();
    const safetyItems = data.safety_notes || [];
    safetyItems.forEach(note => {
      const li = document.createElement("li");
      li.textContent = note;
      safetyHost.appendChild(li);
    });

    $("safetySection").classList.toggle("hidden", safetyItems.length === 0);

    const components = data.components || [];
    renderWorkspaceComponents(components);
    $("circuitWorkspace").classList.remove("hidden");
    $("componentCount").textContent = components.length;
    componentList.replaceChildren();

    components.forEach(component => {
      const componentName = String(component.name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const aliases = {
        "soil sensor": "soil-sensor", "soil moisture sensor": "soil-sensor",
        "ultrasonic sensor": "hc-sr04", "hc sr04": "hc-sr04",
        "relay": "relay", "relay module": "relay",
        "water pump": "pump", "dc pump": "pump",
        "arduino": "arduino-uno", "arduino uno": "arduino-uno",
        "esp32": "esp32", "breadboard": "breadboard",
        "jumper wires": "jumper-wires", "connecting wires": "jumper-wires",
        "dht11": "dht11", "temperature humidity sensor": "dht11"
      };
      const aliasId = aliases[componentName];
      const match = (aliasId && catalogue.find(p => p.id === aliasId))
        || catalogue.find(p => p.name.toLowerCase() === componentName)
        || catalogue.find(p => {
          const productName = p.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
          return componentName.includes(productName) || productName.includes(componentName);
        });

      const card = document.createElement("article"); card.className = "component-card";
      if (match) card.append(imageOrFallback(match.image, match.fallback, match.name));
      else {
        const visual = document.createElement("div"); visual.className = "product-visual image-fallback";
        visual.append(safeText("span", "▦")); card.append(visual);
      }

      const info = document.createElement("div"); info.className = "component-info";
      info.append(safeText("span", "REQUIRED COMPONENT", "product-category"),
        safeText("h3", component.name || "Component"),
        safeText("p", component.purpose || "Purpose not specified."),
        safeText("small", `Quantity: ${component.quantity ?? "—"}`));

      if (match) {
        const add = safeText("button", `Add to bag · ${money(match.price)}`, "text-add");
        add.type = "button";
        add.onclick = () => addToCart(match.id);
        info.append(add);
      } else {
        info.append(safeText("small", "Not currently listed in the demo store.", "not-listed"));
        const browse = safeText("button", "Browse component store ↓", "text-add");
        browse.type = "button";
        browse.onclick = () => $("catalog-section").scrollIntoView({behavior:"smooth"});
        info.append(browse);
      }
      card.append(info); componentList.append(card);
    });

    projectResults.classList.remove("hidden");
    $("searchMessage").textContent = "Project blueprint is ready.";
    projectResults.scrollIntoView({behavior:"smooth", block:"start"});
  } catch (err) { $("searchMessage").textContent = err.message; }
  finally { searchButton.disabled = false; searchButton.innerHTML = 'Find components <span>→</span>'; }
}
function selectProject(name) { projectInput.value = name; searchProject(); }

function addChatMessage(message, role) {
  const node = document.createElement("div"); node.className = role === "user" ? "user-message" : "bot-message";
  if (role === "bot") {
    const html = markdownHTML(message);
    if (html !== null) node.innerHTML = html; else node.textContent = message;
  } else node.textContent = message;
  chatMessages.append(node); chatMessages.scrollTop = chatMessages.scrollHeight; return node;
}
async function sendMessage() {
  const question = $("chatInput").value.trim(); if (!question) return;
  addChatMessage(question, "user"); $("chatInput").value = "";
  const button = $("sendButton"); button.disabled = true;
  const loading = addChatMessage("ElectroGuide is preparing your answer…", "bot");
  try {
    const currentProject = $("projectResults").classList.contains("hidden") ? "General Electronics" : $("projectTitle").textContent;
    const response = await fetch("/api/chat", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({question, project_name:currentProject})});
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Chat failed");
    const html = markdownHTML(data.answer || "No answer received.");
    if (html !== null) loading.innerHTML = html; else loading.textContent = data.answer || "No answer received.";
  } catch (err) { loading.textContent = "Sorry, " + err.message; }
  finally { button.disabled = false; $("chatMessages").scrollTop = $("chatMessages").scrollHeight; }
}
projectInput.addEventListener("keydown", e => { if (e.key === "Enter") searchProject(); });
$("chatInput").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } });

let workspaceComponents = [];
let workspaceWires = [];
let selectedComponentId = null;
let wireStart = null;
let wireMode = false;
let currentCircuitId = null;
let boardZoom = 1;
let boardPan = { x: 0, y: 0 };
let panning = false;
let panStart = null;
let currentProjectName = "";
let currentProjectComponents = [];

const PIN_LIBRARY = {
  arduino: ["5V", "3.3V", "GND", "VIN", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10", "D11", "D12", "D13", "A0", "A1", "A2", "A3", "A4", "A5"],
  esp32: ["3V3", "GND", "VIN", "GPIO2", "GPIO4", "GPIO5", "GPIO12", "GPIO13", "GPIO14", "GPIO15", "GPIO18", "GPIO19", "GPIO21", "GPIO22", "GPIO23", "GPIO25", "GPIO26", "GPIO27", "GPIO32", "GPIO33", "GPIO34", "GPIO35"],
  ultrasonic: ["VCC", "TRIG", "ECHO", "GND"],
  dht: ["VCC", "DATA", "NC", "GND"],
  soil: ["VCC", "GND", "AO", "DO"],
  relay: ["VCC", "GND", "IN", "COM", "NO", "NC"],
  pump: ["+", "−"],
  led: ["Anode", "Cathode"],
  resistor: ["Pin 1", "Pin 2"],
  breadboard: ["+ rail", "− rail", "A–E", "F–J"],
  generic: ["VCC", "GND", "SIG"]
};

function componentKind(name) {
  const n = String(name || "").toLowerCase();
  if (n.includes("arduino")) return "arduino";
  if (n.includes("esp32")) return "esp32";
  if (n.includes("hc-sr04") || n.includes("ultrasonic")) return "ultrasonic";
  if (n.includes("dht")) return "dht";
  if (n.includes("soil")) return "soil";
  if (n.includes("relay")) return "relay";
  if (n.includes("pump") || n.includes("motor")) return "pump";
  if (n.includes("led")) return "led";
  if (n.includes("resistor")) return "resistor";
  if (n.includes("breadboard")) return "breadboard";
  return "generic";
}

function renderWorkspaceComponents(components) {
  currentProjectComponents = Array.isArray(components) ? components : [];
  const toolbox = $("workspaceComponentList");
  if (!toolbox) return;
  toolbox.replaceChildren();
  (components || []).forEach((component, index) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "workspace-component";
    item.draggable = true;
    item.textContent = `${component.name || `Component ${index + 1}`} · Add`;
    item.addEventListener("dragstart", event => {
      event.dataTransfer.setData("application/json", JSON.stringify({
        name: component.name || `Component ${index + 1}`,
        purpose: component.purpose || "",
        working: component.working || ""
      }));
      event.dataTransfer.effectAllowed = "copy";
    });
    item.addEventListener("click", () => createPlacedComponent(component, 35 + (workspaceComponents.length % 4) * 165, 35 + Math.floor(workspaceComponents.length / 4) * 145));
    toolbox.appendChild(item);
  });
}

const circuitBoard = $("circuitBoard");
if (circuitBoard) {
  circuitBoard.addEventListener("dragover", event => event.preventDefault());
  circuitBoard.addEventListener("drop", event => {
    event.preventDefault();
    const raw = event.dataTransfer.getData("application/json");
    if (!raw) return;
    let data;
    try { data = JSON.parse(raw); } catch { return; }
    const rect = circuitBoard.getBoundingClientRect();
    createPlacedComponent(data, (event.clientX - rect.left - boardPan.x) / boardZoom - 65, (event.clientY - rect.top - boardPan.y) / boardZoom - 45);
  });
  circuitBoard.addEventListener("pointerdown", event => {
    if (event.target === circuitBoard || event.target.id === "wireLayer") {
      if (event.button === 1 || (event.button === 0 && event.shiftKey)) {
        panning = true;
        panStart = { x: event.clientX - boardPan.x, y: event.clientY - boardPan.y };
        circuitBoard.setPointerCapture(event.pointerId);
        event.preventDefault();
      }
    }
  });
  circuitBoard.addEventListener("pointermove", event => {
    if (!panning || !panStart) return;
    boardPan = { x: event.clientX - panStart.x, y: event.clientY - panStart.y };
    applyBoardTransform();
  });
  circuitBoard.addEventListener("pointerup", () => { panning = false; panStart = null; });
}

function createPlacedComponent(component, x, y, restored = null) {
  const id = restored?.id || `cmp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const kind = componentKind(component.name);
  const pins = PIN_LIBRARY[kind] || PIN_LIBRARY.generic;
  const model = {
    id, name: component.name || "Electronic component", purpose: component.purpose || "",
    kind, x: Number(x) || 20, y: Number(y) || 20, rotation: restored?.rotation || 0,
    pins: restored?.pins || pins
  };
  workspaceComponents.push(model);
  drawComponent(model);
  setCircuitStatus(`${model.name} added. Select pins to create connections.`);
  return model;
}

function componentArtwork(kind) {
  const board = `<svg viewBox="0 0 150 88" aria-hidden="true"><rect x="18" y="8" width="114" height="72" rx="8" fill="#167b55" stroke="#075b45" stroke-width="3"/><rect x="57" y="27" width="38" height="31" rx="3" fill="#20252b"/><rect x="9" y="22" width="9" height="42" fill="#d4a72c"/><rect x="132" y="22" width="9" height="42" fill="#d4a72c"/><g fill="#d4a72c">${Array.from({length:8},(_,i)=>`<rect x="30" y="2" width="4" height="7" transform="translate(${i*12},0)"/><rect x="30" y="80" width="4" height="7" transform="translate(${i*12},0)"/>`).join("")}</g><text x="75" y="70" text-anchor="middle" fill="white" font-size="9">${kind === "esp32" ? "ESP32" : "ARDUINO"}</text></svg>`;
  const art = {
    arduino: board,
    esp32: board,
    ultrasonic: `<svg viewBox="0 0 150 88" aria-hidden="true"><rect x="14" y="18" width="122" height="52" rx="5" fill="#168b68" stroke="#075b45" stroke-width="3"/><circle cx="48" cy="43" r="20" fill="#cbd5e1" stroke="#64748b" stroke-width="4"/><circle cx="102" cy="43" r="20" fill="#cbd5e1" stroke="#64748b" stroke-width="4"/><circle cx="48" cy="43" r="11" fill="#94a3b8"/><circle cx="102" cy="43" r="11" fill="#94a3b8"/></svg>`,
    dht: `<svg viewBox="0 0 150 88" aria-hidden="true"><rect x="38" y="8" width="74" height="62" rx="9" fill="#e8edf2" stroke="#8b98a8" stroke-width="3"/><path d="M50 18v42m12-42v42m12-42v42m12-42v42" stroke="#b8c2ce" stroke-width="4"/><path d="M54 70v14m21-14v14m21-14v14" stroke="#b68b42" stroke-width="4"/></svg>`,
    soil: `<svg viewBox="0 0 150 88" aria-hidden="true"><rect x="55" y="8" width="40" height="62" rx="5" fill="#168b68" stroke="#075b45" stroke-width="3"/><path d="M64 18v39m22-39v39" stroke="#cbd5e1" stroke-width="5"/><path d="M68 70v14m14-14v14" stroke="#b68b42" stroke-width="4"/></svg>`,
    relay: `<svg viewBox="0 0 150 88" aria-hidden="true"><rect x="20" y="12" width="110" height="64" rx="7" fill="#168b68" stroke="#075b45" stroke-width="3"/><rect x="48" y="25" width="54" height="38" rx="4" fill="#1f2937"/><path d="M20 27h-9m0 13h9m0 13h-9m0 13h9M130 27h9m-9 13h9m-9 13h9m-9 13h9" stroke="#d4a72c" stroke-width="4"/></svg>`,
    pump: `<svg viewBox="0 0 150 88" aria-hidden="true"><rect x="28" y="20" width="94" height="48" rx="22" fill="#64748b" stroke="#334155" stroke-width="3"/><circle cx="75" cy="44" r="17" fill="#cbd5e1" stroke="#334155" stroke-width="3"/><path d="M75 27v34M58 44h34" stroke="#64748b" stroke-width="4"/><path d="M20 44h8m94 0h8" stroke="#94a3b8" stroke-width="6"/></svg>`,
    led: `<svg viewBox="0 0 150 88" aria-hidden="true"><path d="M65 57v27m20-27v27" stroke="#94a3b8" stroke-width="4"/><path d="M48 40a27 27 0 1 1 54 0q0 15-13 22H61Q48 55 48 40" fill="#ef4444" stroke="#991b1b" stroke-width="3"/><path d="M62 12l-8-8m34 8 8-8" stroke="#f59e0b" stroke-width="3"/></svg>`,
    resistor: `<svg viewBox="0 0 150 88" aria-hidden="true"><path d="M8 44h38m58 0h38" stroke="#94a3b8" stroke-width="4"/><rect x="46" y="29" width="58" height="30" rx="9" fill="#d6b58b" stroke="#8b6b42" stroke-width="2"/><path d="M59 30v28m14-28v28m14-28v28" stroke="#b45309" stroke-width="5"/></svg>`,
    breadboard: `<svg viewBox="0 0 150 88" aria-hidden="true"><rect x="9" y="9" width="132" height="70" rx="6" fill="#f5f5f4" stroke="#94a3b8" stroke-width="3"/><path d="M18 23h114M18 66h114M75 30v29" stroke="#cbd5e1" stroke-width="2"/>${Array.from({length:11},(_,i)=>Array.from({length:3},(_,j)=>`<circle cx="${22+i*10}" cy="${34+j*10}" r="1.8" fill="#64748b"/>`).join("")).join("")}</svg>`
  };
  return art[kind] || `<svg viewBox="0 0 150 88" aria-hidden="true"><rect x="30" y="12" width="90" height="64" rx="8" fill="#64748b" stroke="#334155" stroke-width="3"/><rect x="56" y="28" width="38" height="30" fill="#1f2937"/></svg>`;
}

function drawComponent(model) {
  const host = $("placedComponents");
  let el = host.querySelector(`[data-component-id="${model.id}"]`);
  if (!el) { el = document.createElement("article"); el.className = "placed-component"; el.dataset.componentId = model.id; host.appendChild(el); }
  el.replaceChildren();
  el.style.left = `${model.x}px`; el.style.top = `${model.y}px`;
  el.style.transform = `rotate(${model.rotation}deg)`;
  el.classList.toggle("is-selected", selectedComponentId === model.id);
  const art = document.createElement("div"); art.className = "component-illustration"; art.innerHTML = componentArtwork(model.kind);
  const title = safeText("strong", model.name, "placed-component-title");
  const pinRow = document.createElement("div"); pinRow.className = "component-pins";
  model.pins.forEach(pinName => {
    const pin = document.createElement("button"); pin.type = "button"; pin.className = "component-pin"; pin.textContent = pinName;
    pin.dataset.componentId = model.id; pin.dataset.pinName = pinName; pin.title = `${model.name} · ${pinName}`;
    pin.addEventListener("click", event => { event.stopPropagation(); handlePinClick(model.id, pinName); });
    pinRow.appendChild(pin);
  });
  const actions = document.createElement("div"); actions.className = "component-card-actions";
  const rotate = safeText("button", "↻", "mini-action"); rotate.type = "button"; rotate.title = "Rotate component"; rotate.onclick = event => { event.stopPropagation(); model.rotation = (model.rotation + 90) % 360; drawComponent(model); redrawWires(); };
  const remove = safeText("button", "×", "mini-action danger"); remove.type = "button"; remove.title = "Delete component"; remove.onclick = event => { event.stopPropagation(); removeComponent(model.id); };
  actions.append(rotate, remove);
  el.append(art, title, pinRow, actions);
  el.addEventListener("pointerdown", event => {
    if (event.target.closest("button")) return;
    selectedComponentId = model.id; refreshSelection();
    if (event.button !== 0) return;
    const startX = event.clientX, startY = event.clientY, origX = model.x, origY = model.y;
    const move = ev => {
      model.x = Math.max(0, Math.min((origX + (ev.clientX-startX)/boardZoom), circuitBoard.clientWidth-150));
      model.y = Math.max(0, Math.min((origY + (ev.clientY-startY)/boardZoom), circuitBoard.clientHeight-150));
      el.style.left = `${model.x}px`; el.style.top = `${model.y}px`; redrawWires();
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up, {once:true});
    event.preventDefault();
  });
}

function refreshSelection() {
  document.querySelectorAll(".placed-component").forEach(el => el.classList.toggle("is-selected", el.dataset.componentId === selectedComponentId));
}
function removeComponent(id) {
  workspaceComponents = workspaceComponents.filter(c => c.id !== id);
  workspaceWires = workspaceWires.filter(w => w.from.componentId !== id && w.to.componentId !== id);
  const el = document.querySelector(`[data-component-id="${id}"]`); if (el) el.remove();
  if (selectedComponentId === id) selectedComponentId = null;
  redrawWires(); setCircuitStatus("Component and its connected wires removed.");
}

function handlePinClick(componentId, pinName) {
  const pin = { componentId, pinName };
  if (!wireMode) { setCircuitStatus(`Selected pin ${pinName}. Turn on Connect wires to make a connection.`); return; }
  if (!wireStart) { wireStart = pin; setCircuitStatus(`Start pin selected: ${pinName}. Now select a second pin.`); highlightPin(componentId, pinName, true); return; }
  if (wireStart.componentId === componentId && wireStart.pinName === pinName) { wireStart = null; clearPinHighlights(); setCircuitStatus("Wire cancelled."); return; }
  const exists = workspaceWires.some(w => (w.from.componentId === wireStart.componentId && w.from.pinName === wireStart.pinName && w.to.componentId === componentId && w.to.pinName === pinName) || (w.to.componentId === wireStart.componentId && w.to.pinName === pinName && w.from.componentId === componentId && w.from.pinName === pinName));
  if (exists) { setCircuitStatus("Those pins are already connected."); wireStart = null; clearPinHighlights(); return; }
  workspaceWires.push({ id: `wire_${Date.now()}_${workspaceWires.length}`, from: wireStart, to: pin, color: $("wireColor")?.value || "#ef4444" });
  wireStart = null; clearPinHighlights(); redrawWires(); setCircuitStatus("Wire connected. This records a visual connection; check datasheets and pin compatibility before powering the circuit.");
}
function highlightPin(componentId, pinName, active) {
  const selector = `.component-pin[data-component-id="${componentId}"][data-pin-name="${CSS.escape(pinName)}"]`;
  document.querySelector(selector)?.classList.toggle("pin-start", active);
}
function clearPinHighlights() { document.querySelectorAll(".pin-start").forEach(p => p.classList.remove("pin-start")); }
function pinPosition(ref) {
  const model = workspaceComponents.find(c => c.id === ref.componentId); if (!model) return null;
  const el = document.querySelector(`.component-pin[data-component-id="${ref.componentId}"][data-pin-name="${CSS.escape(ref.pinName)}"]`);
  if (!el) return null;
  const board = circuitBoard.getBoundingClientRect(), r = el.getBoundingClientRect();
  return { x: (r.left + r.width/2 - board.left - boardPan.x) / boardZoom, y: (r.top + r.height/2 - board.top - boardPan.y) / boardZoom };
}
function redrawWires() {
  const group = $("wireGroup"); if (!group) return; group.replaceChildren();
  workspaceWires.forEach(wire => {
    const a = pinPosition(wire.from), b = pinPosition(wire.to); if (!a || !b) return;
    const ns = "http://www.w3.org/2000/svg";
    const path = document.createElementNS(ns, "path");
    const mid = (a.x+b.x)/2;
    path.setAttribute("d", `M ${a.x} ${a.y} C ${mid} ${a.y}, ${mid} ${b.y}, ${b.x} ${b.y}`);
    path.setAttribute("stroke", wire.color); path.setAttribute("stroke-width", "4"); path.setAttribute("fill", "none"); path.setAttribute("stroke-linecap", "round");
    group.appendChild(path);
    const hit = document.createElementNS(ns, "path"); hit.setAttribute("d", path.getAttribute("d")); hit.setAttribute("stroke", "transparent"); hit.setAttribute("stroke-width", "14"); hit.setAttribute("fill", "none"); hit.style.pointerEvents = "stroke"; hit.style.cursor = "pointer";
    hit.addEventListener("click", () => { workspaceWires = workspaceWires.filter(w => w.id !== wire.id); redrawWires(); setCircuitStatus("Wire removed."); }); group.appendChild(hit);
  });
  applyBoardTransform();
}
function applyBoardTransform() {
  const transform = `translate(${boardPan.x}px, ${boardPan.y}px) scale(${boardZoom})`;
  $("placedComponents")?.style.setProperty("transform", transform);
  $("wireLayer")?.style.setProperty("transform", transform);
  $("wireLayer")?.style.setProperty("transform-origin", "top left");
}
function setCircuitStatus(message, isError = false) { const el = $("circuitStatus"); if (el) { el.textContent = message; el.classList.toggle("error", isError); } }

function validateCircuit() {
  const errors = [];
  if (!workspaceComponents.length) errors.push("Add at least one component.");
  const connected = new Set();
  workspaceWires.forEach(w => { connected.add(`${w.from.componentId}:${w.from.pinName}`); connected.add(`${w.to.componentId}:${w.to.pinName}`); });
  workspaceComponents.forEach(c => {
    const required = c.kind === "ultrasonic" ? ["VCC","TRIG","ECHO","GND"] : c.kind === "dht" ? ["VCC","DATA","GND"] : c.kind === "soil" ? ["VCC","GND","AO"] : c.kind === "relay" ? ["VCC","GND","IN"] : c.kind === "led" ? ["Anode","Cathode"] : [];
    const missing = required.filter(pin => !connected.has(`${c.id}:${pin}`));
    if (missing.length) errors.push(`${c.name}: no wire shown for ${missing.join(", ")}.`);
  });
  const connectedCount = workspaceWires.length;
  const message = errors.length ? `Basic visual check found ${errors.length} issue(s):\n• ${errors.join("\n• ")}` : `Basic visual check passed: ${workspaceComponents.length} component(s), ${connectedCount} wire(s). This is not an electrical safety or compatibility certification.`;
  setCircuitStatus(message, errors.length > 0);
  $("circuitGuidance").textContent = message;
}

function collectDesign() {
  return { version: 1, components: workspaceComponents.map(c => ({...c})), wires: workspaceWires.map(w => ({...w})), zoom: boardZoom, pan: boardPan };
}
function clearWorkspace() {
  workspaceComponents = []; workspaceWires = []; selectedComponentId = null; wireStart = null;
  $("placedComponents")?.replaceChildren(); $("wireGroup")?.replaceChildren(); clearPinHighlights();
  setCircuitStatus("Workspace cleared.");
}
async function saveCircuit() {
  const name = $("circuitName").value.trim() || "My circuit";
  try {
    const response = await fetch("/api/circuits", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ id:currentCircuitId, name, project_name:currentProjectName, design:collectDesign() }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not save design");
    currentCircuitId = data.id; await refreshSavedCircuits(); toast("Circuit design saved.");
  } catch (error) { toast(error.message); }
}
async function refreshSavedCircuits() {
  const select = $("savedCircuits"); if (!select) return;
  try {
    const response = await fetch("/api/circuits"); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not load saved circuits");
    select.replaceChildren(new Option("Load saved design…", ""));
    (data.circuits || []).forEach(c => select.add(new Option(`${c.name} · ${c.updated_at}`, c.id)));
  } catch (error) { setCircuitStatus(error.message, true); }
}
async function loadCircuit() {
  const id = $("savedCircuits").value; if (!id) { toast("Choose a saved design first."); return; }
  try {
    const response = await fetch(`/api/circuits/${encodeURIComponent(id)}`); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not load design");
    clearWorkspace(); currentCircuitId = data.id; currentProjectName = data.project_name || ""; $("circuitName").value = data.name || "My circuit";
    (data.design.components || []).forEach(c => createPlacedComponent(c, c.x, c.y, c));
    workspaceWires = data.design.wires || []; boardZoom = data.design.zoom || 1; boardPan = data.design.pan || {x:0,y:0}; redrawWires();
    setCircuitStatus(`Loaded “${data.name}”.`);
  } catch (error) { toast(error.message); }
}
function exportCircuit() {
  const blob = new Blob([JSON.stringify({name:$("circuitName").value, project:currentProjectName, design:collectDesign()}, null, 2)], {type:"application/json"});
  const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `${($("circuitName").value || "electroguide-circuit").replace(/[^a-z0-9-_]/gi,"-")}.json`; a.click(); URL.revokeObjectURL(url);
}
function setWireMode() {
  wireMode = !wireMode; wireStart = null; clearPinHighlights();
  $("wireModeButton").classList.toggle("active", wireMode);
  $("wireModeButton").textContent = wireMode ? "Cancel wire mode" : "Connect wires";
  setCircuitStatus(wireMode ? "Wire mode active: click a source pin, then a destination pin." : "Wire mode disabled.");
}

$("wireModeButton")?.addEventListener("click", setWireMode);
$("clearWorkspace")?.addEventListener("click", () => { if (confirm("Clear all components and wires from this workspace?")) clearWorkspace(); });
$("rotateComponent")?.addEventListener("click", () => { const c = workspaceComponents.find(x => x.id === selectedComponentId); if (!c) return toast("Select a component first."); c.rotation = (c.rotation + 90) % 360; drawComponent(c); redrawWires(); });
$("deleteComponent")?.addEventListener("click", () => selectedComponentId ? removeComponent(selectedComponentId) : toast("Select a component first."));
$("validateCircuit")?.addEventListener("click", validateCircuit);
$("zoomIn")?.addEventListener("click", () => { boardZoom = Math.min(2, boardZoom + .1); applyBoardTransform(); redrawWires(); });
$("zoomOut")?.addEventListener("click", () => { boardZoom = Math.max(.5, boardZoom - .1); applyBoardTransform(); redrawWires(); });
$("saveCircuit")?.addEventListener("click", saveCircuit);
$("loadCircuit")?.addEventListener("click", loadCircuit);
$("exportCircuit")?.addEventListener("click", exportCircuit);

let spaceDown = false;
window.addEventListener("keydown", e => { if (e.code === "Space" && !["INPUT","TEXTAREA"].includes(document.activeElement.tagName)) spaceDown = true; });
window.addEventListener("keyup", e => { if (e.code === "Space") spaceDown = false; });
if (circuitBoard) circuitBoard.addEventListener("pointerdown", e => {
  if (spaceDown && !e.target.closest(".placed-component")) { panning = true; panStart = {x:e.clientX-boardPan.x,y:e.clientY-boardPan.y}; circuitBoard.setPointerCapture(e.pointerId); }
});

const originalSearchProject = searchProject;
searchProject = async function() {
  await originalSearchProject();
  if (!$("projectResults").classList.contains("hidden")) {
    currentProjectName = $("projectTitle").textContent;
    currentCircuitId = null;
    clearWorkspace();
    await refreshSavedCircuits();
    const guide = $("projectPurpose")?.textContent || "Place the listed components and connect their labelled pins.";
    $("circuitGuidance").textContent = guide;
    await generateCircuitGuide();
  }
};

async function generateCircuitGuide() {
  const host = $("circuitInstructions");
  if (!host) return;
  host.replaceChildren(safeText("p", "Generating a proposed placement and wiring guide…"));
  try {
    const response = await fetch("/api/circuit-guide", {
      method: "POST", headers: {"Content-Type":"application/json"},
      body: JSON.stringify({project_name: currentProjectName, components: currentProjectComponents})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "AI guide unavailable");
    host.replaceChildren();
    const addSection = (heading, items, formatter) => {
      if (!Array.isArray(items) || !items.length) return;
      host.appendChild(safeText("h4", heading));
      const list = document.createElement("ol");
      items.forEach(item => { const li = document.createElement("li"); li.textContent = formatter(item); list.appendChild(li); });
      host.appendChild(list);
    };
    addSection("Suggested component placement", data.placement_steps, x => String(x));
    addSection("Proposed wiring plan", data.wiring_steps, w => `${w.from_component || "Component"} (${w.from_pin || "pin to verify"}) → ${w.to_component || "Component"} (${w.to_pin || "pin to verify"}) · ${w.wire_color || "wire colour not specified"}. ${w.explanation || ""}`);
    addSection("Warnings", data.warnings, x => String(x));
    host.appendChild(safeText("p", data.verification_note || "AI-generated guidance is unverified. Check datasheets before powering the circuit."));
  } catch (error) {
    host.replaceChildren(safeText("p", `${error.message} You can still use the workspace manually and ask the AI assistant for help.`));
  }
}

loadCatalogue();

(() => {
  const frame = $("fullCircuitSimulator");
  const status = $("simulatorFrameStatus");
  if (!frame || !status) return;
  frame.addEventListener("load", () => {
    status.textContent = "Simulator page loaded. If the workspace is blank or reports a blocked connection, open it in a new tab below.";
    status.style.background = "rgba(15,23,42,.82)";
    status.style.color = "#fff";
    status.style.inset = "auto 12px 12px 12px";
    status.style.padding = "8px 12px";
    status.style.borderRadius = "8px";
    status.style.pointerEvents = "none";
    status.style.display = "block";
    status.style.textAlign = "left";
    status.style.fontSize = "10px";
  });
})();
