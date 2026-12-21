# Cinetic Studio notice

AVT vendors Cinetic Studio v3.0.0 from
[Leonxlnx/cinetic](https://github.com/Leonxlnx/cinetic) at tag `v3.0.0`,
commit `ba59853731b5c1a8053fcdc979120f62921ce040`.

The skill folder is kept intact at [`cinetic-studio/`](cinetic-studio/).
The upstream MIT license is [`cinetic-studio/LICENSE.txt`](cinetic-studio/LICENSE.txt)
and [`cinetic-studio/UPSTREAM_LICENSE`](cinetic-studio/UPSTREAM_LICENSE).

Copyright (c) 2026 Leonxlnx.

AVT wrappers live in [`../scripts/cinetic/`](../scripts/cinetic/). They call the
vendored scripts. They do not rewrite the skill.

Not vendored:

- The Cinetic 2 Remotion kit (`skills/cinetic`). Remotion is free for individuals
  and companies of up to 3 people; larger companies need a Remotion company
  license. AVT does not take that dependency.
- Catalog recordings. [`cinetic-studio/references/catalog.json`](cinetic-studio/references/catalog.json)
  is a list of source pages. Each recording has its own terms. AVT films use the
  project's own song, or an original bed generated on the worker. Catalog tracks
  are not downloaded and are not muxed into a published cut.

The Studio scripts run locally with Python and FFmpeg. They do not need
credentials. They do not call a paid API.
