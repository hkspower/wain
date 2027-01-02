# شوق and سالم — the agents as ElevenLabs holds them

**There are two wain agents, and nothing falls back from one to the other.** Shouq (شوق) is
`agent_1701m1gcrccrethae9y3nyv1e116` («شوق — وين AI»): her calls and her own surfaces. Salem (سالم) is
`agent_5101m4wwgr3ae5qat412ezcnffhn`: his typed chat at `/salem` and his call from `/salem`'s header.
Each has its own first message, prompt (hers in feminine grammar, his in masculine), voice (Maryam
`3AH0h1SXwwhE8vUUWuQW` for her, Mustafa `TbzNVcMOFmKd8tUT5liY` for him, both `eleven_v4`) and widget
settings. They share the knowledge base and the three tools by id. The 25 Shouq tests are still
attached to his agent, which is an open item (see CLAUDE.md, 14 October).

The site and the app pick the agent by persona: `agentIdFor(persona)` in `src/lib/wain-ai.ts`, and
`agentIdFor` in `flutter_app/lib/ai/config.dart`. The typed chat sends `conversation.text_only` and no
voice override. The mid-call «بصوت سالم» switch and its `override-voice-id` are gone.

## Live now (2 January 2027)

The AI calls went on at www.wainkw.com that morning, and both agents were brought up to date first.

| | شوق | سالم |
|---|---|---|
| version | `agtvrsn_9801mbaw23khefk8tnb5786cpvmv` | `agtvrsn_6301mbaw27mkejv95asvqcbnmhmq` |
| instructions | `prompts/shouq.txt` | `prompts/salem.txt` |
| told after a filter stops an answer | `prompts/shouq-after-a-filter.txt` | `prompts/salem-after-a-filter.txt` |
| turn-taking | eager, 7 s | patient, 10 s |

- **The guide is read from the site.** Document `ltvbqzF3L9QoJcR5ZTar` is
  `https://www.wainkw.com/data/agents-guide.txt`, read again every day. `scripts/gen-agents-guide.mjs` writes it
  in every build from the same places as the pages, so a deploy is the whole job: nothing to pin and nothing to
  attach. Before it, both answered from October's list, which still sent people to places that have shut.
- **The instructions named a shut place themselves** (سوق شرق, twice, as the good answer for «sea and
  air-conditioned»). `tests/shouq-brief.test.mjs` reads the files in `prompts/` and fails if they name one again.
  Change a prompt there first, then put it on the agent with `agents_update_prompt_settings` (the whole text in one
  call), and compare what comes back.
- **A content filter can stop an ordinary answer.** Asked where to take an elderly mother, شوق was stopped as
  «religion or politics» (score 0.947; ElevenLabs does not show the stopped words, most likely «الله يحفظها»), and
  ElevenLabs' own text then made her say an apology in English. All seven filters are on as before; the text after one
  fires is ours now: answer the same question again in Kuwaiti, without a prayer. The next run was not stopped, so
  that text has not been seen at work.
- **Cost.** One answer reads about 38,000 tokens, 290 credits when nothing is cached; a minute of talking is about
  1,000 (worked out from October's calls, not measured since). Four test runs that morning cost 1,587.

## 7 October: Main became the tuned agent, 100% of traffic

`shouq-agtvrsn_6801m4ass4apec1v9apsx2svzscw.json` — Main's configuration as it serves callers,
read back with `agents_get` after the upload («upload agent shoug and salem», 7 October).

Main had the 6 October dashboard rewrite (18 of 25). The tuned agent was first restored on a
branch, `tuned-restore` (24 of 25, see below), and then written onto Main itself so the dashboard's
own test widget and every caller hear the same agent. A merge could not do it: Main had changed
the prompt and the branch had not, so a three-way merge keeps Main's text (`merge_branch_preview`
showed only `llm` moving). Written instead through the per-section update tools:

| field | was on Main | now |
|---|---|---|
| prompt | ~5K rewrite | the tuned ~25K, **byte-identical** to `tuned-restore` (compared after the write) |
| LLM / temperature | `gemini-3.5-flash` / 0.32 | `gemini-3.8-flash` / 0 |
| first message | «أهلاً معاك شوق من فريق وين دوت كوم…» | «هلا والله! أنا شوق من «وين»…» |
| TTS speed / effect | 1.02, phone filter | 1.06, no filter |
| turn | timeout 5, normal, three fillers at 2.5 s | timeout 7, eager, «ثانية وحدة…» once at 3 s |
| background sound | restaurant at 0.01 | none |

Kept from Main on purpose, the only remaining difference from `tuned-restore`: 31 extra ASR
keywords (Sabah Al-Salem areas, coffee words) and six extra «don't interrupt» terms
(«تسلم», «هلا»…). Both only widen recognition. Deployment: Main 100%, `tuned-restore` 0% (kept,
not archived, as the known-good copy).

**Not re-tested on Main.** The suite (24 of 25) ran on `tuned-restore`; Main differs from it only by
the keyword and ignore-term supersets above.

## Full import (7 October) — everything ElevenLabs holds for this agent

| path | what | how it was taken |
|---|---|---|
| `shouq-agent-full.json` | the whole agent document at Main's head: conversation config, widget, evaluation criteria, guardrails, auth, privacy, overrides, attached test ids, procedures, workflow | `agents_get` with no `fields`, saved from the tool's own file, minus the account-permission block |
| `tools/{show_places,open_place,report_gap}.json` | the three custom tools as standalone records, with their ids and usage counts | `agents_get_tool` |
| `tests/<id>.json`, `tests/index.md` | the 25 attached tests | `agents_get_test`, one by one |
| `knowledge-base/<id>.md` + `.meta.json` | all eight knowledge-base documents in the workspace (as they were on 7 October; what is attached now is in the table below) | URL documents (v3–v7): the file at the commit each one is pinned to — the exact bytes ElevenLabs fetched. Text documents (v1, v2, «المطاعم والكافيهات العصرية الحديثة»): the text ElevenLabs returns, sizes equal to its `size_bytes` |
| `procedure-technical-issue.json` | the one procedure on Main («When user reports a technical issue», a generic dashboard template) | `agents_get_procedure` |
| `branches.json` | the five branches and the live split | `agents_list_branches` |

**A private copy lives on Hostinger** at `/home/u130124229/domains/wainkw.com/storage/agent-live/` — outside
the docroot (no URL reaches it), directories 0700 and files 0600, in the one directory a site deploy never
prunes. `scripts/publish/agent-archive.php install <commit>` pulls this folder from a commit-pinned raw URL and
refuses any file whose sha256 differs from `MANIFEST.json`; `verify` re-hashes what is on disk. Regenerate the
manifest with `node scripts/gen-agent-manifest.mjs` after changing anything here, then re-install.

**Not imported, on purpose:** conversation transcripts and recordings (callers' voices and words — personal
data, and they stay where `privacy` says they are kept), test-run history, and account or billing data.

| KB id | version | size | attached |
|---|---|---|---|
| `ltvbqzF3L9QoJcR5ZTar` | the site's own guide, read daily (2 January) | 103,015 | **yes, to both** |
| `ynRNIOiliu2vKBN4d9H6` | v5, commit `e4af2de0` | 73,002 | until 2 January |
| `HVj2QHQpi6vhaxukWMOe` | v7, `8215f7d6` (rolled back) | 74,967 | no |
| `QuTdGKOBOWd3gPSCW80m` | v6, `24b18c04` (rolled back) | 76,806 | no |
| `xTqmrvefgSbzdcEyFjtG` | v4, `ab034b04` | 73,002 | no |
| `42rJoevyIOEFNEZ7TfCW` | v3, `1ab701ab` | 61,962 | no |
| `om8zzegLlJKtl4P5cyNb` | v2, text | 49,767 | no |
| `WzkQSLRq7en4DX17AIyL` | v1, text | 22,420 | no |
| `ANkRiRs8Xxy5poyujeTJ` | «المطاعم والكافيهات العصرية الحديثة», text | 3,496 | no — names places that are not in the catalogue |

## History in this folder

- `shouq-agtvrsn_1701m48bqsz4efwadjb8eabgawwt.json` — the last tuned version before the dashboard
  rewrite (6 October): the same prompt, `claude-opus-5-5` at temperature 0, which never answered
  inside the 4 s cascade.
- `shouq-agtvrsn_9001m48eqdd7fef8fykqqtrpqtx9.json` — Main's dashboard rewrite (gemini-3.5-flash,
  temperature 0.32, the 5K prompt with the Sabah Al-Salem section), saved whole before it was replaced.
- `tuned-restore` (`agtbrch_6101m4aqdpy7ej6aezd2qv2qjqeq`), forked from 1701 with `llm` →
  `gemini-3.8-flash`: suite `suite_3701m4aqfdf5fz5azjzqh990k7t6`, **24 of 25**; the one failure is the
  known turn-ends-at-a-tool-call shape («قهوة على البحر»).

## The rest of the setup, read back on 2 January

| | |
|---|---|
| Voice | شوق: Maryam `3AH0h1SXwwhE8vUUWuQW`; سالم: Mustafa `TbzNVcMOFmKd8tUT5liY`. Both `eleven_v4`, expressive, stability 0.35, similarity 0.75, speed 1.06 |
| Tools | `show_places`, `open_place` (client — run in the visitor's browser on wainkw.com; the dashboard's test widget does not define them, hence «not defined on client» there), `report_gap` (webhook → n8n `wain-gap`), `end_call`, `language_detection`, `skip_turn`; شوق also `flag_issue_for_review` |
| Knowledge base | document `ltvbqzF3L9QoJcR5ZTar` (the site's guide), RAG off |
| Auth | no auth; allowlist `www.wainkw.com`, `wainkw.com`, `staging.wainkw.com`; `require_origin_header` false |
| Overrides allowed | `conversation.text_only` |
| Limits | 600 s a call, `daily_limit` 5000, recording on, retention unlimited |
| Tests | the same 25 attached tests. Four of them still accept سوق شرق as a good answer and a fifth wants its distance, so read the reply, not only the verdict |

Mirror of the prompt in the repository: `scripts/wain-ai-brief.mjs` → `docs/wain-ai-agent.md`
(hand-adapted; see CLAUDE.md before regenerating).
