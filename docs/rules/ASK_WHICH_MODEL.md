# Ask which model, before the work starts

**Answer:** No generation model is the approved one until Fendi confirms it for this client and this job. Ask him first. Record his words and the time. Then send that model.

| | |
|---|---|
| Out | Starting a paid generation because a skill, a doc, or a default named Seedance, Gemini, Veo, or any other model. An agent confirming a model on its own say-so |
| In use | `avt_model_choice_get` before a paid call. If nothing is confirmed, ask him, then `avt_model_choice_record` with his words and the time. He can also press Confirm model on the shot. Seedance and Veo 3.1 are both first-class for photoreal motion. Wan, Kling, Gemini stills, Grok and Genjutsu stay available. A dry run and a $0 call do not need a confirmation |
| His words | "Seedance should not be the only approved route Gemini animations are particularly good for things like this as well" and "We should not be pigeon holed on models because each client will want something different so have cursor update that and that the approved model should be requested and consulted with me before any work starts so all agents can remember to ask instead of just executing" |
| When and where | 16 Dec 2026, 11:28 AM CT and 11:29 AM CT |
| Stored in AVT as | a `generation_model_choices` row for the project or the shot (`avt_model_choice_get`). Not a standing-rule row |

## What an agent does

1. `avt_model_choice_get` with the project, and the shot when the call will name one.
2. If a confirmed row matches the model the call will send, send it. Do not ask again for that same model.
3. If none does, stop. Ask him which model, for this client and this job. Record the answer with `avt_model_choice_record` (`fendi_words`, `instructed_at`). Then send.
4. A skill names a tool. `animate-a-still` names `montage-shot`. That lock is the tool, not the model. The model is the confirmed row.

A paid call without a matching row is refused. The refusal says to ask him. Nothing is sent.

## The agent's reading (not his words)

"Gemini animations" is read here as Veo 3.1 on Google Cloud Vertex AI. The caller names `veo-3.1-generate-001` or `veo-3.1-fast-generate-001` (`veo-image-to-video` and `video-providers-veo-generate`). The retired Gemini AI Studio id `veo-3.1-generate-preview` is refused and is not rewritten. He did not say the string Veo. Veo is offered beside Seedance. It is not the new only route.

Google's Gemini Omni 1.2 Flash (`gemini-omni-1.2-flash`, edge function `omni-video`) was added on 17 Dec 2026 on his "Yes" to wiring it into AVT on his Gemini API key. AVT reaches that key through Control Center (`Frost_Gemini`). It needs its own confirmation: a Veo row does not cover it, and Runway's `gemini_omni_flash_1.1` is a different model on a different route.

## Earlier wording this replaces

`HARD_RULES.md` used to name Seedance as the photoreal motion route and Veo, Wan and Kling as options to try, and it said the choice was a mapping step rather than a gate. The 16 Dec instruction adds the confirmation, and it keeps the 8 Dec rule that the tool must not hard-code which model wins. The old `grok_approval` gate, which singled out Grok, stays removed.
