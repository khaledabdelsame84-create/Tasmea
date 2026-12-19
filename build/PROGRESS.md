# Tasmea full rebuild — working notes (for the build agent)

This file is the persistent state of the full-feature rebuild. The user asked for
ONE final release only when everything is done (no interim builds, no user pings).
Release discipline and the full feature list live in the parent task message; keep
this file updated at every commit so any future run can resume without re-discovery.

## Repo / release facts
- Push: git over HTTPS, credential helper reads /home/sandbox/.vault/github-token-2ddc96/password
  (vault login "GitHub token", sandbox access pre-approved).
- Live: https://khaledabdelsame84-create.github.io/Tasmea/ (Pages from main, root index.html).
- CI (.github/workflows/android.yml) triggers only on android_app/**, windows_installer/**,
  workflow changes -> index.html commits do NOT trigger builds and do not notify anyone.
  Final release: touch android_app (e.g. bump a version comment) so CI rebuilds APK+setup.exe+release.
- sw.js CACHE name must be bumped with every shipped index.html change.
- Icon is FINAL (ornate green mushaf + headphones, theme #0a3026). Do not change.

## Design decision (user-delegated, then user-amended)
- THREE selectable themes in Settings, shared DOM/logic, CSS-class skins:
  A "ورقة المصحف" (warm mushaf paper, gold ayah numbers), B "ليل الفجر" (night-green,
  glowing current word, gold mic), C "المسار" (default: green header, per-ayah progress
  strip, accuracy ring, white ayah card, big primary mic button, bottom tabs).
- Bottom tabs: تسميع / تقدّمي / اختبار / إعدادات. Theme choice persists (localStorage).
- Settings screen also carries the qira'a selector (Hafs/Warsh), per user.

## Feature list (from parent brief, all required before release)
1. Redesign keeping ALL existing logic (recognition, surah auto-fill range, auto-advance, khatma msg).
2. Comprehensive settings (riwaya, theme, reciter, offline downloads, session options,
   mistake-review options, reset/clear data).
3. Test mode: hide text until asked, repeat missed ayahs.
4. Mistake log persisted across sessions + spaced-repetition review.
5. Session report (ayahs recited, mistakes, score) + browsable history.
6. Self-correcting error feedback (said vs correct + how to fix, Husary replay for that spot).
7. Grading: numeric score + percentage per surah and per session.
8. Mutashabihat test (data: build/mutashabihat.json, 1413 pairs, generated from the
   embedded Hafs text by word-overlap >= 50% on content words; verify samples before ship).
9. Final test over chosen surah/scope.
10. Progress evaluation over time + personalized suggestions from mistake history.
11. Qira'at: Hafs (default; Husary audio + word timings) and Warsh (data READY, see below).
    Other riwayat: list as "قريبًا" only. UI must note listen-from-word unavailable for Warsh.
12. Offline mode: download Al-Husary per-ayah audio per surah; app fully offline
    (everyayah sends CORS *, so Cache API works; sw must serve cached cross-origin audio).
13. Tajweed/tashkeel prototype: honest, experimental label; compare timing patterns vs
    Husary word timings (no audio DSP); never present guesses as rulings.

## Warsh data (DONE, verified 2026-12-03)
Sources:
- Text + numbering map: github.com/kmbenjel/musammi data/riwayat/warsh/{data.json,to_hafs.json}
  (6214 Madani-numbered ayahs; to_hafs.json maps "s:a" (Madani) -> global Kufi ayah id 1..6236).
  NOTE: machine-generated Warsh orthography (contains U+06D2 ے etc.), NOT the Madani mushaf
  print. Known limitation found: writes نُنشِرُهَا at 2:259 where classical Warsh reads
  نُنْشِزُهَا. ملك يوم الدين (1:4 Kufi) and مُصَيْطِرٍ (88:22) are correct. Treat as good
  beta-quality text; flag in final report.
- Audio: everyayah.com/data/warsh/ three reciters. Numbering verified by per-surah file
  counts for ALL 114 surahs + faster-whisper transcription of samples:
  - warsh_ibrahim_aldosary_128kbps: Kufi numbering, all 114 counts match Hafs counts.
    001001=basmala, 001004 = "ملك يوم الدين" (whisper). USE DIRECT Kufi file numbers.
  - warsh_yassin_al_jazaery_64kbps: Kufi numbering, all 114 match. 001004 = ملك (whisper).
  - warsh_Abdul_Basit_128kbps: MADANI numbering except surahs 26 and 67 (Kufi there).
    001001 = الحمد (no basmala), 001003 = ملك يوم الدين (whisper). Use build/ab_map.json:
    kufi ayah -> his file number (0 = no separate file: Fatiha 1:1 basmala).
- Cross-check passed: whisper of aldosary 002259 == Abdul Basit 002258 (same ayah content),
  exactly the Kufi/Madani offset to_hafs.json predicts (Madani 2:258 = Kufi 2:259).
- build/warsh.json: complete Kufi-numbered Warsh text, 114 surahs, 6236 ayahs, no holes
  (80 Kufi-only split ayahs rebuilt by DP word-alignment; basmala of Al-Fatiha = Hafs text).
- build/ab_map.json: per surah {kufi_ayah: madani_file_number} for Abdul Basit.
- Cross-source text agreement: musammi data.json == Tanzil-parsed Warsh (Yousr-Allah repo).
- Husary Hafs audio: everyayah.com/data/Husary_64kbps/SSSAAA.mp3 (CORS *, cacheable).
- Word timings TM[] (Husary, from quran.com API v4 recitation 6) exist ONLY for Hafs.

## Build layout (planned; builder assembles root index.html)
- build/hafs.json (Q), build/timings.json (TM), build/warsh.json, build/ab_map.json,
  build/mutashabihat.json — data, done.
- build/src/*.js|css|html + build/build.py — app source (WIP), assembles single-file
  index.html (same delivery shape as v15). Old engine (norm/wlev/step/handleErr/
  pause-resume/wake-lock) ports over unchanged where possible — see git history v15.

## Status — COMPLETE (2026-12-03, release build-7)
- [x] Warsh verification + data assets
- [x] Mutashabihat dataset (1413 pairs; samples verified: 2:255~3:2, 16:110~16:119, 30:36~42:48)
- [x] App rewrite (structure + 3 themes + all 13 features)
- [x] sw.js offline-audio support (tas16-audio cache) + cache bumped (tasmee-v16-3)
- [x] Browser verification at 390x844: all 3 themes, 4 views, riwaya switch, mut flow, audio via real tap; jsdom boot clean
- [x] Fixes during verification: action bar hidden off-tasmee; tajCheck wired into onWords; trusted tap on تسميع tab exits test/mut mode; mut quiz resets mode at end
- [x] Final release build-7: tasmee.apk (45.8MB) + tasmee-setup.exe (403KB), CI run 47163569598 success; final report sent to parent
Known caveats: Warsh text beta (نُنْشِرُهَا at 2:259 vs classical نُنْشِزُهَا); tajweed experimental (timing only); mic/wake-lock/APK install need a real device.

## 2026-12-03 20:45 — mushaf page view + regressions shipped (sw tasmee-v17-5)
- Fixed parent's 3 regressions: per-ayah block w/ fixed number column; view bottom padding clears action bar at all font steps (verified p604 bottom @ fs-l); theme-b hidden boxes + mushaf frame contrast (gold #e3c766/#c9a227 overrides).
- 604-page Madinah view: scopes surah/page/juz/hizb/rub', page frame (juz right/surah left, footer page no, ۞ markers, banners+basmala except 1/9), auto-next page, khatma @604, history carries scope. Warsh forced to surah mode + note.
- Pagination verified: quran.com v4 vs alquran.cloud, 6236 ayahs, 0 page / 0 juz / 1 rub' mismatch (15:49, adjudicated to quran.com via ۞ in shipped text).
- Visually verified 390x844 all 3 themes, fs s/m/l, hidden+revealed, p1/2/42/293/604, juz30, warsh note. jsdom smoke clean.
- Reported to parent with 5 screenshots. Awaiting next feedback.
- GOTCHA: real CSS source is build/src/style.css (index.css does NOT exist — a phantom was accidentally committed once and removed). JS views in session.js/views.js. sw cache version in root sw.js. build.py assembles index.html.

## 2026-12-03 20:50 — parent round-2 fixes (sw tasmee-v17-6)
- Count "٦ vs ١٥" was a misread of Arabic-Indic digits; counts verified correct on live DOM (600=21,601=17,602=14,603=14,604=15,293=11,48=1). Stats line now bigger/bolder + proper Arabic plurals via ayatWord() (آية واحدة/آيتان/آيات/آية).
- Bottom action bar (#actions) now opaque full-width backdrop — no content bleed-through mid-scroll.
- load() now resets #view-tasmee scrollTop=0 — page changes used to keep old scroll (explained "2 ayahs + empty space").
- Header overlap: measured appheadBottom==viewTop (no structural overlap); header opaque already.
- LESSON: never partial-string-patch JS lines with mixed Arabic; rebuild the whole line from git orig + ASCII-safe regex. Two broken pushes (~30s live) caught by jsdom immediately.

## 2026-12-03 21:57 — "surah picker dead" live bug (sw tasmee-v17-7)
- Live page verified healthy: real taps, all 5 scopes, 3 themes, surah change commits (يس 1–83), console clean.
- Root cause: Khaled's phone stuck on a dead-JS cached shell from the two broken pushes ~20:47 (he was testing then). Static HTML ships <select id="sura"> EMPTY (filled by JS boot) → dead shell = inert/empty picker = his exact symptom.
- Fix: boot watchdog in build.py head (checks __TASMEE_OK 2.5s after window load + 12s fallback; overlay offers one-tap SW/cache clear + reload). Flag set at end of views.js boot().
- Remediation told to parent: Khaled closes & reopens the app once.
- Headless artifact noted: synthetic single tap on <select> may commit adjacent option (in-page popup) — test-stack artifact, not app bug.

## Stall guard (sw tasmee-v17-8, commit a57ec38, Dec 3 22:34)
- Matcher audit over ALL 6,236 ayahs / 77,797 words (harness.js, harness2.js): 0 self-match failures; modern-orthography (marks stripped) 0 fails; hamza-seat-dropped 0 fails. norm() unchanged. Near-miss note: "نبئ"->"نبي" vs "نبا" passes thr 0.667>=0.66 by epsilon.
- Real hang mechanism: ASR revising earlier tokens misaligns st.cur; repeat-lookback can eat the current word; pure silence. Recognition keeps delivering so handleErr never fires.
- Fixes: (1) onWords revision resync (prevAllKey prefix compare -> st.cur=0+tent=st.pos); (2) stall watchdog in session.js: TICK 1s; silence >8s -> one killRec+resetSpeech+startRec; still silent -> showStall; no-progress >15s -> showStall. Timings overridable via window.__STALL_*.
- UI: #stallbar with #stallWord + استمع لهذه الكلمة (btnListenWord pattern, j0 = word index within ayah) / متابعة المحاولة (reset+restart) / تخطَّ الكلمة (rev=true, pos++, errCount+logMistake said='(تخطّي)').
- jsdom stubbed-recognizer test (/tmp/stall_test.js): 5:27 fed word-by-word -> 8/24; silence -> rec restarted, stallbar at ~2.1s showing «قُرْبَانًا»; skip -> 9/24 with 1 logged mistake; rest fed -> 24/24, report shown, 0 errors.
- Live verified on cloud browser (mobile viewport): sw tasmee-v17-8 served, __TASMEE_OK true, 114 surahs, stallbar hidden on boot, 0 console errors/warnings.

## No-rewind fix (sw tasmee-v17-9, commit ed15257, Dec 3 22:49)
- Root cause of "stalls then back to first word of the ayah": handleErr reset st.pos to ayah start + un-revealed the ayah when no word timings (okT=false); the spurious err came from post-restart transcript loss (resetSpeech dropped segs + st.cur=0) meeting real-device result quirks.
- Fix 1: softResetSpeech + segsBase + mergeSegs — restarts (stall guard, onend, onerror, resume, stall retry/skip) keep st.cur and merge the old transcript into the new session (append for fresh results, replace for persistent Android results). startRec consumes segsBase; resetSpeech (start session, pause, error-repeat) clears it.
- Fix 2: handleErr never moves st.pos nor clears rev[]; correction plays, session resumes at the same word. Messages: "استمع للآية كاملة ثم تابع من كلمتك" / "تابع من كلمة «...»".
- Tests (/tmp/matrix.js, stubbed recognizer, 5:27): restart-fresh, restart-fullhist, onend, bar-retry, revise, dup all end 24/24, pos never regresses; gap (lost audio -> err at word 8) holds pos=8, logs 1 mistake, recovers to 24/24. stall_test (skip flow) still passes. Live verified: v17-9, boot clean, no console errors.

## v17-10 — basmala at every surah + first-ayah matching fix (Dec 4)
Khaled asked: basmala at the start of every surah, shown everywhere and optionally recited/matched.
- Display: the surah banner + basmala now render at the start of every surah in every scope (surah, page, juz, hizb, rub) and every theme. Previously the surah scope starting at ayah 1 showed neither. Al-Fatiha shows no extra basmala (it is ayah 1) and At-Tawbah shows none (never invented).
- Settings → "تسميع البسملة في أول كل سورة" (default on): the basmala words join the session word list at the start of each surah (ay=0), so the recognizer matches them, they highlight word by word, count in the accuracy, and a mistake there is labelled «البسملة» and corrected with 001001.mp3 (the basmala recitation) for the selected reciter. Skipping the basmala is tolerated either way (matched when on, skipped silently when off).
- Root cause of the reported Fatiha bug: he says «أعوذ بالله من الشيطان الرجيم» before reciting. «بالله» scored 0.75 against the concatenated pair «بسم»+«الله» through the one-token-two-words path, so words 0-1 were consumed by «بالله», the real basmala then missed, and an error fired at «الرحمن» — after the correction playback the same prefix arrived again, hence the repeating error on ayah 1 that never opened ayah 2.
- Fix: one heard token may stand for two/three expected words only at >=0.85 similarity (was the generic 0.62-0.66 threshold). Speech before the first revealed word (isti'adha, warm-up) is skipped, up to 15 tokens, instead of being reported as a mistake; the isti'adha words are also skipped at a surah opening mid-session.
- Verified (jsdom, stubbed recognizer): Fatiha 1:1-7 perfect / plain spelling / merged token / dagger-alef written out / revised first token / one token for the whole basmala / isti'adha 5 and 7 words → all 29/29, 0 errors, auto-advance to 2:1. Dropped «الرحمن» → one error citing ayah 1 and that word, then recovery from that word → 28/29. Silence on ayah 1 → guard restarts, then the bar shows «الرَّحْمَٰنِ» — آية ١ with استمع/تخطي, skip advances. Interim streaming + onend restart on ayah 1 → 29/29. Mid-page surah start (page 106, 4:176 → surah 5) with isti'adha + basmala → 131/131. Basmala matrix (8 surah cases, 6 page cases) 0 errors. All 8 no-rewind matrix scenarios and the stall test unchanged.

## v16.2 / sw tasmee-v17-11 — delivery of the above + update path (Dec 4, 6:34am)
- Service worker: install now fetches the shell with cache:'reload' and navigations revalidate (cache:'no-cache', 304 when unchanged). Before this, a push could sit invisible for up to 10 minutes because the precache and the navigation fetch both came from the HTTP cache (the live page still served v16.1 right after the v16.2 push).
- Live verification at 390x844 on config-h: v16.2 served on the plain URL, 114 surahs, boot clean, 0 console errors; surah 2 shows banner + basmala above «الم ١»; page 106 shows the surah 5 banner + basmala mid-page above the rub' marker; the settings toggle is present and on; theme-c and theme-b checked by eye.
- Commits: 69e258d (basmala + matcher fix), e86a19d (sw update path).

## v16.3 / sw tasmee-v17-12 — responsiveness + gentler stall guard (Dec 5)
Khaled: the app is slow to follow him and it tells him it has not heard the word while he is reciting.
- The string he saw was `لم تصلني الكلمة الحالية — أعدها بوضوح، أو استمع لها، أو تخطَّها`, raised by showStall() from the stall guard: either 8s with no recognizer result at all, or 15s without the word pointer advancing. Android holds final results for a long time, so a slow reader with interim-only results tripped the 15s no-progress bar while he was mid-ayah. The same guard also restarted the recognizer after only 8s of quiet, cutting off a breath pause.
- Timers: restart after 18s with no result (was 8s); the bar needs 30s of continuous silence (18s restart + 12s quiet) or 45s without any progress while results keep arriving (was 15s). A matched interim word now counts as progress, so interim tracking keeps the guard quiet.
- Wording: the bar no longer says the word was not heard. It now reads `تابع القراءة من حيث توقفت، أو استمع لهذه الكلمة، أو تخطَّها` with the word shown above it, and the message clears as soon as speech arrives again.
- Slow reader: the forced-error check after an interim token went from 1.4s to 2.5s, so a hesitating reader is not reported wrong mid-word.
- Verified (jsdom): interim-only input for 20s advances the highlight word by word with no bar and no message; a 10s breath pause mid-ayah raises nothing; scaled-timer run shows restart at 3s, bar at 6s with the new wording, bar clears on new speech, and 8s of slow interim speech never raises it. Full slow runs at 1 word / 1.2s with 3s breaths: Al-Fatiha 1-7 → 29/29 monotonic, no bar; Al-Ma'idah 5:27 → 24/24 monotonic, no bar. Regressions: 12 Fatiha variants, drop-recovery, basmala matrix (8 surah + 6 page cases), page 106 isti'adha, all 8 no-rewind matrix scenarios, stall bar retry/skip all pass.
- Bar placement: the stall panel was in the page flow after the ayah text, so during a session it sat far below the visible area and its three buttons were unreachable; only the message line was visible (that is the message he saw). It is now fixed above the action bar, so استمع/متابعة المحاولة/تخطَّ always show while the guard is up. Verified at 390x844 on the live page.
- Bar wording in the markup itself was `لم تصلني الكلمة «X» — أعدها بوضوح`; now `توقّفنا عند «X» — آية N — تابع القراءة، أو:`. The phrase "we did not hear you" no longer appears anywhere in the app.

## v16.4 / sw tasmee-v17-15 — the stall panel now separates two different states (Dec 5)
He answered that the message appears while he is still reciting. The old panel had one wording for two very different conditions, and it always blamed the microphone.
- State 1, nothing arriving at all: after 18s with no recognizer result the recognizer is restarted once; after 12s more of silence the panel says «لا يصلني صوت الآن — توقّفنا عند «X» — تأكد من الميكروفون، أو تابع القراءة:» (a listening problem, restart is the right response).
- State 2, speech arriving but the expected word not matched: after 20s without a single word advancing (final or interim) the panel says «لم تُطابق بعد «X» — استمع لها، أو تخطَّها، أو تابع القراءة:» — it never claims it did not hear him. The status line carries the same wording and clears as soon as a word matches.
- The panel updates its wording when the state changes instead of staying on the first one.
- Checked the matcher's batch handling with a realistic Android stream: plain spelling without tashkeel, 5 tokens per result, the whole ayah in one result, the whole ayah as interim, dropped particles, merged pairs — 5:27 and Fatiha both consume every token of each result (trace 5/10/15/20/24 and 24 in one step), so a batch is not the bottleneck; interim words turn green as they arrive.

## v16.5 → v17.2 / sw tasmee-v17-24 — reliability pass after his second test (Dec 5)
Recorded here in one block because the log fell behind the pushes; each item was verified with the stub-script suite before pushing.
- v16.5: re-arm when the recognizer refuses to start; a stuck-busy watchdog (a session that never ends can no longer silence the app); try/catch around `onresult`; an opt-in diagnostics panel; a spelled-muqatta'at guard.
- v16.6: the diagnostics panel reports its state at boot instead of staying blank.
- v16.7: the panel gained «آخر تعارض» (the last word that did not match), so a mismatch is visible without guessing.
- v16.8: `readResults()` reads every result-item shape the Android shim can produce; the first-word warm-up skip is capped at 8 tokens so it can never swallow a real ayah.
- v16.9: forward anchor — when three consecutive words match, the pointer may jump up to 40 words ahead, so a recognizer that drops a clause recovers instead of dragging. The panel counts tokens.
- v17.0: stale chunks (results that arrive after the pointer moved past them) are dropped instead of scored; the panel counts them in «متأخر متجاهَل».
- v17.1: settings rows wrap, so a long reciter label no longer spills outside the card.
- v17.2: the trend chart scales its y-axis to the session range, adds dots and a «من X٪ إلى Y٪» caption; the browser-only hint line hides when the app runs inside the Android shell.

## Store-readiness package (Dec 5)
- Android: the workflow builds and signs both APK and AAB with the stable keystore. build-11 → tasmee.aab (47.3 MB), package com.khaled.tasmee.tasmee_app, versionName 1.2.1, versionCode 11; the bridge was fixed (`pauseFor` 20s → 1.2s, `isFinal` per result item).
- Six store screenshots at a true 1080x1920 (measured from each PNG header), default theme, no diagnostics overlay, no browser-only banner: live recitation, mistake («القويم» for «الْمُسْتَقِيمَ»), session report, progress with 14 recorded sessions, grades + session log, test mode with the text hidden.
- Captured through a temporary harness page that stubs the speech engine; it was deleted from the published site after capture (commit 95cd818, /shots/ now 404) so nothing test-only stays public.
- Facts sheet for the listing: `/downloads/tasmea-store-facts.md`. No 1024x500 feature graphic exists yet anywhere in the repo.

## v17.3 / sw tasmee-v17-25 — the log date and the suggestion sentence (Dec 5)
Both were spotted while building the store screenshots, and both are user-visible.
- The session log formatted dates with the ar-EG locale, so the day came out as Arabic-Indic ٥, which renders as a circle and reads as «0 ديسمبر» next to the Latin digits the rest of the app uses. The log now uses ar-EG-u-nu-latn for date and time, and arNum returns Latin digits, so a row reads «5 ديسمبر 03:50 م».
- buildSuggestions read the per-word mistake store unfiltered, so a word reviewed back to count 0 still won the "most mistaken surah" sort and produced «أكثر سورة أخطأت فيها هي سورة الفاتحة (0 خطأ)». It now ignores zero-count entries and never names a surah with no mistakes.
- Verified: jsdom Fatiha suite on the rebuilt file, 29/29 across the perfect, plain, merged, dropped, dagger and revised variants with no console errors.

## Pending: next Android build (decided Dec 5, 16:18)
The rebuild is on hold until Main asks for it; Khaled is still testing and more changes are likely first.
- When it is requested: run the workflow so it produces build-12, and make sure the bundled offline copy (`android_app/assets/index.html`, copied from the built `index.html` at CI time) is the current site, not older than the live page. Build-11's copy predates v17.2 and v17.3.
- Report the versionName and versionCode chosen with the build. The shell loads the live Pages site at launch, so web-only fixes reach an installed app without a rebuild; only the offline fallback lags.

## v17.4 / v17.5 / v17.6 — the hizb-12 mistake box (Dec 5, evening)
Khaled reported: «بيجيب النغمة ويستمر على طول» — in حزب ١٢ the error tone fired but no correction text appeared.
- v17.4 (session.js): when the shaikh clip fails, handleErr no longer clears the box. It keeps the panel, swaps the second line to «🔊 الصوت غير متاح الآن — اضغط «من الكلمة» للمحاولة مرة أخرى، ثم أكمل من نفس الكلمة.», re-arms setPend and starts a 6s checkAudio watchdog. playOneAyah now reports success (done(ok)) with a single-fire guard, and btnListenWord clears the box only on success.
- v17.5 (style.css): the decisive fix. #errbox was in-flow inside the scrolling text card, so in a 1232-word hizb range it rendered far below the fold (measured top 76534 against an action bar at 1308). It now uses the fixed slot above the action bar, same as #stallbar: bottom calc(196px*var(--ts,1)), z-index 62.
- v17.6 (body.html/style.css/views.js): «إيقاف الصوت» was position:fixed bottom:128px, ignored --ts, and overlapped the mic button whenever audio worked. #errbox and #stopaud now share one fixed stack (#fixstack); errbox also hides on tab switch now that it lives outside the tasmee view.
- sw CACHE tasmee-v17-27 → tasmee-v17-28.
- Verified: jsdom audio-fail and audio-ok runs both show the panel and end 2/3; Fatiha suite still 29/29; live page boots clean. Visual proof captured in auto mode at حزب ١٢ (panel 872–1290, action bar 1308) for both audio states.
- Store screen 2 is now stale (panel moved, second line reworded); the other five are unaffected. Re-shoot pending Main's go-ahead since the six-file set was closed.
- Store screen 2 re-shot after the panel move: surah mode الفاتحة 6–6, manual mode, «القويم» for «الْمُسْتَقِيمَ», 1080x1920, top edge on the stats row, panel 872–1290 above the action bar at 1308. Old file kept as store-2-mistake-oldpanel.png. Capture harness deleted again after the shot.

## v17.7 / v17.8 — the repeating tone (Dec 5, 17:15)
Khaled: «لسه النغمة شغالة باستمرار... من أول ما أبدأ قراية تبدأ النغمة».
- There is no beep in the app; the only sound is the shaikh correction clip. The repeat was that clip firing again and again.
- Cause: his opening «أعوذ بالله من الشيطان الرجيم» + «بسم الله الرحمن الرحيم» is nine words, and the "speech before the first word is not a mistake" allowance (engine.js, st.lead) was capped at 8 tokens. The ninth word was scored against the first word of the range, the pointer never advanced, and every later word re-fired the clip. Reproduced in حزب ١٢ auto: box «الصحيح «وَاتْلُ» … أنت قلت «اعوذ»», 0/1232, 5 clip plays in 6 s.
- v17.8: the preamble skip also accepts isti'adha/basmala vocabulary up to 24 tokens, so a nine-word opening is not scored. v17.7: one clip per pending mistake (lastErrIdx guard), no double count, the 2.5 s re-check no longer re-enters the error path.
- Verified with clip-play counting: opening with preamble 5→0 plays; correct from the first word 0; mistake then correct 1; mistake then wrong continuation 4→1; zero-mistake session 0 and 3/3; new mistake later 2. Fatiha suite still 29/29, both audio branches unchanged.
- Known and unchanged: the first eight non-matching tokens of a session are warm-up, so a genuine mistake inside them is not flagged.

## v17.10 / sw tasmee-v17-31 — the tone was the mic restart loop (Dec 5, 17:30)
His diagnostics screenshot showed «آخر ما سمع: —», 0 words, 0 errors, 0 conflicts while the app said «يسمعك الآن»: the recognizer was returning nothing.
- The tone: onend with no results restarted the recognizer immediately, with no backoff. Measured 80 starts in 4 s — each one is a blip on the phone. Now empty restarts back off 0.4/0.8/1.6/3.2 s (cap 4 s), the counter resets on any result, and after 6 empties the session pauses with «لم أسمعك — تأكد من الميكروفون ثم اضغط «متابعة»». Same harness after: 4 starts in 4 s.
- Diagnostics gained «الميكروفون» (last start / last end with or without results / exact recognizer error code) and «محاولات بلا نتيجة».
- Mid-ayah start was a real bug: the opening tolerance swallowed his first eight words one at a time so the forward anchor never had the three tokens it needs, then the ninth word was scored against word 1 (0/1232, false mistake). The tolerance now waits for three tokens first. Mid-ayah start from word 2 and word 6 both clean.
- Version label: build.py now injects APP_VER (17.10) and APP_CACHE (read from sw.js) into الإعدادات, so the line reads «نسخة 17.10 · tasmee-v17-31». It had been stuck at 17.2, which is why nobody could tell which build he was on.
- Grey placeholders at 0 words are the «إخفاء النص» default, not a state bug.

## v17.11 / sw tasmee-v17-32 — the APK's mic: it is the native bridge, not the page (Dec 5, 19:05)
His 19:01 screenshot on the new build: «الميكروفون: يستمع — محاولة 1», «محاولات بلا نتيجة: 0», nothing heard, nothing ended.
- The APK never uses WebView's speech (WebView has no Web Speech API). `android_app/lib/shim.dart` replaces `webkitSpeechRecognition` with a bridge to Android's recognizer via `speech_to_text`; `tool/patch_manifest.py` adds RECORD_AUDIO and the RecognitionService `<queries>` entry; `onPermissionRequest` is implemented. The shell is wired correctly.
- The shim fires `onstart` locally without waiting for native, forwards results only when native returns words, and forwards only a few error codes. `main.dart` restarts the native listen 150 ms after Android reports the session ended, and on error_no_match/error_speech_timeout. So the native recognizer starts, hears nothing, and is restarted every 150 ms: that is the blip tone, and the page never sees a result, an end, or an error.
- Consequence: the 17.10 page-side backoff never engages inside the app, because the shim never fires onend.
- Shipped page-side: an 8 s no-result watchdog that replaces «يسمعك الآن» with «لم يصل أي صوت من الميكروفون…» and records «لا نتيجة منذ ٨ ثوانٍ» in التشخيص. Version line «نسخة 17.11 · tasmee-v17-32».
- Next step belongs to the shell (backoff + forwarding status/errors), which needs a rebuild — still on hold. Alternative: ship as a TWA so the app runs in Chrome, or add an «افتح في Chrome» escape hatch.

## v17.12 + build-12 — the shell bridge, and a fabricated score (Dec 5, 19:20)
- Chrome worked on the same phone, so the page and the recognizer were fine and the APK bridge was the fault. Shell changes: no local onstart (the page only learns it is listening when Android reports 'listening', otherwise 'start-timeout' after 4 s); every status and raw error code forwarded to the page and shown in a new «الغلاف» diagnostics row; restarts back off 150→4000 ms and stop after 6 empty sessions with stalled(); «افتح في Chrome» hatch in the fix stack opening the same URL in a Custom Tab. pubspec 1.2.2+12, workflow tags build-12.
- build-12 published: https://github.com/khaledabdelsame84-create/Tasmea/releases/tag/build-12 — tasmee.apk 45,896,151 B, tasmee.aab 47,373,594 B, tasmee-setup.exe 403,204 B, versionName 1.2.2 / versionCode 12, from commit e63969d.
- Not tested on a real device with a real microphone.

## v17.13 / sw tasmee-v17-34 — the score is no longer fabricated (Dec 5, 19:21)
Khaled recited nine words of حزب ١٢ and the app reported «1232/1232 (100٪) — ممتاز» next to a header reading 9/1232.
- gradeSession() scored total=words.length (the whole range) and subtracted mistakes, so progress never entered the result. Now total is the words actually reached; an early end says «أوقفت الجلسة عند 9 من 1232 كلمة — أخطأت في 0. لا نسبة لأن النطاق لم يكتمل.» with no percentage and no grade. 100٪ can only appear when the whole range was matched.
- Completed sessions unchanged: الفاتحة suite 29/29 in the five passing variants; the dropped-word case still stops as designed.

## v17.14 + shell 1.2.3 (13) — every listen was killed 1.2 s in (Dec 5, 22:22)
Build-12's shell started, reported 'listening', and never produced a word.
- Root cause, from speech_to_text 7.0.0's own source: `pauseFor` is not an Android endpointer setting. It is a Dart timer of `min(listenFor, pauseFor)` armed at `listen()` (lib/speech_to_text.dart:529-534) and `_stopOnPauseOrListen` stops when `now - _lastSpeechEventAt >= pauseFor` (542-557), where `_lastSpeechEventAt` starts at listen time and only moves when a result arrives. We passed 1200 ms, so every session was stopped 1.2 s after starting, before Google's recognizer returned its first partial. Chrome was unaffected because Chrome's recognizer has no such timer.
- Also: the plugin calls `notifyListening(true)` immediately after posting `startListening` (SpeechToTextPlugin.kt:283-286) and `onReadyForSpeech` is empty, so «الغلاف: listening» never meant Android was ready.
- Fix: pauseFor 8000; chosen locale + the device's Arabic locales in التشخيص; the raw native error code on its own row so a restart's 'listening' cannot hide it; live sound-level row. pubspec 1.2.3+13, workflow APP_BUILD 13, tag build-13.
- build-13 published: https://github.com/khaledabdelsame84-create/Tasmea/releases/tag/build-13 — tasmee.apk 45,896,151 B, tasmee.aab 47,384,026 B, tasmee-setup.exe 403,207 B, versionName 1.2.3 / versionCode 13. Khaled confirmed: «المايك اشتغل مظبوط والآيات بتتكلم بتتحرك معايا».

## v17.15 / sw tasmee-v17-36 — the end screen keeps what he recited (Dec 5, 22:56)
- The reveal was not wiped by finish(); it was wiped by the range reload that happens on returning to the تسميع tab, which rebuilt the range hidden and scrolled to its top.
- A finished session keeps a snapshot (recited words + mistake indices); the tab-return path no longer rebuilds while a session is on screen; the view scrolls to his first mistake.

## v17.17 / sw tasmee-v17-38 — scroll-back, lag, the shaikh state, and a version label he can find (Dec 6, 20:45)
His voice note: slow reveal, stalls mid-recitation, stuck in «الشيخ يتكلم», and scrolling back to the first ayahs wipes what he recited.
- Scroll-back: the snapshot was keyed to the range, so any rebuild threw it away. The reveal is now keyed to the word itself (`sura:ayah:position`), and a finished session restores its whole screen after a re-render — counter, mistake count, result line, report. A different range still starts clean.
- Lag: every partial rebuilt all 1232 word spans. Now `paint()` diffs class names on the existing spans, and an identical interim transcript returns before the match pass. Measured in the jsdom harness: 55 ms → 5 ms per partial for a full hizb, 0 ms for a repeat.
- «الشيخ يتكلم» could become permanent: while `busy` is true every recognised word is dropped, and a clip that never plays and never ends keeps busy true forever (the existing 12 s reset only ran when there was no audio element). An audio element whose `currentTime` is not advancing is now killed, and the session is back listening in ~6 s with «صوت الشيخ لم يبدأ — عدت للاستماع». Clip deaf window: 1.4 s when it plays, 4.2 s when it stalls (was 25 s).
- Stalls: the page ended the session after six silent segments, and the shell's own give-up (stalled()) was obeyed. Now twenty, with «لم يصل صوت منذ قليل — ما زلت أحاول، تابع القراءة», and the page re-arms the shell's recognizer instead of leaving a dead session.
- Version: it was the last line of الإعدادات, below البيانات. Now the first card: «نسخة الصفحة 17.17 · v17-38» and «نسخة الغلاف» on their own rows.
- Not tested on a phone. Whether the native recognizer itself returns nothing for stretches on his device is still open; new rows «إعادات الميكروفون» and «يستمع — محاولة N — بلا نتائج N ث» answer it in one screenshot.

## v17.18 / sw tasmee-v17-39 — the reveal never goes backwards (Dec 6, 21:05)
His voice note: «بيخفي بعض الكلمات ويرجعها تاني ويخفيها تاني» — words appear, vanish, reappear while he recites.
- Cause: `wordClass()` derived the reveal from the *current* hypothesis (`i>=st.pos&&i<tent`), and `tent` is recomputed from scratch on every partial and reset on every recognizer restart. When the recognizer rewrote its hypothesis shorter (which it does several times a second), words that had been shown fell back to hidden. The cursor was also drawn from `tent`, so it jumped backwards too.
- Fix: `seen[]`, a monotonic record. Once a word is drawn as recited it stays recited for the rest of the session, whatever the next hypothesis says. The cursor is the committed pointer `st.pos` only. `finish()` folds `seen` into the session map, so words that were only ever interim when he stopped still show on the end screen.
- Verified in real Chrome, same alternating-partial driver (grow 1..6, shrink to 3, grow, shrink to 2 …): before, the revealed count went 1,2,3,4,5,6,**3**,6,**2**,7,**4**,8,10 — words visibly disappeared. After: 1,2,3,4,5,6,6,6,6,7,7,8,10 — never shrinks. A jsdom test asserts the class rank of every word never decreases across 39 steps (partials, a final that differs from the last interim, a restart, `render()`, `paint()`): 12 violations before, 0 after. A second test confirms a mistake mark stays red through the same churn.
- Not tested on a phone.

## v17.19 / sw tasmee-v17-41 — the page stops reopening a microphone that never answers (Dec 6, 21:37)
At 9:28 on v17.18 the shell showed «0/337 كلمة», «لم يصل أي صوت من الميكروفون», the «افتح في Chrome» button, and he described a mic-open tone repeating.
- v17.18 was audited in real Chrome against the served bytes (start, 10 partials, a final, the error path, إنهاء): no exception. Its diff was the reveal only. Rolled back to v17.17 anyway (cache tasmee-v17-40) so he had the 8:57 bytes back while this was measured.
- Reproduced the loop with the real shim injected at document start and a native side that reports 'listening' and never returns a result: 4 mic opens in 50 s, one every ~12.5 s, forever. Each open is one native listen, which is the tone he hears. The trigger is the v17.17 silence watchdog, not v17.18.
- Fix: after three rebuilds with no result, stop reopening the microphone — kill the recognizer, pause the session, and say «الميكروفون لا يستجيب — اضغط «متابعة» للمحاولة مرة أخرى، أو «افتح في Chrome»». Measured after: 3 opens in 50 s, then quiet and paused. «متابعة» and a new session both reset the count, so a transient device failure is one tap away from a retry.
- The monotonic-reveal fix from v17.18 is NOT in this build; it gets re-applied on top of 17.17 as its own change.

## v17.20 / sw tasmee-v17-42 — the monotonic reveal, landed on top of v17.19 (Dec 6, 21:54)
- The v17.18 change re-applied alone: `seen[]` (a word once drawn as recited stays drawn), the cursor drawn from the committed pointer instead of the speculation, and at إنهاء the seen words folded into the session map. Diff scope, from `git diff`: seven hunks, all inside `load()`, `wordClass()`, `followIdx()`, `onWords()`'s marking step, `tryRestore()` and `finish()`. Zero changed lines mention `startRec`, `killRec`, `recStallN`, `recStarts`, `stallRearms`, `__tasmeeStalled`, `resumeMic` or `setInterval`.
- Real Chrome, alternating-partial driver (grow 1..6, shrink to 3, grow, shrink to 2 …): 1,2,3,4,5,6,6,6,6,7,7,8,10 — never shrinks. The same driver on v17.17 read 1,2,3,4,5,6,3,6,2,7,4,8,10.
- jsdom: 39 steps, class rank never decreases, 0 violations (12 on v17.17); a mistake mark stays red through the same churn.
- Regressions: Fatiha 5/5, end screen 6+1 red, tab return identical, range change clean, full-hizb scroll-back identical, end screen byte-identical after a re-render, pause keeps its 5, correction-clip counts unchanged.
- The v17.19 microphone cap still measures 3 opens in 45 s and then a paused session with «الميكروفون لا يستجيب».

## v17.21 / sw tasmee-v17-43 — the page follows the word he is reciting, and gets out of his finger's way (Dec 7, 12:38)
«كان الكلام بيطلع لوحده لفوق… دلوقتي بحرك أنا بإيدي والكلام ينزل لوحده تاني».
- Cause: v17.20 made `followIdx()` return the *committed* pointer. When nothing is committed yet, or a restart has just reset the speculation, that is 0 — so every paint scrolled the first word into view and he was yanked back to the top of the range.
- Fix: follow the furthest word this session has shown (`seenMax`, or `st.pos` if that is further), so the screen tracks «الكلمة اللي بتكلم فيها». No paint while running targets the start of the range when nothing has been recited. And a scroll of his own suspends auto-follow for 4 s: `touchstart`/`touchmove`/`pointerdown`/`wheel` and any scroll whose position differs from the one the page last set. The watch is attached at session start, so his very first touch counts even before the first paint.
- Real Chrome, full hizb: auto-follow reads follow=4,9,19,39,59,79,119,159 with scrollTop 0→684→1526→2138 (monotonic). He scrolls to 0: four more partials leave it at 0, then after 4.6 s it resumes and follows again. He scrolls ahead to 1500 first: four partials leave it at 1500, then it returns to the word he is actually on (145), never to the range start. On v17.20 the same driver reads follow=0 and top=0 for every single step.
- Regressions: Fatiha 5/5, flicker 0 violations, mistake mark stable, end screen 6+1 red, tab return identical, full-hizb scroll-back identical, end screen byte-identical after re-render, pause keeps its 5, microphone cap still 3 opens.

## v17.22 / sw tasmee-v17-44 — the screen glides with him, and the shaikh starts at his word (Dec 7, 16:06)
«الكلام بيطلع بعد ما بيتكتب تحت… لا يتحرك بحركة انسيابية لفوق معايا» and «لما أقول له كمّل لي الآية بيجيب لي من أول ما بدأت».
- Follow is now a requestAnimationFrame loop: the view interpolates toward a goal 1/3 of the viewport above the word he is on, with a 4-word lookahead so the next words are already on screen, and a speed cap of 6% of the viewport per frame so a burst of words produces a glide, not a jump. A move of more than three screens is placed directly. The 4 s manual-scroll hold is unchanged, and the loop stops when the session stops or pauses.
- Real Chrome, full hizb, 295 frames, 14 steps: the current word was inside the viewport at every step (0 outside), the next four words were always on screen (0 missing), and the largest single-frame scroll was 42 px (the cap). Before the cap it was 108 px on a 30-word burst.
- Resume-from-word: the timings and the written ayah do not always split into the same number of words — المائدة ٢٧ has 24 timings against 26 written words — and every path required an exact match, so on any mismatch the clip fell back to 0, the start of the ayah. `wordStartMs()` now maps the word proportionally when the counts differ. Verified against the live reciter (Husary_64kbps, timings present): المائدة ٢٧ word 3 → 3540 ms, and the clip really started there (currentTime 6.70 s after 4.0 s of playback including load). «استمع» also starts from the word he is standing on now, not from the start of the range.
- Not tested on a phone. Whether partials arrive per word or per phrase is the recognizer's granularity; the page paints each partial on the frame it arrives (no batching found in the page path).

## v17.23 / sw tasmee-v17-45 — the stale-chunk guard was eating half the partials (Dec 7, 16:19)
Audit numbers on v17.22 said 506 of 1208 interim partials were dropped by the guard at onWords.
- The guard compared the newest token with EVERY word already passed. The comparison ignores diacritics and the article, so every repeated word in the passage matched at 1.0 and the whole partial was thrown away — and the dropped ones were exactly the deliveries that would have moved the screen. It was also O(position) per partial, which is why the app got slower the longer he recited.
- Replaced with two O(1) checks that keep the intent: a hypothesis shorter than what has been consumed is a rewind; a chunk that ends on the word just consumed, while the next expected word differs, and carries no token beyond the cursor, is the previous ayah arriving late.
- Measured in real Chrome, one final partial per word, full hizb, 40 ms cadence (1232 words):
  before — stale 615 (49.9%), 615 partials changed nothing on screen, word gaps med 55 / p90 185 / p99 438 / max 670 ms, best() calls 1101 at 90% of the range;
  after — stale 0, every partial changed the screen, gaps med 45 / p90 52 / p99 67 / max 187 ms, best() calls 2 at every position.
- Intent kept, tested: a repeat of already-consumed words is treated as stale (position unchanged, no false mistake), while a genuine repeat inside the passage («الرَّحْمَٰنِ» at 2 and again at 8) advances normally.
- Regressions: Fatiha 5/5, correction-clip counts unchanged, monotonic reveal 0 violations, mistake mark stable, end screen 6+1 red, pause keeps its 5.

## v17.35 / sw tasmee-v17-57 — a mistake can never be reported on a word he already passed (Dec 8, 14:18)
- His 2:11pm report: at ayah 84 the app stopped him on «لَتَجِدَنَّ», the range's first word, played the shaikh from there, then left him on his last word.
- The clip index is not the bug. A mismatch inside ayah 84 asks for `005084.mp3#t=10.93` and the card names «الْحَقِّ» في الآية 84 (deterministic walk: ayah 82 and 83 clean, stop inside 84). Nothing seeks to index 0 and nothing scrolls to the top.
- What does produce exactly his sentence is a pointer sitting behind the words this session has already shown as recited. Reproduced on v17.34 by putting the pointer back on word 0 with the 55 recited words still shown and letting a recognizer restart clear the token buffer: the card said «الصحيح «لَتَجِدَنَّ» في الآية 82», the clip was `005082.mp3#t=0.88` (the range's first word), one green was lost, and the session carried on from word 0.
- Fix: `handleErr()` refuses to report a mistake on a word behind the last word this session has already committed (`rev`). It moves the pointer to the first unrevealed word, clears the card and the pending correction, counts no error and never closes the microphone. `tryRestore()` likewise never restores a pointer behind the words the saved state says he recited.
- Proof: the same repro on v17.35 gives pos 55 (his real position), card «—», errs 0, no clip, the mic never killed, «تابع من كلمة «الْحَقِّ» في الآية 84», and the next right word advances to 56. The legitimate path is unchanged: at ayah 84 the card names «الْحَقِّ» في الآية 84 with the clip at 10.93 s, pos and greens untouched.
- Measured on the mismatch path (stub): the recognizer is closed at the mismatch, the clip is cut at 4 s, the mic is reopened at +4.27 s, results delivered inside that window are dropped, and speech is accepted again immediately after. If the native recognizer returns errors the page backs off 700 ms × 2^n up to 20 s before retrying.
- Regressions green: card persistence and swipe (byte-identical outputs on v17.34 and v17.35), tap-to-hear, view/settings round trip, restore proof on hizb 13 / مريم / page 100, mid-range catch-up.

## v17.34 / sw tasmee-v17-56 — a reload no longer throws him back to the first word (Dec 8, 13:22)
- His report from hizb 13: in the second ayah the app stopped, wiped the revealed words, put him back at the very start of the hizb and said the mistake was in the range's first word.
- Neither defect reproduces in the normal flow: a wrong word at pos 26 in hizb 13 keeps pos 26 and the card names «وَإِذَا», the word actually expected. So the pointer really was at 0, and the cause is a page reload mid-session. `boot()` read the saved session AFTER `applyRiwaya()`, that function ends with `parts=[];load()`, and `load()` calls `clearSaved()`. Every page load therefore deleted the stored session before `tryRestore` could see it: a reload during a hizb came back as the boot default range at word 0 with everything he had recited gone, and his next words were scored against the first word of the hizb.
- Fixed: `boot()` reads the stored session first; `tryRestore()` restores the range controls before the words are rebuilt (`sel`/`part`/`page` now travel with the session), and re-saves the session that `load()` cleared.
- Deterministic proof, hizb 13 (1443 words, ayah 1 = 26 words), jsdom + real shim:
  before — after reload: pos 0, rev 0, greens 0, «سورة الفاتحة 1–7 — 0/29 كلمة», stored session gone.
  after — after reload: pos 26, rev 26, greens 26, «الحزب ١٣ — 26/1443 كلمة», «كمّل من حيث وقفت: كلمة «وَإِذَا» في الآية 83», button «▶ متابعة التسميع», session still stored; pressing it: pos 26, running; one wrong word: pos stays 26, rev 26, greens 26, the mistake counted at «وَإِذَا» (الآية 83), nothing erased.
  Controls: a single-surah session (مريم, 975 words, pos 8) and mushaf page 100 (140 words, pos 8) both come back on the same word and the same range.
  Fresh session with no saved state, carrying on inside ayah 2 (word 26 or 33): the app catches up to where he is (pos 35 / 42), 0 errors, no card, instead of accusing the first word.
- Regressions green: the card stays until swiped, the swipe works on every surface, a view/settings round trip keeps pos 26 / greens 26.
- Caveat, unchanged and now visible: when the app catches up over a gap it paints the words it skipped as seen, so a mid-range start counts words he did not say. That predates this change and is noted for the next pass.

## v17.33 / sw tasmee-v17-55 — the correction card stays until he swipes it (Dec 7, 22:51)
- «الإشعارات بتختفي قبل ما أحركها»: the card used to be hidden by the correction audio finishing, by the pointer moving past the word, by every `load()` repaint, by «من الكلمة», by the stop-audio button, and it had its text swapped for an «الصوت غير متاح» line whenever the clip failed.
- Now `errCardHide()` is called from exactly two places: the swipe gesture, and `finish()` where the report takes the whole screen. A new mistake replaces the content; nothing else touches it. Transient audio status moved to the message line under the card.
- Deterministic proof (jsdom + real shim): card raised → 14 recognizer results over ~2.7 s → still block, identical text; `load()` repaint → identical; `seekToWord(20)` → identical (only showErr clears, the word stays marked through sessMap); pointer swipe → display none; new mistake → block with the new word.

## v17.32 / sw tasmee-v17-54 — the card swipes on every surface, not only on touch (Dec 7, 22:37)
- v17.31 bound the dismiss gesture to touch events only. A real drag in desktop Chrome at a 412x915 mobile viewport produced pointerdown/pointermove/pointerup and mousedown/mouseup with zero touch events, so the card could not be swiped there at all — and the Windows build would have had the same dead gesture. `bindErrSwipe()` now drives the gesture from pointer events (`setPointerCapture`, horizontal-only, 40 px threshold, `preventDefault` only once it is horizontal) and keeps the touch listeners as the fallback for a WebView without `PointerEvent`.
- Verified in the cloud browser (desktop Chrome, 412x915 mobile viewport, touch emulation on, maxTouchPoints 1): the card is shown, a real CDP drag left across it dismisses it, a second card drags right and dismisses, a vertical drag over the card leaves it in place, and a new mistake shows it again. Screenshots before/after attached to the parent report.
- jsdom regression of the same paths (PointerEvent shim) green, plus the tap tests unchanged.

## v17.31 / sw tasmee-v17-53 — tap a word and the shaikh starts there; a re-render is a repaint; the counter counts this session (Dec 7, 22:35)
- **Word offsets rebuilt.** build/timings.json now has one start per APP word position instead of one per quran.com segment. Built offline from quran.com API v4 recitation 6 (the same everyayah Husary_64kbps files the app plays) with `verses/by_chapter/N?words=true&word_fields=text_uthmani&audio=6`, aligning the quran.com word list to the app's own token list (difflib over the app's `norm`). Result over all 6,236 ayahs: 0 ayahs without segments, 0 length mismatches against the app's word counts, 364 ayahs (5.8%) contain a quran.com merged word, 18 tokens inherit the previous start. File 435,180 → 436,860 bytes. Before: 56.3% exact, 43.5% fell back to a proportional guess. After: `wordStartMs()` returns `tm[j0]` exactly.
- **Tap any word** (`seekToWord`, `data-i` on every span, delegated click on `#text`): the pointer moves there, everything from that word on is un-recited, the shaikh plays from that word's offset, and the mic resumes from it. Works running, paused, finished or before a session starts; it is also the way back after a mistake. `autoPlay`/`assistAllowed` off ⇒ pointer moves and the mic resumes, no audio. «من الكلمة» is now enabled for the whole session and, with no pending correction, does the same thing a tap does.
- **A re-render is a repaint, not a reset.** `load()` keeps a live session's rev/seen/errCount/pos for the same range (word list identical) and only rebuilds the matcher; when the arrays no longer fit it rebuilds from sessMap. It used to set pos 0 while sessMap kept the greens painted, which is what announced «لَتَجِدَنَّ» as the correct word while he was 40 words in.
- **The counter counts this session.** `creditedN()` = rev||seen (was rev||seen||sessMap). Words from an earlier session stay painted and are shown separately as «سابقًا N» (`prevN()`). The accuracy ring uses the same number.
- **The correction card swipes away** (`bindErrSwipe`): a horizontal swipe either direction >40 px slides it out and hides it; a vertical drag scrolls instead. Dismissing hides the card only — `showErr`, the marked word, the pointer and the pending correction are untouched, and the next mistake shows it again. `touch-action:pan-y` on `#errbox`.
- Verified (deterministic jsdom + the real shim): walk from the top of hizb 1 → pos 1208/1208, rev 1208, greens 1208, 0 stale, 0 errors, all 13 repeat positions; his reproduction (41 words, one `load()`) → pos stays 26, credited stays 41, expected word «وَإِذَا» instead of «لَتَجِدَنَّ»; tap «فَاكْتُبْنَا» in 5:83 (app word 19 of the ayah) → pos 18, `005083.mp3#t=31.84` = segment start 31960 ms − 120; tap «أَيّهَا» in 2:21 (second token of the merged «يَٰٓأَيُّهَا») → `002021.mp3#t=0.53`, one short phrase early as accepted; counter → «الحزب ١٣ — 20/1443 كلمة — سابقًا 12» with credited 20; swipe left and right → display none, vertical drag → still shown, a new error → shown again; flicker 0 violations.
- Still to verify in real Chrome at 412x915: the touch swipe with before/after screenshots.

## v17.30 / sw tasmee-v17-52 — the header can no longer hide a freeze (Dec 7, 21:28)
- `creditedN()` counts rev, seen and sessMap, so the header is exactly as optimistic as the screen: in the v17.26 frozen run it would have read 1207/1208 while the pointer sat at 8. A second number, `committedN()` (rev alone), now sits beside it.
- تشخيص always shows it: «مثبت فعليًا (rev): X / Y» with «فرق N» when it differs from the credited count.
- The header adds « — مثبت N فقط» only when results keep arriving (`Date.now()-lastResultAt<=4s`) while nothing has been committed for 8 s and the two numbers differ by 5 or more. A normal lookahead never shows it: on a full-hizb walk the drift peaks at 59 words mid-ayah, so a plain threshold would have been noise.
- The 1 s session tick now calls `updStats()`, so the header can show the freeze even when nothing is being painted. `comN/comAt` reset in `dgReset()`.
- Verified (deterministic jsdom + the real shim): normal recitation of the first two ayahs of hizb 1 → head «الحزب ١ — 40/1208 كلمة», no «مثبت», diag «34 / 1208» «فرق 6»; then 12 s of results that never commit → head «الحزب ١ — 40/1208 كلمة — مثبت 34 فقط», diag «فرق 6».
- Regressions green on v17.30: walk from the top of hizb 1 → pos 1208/1208, rev 1208, greens 1208, 0 stale, 0 errors, head clean, all 13 repeat positions; 696 twin-opening still credited (accepted limitation, unchanged); flicker 0 violations; Fatiha 5 variants 29/29 (drop stops at 2 by design); v17.27 counter/quiet/guard cases; stale_test outcomes unchanged; silent_test message unchanged.

## v17.29 / sw tasmee-v17-51 — the guard can no longer freeze a session (Dec 7, 21:15)
- The freeze the auditor measured on v17.26: a chunk that repeats words already consumed was dropped and `mergeSegs` returned the old transcript, so those tokens never entered the stream while the recognizer moved on; the resync then reset st.cur and the pointer stayed put for the rest of the hizb (pos 8/1208, 1207 words painted green, «توقفت عند كلمة «الرَّحْمَٰنِ»»). Two changes end it:
  1. The check never fires when the chunk is also the next thing to say (`nextMatches`). Words 8-9 of al-Baqarah 1:3 open with 1:1's «الرحمن الرحيم», which is both a repeat and the next words; the repeat reading must never win over the forward one.
  2. A rejection never leaves the stream unable to advance: the repeated tokens are marked consumed (`st.cur` = merged length) instead of being thrown away.
- Also fixed (auditor priority 2): `mergeSegs` no longer appends a fresh list that re-hears the base's opening — the overlapping prefix is dropped, so the transcript cannot carry the same opening twice (unit case base [الف باء جيم دال] + fresh [الف باء جيم] now yields four items, not seven).
- diagStale is split: diagDup (repeated-chunk rejections), diagDrop (the two onWords drop-returns), diagCat (concat overlaps), shown as «مكرر / إسقاط / تداخل» in the panel.
- Measured, walk from the top of hizb 1 with the shim's growing-hypothesis stream: v17.26 pos 8/1208 with 1 stale; v17.29 pos 1208/1208, rev 1208, greens 1208, head «1208/1208 كلمة», 0 stale, 0 errors, no «توقفت عند»; all 13 repeat positions (8, 29, 143, 365, 696, 782, 849, 915, 975, 1048, 1091, 1109, 1126) pass with pos=rev=k.
- Known trade: the 2:40/2:47 twin-opening chunk at word 696 is credited again (tent 696 -> 700). Those tokens are new audio and also match the next words, so no available signal separates them from him reciting 2:47 correctly; the alternative (a distance rule) was tried and it broke the walk at word 365 with a false «توقفت عند كلمة «إِنَّ»».

## v17.28 / sw tasmee-v17-50 — the diagnostics panel only describes the live session (Dec 7, 21:12)
- `dgReset()` (called by startSession) now clears diagRaw, diagN, diagErr, diagMiss and diagStale, so «آخر ما سمع» can never show what an earlier session heard while the live session has heard nothing. His panel showed «وذلك جزا الظالمين» from a previous session next to four seconds of live silence, which read as if he were reciting two ayahs ahead of the app.
- The 8 s no-result message no longer blames the microphone when the recognizer did report listening: in that case only the waiting state and the diag note are shown. The «لم يصل أي صوت من الميكروفون» message and the open-Chrome offer now require a recognizer that never started (silent_test still gets the message from a stub that never starts).
- Carries v17.27: counter counts every credited word, watchdog only reopens an unstarted recognizer, waiting state after 5 s, stale check narrowed to the tail.

## v17.27 / sw tasmee-v17-49 — the counter agrees with the greens, quiet is no longer a dead microphone, and the stale check stops eating real words (Dec 7, 21:08)
- Counter: `updStats`/`updAcc` count every credited word (recited now, seen in the hypothesis, or recited earlier over the same range in sessMap) instead of the live pointer alone. Measured: 6 words recited -> header 6/29 with 6 green spans; after finish() + load() of the same range, still 6/29 with 6 green and the map intact.
- Watchdog: `r.onstart` now refreshes the no-result clock, and the 12 s reopen only fires for a recognizer that never reported listening. A recognizer that is listening and quiet is left alone, shows «● أستمع… لم يصل شيء بعد» after 5 s (clears on the first result), and never produces «الميكروفون لا يستجيب». The 18 s silence stall no longer reopens the microphone either; it shows the informational bar. Measured: 22 s of a healthy quiet session -> 0 microphone reopens (was 1 at 12 s and a pause at 36 s), button «● أستمع… لم يصل شيء بعد», and back to «● يسمعك الآن…» on the first partial.
- Stale check narrowed to the tail: only a chunk that repeats the LAST consumed tokens is a re-delivery. The previous form matched any earlier run, which dropped words he really recited whenever an ayah opens with a phrase used earlier («يا أيها الذين آمنوا»). Full hizb walk: 1208/1208, 0 stale, at 1 and 20 words per delivery. Cost: the 2:40/2:47 twin-opening chunk at word 696 is accepted again as new speech (tent 696 -> 700), because those tokens are genuinely new audio and no index signal separates them from him reciting 2:47 correctly.

## v17.26 / sw tasmee-v17-48 — the diag panel now measures the recognizer's own cadence (Dec 7, 18:40)
- Four readouts, only inside تشخيص and only when it is on, from counters in the result handler. No behaviour change: the guard, the reveal, the follow and the audio path are untouched.
  - نتائج في الثانية: deliveries inside the last 10 seconds divided by the measured span.
  - الفاصل بين النتائج: mean / worst gap between consecutive deliveries in this session (a gap over 5 s is a pause or a restart, not a slow delivery, and is skipped).
  - من الاستلام إلى الرسم: mean time from the onresult entry to the end of onWords (paint included).
  - دفعات بأكثر من كلمة: how many deliveries carried more than one new word, and the largest such batch.
- Measured on a stub delivering one partial every 100 ms for 1.2 s and then one 5-word batch: rate 7.5 / ث, gap 102 / 105 ms, paint 1.2 ms, batch 1 — أكبرها 5 كلمة; panel hidden with diag off, shown with it on (412x915 screenshot).
- Regressions unchanged: flicker 0 violations, Fatiha perfect/plain/merge/dagger/revise 29/29 and drop 2/29 by design, strip byte-identical, full hizb 1208/1208 with 0 stale and 0 mistakes.

## v17.25 / sw tasmee-v17-47 — a chunk of words already recited cannot be credited twice (Dec 7, 16:50)
- The auditor measured one real hole in v17.23's guard: at a word boundary where two ayahs open with the same phrase (2:40 and 2:47 both open «يا بني إسرائيل اذكروا»), a late 4-word chunk of the words from 2:40 was applied to the words at 2:47 — four spans went .ok, seenMax 695 → 699, no rejection.
- The signal is the one the shell already sends: `e.resultIndex`, the first result that changed in the event. `readResults` now returns `{items, ri}` and tags every item with its own list index; `mergeSegs(base,fresh,ri)` takes the new speech as the items from `ri` on. A chunk of two or more tokens that is word for word a run of tokens already consumed is a re-delivery and is dropped — `segs` is left exactly as it was (the base when the event arrives right after a restart). Single tokens are never checked, so a repeated word still advances.
- Proof, first hizb = 1208 words, recognizer restarting every 15 words (55 restarts), the auditor's shape (bare 4-word event, no resultIndex, right after softReset+startRec):
  v17.24 at word 696: tent 696 → 700, seenMax 695 → 699, ok spans 696 → 700, diagStale 0 (accepted).
  v17.25 at word 696: tent 696, seenMax 695, ok spans 696, diagStale +2 (rejected twice, by the new check and by the v17.23 guard), and the walk then continues to 1208/1208 with 0 mistakes.
  Genuine recitation is untouched: full hizb walked forward, pos 1208/1208, rev 1208, diagStale 0, 0 mistakes, at both 1 word and 20 words per delivery.
- Regressions green on v17.25: Fatiha merge/dagger/revise 29/29, drop stops at 2 by design, flicker 0 violations, beeps 1/1, 0/0, 1/2, endsnap, pause, errword, scrollback (1232 words), strip equivalence byte-identical, stale_test outcomes identical to v17.24 (staleDelta 2 vs 1 — the new check fires on the same event).

## v17.24 / sw tasmee-v17-46 — paint is O(changed), and the highlight stops lagging (Dec 7, 16:24)
- `paint()` used to recompute the class of every span (1208-1232) and `updStrip()` rescanned every word and segment on every partial. Now a dirty range is tracked from the reveal events and from the cursor's movement, and only those spans are recomputed; the strip keeps each segment's word range and touches only the segments whose words were repainted plus the one that was and is current. `errKeys` is kept in step with `errCount` so the strip never rescans the mistake list.
- The background transition on `.w` went from 250 ms to 70 ms: at 250 ms the highlight faded in a quarter second after the word was already readable, on every word.
- Measured in real Chrome, same harness, full hizb, 1232 words, one final partial per word at 40 ms:
  average paint per partial at 10% / 50% / 90% of the range: 1.00 / 0.97 / 1.04 ms → 0.28 / 0.23 / 0.22 ms; worst paint 11.3 → 4.2 ms; word gaps med 44 → 43, p90 50 → 50, p99 62 → 56, max 111 → 110 ms; stale 0, every partial paints, all 1232 revealed.
- Equivalence: the strip's class strings are identical between v17.23 and v17.24 across a full scenario (start, four utterances with a mistake, three partials, إنهاء).
- Regressions: Fatiha 5/5, correction clips unchanged, monotonic reveal 0 violations, end screen 6+1 red, tab return identical, range change clean, pause keeps its 5.

## v17.37 / sw tasmee-v17-59 — a chunk of words he already passed is not a mistake (Dec 8, 14:25)
- The auditor's far-back injection at pos 700 on v17.35 was rejected by the duplicate guard (diagDup 0->1, tent reset), but the page still restarted the recognizer on that path (one errCount), so a stale chunk could still land as a "mistake" with a card and a clip. v17.37 adds a re-delivery guard at the very top of `onWords()`: when the delivery's last 2-5 tokens are all words already passed (within 80 words behind pos), the whole delivery is dropped — `diagStale++`, return — before any comparison. A re-delivered chunk can no longer become a mistake, cannot trigger the shaikh clip, and cannot close the mic.
- The recognizer backoff is no longer silent: when the computed backoff is 2000 ms or more, the fixed slot above the action bar says «انقطع الاتصال بالتعرف على الكلام — أعيد المحاولة بعد N ث، تابع القراءة» instead of a dead microphone with no explanation.
- Proof (deterministic stub, pointer at word 300, one 5-word far-back chunk): v17.36 -> pos 301, errs 1, clip 1, correction card shown; v17.37 -> pos 300 unchanged, errs 0, clip 0, card «—», diagDup 2, diagStale 2.
- Regressions green on v17.37 (same harnesses as v17.36): the backwards repro is unchanged — stale pointer at 86 with maxPos 136, mismatch at ayah 89 gives pos 136 -> 137, card «أَوْ» في الآية 89, clip 005089.mp3#t=43.41, 0 red boxes, never moves backwards; the ordinary mismatch is unchanged — card «الْحَقِّ» في الآية 84, clip 005084.mp3#t=10.93, pos 56, greens 55, no recognizer restart on the mismatch itself (srStarts 1 -> 1), clip only; reload restore 26/26 with «كمّل من حيث وقفت: كلمة «وَإِذَا» في الآية 83»; mid-session start 26 -> 35 and 33 -> 42 with 0 mistakes; range controls restore 8/8 across سورة / صفحة / الجزء with the same pos; tapping a word 18 -> clip -> continues at 19; the correction card hides on the right word and returns on the next mistake.
- index.html 3,514,597 bytes, APP_VER '17.37'.

## v17.38 / sw tasmee-v17-60 — the stale-chunk guard fires only after the matcher fails (Dec 8, 15:27)
- v17.37 put a pre-filter at the top of the word path: take the last five tokens, ask whether each one appears anywhere in the previous 80 words, drop the delivery if two do. The comparison ignores diacritics and the article, so a token ahead of the pointer matched a word behind it and clean recitation was thrown away: on the full hizb-1 walk 244 of 1208 deliveries moved nothing, the longest stall was 9 words, and the screen ended fully green so the loss was invisible. That stall is what he hears as the app not taking his voice.
- The pre-filter is gone. The question is now asked only after the matcher has already failed on a delivery, and only about the delivery's tail: a suffix of 3 to 5 tokens that is a contiguous run of words ending strictly behind the pointer is the recognizer re-hearing its own tail, so the error is dropped, no card, no clip, the microphone stays open, and the stream cursor is moved to the end of what was delivered so his next real words are compared with the word he is on (without that, the next delivery was compared against the start of the transcript and he got carded one word later).
- Measured on the same harness, full hizb 1, one delivery per word: v17.35 committed 1208, no-advance 0, diagStale 0. v17.37 committed 964, no-advance 244, longest 9, diagStale 244, pos 1207. v17.38 committed 1208, no-advance 0, diagStale 0, pos 1208/1208, greens 1208. (The auditor's harness reports 1290 deliveries because it adds one extra per ayah; its absolute numbers differ, its shape of the regression — committed down, stale up, longest stall 9 — is what this fixes.)
- Check 4 holds: far-back chunk at pos 300 gives pos 300 unchanged, errs 0, recognizer starts 1 to 1, clip 0, card none, diagDup 2, diagStale 1. New: after the drop he continues cleanly — the next three words take him 300 -> 303/303 with 0 mistakes, no clip, no card.
- Twin opening credited again: words 623-626 at pos 696, ok spans 696 -> 700, rejected false.
- Regressions unchanged: backwards repro 136 -> 137 with the card on «أَوْ» في الآية 89 and clip 005089#t=43.41, 0 red boxes; ordinary mismatch card «الْحَقِّ» في الآية 84, clip 005084#t=10.93, pos 56, greens 55, no recognizer restart on the mismatch; reload restore 26/26; mid-session start 26 -> 35 and 33 -> 42; tap a word 18 -> 19; skip mistake still carded («الَّذِينَ» في الآية 7); backoff message at 2800 ms unchanged.
- index.html 3,516,090 bytes, APP_VER '17.38'.

## v17.39 / v17.40 / v17.41 / sw tasmee-v17-63 — the pointer now follows the words on the screen (Dec 8, 21:10)
- His 9:02pm report: reciting Surah Al-An'am he reached ayah 13, the app counted ayah 11, carded him every time he recited 13, and played the shaikh at ayah 11, although ayahs 11 and 12 were already green. Reproduced in surah mode from ayah 1: he recites two ayahs without a pause, the recognizer sends interim hypotheses only, and the committed pointer moved only on FINAL results. The paint moved (seen/tent), the pointer did not. On v17.38, with finals through ayah 10: pos 149 (ayah 11) while greens stood at 159 (through ayah 12); reciting ayah 13 gave card «الصحيح «سِيرُوا» في الآية 11 — أنت قلت «لمن»» and clip 006011.mp3#t=1.06.
- v17.39: the tentative pointer commits. `tent` is computed from the same evidence the paint uses, so `st.pos` follows it (with `st.cur`), and no word can be green behind the pointer. Same repro: pos 159 at ayah 12, but a new card appeared at the ayah boundary, «الصحيح «قُلْ» في الآية 12 — أنت قلت «بسم»».
- v17.40: that card was the revision resync, which reset `st.cur` to 0 and re-walked the whole transcript from the surah's first word («بسم») against the word he was on. It now re-walks from the first revised token, and a replaced interim tail (what every new utterance does) is treated as consumed finals, not as a fresh transcript.
- v17.41: a third fault surfaced under the hizb-1 walk at 2:26: the duplicate guard read the whole growing partial as its chunk, so «إِنَّ اللَّهَ» (a pair that appears earlier in the surah) was found as a repeat, both tokens were marked consumed, and «اللَّهَ» was swallowed unmatched; the next word was then carded. The guard now considers only the tokens past the cursor.
- Measured, surah Al-An'am from ayah 1, finals through ayah 10 then interim only: v17.38 pos 149 / greens 159 / 1 mistake / card ayah 11 / clip 006011. v17.41 pos 184 (ayah 13) / greens 184 / 0 mistakes / no card / no clip; reciting ayah 13 again changes nothing.
- Regressions green on v17.41: hizb 1 walk with one delivery per word 1208/1208 committed, 0 stale, 0 dup, greens 1208; hizb 1 walk with a growing partial per word plus a final at each ayah end 1208/1208, 0 stale, 0 dup (v17.38: committed 82, v17.40 stalled at 2:26); twin opening 623-626 credited 696 -> 700 and the walk then reaches 1208 with 0 mistakes; far-back chunk pos 300 unchanged, errs 0, recognizer starts 1 to 1, no clip, and he continues 300 -> 303; backwards repro 136 -> 137 with the card on «أَوْ» في الآية 89 and clip 005089#t=43.41; ordinary mismatch card «الْحَقِّ» في الآية 84, clip 005084#t=10.93, pos 56; reload restore 26/26 with «كمّل من حيث وقفت»; mid-session start 26 -> 35 and 33 -> 42; tap a word 18 -> 19; skip card «الَّذِينَ» في الآية 7; reconnect message at 2800 ms.
- Known, unchanged: a genuine mistake inside one long interim partial can still be skipped over by the matcher's tolerance. v17.38 behaves the same way; the canonical mistake tests (card, clip, forward-only) are unchanged.
- index.html 3,517,670 bytes, APP_VER '17.41'.

## v17.42 / sw tasmee-v17-64 — a replaced segment is all chunk, and a duplicate final says nothing (Dec 8, 21:35)
- Two readings from the independent rig on v17.41.
- (1) diagStale 84 where the baseline is 2. Cause: with the pointer now committing from the interim hypothesis, the final that closes each ayah re-delivers words the growing partial has already committed. The "previous ayah arriving late" check dropped it correctly, and counted each one. Nothing was lost (committed 1208 of 1208), but the counter was noise. A delivery that carries nothing past the cursor is now a silent no-op: `all.length===st.cur` returns before both counters. Measured on a replica of the rig's shape (1290 deliveries = a growing partial per word plus a final at each ayah end): diagStale 84 -> 0, dup 0, committed 1208, greens 1208, errs 0, longest no-advance run 1 delivery.
- (2) A far-back chunk at pos 700 was credited as speech (dup 0, pointer 700 -> 701). Cause: v17.41 bounded the duplicate guard to the tokens past the cursor, computed from the merged stream. When a recognizer restart replaces the stream, the cursor is beyond the new stream's length, so the chunk came out empty and the guard never ran; the matcher then credited the unplaceable token on its forced path. The guard now treats a replaced segment as entirely new (all of it is the chunk) while a growing partial still only offers its unconsumed tail.
- Verified: words 560-563 injected at pos 700 gives pos 700 unchanged, dup 1, 0 mistakes, no clip, no card, both with and without a recognizer restart before the chunk. The 300 variant: pos 300, dup 1, 0 mistakes, recognizer starts 1 to 1, and he continues 300 -> 303.
- Regressions green on v17.42: hizb 1 walk (one delivery per word) 1208/1208 committed, 0 stale, 0 dup; hizb 1 walk (growing partial per word plus a final per ayah) 1208/1208, 0 stale, 0 dup; twin opening credited 696 -> 700 and the walk reaches 1208 with 0 mistakes; Al-An'am from ayah 1 with finals only through ayah 10 pos 184 (ayah 13), greens 184, 0 mistakes; backwards repro 136 -> 137 card «أَوْ» في الآية 89 clip 005089#t=43.41; ordinary mismatch card «الْحَقِّ» في الآية 84 clip 005084#t=10.93 pos 56; reload restore 26/26; mid-session start 26 -> 35 and 33 -> 42; tap 18 -> 19; skip card at ayah 7; reconnect message at 2800 ms.
- Not reproduced: the rig's single 7-delivery no-advance run. On the replica the longest run is 1 delivery. Needs the rig's exact delivery types and word index to chase.
- index.html 3,518,373 bytes, APP_VER '17.42'.

## v17.44 / sw tasmee-v17-66 — the box that hid a word he had passed, and a clip that ends on a word (Dec 8, 21:55)
- His 9:49pm and 9:51pm reports, two defects: «الشيخ بيقول كلمة والأوديو بيقف في نصها», and tan boxes with no text where «مَا كَانُوا» should be, at ayah 5 and at ayah 23 of Al-An'am.
- (1) The boxes were never empty. Dumping every span of Al-An'am ayah 23 showed the text in the DOM for all of them, including the two he photographed: the span carried `w hid`, and `.w.hid` paints `color:transparent` on `--hid-bg`, which is the tan. So the text was there and the styling erased it. What put a word behind the pointer into the hidden state: a recorded mistake (the missed word is consumed but not revealed), a catch-up jump, and since v17.41 the tentative commit, which moves the pointer on interim hypotheses before the paint reveals. Hiding is meant for words he has not reached yet.
- Fix: `wordClass` marks a hidden word behind the pointer `hid past`, and `.w.hid.past{color:var(--fg)}` gives it back its text inside the same tan box. Nothing writes a token into a span; the canonical word text is untouched. An intermediate build that also set `seen[i]` for the missed word was discarded: it counted the missed word as recited (greens 11 instead of 10).
- Measured: mistake at word 11 gives pos 11, greens 10, errs 1, span 10 is `w hid past` with «أَقْرَبَهُمْ» visible, spans ahead still `w hid`. Headless Chrome screenshot 430x900 of the same state shows the missed word in tan with its text and the words ahead still blank boxes.
- (2) The correction clip was cut at a flat 4 s, which lands mid-word. It now ends at the start of the fifth word after the mistake word — four complete words — using the per-word offsets the player already had, so the cut is always a word boundary; the clip falls back to the end of the ayah when the ayah ends first, and to 4 s only when a riwaya has no timings. The 2.5 s audio guard is unchanged.
- Measured on the clip harness: mistake word at ayah index 10 of 26, smStart 22220 ms, smEnd 31690 ms, clipMs 9470; the clip ran 9470 ms, stopAudio at 9518 ms, the microphone reopened (busy false, recognizer running) and the panel read «تابع من كلمة «مَوَدَّةً»». The harness's fake audio first had a frozen `currentTime`, which tripped the stuck-audio watchdog at 5.3 s and made the panel read «الصوت غير متاح» — a harness artifact, not the app.
- Regressions green on v17.44: hizb 1 walk one delivery per word 1208/1208 committed, 0 stale, 0 dup; growing partial plus a final per ayah 1208/1208, 0 stale, 0 dup; rig shape 1290 deliveries, committed 1208, longest no-advance 1; twin opening 696 -> 700 and on to 1208 with 0 mistakes; far-back chunk at 700 pos unchanged dup 1 with and without restart, at 300 then continuing 300 -> 303; backwards repro 136 -> 137 card «أَوْ» في الآية 89 clip 005089#t=43.41; ordinary mismatch card «الْحَقِّ» في الآية 84 clip 005084#t=10.93 pos 56; Al-An'am from ayah 1 mixed to 14 ayah marks pos 184 (ayah 13) greens 184, 0 mistakes, 0 clips; reload restore 26/26 with «كمّل من حيث وقفت»; mid-session start 26 -> 35 and 33 -> 42; tap a word 18 -> 19; skip card «لِلَّهِ» في الآية 2; reconnect message at 2800 ms.
- index.html 3,519,838 bytes, APP_VER '17.44'.

## v17.45 / sw tasmee-v17-67 — a lost word is not his mistake, and no card comes from one hypothesis (Dec 10, 23:30)
- His 11:08pm report on v17.44: the app works well overall, one remaining fault, false positives — he recites a word correctly, the app cards it wrong, stops and plays the shaikh there, on some words in Al-An'am ayah 1 to about 20.
- Measured first, on Al-An'am 1 to 20 (309 words), with a recognizer that speaks every word correctly and then rewrites the transcript, on three builds (v17.44, v17.44 with the tentative commit disabled, v17.38). The tentative commit is not the cause: identical results, and the pointer was never ahead of his speech (drift 0 in every run). Near misses are almost always forgiven already (34 planted, 1 card, a two letter transposition inside «كان»). What does card him is a word the recognizer LOSES: 54 lost words gave 24 cards and 492 deliveries instead of 311, because each loss cascaded into cards on the neighbouring words.
- (a) One word gap is now credited instead of carded. A lost word and a skipped word leave the same transcript, and the app was stopping his session for a word he said. Isolated test, one word lost with the words after it in place: v17.44 pos 61, greens 60, card «الصحيح «فَسَوْفَ» … يبدو أنك تخطيتها أو نسيتها»; v17.45 pos 68, greens 68, 0 mistakes, no card.
- (b) A card no longer comes from one hypothesis. An error is parked: the microphone stays open and the pointer stays put; the next hypothesis that shows the same word wrong confirms it and cards at once, and a two second timer re-runs the matcher on the transcript as it stands then for when the deliveries stop. Before, the first hypothesis won and every new delivery cancelled the deferred check.
- (c) Neighbour forgiveness no longer depends on how far off the token looks: when the next two tokens match the next two words the token was misheard, not wrong.
- (d) The muqatta'at branch now applies only to a surah's opening word, and it can no longer stop the delivery. Any word normalizing to a muqatta'at spelling used to freeze the matcher: «أَلَمْ» (norm «الم») with a near miss («لام») left the pointer at word 67 for good, the cursor ran on, no card, no message. Reproduced identically on v17.38, so it was old. Now that delivery cards on «أَلَمْ» and the session carries on (pos 67 to 72, greens continue).
- Measured false cards per 100 words on Al-An'am 1 to 20: clean speech 0 before and after. Lost-word model 24 cards before, 14 after. Near-miss model 1 before, 1 after. Hizb 1 walks unchanged: 1208/1208 committed, 0 stale, 0 dup, 0 cards.
- Not yet explained: 12 of the remaining 14 lost-word cards. Two of the 14 had the word after the lost one repeating a word just before the pointer, so the repeat path is not the whole story; one lost word on its own is credited (the isolated test above), so the rest come from a chain inside one delivery. Next: trace one of them.
- Regressions green on v17.45: hizb 1 walk one delivery per word 1208/1208; growing partial plus a final per ayah 1208/1208; rig shape 1290 deliveries, longest no-advance 1; twin opening 696 to 700 and on to 1208; far-back chunk at 700 unchanged with and without restart, at 300 then continuing to 303; Al-An'am mixed through 14 ayah marks pos 184 (ayah 13), greens 184, 0 mistakes, 0 clips; correction card «الْحَقِّ» في الآية 84 with the clip; clip length 9470 ms ending on the fourth complete word, microphone back at once; reload restore 26/26; mid-session start 26 to 35 and 33 to 42; tap a word 18 to 19; card stays until swiped; reconnect message at 2800 ms.
- Changed expectation: the backwards repro (a stale pointer poked to 86 while he had reached 136) now snaps forward with no card, because the parked error is confirmed after the pointer has been restored and the error it finds is behind the pointer. Safety is unchanged: no backwards move, no red boxes.
- index.html 3,523,242 bytes, APP_VER '17.45'.

## v17.46 / sw tasmee-v17-68 — the sura names read right, and the dropdown fits at the Large font (Dec 11, 18:12)
- From Khaled's brother's audit of the live page, two of the three concrete items.
- «آل عمران» lost its madda because the option label stripped every combining mark, and the Uthmani data writes the madda as a combining U+0653 over a bare alef. «سبإ» and «النبإ» carried the hamza below, which is the Uthmani spelling of those two names but not how they are written in normal Arabic. The display name now maps alef+madda to the composed alef-with-madda, which survives the strip, and suras 34 and 78 are written «سبأ» and «النبأ». The Quran text itself is untouched; only the name labels changed.
- The dropdown clipped at the Large font because every option carried the word «سورة» before the name and the select could not fit «3 - سورة آل عمران» at 23 px. The label is now «3 - آل عمران», and the sura field gets a little more room at fs-l with 3 px side padding. Measured in headless Chrome at 430 px: at fs-l the select's scrollWidth equals its clientWidth (397 = 397) and the screenshot shows the full name.
- Verified by screenshot at Medium and Large: «3 - آل عمران» complete in both, header reads «سورة آل عمران — 200-1». Option labels for 3, 34 and 78 read «آل عمران»، «سبأ»، «النبأ».
- Regressions green on v17.46: hizb 1 walk 1208/1208, 0 stale, 0 dup; rig shape 1290 deliveries, longest no-advance 1; correction card «الْحَقِّ» في الآية 84 with its clip; mistake at word 11 gives pos 11, greens 10, 1 error; Al-An'am mixed through 14 ayah marks pos 184 (ayah 13), 0 mistakes.
- index.html 3,524,363 bytes, APP_VER '17.46'.

## v17.47 / sw tasmee-v17-69 — start screen, deletable report, reading visits (Dec 19, 14:1x)
- Start screen in front of the app: `#view-start` (first `.view`), flat illustration inline SVG (child on a prayer rug, open mushaf, mihrab arch, gold star, blank face), caption, two buttons. `body.startmode` hides #selbar/#strip/#headrow/#modebar; #actions hidden on start; the four tabs are unchanged and تسميع stays the highlighted one.
- «تسميع» → the existing tasmee screen, untouched: the tab handler does the switch (so his range, settings and a paused session behave exactly as before). Entering tasmee pushes one history entry (`{tasmee:'tasmee'}`); `popstate` back to `{tasmee:'start'}` shows the start screen again. Boot replaces the initial entry with `{tasmee:'start'}` and calls showStart().
- «قراءة» → `openQuranApp()`: with the shell bridge it calls `openQuran` (pkg com.tmkeen.alquran, Play URL as fallback); the shell answers `app` (launched), `play` (not installed → Play page) or nothing (older shell → falls back to `openChrome` with the Play URL). In a plain browser it opens the Play URL in a new tab. No reading entry is written unless the app actually launched.
- Reading visits: `tas16_reading` holds the pending start (survives the app being killed). `readingClose()` runs on visibilitychange→visible and at boot, writes `{ts, mode:'reading', durSec, open}` into the same history array. Cap 3 h: past it the entry is stored with `durSec:null, open:true` («بلا مدة مسجلة») instead of a fake duration. Under 5 s nothing is logged.
- Report: reading entries are excluded from sessions/ayat/accuracy/trend/sura grades/suggestions (they carry no words); they list as «قراءة المصحف» with the duration and no percentage. Per-entry 🗑 (confirm) and «مسح كل التقارير» (confirm, separated at the bottom of the card) touch only `tas16_history` — `tas16_mistakes` (mistake log + review schedule) is never touched; verified with a seeded mistake log surviving both deletes.
- Verified in headless Chrome 430x900 against a local copy of the page: start→tasmee (view-tasmee on, actions flex, selectors visible, header restored), plain-browser قراءة opens the Play URL, bridge call `openQuran` fires, an older shell falls back to `openChrome`, back from tasmee returns to the start screen (`{tasmee:'start'}`, view-start on), 10-minute reading visit logged as 600 s with the mistake log intact, 5-hour pending visit logged with no duration, one-entry delete and clear-all leaving the mistake store at 1 entry.
- index.html 3,535,471 bytes, APP_VER '17.47'.

## v17.49 / sw tasmee-v17-71 — reading mode on the printed page, home button (Dec 19, 15:4x)
- Reading mode `#view-read`, opened from «قراءة» on the start screen (and from `popstate {tasmee:'read'}`). No microphone, no scoring.
- The page is the printed mushaf look, built from the app's own data and palette: `PG.pages` (Madani 604, Hafs), one justified block (`.mb`, `text-align:justify;text-align-last:justify`) of Uthmani text with the app's gold-ringed ayah markers inline, a juz chip + surah name header, a centred surah banner, and the page number in the footer «— ٣ —»; paper #fffaf0 / frame #d9c9a3 / marks #7a5c10 (the «ورقة المصحف» palette). Line breaks are CSS justification, NOT the print's fixed 15 lines.
- Turning: «السابق»/«التالي» and a horizontal swipe (RTL: right swipe = next). Bar shows «صفحة N / الجزء».
- Bookmark `tas16_bookmark` {sura,ayah,page,juz,ts}: tap an ayah (text or marker) to set — soft gold band + solid gold marker; tap again to clear; 🔖 jumps to the marked page. Survives restarts.
- Reading session in the report: `{mode:'reading', pFrom,pTo,jFrom,jTo,ayFrom,ayTo,stop, durSec, open}`. Report line: «صفحة ٣–٤ · الجزء الأول · الآيات في الصفحات: البقرة ٦ – ٢٤» + «توقفت عند: البقرة ٨». Excluded from tasmee stats/trend/grades/suggestions. 3 h cap → «بلا مدة مسجلة»; <5 s not logged; boot closes a killed sitting with no duration.
- 🏠 `#homeBtn` in `#apphead` (absolute, 34px*--ts, translucent chip), hidden on the start screen; `closeRead(); readmode off; replaceState({tasmee:'start'}); showStart()`. Works in a plain browser; Android back unchanged.
- Reading mode hides the tab bar (`body.readmode #tabs{display:none}`) and keeps only the page, the bar, the bookmark and home. «افتح تطبيق المصحف» stays under the page, low contrast (his answer pending).
- Verified: قراءة opens the reading mode; home from tasmee and from reading lands on view-start with startmode on, home hidden, tabs restored; report rows read «الآيات في الصفحات: البقرة ٦ – ٢٤» / «توقفت عند: البقرة ٨»; 10-minute sitting logged as 600 s; 5-hour sitting logged with no duration; single delete and clear-all leave tas16_mistakes at 1 entry.
