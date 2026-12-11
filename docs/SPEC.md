# Vương Quốc Số Học — Turn-based Math RPG (kids, grades 1–5)

Single-page browser game that opens straight from `file://` (double-click `index.html`). It needs no server, no build step, no npm, and no ES modules (file:// blocks them). Use classic `<script src>` only. All UI text is Vietnamese. The audience is children aged 6–11: big buttons, big fonts, friendly wording, never scary.

## 0a. USER CHANGE (v5) — smoother difficulty ramp (2026-12-10)

The parent asked for difficulty to "tăng dần mượt hơn": easy at the start of each world, hard at the end, no sudden jumps between stages or between grades. Curriculum content (templates and their k0) is unchanged. Rules (code: `js/math.js`; measuring: `tools/difficulty-lib.js`, `tools/difficulty-measure.js`, `tools/difficulty-fit.js`, `tools/bake-cal.js`; reports: `docs/difficulty-before.md`, `docs/difficulty-after.md`):
- **Target curve is fitted, not a straight line.** `target(grade, d) = lo + (hi - lo) * u(d)`, where `u` is linear between 8 knots `TARGET_U[grade][k]` (d = k/7), strictly increasing; a knot may exceed 1 (G1-G3 last stages). The pool of unlocked topics bends a straight target (flat where a stage's pool is small, a jump when a new topic arrives), so the knots bend the other way until the MEAN mob score of stage 0..7 rises in near-equal steps. `tools/difficulty-fit.js` does the first fit (anti-wind-up cap + anchoring of stages whose pool cannot reach an even step); G1-G4 were then hand-tuned with per-variant measurements, because a reach-limited stage (G1 bàn 2-4 with the bàn-4 mob floor, G2 bàn 2-4, G3 bàn 2) forces the next knot up.
- **Phase-in of new topics:** a newly unlocked template's extra weight ramps from 1x to 3x over the first ~0.12 of d (about one stage) instead of 3x at once (`freshOf`); recent-topic pull `PULL` 0.25 -> 0.1. Curriculum (templates, k0, bonuses, FADE) unchanged.
- **Grade offsets** `GRADE_BASE = {0, 2.2, 5.1, 8.9, 14.2}` (reported score only; selection is relative to calibrated scores): the first stage of grade n+1 sits 0.2-0.9 of a median step above the last stage of grade n.
- **Boss:** floor = 75% quantile of the stage's mob scores (`BOSS_FLOOR_Q`, was 90%), measured on a mob stream WITH a battle's recent list (as the game draws; without it the per-kind cap is off and one hard template fills the top quantiles, e.g. G1 bàn 8 Q75 4.93 instead of 4.53). Every "nâng cao" template is calibrated to floor + 0.25 both ways (was raise-only: G1 "số ở giữa" sat 1.6 points above). `BOSS_SHIFT` 0.12 unchanged. Result: bosses 0.9-1.8 median steps above their stage's mobs (was 1.6-4.3). The boss test in tests.html now asks mean > mob mean + 0.3, mean >= mob P75, >= 90% of bosses >= P75 - 0.3, none below the mob median (was +0.5 / P90 - 0.1 / P85 - 0.3): still "boss harder than mobs".
- **Acceptance bar (tests.html `rampTests`, real asserts, 150 samples per cell; `tools/difficulty-measure.js` writes the same with 400):** score: inside every grade the stage means strictly rise; biggest step <= 1.6 x median step; p90 never falls (10% of a step of noise allowed); boss and mini-boss above their stage's mobs by > 0 and <= 2 median steps; next grade starts in [stage 5, last stage + 1 median step]. Effort proxy (sanity check): median step > 0, no step > 2.5 x median, no fall > 1 median step.
- **Known limit of the effort proxy (G2-G5 fail it, curriculum-bound, see docs/difficulty-after.md):** the text-only proxy counts digit work, so the new topics of each HK2 look cheaper than HK1's multi-term chains: G2 bảng nhân 2/5 2.1 s vs chain3 5.9 s; G3 làm tròn 1.3, cộng trừ 10 000 2.9 vs order 5.8; G4 nhân chia 10/100 1.0, làm tròn 1.5 vs 9 + 99 tricks 11.5 at bàn 1; G5 x/: 10, 100 1.1-1.2, time/speed 4.3 vs decimal x decimal 10.3. Any mix that teaches these topics in textbook order makes the proxy fall at bàn 4-5. **Decision 2026-12-10:** the effort proxy is reported as INFO in tests.html, not asserted; the score bar is the hard gate.
- **CAL_BAKED must be baked from the browser** (Edge's Math.pow/exp can differ from Node's in the last bit, and tests.html compares CAL_BAKED with a fresh recalibration in the browser): `msedge --headless=new --timeout=30000 --dump-dom file:///D:/Users/thaidv/math-rpg/tools/cal-snapshot.html > snap.txt` then `node tools/bake-cal.js snap.txt` (no argument = Node numbers, for quick local work only). Do this after ANY change of templates, scoring, `GRADE_BASE`, `TARGET_U`, `BOSS_*`; re-fit / re-measure the ramp if it moved (`node tools/difficulty-fit.js 10 150 <grades>`, `node tools/difficulty-measure.js docs/difficulty-after.md 400`).

## 0. Files & ownership

```
math-rpg/
  index.html            (C) entry; loads css + scripts in this order: math.js, balance.js, story.js, render-worker.js, game.js
  css/game.css          (C)
  js/math.js            (A) window.MathGen  – question generator
  js/balance.js         (A) window.Balance  – all numbers/formulas/loot
  js/story.js           (C) window.Story    – story text data
  js/render-worker.js   (B) defines function RENDER_WORKER_MAIN(){...} (the whole worker program)
  js/game.js            (C) state machine, map logic, battle flow, DOM UI, save, input, sound
  js/intro.js           (C) window.Intro – story intro cutscene: 8 beats, subtitles overlay, narration, save flag (logic tested in tests.html); art = drawIntro in render-worker.js (§4c)
  css/intro.css         (C) intro overlay (subtitles, skip button, dots)
  assets/voice/         intro-0..7.mp3 narration (python tools/make_intro_voice.py; optional, the intro is silent without it)
  js/overworld.js       (C) window.Overworld – stage-select region map: layout, road, hero route, arrival-cutscene state machine (pure logic, tested in tests.html)
  tests.html            (A) math + balance tests and balance simulation (prints PASS/FAIL to page AND console)
  render-test.html      (B) drives the worker with fake scenes (map, battle, every fx) for screenshots
  docs/SPEC.md          this file
```
Nobody edits another owner's files. If a contract here is ambiguous, follow the most literal reading and note it in your report.

## 0b. USER CHANGES (v2) — these override anything below that conflicts
1. **Weapons are defined by hits-to-kill**: a *normal mob of the stage where the weapon dropped*, at the expected level and speed mult 1.0, dies in:

   | Rarity | Hits |
   |---|---|
   | Thường | 4–5 (target 4.5) |
   | Hiếm | 3–4 (3.5) |
   | Sử thi | 2–3 (2.5) |
   | Huyền thoại | 1–2 (1.5) |

   Without any weapon a mob takes about 7 hits. So `weaponAtk(s, rarity) = ceil(mobHp(s) / hits[rarity] × (100+def)/100) − playerAtk(expectedLevel)`, clamped to ≥1. Mini boss HP ≈ 2× mob HP, boss HP ≈ 3× mob HP.
2. **Only 2–3 mobs per stage**:
   - `mobCount(s)` returns 2..3;
   - mini/boss stages have 2 mobs + the boss.
3. **One chest per stage, LOCKED until every enemy in the stage is defeated** (mobs and, on boss stages, the boss too). The scene's `chest` gets `locked: bool`. The worker draws a padlock/chain. Touching a locked chest shows "Đánh bại hết quái để mở rương nhé!".
4. Leveling comes from defeating monsters (already in place).
5. **Under-level penalty:**
   - each stage has `Balance.recLevel(s)`, the recommended level that a typical kid reaches by clearing the previous stages once;
   - `gap = max(0, recLevel(s) − playerLevel)`;
   - while `gap > 0`, enemy damage is multiplied by `(1 + gap)` (×2, ×3, …);
   - the answer time limit is `15 − 2·gap` seconds (minimum 5 s).
   - New API: `Balance.recLevel(s)` and `Balance.underLevel(s, level) -> {gap, dmgMult, timeLimit}`. `enemyDamage` does NOT apply this multiplier itself; game.js multiplies by `dmgMult`.
   - **Display:**
     - stage select shows "Cấp đề nghị N";
     - if under-level, it shows a red warning "Bạn thiếu X cấp: quái gây ×(1+X) sát thương, chỉ còn Ys để trả lời";
     - the battle timer uses `timeLimit`.
   - Replaying cleared stages (mobs respawn) is how a kid grinds up.
   - The XP rubber-band stays: under-level ×2, over-level ×0.5.
   - Parental "unlock all" catch-up still bumps the level to `recLevel` of the chosen world's first stage.

## 0c. USER CHANGES (v3) — override §0b and below where they conflict
1. **Answer time is a FIXED 40 s per question.** The under-level penalty still removes 2 s per missing level, but never below 16 s. `Balance.answerTime(problem, grade, gap)` returns `max(16, 40 − 2·gap)`. Speed tiers stay relative to the limit: ≤20% ×1.6 "Siêu tốc!", ≤40% ×1.3, ≤67% ×1.0, else ×0.75.
2. **Fast answers also give more XP.** Each fight's XP is multiplied by the average speed tier of its correct answers:
   - ×1.5 Siêu tốc;
   - ×1.25 Nhanh;
   - ×1.0 Tốt;
   - ×0.9 Chậm;
   - wrong answers count as ×0.9.
   
   Show "⚡ Thưởng tốc độ +N XP" in the victory text.
3. **Level requirements & cap:** max level **50**. Entering world 2 requires **level ≥ 10**, world 3 ≥ 20, world 4 ≥ 30, world 5 ≥ 40.
   - This is a **hard gate**: the world tab shows "🔒 Cần cấp N". Clicking it explains: "Cần đạt cấp N để vào Lớp X. Hãy luyện thêm ở các màn trước!".
   - It applies in addition to "beat the previous boss".
   - Parental unlock-all bypasses the gate and bumps the level to the requirement.
   - `recLevel(s)` ramps inside each world from its requirement to the next one, so world 1 goes 1→~10 and world 5 goes 40→~50. `expectedLevel` follows the same curve.
   - XP per fight is calibrated so that a typical kid clearing each stage once (with ~average speed) reaches the next world's requirement by the end of the world's boss. A struggling kid may need a few replays; that is intended grinding.
   - Player stat growth per level is rescaled for 50 levels, and monster stats keep following `expectedLevel`.

## 0d. USER CHANGES (v4) — cast, loot, fusion, effects (overrides anything below)

### Sprites / cast
- The cast comes from `js/cast/part-0.js`, `part-a.js`, `part-b.js`, `part-c.js` and `part-d.js`. Each part defines `function CAST_PART_X(){ return {villains:[...], heroes:[...]} }`. Each entry is `{name, desc, float?, existing?, draw()}`, and `draw()` uses the doodle pen-kit globals in a 200×200 space.
- **Sprite codes** follow the gallery order. Villains are `V01..V50`: part-0 villains (10), then part-a (20), then part-b (20). Heroes are `H01..H50`: part-0 heroes (9, owl excluded), then part-c (21), then part-d (20). The owl mentor uses the special code `CU`, drawn by the renderer's own copy of the old "Cú Thông Thái".
- **Old hero id → code** (for save migration): sao=H01, tho=H02, robot=H03, meo=H04, cun=H05, nam=H06, rua=H07, khunglong=H08, giot=H09. The old id `cu` maps to H01.
- **Worker wiring:**
  - `index.html` loads the 5 cast files before game.js.
  - game.js builds the worker Blob as `'const CAST_PART_SRC=' + JSON.stringify([fn.toString() …]) + ';\n(' + RENDER_WORKER_MAIN.toString() + ')()'`.
  - Inside `RENDER_WORKER_MAIN`, after its pen kit is defined, it does `const parts = CAST_PART_SRC.map(src => eval('(' + src + ')()'))`. This must be a direct eval, so the part code sees the pen-kit locals and the `T`/`BLINK` variables. The pen-kit names inside the worker must match doodle-cast exactly: ell, ellR, mir, rectPts, starPts, heartPts, cloudPts, line, fill, hatch, shade, shape, blob, dot, eye, smile, frown, happyEye, cheek, fangs, shadow, sparkle, txt, W, J, PI, INK, PAPER, plus mutable `ctx`, `seed`, `T`, `BLINK`.
  - The main thread reads names and descriptions by calling the part functions directly. `draw()` is never called on the main thread.
- **Playable heroes:** all 50 (`H01..H50`). Hero select is a scrollable grid of 50 portraits. The owl `CU` is not playable.
- **Bosses** (`kind` mini = HK1 stage 4, boss = HK2 stage 4):

  | World | Mini boss | Main boss |
  |---|---|---|
  | W1 | V31 Vua Chuột Cống | V01 Gloomo |
  | W2 | V24 Vua Ếch Độc | V10 Phù Thủy Mèo Mun |
  | W3 | V47 Cua Hoàng Đế | V46 Tướng Cánh Cụt Đế Chế |
  | W4 | V17 Ninja Quạ Đen | V40 Pharaoh Mèo |
  | W5 | V38 Nữ Hoàng Ong Bắp Cày | V50 Lỗi 404 (the strongest regular boss) |

  - **Special twist boss `CU` (Thầy Cú):** when Lỗi 404 is defeated on stage 39, the story reveals that Thầy Cú secretly had the Villain League steal the Ngọc Số and built Lỗi 404 to "test" the Chiến Binh Số (he holds the 5th shard himself), replacing the old Bá Tước Dơi twist. A second battle starts at once in the same stage against `CU`, with a dark aura, glowing eyes and title "Kẻ Đứng Sau Vụ Trộm". It uses the stats of `Balance.monster(39,'boss')`, and its questions are "bài kiểm tra tổng hợp": boss questions drawn from a random grade 1–5 at d=1. Only after beating CU is stage 39 cleared and the ending shown.
  - Hồ Sơ Mật files hint at the owl. After the fight the owl admits the new generation surpassed him, hands over the S badge and becomes a friend. Keep it kid-safe.
- **Mobs** use villain sprites. Area 1 draws from the first 4 codes of its world, area 2 from the last 4:

  | World | Area 1 | Area 2 |
  |---|---|---|
  | W1 | V08 V22 V21 V05 | V26 V28 V15 V30 |
  | W2 | V07 V27 V19 V18 | V48 V29 V41 V04 |
  | W3 | V09 V12 V32 V02 | V39 V14 V33 V43 |
  | W4 | V06 V13 V44 V16 | V36 V20 V37 V23 |
  | W5 | V03 V35 V42 V49 | V34 V11 V25 V45 |

  - The mob display name is the cast name. Tier (`floor(k/2)`) is shown by scale (1 + 0.08·tier) and, from tier 2, a coloured glow ring.
  - Scene `MobLook` is replaced by `{sprite:'V08', tier}`. Old saves and sessions containing old MobLooks must not crash; regenerate them.
- **Boss aura:** after a boss is unsealed (all mobs dead), the map boss shows an animated aura (energy flames or a rotating ring, coloured per world), and the same aura appears behind the boss in battle. Before that it shows the sealed barrier, as before. CU's aura is dark purple and black with sparks.

### Speed & combo effects (must feel exciting; faster = stronger)
- Each correct answer sends `intensity` = 1 − (seconds/limit) (0..1) and the current `combo` count with the `playerAttack` fx.
- **Renderer, scaling with intensity:** bigger damage numbers, screen shake (up to ±10 px), white flash, speed lines or slash streaks, star/spark bursts, and hit-stop of up to 120 ms on the enemy. "Siêu tốc!" (intensity ≥ 0.8) gets an extra shockwave ring and a big tilted label.
- **Combo:** from combo 3 a combo badge appears and grows with the streak, with flame particles from combo 5.
- **DOM:** a big animated "COMBO ×N" counter and a speed label that pops with scale. Sound pitch rises with combo.

### Loot (rarity names in English)
- **5 rarities:**

  | Index | Name | Colour | Drop chance |
  |---|---|---|---|
  | 0 | Normal | #adb5bd | 70% |
  | 1 | Magic | #4dabf7 | 50% |
  | 2 | Rare | #fcc419 | 30% |
  | 3 | Epic | #9775fa | 10% |
  | 4 | Legend | #ff922b | 5% |

- **Weapon power (hits-to-kill rule):** a mob of the drop stage dies in about this many hits: Normal 4.5, Magic 3.75, Rare 3.0, Epic 2.25, Legend 1.5.
- **Drop roll for a defeated mob:** roll every rarity independently with chance `min(0.95, base × dropSpeedMult)`. The result is the HIGHEST rarity that succeeds; if none succeeds, there is no weapon. `dropSpeedMult(avgFraction) = clamp(1.5 − avgFraction, 0.9, 1.5)`, where avgFraction is the average time fraction used on the fight's correct answers (wrong answers count as 1). Show "⚡ Tốc độ ×1.32 tỉ lệ rơi đồ" on victory.
  - Mini bosses: at least Magic. Main bosses: at least Rare. If the roll is lower, raise it.
  - Potions: 20% from mobs, as before.
- **Fusion (ghép đồ):** in the bag, select 2 or more weapons (no upper limit since v4.3, see below) and press "Ghép đồ". All inputs are consumed.
  - Each input rolls the whole rarity table independently. Its chances are multiplied by its own rarity's fusion factor, [1.0, 1.15, 1.3, 1.5, 1.8] for Normal..Legend (balance addition), and capped at 0.95.
  - Each input yields its highest success, or nothing. The result is the highest rarity across all inputs. If every input yields nothing, the result is nothing ("Ghép thất bại!").
  - Even full Legend inputs can give Normal or nothing.
  - The new weapon's stage `s` = max of the inputs' `s`, so fusing old junk doesn't give current-stage power. Type is random.
  - Show an animated fusion reveal: shaking, glow in the result rarity colour, then the card.
- **Bag:** max 20 weapons (was 12). Fusion has no input limit (v4.3).
- **Weapons store `s`.** Old weapons without `s` get it estimated from their atk.
- **Old rarity migration:** old indices 0..3 (Thường, Hiếm, Sử thi, Huyền thoại) become 0, 1, 3, 4.

### v4.1 LOOT FORMULA (user change, overrides the "roll every rarity independently" rules above)
Use a direct categorical table so that Legend always stays in 5–10%.
- **Mob drop.** Let `t = clamp((speedMult − 1) / 0.5, 0, 1)` and linearly interpolate between two rows (percent):

  | t | none | Normal | Magic | Rare | Epic | Legend |
  |---|---|---|---|---|---|---|
  | 0 | 10 | 35 | 27 | 17 | 6 | 5 |
  | 1 | 4 | 26 | 28 | 22 | 10 | 10 |

  Mini boss: at least Magic. Boss: at least Rare. Raising the floor converts "none" or a lower result into the floor rarity; Legend stays 5–10%. Potion 20% from mobs, unchanged.
- **Fusion.** Every fuse has a FIXED 50% fail (all inputs lost, no result). Otherwise roll a success table interpolated by `q = clamp(Σ(rarity+1) / 25, 0, 1)` over the inputs (2 Normals → 0.08, 5 Legends → 1):

  | q | Normal | Magic | Rare | Epic | Legend |
  |---|---|---|---|---|---|
  | 0 | 40 | 30 | 17 | 8 | 5 |
  | 1 | 15 | 25 | 30 | 20 | 10 |

  Even full Legend can give Normal. Legend given success is always 5–10%. The result stage is still `max(input s)`.
- `fuse()` returns `{weapon|null, failed:bool, q}`. `RARITY[i].chance` / `fuseMult` are no longer used for rolling but can stay for display.

### v4.3 FUSION: NO ITEM LIMIT, SAFER BUTTONS, AREA NAMES (user change)
- **No upper limit on fusion inputs.** The old limit was 5 selected weapons (UI check "Tối đa 5 món" + `Balance.fuse` accepted only 2..5). Now any number >= 2 of eligible weapons can be fused: every weapon except the equipped one (🔒). In practice that is at most 19, because the bag holds 20 (`MAX_WEAPONS`, unchanged). `fuse(weapons)` returns `invalid:true` only for fewer than 2 inputs.
  - **Rule decision:** the formula is unchanged: fixed 50% fail, `q = clamp(Σ(rarity+1)/25, 0, 1)`. `q` just saturates at 1 from Σ = 25 (5 Legends, 7 Epics; a bag full of 19 Normals only reaches 0.76), so extra items never beat the table of 5 Legends (Legend 10% of successes) and a 50% fail always loses everything selected. Result stage is still `max(input s)`.
- **Layout (bag in fusion mode, design space 960×600, tested at 850×392 screens).** The item list scrolls (`.inv-list`, max 270 px in fusion mode). Under the list a pink bar holds, on the left, the warning "50% ghép thất bại…" and "Đã chọn n/N món (cần ít nhất 2)", and on the right the one big primary button **"🔮 GHÉP ĐỒ"** (min-height 68, min-width 300, glowing once 2+ are selected). **Close is a small "✕" (38×38) in the top-right corner of the bag**; there is no bottom "Đóng" and no "Thoát ghép" (the "⚔ Vũ khí" tab leaves fusion mode). Esc/Enter/i still close the bag.
- **Same screen family:** the per-row "Bỏ" (discard) button sat next to "Trang bị" and deleted at once; it now asks "Bỏ <tên>?" with "Thôi" (safe, focused) and "Bỏ đi". The fusion confirm dialog already focuses its safe "Thôi" button.
- **Area names (map labels + area card; the stage-clear dialog does not show area names).** Each name fits its area's boss (areas 4 and 8) or mobs, and the landmark art matches the boss (new painters ratden, frogpond, crabcastle, icefort, pyramid, hive in `render-worker.js`):

  | Area | W1 Meadow | W2 Forest | W3 Beach | W4 Volcano | W5 Fortress |
  |---|---|---|---|---|---|
  | 1 | Làng Kẹo Ngọt | Làng Nấm | Bến Thuyền | Làng Dung Nham | Cổng Pháo Đài |
  | 2 | Vườn Kẹo Mút | Rừng Thông Sương | Vịnh Cọ Xanh | Suối Nóng | Xưởng Bánh Răng |
  | 3 | Cầu Bánh Quy | Gốc Cây Cổ | Ngọn Hải Đăng | Cầu Đá Lửa | Bãi Ống Hơi |
  | 4 (mini boss) | Cống Pho Mát (Vua Chuột Cống) | Đầm Ếch Độc (Vua Ếch Độc) | Lâu Đài Cua (Cua Hoàng Đế) | Đỉnh Quạ Đen (Ninja Quạ Đen) | Tổ Ong Máy (Nữ Hoàng Ong Bắp Cày) |
  | 5 | Cổng Hang Thạch | Cổng Đá Rêu | Cổng Hang Biển | Cổng Lòng Núi | Cửa Thí Nghiệm |
  | 6 | Hang Pha Lê | Vạc Phép Thuật | Vườn San Hô | Mỏ Pha Lê Lửa | Máy Phát Điện |
  | 7 | Hồ Slime Nhầy | Giếng Trăng | Kho Báu Chìm | Lò Rèn Nham Thạch | Băng Chuyền |
  | 8 (boss) | Pháo Đài Gloomo (Gloomo) | Tháp Phù Thủy (Phù Thủy Mèo Mun) | Đồn Cánh Cụt (Tướng Cánh Cụt) | Kim Tự Tháp Mèo (Pharaoh Mèo) | Tháp Lỗi 404 (Lỗi 404) |

### v4.2 POWER CURVE (user-approved): previous world's Legend ≈ next world's Magic
- **Between worlds:** monster HP/def/atk, weapon atk and player base stats all scale by about **×2.5 per world** (world multiplier `M(w) = 2.5^(w−1)`: 1, 2.5, 6.25, 15.6, 39). Calibrate so that a Legend dropped at the last stage of world w hits a normal mob of the first stage of world w+1 about as hard as a Magic of that stage (≈ 3.75 hits, tolerance ±0.5).
- **Inside a world:** monster HP grows about **+10% per stage** (stage k = 0..7 → ×~1.1^k, so stage 8 ≈ 2× stage 1). A Legend from stage 1 of a world should hit an end-of-world mob about like an Epic or Rare of that stage (≈ 2.25–3 hits).
- The hits-to-kill rule (Normal 4.5 … Legend 1.5 on mobs of the weapon's own drop stage) still holds.
- **Player base stats:** player atk and HP grow with level, so that across the 10 levels of a world they follow the same ×2.5. Example: atk(L) ∝ 2.5^((L−1)/10). Old linear formulas are replaced. Enemy damage stays proportional to player max HP (the number of mistakes a kid can survive is unchanged).
- **Save migration:** saved weapons keep `s` and `rarity`, but their `atk` is recomputed once with the new `weaponAtk(s, rarity)` (save version bump).
- **Targets (simulator):**
  - typical kid ≥ 95% stage win, gates reached with ≤ 1 replay;
  - mob fights ~3–5 rounds, mini boss ~5–8, boss ~6–9;
  - struggling kid ≥ 75%, with a reasonable number of replays;
  - report the share of stage starts holding an "effective Legend" (power ≥ the Legend of the current stage) per world.

### Balance API additions (owner A/balance)
`Balance.RARITY` (5 entries with `name`, `color`, `chance`, `fuseMult`); `Balance.weaponAtk(s, r)`; `Balance.makeWeapon(s, r, rng)` (includes `s`); `Balance.dropSpeedMult(avgFrac)`; `Balance.rollRarity(rng, mult)` → `-1..4`; `Balance.rollDrop(s, kind, rng, speedMult)`; `Balance.fuse(weapons, rng)` → `{weapon|null, perItem:[r|-1…]}`; `Balance.migrateRarity(oldR)`; `Balance.MAX_WEAPONS` = 20.

## 1. Game structure

- **5 worlds** = grades (lớp) 1..5. Each world has 2 areas: area 1 is the outdoor theme, area 2 is a dungeon blended with the theme. Each area has 4 stages.
  - Stage 4 of area 1 holds the **mini boss**. Stage 4 of area 2 holds the **main boss**.
- Global stage index `s = (world-1)*8 + (area-1)*4 + (stage-1)`, range 0..39. World-local index `k = s % 8`, range 0..7.

| world | grade | theme id | name | area 2 dungeon name | mini boss | main boss |
|---|---|---|---|---|---|---|
| 1 | 1 | `meadow` | Đồng Cỏ Kẹo Ngọt | Hang Thạch Nhầy | `bingo` (Bí Ngô Quỷ) | `gloomo` (Gloomo – Vua Slime) |
| 2 | 2 | `forest` | Rừng Nấm Sương Mù | Tháp Phù Thủy | `nhen` (Nhện Tơ Rối) | `meomun` (Phù Thủy Mèo Mun) |
| 3 | 3 | `beach` | Bờ Biển San Hô | Hang Đáy Biển | `ma` (Ma Lém Lỉnh) | `camap` (Cá Mập Răng Cưa) |
| 4 | 4 | `volcano` | Núi Lửa Bập Bùng | Lòng Dung Nham | `maygiong` (Mụ Mây Giông) | `rong` (Rồng Khè Lửa) |
| 5 | 5 | `fortress` | Pháo Đài Bánh Răng | Phòng Thí Nghiệm Ngầm | `doi` (Bá Tước Dơi Đêm) | `bulong` (Tiến sĩ Bu Lông) |

- **Hero ids** (the player picks one at New Game; cosmetic only): `sao, tho, robot, meo, cun, nam, cu, rua, khunglong, giot` (Bé Sao Sáng, Thỏ Cà Rốt, Robot Bíp, Mèo Mặt Nạ, Cún Cứu Hỏa, Nấm Pháp Sư, Cú Thông Thái, Rùa Khiên Xanh, Khủng Long Ríu, Giọt Nước Tí Tách).
- **Boss ids** are as in the table above. The art for all 20 comes from `D:\Users\thaidv\villain-art-demo\doodle-cast.html`.
- **Story (shipped in `story.js`, `intro.js`):** the Villain League stole the **Ngọc Số** (Number Gem) and broke it into 5 mảnh (shards); Quái Lỗi (monsters born from wrong sums) pour out; Thầy Cú calls for a Chiến Binh Số (Number Warrior) hero; the guild is the Đội Chiến Binh Số. The kingdom's numbers are going haywire. Each main boss drops one shard. Collecting all 5 restores the gem and shows the ending. Mini bosses drop a page of the "Nhật ký Số Học" (lore) plus loot. A mid-stage chest (1 per stage) can hold a potion or a weapon.

### Stage flow
1. **Stage select = the OVERWORLD map (canvas, §4b) with DOM overlays:**
   - World tabs (locked/unlocked, level-gate text) sit in a top bar with 🏠 / 🎒 / ⚙. Each world is ONE region map (960×600, no scrolling) with its 8 areas as themed landmarks on a winding road, 0–3 stars under cleared areas, a lock on locked ones, and a menacing lair + boss aura on areas 4 (mini boss) and 8 (main boss) while they are open.
   - The chosen hero stands on the current area. Tapping an unlocked area makes the hero WALK along the road (through the areas in between), then the area card (name, boss, recommended level, under-level warning, **"▶ Vào chơi"**) opens. Tapping a locked area shows "Hãy hoàn thành khu vực trước! 🔒". Replaying cleared stages is allowed (tap them like any other area).
   - After a stage is cleared for the FIRST time the stage-clear dialog offers "🗺 Đi tiếp trên bản đồ": the overworld plays the **arrival cutscene** (§4b). Replays have no cutscene; the hero just waits on that area. "Màn tiếp theo ▶" still starts the next stage directly (no cutscene).
   - Stage `s+1` unlocks when `s` is cleared. World `w+1` unlocks when the boss of `w` is beaten.
   - Settings has **"Mở khóa tất cả (phụ huynh)"** behind a parental gate: hold the button 3 s. This lets a 3rd-grader jump straight to world 3. When entering a world above the player's expected level, apply catch-up (see Balance.catchUpLevel).
2. **Map (canvas):**
   - One screen, top-down field, logical size **960×600**.
   - Player moves with WASD/arrows **and** tap/click-to-move. Speed is 170 px/s.
   - There are `Balance.mobCount(s, rng)` wandering mobs (1..4). They wander slowly (40–70 px/s, random targets, pause 0.5–2 s), with 1 s invulnerability after a fled or lost battle.
   - Touching a mob (distance < 46) starts a battle with it.
   - On boss stages the boss stands near the top-center. It is **sealed by a glowing barrier until all mobs are defeated**. Touching the sealed boss shows "Hãy đánh bại hết quái trước!".
   - 1 chest per stage at a random free spot. Touching it opens it once and rolls `Balance.rollChest`.
   - Decor objects (trees/rocks/etc.) have circle colliders. Place them with a seeded RNG and keep them away from spawn points.
   - When all enemies (incl. boss) are defeated, an exit **portal** activates. Entering it marks the stage cleared, computes stars, and returns to stage select.
   - HP persists between battles inside a stage. Each stage starts at full HP.
3. **Battle (canvas + DOM overlay):** see §3.
4. **Defeat:** "Ôi, thua mất rồi! Thử lại nhé 💪". Restart the stage at full HP. Keep the inventory and XP gained; no other penalty.
5. **Story moments:** game intro (after hero select), each world intro, before/after mini boss, before/after main boss, ending after world 5. Shown as dialog boxes with a portrait (worker icon) and "Tiếp ▶".

## 2. Math questions — `window.MathGen` (owner A)

```js
MathGen.generate(grade, d, opts) -> Problem
  // grade 1..5, d in [0,1] (difficulty inside the grade), opts = { rng?: () => [0,1), boss?: bool, recent?: string[] }
  // Problem = { text: '38 + 47', display uses '+', '−' (U+2212), '×', ':' and '?' for missing number, '(' ')' ;
  //             answer: number, answerText: '85' or '4,25' (VN decimal comma),
  //             score: number (difficulty score), kind: string (template id) }
MathGen.check(problem, input) -> boolean   // trims, accepts ',' or '.' as decimal separator, ignores leading zeros/spaces; compares with tolerance 1e-9
MathGen.target(grade, d) -> number         // target difficulty score
```
- **Answers:** always ≥ 0. Every division is exact. Grades 1–4 have integer answers. Grade 5 may have decimals with at most 2 decimal places, always exact.
- **Curriculum** (Vietnam CT GDPT 2018, approximate). Feature introduction is ordered by `d`:
  - **G1:** +/− within 10 → within 20 without carrying → 3-term chains within 10/20 → +/− of tens & two-digit numbers within 100 without carrying → missing number within 20 (`? + 5 = 12`). No ×/:.
  - **G2:** +/− within 100 with carry/borrow → 3-term mixed → × tables 2 and 5, : by 2 and 5 → mixed (`5 × 4 + 12`) → missing number.
  - **G3:** tables 2–9 (× and :) → 2–3 digit × 1 digit → exact division of 2–3 digits by 1 digit → +/− within 1000 then 10000 → order of operations (`45 − 5 × 6`) → parentheses (`(12 + 8) : 4`) → missing factor (`? × 7 = 56`).
  - **G4:** +/− up to 6 digits → × by 2 digits → exact : by 1–2 digits → 3–4 term expressions with precedence & parentheses → smart-calc (`25 × 7 × 4`) → missing number in ×/:.
  - **G5:** decimals: +/− (1–2 dp) → decimal × integer, × 10/100 → decimal : integer (exact) → mixed expressions with decimals → larger integer expressions with parentheses.
- **Algorithm (required):** compute a **difficulty score** for every candidate from its features:
  - digits per operand;
  - carries/borrows;
  - the operation weight (× and : > − > +);
  - multiplication-table hardness (2, 5, 10 easy; 7, 8, 9 hard);
  - number of terms;
  - mixed precedence;
  - parentheses;
  - missing-operand form;
  - decimal places.

  Then:
  - Map `d` to a target score: `target(grade, d)` grows monotonically from that grade's easy end to its hard end. Calibrate it from the actual score distribution of each grade's templates.
  - Generate ~40 candidates from the templates enabled at this `d`, weighting the newest-unlocked templates higher.
  - Pick the candidate whose score is closest to the target (small random tie-break).
  - Avoid repeats from `opts.recent`.
  - `boss:true` shifts `d` up by 0.12 (clamped) and prefers multi-term templates.
- **Tests (tests.html) must show:**
  - mean score is strictly increasing over d = 0, 1/7, …, 1 for every grade (200 samples per point);
  - G(n) at d=1 is harder than G(n) at d=0, and roughly ≤ G(n+1) at d=0.5;
  - 1000 random problems per grade are all valid (exact, non-negative, within range, the answer matches an independent evaluation of the expression text);
  - diversity ≥ 70% distinct texts per 100 samples;
  - a table of 5 sample problems for each grade × d.

## 3. Battle rules — numbers live in `window.Balance` (owner A), flow in game.js (C)

Each round:
1. The enemy "casts" a question: `MathGen.generate(...Balance.difficultyFor(s, kind))`, where kind is `'mob' | 'mini' | 'boss'`. Show the enemy name and a playful attack name, e.g. "Gloomo tung chiêu Bong Bóng Số!".
2. A **15 s** timer starts. The player types on an on-screen numpad (0–9, `,`, ⌫, OK; big keys) or the keyboard (digits, `,`/`.`, Backspace, Enter).
3. **Correct:** the player attacks. `mult = Balance.speedMult(seconds)` gives ≤3 s ×1.6 "Siêu tốc!", ≤6 s ×1.3 "Nhanh!", ≤10 s ×1.0 "Tốt!", else ×0.75 "Chậm một chút". Combo bonus: from the 3rd consecutive correct answer, +10% per streak step, max +30%. The player takes no damage.
4. **Wrong or timeout:** use `Balance.resolveWrong(rng)`:
   - `weak`, 40%: take 100% enemy damage, deal 25%. Text: "Đánh hụt lực…".
   - `miss`, 30%: take 100%, deal 0. Text: "Trượt!".
   - `block`, 22%: take 30%, deal 0. Text: "Đỡ được!".
   - `dodge`, 8%: take 0, deal 0. Text: "Né được!".

   **Always show the correct answer** afterwards ("Đáp án đúng: 85") for 2 s. Learning matters more than punishment.
5. Show the damage numbers and HP bars. Repeat until one side reaches 0 HP.
6. **Win:** XP via `Balance.xpReward`, possible level-up ("Lên cấp!" with full heal), and a loot roll via `Balance.rollDrop`. A dropped weapon pops up with rarity color, name, +ATK, and a compare/equip button.
7. **Potions:** a button usable once per round before answering. It heals 40% max HP. Carry max 5; start a new game with 2.

### Formulas (starting values; A tunes them with the simulator and reports the final numbers)
- Player level L (1..30): `maxHp = 50 + 8(L−1)`, `atk = 10 + 2(L−1)`. `xpToNext(L) = 15 + 10L`.
- Expected level at stage s: `1 + round(0.6 s)`.
- Damage to enemy: `max(1, round((atk + weaponAtk) × mult × 100/(100+def) × rand(0.9, 1.1)))`.
- Enemy HP is chosen so that at the *expected* player stats (expected common weapon, average mult 1.15) it takes about:
  - **mob:** 3 correct answers (k=0) growing to 4 (k=7);
  - **mini:** 6;
  - **boss:** 9.
- Enemy damage: expected `maxHp` / 6 (mob), / 5 (mini), / 4 (boss) per wrong answer. `def = 5 + 2s`.
- Weapons: `weaponAtk(s, rarity) = round((3 + 0.8 s) × [1, 1.6, 2.4, 3.5][rarity])`.
  - Rarities: 0 Thường (gray), 1 Hiếm (blue), 2 Sử thi (purple), 3 Huyền thoại (orange). **Higher damage = rarer.**
  - Types: `sword, wand, pencil, ruler, hammer`. Names are kid/school-themed, e.g. "Bút Chì Thần", "Thước Kẻ Sấm Sét", "Kiếm Gỗ Tập Sự", "Búa Cục Tẩy", "Đũa Phép Phân Số" + rarity adjective.
- Drops:
  - **mob:** weapon 30% with rarity weights [72, 21, 6, 1], potion 20%.
  - **mini:** always a weapon, weights [0, 55, 35, 10], plus the lore page.
  - **boss:** always a weapon, weights [0, 0, 65, 35], plus a shard.
  - **chest:** potion 50% / weapon 50% with weights [50, 35, 13, 2].
- XP rubber-band:
  - if `L < expected − 1`: XP ×2;
  - if `L > expected + 2`: XP ×0.5.

  `catchUpLevel(s)` returns the level to bump a player up to when they jump ahead using "unlock all".
- Stars: 3★ = accuracy ≥ 90% and average answer time ≤ 7 s; 2★ = accuracy ≥ 70%; else 1★.
- Inventory: max 12 weapons. Auto-suggest equip if better. Can discard.

### `window.Balance` API (exact)
```js
Balance.stageIndex(world, area, stage) -> s;   Balance.stageInfo(s) -> {world, area, stage, k, grade, theme, dungeon, kind:'normal'|'mini'|'boss'}
Balance.expectedLevel(s); Balance.player(level) -> {maxHp, atk}; Balance.xpToNext(level)
Balance.monster(s, kind) -> {maxHp, atk, def, xp}          // kind 'mob'|'mini'|'boss'
Balance.difficultyFor(s, kind) -> {grade, d}               // d from k: mob d = k/7 (+ small jitter ±0.04), mini/boss boss flag
Balance.speedMult(seconds) -> {mult, label}
Balance.comboBonus(streak) -> number                       // 0, 0.1, 0.2, 0.3
Balance.damageToEnemy({atk, weaponAtk, def, mult, rng}) -> int
Balance.resolveWrong(rng) -> {outcome:'weak'|'miss'|'block'|'dodge', takenMult, dealtMult, label}
Balance.enemyDamage(s, kind, takenMult, rng) -> int
Balance.xpReward(s, kind, playerLevel) -> int
Balance.weaponAtk(s, rarity); Balance.makeWeapon(s, rarity, rng) -> {id, type, rarity, atk, name}
Balance.rollDrop(s, kind, rng) -> {weapon?:Weapon, potion?:bool}
Balance.rollChest(s, rng) -> {weapon?:Weapon, potion?:bool}
Balance.mobCount(s, rng) -> 1..4                           // grows with k; boss/mini stages 1..3 mobs + the boss
Balance.stars(correct, total, avgSeconds) -> 1..3
Balance.catchUpLevel(s) -> level
Balance.RARITY = [{name:'Thường', color:'#868e96'}, {name:'Hiếm', color:'#1c7ed6'}, {name:'Sử thi', color:'#7048e8'}, {name:'Huyền thoại', color:'#f08c00'}]
Balance.rng(seed) -> () => [0,1)                           // mulberry32
```
**Balance simulation (tests.html):** simulate all 40 stages in order with a "typical kid" (80% accuracy, answer time lognormal around 6 s) and a "struggling kid" (60%, ~9 s). Include drops, potions and level-ups. Print a table per stage:
- expected vs actual level;
- average rounds per mob, mini, and boss fight;
- win rate per fight;
- HP left.

**Targets:**
- typical kid: mob fights 3–5 rounds, boss 9–13 rounds, ≥ 95% stage win rate;
- struggling kid: ≥ 75% stage win rate (with retries it can always progress).

Tune the numbers until the targets are met, and report them.

## 4. Rendering — Worker + OffscreenCanvas (owner B), driven by game.js (C)

**Mandatory architecture** (this is the user-approved approach; it was smooth, and earlier versions lagged the whole browser):
- `render-worker.js` defines `function RENDER_WORKER_MAIN(){ ... }`. game.js creates the worker with `new Worker(URL.createObjectURL(new Blob(['('+RENDER_WORKER_MAIN.toString()+')()'], {type:'text/javascript'})))`. Never use a file URL for the worker; file:// blocks it.
- **Canvas:**
  - main does `canvas.transferControlToOffscreen()`;
  - the worker uses `getContext('2d', {willReadFrequently:true, alpha:false})` so drawing happens on the CPU in the worker, not in the browser-wide GPU process.
- **Frame loop:**
  - the worker runs `self.requestAnimationFrame`, capped at 30 fps;
  - a **500 ms watchdog** falls back to a `setTimeout` loop if rAF never fires (headless);
  - never use a plain setTimeout loop when rAF works;
  - adaptive FPS: draw cost > 14 ms → 20 fps, > 24 ms → 15 fps.
- **Pause** when main sends `{type:'visibility', hidden:true}` (main listens to `visibilitychange`).
- **Doodle look:**
  - reuse the pen kit from doodle-cast.html (`ell, ellR, line, fill, hatch` — the bounding-box version that batches strokes into one `stroke()` —, `shape, blob, eye, smile, fangs, ...`);
  - boil (line jitter) changes ~7.5×/s using 3 seeds.
- **Caching (required for speed):**
  - **characters:** pre-render each needed character (hero / boss / mob look / weapon) at the needed pixel size into OffscreenCanvas sprites: 3 boil variants × (eyes open, blink). At runtime draw the sprite with transforms only (bob, squash, lunge, shake, flash via `globalCompositeOperation`).
  - **backgrounds:** pre-render the map background and battle backdrop once per stage.
  - **live drawing:** only small things are drawn live (portal swirl, fx, damage numbers).
- **Canvas size:** logical 960×600; backing store = CSS size × devicePixelRatio (cap 2).

### Messages main → worker
```js
{type:'init', canvas: OffscreenCanvas, cssW, cssH, dpr}          // transfer canvas
{type:'resize', cssW, cssH, dpr}
{type:'visibility', hidden: bool}
{type:'stage', stage: {s, theme, dungeon, seed, decor:[{kind, x, y, r}], chest:{x,y}, portal:{x,y}}}   // pre-render bg
{type:'world', world: {w, theme, nodes:[{x,y,kind,name,k}×8], chain:{pts:[x,y,…], cum:[…], nodeU:[×8], total}, regions:[name1,name2]}}   // overworld layout (Overworld.layoutMsg + region names): pre-renders the world's background layer (cached)
{type:'scene', scene}                                            // latest scene; worker draws the latest it has
{type:'icon', reqId, what:{hero|boss|mob|weapon}, size}          // -> reply {type:'icon', reqId, bitmap: ImageBitmap} (transfer)
```
- Decor kinds per theme:
  - meadow: `tree, flower, candy, rock`
  - forest: `mushroom, pine, stump, fern`
  - beach: `palm, shell, coral, rock`
  - volcano: `lavarock, crystal, deadtree, vent`
  - fortress: `gear, pipe, crate, lamp`
  - dungeon variants: add `pillar, torch, bones` (cute, not scary) and a darker stone floor tinted with the theme.
- `what` examples: `{hero:'tho'}`, `{boss:'gloomo'}`, `{mob: MobLook}`, `{weapon: {type, rarity}}`.

### Scene (main sends ~30×/s; coordinates in logical 960×600)
```js
{
  mode: 'map' | 'battle' | 'overworld' | 'intro' | 'blank',      // 'intro': see §4c
  t: seconds,                         // game clock for animation
  map: {                              // when mode==='map'
    player: {x, y, dir: 1|-1, moving: bool, hero: 'tho'},
    mobs:   [{id, x, y, dir, moving, look: MobLook}],
    boss:   null | {id, x, y, bossId, sealed: bool},
    chest:  null | {x, y, open: bool},
    portal: null | {x, y, active: bool},
    target: null | {x, y}             // tap-to-move marker
  },
  battle: {                           // when mode==='battle'
    theme, dungeon,
    player: {hero, hpFrac, weapon: null | {type, rarity}},
    enemy:  {mob: MobLook} | {bossId},  enemyHpFrac, enemyIsBoss,
    fx: [{id, kind, value?, label?, t0}]  // kinds below; worker animates by (t − t0), fx lasts ≤ 1.2 s
  }
}
```
- **fx kinds:**
  - `playerAttack` (value = dmg, label e.g. "Siêu tốc!", crit if label = 'Siêu tốc!'): player lunges, weapon swoosh, enemy shakes/flashes, number pops;
  - `playerWeak` (small number);
  - `playerMiss` ("Trượt!");
  - `enemyAttack` (value = dmg): enemy lunges, player shakes/red flash, red number;
  - `block` (shield icon + small number);
  - `dodge` (player hops aside, "Né!");
  - `heal` (green +number, sparkles);
  - `levelUp` (stars burst);
  - `enemyDefeated` (enemy puffs into doodle smoke + stars);
  - `castQuestion` (enemy glows / wiggles while casting).
- HP bars, names, the question and the numpad are **DOM** (owner C), placed over the canvas. The worker draws characters, backgrounds and fx only.

## 4b. Overworld (stage select) — `js/overworld.js` (logic) + `drawOverworld` in render-worker.js (art)

**Layout / road.** `Overworld.LAYOUT[w] = {theme, nodes:[8 × {x, y, kind, name}]}`: `(x, y)` is the *door* (the hero stands there, the landmark rises above it, the name label and stars sit below). Areas 1–4 = region A (outdoor theme), 5–8 = region B (dungeon biome, darker); a river / hedge / reef / lava river / wall with a bridge separates them. The road is ONE Catmull-Rom polyline `Overworld.chain(w)` = entry from the left screen edge → area 1 … area 8 → exit through the right edge, sampled every 5 px (`pts`, `cum`, `nodeU[i]` = distance of area i). Road pieces: `0..6` = area i → i+1, `7` = exit to the next world, `8` = entry from the previous world.

**Hero / routing.** The hero's position is a single distance `u` along the chain, so routing is "move `u` to `nodeU[target]`" (`route(a,b)` lists the areas passed; walking back or re-tapping mid-walk just retargets). Speed 250 px/s with ease-in/out; dust puffs every 0.15 s while moving (max 8, 0.55 s life); facing follows the road direction.

**State machine** (`Overworld.create(world, at)` → `st`; `update(st, dt)`; `takeEvents(st)`):
- `idle` → `walkTo(st, node)` → `walk` → event `arrive {node}` → idle (game opens the area card).
- `travel(st, plan)` → `cut` (cutscene, `plan(s, wasCleared, nextOpen, stars)` decides): `null` for a replay; otherwise `{kind:'next'|'world'|'pop', world, from, to, nextWorld, stars}`.
  - `next`: `pop` (0.9 s: hero pops in on the cleared area, its stars fly in) → `road` (1.05 s: the road to the next area draws itself in crayon dots with a pencil tip; the next area is still shown **locked**) → `break` (0.6 s: the lock cracks and bursts, area opens) → `walk` (auto-walk) → `settle` (0.45 s) → event `cutDone {world, node, skipped}` (game opens that area's card).
  - `world` (after the world's main boss): `pop` → `road` (the exit road) → `break` (exit lock) → `walk` off the right edge → `fadeout` (0.6 s to paper) → event `switchWorld {to}` (game switches tab/music) → `fadein` (0.5 s) → `enter` (hero walks in from the left edge to area 1) → `settle` → `cutDone`.
  - `pop`: only the stars pop (next area still locked by the level gate, or the very last stage).
  - `skip(st)` (tap anywhere during a cutscene; the DOM overlay ignores pointers while `cut`): jumps to the natural end state, delivering a pending `switchWorld` exactly once, then `cutDone {skipped:true}`.
  - events `sfx {name}` carry sound cues (`win`, `chest`, `portal`).
- game.js builds the *view* each frame from the save (`owView(w)`: per area `state: 'locked'|'open'|'next'|'cleared'`, `stars`, `boss` code; `roads[9]` 0/1; `exitLocked`); `Overworld.scene(st, t, view, hero)` applies the cutscene overrides (locked until the lock breaks, road progress, hidden stars while popping) and returns the scene below. Unlock / catch-up / parental unlock-all logic is unchanged (`stageUnlocked`, `worldUnlocked`, `worldLevelOk`).

**Scene (mode `'overworld'`):**
```js
{ mode:'overworld', t, ow: {
    world: 1..5,
    hero:  {x, y, dir:1|-1, moving, hero:'H12', pop: 0..1},        // pop < 1: appearing (scale/alpha pop-in)
    nodes: [8 × {state:'locked'|'open'|'next'|'cleared', stars:0..3, boss: null|'V31'}],
    roads: [9 × 0..1],                                              // fraction drawn with bright dots (0 = only the baked road bed)
    exitLocked: bool,                                               // lock on the exit road (worlds 1–4)
    dust:  [{x, y, a}],                                             // a = age in seconds
    pops:  null | [{node, n, a}],                                   // stars flying onto a cleared area (a = seconds since pop start)
    brk:   null | {node: 0..7 | -2 (exit), a: 0..1},                // lock break animation
    fade:  0..1,                                                    // paper overlay (world travel)
    at: node } }
```
Tap-to-play: `Overworld.hitNode(w, x, y)` (logical coordinates; the hit area is the landmark above the door). Tapping a node whose stage is locked → toast, otherwise `walkTo`; tapping the node the hero stands on opens its card at once.

**Rendering / performance (hard requirement: steady 30 fps, also on Android).**
- Per world the **background** (sea + waves, region A / B land as a union of circles with ink coast, crayon hatching, tufts and decor from the stage decor kinds, the border band with a bridge, the road bed with faint dots, 8 landmarks + name labels, "Lớp N" exit sign, region ribbons) is rendered ONCE into a layer at the current backing scale, cached in a **byte-capped LRU** (`owLayers`, budget 40 MB, **16 MB when `lowMem`**; the world being shown and the one just built are never evicted; counted in the `cachestat` bytes; dropped on resize and rebuilt lazily from the stored layouts). game.js posts `{type:'world'}` when it enters a world and BEFORE a world travel, so the layer is built outside the cutscene. The layer is blitted 1:1 at whole device pixels (`blitLayer`).
- Live per frame (all small): the bright dotted road for the open pieces (one dashed stroke, two passes) + the pencil tip while a road draws, node marks (pulse ring on the next area, lock / stars sprites, lock-break shards, boss aura `drawAura(…, fl = 0.5)` + boss sprite on open lair areas), dust, star pops, the hero (cached cast sprite, squash/stretch steps, bob, lean, facing flip, shadow), the fade overlay.
- `render-test.html?view=overworld|overworld-travel&w=1..5&prog=N[&at=seconds][&bench=N][&main=1]` drives the same `Overworld` machine and the worker with fake saves; `bench=N` freezes a worst case (hero mid-walk with dust, a boss aura on, a road drawing) and reports `DRAWMS avg/med/p90`. Measured (headless Edge, CPU raster, `main=1&bench=100`, dpr 1, 960×600; each worst case frozen): `overworld` w1 prog3 (mini-boss aura, hero mid-walk, dust) median 0.9–1.1 ms / p90 ≤ 1.7; w3 prog7 (main-boss aura) 1.1–1.4 / ≤ 2.0; w5 prog5 0.7–1.1 / ≤ 1.4; `overworld-travel` pop 0.5–0.7 / ≤ 1.2, road drawing 0.5–0.8 / ≤ 1.3, lock break 0.8–1.8 / ≤ 2.4, walk 1.0–1.9 / ≤ 3.0, world fade 0.4–0.9 / ≤ 1.5; lowmem 0.9–1.0 / ≤ 1.9. At dpr 2 (1920×1200 backing, layer 8.8 MB) the same scene is median 2.8 ms / p90 3.9 ms. Building one world layer takes ~8 ms (first one ~40 ms). Budget: median < 14 ms, p90 < ~16 ms.
- Debug in the real game: `?debug&auto=overworld&clear=N` (first N stages cleared), `?debug&auto=overworld-travel&clear=N[&at=T][&hold=1]` (cutscene of stage N−1, fast-forwarded T s, frozen).

### MobLook (generated by game.js; rendered by worker)
```js
{seed, theme, body:'blob'|'round'|'tall'|'cloud'|'box'|'bug', color:'#rrggbb', accent:'#rrggbb', eyes:1|2|3,
 top:'none'|'horns'|'ears'|'antenna'|'leaf'|'crown', mouth:'fangs'|'grin'|'o'|'teeth', feet:bool, tier:0..3, name}
```
- `tier = floor(k/2)`. Higher tier means a bigger mob (scale 1 + 0.1·tier), extra spikes/marks, and an angrier face, so kids *see* monsters getting tougher.
- Palettes per theme:
  - meadow: pinks/greens;
  - forest: purples/browns;
  - beach: blues/teals;
  - volcano: reds/oranges;
  - fortress: greys/teals/brass.
- Names are per theme + tier, e.g. "Slime Kẹo", "Bọ Kẹo Mút", "Nấm Lém", "Cua Cáu Kỉnh", "Đá Lửa Nhỏ", "Bánh Răng Gầm Gừ".

## 4c. Story intro cutscene — `js/intro.js` (logic + overlay) + `drawIntro` in render-worker.js (art)

A ~55 s stop-motion storybook of 8 beats (4-8 s each) that tells the start of the story, using the game's own crayon renderer and cast sprites. The words are the shipped canon of `story.js` (Ngọc Số stolen and broken into 5 mảnh by the Villain League, Quái Lỗi born from wrong sums, the 5 mảnh held by the 5 main bosses, Thầy Cú the mentor); the Thầy Cú twist is NOT spoiled. The whole game uses this wording; "Khe Nứt" / "Lõi Khe Nứt" no longer exist (tests.html checks it).

| # | id | picture (bg layer) | subtitle (≤ 2 lines) |
|---|---|---|---|
| 0 | kingdom | sunny meadow + castle, floating friendly digits, the glowing Ngọc Số (a pentagon of 5 coloured shards) floats in the sky, 4 kids hop (`day`, slow pan to the castle) | Đây là Vương Quốc Số. / Ngọc Số giữ cho các con số luôn đúng. |
| 1 | steal | the gem trembles, then breaks (flash, shake) into its 5 shards that fly away, day sky turns to dusk, kids shout "!", digits blown away (`day` → `night`) | Liên Minh Phản Diện cướp Ngọc Số / và đập vỡ nó thành 5 mảnh! |
| 2 | monsters | 6 Quái Lỗi hop out of a dark hole, wrong sums with red crosses (`night`) | Quái Lỗi chui ra từ phép tính SAI. / Chúng làm các con số hỏng hết! |
| 3 | lords | the 5 main bosses (V01 V10 V46 V40 V50) pop in one by one, each holds a numbered glowing shard = a mảnh Ngọc Số (`night`) | Năm tên trùm giữ năm mảnh Ngọc Số. / Gom đủ, Ngọc Số sẽ lành lại. |
| 4 | chaos | digits and symbols fly around, "1 + 1 = 5", kids with "?" (`chaos`) | Mất Ngọc Số, các con số rối tung! / Một cộng một thành năm! |
| 5 | owl | guild hall: Thầy Cú calls out (sound arcs), the player's hero hops forward with a star burst (`hall`) | Thầy Cú gọi: Cần một Chiến Binh Số! / Ai giỏi toán sẽ cứu Vương Quốc? |
| 6 | setoff | sunrise road toward the 5 far lands (1..5); the 5 numbered shards glow in the sky, the hero leads, friends follow, Thầy Cú flies ahead (`road`, pan) | Đánh bại Quái Lỗi và năm tên trùm, / lấy lại 5 mảnh Ngọc Số! |
| 7 | title | title card "VƯƠNG QUỐC SỐ HỌC", confetti digits, everybody + the 5 lords small behind (`title`) | Lên đường nào, Chiến Binh Số! |

**Flow / UI.** A beat plays `dur` s (the art idles on), is held `HOLD` = 1 s (up to 2.5 s while its narration still talks), then the next one starts by itself; a tap / Enter / Space / → starts the next beat at once (taps in the first 0.4 s of a beat are ignored); "Bỏ qua ⏭" (top right) / Esc ends it; after the last beat it ends by itself after 6 s or on a tap. Overlay (DOM, `css/intro.css`): big subtitle box at the bottom, 8 progress dots, a "Chạm để tiếp ▶" hint. Narration: `assets/voice/intro-N.mp3` (edge-tts vi-VN-HoaiMyNeural, 260 KB in total) played with an `<audio>` element when sound is on (`save.sound`); a missing file or blocked autoplay just means a silent intro. Music: `Music.scene('overworld', 1)` (music.js is untouched).

**When it plays.** Automatically once on New Game, after the hero select (the chosen hero stars in beats 5-7) and before the rookie ceremony dialog (`Story.intro`) and the world map. The flag is `save.seen.story`, set when the intro starts. Saves that already have a hero are migrated to "seen" (`Intro.migrate`, called from `normalizeSave`), and a later New Game keeps the flag, so nobody is forced through it twice. Replay: "📖 Xem lại truyện" on the title screen and in Settings (title / world map only); afterwards the game returns to where the kid was. With no hero (fresh title) the story shows a group of 4 friends. Debug: `?debug&auto=intro&beat=N&at=SECONDS&hold=1&hero=H12|none`.

**Scene (mode `'intro'`)** — `Intro.scene(st)`:
```js
{ mode:'intro', t: seconds since the beat started (may exceed dur), intro: { beat: 0..7, n: 8, star: 'H12' | null, cast: ['H12','H01','H02','H03'] } }
```
Messages: `{type:'introwarm', cast, star}` (queues the first background layers + the cast / lord / mob / owl sprites as idle jobs, tag `intro`; async mode only) and `{type:'introend'}` (drops the intro layers, cancels queued intro jobs).

**Rendering (30 FPS budget).** `drawIntro(o, t)` is a pure function of (beat, t). Stop-motion: poses are held 1/8..1/10 s (`smf`), hop / pop-in use stepped keyframes, characters get a tiny deterministic cut-out wobble (`hz`) and the sprite boil seed (3 variants) changes with the pose, the background trembles by one device pixel at 6 fps, a paper fade-in starts every beat. Backgrounds (`day night chaos hall road title`) are pre-rendered once as 1120 px wide layers (960 + 160 px of pan room), cached in a byte-capped LRU (`inLayers`, 48 MB, 20 MB with lowMem), built by the job queue (the next beat's layer is queued while the current one plays) and blitted 1:1 at whole device pixels with a whole-pixel pan; only characters, digits (cached `inkText`), the crack strokes, orbs and a few glow blits are live. Cast sprites are the normal cached cast sprites (hero 150 px, boss 150, Thầy Cú 230, mobs 92).
- `render-test.html?view=intro&beat=N[&bt=SECONDS][&hero=H12|none][&bench=N][&play=1][&async=1][&lowmem=1][&main=1]`: frozen beat (default moment per beat) or the real state machine (`play=1`).
- Measured (headless Edge, `main=1`, CPU raster, dpr 1, 150 frames from bt=0.3): median / p90 ms per beat 0..7 = 1.3/2.8, 2.2/3.3, 1.8/2.4, 4.0/6.5, 3.7/6.2, 1.8/2.7, 2.0/3.1, 4.5/5.8.

## 5. game.js (owner C) also does
- Title screen; New Game (hero select with portraits from worker icons) / Continue.
- Settings: sound on/off, unlock-all (parental gate), "📖 Xem lại truyện" (replays the intro, title / world map only), reset save (confirm).
- Save to localStorage key `mathrpg.save.v1`: `{hero, level, xp, hp?, potions, weapons[], equippedId, cleared:{[s]: stars}, shards:[], lore:[], unlockAll}`. Save after every battle / stage / equip.
- HUD on map: hero portrait, level, HP bar, XP bar, potions, equipped weapon, shards (5 slots), stage name, ⏸ menu.
- Inventory panel (DOM): weapon list with rarity colors and ATK, Equip / Discard.
- Sound: tiny WebAudio synth effects (correct, wrong, hit, crit, level up, chest, portal). Off by default if `prefers-reduced-motion`? No: sound is on by default with a toggle.
- Main-thread logic runs on `requestAnimationFrame`. It sends the scene at ≤30 Hz and must stay light (no canvas drawing on main).
- Keyboard + touch friendly. Must work at 1366×768 and on a tablet in landscape.

## 6. Testing without Node
There is no Node/Python on this machine. Verify with headless Edge and console logs:
```bash
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --window-size=1300,900 --timeout=12000 \
  --enable-logging=stderr --v=0 --screenshot="<scratch>/x.png" "file:///D:/Users/thaidv/math-rpg/tests.html" 2>&1 | grep -o "CONSOLE.*"
```
- Headless quirks:
  - worker `requestAnimationFrame` does NOT fire (the watchdog timer path is used);
  - console from setInterval may need `--timeout` ≥ 12000;
  - read screenshots with the Read tool.
- Keep code readable. Pretty-print data and avoid megabyte one-liners.
