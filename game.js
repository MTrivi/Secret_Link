const TOTAL_CARDS = 24;
const ALLOWED_TARGET_COUNTS = [9, 12, 15];
const MAX_TURNS = 4;

// Turno normale: 1 parola, solo lettere, max 8 caratteri, niente spazi né apostrofi
const SINGLE_WORD_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ]{1,8}$/;

// Turno con bonus (dopo turno perfetto): fino a 2 parole (o max 16 caratteri con spazi), niente apostrofi
const DOUBLE_HINT_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ]+(?:\s+[A-Za-zÀ-ÖØ-öø-ÿ]+)?$/;

const KIND_LABELS = {
  target: "Obiettivo",
  blue: "Blu",
  red: "Rosso",
  neutral: "Neutro",
  trap: "Trappola"
};

const LEVEL_LABELS = {
  9: "Normale",
  12: "Difficile",
  15: "Impossibile"
};

const INVITE_CODE = "test2026"; // Cambia questo codice per i tuoi tester

function setRulesModalOpen(isOpen) {
  const modal = document.getElementById("rules-modal");
  if (!modal) return;
  modal.classList.toggle("hidden", !isOpen);
}

class Card {
  constructor(text, kind, id) {
    this.text = text;
    this.kind = kind; // "target" | "blue" | "red" | "neutral" | "trap"
    this.id = id;
    this.revealed = false;
  }
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getSelectedTargetCount() {
  const selectEl = document.getElementById("level-select");
  const parsed = selectEl ? parseInt(selectEl.value, 10) : 9;
  return ALLOWED_TARGET_COUNTS.includes(parsed) ? parsed : 9;
}

function getSelectedMode() {
  const modeSelect = document.getElementById("mode-select");
  return modeSelect && modeSelect.value === "teams" ? "teams" : "classic";
}

function validateHintText(raw, hasDoubleHint) {
  const value = raw.trim().replace(/\s+/g, " ");
  if (!value) return "Inserisci un indizio.";
  if (/['’]/.test(value)) return "L'indizio non può contenere apostrofi.";

  if (!hasDoubleHint) {
    if (/\s/.test(value)) return "In questo turno l'indizio deve essere 1 sola parola, senza spazi.";
    if (value.length > 8) return "In questo turno l'indizio può avere al massimo 8 lettere.";
    if (!SINGLE_WORD_REGEX.test(value)) return "Usa solo lettere (1 parola, massimo 8 lettere).";
    return null;
  }

  if (value.length > 16) return "Con il doppio indizio puoi usare al massimo 16 caratteri (spazio incluso).";
  if (!DOUBLE_HINT_REGEX.test(value)) return "Puoi scrivere al massimo 2 parole (solo lettere e uno spazio, massimo 16 caratteri).";
  return null;
}

function ensureLogContainer() {
  let logEl = document.getElementById("game-log");
  if (!logEl) {
    logEl = document.createElement("section");
    logEl.id = "game-log";
    logEl.className = "banner";
    logEl.style.marginTop = "12px";
    const bannerEl = document.getElementById("banner");
    if (bannerEl && bannerEl.parentNode) {
      bannerEl.parentNode.insertBefore(logEl, bannerEl.nextSibling);
    } else {
      document.body.appendChild(logEl);
    }
  }
  return logEl;
}

let cachedWords = [];
let selectedGoal = 9;

let game = {
  cards: [],
  turn: 1,
  targetGoal: 9,
  foundTargets: 0,
  phase: "active",
  mode: "classic",
  activeTeam: "blue",
  scores: { blue: 0, red: 0 },
  teamDoubleHint: { blue: false, red: false },
  hint: null,
  hintNum: 0,
  doubleHintActive: false,
  selectedIds: [],
  masterView: false,
  message: "Caricamento parole...",
  history: []
};

function initGame(wordPool, goalCount = selectedGoal) {
  selectedGoal = ALLOWED_TARGET_COUNTS.includes(goalCount) ? goalCount : 9;
  const levelName = LEVEL_LABELS[selectedGoal] || "Normale";
  const mode = getSelectedMode();

  const cleanedPool = wordPool
    .filter((w) => typeof w === "string")
    .map((w) => w.trim())
    .filter((w) => w.length > 0 && w.toLowerCase() !== "fine");

  if (cleanedPool.length < TOTAL_CARDS) {
    game.targetGoal = selectedGoal;
    game.message = `Servono almeno ${TOTAL_CARDS} parole valide in words.json (trovate: ${cleanedPool.length}).`;
    render();
    return;
  }

  const picked = shuffle(cleanedPool).slice(0, TOTAL_CARDS);
  let cards;

  if (mode === "teams") {
    const kinds = [
      ...Array(9).fill("blue"),
      ...Array(9).fill("red"),
      ...Array(2).fill("trap"),
      ...Array(4).fill("neutral")
    ];
    cards = picked.map((text, idx) => new Card(text, kinds[idx], idx));
  } else {
    cards = picked.map((text, idx) => {
      let kind = "neutral";
      if (idx < selectedGoal) kind = "target";
      else if (idx === TOTAL_CARDS - 1) kind = "trap";
      return new Card(text, kind, idx);
    });
  }

  const shuffled = shuffle(cards);
  shuffled.forEach((card, idx) => {
    card.id = idx;
  });

  const initialMessage = mode === "teams"
    ? "Modalità a squadre: imposta un indizio per il Team Blu."
    : `${levelName}: imposta un indizio per iniziare il turno.`;

  game = {
    cards: shuffled,
    turn: 1,
    targetGoal: selectedGoal,
    foundTargets: 0,
    phase: "active", // "active" | "victory" | "defeat"
    mode,
    activeTeam: "blue",
    scores: { blue: 0, red: 0 },
    teamDoubleHint: { blue: false, red: false },
    hint: null,
    hintNum: 0,
    doubleHintActive: false,
    selectedIds: [],
    masterView: false,
    message: initialMessage,
    history: []
  };

  const selectEl = document.getElementById("level-select");
  if (selectEl) selectEl.value = String(selectedGoal);

  const gridEl = document.getElementById("grid");
  if (gridEl) gridEl.classList.remove("master-view");

  const masterBtn = document.getElementById("toggle-master-btn");
  if (masterBtn) masterBtn.textContent = "Vista Master";

  render();
}

function toggleSelect(id) {
  if (game.phase !== "active") return;
  if (!game.hint) {
    game.message = "Prima inserisci un indizio.";
    render();
    return;
  }

  const card = game.cards[id];
  if (!card || card.revealed) return;

  const pos = game.selectedIds.indexOf(id);
  if (pos !== -1) {
    game.selectedIds.splice(pos, 1);
  } else {
    if (game.selectedIds.length >= game.hintNum) {
      game.message = `Puoi selezionare al massimo ${game.hintNum} parole per questo indizio.`;
      render();
      return;
    }
    game.selectedIds.push(id);
  }
  render();
}

function setHint() {
  if (game.phase !== "active") return;
  if (game.hint) {
    game.message = "Completa prima la scelta per l'indizio attivo.";
    render();
    return;
  }

  const hasDoubleHint = game.mode === "teams"
    ? game.teamDoubleHint[game.activeTeam]
    : game.doubleHintActive;

  const rawHint = document.getElementById("hint-input").value;
  const errorMsg = validateHintText(rawHint, hasDoubleHint);
  if (errorMsg) {
    game.message = errorMsg;
    render();
    return;
  }

  const remaining = game.cards.filter((c) => !c.revealed).length;
  const num = parseInt(document.getElementById("hint-num-input").value, 10);
  if (Number.isNaN(num) || num < 1 || num > remaining) {
    game.message = `Scegli un numero tra 1 e ${remaining}.`;
    render();
    return;
  }

  game.hint = rawHint.trim().replace(/\s+/g, " ");
  game.hintNum = num;
  game.selectedIds = [];
  document.getElementById("hint-input").value = "";

  const tag = hasDoubleHint ? " (doppio indizio)" : "";
  const teamPrefix = game.mode === "teams"
    ? `Team ${game.activeTeam === "blue" ? "Blu" : "Rosso"} — `
    : "";
  game.message = `${teamPrefix}Turno ${game.turn}${tag}: indizio "${game.hint}" per ${game.hintNum} parole.`;
  render();
}

function resolveTeamsGuess() {
  if (game.phase !== "active" || game.selectedIds.length === 0 || !game.hint) return;

  const team = game.activeTeam;
  const opponent = team === "blue" ? "red" : "blue";
  const teamName = team === "blue" ? "Blu" : "Rosso";
  const opponentName = opponent === "blue" ? "Blu" : "Rosso";

  const activeHint = game.hint;
  const activeHintNum = game.hintNum;
  const wasDoubleHint = game.teamDoubleHint[team];

  let ownHits = 0;
  let oppHits = 0;
  let hitTrap = false;
  let hitNeutral = false;
  const picksLog = [];

  for (const id of game.selectedIds) {
    const card = game.cards[id];
    card.revealed = true;
    picksLog.push({ text: card.text, kind: card.kind });

    if (card.kind === team) {
      game.scores[team] += 1;
      ownHits += 1;
    } else if (card.kind === opponent) {
      game.scores[opponent] += 1;
      oppHits += 1;
    } else if (card.kind === "neutral") {
      hitNeutral = true;
    } else if (card.kind === "trap") {
      hitTrap = true;
      break;
    }
  }

  game.history.push({
    turn: game.turn,
    team,
    doubleHint: wasDoubleHint,
    hint: activeHint,
    hintNum: activeHintNum,
    picks: picksLog
  });

  game.selectedIds = [];
  game.hint = null;
  game.hintNum = 0;

  if (hitTrap) {
    game.phase = "defeat";
    game.message = `Sconfitta per il Team ${teamName}: ha scoperto una carta trappola! Vince il Team ${opponentName}.`;
    render();
    return;
  }

  if (game.scores.blue >= 9 || game.scores.red >= 9) {
    game.phase = "victory";
    const winner = game.scores.blue >= 9 ? "Blu" : "Rosso";
    game.message = `Vittoria istantanea del Team ${winner}! (${game.scores.blue} a ${game.scores.red}).`;
    render();
    return;
  }

  game.teamDoubleHint[team] = !hitTrap && oppHits === 0 && !hitNeutral && ownHits === activeHintNum;

  if (team === "blue") {
    game.activeTeam = "red";
    const bonusNote = game.teamDoubleHint.red ? " Rosso ha il doppio indizio!" : "";
    game.message = `Turno ${game.turn} — Blu: +${ownHits} (avversario +${oppHits}). Ora tocca al Team Rosso.${bonusNote}`;
    render();
    return;
  }

  if (game.turn >= MAX_TURNS) {
    game.phase = "victory";
    const { blue, red } = game.scores;
    if (blue === red) {
      game.message = `Fine partita (4 turni): parità ${blue} a ${red}!`;
    } else {
      const winner = blue > red ? "Blu" : "Rosso";
      game.message = `Fine partita (4 turni): vince il Team ${winner} (${blue} a ${red})!`;
    }
    render();
    return;
  }

  game.turn += 1;
  game.activeTeam = "blue";
  const bonusNote = game.teamDoubleHint.blue ? " Blu ha il doppio indizio!" : "";
  game.message = `Turno ${game.turn} — Rosso: +${ownHits} (avversario +${oppHits}). Tocca al Team Blu.${bonusNote}`;
  render();
}

function submitGuess() {
  if (game.phase !== "active" || game.selectedIds.length === 0 || !game.hint) return;

  if (game.mode === "teams") {
    resolveTeamsGuess();
    return;
  }

  const activeHint = game.hint;
  const activeHintNum = game.hintNum;
  const wasDoubleHint = game.doubleHintActive;

  let roundHits = 0;
  let hitTrap = false;
  const picksLog = [];

  for (const id of game.selectedIds) {
    const card = game.cards[id];
    card.revealed = true;
    picksLog.push({ text: card.text, kind: card.kind });

    if (card.kind === "target") {
      roundHits += 1;
      game.foundTargets += 1;
    } else if (card.kind === "trap") {
      hitTrap = true;
      break;
    }
  }

  game.history.push({
    turn: game.turn,
    doubleHint: wasDoubleHint,
    hint: activeHint,
    hintNum: activeHintNum,
    picks: picksLog
  });

  const isPerfectRound = !hitTrap && roundHits === activeHintNum;

  game.selectedIds = [];
  game.hint = null;
  game.hintNum = 0;

  if (hitTrap) {
    game.phase = "defeat";
    game.message = "Sconfitta: hai selezionato la carta trappola.";
    render();
    return;
  }

  if (game.foundTargets >= game.targetGoal) {
    game.phase = "victory";
    game.message = `Vittoria! Hai trovato tutte le ${game.targetGoal} parole obiettivo.`;
    render();
    return;
  }

  if (game.turn >= MAX_TURNS) {
    game.phase = "defeat";
    game.message = `Turni terminati (${MAX_TURNS}/${MAX_TURNS}). Obiettivo raggiunto: ${game.foundTargets}/${game.targetGoal}.`;
    render();
    return;
  }

  game.turn += 1;
  game.doubleHintActive = isPerfectRound;

  const bonusText = game.doubleHintActive
    ? " Turno perfetto! Ora puoi scrivere un doppio indizio (2 parole, max 16 caratteri)."
    : "";
  game.message = `Turno ${game.turn} (+${roundHits} trovate, totale ${game.foundTargets}/${game.targetGoal}).${bonusText}`;
  render();
}

function renderLog() {
  const logEl = ensureLogContainer();

  if (game.history.length === 0) {
    logEl.innerHTML = "<strong>Log partita:</strong> nessuna mossa ancora effettuata.";
    return;
  }

  const isGameOver = game.phase === "victory" || game.phase === "defeat";
  const headerText = isGameOver
    ? "<strong>Log completo di fine partita</strong>"
    : "<strong>Log mosse</strong> (dettagli completi disponibili a fine partita)";

  const itemsHtml = game.history
    .map((entry) => {
      const bonusBadge = entry.doubleHint ? " [Doppio indizio]" : "";
      const teamBadge = entry.team ? ` [Team ${entry.team === "blue" ? "Blu" : "Rosso"}]` : "";
      const wordsText = entry.picks
        .map((p) => {
          const tag = isGameOver ? ` <em>(${KIND_LABELS[p.kind] || p.kind})</em>` : "";
          return `${p.text}${tag}`;
        })
        .join(", ");

      return `<li><strong>Turno ${entry.turn}${teamBadge}${bonusBadge}:</strong> Master ha scritto "<strong>${entry.hint}</strong>" (${entry.hintNum}) → Scelte: ${wordsText || "nessuna"}</li>`;
    })
    .join("");

  logEl.innerHTML = `${headerText}<ul style="margin: 8px 0 0; padding-left: 20px;">${itemsHtml}</ul>`;
}

function render() {
  const goal = game.targetGoal || selectedGoal;
  const isTeams = game.mode === "teams";

  document.getElementById("goal-subtitle").textContent = isTeams
    ? `A squadre: primo team a 9 punti vince subito, o più punti dopo ${MAX_TURNS} turni.`
    : `Trova tutte le ${goal} parole obiettivo in massimo ${MAX_TURNS} turni.`;

  document.getElementById("turn-display").textContent = `${game.turn} / ${MAX_TURNS}`;
  document.getElementById("points-display").textContent = `${game.foundTargets} / ${goal}`;

  const teamsHud = document.getElementById("teams-score-hud");
  const teamsScoreDisplay = document.getElementById("teams-score-display");
  if (teamsHud) {
    teamsHud.style.display = isTeams ? "" : "none";
  }
  if (teamsScoreDisplay) {
    teamsScoreDisplay.textContent = `Blu ${game.scores.blue} · Rosso ${game.scores.red}`;
  }

  const isDouble = isTeams
    ? game.teamDoubleHint[game.activeTeam]
    : game.doubleHintActive;

  const hintInput = document.getElementById("hint-input");
  if (hintInput) {
    hintInput.maxLength = isDouble ? 16 : 8;
    hintInput.placeholder = isDouble
      ? "Doppio indizio (2 parole, max 16 caratteri)..."
      : "Indizio (1 parola, max 8 lettere)...";
  }

  const hintNumInput = document.getElementById("hint-num-input");
  if (hintNumInput) {
    hintNumInput.max = String(isTeams ? 9 : goal);
  }

  document.getElementById("active-hint-display").textContent = game.hint
    ? `"${game.hint}" (${game.hintNum})`
    : isDouble
      ? "nessuno (doppio indizio attivo: 2 parole / max 16 caratteri)"
      : "nessuno";

  document.getElementById("selected-count").textContent = game.selectedIds.length;
  document.getElementById("submit-guess-btn").disabled =
    game.phase !== "active" || game.selectedIds.length === 0;
  document.getElementById("banner").textContent = game.message;

  const canSetNewHint = game.phase === "active" && !game.hint;
  document.getElementById("set-hint-btn").disabled = !canSetNewHint;

  const gridEl = document.getElementById("grid");
  gridEl.innerHTML = "";

  for (const card of game.cards) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tile kind-${card.kind}`;
    if (game.selectedIds.includes(card.id)) btn.classList.add("selected");
    if (card.revealed) btn.classList.add("revealed");

    btn.textContent = card.text;
    btn.disabled = card.revealed || game.phase !== "active";
    btn.addEventListener("click", () => toggleSelect(card.id));
    gridEl.appendChild(btn);
  }

  renderLog();
}

function hasValidInviteLink() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("invite") || params.get("code") || params.get("beta");
  if (code === INVITE_CODE) {
    sessionStorage.setItem("invite_ok", "1");
    return true;
  }
  return sessionStorage.getItem("invite_ok") === "1";
}

function renderInviteGate() {
  setRulesModalOpen(false);
  const pageEl = document.querySelector(".page") || document.body;
  pageEl.innerHTML = `
    <section class="hint-box" style="max-width: 440px; margin: 60px auto; text-align: center;">
      <h2 style="margin-top: 0;">Accesso in testing</h2>
      <p style="color: #565758;">Questo link non ha un codice d'invito valido. Inserisci il codice per aprire il gioco:</p>
      <div style="display: flex; gap: 8px; justify-content: center; margin-top: 12px;">
        <input id="invite-code-input" class="text-input" type="text" placeholder="Codice invito..." autocomplete="off" />
        <button id="invite-code-btn" class="btn btn-primary" type="button">Entra</button>
      </div>
      <p id="invite-error" style="color: #b91c1c; font-size: 0.9rem; margin-top: 10px;"></p>
    </section>
  `;

  document.getElementById("invite-code-btn").addEventListener("click", () => {
    const val = document.getElementById("invite-code-input").value.trim();
    if (val === INVITE_CODE) {
      sessionStorage.setItem("invite_ok", "1");
      const url = new URL(window.location.href);
      url.searchParams.set("invite", val);
      window.location.replace(url.toString());
    } else {
      document.getElementById("invite-error").textContent = "Codice non valido.";
    }
  });
}

async function startWithWords(forceReload = false) {
  if (cachedWords.length === 0 || forceReload) {
    const response = await fetch("./words.json");
    if (!response.ok) throw new Error(`Errore HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("words.json non è un array.");
    cachedWords = data;
  }
  initGame(cachedWords, getSelectedTargetCount());
}

document.getElementById("set-hint-btn").addEventListener("click", setHint);
document.getElementById("submit-guess-btn").addEventListener("click", submitGuess);

const openRulesBtn = document.getElementById("open-rules-btn");
const closeRulesBtn = document.getElementById("close-rules-btn");
const rulesModal = document.getElementById("rules-modal");

if (openRulesBtn) {
  openRulesBtn.addEventListener("click", () => setRulesModalOpen(true));
}

if (closeRulesBtn) {
  closeRulesBtn.addEventListener("click", () => setRulesModalOpen(false));
}

if (rulesModal) {
  rulesModal.addEventListener("click", (event) => {
    if (event.target === rulesModal) {
      setRulesModalOpen(false);
    }
  });
}

document.getElementById("level-select").addEventListener("change", () => {
  selectedGoal = getSelectedTargetCount();
  if (cachedWords.length > 0) {
    initGame(cachedWords, selectedGoal);
  }
});

const modeSelectEl = document.getElementById("mode-select");
if (modeSelectEl) {
  modeSelectEl.addEventListener("change", () => {
    if (cachedWords.length > 0) {
      initGame(cachedWords, getSelectedTargetCount());
    }
  });
}

document.getElementById("toggle-master-btn").addEventListener("click", () => {
  game.masterView = !game.masterView;
  document.getElementById("grid").classList.toggle("master-view", game.masterView);
  document.getElementById("toggle-master-btn").textContent = game.masterView
    ? "Vista Team"
    : "Vista Master";
});

document.getElementById("reset-game-btn").addEventListener("click", () => {
  startWithWords(false).catch((err) => console.error(err));
});

if (!hasValidInviteLink()) {
  renderInviteGate();
  setRulesModalOpen(true);
} else {
  setRulesModalOpen(true);
  startWithWords(true).catch((err) => {
    const banner = document.getElementById("banner");
    if (banner) banner.textContent = `Errore caricamento parole: ${err.message}`;
  });
}
