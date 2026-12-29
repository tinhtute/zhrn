# Regenerate a diagram

Edit a `.body.js` file here. From the repository root, use the headless
renderer in the tldraw-diagram skill (tested with 2.4.0). It requires Node
22.12+ and Chrome or Chromium. Set `CHROME_PATH` if detection fails.

```bash
skill="$HOME/.agents/skills/tldraw-diagram"
(cd "$skill/headless" && npm ci --ignore-scripts)
name=workflow  # or architecture or teamwork-slp
out=$(mktemp -d)
bash "$skill/headless/draw.sh" "$PWD/site/diagrams/$name.body.js" "$out/$name" 2000
```

Check the PNG for clipped labels and crossed arrows. Confirm the renderer
reports an empty lint list. Copy both files into the repository together.

```bash
cp "$out/$name.png" "$out/$name.tldraw" site/assets/
```

Direct canvas edits do not flow back into the JavaScript source.
