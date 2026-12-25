"use strict";

const $ = selector => document.querySelector(selector);
const root = document.documentElement;
const arabic = new URLSearchParams(location.search).get("lang") === "ar";
const t = (en, ar) => arabic ? ar : en;
const assets = "../docs/assets/";
const orders = [
  { day: 1, region: "west", city: t("Jeddah", "جدة"), channel: "web", buyer: "B1", gross: 100, refund: 10, discount: 5 },
  { day: 2, region: "east", city: t("Khobar", "الخبر"), channel: "shop", buyer: "B2", gross: 100, refund: 0, discount: 5 },
  { day: 3, region: "west", city: t("Jeddah", "جدة"), channel: "shop", buyer: "B1", gross: 150, refund: 20, discount: 10 },
  { day: 4, region: "west", city: t("Taif", "الطائف"), channel: "web", buyer: "B3", gross: 100, refund: 0, discount: 0 },
];
const channelNames = { web: t("Web", "الموقع"), shop: t("Shop", "المتجر") };
const phone = matchMedia("(max-width: 520px)");

let selected = orders[2];
let net = false;

function amount(row) {
  return net ? row.gross - row.refund - row.discount : row.gross;
}

function money(value) {
  return value + t(" SAR", " ريال");
}

function translate() {
  if (arabic) {
    root.lang = "ar";
    root.dir = "rtl";
    document.title = "مِجهَر (MijaScope) — لوحات تفاعلية مفتوحة المصدر على خادمك";
    $('meta[name="description"]').content = "استكشف بياناتك من خلال لوحات مِجهَر التفاعلية على خادمك بصلاحية القراءة فقط. جرّب مثال المبيعات بالعربية في متصفحك.";
    for (const node of document.querySelectorAll("[data-ar]")) node.textContent = node.dataset.ar;
    for (const node of document.querySelectorAll("[data-doc]")) {
      node.href = "https://github.com/XJOC/mijhar/blob/main/" + node.dataset.doc;
    }
    $("#measure").setAttribute("aria-label", "مقياس المبيعات");
    $("#menu").setAttribute("aria-label", "القائمة");
    $("#points").setAttribute("aria-label", "الطلبات التجريبية");
    $("#preview").alt = "افتح لوحة المبيعات اليومية حسب المدينة بحجمها الكامل";
    const link = $("#language");
    link.lang = link.hreflang = "en";
    link.textContent = "English";
    link.href = "?lang=en";
  }
  const refreshLink = () => { $("#language").hash = location.hash; };
  addEventListener("hashchange", refreshLink);
  refreshLink();
}

function preview() {
  const suffix = t("", "-ar") + "-" + root.dataset.theme + ".png";
  const mobile = assets + "mobile" + suffix;
  const desktop = assets + "dashboard" + suffix;
  $("source").srcset = mobile;
  $("#preview").src = desktop;
  $("#full").href = phone.matches ? mobile : desktop;
}

function theme(mode) {
  root.dataset.theme = mode;
  const label = mode === "dark" ? t("Switch to light mode", "تفعيل الوضع الفاتح")
    : t("Switch to dark mode", "تفعيل الوضع الداكن");
  $("#theme").title = label;
  $("#theme").setAttribute("aria-label", label);
  preview();
  root.dispatchEvent(new Event("palette"));
}

function node(tag, value) {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
}

function dayLabel(day) {
  return t("Apr " + day, day + " أبريل");
}

function selectOrder(row) {
  selected = row;
  for (const button of $("#points").children) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.day) === row?.day));
  }
  $("#reading").hidden = !row;
  if (row) {
    const place = row.city + " · " + dayLabel(row.day);
    const price = (net ? t("Net ", "الصافي ") : "") + money(amount(row));
    $("#place").textContent = place;
    $("#price").textContent = price;
    $("#reading").setAttribute("aria-label", t("View order, ", "عرض الطلب، ") + place + t(", ", "، ") + price);
    $("tr[aria-current]")?.removeAttribute("aria-current");
    $('tbody tr[data-day="' + row.day + '"]').setAttribute("aria-current", "true");
    $("#columns .selected")?.classList.remove("selected");
    $("#columns").children[row.day - 1].classList.add("selected");
    $("#dates [aria-current]")?.removeAttribute("aria-current");
    $("#dates").children[row.day - 1].setAttribute("aria-current", "true");
  }
  root.dispatchEvent(new CustomEvent("focus-order", { detail: row?.day }));
}

function points(rows) {
  $("#points").replaceChildren();
  $("#gesture").hidden = rows.length < 2;
  for (const row of rows) {
    const point = document.createElement("button");
    point.dataset.day = row.day;
    point.title = [row.city, dayLabel(row.day), money(amount(row))].join(" · ");
    point.setAttribute("aria-label", point.title);
    point.onclick = () => selectOrder(row);
    $("#points").append(point);
  }
  selectOrder(rows.includes(selected) ? selected : rows[0]);
}

function salesChart(rows) {
  const days = orders.map(order => rows.includes(order) ? amount(order) : 0);
  const max = Math.max(...days);
  $("#columns").replaceChildren();
  $("#dates").replaceChildren();
  days.forEach((amount, i) => {
    const bar = document.createElement("div");
    bar.style.height = (amount / max * 100) + "%";
    const date = dayLabel(i + 1);
    const label = date + " · " + amount + t(" SAR", " ريال");
    bar.title = label;
    const tick = node("li", date);
    tick.setAttribute("aria-label", label);
    $("#columns").append(bar);
    $("#dates").append(tick);
  });
}

function buyerChart(rows, total) {
  const breakdown = $("#breakdown");
  breakdown.replaceChildren();
  for (const [channel, name] of Object.entries(channelNames)) {
    const group = rows.filter(row => row.channel === channel);
    const count = new Set(group.map(row => row.buyer)).size;
    const track = document.createElement("span");
    track.className = "track";
    const bar = document.createElement("span");
    bar.style.width = count / total * 100 + "%";
    track.append(bar);
    breakdown.append(node("span", name), track, node("b", count));
  }
}

function calculation(rows, sum) {
  const total = key => rows.reduce((value, row) => value + row[key], 0);
  return t(
    "Gross sales " + total("gross") + " − refunds " + total("refund") + " − discounts " + total("discount") + " = " + money(sum) + " net.",
    "الإجمالي " + total("gross") + " ناقص " + total("refund") + " للمرتجعات و" + total("discount") + " للخصومات. الصافي " + money(sum) + "."
  );
}

function render(rows) {
  const total = new Set(rows.map(row => row.buyer)).size;
  const sum = rows.reduce((acc, row) => acc + amount(row), 0);
  $("#sales").textContent = sum;
  $("#count").textContent = rows.length;
  $("#buyers").textContent = total;
  salesChart(rows);
  buyerChart(rows, total);
  const body = $("tbody");
  body.replaceChildren();
  for (const row of rows) {
    const tr = body.insertRow();
    tr.dataset.day = row.day;
    for (const field of [row.day, row.buyer, row.city, channelNames[row.channel], amount(row)]) {
      tr.insertCell().textContent = field;
    }
  }
  const message = net ? calculation(rows, sum) : total < rows.length
    ? t("Buyer B1 shopped online and in store. Both orders count toward sales, but B1 counts as one buyer.",
      "اشترى B1 عبر الموقع وفي المتجر. يدخل الطلبان في إجمالي المبيعات ويُحسب المشتري مرة واحدة.")
    : t("Each order here has a different buyer. Select West and all channels to find a repeat buyer.",
      "لكل طلب هنا مشترٍ مختلف. اختر المنطقة الغربية وكل القنوات لتجد مشتريًا تكرّر في الطلبات.");
  const summary = node("span", t(
    rows.length + (rows.length === 1 ? " order · " : " orders · ")
      + total + (total === 1 ? " unique buyer · " : " unique buyers · ") + sum + " SAR. ",
    "الطلبات " + rows.length + "، المشترون " + total + "، المبيعات " + sum + " ريال. "
  ));
  summary.className = "summary";
  $("#explanation").replaceChildren(summary, message);
}

function show(state) {
  if (state !== "results") points([]);
  for (const id of ["loading", "results", "empty", "error"]) {
    $("#" + id).hidden = state !== id;
  }
}

function update() {
  const region = $("#region").value;
  const channel = $("#channel").value;
  const rows = orders.filter(row => (!region || region === row.region) && (!channel || channel === row.channel));
  if (!rows.length) return show("empty");
  try {
    render(rows);
    points(rows);
    show("results");
  } catch {
    show("error");
  }
}

function toggleRecords() {
  const button = $(".details");
  const open = $("#records").hidden;
  $("#records").hidden = !open;
  button.setAttribute("aria-expanded", String(open));
  button.querySelector("span").textContent = open ? t("Hide orders", "إخفاء الطلبات") : t("View orders", "عرض الطلبات");
}

async function copyCommand() {
  const code = $("code");
  try {
    await navigator.clipboard.writeText(code.textContent);
    $("#notice").textContent = t("Command copied.", "نُسخ الأمر.");
  } catch {
    const range = document.createRange();
    range.selectNodeContents(code);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    $("#notice").textContent = t("Copy the selected command manually.", "انسخ الأمر المحدّد يدويًا.");
  }
}

function menu(open) {
  $("#menu").setAttribute("aria-expanded", String(open));
}

translate();
for (const [index, button] of Array.from($("#measure").children).entries()) {
  button.onclick = () => {
    if (net === (index === 1)) return;
    net = index === 1;
    for (const item of $("#measure").children) item.setAttribute("aria-pressed", String(item === button));
    $("#sales-title").textContent = net ? t("Net sales", "صافي المبيعات") : t("Gross sales", "إجمالي المبيعات");
    $("#unit").textContent = net ? t("Net (SAR)", "الصافي بالريال") : t("SAR", "ريال");
    update();
  };
}
$("#menu").onclick = () => menu($("#menu").getAttribute("aria-expanded") !== "true");
$("#navigation").onclick = () => menu(false);
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && $("#menu").getAttribute("aria-expanded") === "true") {
    menu(false);
    $("#menu").focus();
  }
});
$("#reading").onclick = () => {
  if ($("#records").hidden) toggleRecords();
  const records = $("#records");
  const board = $("#demo");
  records.focus({ preventScroll: true });
  const destination = board.offsetHeight <= innerHeight ? board : records;
  destination.scrollIntoView({ block: "center" });
};
root.classList.remove("no-script");
$("#theme").onclick = () => {
  const mode = root.dataset.theme === "dark" ? "light" : "dark";
  theme(mode);
  try { localStorage.setItem("theme", mode); } catch { /* Storage is optional. */ }
};
phone.addEventListener("change", preview);
$("#region").onchange = $("#channel").onchange = update;
$("#copy").onclick = copyCommand;
$(".details").onclick = toggleRecords;
$("#reset").onclick = () => {
  $("#region").value = $("#channel").value = "";
  update();
  $("#region").focus();
};
$("#retry").onclick = () => {
  update();
  if ($("#error").hidden) $("#region").focus();
};
let initial = "dark";
try { initial = localStorage.getItem("theme") === "light" ? "light" : "dark"; } catch { /* Use the default. */ }
theme(initial);
update();
