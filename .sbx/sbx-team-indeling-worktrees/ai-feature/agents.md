# AGENTS.md

## Project Overview

This repository contains the Utrecht Cangeroes Team Balancer.

The original implementation exists as a standalone HTML application and is stored in:

```text
legacy/
```

The long-term goal is to move away from manually editing HTML and instead generate the application from Python source code and structured data files.

---

# Current Functionality

The legacy application supports:

## Player Management

Each player has:

| Field        | Description                                                    |
| ------------ | -------------------------------------------------------------- |
| name         | Player name                                                    |
| current_team | Current / previous team (e.g. MSE-2, MSE-3, MSE-4, MSE-5, NEW) |
| position     | PG, SG, SF, PF, C                                              |
| skill        | Numeric rating 1-10                                            |
| practices    | Preferred weekly practices (1, 1.5, 2)                         |

Users can:

* Add players
* Remove players
* Edit all player attributes
* Save changes locally
* Export/import roster JSON

---

## Team Generation Modes

### Skill-based

* Equally good teams
* Better team + worse team
* 4 teams: 2 equally good + 2 equally bad
* 5 teams: 2 equally good + 1 middle + 2 equally bad

### Practice-based

* Equally fanatic teams
* Fanatic team + less fanatic team

---

## Team Generation Constraints

Priority order:

### 1. Position Balance

Positions should be distributed as evenly as possible.

Example:

```text
6 Centers
=
3 on Team A
3 on Team B
```

For N teams:

```text
count(position) / N
```

should be distributed as evenly as possible.

---

### 2. Team Size Balance

Generated teams should have roughly equal player counts.

Example:

```text
20 players, 2 teams
=
10 / 10
```

not:

```text
11 / 9
```

unless mathematically unavoidable.

---

### 3. Optimization Objective

Depending on selected mode:

#### Skill Modes

Optimize using:

```text
primary = skill
secondary = practices
```

Meaning:

* Higher skill players are prioritized
* If skill is tied, practices is used as tie-breaker

Example:

```text
Player A
skill=8
practices=2

Player B
skill=8
practices=1

=> Player A ranks higher
```

#### Practice Modes

Optimize using:

```text
primary = practices
secondary = skill
```

Meaning:

* More fanatic players are prioritized
* If practices is tied, skill is used as tie-breaker

Example:

```text
Player A
practices=2
skill=7

Player B
practices=2
skill=5

=> Player A ranks higher
```

---

## Team Display

Generated teams should:

* Be sorted by position

Order:

```text
PG
SG
SF
PF
C
```

Within a position:

```text
alphabetical by player name
```

---

## Current Team Coloring

Players belonging to the same current team should have the same visual color.

Examples:

```text
MSE-2 -> Orange
MSE-3 -> Blue
MSE-4 -> Green
MSE-5 -> Red
NEW   -> Purple
```

Colors may change in future.

The mapping should be configurable.

---

## Manual Team Adjustments

After generation:

* Players can be moved manually between teams
* Drag & drop is supported
* Manual changes should persist

---

## Sharing

### Team Share

Copy team composition to clipboard.

Format:

```text
Team 1
Player A (PG)
Player B (SF)

Team 2
Player C (PG)
Player D (C)
```

### Roster Share

Copy roster as JSON.

Import roster by pasting JSON.

No backend required.

---

# Future Architecture

## Repository Structure

Proposed structure:

```text
.
├── AGENTS.md
├── legacy/
│   └── standalone_html_versions/
│
├── data/
│   └── players.csv
│
├── src/
│   ├── models.py
│   ├── team_generation.py
│   ├── html_generator.py
│   ├── templates/
│   │   └── app_template.html
│   └── assets/
│       └── cangeroes_logo.png
│
├── build/
│
├── scripts/
│   └── generate_app.py
│
└── README.md
```

---

# CSV as Source of Truth

The default player base should come from:

```text
data/players.csv
```

Example:

```csv
current_team,name,position,skill,practices
MSE-2,Quinten,PG,10,2
MSE-3,Branko P,PG,7,1
MSE-3,Niels,SG,8,1
```

The CSV is the authoritative roster.

---

# Build Process

Desired workflow:

```bash
python scripts/generate_app.py
```

This should:

1. Read `data/players.csv`
2. Validate player data
3. Load HTML template
4. Inject player data
5. Produce:

```text
build/team_balancer.html
```

---

# Design Goals

## Maintainability

Avoid large manually edited HTML files.

Business logic should live in Python.

---

## Reproducibility

A generated HTML file should always be reproducible from:

```text
players.csv
+
template
+
python code
```

---

## Offline First

The generated HTML should:

* Run locally
* Require no backend
* Use localStorage for persistence
* Support roster import/export

---

## Branding

Visual identity should follow Utrecht Cangeroes branding:

Primary colors:

```text
Black
White
Orange
```

Logo should be embedded into the generated HTML.

---

# Non-Goals (for now)

Not planned yet:

* User accounts
* Online database
* Authentication
* Multi-user synchronization
* Cloud storage
* Real-time collaboration

The application should remain a self-contained offline HTML application.
