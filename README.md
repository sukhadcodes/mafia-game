# Mafia — 5 to 10 Player Game

A simple same-room Mafia game. Everyone joins from their own phone with a room code — no login, nothing to install, no moderator needed. (There's also a one-phone pass-and-play mode.)

**Play:** https://sukhadcodes.github.io/mafia-game/

## Roles (scale with group size)

- 🕴️ **Mafia** — 2 with 7–10 players, 1 with 5–6 players. Secretly eliminate 1 person each night.
- 🕵️ **1 Police** — secretly check 1 person each night (Mafia or Not Mafia)
- 🩺 **1 Doctor** — secretly save 1 person each night
- 🧑 **Civilians** — everyone else. Discuss and vote.

## How to play (everyone on their own phone)

1. One person opens the link, taps **Create a room**, and shares the 5-letter code or join link.
2. Everyone else opens the link, taps **Join a room**, and enters the code. 5–10 players total.
3. When everyone's in, the host taps **Start**. Each role appears only on that player's phone; the Mafia also see who their partner is.
4. **Night:** Mafia, Doctor and Police secretly pick on their own phones. Civilians just wait.
5. **Day:** the app announces who was eliminated (or that the Doctor made a save). Discuss for 3 minutes, then everyone secretly votes on their own phone. Most votes is out; a tie means nobody.
6. Town wins when all Mafia are out. Mafia wins when they equal everyone else left.

Notes:

- The host's phone runs the game, so the host should keep the page open until the end.
- If your connection drops, reopen the link and join again with the same name and code — you'll get your role back.
- Under the hood it's peer-to-peer (WebRTC via [PeerJS](https://peerjs.com), MIT-licensed — see `PEERJS-LICENSE.txt`), so it works on static GitHub Pages with no server. Roles are only ever sent to the phone they belong to.
