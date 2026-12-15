# Session B (House Edge): questions for the owner

Each question has the default taken tonight and what changes if you answer differently.

1. **Store title.** Default: the codename "House Edge" on the title screen, marked in
   `content/strings.en.json` as a codename. Changes: one string.
2. **How much of the finger loss is shown.** Default: implied. The reveal says "Wrong. The House takes
   a finger.", the screen cuts to black for 1.5 s, and the glove on the table shows a bandaged stump
   from then on. Changes: the cut and the glove model.
3. **Live odds by default.** Default: off, in the pause menu ("Live odds"). Changes: one setting.
4. **Whether the House's man speaks.** Default: he does not. Changes: the remarks layer (B3), none built.
5. **Sound tonight.** There are no sound files, and the spec prefers your own recordings. Default: silent,
   or code-made placeholders only (drone, pulse, simple clicks), which are synthesis in code, not
   generated audio. Changes: if you would rather have silence until your foley exists, say so.
6. **Time per case is short.** Scripted hands with no thinking time take about 12 s per case when
   holding Watch and 26 s when tapping one round at a time (B2 report). The spec's "about two
   minutes" per case and 60 to 75 minutes for the campaign rest on how long a person deliberates.
   Default: keep the spec's timings (1.2 s per round, 9 per second fast, 6.5 s first reveal) until a
   playtest measures real players. Changes: the round time, the fast rate, the reveal length.
7. **Which two endings.** Default: split on whether the House ever had to sew fingers back on (any night
   restart in the run). Alternatives: split on fingers left at the end, or on how many marks were
   struck. Changes: one condition in `src/ui/hud.ts` and four strings.
