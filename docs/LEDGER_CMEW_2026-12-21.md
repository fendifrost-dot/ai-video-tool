# Ledger: Choose My Enemies Wisely (CMEW)

AVT project `8e30f156-1a5e-40a1-9600-43f0ba07e3a2`. Opened 22 Dec 2026 from the `provider_jobs` rows of the project, which hold every paid call made through AVT so far. Model confirmed in AVT for these sends: Gemini Omni 1.2 Flash (`omni-video`, `video_edit`). List estimates are the function's own (`estimatedUsd` on the job); the Google invoice is authoritative. A failed job ended at Google before a clip came back.

| When (CT) | Call | What | List estimate | Outcome |
|---|---|---|---|---|
| 21 Dec 14:08 to 14:43 | omni-video video_edit 720p 5 s, jobs fe90eae9, 1ecb62c7, b48ea08b, cd8ad51d, a0d92cd7, a125030f, e74a2b80, f186f92c | fire on his hoodie test (no shot), sent by the app's storyboard batch | 0.349 USD list each | all eight failed at the provider ("Duration cannot be set in response format for edit task" on the first); no clip |
| 21 Dec 14:44 | omni-video video_edit 720p 5 s, job 13866f5a | the same fire test | 0.349 USD list | clip 7f014cbe |
| 21 Dec 18:32 | omni-video video_edit 720p 10 s, job 43e3f943 | V1-01 room plate, locked camera, five kids with gas cans (shot e5420c04) | 0.699 USD list | clip 2bce7764; rejected by Fendi ("they all look the exact same and one even appeared out of nowhere") |
| 21 Dec 18:32 | omni-video video_edit 720p 10 s, job d1e81224 | the same | 0.699 USD list | failed at the provider; no clip |
| 21 Dec 18:36 | omni-video video_edit 720p 10 s, job 3a952207 | the same | 0.699 USD list | clip dd5b3a1a; covered by the same rejection |
| 21 Dec 18:53 | omni-video video_edit 720p 10 s, jobs 5b78f1ac and 82c55ce3 | V1-01 room plate, five distinct kids, each walking in through the doorway | 0.699 USD list each | roll A bc775d27 (Fendi: "v2 is good"), roll B add26e9a |
| 21 Dec 23:47 | omni-video video_edit 1080p 10 s, jobs e2071603 and e16f9634 | V1-01 plate on the new guide 6a48a859 rev 7 (his 48 mm framing, pan from the doorway onto the chair, push in) | 1.047 USD list each | 9f169b59: camera pulled back to a wide; 21f75256: a tripod and camera drawn in the room. Neither used |
| 21 Dec 23:52 | omni-video video_edit 1080p 10 s, jobs 3f1ca606 and 1fe88101 | the same, with the framing written out (close medium, seat and floor below the frame) | 1.047 USD list each | 06b591cd: chair about 57 % of the guide's size at the start; 5ad9381e (roll D): chair within about 5 % of the guide's size, picked for the mask-in |

Billed so far (jobs that returned a clip): 0.349 + 4 x 0.699 + 4 x 1.047 = 7.33 USD list.

## Build of intro, Hook 1, Verse 1, Hook 2 (Fendi, 22 Dec 2026 about 11 PM CT: "proceed the build out ... you do not need any further approval")

| When (CT) | Call | What | List estimate | Outcome |
|---|---|---|---|---|
| 22 Dec 23:1x | omni-video text_to_video 1080p 8 s, jobs a2d5ea0e, bcea2e18 | CO-01 Green Line train into 63rd and Cottage (shot 76c5fe5b), 2 rolls | 0.834 USD list each | clips 7a9f2b7c (A), 4ecb97d3 (B, picked: sign and crowd) |
| 22 Dec 23:1x | omni-video text_to_video 1080p 8 s, jobs c4cb7720, c683f24e | CO-02 student steps off the train (shot ae8811c3), 2 rolls | 0.834 USD list each | clips 91616b5d (A, picked), ef18e778 (B) |
| 22 Dec 23:1x | omni-video text_to_video 1080p 8 s, jobs ed726cc8, 5b56c696 | CO-03 student skirts the teens, drops the book (shot 0476a9ad), 2 rolls | 0.834 USD list each | clips 5d5ab2d4 (A, picked to 6.4 s: after that the student reaches for the book himself), 8c9e3404 (B) |
| 22 Dec 23:1x | omni-video text_to_video 1080p 10 s, jobs 7b568584, db82e218 | CO-04 teen picks up and opens the book (shot aa3f1adb), 2 rolls | 1.043 USD list each | 85cd5c32 (A: wrong title on the cover, never opens it), c1e4c255 (B: opens it and ends on the pages; wrong title for about 1 s) |
| 22 Dec 23:24 | omni-video image_to_video 1080p 10 s, jobs f1cf69a7, f6bcefd6 | CO-04 re-send from CO-03 frame f69ef569 with the title written | 1.043 USD list each | refused by Google before generating: "Your prepayment credits are depleted" (AI Studio prepay). Not billed |
| 23 Dec 06:2x | Gemini app on Fendi's plan, image edit + Create video ($0) | The book is his leather edition (his 23 Dec note and photos; continuity entity THE_BOOK 2f9eae90, anchors b7160a64 cover, 3146c82f spine). CO-03 roll C from roll A at 5.25 s with the top book edited; CO-04 roll D text only (the photo-start send was refused by Gemini's real-minor filter) | $0 | dfcda0d7 (CO-03 C: leather book drops, lands cover up), fb08566e (CO-04 D: cover reads the right title and both authors, ends on the opened pages); both candidates |
