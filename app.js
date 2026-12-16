import OBR, { buildImage } from "https://esm.sh/@owlbear-rodeo/sdk";

const STORAGE_KEY = "obr_combat_fx_sprites_v1";
const PLUGIN_ID = "com.custom.combat.fx";

// Базовые спрайты по умолчанию (можно заменить своими)
const DEFAULT_SPRITES = {
  weapons: [
    {
      id: "w-pistol",
      name: "Пистолет",
      url: "https://em-content.zobj.net/source/google/387/pistol_1f52b.png"
    },
    {
      id: "w-sword",
      name: "Меч",
      url: "https://em-content.zobj.net/source/google/387/crossed-swords_2694-fe0f.png"
    }
  ],
  bullets: [
    {
      id: "b-spark",
      name: "Пуля / Искра",
      url: "https://em-content.zobj.net/source/google/387/high-voltage_26a1.png"
    }
  ],
  melee: [
    {
      id: "m-slash",
      name: "Удар / Всплеск",
      url: "https://em-content.zobj.net/source/google/387/collision_1f4a5.png"
    }
  ],
  blood: [
    {
      id: "bl-drop",
      name: "Кровь",
      url: "https://em-content.zobj.net/source/google/387/drop-of-blood_1fa78.png"
    }
  ]
};

const CATEGORIES = [
  { key: "weapons", label: "Оружие" },
  { key: "bullets", label: "Пули / снаряды" },
  { key: "melee", label: "Рукопашные эффекты" },
  { key: "blood", label: "Кровь / кровотечение" }
];

let sprites = loadSprites();
let selectedTokenIds = [];
const bleedingTokens = new Map(); // tokenId -> intervalId

function loadSprites() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SPRITES);
    return { ...structuredClone(DEFAULT_SPRITES), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DEFAULT_SPRITES);
  }
}

function saveSprites() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sprites));
  renderSpriteUI();
  renderSelectors();
}

function renderSpriteUI() {
  const container = document.getElementById("sprites-container");
  container.innerHTML = "";

  for (const cat of CATEGORIES) {
    const list = sprites[cat.key] || [];
    const box = document.createElement("div");
    box.className = "sprite-box";

    const title = document.createElement("div");
    title.innerHTML = `<strong>${cat.label}</strong> <span class="muted">(${list.length})</span>`;
    box.appendChild(title);

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.style.marginTop = "6px";
    fileInput.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        sprites[cat.key].push({
          id: `${cat.key}-${Date.now()}`,
          name: file.name.replace(/\.[^.]+$/, ""),
          url: String(reader.result)
        });
        saveSprites();
      };
      reader.readAsDataURL(file);
    });
    box.appendChild(fileInput);

    const urlRow = document.createElement("div");
    urlRow.className = "row";
    urlRow.style.marginTop = "6px";
    urlRow.style.marginBottom = "0";

    const urlInput = document.createElement("input");
    urlInput.type = "text";
    urlInput.placeholder = "Или вставьте URL картинки...";
    urlInput.style.flex = "1";

    const addUrlBtn = document.createElement("button");
    addUrlBtn.textContent = "+ URL";
    addUrlBtn.addEventListener("click", () => {
      const url = urlInput.value.trim();
      if (!url) return;
      sprites[cat.key].push({
        id: `${cat.key}-${Date.now()}`,
        name: `Sprite ${list.length + 1}`,
        url
      });
      urlInput.value = "";
      saveSprites();
    });

    urlRow.append(urlInput, addUrlBtn);
    box.appendChild(urlRow);

    if (list.length > 0) {
      const last = list[list.length - 1];
      const previewRow = document.createElement("div");
      previewRow.className = "row";
      previewRow.style.marginTop = "6px";
      previewRow.style.marginBottom = "0";
      previewRow.innerHTML = `
        <img class="sprite-preview" src="${last.url}" alt="${last.name}" />
        <span class="muted">Последний: ${last.name}</span>
      `;
      box.appendChild(previewRow);
    }

    container.appendChild(box);
  }
}

function renderSelectors() {
  const weaponSelect = document.getElementById("weapon-select");
  const bloodSelect = document.getElementById("blood-select");

  weaponSelect.innerHTML = (sprites.weapons || [])
    .map((w) => `<option value="${w.id}">${w.name}</option>`)
    .join("");

  bloodSelect.innerHTML = (sprites.blood || [])
    .map((b) => `<option value="${b.id}">${b.name}</option>`)
    .join("");
}

function getSelectedSprite(category, id) {
  return (sprites[category] || []).find((s) => s.id === id) || sprites[category]?.[0];
}

function makeSpriteItem({ url, x, y, width, height, rotation = 0, metadata = {} }) {
  return buildImage(
    {
      url,
      mimeType: url.startsWith("data:image/png") ? "image/png" : "image/webp"
    },
    {
      width,
      height
    }
  )
    .position({ x, y })
    .rotation(rotation)
    .layer("ATTACHMENT")
    .locked(true)
    .disableHit(true)
    .metadata({ [PLUGIN_ID]: metadata })
    .build();
}

// 1. Оружие на токене + авто-следование при перемещении токена
async function attachWeaponToToken() {
  const tokenId = selectedTokenIds[0];
  if (!tokenId) return alert("Выберите токен персонажа на поле.");

  const weapon = getSelectedSprite("weapons", document.getElementById("weapon-select").value);
  if (!weapon) return;

  const ox = Number(document.getElementById("weapon-offset-x").value || 0);
  const oy = Number(document.getElementById("weapon-offset-y").value || 0);

  const tokens = await OBR.scene.items.getItems([tokenId]);
  const token = tokens[0];
  if (!token) return;

  // Удаляем старое оружие этого токена, если было
  await removeWeaponFromToken(tokenId);

  const weaponItem = makeSpriteItem({
    url: weapon.url,
    x: token.position.x + ox,
    y: token.position.y + oy,
    width: 48,
    height: 48,
    rotation: token.rotation || 0,
    metadata: { role: "weapon", ownerId: tokenId, ox, oy }
  });

  await OBR.scene.items.addItems([weaponItem]);
}

async function removeWeaponFromToken(targetId = selectedTokenIds[0]) {
  if (!targetId) return;
  const all = await OBR.scene.items.getItems((item) => item.metadata?.[PLUGIN_ID]?.role === "weapon" && item.metadata?.[PLUGIN_ID]?.ownerId === targetId);
  if (all.length) {
    await OBR.scene.items.deleteItems(all.map((i) => i.id));
  }
}

async function syncAttachedWeapons(changedItems) {
  const movedMap = new Map(changedItems.map((i) => [i.id, i]));
  const weapons = await OBR.scene.items.getItems((item) => item.metadata?.[PLUGIN_ID]?.role === "weapon");

  const updates = [];
  for (const w of weapons) {
    const meta = w.metadata[PLUGIN_ID];
    const owner = movedMap.get(meta.ownerId);
    if (owner) {
      updates.push({
        id: w.id,
        position: { x: owner.position.x + (meta.ox || 0), y: owner.position.y + (meta.oy || 0) },
        rotation: owner.rotation || 0
      });
    }
  }

  if (updates.length) {
    await OBR.scene.items.updateItems(updates.map((u) => u.id), (items) => {
      for (const item of items) {
        const u = updates.find((x) => x.id === item.id);
        if (u) {
          item.position = u.position;
          item.rotation = u.rotation;
        }
      }
    });
  }
}

// 2. Анимация выстрела (полёт пули от токена к цели)
async function playRangedAttack() {
  const attackerId = selectedTokenIds[0];
  if (!attackerId) return alert("Выберите токен атакующего.");

  const bullet = sprites.bullets?.[0];
  if (!bullet) return alert("Добавьте спрайт пули.");

  const targetId = selectedTokenIds[1];
  const items = await OBR.scene.items.getItems(targetId ? [attackerId, targetId] : [attackerId]);
  const attacker = items.find((i) => i.id === attackerId);
  if (!attacker) return;

  const target = items.find((i) => i.id === targetId);
  const start = { ...attacker.position };
  const end = target ? { ...target.position } : { x: start.x + 260, y: start.y };

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;

  const projectile = makeSpriteItem({
    url: bullet.url,
    x: start.x,
    y: start.y,
    width: 32,
    height: 32,
    rotation: angleDeg,
    metadata: { role: "fx" }
  });

  await OBR.scene.items.addItems([projectile]);

  const steps = 10;
  const stepMs = 25;
  for (let s = 1; s <= steps; s++) {
    await new Promise((r) => setTimeout(r, stepMs));
    const t = s / steps;
    const nx = start.x + dx * t;
    const ny = start.y + dy * t;
    await OBR.scene.items.updateItems([projectile.id], (arr) => {
      if (arr[0]) arr[0].position = { x: nx, y: ny };
    });
  }

  await new Promise((r) => setTimeout(r, 80));
  await OBR.scene.items.deleteItems([projectile.id]);
}

// 3. Анимация рукопашной атаки
async function playMeleeAttack() {
  const attackerId = selectedTokenIds[0];
  if (!attackerId) return alert("Выберите токен атакующего.");

  const meleeSprite = sprites.melee?.[0];
  if (!meleeSprite) return alert("Добавьте спрайт рукопашной атаки.");

  const targetId = selectedTokenIds[1];
  const items = await OBR.scene.items.getItems(targetId ? [attackerId, targetId] : [attackerId]);
  const attacker = items.find((i) => i.id === attackerId);
  if (!attacker) return;

  const target = items.find((i) => i.id === targetId);
  const hitPos = target
    ? { x: (attacker.position.x + target.position.x) / 2, y: (attacker.position.y + target.position.y) / 2 }
    : { x: attacker.position.x + 60, y: attacker.position.y };

  const slash = makeSpriteItem({
    url: meleeSprite.url,
    x: hitPos.x,
    y: hitPos.y,
    width: 64,
    height: 64,
    metadata: { role: "fx" }
  });

  await OBR.scene.items.addItems([slash]);
  await new Promise((r) => setTimeout(r, 260));
  await OBR.scene.items.deleteItems([slash.id]);
}

// 4. Кровь при ранении и кровотечение
async function spawnBloodOnToken(tokenId, scale = 1) {
  const blood = getSelectedSprite("blood", document.getElementById("blood-select").value);
  if (!blood) return;

  const tokens = await OBR.scene.items.getItems([tokenId]);
  const token = tokens[0];
  if (!token) return;

  const jitterX = (Math.random() - 0.5) * 36;
  const jitterY = (Math.random() - 0.5) * 36;
  const size = 44 * scale;

  const drop = makeSpriteItem({
    url: blood.url,
    x: token.position.x + jitterX,
    y: token.position.y + jitterY,
    width: size,
    height: size,
    rotation: Math.random() * 360,
    metadata: { role: "blood", ownerId: tokenId }
  });

  await OBR.scene.items.addItems([drop]);
}

async function toggleBleed() {
  const tokenId = selectedTokenIds[0];
  if (!tokenId) return alert("Выберите токен для кровотечения.");

  if (bleedingTokens.has(tokenId)) {
    clearInterval(bleedingTokens.get(tokenId));
    bleedingTokens.delete(tokenId);
    document.getElementById("status").textContent = "Кровотечение остановлено.";
    return;
  }

  await spawnBloodOnToken(tokenId, 1.1);
  const timer = setInterval(() => {
    spawnBloodOnToken(tokenId, 0.9 + Math.random() * 0.4).catch(() => {});
  }, 1800);

  bleedingTokens.set(tokenId, timer);
  document.getElementById("status").textContent = "Кровотечение активно (каждые 1.8 сек).";
}

async function clearBlood() {
  const bloodItems = await OBR.scene.items.getItems((item) => item.metadata?.[PLUGIN_ID]?.role === "blood");
  if (bloodItems.length) {
    await OBR.scene.items.deleteItems(bloodItems.map((i) => i.id));
  }
}

OBR.onReady(async () => {
  document.getElementById("status").textContent = "Подключено к Owlbear Rodeo";
  renderSpriteUI();
  renderSelectors();

  selectedTokenIds = await OBR.player.getSelection();
  OBR.player.onChange((player) => {
    selectedTokenIds = player.selection || [];
  });

  OBR.scene.items.onChange((items) => {
    syncAttachedWeapons(items).catch(() => {});
  });

  document.getElementById("attach-weapon-btn").addEventListener("click", attachWeaponToToken);
  document.getElementById("remove-weapon-btn").addEventListener("click", () => removeWeaponFromToken());
  document.getElementById("ranged-btn").addEventListener("click", playRangedAttack);
  document.getElementById("melee-btn").addEventListener("click", playMeleeAttack);
  document.getElementById("wound-btn").addEventListener("click", async () => {
    if (!selectedTokenIds[0]) return alert("Выберите токен.");
    await spawnBloodOnToken(selectedTokenIds[0], 1.25);
  });
  document.getElementById("toggle-bleed-btn").addEventListener("click", toggleBleed);
  document.getElementById("clear-blood-btn").addEventListener("click", clearBlood);
});