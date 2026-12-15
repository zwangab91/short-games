# Context: the brief, the evidence, the ten candidates

Why these games, in a form a session can absorb in five minutes. Figures are developer-reported
unless marked "est." (a third-party estimate). Nothing here is needed to write code; it explains
the constraints the specs impose.

## 1. The brief

On 12 December 2026 Thariq (@trq212) wrote on X that he would love more high-quality "short
form" games: ones he would play for 30 minutes to an hour and pay $5 for. He was quoting a post
from @threejs of 11 December with a video credited to @loouis___.

Read here as: premium, finishable, one-sitting games at about $5, not a feed of mini-games.

Not known: what the quoted clip shows. x.com does not allow automated reading, so the post's
text came from a search index and the video was never seen. If the clip turns out to show a
particular kind of game, that is worth a second look at the ranking.

## 2. Games like this that sold

| Game | Team | Price | Result | What it shows |
|---|---|---|---|---|
| Buckshot Roulette | 1 | $2.99 | 8M copies | One room, one table, one mechanic, a horror skin. itch.io first, then Steam |
| The Exit 8 | 1 | $3.99 | 3M copies | A corridor and a rule. Later the top paid iPhone game in Japan for a month (Sensor Tower) |
| A Game About Digging A Hole | small | $4.99 | 1M+ copies | A chore, an upgrade loop, a few hours |
| Bills Must Be Paid | 2, seven months | $6.99 | 330,000 in 20 days | A short incremental. Wishlists went from 528 to 61,000 after its demo |
| Sir, We Have an Orc Problem | 2, about four months | | 200,000 in 20 days | A short incremental made in four months |
| Shift At Midnight | 1 | $9.99 | about 1M in its launch month (est.) | Horror with a job and rules. Cited for House Edge |
| Potato Please | | $9.99 | about 448,000 since 3 Nov 2026 (est.; range 201,000 to 971,000) | Cited for Low Tide |
| Playrooms | | $6.99 | about 232,000 since 4 Nov 2026 (est.); 98% positive | Cited for Low Tide |
| Iron Lung | 1 | | about 310,000 on Steam (est.); a film that opened at $21.5M | One room, instruments only |
| KinitoPET | 1 | $5.99 | about $1.6M gross (est.) | Desktop horror |
| Summerhouse | 1, eight months | $5 | 120,000 in about two weeks; $339,000 net | A toy with no goals |
| Townscaper | 1, about a year | | about 380,000 on Steam by May 2021 | The same |
| Minami Lane | 2, six months | $4.99 | $750,000 gross; median play 2 h 09 min | Tiny and warm |
| Kabuto Park | | | 20,000 in week one | The same |
| The Past Within | 4, with an audience | $6 | 1M+ on Steam | Two-player communication puzzle |
| Just Volleyball | 1 | $7.99 | 100,000+ in two and a half days (Nov 2026) | Online sport with physics |
| Bombanana | Lefto Studio | $7.99 | 1M in 10 days (Sep 2026) | Friend-group chaos |
| Worst Class Ever | 8 | $6.99 | 1M in 12 days (Nov 2026) | The same |
| Meccha Chameleon | 2 | about $6 | 20M in 63 days | The same, at the far end of luck |
| Slotbound | 1, coded with AI | | $1.33M in its first week; took a year to make | AI-coded games can sell; it was not quick |

And games that did not, despite the same ingredients:

| Game | What happened | Lesson |
|---|---|---|
| Terra Toy ($4.99 terrain sandbox) | 14 reviews | A toy without a striking look sells nothing |
| AI Agent Lover ($4.99, approve or deny) | No reviews | A topical mechanic is not a game |
| Trees Hate You | 1.15M hours watched on Twitch, about 36,000 copies (est.) | Being watched is not being bought |
| No Asteroids | First-week estimates from two trackers disagree by a factor of two to four (296,000 against 73,000 to 146,000) | Treat every "est." as a range |

## 3. Base rates

- About 300 of roughly 20,000 Steam releases in 2025 grossed $1M: 1.5% (Alinea, est.).
- The median 2026 release had earned $1,728 by September (est.).
- 54 idle games were released on Steam in one week of late August 2026.
- In November 2026 the ten best-selling new releases by units, leaving out Football Manager, were
  all priced $6.99 to $9.99, and those with play-time data ran about 4.5 hours. Hence $4.99 for
  the one-hour games and $6.99 or more for the longer ones.
- The median price of the 50 best-selling new releases fell 20% between February 2023 and
  October 2025 (GameDiscoverCo).
- Web-technology games are growing on Steam: Electron's share of the games GameDiscoverCo scans
  rose from 1.6% to 4.4% during 2026.
- Games carrying Steam's AI disclosure have about half the reviews of those without (Game Oracle,
  31,003 paid releases; the author does not claim the label is the cause).

Most games fail. The plan is therefore several cheap attempts with gates between them, not one
long build.

## 4. What this means for design

1. **One place, one mechanic.** Every solo hit above fits in a sentence and a room. Scope that a
   single developer can finish is the scope that sold.
2. **A moment that reads in five seconds.** The shotgun, the anomaly in the corridor, the hole.
   House Edge has the stamp and the 10,000-round reveal; Big Wave has the dark line climbing the
   beach. Every spec names its moment, and the reel scripts capture it.
3. **A demo before a launch.** It is how unknown games collect wishlists (Bills Must Be Paid).
4. **$5 to $8.** Below $5 leaves money on the table against the 2026 charts; the brief says $5.
5. **Short is fine; under two hours has a cost.** Steam refunds any purchase with under two hours
   played inside fourteen days. One developer of a short game reported a 21% refund rate, where
   5 to 8% was typical in a 2021 survey by GameDiscoverCo. Buckshot Roulette and The Exit 8 are
   proof it can be lived with. An endless mode is cheap insurance.
6. **Playing with friends multiplies.** The three largest results in the table are friend-group
   games. They are also the hardest to build, which is why the online games are gated behind a
   solo success.
7. **Speed.** Ideas in these genres are copied within weeks, and a neighbour can take a title
   (it already happened to "House Edge"). Reach a public demo quickly.
8. **Human-made content.** See `docs/platform.md`, section 4.

## 5. The ten candidates

Ranked by expected return for one developer working with Claude Code, weighing the evidence
above, reuse between games, and how much depends on art or networking.

| # | Game | Genre | Length | Shares | Status |
|---|---|---|---|---|---|
| 1 | House Edge | Horror casino and inspection sim | 60 to 75 min, plus endless | Odds engine ideas from Second Guess | **Building** (Session B) |
| 2 | Big Wave | Short incremental on a real water simulation | 2 to 3 h | Water core | **Building** (Session C) |
| 3 | House Edge: Full Table | Online asymmetric co-op and social deduction, 2 to 4 players | 20 min sessions | House Edge's rules and room | Parked until a strong G3 for game 1 |
| 4 | Low Tide | First-person physics chore: drain a valley | 3 to 4 h | Water core | Parked until the water core has passed G1 |
| 5 | Scram | Asymmetric co-op communication puzzle, 3 players | 15 min shifts | Networking with game 3 | Parked |
| 6 | Tidewater | Goal-free harbour-building toy | Open-ended | Water core | Parked; needs an artist |
| 7 | Birdie | Online physics badminton | 3 min games | Networking | Parked |
| 8 | Dead Air | One-room instrument horror | About 1 h | Kit audio | Parked; cheapest to try |
| 9 | On Call | Desktop horror with a scripted fake AI agent | About 90 min | Kit | Parked; needs the owner's writing |
| 10 | Star Party | Small cosy stargazing sim | 2 to 3 h | Kit | Parked; needs an illustrator |

Games 2, 4 and 6 share one water simulation. Games 3, 5 and 7 share one networking layer that
does not exist yet. Each brief in `docs/games/` gives the pitch, the evidence for and against, a
prototype slice and a gate.

## Sources

Links kept from the research. Others were read and not kept; look a figure up again before
quoting it outside this repo.

- [Buckshot Roulette at 8M (KitGuru)](https://www.kitguru.net/gaming/joao-silva/buckshot-roulette-hits-8-million-sales-console-port-gets-delayed/)
- [The Exit 8 passes three million (Gematsu)](https://www.gematsu.com/2026/09/the-exit-8-sales-top-three-million)
- [A Game About Digging A Hole passes one million (PCGamesN)](https://www.pcgamesn.com/a-game-about-digging-a-hole/one-million-sales)
- [Minami Lane: six months of development, $750k (How To Market A Game)](https://howtomarketagame.com/2024/12/18/minami-lane-6-months-of-development-750k-revenue/)
- [Summerhouse sells 120k (Game World Observer)](https://gameworldobserver.com/2024/03/29/summerhouse-sales-120k-copies-solo-dev-friedemann)
- [Just Volleyball tops 100,000 in two and a half days (Niche Gamer)](https://nichegamer.com/just-volleyball-tops-over-100000-copies-on-steam-in-two-and-a-half-days/)
- [Bombanana: a million in ten days (AllKeyShop)](https://www.allkeyshop.com/blog/en-gb/bombanana-1-million-steam-sales-10-days-news-d/)
- [Worst Class Ever: a million in twelve days (Global Esports News)](https://www.global-esports.news/general/worst-class-ever-1-million-copies-sold-in-twelve-days-update-roadmap-announced/)
- [Kabuto Park: 20k in its first week (GamingTrend)](https://gamingtrend.com/news/kabuto-park-hits-20k-sales-in-first-week)
- [Iron Lung film opening (PocketGamer.biz)](https://www.pocketgamer.biz/iron-lung-movie-breaks-out-at-box-office-with-215m-opening-weekend)
- [54 idle games in a week (PC Gamer)](https://pcgamer.com/gaming-industry/steam-week-in-review-54-idle-games-released-on-steam-last-week-and-many-look-eerily-similar)
- [A developer on refunds of a short game (GamesRadar)](https://gamesradar.com/games/dev-tells-valve-to-fix-steams-exploitable-2-hour-refund-policy-as-over-55-000-players-refund-his-short-game-and-even-brag-about-it-in-reviews)
- [Median revenue on Steam (Game World Observer)](https://gameworldobserver.com/2026/09/01/the-median-revenue-of-games-on-steam-has-been-declining-for-12-consecutive-years)
- [Alinea Analytics on 2025 releases](https://alineaanalytics.substack.com/p/the-top-new-2025-games-by-players)
- [GameDiscoverCo: November 2026's top new games](https://newsletter.gamediscover.co/p/november-2026s-top-new-pc-and-console)
- Game Oracle on AI disclosure: [part 2](https://www.game-oracle.com/blog/ai-part2), [update](https://www.game-oracle.com/blog/ai-update-2)
