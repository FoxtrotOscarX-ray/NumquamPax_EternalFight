import OBR, { buildImage } from "@owlbear-rodeo/sdk";
import "./style.css";

const EXT = "com.mcnp.combat-effects";
const META = `${EXT}/metadata`;
const $ = (id) => document.getElementById(id);

let selected = [];
let attacker = null;
let target = null;
let bleedTimer = null;
let bloodData = null;
let attackData = null;
let weaponData = null;

function say(message) { $("status").textContent = message; }
function tokenOnly(items) {
  return items.find((item) => item.type === "IMAGE" && item.layer === "CHARACTER") || null;
}
async function refreshSelection() {
  const ids = await OBR.player.getSelection();
  selected = ids?.length ? await OBR.scene.items.getItems(ids) : [];
  const token = tokenOnly(selected);
  say(token ? `Выбран токен: ${token.name || token.id.slice(0, 8)}` : "Выбери токен на сцене Owlbear Rodeo.");
  return token;
}
function updateLabels() {
  $("attackerLabel").textContent = `Атакующий: ${attacker?.name || "не выбран"}`;
  $("targetLabel").textContent = `Цель: ${target?.name || "не выбрана"}`;
}
async function fileToData(file) {
  if (!file) return null;
  if (file.size > 2_500_000) throw new Error("Файл больше 2,5 МБ. Уменьши изображение для надёжной синхронизации.");
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Не удалось прочитать файл."));
    reader.readAsDataURL(file);
  });
}
async function imageDimensions(dataUrl) {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  return { width: image.naturalWidth, height: image.naturalHeight };
}
function makeImage(dataUrl, width, height, position, options = {}) {
  const mime = dataUrl.slice(5, dataUrl.indexOf(";"));
  const grid = { dpi: 150, offset: { x: width / 2, y: height / 2 } };
  return buildImage({ url: dataUrl, width, height, mime }, grid)
    .name(options.name || "MCNP Combat Effect")
    .position(position)
    .layer(options.layer || "ATTACHMENT")
    .scale({ x: options.scale ?? 1, y: options.scale ?? 1 })
    .rotation(options.rotation || 0)
    .visible(true)
    .locked(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .attachedTo(options.attachedTo || undefined)
    .metadata({ [META]: { kind: options.kind || "effect", owner: OBR.player.id } })
    .build();
}
async function addAttachedSprite(dataUrl, token, options = {}) {
  const { width, height } = await imageDimensions(dataUrl);
  const position = {
    x: token.position.x + (Number(options.offsetX) || 0),
    y: token.position.y + (Number(options.offsetY) || 0)
  };
  const item = makeImage(dataUrl, width, height, position, {
    attachedTo: token.id,
    scale: Number(options.scale) || 1,
    rotation: Number(options.rotation) || 0,
    kind: options.kind,
    name: options.name
  });
  await OBR.scene.items.addItems([item]);
}
async function getSelectedToken() {
  const token = await refreshSelection();
  if (!token) throw new Error("Сначала выбери токен-персонажа на сцене.");
  return token;
}
async function attachWeapon() {
  if (!weaponData) throw new Error("Сначала загрузи изображение оружия.");
  const token = await getSelectedToken();
  await addAttachedSprite(weaponData, token, {
    scale: $("weaponScale").value,
    rotation: $("weaponRotation").value,
    offsetX: $("weaponX").value,
    offsetY: $("weaponY").value,
    kind: "weapon",
    name: "MCNP · weapon"
  });
  say("Оружие прикреплено к токену.");
}
async function removeWeapon() {
  const token = await getSelectedToken();
  const attachments = await OBR.scene.items.getItemAttachments([token.id]);
  const ids = attachments
    .filter((item) => item.attachedTo === token.id && item.metadata?.[META]?.kind === "weapon")
    .map((item) => item.id);
  if (ids.length) await OBR.scene.items.deleteItems(ids);
  say(ids.length ? "Оружие убрано." : "На этом токене нет оружия MCNP.");
}
async function addBlood(kind = "wound") {
  if (!bloodData) throw new Error("Сначала загрузи спрайт крови.");
  const token = await getSelectedToken();
  await addAttachedSprite(bloodData, token, {
    scale: $("bloodScale").value,
    offsetY: 10,
    kind,
    name: kind === "bleed" ? "MCNP · bleeding" : "MCNP · wound"
  });
}
async function stopBleeding() {
  if (bleedTimer) clearInterval(bleedTimer);
  bleedTimer = null;
  say("Повторное появление крови остановлено. Уже созданные следы остались на сцене.");
}
async function startBleeding() {
  if (!bloodData) throw new Error("Сначала загрузи спрайт крови.");
  await stopBleeding();
  const interval = Math.max(250, Number($("bleedInterval").value) || 1800);
  await addBlood("bleed");
  bleedTimer = setInterval(() => {
    addBlood("bleed").catch((error) => { say(error.message); stopBleeding(); });
  }, interval);
  say(`Кровотечение включено: новый след каждые ${interval} мс. Не закрывай панель расширения.`);
}
async function animateAttack(mode) {
  if (!attacker || !target) throw new Error("Назначь атакующего и цель отдельными кнопками.");
  if (!attackData) throw new Error("Сначала загрузи спрайт снаряда или удара.");
  const { width, height } = await imageDimensions(attackData);
  const from = attacker.position;
  const to = target.position;
  const angle = Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI;
  const scale = Number($("attackScale").value) || 0.45;
  const duration = Math.max(100, Number($("attackDuration").value) || 650);
  const start = mode === "melee"
    ? { x: from.x + (to.x - from.x) * 0.72, y: from.y + (to.y - from.y) * 0.72 }
    : { x: from.x, y: from.y };
  const finish = mode === "melee"
    ? { x: to.x, y: to.y }
    : { x: to.x, y: to.y };
  const item = makeImage(attackData, width, height, start, {
    scale, rotation: angle, kind: mode, name: mode === "melee" ? "MCNP · melee" : "MCNP · projectile"
  });
  await OBR.scene.items.addItems([item]);
  const started = performance.now();
  const step = async (now) => {
    const t = Math.min(1, (now - started) / duration);
    const ease = mode === "melee" ? (t < 0.5 ? t * 1.7 : 0.85 + (t - 0.5) * 0.3) : t;
    await OBR.scene.items.updateItems([item.id], (items) => {
      const current = items[0];
      current.position = {
        x: start.x + (finish.x - start.x) * ease,
        y: start.y + (finish.y - start.y) * ease
      };
      if (mode === "melee") current.rotation = angle + Math.sin(t * Math.PI) * 65;
    });
    if (t < 1) requestAnimationFrame(step);
    else window.setTimeout(() => OBR.scene.items.deleteItems([item.id]).catch(() => {}), 250);
  };
  requestAnimationFrame(step);
  say(mode === "melee" ? "Анимация рукопашного удара запущена." : "Снаряд отправлен к цели.");
}
async function run(action) {
  try { await action(); }
  catch (error) { console.error(error); say(error.message || "Произошла ошибка."); }
}

$("refresh").addEventListener("click", () => run(refreshSelection));
$("setAttacker").addEventListener("click", () => run(async () => {
  attacker = await getSelectedToken(); updateLabels(); say("Атакующий назначен.");
}));
$("setTarget").addEventListener("click", () => run(async () => {
  target = await getSelectedToken();
  if (attacker?.id === target.id) { target = null; updateLabels(); throw new Error("Цель не может совпадать с атакующим."); }
  updateLabels(); say("Цель назначена.");
}));
$("weaponFile").addEventListener("change", (e) => run(async () => {
  weaponData = await fileToData(e.target.files?.[0]); say("Спрайт оружия загружен.");
}));
$("attackFile").addEventListener("change", (e) => run(async () => {
  attackData = await fileToData(e.target.files?.[0]); say("Спрайт атаки загружен.");
}));
$("bloodFile").addEventListener("change", (e) => run(async () => {
  bloodData = await fileToData(e.target.files?.[0]); say("Спрайт крови загружен.");
}));
$("attachWeapon").addEventListener("click", () => run(attachWeapon));
$("removeWeapon").addEventListener("click", () => run(removeWeapon));
$("shoot").addEventListener("click", () => run(() => animateAttack("projectile")));
$("melee").addEventListener("click", () => run(() => animateAttack("melee")));
$("wound").addEventListener("click", () => run(() => addBlood("wound")));
$("startBleed").addEventListener("click", () => run(startBleeding));
$("stopBleed").addEventListener("click", () => run(stopBleeding));

OBR.onReady(async () => {
  say("Подключено к Owlbear Rodeo. Выбери токен на сцене.");
  await refreshSelection();
  OBR.player.onChange(() => refreshSelection().catch(() => {}));
});
