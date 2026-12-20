# Mafia — 5 to 10 Player Game

A simple same-room Mafia game. Everyone joins from their own phone with a room code — no login, nothing to install, no moderator needed. (There's also a one-phone pass-and-play mode.)

**Play:** https://sukhadcodes.github.io/mafia-game/

## Roles (scale with group size)

With **8 players**: 🕶️ Godfather, 🕴️ Mafia, 🕵️ Police, 🩺 Doctor, 🏹 Hunter, 🃏 Jester, 🧑 2 Civilians.

- 🕶️ **Godfather** — leads the Mafia; the Police cannot detect them (they look innocent)
- 🕴️ **Mafia** — with the Godfather, secretly eliminate 1 person each night
- 🕵️ **Police** — secretly check 1 person each night (Mafia or Not Mafia)
- 🩺 **Doctor** — secretly save 1 person each night
- 🏹 **Hunter** — when eliminated (night or vote), immediately take 1 other player down
- 🃏 **Jester** — wins alone if the town votes them out (8+ players)
- 🧑 **Civilians** — everyone else. Discuss and vote.

Smaller groups: 7 players = Godfather, Mafia, Police, Doctor, Hunter, 2 Civilians · 6 = Mafia, Police, Doctor, Hunter, 2 Civilians · 5 = Mafia, Police, Doctor, 2 Civilians. 9–10 players add extra Civilians.

## How to play (everyone on their own phone)

1. One person opens the link, taps **Create a room**, and shares the 5-letter code or join link.
2. Everyone else opens the link, taps **Join a room**, and enters the code. 5–10 players total.
3. When everyone's in, the host taps **Start**. Each role appears only on that player's phone; the Mafia team also see each other.
4. **Night:** Godfather/Mafia, Doctor and Police secretly pick on their own phones. Everyone else just waits.
5. **Day:** the app announces who was eliminated (or that the Doctor made a save). If the Hunter went down, they take their shot. Discuss for 3 minutes, then everyone secretly votes on their own phone. Most votes is out; a tie means nobody.
6. Town wins when all Mafia are out. Mafia wins when they equal everyone else left. Jester wins alone if voted out.

Notes:

- The host's phone runs the game, so the host should keep the page open until the end.
- If your connection drops, reopen the link and join again with the same name and code — you'll get your role back.
- Under the hood it's peer-to-peer (WebRTC via [PeerJS](https://peerjs.com), MIT-licensed — see `PEERJS-LICENSE.txt`), so it works on static GitHub Pages with no server. Roles are only ever sent to the phone they belong to.
