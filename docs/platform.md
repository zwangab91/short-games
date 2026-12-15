# Platform: Steam first

Decision: **Steam first** (Windows, plus a Linux build for Steam Deck). **The browser build of the
same code is the free demo.** iOS and Android come later, as ports of a game that has already
sold on Steam. This file gives the reasons, the release pipeline and its dates, the AI-disclosure
rule, the store assets the owner must supply, and the conditions for a mobile port.

Figures are developer-reported unless marked "est.". Each claim names what it rests on.

## 1. Why Steam, why not mobile first

**The games this plan imitates went Steam first and phones last.**

| Game | Path | Sales |
|---|---|---|
| Buckshot Roulette (solo, $2.99) | itch.io 28 Dec 2023, Steam 4 Apr 2024, Xbox 8 Jul 2026. No official mobile version. | 8M copies |
| The Exit 8 (solo, $3.99) | Steam 29 Nov 2023, Switch Apr 2024, PlayStation Aug 2024, Xbox Jan 2025, iOS 28 Mar 2025, Android 31 Mar 2025 | 3M copies |
| A Game About Digging A Hole ($4.99) | Steam 7 Feb 2025; mobile port announced Aug 2025 | 1M+ copies |
| Balatro (solo; $9.99 on phones) | PC and consoles Feb 2024, iOS and Android 26 Sep 2024 | 1M copies in its first month on PC and consoles. On phones, about $1M in its first week (AppMagic est.) and almost $4.4M in two months |

The Exit 8 reached phones 16 months after Steam and then did well there (most-downloaded paid
iPhone game in Japan from 16 Aug to 15 Sep 2025, per Sensor Tower). That month brackets the
release of its film in Japan on 29 August 2025, so its best month on phones followed fame earned
elsewhere. Balatro shows the same order. That is the pattern to copy: prove the game on Steam,
then port.

**Paying up front is normal on Steam and rare on phones.** Sensor Tower's State of Gaming 2026:
96% of mobile game downloads are free-to-play (99% on Google Play). Steam's premium revenue was
$11.7B in 2025, up 13% on the year. A $5 one-sitting game is the ordinary product on Steam and an
exception on the App Store.

**Mobile adds cost before the first sale.** Google Play requires new personal developer accounts
(created after 13 Nov 2023) to run a closed test with at least 12 testers opted in for 14
continuous days before production access. Apple charges $99 a year. Neither is a reason not to
port a hit; both are reasons not to start there.

**Fees favour phones, and it is not enough.** Steam keeps 30% of a game's first $10M. Apple keeps
15% from developers earning under $1M a year (Small Business Program). Google keeps 10% of a
developer's first $1M a year, plus a 5% billing fee when Play's own billing is used (in force in
the US, UK and EEA since 30 June 2026, other regions through 2027). On a $4.99 sale before tax
that is about $3.49 from Steam and about $4.24 from either phone store, 21% more per copy. That
does not make up for selling a paid game where 96% of downloads are free.

**Discovery.** Steam has a free, scheduled way for an unknown game to collect wishlists (demos and
Next Fest). Bills Must Be Paid had 528 wishlists two months after announcing and 61,000 at launch
after its demo. Phones have pre-orders and pre-registration, but no demo festival and no
wishlist that an unknown paid game can fill for free.

What would change this decision: a game whose core only works on touch, or a publisher offering a
funded mobile launch. Neither applies to the ten candidates.

Competing reading: the mobile absence of Buckshot Roulette may be a choice of that
developer rather than evidence about the market, and The Exit 8's strong iOS showing suggests
phones can be a large second act. Both readings point the same way for a first release.

## 2. What "Steam first" asks of the code

- A desktop build (Electron) for Windows x64 and Linux x64. macOS is optional and later (it needs
  an Apple developer account for signing; from memory, check before promising it).
- Through the kit's `Platform` interface: achievements, saves that Steam Cloud syncs, a pause when
  the overlay opens, a leaderboard for endless modes, the right language at first launch.
- Full controller play, with on-screen prompts that follow the device last used. The Steam Deck
  is a 1280x800 screen held at arm's length: no text smaller than about 12 px at that size (from
  memory of Valve's Deck guidance; check the current page before the Deck review).
- A demo cut of each game from the same code (`VITE_DEMO=1`), because Steam demos are separate
  apps with their own builds.
- The same web build, hosted, as the browser demo. It ends on a "wishlist on Steam" screen that
  calls `platform.openStorePage()`.

Details: `docs/tech.md`.

## 3. The release pipeline, with Valve's rules

All from Valve's Steamworks documentation unless marked.

1. **Onboarding** (owner): digital paperwork, then identity, tax and bank verification. Valve's
   post of 30 Nov 2026 says new sign-ups are waiting longer than normal.
2. **App fee**: $100 per game, recoupable after $1,000 in adjusted gross revenue. **A game cannot
   release until 30 days after its fee is paid.** Pay for House Edge and Big Wave as soon as
   onboarding allows, so the clock runs while the games are built.
3. **Store page**: must pass review (typically 3 to 5 business days; Valve asks for at least 7
   days of margin and says reviews are currently delayed). **A "coming soon" page must be public
   for at least two weeks before release.** Wishlists only start once the page is up, so the page
   should go live as soon as there is art and a trailer that shows the real game, long before the game is done.
4. **Demo**: a separate app linked to the base game, with its own build review (from memory, not
   from a page read this month).
5. **Build review** before release (same caveat).
6. **Release.**

### Next Fest

| | |
|---|---|
| February 2027 | **Cancelled.** Valve, 30 Nov 2026: "We're canceling this edition to give us time to make improvements for future Next Fests." Reasons given: a large increase in submissions causing review delays, a need to rework how the fest presents games, and slow onboarding. Not rescheduled. Older copies of Valve's page still show it as planned; the current page is titled "CANCELLED". |
| **June 2027** | **14 to 21 June 2027.** Register by 25 April (11:59 pm). Trailers pulled 3 May. Demo build and store page due 10 May for the Press Preview on 3 June; everything due 24 May. Requires a published store page and a publicly playable demo at the start. The game must release after 21 June. |
| After | Summer Sale starts 24 June 2027. October 2027 is the next planned Next Fest. |

A game can take part in Next Fest **once**. Whether withdrawing before the fest starts keeps
eligibility for a later one is not stated on the pages read; confirm in Steamworks before relying
on it.

None of the themed sales on Valve's early-2027 calendar (a third-party listing of it was read, not
Valve's own page) fits House Edge or Big Wave.

### Working timeline

| When | What |
|---|---|
| Mid December | Sessions start. Owner starts onboarding. |
| Early January | Browser slices of House Edge and Big Wave. Gate G1 playtests. |
| January | Campaign content. Owner commissions capsule art, rewrites text, pays app fees. |
| Late January | Store page submitted for the lead game. |
| February | "Coming soon" page live. Browser demo and Steam demo go out together. |
| Two weeks later | Gate G3 verdict (thresholds in `HANDOFF.md`). |
| Strong | Register by 25 April, hold for the June Next Fest, release after the Summer Sale has ended. The cost of holding is about four months of no revenue and time for imitators. |
| Middling | Release within weeks (after the 30-day and two-week minimums), skip Next Fest, move to the next game. |
| Weak | Shelve the game. Keep the kit. |

## 4. AI disclosure

Valve's Content Survey asks developers to disclose generative AI use, and the store shows the
answer on the game's page. The current wording (Valve's documentation, read this month) defines
pre-generated AI content as "Any kind of content that ships with your game and is consumed by
players", says it "includes content such as artwork, sound, narrative, localization, etc.", and
adds "Efficiency gains through the use of these tools is not the focus of this section."

What follows for this repo:

- **Code written by Claude is not what the section is about.** Valve's own sentence says so.
- **Text that players read is.** Dialogue, placards, tutorial lines and store-page copy written by
  Claude are AI-made narrative under that wording. So sessions write placeholders, marked
  `ai-draft`, and the owner writes the shipped text. If the owner would rather keep AI-written
  text, the honest route is to mark it `ai`, set `aiDisclosed` in the game's
  `content/provenance.json`, and tick the box on Steam. The tooling supports both; it does not
  support shipping AI text unmarked.
- **Translations are.** A machine-translated Chinese build needs the disclosure. A human
  translator does not.
- **Art and audio are.** None is AI-generated here, with no exceptions.
- **Unsettled: visuals drawn by code.** A candle flame from a shader, a table built from boxes, a
  hum synthesised in WebAudio: the result is produced by code, and Claude wrote the code. Valve's
  text does not say whether that counts. The ledger records such things as `procedural` so the
  owner can answer the survey truthfully either way. This is the owner's call (owner task 9).

Why it matters commercially: Game Oracle's study of 31,003 paid Steam releases found that games
carrying the disclosure had about half as many reviews. The author does not claim the label
causes that; low-effort games are over-represented among the disclosed. It is still the best
number available, and it argues for not needing the label.

The rule is enforced by `tools/provenance.mjs` (`npm run provenance`, and `-- --release` before
any public build).

## 5. Store assets the owner must supply

Sizes from Valve's documentation (stored copies from October 2026; recheck on upload).

| Asset | Size (px) | Notes |
|---|---|---|
| Header capsule | 920 x 430 | Title only; no quotes or other text |
| Small capsule | 462 x 174 | Logo should nearly fill it |
| Main capsule | 1232 x 706 | |
| Vertical capsule | 748 x 896 | |
| Screenshots | 1920 x 1080 or larger, 16:9 | At least 5, gameplay only |
| Page background (optional) | 1438 x 810 | |
| Library capsule | 600 x 900 | |
| Library header | 920 x 430 | |
| Library hero | 3840 x 1240 | No text at all; keep the subject inside the central 860 x 380 |
| Library logo | 1280 wide and/or 720 tall | Transparent PNG, logotype only |

Capsules are the most-seen images a game has. Commission them from a person; budget and choice of
artist are the owner's. Screenshots and trailer footage come from the game's reel mode
(`docs/tech.md`) captured on a real GPU.

## 6. The browser demo

- The same Vite build, hosted as a static site, and uploaded to itch.io as an HTML5 game. Hosting
  is the owner's choice (Second Guess already runs as a static site on Render). **A deploy is a
  publication: sessions ask first.**
- **House Edge's demo must be playable by touch on a phone held sideways** (current iOS Safari and
  Android Chrome). Most people who see a clip are holding a phone; this lets them play at once,
  with no store app, and it is the first step of a later port. Big Wave's demo is desktop-only
  for now, because many phones cannot run the water solver (`docs/water-core.md`, section 8).
  Nothing has been tried on a phone yet.
- It contains the demo cut only, never the full game.
- It makes no network requests after loading and carries no analytics. To see where Steam visits
  come from, use tagged links to the store page and Steam's own traffic reports (Steamworks has a
  UTM report; from memory, confirm in the partner site).
- It ends on a screen with one button: wishlist on Steam.
- itch.io limits for HTML5 uploads (file count and size) are not checked here; Session A confirms
  them when packaging.

## 7. When to port to phones

Open a mobile port for a game when all of these hold. The numbers are working thresholds chosen
here.

1. It has shipped on Steam and earned back its costs, with reviews at 85% positive or better.
2. It plays well with one thumb. House Edge does (tap, hold, stamp). Big Wave probably does. The
   first-person and online games do not without redesign.
3. The owner is willing to take on two more storefronts.

How: wrap the same web build with Capacitor (9.2.0 was current on npm when this was written), map
touch through the kit's input layer, sell it as a paid app at the Steam price, keep it offline.
Budget for: Google's 12-tester, 14-day closed test on new personal accounts; Apple's review; the
water games' need for float render targets, which many phone GPUs lack (a half-float formulation
would be needed; see `docs/water-core.md`). China is a real premium mobile market (Human: Fall
Flat sold 2M mobile copies in six days there at 12 yuan, including TapTap, which takes no revenue
share on paid games beyond a 5% payment fee) but needs a publisher and a licence, so it is a
partner conversation, not a build task.

Store fees are in section 1.

## Sources

Valve:
[Steam Direct fee](https://partner.steamgames.com/doc/gettingstarted/appfee) ·
[Onboarding](https://partner.steamgames.com/doc/gettingstarted/onboarding) ·
[Content Survey, AI section](https://partner.steamgames.com/doc/gettingstarted/contentsurvey) ·
[Coming soon](https://partner.steamgames.com/doc/store/coming_soon) ·
[Release process](https://partner.steamgames.com/doc/store/releasing) ·
[Next Fest](https://partner.steamgames.com/doc/marketing/upcoming_events/nextfest) ·
[Next Fest June 2027](https://partner.steamgames.com/doc/marketing/upcoming_events/nextfest/june_2027) ·
[Next Fest February 2027, cancelled](https://partner.steamgames.com/doc/marketing/upcoming_events/nextfest/feb_2027) ·
[An update on February 2027 Next Fest](https://store.steampowered.com/news/group/4145017/view/696530069632320391) ·
[Store graphical assets](https://partner.steamgames.com/doc/store/assets/standard) ·
[Library assets](https://partner.steamgames.com/doc/store/assets/libraryassets)

Phone stores:
[Apple, App Store Small Business Program](https://developer.apple.com/app-store/small-business-program/) ·
[Google, expanded billing choice and lower fees (24 Jun 2026)](https://android-developers.googleblog.com/2026/06/play-expanded-billing.html) ·
[Google Play service fees](https://support.google.com/googleplay/android-developer/answer/16954621) ·
[Google Play testing requirement for new personal accounts](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)

Coverage and data:
[Sensor Tower, State of Gaming 2026 (PDF)](https://investgame.net/wp-content/uploads/2026/02/2026-02-26-sensor_tower__state_of_gaming_2026__en_wp.pdf) ·
[GameDiscoverCo on Steam's cut and its tiers](https://newsletter.gamediscover.co/p/revealed-the-numbers-behind-steams) ·
[Balatro on phones: almost $4.4M in two months (PocketGamer.biz)](https://www.pocketgamer.biz/balatro-nears-44m-on-mobile-amid-a-sudden-spending-surge) ·
[The Exit 8: platforms, film and chart dates (Wikipedia)](https://en.wikipedia.org/wiki/The_Exit_8) ·
[80.lv on the cancellation](https://80.lv/articles/steam-next-fest-february-2027-cancelled-as-valve-struggles-with-game-submissions) ·
[GameBrief on the cancellation](https://www.gamebrief.net/blog/steam-next-fest-february-2027-cancelled-whats-next) ·
[PC Gamer on the AI form's wording](https://www.pcgamer.com/software/ai/steam-updates-ai-disclosure-form-to-specify-that-its-focused-on-ai-generated-content-that-is-consumed-by-players-not-efficiency-tools-used-behind-the-scenes/) ·
Game Oracle on AI disclosure and reviews ([part 2](https://www.game-oracle.com/blog/ai-part2), [update](https://www.game-oracle.com/blog/ai-update-2)) ·
[The Exit 8 passes three million (Gematsu)](https://www.gematsu.com/2026/09/the-exit-8-sales-top-three-million) ·
[Buckshot Roulette at 8M, console ports delayed (KitGuru)](https://www.kitguru.net/gaming/joao-silva/buckshot-roulette-hits-8-million-sales-console-port-gets-delayed/) ·
[A Game About Digging A Hole passes one million (PCGamesN)](https://www.pcgamesn.com/a-game-about-digging-a-hole/one-million-sales)

Read earlier in this project without a link kept here: the Bills Must Be Paid wishlist figures
and the Human: Fall Flat and TapTap figures. Look them up again before quoting them outside this
repo.
