const TOTAL_CARDS = 24;
const MAX_TURNS = 4;

const COOP_LEVELS = [9, 11, 13, 15];
const TEAMS_LEVELS = [9, 11];

const SINGLE_WORD_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9]{1,8}$/;
const DOUBLE_HINT_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ0-9]+(?:\s+[A-Za-zÀ-ÖØ-öø-ÿ0-9]+)?$/;

const KIND_LABELS = {
  target: "Obiettivo",
  blue: "Blu",
  red: "Rosso",
  neutral: "Neutro",
  trap: "Trappola"
};

const COOP_LEVEL_LABELS = {
  9: "Veloce",
  11: "Normale",
  13: "Difficile",
  15: "Impossibile"
};

const TEAMS_LEVEL_LABELS = {
  9: "Veloce",
  11: "Normale"
};

const INVITE_CODE = "test2026";

function setRulesModalOpen(isOpen) {
  const modal = document.getElementById("rules-modal");
  if (!modal) return;
  modal.classList.toggle("hidden", !isOpen);
}

class Card {
  constructor(text, kind, id) {
    this.text = text;
    this.kind = kind;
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

function normalizeMode(rawMode) {
  return rawMode === "teams" ? "teams" : "coop";
}

function normalizeLevel(mode, rawLevel) {
  const parsed = parseInt(rawLevel, 10);
  if (mode === "teams") {
    return TEAMS_LEVELS.includes(parsed) ? parsed : 9;
  }
  return COOP_LEVELS.includes(parsed) ? parsed : 9;
}

function getSelectedMode() {
  const el = document.getElementById("mode-select");
  return normalizeMode(el ? el.value : "coop");
}

function getSelectedLevel(mode = getSelectedMode()) {
  const el = document.getElementById("level-select");
  return normalizeLevel(mode, el ? el.value : 9);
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
  if (!DOUBLE_HINT_REGEX.test(value)) return "Puoi scrivere al massimo 2 parole (solo lettere e uno spazio, max 16).";
  return null;
}

/**
 * Estrae parole da un formato ad urne ({ meta, urns }) con fallback su array piatto.
 * Deduplica case-insensitive, esclude "FINE" e completa da un pool residuo se un'urna è corta.
 */
function pickWordsFromSource(source, count = TOTAL_CARDS) {
  const seen = new Set();
  const clean = (w) => (typeof w === "string" ? w.trim() : "");
  const valid = (w) => w.length > 0 && w.toLowerCase() !== "fine";

  if (Array.isArray(source)) {
    const pool = source.map(clean).filter((w) => valid(w) && !seen.has(w.toLowerCase()));
    pool.forEach((w) => seen.add(w.toLowerCase()));
    return { picked: shuffle(pool).slice(0, count), totalValid: pool.length };
  }

  if (source && typeof source === "object" && source.urns && typeof source.urns === "object") {
    const urnEntries = Object.entries(source.urns);
    const quota = (source.meta && Number.isInteger(source.meta.defaultQuotaPerUrn) && source.meta.defaultQuotaPerUrn > 0)
      ? source.meta.defaultQuotaPerUrn
      : Math.max(1, Math.floor(count / Math.max(1, urnEntries.length)));

    const picked = [];
    const leftovers = [];

    for (const [, list] of urnEntries) {
      if (!Array.isArray(list)) continue;
      const items = shuffle(
        list
          .map(clean)
          .filter((w) => {
            const key = w.toLowerCase();
            if (!valid(w) || seen.has(key)) return false;
            seen.add(key);
            return true;
          })
      );
      picked.push(...items.slice(0, quota));
      leftovers.push(...items.slice(quota));
    }

    if (picked.length < count) {
      const needed = count - picked.length;
      picked.push(...shuffle(leftovers).slice(0, needed));
    }

    const totalValid = seen.size;
    return { picked: shuffle(picked).slice(0, count), totalValid };
  }

  return { picked: [], totalValid: 0 };
}

function buildDeck(mode, level, pickedWords) {
  if (mode === "teams") {
    const isEleven = level === 11;
    const kinds = isEleven
      ? [...Array(11).fill("blue"), ...Array(11).fill("red"), ...Array(2).fill("trap")]
      : [...Array(9).fill("blue"), ...Array(9).fill("red"), ...Array(4).fill("neutral"), ...Array(2).fill("trap")];
    return pickedWords.map((text, idx) => new Card(text, kinds[idx], idx));
  }

  return pickedWords.map((text, idx) => {
    let kind = "neutral";
    if (idx < level) kind = "target";
    else if (idx === TOTAL_CARDS - 1) kind = "trap";
    return new Card(text, kind, idx);
  });
}

function getActiveCarryover(state) {
  if (state.mode === "teams") {
    return state.teamCarryover[state.activeTeam] || 0;
  }
  return state.carryover || 0;
}

function getMaxSelectableForHint(state) {
  const carry = state.hint ? state.hintCarryoverAtIssue : getActiveCarryover(state);
  return state.hintNum + carry;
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

let cachedWordSource = null;

function createInitialState(mode = "coop", level = 9) {
  const safeMode = normalizeMode(mode);
  const safeLevel = normalizeLevel(safeMode, level);
  return {
    cards: [],
    turn: 1,
    targetGoal: safeLevel,
    teamGoal: safeMode === "teams" ? safeLevel : 9,
    foundTargets: 0,
    phase: "active",
    mode: safeMode,
    activeTeam: "blue",
    scores: { blue: 0, red: 0 },
    carryover: 0,
    teamCarryover: { blue: 0, red: 0 },
    doubleHintActive: false,
    teamDoubleHint: { blue: false, red: false },
    hint: null,
    hintNum: 0,
    hintCarryoverAtIssue: 0,
    hintError: null,
    selectedIds: [],
    masterView: false,
    message: "Caricamento parole...",
    history: []
  };
}

let game = createInitialState();

function initGame(wordSource, level = game.targetGoal, mode = game.mode) {
  const safeMode = normalizeMode(mode);
  const safeLevel = normalizeLevel(safeMode, level);
  const { picked, totalValid } = pickWordsFromSource(wordSource, TOTAL_CARDS);

  if (totalValid < TOTAL_CARDS || picked.length < TOTAL_CARDS) {
    game = {
      ...createInitialState(safeMode, safeLevel),
      message: `Servono almeno ${TOTAL_CARDS} parole valide in words.json (trovate: ${totalValid}).`
    };
    render();
    return;
  }

  const deck = buildDeck(safeMode, safeLevel, picked);
  const shuffled = shuffle(deck);
  shuffled.forEach((card, idx) => {
    card.id = idx;
  });

  const levelName = safeMode === "teams"
    ? (TEAMS_LEVEL_LABELS[safeLevel] || "Veloce")
    : (COOP_LEVEL_LABELS[safeLevel] || "Veloce");

  game = {
    ...createInitialState(safeMode, safeLevel),
    cards: shuffled,
    message: safeMode === "teams"
      ? `A squadre (${levelName}, traguardo ${safeLevel}): imposta un indizio per il Team Blu.`
      : `Co-op (${levelName}, ${safeLevel} obiettivi): imposta un indizio per iniziare.`
  };

  render();
}

/**
 * Strato di transizione predisposto per future stanze online (1.0).
 * In beta viene eseguito in locale; in futuro potrà essere instradato via rete.
 */
function applyAction(state, action) {
  switch (action.type) {
    case "SET_HINT": {
      if (state.phase !== "active") return state;
      if (state.hint) {
        return { ...state, hintError: "Completa prima la scelta per l'indizio attivo." };
      }

      const isTeams = state.mode === "teams";
      const hasDouble = isTeams ? state.teamDoubleHint[state.activeTeam] : state.doubleHintActive;
      const err = validateHintText(action.rawHint || "", hasDouble);
      if (err) {
        return { ...state, hintError: err };
      }

      const remaining = state.cards.filter((c) => !c.revealed).length;
      const num = parseInt(action.num, 10);
      if (Number.isNaN(num) || num < 1 || num > remaining) {
        return { ...state, hintError: `Scegli un numero tra 1 e ${remaining}.` };
      }

      const cleanHint = action.rawHint.trim().replace(/\s+/g, " ");
      const carryoverAtIssue = getActiveCarryover(state);
      const tag = hasDouble ? " (doppio indizio)" : "";
      const prefix = isTeams ? `Team ${state.activeTeam === "blue" ? "Blu" : "Rosso"} — ` : "";

      return {
        ...state,
        hint: cleanHint,
        hintNum: num,
        hintCarryoverAtIssue: carryoverAtIssue,
        hintError: null,
        selectedIds: [],
        masterView: false,
        message: `${prefix}Turno ${state.turn}${tag}: indizio "${cleanHint}" per ${num} parole.`
      };
    }

    case "TOGGLE_SELECT": {
      if (state.phase !== "active") return state;
      if (!state.hint) {
        return { ...state, hintError: "Prima inserisci un indizio." };
      }

      const card = state.cards[action.id];
      if (!card || card.revealed) return state;

      const selectedIds = [...state.selectedIds];
      const pos = selectedIds.indexOf(action.id);
      if (pos !== -1) {
        selectedIds.splice(pos, 1);
        return { ...state, selectedIds, hintError: null };
      }

      const maxAllowed = getMaxSelectableForHint(state);
      if (selectedIds.length >= maxAllowed) {
        return {
          ...state,
          hintError: `Puoi selezionare al massimo ${maxAllowed} parole in questo turno.`
        };
      }

      selectedIds.push(action.id);
      return { ...state, selectedIds, hintError: null };
    }

    case "SUBMIT_GUESS": {
      if (state.phase !== "active" || !state.hint || state.selectedIds.length === 0) return state;

      const picksCount = state.selectedIds.length;
      const activeHint = state.hint;
      const activeHintNum = state.hintNum;
      const activeCarryover = state.hintCarryoverAtIssue;
      const maxAllowed = activeHintNum + activeCarryover;

      if (picksCount > maxAllowed) {
        return {
          ...state,
          hintError: `Puoi selezionare al massimo ${maxAllowed} parole in questo turno.`
        };
      }

      const usedCarryover = Math.max(0, picksCount - activeHintNum);
      const cards = state.cards.map((c) => Object.assign(new Card(c.text, c.kind, c.id), { revealed: c.revealed }));
      const picksLog = [];

      if (state.mode === "teams") {
        const team = state.activeTeam;
        const opponent = team === "blue" ? "red" : "blue";
        const teamName = team === "blue" ? "Blu" : "Rosso";
        const opponentName = opponent === "blue" ? "Blu" : "Rosso";
        const scores = { ...state.scores };
        const teamCarryover = { ...state.teamCarryover };
        const teamDoubleHint = { ...state.teamDoubleHint };
        const wasDouble = teamDoubleHint[team];

        let ownHits = 0;
        let oppHits = 0;
        let hitTrap = false;
        let hitNeutral = false;

        for (const id of state.selectedIds) {
          const card = cards[id];
          card.revealed = true;
          picksLog.push({ text: card.text, kind: card.kind });

          if (card.kind === team) {
            scores[team] += 1;
            ownHits += 1;
          } else if (card.kind === opponent) {
            scores[opponent] += 1;
            oppHits += 1;
          } else if (card.kind === "neutral") {
            hitNeutral = true;
          } else if (card.kind === "trap") {
            hitTrap = true;
            break;
          }
        }

        const history = [
          ...state.history,
          {
            turn: state.turn,
            team,
            doubleHint: wasDouble,
            hint: activeHint,
            hintNum: activeHintNum,
            carryover: activeCarryover,
            picks: picksLog
          }
        ];

        const base = {
          ...state,
          cards,
          scores,
          teamCarryover,
          teamDoubleHint,
          history,
          selectedIds: [],
          hint: null,
          hintNum: 0,
          hintCarryoverAtIssue: 0,
          hintError: null
        };

        if (hitTrap) {
          return {
            ...base,
            phase: "defeat",
            message: `Sconfitta per il Team ${teamName}: trappola! Vince il Team ${opponentName}.`
          };
        }

        if (scores.blue >= state.teamGoal || scores.red >= state.teamGoal) {
          const winner = scores.blue >= state.teamGoal ? "Blu" : "Rosso";
          return {
            ...base,
            phase: "victory",
            message: `Vittoria istantanea del Team ${winner}! (${scores.blue} a ${scores.red}).`
          };
        }

        const errors = picksCount - ownHits; // bianche + avversarie
        teamCarryover[team] = Math.max(0, activeCarryover - usedCarryover) + errors;
        teamDoubleHint[team] = !hitTrap && oppHits === 0 && !hitNeutral && ownHits === activeHintNum;

        const carryNote = teamCarryover[team] > 0 ? ` (carryover ${teamName}: +${teamCarryover[team]})` : "";

        if (team === "blue") {
          return {
            ...base,
            activeTeam: "red",
            message: `Turno ${state.turn} — Blu: +${ownHits} (avv. +${oppHits}).${carryNote} Tocca al Team Rosso.`
          };
        }

        if (state.turn >= MAX_TURNS) {
          if (scores.blue === scores.red) {
            return { ...base, phase: "victory", message: `Fine partita: parità ${scores.blue} a ${scores.red}!` };
          }
          const winner = scores.blue > scores.red ? "Blu" : "Rosso";
          return {
            ...base,
            phase: "victory",
            message: `Fine partita: vince il Team ${winner} (${scores.blue} a ${scores.red})!`
          };
        }

        return {
          ...base,
          turn: state.turn + 1,
          activeTeam: "blue",
          message: `Turno ${state.turn + 1} — Rosso: +${ownHits} (avv. +${oppHits}).${carryNote} Tocca al Team Blu.`
        };
      }

      let foundTargets = state.foundTargets;
      let roundHits = 0;
      let hitTrap = false;
      const wasDouble = state.doubleHintActive;

      for (const id of state.selectedIds) {
        const card = cards[id];
        card.revealed = true;
        picksLog.push({ text: card.text, kind: card.kind });

        if (card.kind === "target") {
          roundHits += 1;
          foundTargets += 1;
        } else if (card.kind === "trap") {
          hitTrap = true;
          break;
        }
      }

      const history = [
        ...state.history,
        {
          turn: state.turn,
          doubleHint: wasDouble,
          hint: activeHint,
          hintNum: activeHintNum,
          carryover: activeCarryover,
          picks: picksLog
        }
      ];

      const base = {
        ...state,
        cards,
        foundTargets,
        history,
        selectedIds: [],
        hint: null,
        hintNum: 0,
        hintCarryoverAtIssue: 0,
        hintError: null
      };

      if (hitTrap) {
        return { ...base, phase: "defeat", message: "Sconfitta: hai selezionato la carta trappola." };
      }
      if (foundTargets >= state.targetGoal) {
        return { ...base, phase: "victory", message: `Vittoria! Trovate tutte le ${state.targetGoal} parole obiettivo.` };
      }
      if (state.turn >= MAX_TURNS) {
        return {
          ...base,
          phase: "defeat",
          message: `Turni terminati (${MAX_TURNS}/${MAX_TURNS}). Obiettivo: ${foundTargets}/${state.targetGoal}.`
        };
      }

      const errors = picksCount - roundHits;
      const nextCarryover = Math.max(0, activeCarryover - usedCarryover) + errors;
      const isPerfectRound = !hitTrap && roundHits === activeHintNum;
      const carryNote = nextCarryover > 0 ? ` (carryover: +${nextCarryover})` : "";

      return {
        ...base,
        turn: state.turn + 1,
        carryover: nextCarryover,
        doubleHintActive: isPerfectRound,
        message: `Turno ${state.turn + 1} (+${roundHits} trovate, totale ${foundTargets}/${state.targetGoal}).${carryNote}`
      };
    }

    case "TOGGLE_MASTER_VIEW":
      return { ...state, masterView: !state.masterView, hintError: null };

    default:
      return state;
  }
}

function dispatch(action) {
  game = applyAction(game, action);
  if (action.type === "SET_HINT") {
    const input = document.getElementById("hint-input");
    if (input && !game.hintError) input.value = "";
  }
  render();
}

function syncLevelSelectOptions(mode, currentLevel) {
  const selectEl = document.getElementById("level-select");
  if (!selectEl) return;

  const levels = mode === "teams" ? TEAMS_LEVELS : COOP_LEVELS;
  const labels = mode === "teams" ? TEAMS_LEVEL_LABELS : COOP_LEVEL_LABELS;

  selectEl.innerHTML = levels
    .map((lvl) => `<option value="${lvl}">${labels[lvl]}</option>`)
    .join("");
  selectEl.value = String(normalizeLevel(mode, currentLevel));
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
      const carryBadge = entry.carryover > 0 ? ` (+${entry.carryover})` : "";
      const wordsText = entry.picks
        .map((p) => {
          const tag = isGameOver ? ` <em>(${KIND_LABELS[p.kind] || p.kind})</em>` : "";
          return `${p.text}${tag}`;
        })
        .join(", ");

      return `<li><strong>Turno ${entry.turn}${teamBadge}${bonusBadge}:</strong> "${entry.hint}" (${entry.hintNum}${carryBadge}) → ${wordsText || "nessuna"}</li>`;
    })
    .join("");

  logEl.innerHTML = `${headerText}<ul style="margin: 8px 0 0; padding-left: 20px;">${itemsHtml}</ul>`;
}

function render() {
  const isTeams = game.mode === "teams";
  const goal = game.targetGoal;

  syncLevelSelectOptions(game.mode, goal);

  document.getElementById("goal-subtitle").textContent = isTeams
    ? `A squadre (${TEAMS_LEVEL_LABELS[goal] || "Veloce"}): primo team a ${game.teamGoal} punti vince subito, o più punti dopo ${MAX_TURNS} turni.`
    : `Trova tutte le ${goal} parole obiettivo in massimo ${MAX_TURNS} turni.`;

  document.getElementById("turn-display").textContent = `${game.turn} / ${MAX_TURNS}`;

  const coopHud = document.getElementById("coop-points-hud");
  const teamsHud = document.getElementById("teams-score-hud");
  if (coopHud) coopHud.style.display = isTeams ? "none" : "";
  if (teamsHud) teamsHud.style.display = isTeams ? "" : "none";

  document.getElementById("points-display").textContent = `${game.foundTargets} / ${goal}`;
  document.getElementById("teams-score-display").textContent = `Blu ${game.scores.blue} · Rosso ${game.scores.red}`;

  const isDouble = isTeams ? game.teamDoubleHint[game.activeTeam] : game.doubleHintActive;
  const currentCarryover = getActiveCarryover(game);

  const hintInput = document.getElementById("hint-input");
  if (hintInput) {
    hintInput.maxLength = isDouble ? 16 : 8;
    hintInput.placeholder = isDouble
      ? "Doppio indizio (2 parole, max 16 caratteri)..."
      : "Indizio (1 parola, max 8 lettere)...";
  }

  const hintNumInput = document.getElementById("hint-num-input");
  if (hintNumInput) {
    hintNumInput.max = String(goal);
  }

  const statusSlot = document.getElementById("hint-status-slot");
  if (statusSlot) {
    if (game.hintError) {
      statusSlot.innerHTML = `<span class="hint-error-text">${game.hintError}</span>`;
    } else if (game.hint) {
      const carryHtml = game.hintCarryoverAtIssue > 0
        ? ` <span class="carryover-badge">(+${game.hintCarryoverAtIssue})</span>`
        : "";
      statusSlot.innerHTML = `Indizio attivo: <strong>"${game.hint}" (${game.hintNum}${carryHtml})</strong>`;
    } else {
      const carryHtml = currentCarryover > 0
        ? ` <span class="carryover-badge">(+${currentCarryover})</span>`
        : "";
      statusSlot.innerHTML = `Indizio attivo: <strong>nessuno${carryHtml}</strong>`;
    }
  }

  const canSubmit =
    game.phase === "active" &&
    Boolean(game.hint) &&
    game.selectedIds.length >= 1;

  document.getElementById("selected-count").textContent = game.selectedIds.length;
  document.getElementById("submit-guess-btn").disabled = !canSubmit;
  document.getElementById("banner").textContent = game.message;
  document.getElementById("set-hint-btn").disabled = !(game.phase === "active" && !game.hint);

  const gridEl = document.getElementById("grid");
  gridEl.classList.toggle("master-view", game.masterView);
  gridEl.innerHTML = "";

  const masterBtn = document.getElementById("toggle-master-btn");
  if (masterBtn) {
    masterBtn.textContent = game.masterView ? "Vista Team" : "Vista Master";
  }

  for (const card of game.cards) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tile kind-${card.kind}`;
    if (game.selectedIds.includes(card.id)) btn.classList.add("selected");
    if (card.revealed) btn.classList.add("revealed");

    btn.textContent = card.text;
    btn.disabled = card.revealed || game.phase !== "active";
    btn.addEventListener("click", () => dispatch({ type: "TOGGLE_SELECT", id: card.id }));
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
    <section class="control-panel" style="max-width: 440px; margin: 60px auto; text-align: center;">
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
  if (!cachedWordSource || forceReload) {
    const response = await fetch("./SL_beta_words.json");
    if (!response.ok) throw new Error(`Errore HTTP ${response.status}`);
    cachedWordSource = await response.json();
  }
  const mode = getSelectedMode();
  const level = getSelectedLevel(mode);
  initGame(cachedWordSource, level, mode);
}

document.getElementById("set-hint-btn").addEventListener("click", () => {
  const rawHint = document.getElementById("hint-input").value;
  const num = document.getElementById("hint-num-input").value;
  dispatch({ type: "SET_HINT", rawHint, num });
});

document.getElementById("submit-guess-btn").addEventListener("click", () => {
  dispatch({ type: "SUBMIT_GUESS" });
});

document.getElementById("toggle-master-btn").addEventListener("click", () => {
  dispatch({ type: "TOGGLE_MASTER_VIEW" });
});

const openRulesBtn = document.getElementById("open-rules-btn");
const closeRulesBtn = document.getElementById("close-rules-btn");
const rulesModal = document.getElementById("rules-modal");

if (openRulesBtn) openRulesBtn.addEventListener("click", () => setRulesModalOpen(true));
if (closeRulesBtn) closeRulesBtn.addEventListener("click", () => setRulesModalOpen(false));
if (rulesModal) {
  rulesModal.addEventListener("click", (event) => {
    if (event.target === rulesModal) setRulesModalOpen(false);
  });
}

document.getElementById("mode-select").addEventListener("change", () => {
  const mode = getSelectedMode();
  syncLevelSelectOptions(mode, 9);
  if (cachedWordSource) initGame(cachedWordSource, getSelectedLevel(mode), mode);
});

document.getElementById("level-select").addEventListener("change", () => {
  const mode = getSelectedMode();
  const level = getSelectedLevel(mode);
  if (cachedWordSource) initGame(cachedWordSource, level, mode);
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
