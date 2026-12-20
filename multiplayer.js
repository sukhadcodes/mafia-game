"use strict";
/* Multiplayer mode: everyone joins from their own phone.
   The host's phone runs the game (authoritative state) and talks directly
   to each guest phone over WebRTC via PeerJS — no server of our own,
   which is what makes this work on static GitHub Pages.
   Roles are only ever sent to the phone they belong to. */

const MP_PEER_PREFIX = "sukhad-mafia-v1-";
const MP_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no I/L/O/0/1
let mp = null;              // current multiplayer session (host or guest)
let mpTimerId = null;
let mpSelection = null;     // unconfirmed pick on this phone
let mpSelectionKey = "";

function mpRandomCode(){
  let code = "";
  for(let i = 0; i < 5; i++) code += MP_CODE_ALPHABET[Math.floor(Math.random() * MP_CODE_ALPHABET.length)];
  return code;
}
function mpRandomId(){
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
}
function mpRoomLink(code){
  return location.origin + location.pathname + "?room=" + code;
}
function mpOn(id, fn){
  const el = document.getElementById(id);
  if(el) el.addEventListener("click", fn);
}
function mpClearTimer(){ if(mpTimerId){ clearInterval(mpTimerId); mpTimerId = null; } }

/* Same name + same room on the same phone = same player, so a refresh or
   a dropped connection rejoins with the same role. A different name gets
   a fresh identity (handy for testing with two tabs). */
function mpIdentity(code, name){
  const key = "mafia-player-" + code;
  try{
    const saved = JSON.parse(localStorage.getItem(key) || "null");
    if(saved && saved.name.toLowerCase() === name.toLowerCase()) return saved.id;
    const id = mpRandomId();
    localStorage.setItem(key, JSON.stringify({ id, name }));
    return id;
  }catch(e){ return mpRandomId(); }
}
function mpSavedName(){
  try{ return localStorage.getItem("mafia-name") || ""; }catch(e){ return ""; }
}
function mpSaveName(name){
  try{ localStorage.setItem("mafia-name", name); }catch(e){ /* private mode */ }
}

window.addEventListener("beforeunload", e => {
  if(mp && mp.isHost && mp.phase && mp.phase !== "lobby" && mp.phase !== "gameover"){
    e.preventDefault();
    e.returnValue = "";
  }
});

/* ---------- Home / create / join screens ---------- */
function showHome(){
  stopTimer(); mpClearTimer();
  app.innerHTML = `
    <h1>MAFIA<span class="dot">.</span></h1>
    <p class="tagline">5–10 players · same room · everyone on their own phone</p>

    <div class="roles">
      <div class="role-chip"><b>🕶️🕴️</b><span>Godfather + Mafia</span></div>
      <div class="role-chip"><b>🕵️ × 1</b><span>Police</span></div>
      <div class="role-chip"><b>🩺 × 1</b><span>Doctor</span></div>
      <div class="role-chip"><b>🏹 × 1</b><span>Hunter</span></div>
      <div class="role-chip"><b>🃏 × 1</b><span>Jester (8+ players)</span></div>
      <div class="role-chip"><b>🧑 × rest</b><span>Civilians</span></div>
    </div>

    <div class="card">
      <h2>How to play</h2>
      <ol class="simple">
        <li>One person taps <b>Create a room</b> and shares the code or link.</li>
        <li>Everyone else opens this page, taps <b>Join a room</b>, and enters the code. 5–10 players total.</li>
        <li>When everyone is in, the host starts. Your role appears only on your phone — tap a role name in the game to see what it does. With 8 players: Godfather, Mafia, Police, Doctor, Hunter, Jester, 2 Civilians.</li>
        <li><b>Night:</b> Mafia, Doctor and Police secretly pick on their own phones.</li>
        <li><b>Day:</b> discuss out loud, then everyone votes on their own phone.</li>
        <li>Town wins when all Mafia are out. Mafia wins when they equal everyone else left. 🃏 Jester wins alone if voted out. 🏹 Hunter takes someone down when eliminated. 🕶️ Godfather looks innocent to the Police.</li>
      </ol>
      <button class="btn" id="create-btn">Create a room 👑</button>
      <button class="btn gold" id="join-btn">Join a room 📱</button>
      <button class="btn secondary" id="pass-btn">One phone, pass-and-play instead</button>
    </div>
    <p class="footer">Anyone can open this page and play — no login, nothing to install.</p>`;
  mpOn("create-btn", showCreate);
  mpOn("join-btn", () => showJoin(""));
  mpOn("pass-btn", () => showPassHome());
}

function mpPeerAvailable(){
  if(typeof Peer !== "undefined") return true;
  alert("Multiplayer couldn't load. Check your connection and refresh, or use one-phone pass-and-play.");
  return false;
}

function showCreate(){
  app.innerHTML = `
    <h1>MAFIA<span class="dot">.</span></h1>
    <p class="tagline">Create a room</p>
    <div class="card">
      <label class="name-row"><span>👑</span>
        <input type="text" id="mp-name" value="${esc(mpSavedName())}" maxlength="24" autocomplete="off" placeholder="Your name">
      </label>
      <p class="muted">Your phone runs the game, so keep this page open until the end. Everyone else joins with a code — 5 to 10 players total.</p>
      <p class="error" id="mp-error"></p>
      <button class="btn" id="mp-create-go">Create room</button>
      <button class="btn secondary" id="mp-back">← Back</button>
    </div>`;
  mpOn("mp-back", showHome);
  mpOn("mp-create-go", () => {
    const name = document.getElementById("mp-name").value.trim();
    if(!name){ document.getElementById("mp-error").textContent = "Enter your name first."; return; }
    if(!mpPeerAvailable()) return;
    mpSaveName(name);
    mpCreateRoom(name, 0);
  });
}

function showJoin(prefillCode, errorText){
  app.innerHTML = `
    <h1>MAFIA<span class="dot">.</span></h1>
    <p class="tagline">Join a room</p>
    <div class="card">
      <label class="name-row"><span>🧑</span>
        <input type="text" id="mp-name" value="${esc(mpSavedName())}" maxlength="24" autocomplete="off" placeholder="Your name">
      </label>
      <label class="name-row"><span>🔑</span>
        <input type="text" id="mp-code" class="code-input" value="${esc(prefillCode || "")}" maxlength="5" autocomplete="off" autocapitalize="characters" placeholder="CODE">
      </label>
      <p class="error" id="mp-error">${esc(errorText || "")}</p>
      <button class="btn gold" id="mp-join-go">Join room</button>
      <button class="btn secondary" id="mp-back">← Back</button>
    </div>`;
  mpOn("mp-back", showHome);
  mpOn("mp-join-go", () => {
    const name = document.getElementById("mp-name").value.trim();
    const code = document.getElementById("mp-code").value.trim().toUpperCase();
    const err = document.getElementById("mp-error");
    if(!name){ err.textContent = "Enter your name first."; return; }
    if(code.length !== 5){ err.textContent = "Enter the 5-letter room code."; return; }
    if(!mpPeerAvailable()) return;
    mpSaveName(name);
    mpJoinRoom(name, code);
  });
}

function mpShowMessage(emoji, title, body, buttons){
  mpClearTimer();
  app.innerHTML = `
    <div class="card center" style="margin-top:40px">
      <div class="big-emoji">${emoji}</div>
      <h2>${esc(title)}</h2>
      <p class="muted">${esc(body)}</p>
      ${buttons.map((b, i) => `<button class="btn ${b.cls || ""}" id="mp-msg-${i}">${esc(b.label)}</button>`).join("")}
    </div>`;
  buttons.forEach((b, i) => mpOn("mp-msg-" + i, b.fn));
}

async function mpShareRoom(code){
  const url = mpRoomLink(code);
  const text = "Join my Mafia game — room code " + code + ":";
  try{
    if(navigator.share){ await navigator.share({ title: "Mafia — join my room", text, url }); return; }
    throw new Error("no share sheet");
  }catch(e){
    try{ await navigator.clipboard.writeText(url); alert("Join link copied:\n" + url); }
    catch(_){ prompt("Copy this join link:", url); }
  }
}

/* ---------- Host: create room, authoritative state ---------- */
function mpCreateRoom(name, attempt){
  const code = mpRandomCode();
  mpShowMessage("⏳", "Creating your room…", "One moment.", []);
  const peer = new Peer(MP_PEER_PREFIX + code.toLowerCase());
  mp = {
    isHost: true, code, myName: name, myId: "host-" + mpRandomId(), peer,
    phase: "lobby", round: 1, players: [], conns: {}, ready: new Set(),
    night: {}, votes: {}, log: [], announcement: null, tally: [],
    winner: null, discussionEndsAt: 0, view: null, intentional: false, afterHunter: null
  };
  peer.on("open", () => {
    if(!mp || mp.peer !== peer) return;
    mp.players = [{ id: mp.myId, name, role: null, alive: true, connected: true, isHost: true }];
    mpBroadcast();
  });
  peer.on("connection", conn => mpHostOnConnection(conn));
  peer.on("disconnected", () => { try{ peer.reconnect(); }catch(e){ /* already gone */ } });
  peer.on("error", err => {
    if(!mp || mp.peer !== peer) return;
    if(err.type === "unavailable-id" && attempt < 5){ mpCreateRoom(name, attempt + 1); return; }
    if(mp.phase === "lobby" && mp.players.length === 0){
      mp = null;
      mpShowMessage("😕", "Couldn't create a room",
        "The connection service didn't answer. Check your internet and try again.",
        [{ label: "Try again", fn: showCreate }, { label: "Back", cls: "secondary", fn: showHome }]);
    }
  });
}

function mpHostOnConnection(conn){
  conn.on("data", msg => {
    if(!mp || !mp.isHost || !msg) return;
    if(msg.type === "join") mpHandleJoin(conn, msg);
    else if(msg.type === "action" && conn._playerId) mpHostAction(conn._playerId, msg.action, msg.target);
  });
  conn.on("close", () => {
    if(!mp || !mp.isHost || !conn._playerId) return;
    if(mp.conns[conn._playerId] !== conn) return; // replaced by a reconnect
    const p = mp.players.find(x => x.id === conn._playerId);
    delete mp.conns[conn._playerId];
    if(p){ p.connected = false; mpBroadcast(); }
  });
}

function mpHandleJoin(conn, msg){
  const name = String(msg.name || "").trim().slice(0, 24);
  const playerId = String(msg.playerId || "");
  if(!name || !playerId){ conn.send({ type: "joinError", message: "Something went wrong — try joining again." }); return; }

  const existing = mp.players.find(p => p.id === playerId);
  if(existing){
    const nameTaken = mp.players.some(p => p.id !== playerId && p.name.toLowerCase() === name.toLowerCase());
    if(!nameTaken) existing.name = name;
    existing.connected = true;
    conn._playerId = playerId;
    mp.conns[playerId] = conn;
    conn.send({ type: "joined" });
    mpBroadcast();
    return;
  }
  if(mp.phase !== "lobby"){ conn.send({ type: "joinError", message: "That game has already started. Ask the host to go back to the lobby, then join." }); return; }
  if(mp.players.length >= 10){ conn.send({ type: "joinError", message: "That room is full — 10 players already." }); return; }
  if(mp.players.some(p => p.name.toLowerCase() === name.toLowerCase())){
    conn.send({ type: "joinError", message: "Someone in the room is already called " + name + ". Add a last initial." });
    return;
  }
  mp.players.push({ id: playerId, name, role: null, alive: true, connected: true, isHost: false });
  conn._playerId = playerId;
  mp.conns[playerId] = conn;
  conn.send({ type: "joined" });
  mpBroadcast();
}

/* Personalized view per phone: you only ever receive your own role
   (plus roles of players who are out, and everyone's at game over). */
function mpBuildView(p){
  const mafiaPartner = isMafiaRole(p.role)
    ? (mp.players.find(x => isMafiaRole(x.role) && x.id !== p.id) || {}).name || null
    : null;
  return {
    type: "state", phase: mp.phase, round: mp.round, code: mp.code,
    players: mp.players.map(x => ({
      name: x.name, alive: x.alive, connected: x.connected, isHost: x.isHost,
      role: (mp.phase === "gameover" || (x.role && !x.alive)) ? x.role : null
    })),
    you: { name: p.name, role: p.role, alive: p.alive, isHost: p.isHost },
    mafiaPartner,
    readyCount: mp.ready.size,
    youReady: mp.ready.has(p.id),
    night: {
      mafiaTarget: isMafiaRole(p.role) ? (mp.night.mafiaTarget || null) : null,
      doctorTarget: p.role === "Doctor" ? (mp.night.doctorSave || null) : null,
      policeResult: p.role === "Police" ? (mp.night.policeResult || null) : null,
      policeAcked: p.role === "Police" ? !!mp.night.policeAcked : false,
      waiting: p.isHost ? mpNightWaiting() : null
    },
    vote: {
      votedCount: Object.keys(mp.votes).length,
      aliveCount: mp.players.filter(x => x.alive).length,
      yourVote: mp.votes[p.id] || null
    },
    announcement: mp.announcement, tally: mp.tally, log: mp.log,
    winner: mp.winner, discussionEndsAt: mp.discussionEndsAt, hostNow: Date.now()
  };
}

function mpBroadcast(){
  if(!mp || !mp.isHost) return;
  for(const p of mp.players){
    const view = mpBuildView(p);
    if(p.isHost){ mp.view = view; mp.clockOffset = 0; mpRender(); }
    else if(mp.conns[p.id] && p.connected){
      try{ mp.conns[p.id].send(view); }catch(e){ /* guest vanished; close handler will mark it */ }
    }
  }
}

/* ---------- Guest: join room ---------- */
function mpJoinRoom(name, code){
  mpShowMessage("⏳", "Joining room " + code + "…", "Connecting to the host's phone.", []);
  const peer = new Peer();
  mp = {
    isHost: false, code, myName: name, myId: mpIdentity(code, name), peer,
    hostConn: null, view: null, intentional: false, joined: false
  };
  const joinTimeout = setTimeout(() => {
    if(mp && mp.peer === peer && !mp.joined){
      mpShowMessage("😕", "Couldn't reach room " + code,
        "Check the code, and make sure the host still has the game open. Then try again.",
        [{ label: "Try again", fn: () => mpJoinRoom(name, code) },
         { label: "Back", cls: "secondary", fn: () => { mpLeave(); showJoin(code); } }]);
    }
  }, 15000);

  peer.on("open", () => {
    if(!mp || mp.peer !== peer) return;
    const conn = peer.connect(MP_PEER_PREFIX + code.toLowerCase(), { reliable: true });
    mp.hostConn = conn;
    conn.on("open", () => conn.send({ type: "join", playerId: mp.myId, name }));
    conn.on("data", msg => {
      if(!mp || mp.peer !== peer || !msg) return;
      if(msg.type === "joined"){ mp.joined = true; clearTimeout(joinTimeout); }
      else if(msg.type === "state"){
        mp.joined = true; clearTimeout(joinTimeout);
        mp.view = msg;
        mp.clockOffset = msg.hostNow - Date.now();
        mpRender();
      }
      else if(msg.type === "joinError"){
        clearTimeout(joinTimeout);
        const message = msg.message;
        mpLeave();
        showJoin(code, message);
      }
      else if(msg.type === "ended"){
        clearTimeout(joinTimeout);
        mpLeave();
        mpShowMessage("👋", "The host ended the room", "Thanks for playing!",
          [{ label: "Back to start", fn: showHome }]);
      }
    });
    conn.on("close", () => {
      if(!mp || mp.peer !== peer || mp.intentional) return;
      clearTimeout(joinTimeout);
      mpShowMessage("📴", "Connection to the host was lost",
        "Your role is saved. Reconnect with the same name to pick up where you left off.",
        [{ label: "Reconnect", fn: () => mpJoinRoom(name, code) },
         { label: "Leave game", cls: "secondary", fn: () => { mpLeave(); showHome(); } }]);
    });
  });
  peer.on("error", err => {
    if(!mp || mp.peer !== peer) return;
    if(err.type === "peer-unavailable"){
      clearTimeout(joinTimeout);
      mpLeave();
      showJoin(code, "No room with code " + code + " found. Check the code with the host.");
    }
  });
}

function mpLeave(){
  if(mp){
    mp.intentional = true;
    try{ if(mp.peer) mp.peer.destroy(); }catch(e){ /* already gone */ }
    mp = null;
  }
  mpClearTimer();
  mpSelection = null; mpSelectionKey = "";
}

function mpSendAction(action, target){
  if(!mp) return;
  if(mp.isHost) mpHostAction(mp.myId, action, target);
  else if(mp.hostConn) mp.hostConn.send({ type: "action", action, target });
}

/* ---------- Host game logic ---------- */
const mpAlive = () => mp.players.filter(p => p.alive);
const mpByName = name => mp.players.find(p => p.name === name);

function mpHostAction(playerId, action, target){
  if(!mp || !mp.isHost) return;
  const me = mp.players.find(p => p.id === playerId);
  if(!me) return;
  const hostOnly = ["startGame","startDiscussion","addTime","startVote","nextNight",
                    "playAgain","backToLobby","force","removePlayer","endRoom"];
  if(hostOnly.includes(action) && !me.isHost) return;

  switch(action){
    case "startGame":
    case "playAgain":
      if(mp.players.length >= 5 && mp.players.length <= 10 && mp.players.every(p => p.connected)) mpStartGame();
      break;
    case "backToLobby":
      mp.phase = "lobby"; mp.round = 1; mp.log = []; mp.announcement = null;
      mp.tally = []; mp.winner = null; mp.night = {}; mp.votes = {}; mp.ready = new Set();
      mp.players.forEach(p => { p.role = null; p.alive = true; });
      mpBroadcast();
      break;
    case "removePlayer": {
      if(mp.phase !== "lobby" && mp.phase !== "gameover") break;
      const victim = mpByName(target);
      if(!victim || victim.isHost) break;
      if(mp.conns[victim.id]){ try{ mp.conns[victim.id].close(); }catch(e){} delete mp.conns[victim.id]; }
      mp.players = mp.players.filter(p => p.id !== victim.id);
      mpBroadcast();
      break;
    }
    case "endRoom":
      for(const id in mp.conns){ try{ mp.conns[id].send({ type: "ended" }); }catch(e){} }
      setTimeout(() => { mpLeave(); showHome(); }, 400);
      break;
    case "ready":
      if(mp.phase !== "role") break;
      mp.ready.add(me.id);
      if(mp.ready.size >= mp.players.length) mpBeginNight(); else mpBroadcast();
      break;
    case "mafiaPick": {
      if(mp.phase !== "night" || !me.alive || !isMafiaRole(me.role) || mp.night.mafiaTarget) break;
      const t = mpByName(target);
      if(!t || !t.alive || isMafiaRole(t.role)) break;
      mp.night.mafiaTarget = t.name;
      mpMaybeResolveNight();
      break;
    }
    case "doctorPick": {
      if(mp.phase !== "night" || !me.alive || me.role !== "Doctor" || mp.night.doctorSave) break;
      const t = mpByName(target);
      if(!t || !t.alive) break;
      mp.night.doctorSave = t.name;
      mpMaybeResolveNight();
      break;
    }
    case "policePick": {
      if(mp.phase !== "night" || !me.alive || me.role !== "Police" || mp.night.policeResult) break;
      const t = mpByName(target);
      if(!t || !t.alive || t.id === me.id) break;
      mp.night.policeResult = { name: t.name, isMafia: t.role === "Mafia" }; // Godfather reads as Not Mafia
      mpBroadcast();
      break;
    }
    case "policeAck":
      if(mp.phase !== "night" || me.role !== "Police" || !mp.night.policeResult) break;
      mp.night.policeAcked = true;
      mpMaybeResolveNight();
      break;
    case "startDiscussion":
      if(mp.phase !== "dawn") break;
      mp.phase = "discussion";
      mp.discussionEndsAt = Date.now() + 180000;
      mpBroadcast();
      break;
    case "addTime":
      if(mp.phase !== "discussion") break;
      mp.discussionEndsAt = Math.max(mp.discussionEndsAt, Date.now()) + 30000;
      mpBroadcast();
      break;
    case "startVote":
      if(mp.phase !== "discussion") break;
      mpBeginVote();
      break;
    case "vote": {
      if(mp.phase !== "vote" || !me.alive || mp.votes[me.id]) break;
      if(target !== "__skip__"){
        const t = mpByName(target);
        if(!t || !t.alive) break;
      }
      mp.votes[me.id] = target;
      if(Object.keys(mp.votes).length >= mpAlive().length) mpTallyVotes();
      else mpBroadcast();
      break;
    }
    case "nextNight":
      if(mp.phase !== "voteResult") break;
      mp.round++;
      mpBeginNight();
      break;
    case "hunterShoot": {
      if(mp.phase !== "hunter" || me.role !== "Hunter" || me.alive) break;
      const t = mpByName(target);
      if(!t || !t.alive) break;
      t.alive = false;
      mp.log.push("Hunter " + me.name + " shot " + t.name + " (" + t.role + ").");
      mp.announcement.detail += " 🏹 The Hunter shot <b>" + esc(t.name) + "</b> (" + t.role + ").";
      mpFinishHunterPhase();
      break;
    }
    case "force":
      if(mp.phase === "role") mpBeginNight();
      else if(mp.phase === "night") mpResolveDawn();
      else if(mp.phase === "vote") mpTallyVotes();
      else if(mp.phase === "hunter") mpFinishHunterPhase();
      break;
  }
}

function mpStartGame(){
  const roles = shuffle(roleDeckFor(mp.players.length));
  mp.players.forEach((p, i) => { p.role = roles[i]; p.alive = true; });
  mp.phase = "role"; mp.round = 1; mp.ready = new Set();
  mp.night = {}; mp.votes = {}; mp.log = []; mp.announcement = null;
  mp.tally = []; mp.winner = null; mp.afterHunter = null;
  mpBroadcast();
}

function mpBeginNight(){
  mp.phase = "night";
  mp.night = {};
  mp.announcement = null;
  mpBroadcast();
}

function mpNightWaiting(){
  if(!mp || mp.phase !== "night") return 0;
  let waiting = 0;
  if(!mp.night.mafiaTarget) waiting++;
  if(mpAlive().some(p => p.role === "Doctor") && !mp.night.doctorSave) waiting++;
  if(mpAlive().some(p => p.role === "Police") && !mp.night.policeAcked) waiting++;
  return waiting;
}

function mpMaybeResolveNight(){
  if(mpNightWaiting() === 0) mpResolveDawn();
  else mpBroadcast();
}

function mpCheckWinner(){
  const mafia = mpAlive().filter(p => isMafiaRole(p.role)).length;
  const others = mpAlive().length - mafia;
  if(mafia === 0) return "Town";
  if(mafia >= others) return "Mafia";
  return null;
}

function mpResolveDawn(){
  const targetName = mp.night.mafiaTarget;
  const saved = targetName && mp.night.doctorSave === targetName;
  if(targetName && !saved){
    const victim = mpByName(targetName);
    victim.alive = false;
    mp.announcement = {
      title: targetName + " was eliminated 😵",
      detail: esc(targetName) + " was a <b>" + victim.role + "</b>."
    };
    mp.log.push("Night " + mp.round + ": " + targetName + " (" + victim.role + ") was eliminated.");
  } else if(targetName && saved){
    mp.announcement = { title: "Nobody died 🎉", detail: "The Doctor saved the Mafia's target." };
    mp.log.push("Night " + mp.round + ": nobody died — the Doctor saved the target.");
  } else {
    mp.announcement = { title: "Nobody died 🎉", detail: "The Mafia made no move." };
    mp.log.push("Night " + mp.round + ": nobody died.");
  }
  const hunterDown = targetName && !saved && mpByName(targetName).role === "Hunter";
  if(hunterDown){
    mp.afterHunter = "dawn";
    mp.phase = "hunter";
  } else {
    mp.winner = mpCheckWinner();
    mp.phase = mp.winner ? "gameover" : "dawn";
  }
  mpBroadcast();
}

function mpFinishHunterPhase(){
  mp.winner = mpCheckWinner();
  mp.phase = mp.winner ? "gameover" : (mp.afterHunter || "dawn");
  mp.afterHunter = null;
  mpBroadcast();
}

function mpBeginVote(){
  mp.phase = "vote";
  mp.votes = {};
  mpBroadcast();
}

function mpTallyVotes(){
  const counts = {};
  let skipCount = 0;
  for(const id in mp.votes){
    const v = mp.votes[id];
    if(v === "__skip__") skipCount++;
    else counts[v] = (counts[v] || 0) + 1;
  }
  mp.tally = Object.keys(counts)
    .map(name => ({ name, count: counts[name] }))
    .sort((a, b) => b.count - a.count);
  if(skipCount > 0) mp.tally.push({ name: "No elimination", count: skipCount });

  const top = mp.tally.filter(t => t.name !== "No elimination")[0];
  const tied = top && mp.tally.some(t => t.name !== "No elimination" && t.name !== top.name && t.count === top.count);
  if(!top || tied || skipCount >= top.count){
    mp.announcement = {
      title: "Nobody was voted out",
      detail: tied ? "The vote was tied." : "The group couldn't agree."
    };
    mp.log.push("Day " + mp.round + ": nobody was voted out.");
    mp.phase = "voteResult";
  } else {
    const victim = mpByName(top.name);
    victim.alive = false;
    mp.announcement = {
      title: top.name + " is out 🗳️",
      detail: esc(top.name) + " was a <b>" + victim.role + "</b>." + (isMafiaRole(victim.role) ? " Great catch! 🎯" : "")
    };
    mp.log.push("Day " + mp.round + ": " + top.name + " (" + victim.role + ") was voted out.");
    if(victim.role === "Jester"){
      mp.winner = "Jester";
      mp.phase = "gameover";
    } else if(victim.role === "Hunter"){
      mp.afterHunter = "voteResult";
      mp.phase = "hunter";
    } else {
      mp.winner = mpCheckWinner();
      mp.phase = mp.winner ? "gameover" : "voteResult";
    }
  }
  mpBroadcast();
}

/* ---------- Rendering (same code on host and guest phones) ---------- */
function mpYouPill(v){
  if(!v.you.role) return "";
  const info = ROLE_INFO[v.you.role];
  return `<span class="pill">${info.emoji} You: ${v.you.role}${v.you.alive ? "" : " (out)"}</span>`;
}
function mpAliveChips(v){
  return `<div class="alive-list" style="justify-content:center">
    ${v.players.map(p => `<span class="alive-chip ${p.alive ? "" : "dead"}">${esc(p.name)}${p.role && !p.alive ? " · " + p.role : ""}</span>`).join("")}
  </div>`;
}
function mpForceBtn(v, label){
  if(!v.you.isHost) return "";
  return `<button class="btn secondary" id="mp-force">${label}</button>`;
}
function mpPickGrid(candidates){
  return `<div class="player-grid">
    ${candidates.map(name => `<button class="player-btn ${mpSelection === name ? "selected" : ""}" data-name="${esc(name)}">${esc(name)}</button>`).join("")}
  </div>`;
}
function mpWirePicks(){
  app.querySelectorAll(".player-btn").forEach(btn => {
    btn.addEventListener("click", () => { mpSelection = btn.dataset.name; mpRender(); });
  });
}

function mpRender(){
  if(!mp || !mp.view) return;
  const v = mp.view;
  mpClearTimer();

  const selKey = v.phase + "-" + v.round + "-" + (v.you.role || "");
  if(selKey !== mpSelectionKey){ mpSelectionKey = selKey; mpSelection = null; }

  if(v.phase !== "role") mp._roleScreenFor = null;
  if(v.phase === "lobby") return mpRenderLobby(v);
  if(v.phase === "role") return mpRenderRole(v);
  if(v.phase === "night") return mpRenderNight(v);
  if(v.phase === "hunter") return mpRenderHunter(v);
  if(v.phase === "dawn") return mpRenderDawn(v);
  if(v.phase === "discussion") return mpRenderDiscussion(v);
  if(v.phase === "vote") return mpRenderVote(v);
  if(v.phase === "voteResult") return mpRenderVoteResult(v);
  if(v.phase === "gameover") return mpRenderGameOver(v);
}

function mpRenderLobby(v){
  const count = v.players.length;
  const allConnected = v.players.every(p => p.connected);
  app.innerHTML = `
    <div class="card center" style="margin-top:20px">
      <span class="pill">Room code</span>
      <div class="room-code">${esc(v.code)}</div>
      <p class="muted">Share the code or link — the other players open this page and tap <b>Join a room</b>.</p>
      <button class="btn gold" id="mp-share">Share join link 🔗</button>
      <h2>${count} player${count === 1 ? "" : "s"} in · max 10</h2>
      <ul class="lobby-list" style="text-align:left">
        ${v.players.map(p => `<li>
          <span class="${p.connected ? "dot-on" : "dot-off"}"></span>
          <span>${esc(p.name)}${p.isHost ? " 👑" : ""}${p.name === v.you.name ? " (you)" : ""}${p.connected ? "" : " — disconnected"}</span>
          <span class="spacer"></span>
          ${v.you.isHost && !p.isHost && !p.connected ? `<button class="mini-btn" data-remove="${esc(p.name)}">Remove</button>` : ""}
        </li>`).join("")}
      </ul>
      ${v.you.isHost
        ? `<button class="btn" id="mp-start" ${count >= 5 && allConnected ? "" : "disabled"}>
             ${count < 5 ? "Need at least 5 players (" + count + " in)…" : (allConnected ? "Start game with " + count + " players 🎲" : "Waiting for everyone to reconnect…")}
           </button>
           <p class="muted">Your phone runs the game — keep this page open.</p>
           <button class="btn secondary" id="mp-end">End room</button>`
        : `<p class="status">Waiting for the host to start…</p>
           <button class="btn secondary" id="mp-leave">Leave room</button>`}
    </div>`;
  mpOn("mp-share", () => mpShareRoom(v.code));
  mpOn("mp-start", () => mpSendAction("startGame"));
  mpOn("mp-leave", () => { mpLeave(); showHome(); });
  mpOn("mp-end", () => { if(confirm("End this room for everyone?")) mpSendAction("endRoom"); });
  app.querySelectorAll("[data-remove]").forEach(btn => {
    btn.addEventListener("click", () => mpSendAction("removePlayer", btn.dataset.remove));
  });
}

function mpRenderRole(v){
  // Ready-count updates arrive as full state broadcasts; update this screen
  // in place so a tap on "I'm ready" is never swallowed by a re-render.
  const screenKey = v.round + "-" + v.you.role + "-" + v.you.name;
  const existingBtn = document.getElementById("mp-ready");
  if(existingBtn && mp._roleScreenFor === screenKey){
    existingBtn.disabled = !!v.youReady;
    existingBtn.textContent = v.youReady ? "Ready ✓" : "I'm ready 🌙";
    const status = document.getElementById("mp-ready-status");
    if(status) status.textContent = v.readyCount > 0 ? v.readyCount + " of " + v.players.length + " ready" : "";
    return;
  }
  mp._roleScreenFor = screenKey;
  const info = ROLE_INFO[v.you.role];
  const ready = v.readyCount;
  app.innerHTML = `
    <div class="card role-card" style="margin-top:32px">
      <p class="muted" style="margin:0">${esc(v.you.name)}, you are</p>
      <div class="big-emoji">${info.emoji}</div>
      <div class="role-name ${info.cls}">${v.you.role.toUpperCase()}</div>
      <p>${info.text}</p>
      ${v.mafiaPartner ? `<p><b>Your Mafia partner is ${esc(v.mafiaPartner)}.</b></p>` : ""}
      <p class="muted">Only you can see this. Don't show your screen!</p>
      <button class="btn" id="mp-ready" ${v.youReady ? "disabled" : ""}>${v.youReady ? "Ready ✓" : "I'm ready 🌙"}</button>
      <p class="status" id="mp-ready-status">${ready > 0 ? ready + " of " + v.players.length + " ready" : ""}</p>
      ${mpForceBtn(v, "Host: start Night 1 anyway")}
    </div>`;
  let clicked = false;
  mpOn("mp-ready", () => {
    if(clicked) return;
    clicked = true;
    document.getElementById("mp-ready").disabled = true;
    document.getElementById("mp-ready-status").textContent = "Ready! Waiting for everyone…";
    mpSendAction("ready");
  });
  mpOn("mp-force", () => mpSendAction("force"));
}

function mpRenderNight(v){
  const aliveNames = v.players.filter(p => p.alive).map(p => p.name);
  let body = "";
  if(!v.you.alive){
    body = `<div class="big-emoji">👻</div><h2>You're out</h2>
      <p class="muted">Spectate quietly — don't give anything away.</p>`;
  } else if(isMafiaRole(v.you.role)){
    if(v.night.mafiaTarget){
      body = `<div class="big-emoji">🕴️</div><h2>Target chosen</h2>
        <p>The Mafia chose <b>${esc(v.night.mafiaTarget)}</b>. Waiting for morning…</p>`;
    } else {
      body = `<h2>${v.you.role === "Godfather" ? "🕶️ Godfather" : "🕴️ Mafia"}, choose your target</h2>
        <p class="muted">Either Mafia can confirm for the team.${v.mafiaPartner ? " Your partner is " + esc(v.mafiaPartner) + "." : ""}</p>
        ${mpPickGrid(v.players.filter(p => p.alive && p.name !== v.you.name && p.name !== v.mafiaPartner).map(p => p.name))}
        <button class="btn" id="mp-confirm" ${mpSelection ? "" : "disabled"}>${mpSelection ? "Eliminate " + esc(mpSelection) : "Pick someone first"}</button>`;
    }
  } else if(v.you.role === "Doctor"){
    if(v.night.doctorTarget){
      body = `<div class="big-emoji">🩺</div><h2>Save locked in</h2>
        <p>You're protecting <b>${esc(v.night.doctorTarget)}</b> tonight. Waiting for morning…</p>`;
    } else {
      body = `<h2>🩺 Doctor, who do you save?</h2>
        <p class="muted">If the Mafia chose them, they survive. You may save yourself.</p>
        ${mpPickGrid(aliveNames)}
        <button class="btn" id="mp-confirm" ${mpSelection ? "" : "disabled"}>${mpSelection ? "Save " + esc(mpSelection) : "Pick someone first"}</button>`;
    }
  } else if(v.you.role === "Police"){
    if(v.night.policeResult && !v.night.policeAcked){
      const r = v.night.policeResult;
      body = `<div class="big-emoji">${r.isMafia ? "🕴️" : "✅"}</div>
        <h2>${esc(r.name)} is<br><span class="${r.isMafia ? "mafia" : "doctor"}">${r.isMafia ? "MAFIA" : "NOT Mafia"}</span></h2>
        <p class="muted">Remember this. Don't show anyone.</p>
        <button class="btn" id="mp-ack">Got it</button>`;
    } else if(v.night.policeResult){
      body = `<div class="big-emoji">🕵️</div><h2>Check done</h2>
        <p class="muted">Waiting for morning…</p>`;
    } else {
      body = `<h2>🕵️ Police, who do you check?</h2>
        <p class="muted">You'll be told: Mafia or Not Mafia.</p>
        ${mpPickGrid(aliveNames.filter(n => n !== v.you.name))}
        <button class="btn" id="mp-confirm" ${mpSelection ? "" : "disabled"}>${mpSelection ? "Check " + esc(mpSelection) : "Pick someone first"}</button>`;
    }
  } else {
    body = `<div class="big-emoji">🌙</div><h2>Night ${v.round}</h2>
      <p class="muted">The town sleeps… Keep your phone in hand and don't peek at anyone else's screen.</p>`;
  }
  app.innerHTML = `
    <div class="card center" style="margin-top:24px">
      <span class="pill">Night ${v.round}</span> ${mpYouPill(v)}
      ${body}
      ${mpForceBtn(v, "Host: continue anyway" + (v.night.waiting ? " (waiting on " + v.night.waiting + ")" : ""))}
    </div>`;
  mpWirePicks();
  const actionByRole = { Mafia: "mafiaPick", Godfather: "mafiaPick", Doctor: "doctorPick", Police: "policePick" };
  mpOn("mp-confirm", () => { if(mpSelection) mpSendAction(actionByRole[v.you.role], mpSelection); });
  mpOn("mp-ack", () => mpSendAction("policeAck"));
  mpOn("mp-force", () => mpSendAction("force"));
}

function mpRenderHunter(v){
  const a = v.announcement || { title: "The Hunter is down", detail: "" };
  const iAmHunter = v.you.role === "Hunter" && !v.you.alive;
  app.innerHTML = `
    <div class="card center" style="margin-top:24px">
      <span class="pill">🏹 Hunter's shot</span> ${mpYouPill(v)}
      <h2>${esc(a.title)}</h2>
      <p>${a.detail}</p>
      ${iAmHunter
        ? `<h2>🏹 Take someone down with you</h2>
           <p class="muted">Choose 1 player to eliminate. This is your last move.</p>
           ${mpPickGrid(v.players.filter(p => p.alive).map(p => p.name))}
           <button class="btn" id="mp-confirm" ${mpSelection ? "" : "disabled"}>${mpSelection ? "Shoot " + esc(mpSelection) + " 🏹" : "Pick someone first"}</button>`
        : `<div class="big-emoji">🏹</div>
           <p class="muted">The Hunter is choosing who to take down…</p>`}
      ${mpForceBtn(v, "Host: skip the Hunter's shot")}
    </div>`;
  mpWirePicks();
  mpOn("mp-confirm", () => { if(mpSelection) mpSendAction("hunterShoot", mpSelection); });
  mpOn("mp-force", () => mpSendAction("force"));
}

function mpRenderDawn(v){
  const a = v.announcement || { title: "Morning", detail: "" };
  app.innerHTML = `
    <div class="card center" style="margin-top:24px">
      <span class="pill">Day ${v.round}</span> ${mpYouPill(v)}
      <div class="big-emoji">☀️</div>
      <h2>${esc(a.title)}</h2>
      <p>${a.detail}</p>
      ${mpAliveChips(v)}
      ${v.you.isHost
        ? `<button class="btn" id="mp-discuss">Start discussion 💬</button>`
        : `<p class="status">Waiting for the host…</p>`}
    </div>`;
  mpOn("mp-discuss", () => mpSendAction("startDiscussion"));
}

function mpRenderDiscussion(v){
  app.innerHTML = `
    <div class="card center" style="margin-top:24px">
      <span class="pill">Day ${v.round} · Discussion</span> ${mpYouPill(v)}
      <div class="timer" id="mp-timer">3:00</div>
      <p class="muted">Talk it out loud. Who is acting suspicious?</p>
      ${mpAliveChips(v)}
      ${v.you.isHost
        ? `<div class="btn-row">
             <button class="btn secondary" id="mp-addtime">+30 sec</button>
             <button class="btn" id="mp-startvote">Vote now 🗳️</button>
           </div>`
        : `<p class="status">Voting starts when the timer ends.</p>`}
    </div>`;
  mpOn("mp-addtime", () => mpSendAction("addTime"));
  mpOn("mp-startvote", () => mpSendAction("startVote"));
  const tick = () => {
    const el = document.getElementById("mp-timer");
    if(!el || !mp || !mp.view || mp.view.phase !== "discussion"){ mpClearTimer(); return; }
    const remaining = Math.max(0, Math.round((v.discussionEndsAt - (Date.now() + (mp.clockOffset || 0))) / 1000));
    el.textContent = Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0");
    if(remaining <= 0){
      mpClearTimer();
      if(navigator.vibrate) navigator.vibrate([200, 100, 200]);
      if(mp.isHost) mpHostAction(mp.myId, "startVote");
    }
  };
  tick();
  mpTimerId = setInterval(tick, 500);
}

function mpRenderVote(v){
  let body = "";
  if(!v.you.alive){
    body = `<div class="big-emoji">👻</div><h2>You're out</h2>
      <p class="muted">The living are voting. ${v.vote.votedCount} of ${v.vote.aliveCount} votes in.</p>`;
  } else if(v.vote.yourVote){
    body = `<div class="big-emoji">🗳️</div><h2>Vote locked in</h2>
      <p>You voted for <b>${v.vote.yourVote === "__skip__" ? "no elimination" : esc(v.vote.yourVote)}</b>.</p>
      <p class="muted">${v.vote.votedCount} of ${v.vote.aliveCount} votes in…</p>`;
  } else {
    const candidates = v.players.filter(p => p.alive).map(p => p.name);
    body = `<h2>🗳️ Who is voted out?</h2>
      <p class="muted">Secret ballot — nobody sees who you picked. Most votes is out; a tie means nobody.</p>
      ${mpPickGrid(candidates)}
      <button class="player-btn ${mpSelection === "__skip__" ? "selected" : ""}" data-name="__skip__" style="width:100%">No elimination today</button>
      <button class="btn" id="mp-confirm" ${mpSelection ? "" : "disabled"}>${
        !mpSelection ? "Pick someone first" :
        mpSelection === "__skip__" ? "Vote: no elimination" : "Vote out " + esc(mpSelection)}</button>
      <p class="status">${v.vote.votedCount} of ${v.vote.aliveCount} votes in</p>`;
  }
  app.innerHTML = `
    <div class="card center" style="margin-top:24px">
      <span class="pill">Day ${v.round} · Vote</span> ${mpYouPill(v)}
      ${body}
      ${mpForceBtn(v, "Host: count votes now")}
    </div>`;
  mpWirePicks();
  mpOn("mp-confirm", () => { if(mpSelection) mpSendAction("vote", mpSelection); });
  mpOn("mp-force", () => mpSendAction("force"));
}

function mpRenderVoteResult(v){
  const a = v.announcement || { title: "Vote result", detail: "" };
  app.innerHTML = `
    <div class="card center" style="margin-top:24px">
      <span class="pill">Day ${v.round} · Result</span> ${mpYouPill(v)}
      <h2>${esc(a.title)}</h2>
      <p>${a.detail}</p>
      ${v.tally.length ? `<ul class="log" style="text-align:left">${v.tally.map(t => `<li>${esc(t.name)} — ${t.count} vote${t.count === 1 ? "" : "s"}</li>`).join("")}</ul>` : ""}
      ${mpAliveChips(v)}
      ${v.you.isHost
        ? `<button class="btn" id="mp-nextnight">Start Night ${v.round + 1} 🌙</button>`
        : `<p class="status">Waiting for the host…</p>`}
    </div>`;
  mpOn("mp-nextnight", () => mpSendAction("nextNight"));
}

function mpRenderGameOver(v){
  const townWon = v.winner === "Town";
  const jesterWon = v.winner === "Jester";
  const count = v.players.length;
  const allConnected = v.players.every(p => p.connected);
  app.innerHTML = `
    <div class="card center" style="margin-top:24px">
      <div class="big-emoji">${jesterWon ? "🃏" : townWon ? "🎉" : "🕴️"}</div>
      <h2>${jesterWon ? "Jester wins!" : townWon ? "Town wins!" : "Mafia wins!"}</h2>
      ${jesterWon ? `<p class="muted">The town voted out the Jester — exactly what they wanted.</p>` : ""}
      ${v.announcement ? `<p>${esc(v.announcement.title)} — ${v.announcement.detail}</p>` : ""}
    </div>
    <div class="card">
      <h2>Everyone's role</h2>
      <div class="alive-list">
        ${v.players.map(p => `<span class="alive-chip ${p.alive ? "" : "dead"}">${ROLE_INFO[p.role].emoji} ${esc(p.name)} — ${p.role}</span>`).join("")}
      </div>
      <h2>What happened</h2>
      <ul class="log">${v.log.map(l => `<li>${esc(l)}</li>`).join("")}</ul>
      ${v.you.isHost
        ? `<button class="btn gold" id="mp-again" ${count >= 5 && allConnected ? "" : "disabled"}>
             ${count >= 5 && allConnected ? "Play again — same players 🔁" : "Play again (need 5+ players, all connected)"}
           </button>
           <button class="btn secondary" id="mp-lobby">Back to lobby (add/remove players)</button>
           <button class="btn secondary" id="mp-end">End room</button>`
        : `<p class="status">Waiting for the host — play again or back to lobby.</p>
           <button class="btn secondary" id="mp-leave">Leave game</button>`}
    </div>`;
  mpOn("mp-again", () => mpSendAction("playAgain"));
  mpOn("mp-lobby", () => mpSendAction("backToLobby"));
  mpOn("mp-end", () => { if(confirm("End this room for everyone?")) mpSendAction("endRoom"); });
  mpOn("mp-leave", () => { mpLeave(); showHome(); });
}

/* ---------- Boot ---------- */
(function(){
  const room = new URLSearchParams(location.search).get("room");
  if(room) showJoin(room.toUpperCase().slice(0, 5));
  else showHome();
})();
