## 1. What one watched round is worth

| Prop | Gaff | Fair | Rigged | Info per look (nats) | Looks for 90% | Looks for 95% | Acc. after 5 | after 10 | after 20 | Tool | Tool vs watching |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Coin: heads pays the House | heavy | 0.500 | 0.700 | 0.085 | 21 | 31 | 67% | 74% | 82% | scale (6 wick) | 2.5x |
| Coin: heads pays the House | shaved | 0.500 | 0.630 | 0.035 | 51 | 77 | 62% | 66% | 72% | scale (6 wick) | 6.0x |
| Die: six pays the House | loaded | 0.167 | 0.333 | 0.076 | 23 | 35 | 67% | 74% | 81% | float test (6 wick) | 2.7x |
| Die: six pays the House | tapped | 0.167 | 0.280 | 0.038 | 47 | 71 | 62% | 67% | 73% | float test (6 wick) | 5.4x |
| Raffle drum: your colour is 5 of 20 | short | 0.250 | 0.100 | 0.082 | 22 | 33 | 68% | 75% | 82% | peek in the drum (8 wick) | 2.2x |
| Raffle drum: your colour is 5 of 20 | light | 0.250 | 0.140 | 0.039 | 45 | 68 | 62% | 67% | 74% | peek in the drum (8 wick) | 4.7x |
| High card: ten-or-face for the House | stacked | 0.308 | 0.500 | 0.078 | 23 | 34 | 66% | 73% | 81% | UV lamp (7 wick) | 2.3x |
| High card: ten-or-face for the House | salted | 0.308 | 0.423 | 0.029 | 61 | 92 | 61% | 65% | 71% | UV lamp (7 wick) | 6.1x |
| Wheel: 12 pockets, House sector of 3 | magnet | 0.250 | 0.420 | 0.066 | 27 | 40 | 66% | 72% | 79% | spirit level (6 wick) | 2.1x |
| Wheel: 12 pockets, House sector of 3 | tilt | 0.250 | 0.360 | 0.029 | 61 | 92 | 61% | 64% | 70% | spirit level (6 wick) | 4.9x |
| Slot: advertised 1 hit in 5 | starved | 0.200 | 0.080 | 0.063 | 28 | 43 | 67% | 72% | 79% | open the back (8 wick) | 2.5x |
| Slot: advertised 1 hit in 5 | tight | 0.200 | 0.120 | 0.024 | 73 | 110 | 60% | 64% | 69% | open the back (8 wick) | 6.5x |
| Shell game: you should win 1 in 3 | palmed | 0.333 | 0.167 | 0.076 | 23 | 35 | 67% | 74% | 81% | mirror (5 wick) | 1.5x |
| Shell game: you should win 1 in 3 | slow | 0.333 | 0.220 | 0.032 | 54 | 82 | 62% | 66% | 72% | mirror (5 wick) | 3.6x |

## 2. Night budgets (wick)

| Night | Cases (prop/gaff/chance it is rigged) | Careful player uses (mean) | Budget (1.25x, rounded up to 5) |
|---|---|---|---|
| Night 1 - the coin | coin/heavy/50% (no tool), coin/heavy/50%, coin/heavy/50% | 81 | 105 |
| Night 2 - the die | die/loaded/50%, die/loaded/50%, coin/shaved/50% | 94 | 120 |
| Night 3 - the drum, cards | drum/short/50%, cards/stacked/50%, die/loaded/50% | 78 | 100 |
| Night 4 - the wheel | wheel/magnet/50%, wheel/magnet/50%, cards/stacked/50% | 94 | 120 |
| Night 5 - the informant | coin/shaved/75%, wheel/tilt/25%, die/tapped/75%, drum/light/25% | 122 | 155 |
| Night 6 - slots, shells | slots/starved/50%, shell/palmed/50%, slots/tight/50% | 113 | 145 |
| Night 7 - a quiet night | cards/salted/20%, die/tapped/20%, wheel/tilt/20%, shell/slow/20% | 120 | 150 |
| Night 8 - the last audit | coin/shaved/50%, slots/tight/50%, cards/salted/50%, wheel/tilt/50% | 184 | 230 |

## 3. Nine kinds of player over the campaign (27 cases, 5 fingers, night restarts with 2)

| Player | Wrong stamps per 100 | Night restarts (mean) | Finishes with no restart | Wick used on first pass | Wick budget |
|---|---|---|---|---|---|
| careful (stops at 95% sure, uses tools) | 9 | 0.1 | 91% | 773 | 1125 |
| steady (stops at 90% sure, uses tools) | 10 | 0.2 | 87% | 510 | 1125 |
| steady, never uses tools | 13 | 0.4 | 70% | 804 | 1125 |
| hasty (stops at 75% sure) | 22 | 1.7 | 24% | 263 | 1125 |
| watches 10 and decides | 30 | 3.7 | 6% | 270 | 1125 |
| watches 5 and decides | 35 | 5.6 | 1% | 135 | 1125 |
| accuses on a streak of 3 (12 looks) | 40 | 7.7 | 0% | 232 | 1125 |
| always stamps RIGGED | 54 | 25.6 | 0% | 0 | 1125 |
| always stamps FAIR | 45 | 10.7 | 0% | 0 | 1125 |

## 4. Graveyard Shift: choosing the candle (2 fingers, no restarts; mean cases cleared)

| Candle | Top-up per correct stamp | Careful | Steady | Hasty | Pick? |
|---|---|---|---|---|---|
| 120 | 30 | 19.1 | 18.2 | 6.5 |  |
| 120 | 40 | 20.7 | 18.3 | 6.3 | **chosen** |
| 120 | 50 | 20.9 | 18.2 | 6.1 |  |
| 150 | 30 | 20.8 | 19.8 | 6.6 |  |
| 150 | 40 | 23.1 | 20.3 | 6.4 |  |
| 150 | 50 | 23.6 | 20.1 | 6.2 |  |
| 180 | 30 | 21.3 | 19.9 | 6.6 |  |
| 180 | 40 | 22.4 | 19.6 | 6.6 |  |
| 180 | 50 | 24.2 | 19.2 | 6.8 |  |

Chosen: careful closest to 20, careful at least one case ahead of steady, hasty under 8.

## 5. Graveyard Shift with a candle of 120, +40 per correct stamp (3,000 shifts each)

| Player | Cases cleared (mean) | Median | Stamps in the dark per shift |
|---|---|---|---|
| careful (stops at 95% sure, uses tools) | 20.4 | 18 | 0.0 |
| steady (stops at 90% sure, uses tools) | 18.1 | 16 | 0.0 |
| steady, never uses tools | 13.5 | 12 | 0.0 |
| hasty (stops at 75% sure) | 6.5 | 5 | 0.0 |
| watches 10 and decides | 5.0 | 4 | 0.0 |
| watches 5 and decides | 3.8 | 3 | 0.0 |
| accuses on a streak of 3 (12 looks) | 3.0 | 2 | 0.0 |
| always stamps RIGGED | 2.1 | 2 | 0.0 |
| always stamps FAIR | 2.0 | 1 | 0.0 |

targets hold
