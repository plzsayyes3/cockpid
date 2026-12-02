# Timeline parity implementation plan

1. Add deterministic earliest-free-lane assignment to Timeline 2 and use it for compact and detailed event placement.
2. Tune label rendering thresholds against available bar width/height and the existing zoom interpolation; clip labels to cards.
3. Show a remaining-count indicator when a day has more than two untimed items.
4. Validate syntax, lane and untimed-item edge cases, desktop/mobile and representative zoom levels; inspect diff for unchanged data/cache and Home embed behavior.
5. Commit the isolated changes, publish to `main` following repository conventions, and verify the GitHub Pages deployment.
