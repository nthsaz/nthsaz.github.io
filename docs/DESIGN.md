# O Último Dobre — design
Original 3D souls-like for phone and computer (browser, touch, keyboard/mouse, gamepad). Three.js + TypeScript. All text in Brazilian Portuguese.

**World:** a drowned city whose great bell stopped; nobody who dies can finish dying. You climb from the churchyard to the belfry to ring it one last time.
**Signature mechanic, the Echo:** the last 20 s of your life are recorded. When you die they stay at your death spot with your souls. Touch the mark and the echo rises and replays that fight at your side, hitting the current foe.
**Mood:** pale moonlit fog, wet stone, tarnished bronze, one warm light (bells, candles). Player and echo read instantly against the ground. No franchise names, terms, designs or audio from existing games.
**Loop:** explore, fight, collect weapons/armor, rest at bells (heals, respawns foes, level up, upgrade, travel), beat 3 bosses.

Layers: `src/shared` contract (types, content, world), `src/sim` deterministic rules without DOM or three, `src/render` three.js, `src/ui` input, HUD, menus, audio, main loop.

## Controls
| Action | Keyboard/mouse | Gamepad (standard mapping) |
|---|---|---|
| Move / camera | WASD / mouse, arrow keys | left / right stick |
| Light / heavy (hold to charge) | left click or J / Shift+left click or K | RB (5) / RT (7) |
| Block / parry | right click or L / F | LB (4) / LT (6) |
| Dodge tap, sprint hold | Space | B (1) |
| Heal | R | X (2) |
| Interact | E | A (0) |
| Lock on / switch target | Q or middle click / Z, C | R3 (11) / flick right stick |
| Swap weapon / two-hand | Tab or 1 / G | d-pad right (15) / Y (3) |
| Equipment / pause | I / Esc | Back (8) / Start (9) |
