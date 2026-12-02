# Timeline parity design

## Scope
Align Web Timeline 2's event collision layout and zoom-dependent information hierarchy with the latest local native Timeline. Preserve existing Techo parsing, month loading/cache, navigation, continuous zoom, pinch, embedded Home layout, and responsive Home panel stack.

## Findings
- Native renders lazy day rows and a Canvas time axis; Web uses an SVG over a virtual scrolling surface and draws only visible rows plus a small buffer.
- Both use a left date context, all-day/untimed items, a 3-hour grid, title-derived colors, and progressive transition from multi-day strips to a close-up day axis.
- Native assigns the earliest available event lane by time overlap. Web currently stacks compact events by sorted row index and assigns close-up columns by overall index/modulo, causing non-overlapping events to waste lanes and overlap groups to be misleading.
- Native has explicit density modes (compact rail, compact day, expanded day, axis day), while Web fades labels continuously but lacks explicit label-density thresholds.
- Native's close-up view shows two untimed items plus a remaining-count label. Web previously showed only two and silently omitted the rest; event titles could also spill beyond a narrow bar.
- Web already caches month requests in `calendar-daybook.js`, and only draws visible SVG rows; do not change these data paths.

## Design
1. Add a small pure lane-layout helper in the Web Timeline renderer. Sort events by start/end; reuse the first lane whose end is <= the next event's start; retain stable ordering for ties.
2. Use the resulting lane assignment for compact bars and close-up day columns, so only overlapping appointments occupy separate lanes and the same event keeps its lane through the zoom morph.
3. Cap visual columns to available width while keeping lane order deterministic; do not drop events. Keep events rendered and rely on existing clipping for titles.
4. Make labels follow explicit density thresholds: suppress titles where the available visual area cannot hold them; show titles with clipping only when readable height/width thresholds are met. Keep time/date context and all-day/untimed indicators visible according to current zoom morph.
5. Show the first two untimed items and a “ほかN件” indicator for additional items at readable zoom levels, matching native's summary behavior; clip labels to their event bars.
6. Keep data loading, cache, anchoring, pinch, scroll, Home embedding and styling tokens intact. Avoid new dependencies.

## Validation
Check syntax and inspect the diff; verify lane assignments with overlapping, adjacent, nested, and non-overlapping ranges; manually inspect representative zoom levels at phone and desktop widths, including high event density and undated/all-day items. Confirm no changes in month cache or embed layout. Publish via main only after checks pass, then verify Pages deployment.
