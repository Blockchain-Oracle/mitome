# Diagrams

Mermaid sources for the README and the docs site, drawn in Mitome's colours (`mermaid-light.json`,
`mermaid-dark.json`, from `packages/ui/src/styles/globals.css`).

| Source | Shows |
|---|---|
| `readme-system.mmd` | The system: browsers, Mitome's API and checker, outside services, Midnight |
| `readme-answer.mmd` | One answer with a work-email check, from the person's browser to the owner's results |
| `readme-draw.mmd` | The fair draw: entries, the block that seeds it, the sealed result, anyone rerunning it |

Render both themes at 2x with the Mermaid CLI (if it can't find Chrome, add `-p` with a Puppeteer config whose `executablePath` is your Chrome), then copy them to the docs:

```bash
cd .github
for n in system answer draw; do
  npx -y @mermaid-js/mermaid-cli -i diagrams/readme-$n.mmd -o assets/$n-light.png -c diagrams/mermaid-light.json -b '#FFFFFF' -s 2
  npx -y @mermaid-js/mermaid-cli -i diagrams/readme-$n.mmd -o assets/$n-dark.png -c diagrams/mermaid-dark.json -b '#0A0A0A' -s 2
done
cp assets/system-*.png assets/answer-*.png ../apps/docs/public/diagrams/
cp assets/system-*.png assets/answer-*.png ../apps/site/public/diagrams/
```

After rendering, update the sizes in `apps/docs/components/diagram.tsx` and `apps/site/components/diagram.tsx` if they changed.

## The banner

`assets/banner.html` is the README banner's source: real screens of the live app from `assets/live` (an event form and a recorded receipt), the seal and
Midnight's mark. Render it at 2560x1280 in both themes with any headless browser, for example with Playwright:
open `banner.html?theme=light` and `banner.html?theme=dark` at a 2560x1280 viewport and screenshot each to
`assets/banner-light.png` and `assets/banner-dark.png`.

## The demo cover

`assets/demo-cover.html` is the source of `assets/demo-cover.png`: the live lottery's public entries page after
**Run the check** (`assets/live/entries-light.png`). Open it at a 1720x960 viewport and screenshot it.
The pictures in `assets/live` are captured from the hosted app on Midnight Preview (re-shot 2026-11-30).
