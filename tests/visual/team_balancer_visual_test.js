const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { spawn } = require("node:child_process");
const { Builder, By, until } = require("selenium-webdriver");

const ROOT = path.resolve(__dirname, "..", "..");
const OUTPUT_DIR = path.join(ROOT, "test-results", "visual");
const HTML_PATH = path.join(ROOT, "build", "team_balancer.html");
const DISPLAY = `:${90 + (process.pid % 50)}`;
const WEBDRIVER_PORT = 9515 + (process.pid % 1000);

function spawnProcess(command, args, options = {}) {
  return spawn(command, args, {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  });
}

async function waitForPort(port, timeoutMs = 10000) {
  const started = Date.now();

  while (Date.now() - started < timeoutMs) {
    if (await canConnect(port)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }

  throw new Error(`Timed out waiting for WebKitWebDriver on port ${port}`);
}

function canConnect(port) {
  return new Promise(resolve => {
    const socket = net.connect({ host: "127.0.0.1", port });
    socket.once("connect", () => {
      socket.end();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.setTimeout(250, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function saveScreenshot(driver, filename) {
  await waitForPaint(driver);
  const image = await driver.takeScreenshot();
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUTPUT_DIR, filename), image, "base64");
}

async function waitForPaint(driver) {
  await driver.executeScript(() => new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
  await driver.sleep(150);
}

async function loadCleanPage(driver, width, height) {
  await driver.manage().window().setRect({ width, height, x: 0, y: 0 });
  await driver.get(pathToFileURL(HTML_PATH).href);
  await driver.executeScript("localStorage.clear();");
  await driver.navigate().refresh();
  await driver.wait(until.elementLocated(By.css(".player-row")), 10000);
  await driver.wait(until.elementLocated(By.css(".team-card")), 10000);
}

async function assertTabsAndConfigurationVisible(driver) {
  const result = await driver.executeScript(() => {
    const activeTab = document.querySelector(".tab-button[aria-selected='true']")?.dataset.tab || null;
    const configurationPanel = document.getElementById("configurationPanel");
    const playerbasePanel = document.getElementById("playerbasePanel");
    const rosterPanel = document.getElementById("rosterPanel");
    const teamsPanel = document.getElementById("teamsPanel");

    return {
      activeTab,
      configurationHidden: configurationPanel.hidden,
      playerbaseHidden: playerbasePanel.hidden,
      rosterHidden: rosterPanel.hidden,
      teamsHidden: teamsPanel.hidden,
      preallocSummary: document.getElementById("preallocSummary").textContent,
      preallocRows: document.querySelectorAll("#preallocationList .preallocation-row").length,
    };
  });

  assert.equal(result.activeTab, "configuration");
  assert.equal(result.configurationHidden, false);
  assert.equal(result.playerbaseHidden, true);
  assert.equal(result.rosterHidden, true);
  assert.equal(result.teamsHidden, true);
  assert.ok(result.preallocRows > 0);
  assert.match(result.preallocSummary, /^\d+ pre-allocated$/);
}

async function assertNoVisibleScriptTail(driver) {
  const bodyText = await driver.findElement(By.css("body")).getText();
  assert.equal(
    bodyText.includes("amCount(event.target.value)"),
    false,
    "Generated page exposes trailing JavaScript as visible body text.",
  );
}

async function assertPlayersAndTeamsDoNotOverlap(driver) {
  const result = await driver.executeScript(() => {
    const teams = document.getElementById("teamsSection").getBoundingClientRect();
    const buttons = [...document.querySelectorAll(".player-row .icon-button")].map((button, index) => {
      const rect = button.getBoundingClientRect();
      return {
        index,
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      };
    });

    const intersects = (a, b) => (
      a.left < b.right &&
      a.right > b.left &&
      a.top < b.bottom &&
      a.bottom > b.top
    );

    return {
      overlappingButtons: buttons.filter(button => intersects(button, teams)),
    };
  });

  assert.deepEqual(
    result.overlappingButtons,
    [],
    `Player delete buttons overlap generated teams: ${JSON.stringify(result, null, 2)}`,
  );
}

async function assertTeamRowsDoNotOverflow(driver) {
  const overflowingRows = await driver.executeScript(() => (
    [...document.querySelectorAll(".team-player")]
      .map((row, index) => ({
        index,
        scrollWidth: row.scrollWidth,
        clientWidth: row.clientWidth,
        text: row.textContent.trim(),
      }))
      .filter(row => row.scrollWidth > row.clientWidth + 1)
  ));

  assert.deepEqual(
    overflowingRows,
    [],
    `Generated team rows overflow horizontally: ${JSON.stringify(overflowingRows, null, 2)}`,
  );
}

async function assertMobileScrollIsNotSuppressed(driver) {
  const result = await driver.executeScript(() => {
    const rows = [...document.querySelectorAll(".team-player")].map((row, index) => ({
      index,
      touchAction: getComputedStyle(row).touchAction,
      text: row.textContent.trim(),
    }));

    return {
      rowCount: rows.length,
      blockedRows: rows.filter(row => row.touchAction === "none"),
    };
  });

  assert.ok(result.rowCount > 0);
  assert.deepEqual(
    result.blockedRows,
    [],
    `Team rows suppress mobile scroll: ${JSON.stringify(result.blockedRows, null, 2)}`,
  );
}

async function assertInvalidRoleCoverageBlocksGeneration(driver) {
  await driver.executeScript(() => {
    const teamCount = document.getElementById("teamCount");
    teamCount.value = "6";
    teamCount.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await driver.findElement(By.id("makeTeamsBtn")).click();

  const result = await driver.executeScript(() => ({
    activeTab: document.querySelector(".tab-button[aria-selected='true']")?.dataset.tab || null,
    message: document.getElementById("generationMessage").textContent,
    teams: document.querySelectorAll("#teamsGrid .team-card").length,
  }));

  assert.equal(result.activeTab, "configuration");
  assert.match(result.message, /only 5 SG players available/);
  assert.equal(result.teams, 0);
}

async function assertStackedSkillModeUsesTopBand(driver) {
  await driver.executeScript(() => {
    const mode = document.getElementById("mode");
    const teamCount = document.getElementById("teamCount");
    mode.value = "skill_stacked";
    mode.dispatchEvent(new Event("change", { bubbles: true }));
    teamCount.value = "4";
    teamCount.dispatchEvent(new Event("change", { bubbles: true }));
  });

  const bandConfig = await driver.executeScript(() => ({
    rows: document.querySelectorAll("#skillBandsList .skill-band-row").length,
    hidden: document.getElementById("skillBandsCard").hidden,
  }));
  assert.equal(bandConfig.hidden, false);
  assert.equal(bandConfig.rows, 4);

  await driver.findElement(By.id("makeTeamsBtn")).click();
  await driver.wait(until.elementLocated(By.css("#teamsPanel:not([hidden]) .team-card")), 10000);

  const result = await driver.executeScript(() => {
    const topBandMin = Number(document.querySelector("#skillBandsList .skill-band-row input")?.value || 0);
    const teams = [...document.querySelectorAll("#teamsGrid .team-card")].map(card => (
      [...card.querySelectorAll(".team-player span")].map(row => {
        const parts = row.textContent.split("·").map(part => part.trim());
        return {
          position: parts[0],
          skill: Number(parts[2]),
        };
      })
    ));

    return {
      activeTab: document.querySelector(".tab-button[aria-selected='true']")?.dataset.tab || null,
      teamCount: teams.length,
      sizeDiff: Math.max(...teams.map(team => team.length)) - Math.min(...teams.map(team => team.length)),
      topBandMin,
      teams,
      topTeamTooLow: teams[0].filter(player => player.skill < topBandMin),
    };
  });

  assert.equal(result.activeTab, "teams");
  assert.equal(result.teamCount, 4);
  assert.equal(result.sizeDiff <= 1, true, `Stacked team sizes are not balanced: ${result.sizeDiff}`);
  result.teams.forEach((team, index) => {
    const positions = new Set(team.map(player => player.position));
    ["PG", "SG", "SF", "PF", "C"].forEach(position => {
      assert.equal(positions.has(position), true, `Team ${index + 1} is missing ${position}`);
    });
  });
  assert.deepEqual(result.topTeamTooLow, []);
}

async function assertTwoGoodTwoBadSplitsPositionsBySkill(driver) {
  await driver.executeScript(() => {
    const mode = document.getElementById("mode");
    const teamCount = document.getElementById("teamCount");
    mode.value = "skill_two_good_two_bad";
    mode.dispatchEvent(new Event("change", { bubbles: true }));
    teamCount.value = "4";
    teamCount.dispatchEvent(new Event("change", { bubbles: true }));
  });

  await driver.findElement(By.id("makeTeamsBtn")).click();
  await driver.wait(until.elementLocated(By.css("#teamsPanel:not([hidden]) .team-card")), 10000);

  const result = await driver.executeScript(() => {
    const teams = [...document.querySelectorAll("#teamsGrid .team-card")].map(card => (
      [...card.querySelectorAll(".team-player span")].map(row => {
        const parts = row.textContent.split("·").map(part => part.trim());
        return {
          position: parts[0],
          skill: Number(parts[2]),
          text: row.parentElement.textContent.trim(),
        };
      })
    ));
    const positions = ["PG", "SG", "SF", "PF", "C"];
    const crossings = positions.flatMap(position => {
      const goodSkills = teams[0].concat(teams[1]).filter(player => player.position === position).map(player => player.skill);
      const badSkills = teams[2].concat(teams[3]).filter(player => player.position === position).map(player => player.skill);
      const goodMin = Math.min(...goodSkills);
      const badMax = Math.max(...badSkills);

      return badMax > goodMin ? [{ position, goodSkills, badSkills }] : [];
    });

    return {
      activeTab: document.querySelector(".tab-button[aria-selected='true']")?.dataset.tab || null,
      teamTitles: [...document.querySelectorAll("#teamsGrid .team-card h3")].map(title => title.textContent.trim()),
      crossings,
      robTeam: [...document.querySelectorAll("#teamsGrid .team-card")].findIndex(card => card.textContent.includes("Rob Hendriks")),
      sanderTeam: [...document.querySelectorAll("#teamsGrid .team-card")].findIndex(card => card.textContent.includes("Sander Gerritse")),
    };
  });

  assert.equal(result.activeTab, "teams");
  assert.deepEqual(result.teamTitles, ["Good Team 1", "Good Team 2", "Bad Team 1", "Bad Team 2"]);
  assert.deepEqual(result.crossings, []);
  assert.ok(result.robTeam === 0 || result.robTeam === 1, `Rob Hendriks should be in a good team, got team index ${result.robTeam}`);
  assert.ok(result.sanderTeam === 2 || result.sanderTeam === 3, `Sander Gerritse should be in a bad team, got team index ${result.sanderTeam}`);
}

async function run() {
  assert.equal(fs.existsSync(HTML_PATH), true, `Missing generated HTML: ${HTML_PATH}`);
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const xvfb = spawnProcess("Xvfb", [DISPLAY, "-screen", "0", "1280x1000x24"]);
  const webdriver = spawnProcess("WebKitWebDriver", [`--port=${WEBDRIVER_PORT}`], {
    env: { ...process.env, DISPLAY },
  });

  let driver;
  try {
    await waitForPort(WEBDRIVER_PORT);
    driver = await new Builder()
      .usingServer(`http://127.0.0.1:${WEBDRIVER_PORT}`)
      .withCapabilities({ browserName: "MiniBrowser" })
      .build();

    await loadCleanPage(driver, 1280, 900);
    await assertNoVisibleScriptTail(driver);
    await assertTabsAndConfigurationVisible(driver);
    await assertPlayersAndTeamsDoNotOverlap(driver);
    await assertTeamRowsDoNotOverflow(driver);
    await driver.executeScript("window.scrollTo(0, 0);");
    await saveScreenshot(driver, "desktop.png");

    await driver.findElement(By.css(".tab-button[data-tab='playerbase']")).click();
    await driver.wait(async () => await driver.executeScript(() => (
      document.querySelector(".tab-button[aria-selected='true']")?.dataset.tab === "playerbase"
    )), 5000);
    await driver.findElement(By.css(".tab-button[data-tab='configuration']")).click();
    await driver.wait(async () => await driver.executeScript(() => (
      document.querySelector(".tab-button[aria-selected='true']")?.dataset.tab === "configuration"
    )), 5000);

    const seededPlayerName = await driver.executeScript(() => (
      document.querySelector("#preallocationList .preallocation-row")?.firstElementChild?.textContent?.trim() || ""
    ));
    await driver.executeScript(() => {
      const select = document.querySelector("#preallocationList .preallocation-row select");
      select.value = "1";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });

    await driver.findElement(By.id("makeTeamsBtn")).click();
    await driver.wait(until.elementLocated(By.css("#teamsPanel:not([hidden]) .team-card")), 10000);

    const seededTeamResult = await driver.executeScript(() => ({
      activeTab: document.querySelector(".tab-button[aria-selected='true']")?.dataset.tab || null,
      firstSelectValue: document.querySelector("#preallocationList .preallocation-row select")?.value || "",
      firstTeamText: document.querySelector("#teamsGrid .team-card")?.textContent || "",
    }));
    assert.equal(seededTeamResult.activeTab, "teams");
    assert.equal(seededTeamResult.firstSelectValue, "1");
    assert.equal(seededTeamResult.firstTeamText.includes(seededPlayerName), true);

    await assertTeamRowsDoNotOverflow(driver);
    await saveScreenshot(driver, "after-generate.png");

    await loadCleanPage(driver, 1280, 900);
    await assertInvalidRoleCoverageBlocksGeneration(driver);

    await loadCleanPage(driver, 1280, 900);
    await assertTwoGoodTwoBadSplitsPositionsBySkill(driver);
    await assertTeamRowsDoNotOverflow(driver);
    await driver.executeScript("window.scrollTo(0, document.getElementById('teamsSection').getBoundingClientRect().top + window.scrollY - 12);");
    await driver.sleep(250);
    await saveScreenshot(driver, "two-good-two-bad-teams.png");

    await loadCleanPage(driver, 1280, 900);
    await assertStackedSkillModeUsesTopBand(driver);
    await assertTeamRowsDoNotOverflow(driver);
    await driver.executeScript(() => {
      document.querySelector(".tab-button[data-tab='teams']").click();
    });
    await driver.wait(async () => await driver.executeScript(() => (
      document.querySelector(".tab-button[aria-selected='true']")?.dataset.tab === "teams"
    )), 5000);
    await driver.executeScript("window.scrollTo(0, document.getElementById('teamsSection').getBoundingClientRect().top + window.scrollY - 12);");
    await driver.sleep(250);
    await saveScreenshot(driver, "stacked-teams.png");

    await loadCleanPage(driver, 390, 900);
    await assertNoVisibleScriptTail(driver);
    await assertMobileScrollIsNotSuppressed(driver);
    await saveScreenshot(driver, "mobile.png");

    console.log(`Visual smoke test passed. Screenshots: ${path.relative(ROOT, OUTPUT_DIR)}`);
  } finally {
    if (driver) await driver.quit().catch(() => {});
    webdriver.kill();
    xvfb.kill();
  }
}

run().catch(error => {
  console.error(error);
  process.exit(1);
});
