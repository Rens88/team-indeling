(function attachTeamGeneration(root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.TeamGeneration = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function buildTeamGeneration() {
  const POSITIONS = ["PG", "SG", "SF", "PF", "C"];
  const SKILL_LEVELS = [1,2,3,4,5,6,7,8,9,10];
  const PRACTICE_LEVELS = [1, 1.5, 2];

  function normalizePreallocatedTeam(value) {
    if (value === null || value === undefined || value === "") return null;
    const team = Number.parseInt(value, 10);
    return Number.isInteger(team) && team >= 1 && team <= 8 ? team : null;
  }

  function clampTeamCount(value) {
    return Math.min(8, Math.max(2, Number.parseInt(value, 10) || 2));
  }

  function clampSkill(value) {
    return Math.min(10, Math.max(1, Number.parseInt(value, 10) || 1));
  }

  function rosterSkillRange(players) {
    const skills = players
      .filter(player => player.name.trim())
      .map(player => Number(player.skill))
      .filter(skill => Number.isFinite(skill));

    if (!skills.length) return { min: 1, max: 10 };
    return { min: Math.min(...skills), max: Math.max(...skills) };
  }

  function createDefaultSkillBands(teamCount, players) {
    const { min, max } = rosterSkillRange(players);
    const levelCount = max - min + 1;
    const bandWidth = Math.min(levelCount, Math.ceil(levelCount / teamCount) + 1);
    const step = teamCount > 1
      ? Math.max(1, Math.ceil((levelCount - bandWidth) / (teamCount - 1)) || 1)
      : 0;
    const topBandMin = Math.max(min, max - bandWidth + 1);

    return Array.from({ length: teamCount }, (_, teamIndex) => {
      const bandMin = Math.max(min, topBandMin - (teamIndex * step));
      return {
        min: bandMin,
        max: Math.min(max, bandMin + bandWidth - 1)
      };
    });
  }

  function normalizeSkillBands(bands, teamCount) {
    if (!Array.isArray(bands) || bands.length !== teamCount) return null;

    return bands.map(band => {
      const min = clampSkill(band.min);
      const max = clampSkill(band.max);
      return {
        min: Math.min(min, max),
        max: Math.max(min, max)
      };
    });
  }

  function bandDistance(skill, band) {
    if (skill < band.min) return band.min - skill;
    if (skill > band.max) return skill - band.max;
    return 0;
  }

  function validateGeneration(players, teamCount) {
    const validPlayers = players.filter(player => player.name.trim());

    for (const position of POSITIONS) {
      const totalForPosition = validPlayers.filter(player => player.position === position).length;
      if (totalForPosition < teamCount) {
        return {
          ok: false,
          message: `Cannot generate ${teamCount} teams: only ${totalForPosition} ${position} players available.`
        };
      }
    }

    for (const position of POSITIONS) {
      const coveredTeams = new Set();
      let availableUnallocated = 0;

      validPlayers
        .filter(player => player.position === position)
        .forEach(player => {
          const teamIndex = Number(player.preallocatedTeam) - 1;
          if (Number.isInteger(teamIndex) && teamIndex >= 0 && teamIndex < teamCount) {
            coveredTeams.add(teamIndex);
          } else {
            availableUnallocated++;
          }
        });

      const requiredUnfilledTeams = teamCount - coveredTeams.size;
      if (availableUnallocated < requiredUnfilledTeams) {
        return {
          ok: false,
          message: `Cannot generate ${teamCount} teams: ${position} pre-allocation leaves ${availableUnallocated} players for ${requiredUnfilledTeams} teams without a ${position}.`
        };
      }
    }

    return { ok: true, message: "" };
  }

  function shuffle(array) {
    const copy = [...array];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function modeConfig(mode) {
    if (mode === "skill_stacked") return { primary: "skill", secondary: "practices", style: "stacked" };
    if (mode === "skill_two_good_two_bad") return { primary: "skill", secondary: "practices", style: "tiered_skill_4" };
    if (mode === "skill_two_good_middle_two_bad") return { primary: "skill", secondary: "practices", style: "tiered_skill_5" };
    if (mode === "practice_equal") return { primary: "practices", secondary: "skill", style: "equal" };
    if (mode === "practice_stacked") return { primary: "practices", secondary: "skill", style: "stacked" };
    return { primary: "skill", secondary: "practices", style: "equal" };
  }

  function metricValue(player, metric) {
    return metric === "practices" ? Number(player.practices) : Number(player.skill);
  }

  function sortForMode(players, mode) {
    const { primary, secondary } = modeConfig(mode);
    return shuffle(players).sort((a, b) => {
      const primaryDiff = metricValue(b, primary) - metricValue(a, primary);
      if (primaryDiff !== 0) return primaryDiff;
      return metricValue(b, secondary) - metricValue(a, secondary);
    });
  }

  function teamTierRank(teamIndex, teamCount, mode) {
    if (mode === "skill_two_good_two_bad" && teamCount === 4) {
      if (teamIndex === 0 || teamIndex === 1) return 0;
      return 2;
    }

    if (mode === "skill_two_good_middle_two_bad" && teamCount === 5) {
      if (teamIndex === 0 || teamIndex === 1) return 0;
      if (teamIndex === 2) return 1;
      return 2;
    }

    return teamIndex;
  }

  function orderedCandidates(candidates, teams, mode, style) {
    if (style === "tiered_skill_4" || style === "tiered_skill_5") {
      return [...candidates].sort((a, b) => {
        const tierDiff = teamTierRank(a, teams.length, mode) - teamTierRank(b, teams.length, mode);
        if (tierDiff !== 0) return tierDiff;

        const skillDiff = total(teams[a], "skill") - total(teams[b], "skill");
        if (skillDiff !== 0) return skillDiff;

        return teams[a].length - teams[b].length;
      });
    }

    return candidates;
  }

  function makeTeams(players, mode, teamCount, options = {}) {
    const validPlayers = players.filter(player => player.name.trim());
    if (!validateGeneration(validPlayers, teamCount).ok) return [];

    if (mode === "skill_stacked") {
      return makeStackedSkillTeams(validPlayers, teamCount, options.skillBands);
    }

    if (mode === "skill_two_good_two_bad" && teamCount === 4) {
      return makeTwoGoodTwoBadTeams(validPlayers);
    }

    const teams = Array.from({ length: teamCount }, () => []);
    let { style } = modeConfig(mode);
    if (style === "tiered_skill_4" && teamCount !== 4) style = "equal";
    if (style === "tiered_skill_5" && teamCount !== 5) style = "equal";

    validPlayers.forEach(player => {
      const teamIndex = Number(player.preallocatedTeam) - 1;
      if (Number.isInteger(teamIndex) && teamIndex >= 0 && teamIndex < teamCount) {
        teams[teamIndex].push(player);
      }
    });

    POSITIONS.forEach(position => {
      const positionPlayers = sortForMode(validPlayers.filter(player => player.position === position), mode);

      positionPlayers.forEach((player, index) => {
        if (player.preallocatedTeam && player.preallocatedTeam >= 1 && player.preallocatedTeam <= teamCount) {
          return;
        }

        const eligibleIndexes = orderedCandidates(smallestTeamsForPosition(teams, position), teams, mode, style);

        let chosenIndex;
        if (style === "stacked" || style === "tiered_skill_4" || style === "tiered_skill_5") {
          chosenIndex = eligibleIndexes[0];
        } else {
          const block = Math.floor(index / teamCount);
          const preferredOrder = block % 2 === 0
            ? [...Array(teamCount).keys()]
            : [...Array(teamCount).keys()].reverse();

          chosenIndex = preferredOrder.find(teamIndex => eligibleIndexes.includes(teamIndex));
          if (chosenIndex === undefined) chosenIndex = eligibleIndexes[0];
        }

        teams[chosenIndex].push(player);
      });
    });

    return teams.map(team => shuffle(team));
  }

  function makeTwoGoodTwoBadTeams(players) {
    const teamCount = 4;
    const teams = Array.from({ length: teamCount }, () => []);
    const assignedPlayers = new Set();
    const targetSizes = tieredTargetSizes4(players.length);
    const goodTeamIndexes = [0, 1];
    const badTeamIndexes = [2, 3];

    players.forEach(player => {
      const teamIndex = Number(player.preallocatedTeam) - 1;
      if (Number.isInteger(teamIndex) && teamIndex >= 0 && teamIndex < teamCount) {
        teams[teamIndex].push(player);
        assignedPlayers.add(player);
      }
    });

    const desiredGoodCounts = planGoodTierPositionCounts(players, teams, targetSizes);

    POSITIONS.forEach(position => {
      const unassigned = sortBySkill(players.filter(player => player.position === position && !assignedPlayers.has(player)));
      const seededGoodCount = countPositionInTeams(teams, goodTeamIndexes, position);
      const seededBadCount = countPositionInTeams(teams, badTeamIndexes, position);
      const goodSlots = Math.max(0, desiredGoodCounts[position] - seededGoodCount);
      const badSlots = Math.max(0, players.filter(player => player.position === position).length - desiredGoodCounts[position] - seededBadCount);
      const goodPool = unassigned.splice(0, goodSlots);
      const badPool = unassigned.splice(0, badSlots);

      distributeTierPool(goodPool, teams, goodTeamIndexes, position, targetSizes);
      distributeTierPool(badPool.concat(unassigned), teams, badTeamIndexes, position, targetSizes);
    });

    return teams;
  }

  function planGoodTierPositionCounts(players, seededTeams, targetSizes) {
    const goodTeamIndexes = [0, 1];
    const badTeamIndexes = [2, 3];
    const desiredGoodTotal = targetSizes[0] + targetSizes[1];
    const plan = Object.fromEntries(POSITIONS.map(position => [position, 0]));
    const bounds = Object.fromEntries(POSITIONS.map(position => {
      const totalForPosition = players.filter(player => player.position === position).length;
      const seededGood = countPositionInTeams(seededTeams, goodTeamIndexes, position);
      const seededBad = countPositionInTeams(seededTeams, badTeamIndexes, position);
      const min = seededGood;
      const max = totalForPosition - seededBad;
      const base = Math.floor(totalForPosition / 2);
      const middleScore = middlePositionScore(players, position);

      plan[position] = Math.min(max, Math.max(min, base));
      return [position, { min, max, totalForPosition, middleScore }];
    }));

    const oddPositionsByMiddleStrength = POSITIONS
      .filter(position => bounds[position].totalForPosition % 2 === 1)
      .sort((a, b) => {
        const middleDiff = bounds[b].middleScore - bounds[a].middleScore;
        if (middleDiff !== 0) return middleDiff;
        return POSITIONS.indexOf(a) - POSITIONS.indexOf(b);
      });

    oddPositionsByMiddleStrength.forEach(position => {
      if (sumPlannedCounts(plan) >= desiredGoodTotal) return;
      if (plan[position] < bounds[position].max) plan[position]++;
    });

    while (sumPlannedCounts(plan) < desiredGoodTotal) {
      const candidate = POSITIONS
        .filter(position => plan[position] < bounds[position].max)
        .sort((a, b) => {
          const scoreDiff = nextGoodCandidateScore(players, b, plan[b]) - nextGoodCandidateScore(players, a, plan[a]);
          if (scoreDiff !== 0) return scoreDiff;
          return POSITIONS.indexOf(a) - POSITIONS.indexOf(b);
        })[0];
      if (!candidate) break;
      plan[candidate]++;
    }

    while (sumPlannedCounts(plan) > desiredGoodTotal) {
      const candidate = POSITIONS
        .filter(position => plan[position] > bounds[position].min)
        .sort((a, b) => {
          const scoreDiff = currentGoodBoundaryScore(players, a, plan[a]) - currentGoodBoundaryScore(players, b, plan[b]);
          if (scoreDiff !== 0) return scoreDiff;
          return POSITIONS.indexOf(b) - POSITIONS.indexOf(a);
        })[0];
      if (!candidate) break;
      plan[candidate]--;
    }

    return plan;
  }

  function distributeTierPool(players, teams, teamIndexes, position, targetSizes) {
    players.forEach(player => {
      const candidates = bestTierCandidates(teams, teamIndexes, position, targetSizes);
      teams[candidates[0]].push(player);
    });
  }

  function bestTierCandidates(teams, teamIndexes, position, targetSizes) {
    const minPositionCount = Math.min(...teamIndexes.map(teamIndex => countPosition(teams[teamIndex], position)));
    let candidates = teamIndexes.filter(teamIndex => countPosition(teams[teamIndex], position) === minPositionCount);
    const underTarget = candidates.filter(teamIndex => teams[teamIndex].length < targetSizes[teamIndex]);
    if (underTarget.length) candidates = underTarget;

    return candidates.sort((a, b) => {
      const skillDiff = total(teams[a], "skill") - total(teams[b], "skill");
      if (skillDiff !== 0) return skillDiff;

      const sizeDiff = teams[a].length - teams[b].length;
      if (sizeDiff !== 0) return sizeDiff;

      return a - b;
    });
  }

  function tieredTargetSizes4(playerCount) {
    const goodTotal = Math.ceil(playerCount / 2);
    const badTotal = playerCount - goodTotal;
    return [
      Math.ceil(goodTotal / 2),
      Math.floor(goodTotal / 2),
      Math.ceil(badTotal / 2),
      Math.floor(badTotal / 2)
    ];
  }

  function countPositionInTeams(teams, teamIndexes, position) {
    return teamIndexes.reduce((sum, teamIndex) => sum + countPosition(teams[teamIndex], position), 0);
  }

  function countPosition(team, position) {
    return team.filter(player => player.position === position).length;
  }

  function middlePositionScore(players, position) {
    const positionPlayers = sortBySkill(players.filter(player => player.position === position));
    const middlePlayer = positionPlayers[Math.floor(positionPlayers.length / 2)];
    return middlePlayer ? playerSortScore(middlePlayer) : -Infinity;
  }

  function nextGoodCandidateScore(players, position, goodCount) {
    const positionPlayers = sortBySkill(players.filter(player => player.position === position));
    const player = positionPlayers[goodCount];
    return player ? playerSortScore(player) : Infinity;
  }

  function currentGoodBoundaryScore(players, position, goodCount) {
    const positionPlayers = sortBySkill(players.filter(player => player.position === position));
    const player = positionPlayers[goodCount - 1];
    return player ? playerSortScore(player) : Infinity;
  }

  function playerSortScore(player) {
    return (Number(player.skill) * 100) + Number(player.practices);
  }

  function sumPlannedCounts(plan) {
    return POSITIONS.reduce((sum, position) => sum + plan[position], 0);
  }

  function makeStackedSkillTeams(players, teamCount, skillBands) {
    const teams = Array.from({ length: teamCount }, () => []);
    const assignedIds = new Set();
    const bands = normalizeSkillBands(skillBands, teamCount) || createDefaultSkillBands(teamCount, players);
    const targetSizes = balancedTargetSizes(players.length, teamCount);

    players.forEach(player => {
      const teamIndex = Number(player.preallocatedTeam) - 1;
      if (Number.isInteger(teamIndex) && teamIndex >= 0 && teamIndex < teamCount) {
        teams[teamIndex].push(player);
        assignedIds.add(player.id);
      }
    });

    const desiredCounts = planStackedPositionCounts(players, teams, teamCount, targetSizes, bands);

    POSITIONS.forEach(position => {
      const positionPlayers = sortBySkill(players.filter(player => player.position === position && !assignedIds.has(player.id)));

      teams.forEach((team, teamIndex) => {
        const currentCount = team.filter(player => player.position === position).length;
        const needed = Math.max(0, desiredCounts[teamIndex][position] - currentCount);

        for (let index = 0; index < needed; index++) {
          const player = positionPlayers.shift();
          if (!player) return;

          team.push(player);
          assignedIds.add(player.id);
        }
      });
    });

    return teams;
  }

  function planStackedPositionCounts(players, seededTeams, teamCount, targetSizes, bands) {
    const totals = Object.fromEntries(POSITIONS.map(position => [
      position,
      players.filter(player => player.position === position).length
    ]));
    const desiredCounts = Array.from({ length: teamCount }, () => Object.fromEntries(POSITIONS.map(position => [position, 0])));
    const desiredSizes = Array.from({ length: teamCount }, () => 0);
    const sortedByPosition = Object.fromEntries(POSITIONS.map(position => [
      position,
      sortBySkill(players.filter(player => player.position === position))
    ]));

    seededTeams.forEach((team, teamIndex) => {
      team.forEach(player => {
        desiredCounts[teamIndex][player.position]++;
        desiredSizes[teamIndex]++;
      });
    });

    POSITIONS.forEach(position => {
      seededTeams.forEach((team, teamIndex) => {
        if (desiredCounts[teamIndex][position] > 0) return;
        desiredCounts[teamIndex][position]++;
        desiredSizes[teamIndex]++;
      });
    });

    const remainingByPosition = Object.fromEntries(POSITIONS.map(position => [
      position,
      totals[position] - desiredCounts.reduce((sum, counts) => sum + counts[position], 0)
    ]));
    const maxByPosition = Object.fromEntries(POSITIONS.map(position => [
      position,
      Math.ceil(totals[position] / teamCount)
    ]));

    POSITIONS.forEach(position => {
      while (remainingByPosition[position] > 0) {
        const candidates = desiredCounts
          .map((counts, teamIndex) => ({
            teamIndex,
            count: counts[position],
            deficit: targetSizes[teamIndex] - desiredSizes[teamIndex],
            nextSkill: nextPlannedSkill(sortedByPosition[position], desiredCounts, position, teamIndex)
          }))
          .filter(candidate => candidate.nextSkill !== null);

        const cappedCandidates = candidates.filter(candidate => candidate.count < maxByPosition[position]);
        const positionCandidates = cappedCandidates.length ? cappedCandidates : candidates;
        const maxDeficit = Math.max(...positionCandidates.map(candidate => candidate.deficit));
        const deficitCandidates = positionCandidates.filter(candidate => candidate.deficit === maxDeficit);

        const chosen = deficitCandidates.sort((a, b) => {
          const bandDiff = bandDistance(a.nextSkill, bands[a.teamIndex]) - bandDistance(b.nextSkill, bands[b.teamIndex]);
          if (bandDiff !== 0) return bandDiff;

          const countDiff = a.count - b.count;
          if (countDiff !== 0) return countDiff;

          return a.teamIndex - b.teamIndex;
        })[0];

        desiredCounts[chosen.teamIndex][position]++;
        desiredSizes[chosen.teamIndex]++;
        remainingByPosition[position]--;
      }
    });

    return desiredCounts;
  }

  function nextPlannedSkill(positionPlayers, desiredCounts, position, teamIndex) {
    const rank = desiredCounts
      .slice(0, teamIndex)
      .reduce((sum, counts) => sum + counts[position], 0) + desiredCounts[teamIndex][position];
    const player = positionPlayers[rank];
    return player ? Number(player.skill) : null;
  }

  function sortBySkill(players) {
    return [...players].sort((a, b) => {
      const skillDiff = Number(b.skill) - Number(a.skill);
      if (skillDiff !== 0) return skillDiff;

      const practiceDiff = Number(b.practices) - Number(a.practices);
      if (practiceDiff !== 0) return practiceDiff;

      return String(a.name).localeCompare(String(b.name));
    });
  }

  function balancedTargetSizes(playerCount, teamCount) {
    const baseSize = Math.floor(playerCount / teamCount);
    const remainder = playerCount % teamCount;
    return Array.from({ length: teamCount }, (_, index) => baseSize + (index < remainder ? 1 : 0));
  }

  function smallestTeamsForPosition(teams, position) {
    const positionCounts = teams.map(team => team.filter(player => player.position === position).length);
    const minPositionCount = Math.min(...positionCounts);
    let candidates = positionCounts
      .map((count, index) => ({ count, index }))
      .filter(item => item.count === minPositionCount)
      .map(item => item.index);

    const teamSizes = teams.map(team => team.length);
    const minSizeAmongCandidates = Math.min(...candidates.map(index => teamSizes[index]));
    candidates = candidates.filter(index => teamSizes[index] === minSizeAmongCandidates);

    if (!candidates.length) {
      const minTeamSize = Math.min(...teamSizes);
      candidates = teamSizes
        .map((size, index) => ({ size, index }))
        .filter(item => item.size === minTeamSize)
        .map(item => item.index);
    }

    return candidates;
  }

  function total(team, key) {
    return team.reduce((sum, player) => sum + Number(player[key] || 0), 0);
  }

  function countPositions(team) {
    const counts = Object.fromEntries(POSITIONS.map(position => [position, 0]));
    team.forEach(player => counts[player.position]++);
    return counts;
  }

  return {
    POSITIONS,
    SKILL_LEVELS,
    PRACTICE_LEVELS,
    normalizePreallocatedTeam,
    clampTeamCount,
    clampSkill,
    createDefaultSkillBands,
    normalizeSkillBands,
    validateGeneration,
    makeTeams,
    total,
    countPositions,
    sortBySkill,
    balancedTargetSizes,
    modeConfig
  };
});
