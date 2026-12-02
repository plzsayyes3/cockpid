# Timeline parity implementation plan

1. Add deterministic earliest-free-lane assignment to Timeline 2 and use it for compact and detailed event placement.
2. Tune label rendering thresholds against available bar width/height and the existing zoom interpolation.
3. Validate syntax, lane edge cases, desktop/mobile and representative zoom levels; inspect diff for unchanged data/cache and Home embed behavior.
4. Commit the isolated changes, publish to `main` following repository conventions, and verify the GitHub Pages deployment.
