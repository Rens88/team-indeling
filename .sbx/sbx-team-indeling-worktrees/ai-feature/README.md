# Utrecht Cangeroes Team Balancer

This repository generates a standalone offline HTML application from Python source,
structured roster data, and static assets.

## Build

```bash
python scripts/generate_app.py
```

On systems where `python` is not available, use:

```bash
python3 scripts/generate_app.py
```

The command reads `data/players.csv`, validates the player roster, embeds the
logo, and writes:

```text
build/team_balancer.html
```

Team generation still runs inside the generated HTML in the browser. The Python
build step only prepares the default roster and static app shell.

## Tests

```bash
python -m unittest discover -v
```

or:

```bash
python3 -m unittest discover -v
```

## Visual Smoke Test

The visual smoke test opens the generated standalone HTML in WebKitGTK, checks
for visible script tail text and player/team overlap, and writes screenshots to
`test-results/visual/`.

System prerequisites:

```bash
sudo apt-get install -y webkit2gtk-driver xvfb
```

Install Node dependencies:

```bash
npm install --no-bin-links
```

Run all tests:

```bash
npm run test:all
```
