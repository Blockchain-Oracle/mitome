# Diagrams

Mermaid sources for the README and the docs site, drawn in Mitome's colours (`mermaid-light.json`,
`mermaid-dark.json`, from `packages/ui/src/styles/globals.css`).

| Source | Shows |
|---|---|
| `readme-system.mmd` | The system: browsers, Mitome's API and checker, outside services, Midnight |
| `readme-answer.mmd` | One answer with a work-email check, from the person's browser to the owner's results |

Render both themes at 2x with the Mermaid CLI, then copy them to the docs:

```bash
cd .github
for n in system answer; do
  npx -y @mermaid-js/mermaid-cli -i diagrams/readme-$n.mmd -o assets/$n-light.png -c diagrams/mermaid-light.json -b '#FFFFFF' -s 2
  npx -y @mermaid-js/mermaid-cli -i diagrams/readme-$n.mmd -o assets/$n-dark.png -c diagrams/mermaid-dark.json -b '#0A0A0A' -s 2
done
cp assets/system-*.png assets/answer-*.png ../apps/docs/public/diagrams/
cp assets/system-*.png assets/answer-*.png ../apps/site/public/diagrams/
```

After rendering, update the sizes in `apps/docs/components/diagram.tsx` and `apps/site/components/diagram.tsx` if they changed.
